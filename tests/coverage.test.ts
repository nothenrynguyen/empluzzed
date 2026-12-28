import { getSupportedJobRegions } from "../lib/job-locations";
import assert from "node:assert/strict";
import test from "node:test";
import { createAtsBoard, discoverAtsBoard, fetchAtsBoard } from "../lib/ats-boards";
import { reviewedAtsApplicationUrl, reviewedGreenhouseBoard } from "../lib/reviewed-ats-domains";
import { summarizeBoardAdmissions, formatBoardAdmissions } from "../lib/ingestion/board-admissions";
import { isNativeDiagnosticUrl, selectGenericListingChecks } from "../lib/ingestion/missing-listing-checks";
import { employerBoardIdentity } from "../lib/ingestion/reviewed-employer-coverage";
import { currentAtsExperienceConflict } from "../lib/ingestion/ats-eligibility";
import { createSourceListingVerifier } from "../lib/ingestion/source-verification";
import { selectRefreshBoards, completeBoardHistory, MAX_RETAINED_BOARDS, MAX_REFRESH_BOARDS } from "../lib/ingestion/board-history";
import { assessCoverage, assertCoverageSafe, CONTAINMENT_LIVE_HOURS, planContainment, sourceWithdrawals } from "../lib/ingestion/coverage-guard";
import { buildListingChanges, formatListingChangesSummary } from "../lib/ingestion/listing-changes";
import { createListingChangeEvidence } from "../lib/ingestion/listing-change-evidence";
import { createScreeningTracker } from "../lib/ingestion/screening";
import { canonicalizeUrl, jobIdentity, opportunityIdentity } from "../lib/source-normalization";
import { classifyRoleTags } from "../lib/role-areas";
import type { PublicJob } from "../lib/jobs";
import { boardRecoveryPolicy } from "../lib/ingestion/last-known-good";
import { loadCandidates } from "../lib/ingestion/load-candidates";
import { getJobLocationMetadata } from "../lib/job-location-policy";
import { mkdtemp, mkdir, writeFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";

const now = new Date("2026-10-29T05:00:00Z");

test("native omission diagnostics reject aggregators, internal portals and non-posting paths", () => {
  for (const url of ["https://oraclelighting.bamboohr.com/careers/90", "https://careers-example.icims.com/jobs/5590/job?in_iframe=1",
    "https://jobs.dayforcehcm.com/morganprop/candidateportal/jobs/22658", "https://jobs.dayforcehcm.com/en-US/example/CANDIDATEPORTAL/jobs/22658",
    "https://ebqb.fa.us2.oraclecloud.com/hcmUI/CandidateExperience/en/sites/CX/job/14799"])
    assert.equal(isNativeDiagnosticUrl(url), true, url);
  for (const url of ["https://www.dreamworkhq.com/job/123", "https://go.vansh.nyc/123", "https://internal-example.icims.com/jobs/5590/job",
    "https://jobs.dayforcehcm.com/example/candidateportal/jobs", "https://example.bamboohr.com/careers", "http://example.bamboohr.com/careers/90",
    "https://user:pass@example.bamboohr.com/careers/90", "https://example.bamboohr.com:8443/careers/90",
    "https://example.bamboohr.com.evil.example/careers/90", "https://ebqb.fa.us2.oraclecloud.com/hcmUI/CandidateExperience/en/sites/CX"])
    assert.equal(isNativeDiagnosticUrl(url), false, url);
});

test("missing-posting diagnostics reserve existing slots without growing or starving the generic budget", () => {
  const entries = Array.from({length:20}, (_, i) => [`discovery-${i}`, `https://example.com/${i}`] as [string,string]);
  const priority = Array.from({length:4}, (_, i) => [`missing-${i}`, `https://native.example/${i}`] as [string,string]);
  const all = [...entries, ...priority, priority[0]], ids = new Set(priority.map(([id]) => id));
  const selected = selectGenericListingChecks(all, {}, now, 5, ids);
  assert.equal(selected.length, 5);
  assert.equal(new Set(selected.map(([id]) => id)).size, 5);
  assert.equal(selected.filter(([id]) => ids.has(id)).length, 4);
  assert.equal(selected.filter(([id]) => !ids.has(id)).length, 1);
  const health = Object.fromEntries(priority.map(([id,url]) => [id,{url,status:"live" as const,checkedAt:now.toISOString(),httpStatus:200}]));
  assert.equal(selectGenericListingChecks(all, health, now, 5, ids).filter(([id]) => ids.has(id)).length, 0);
  assert.equal(selectGenericListingChecks(all, {}, now, 0, ids).length, 0);
  for (const limit of [-1, 251, 1.5]) assert.throws(() => selectGenericListingChecks(all, {}, now, limit, ids), /budget/);
});

test("board admission reports deduplicate feeds and separate new jobs from prior held restorations", () => {
  const make = (id: string) => ({company:"Example|<name>",applyUrl:`https://job-boards.greenhouse.io/example/jobs/${id}`,source:"Feed"});
  const held = make("1234567"), fresh = make("1234568"), rejected = make("1234569");
  const candidates = [held, fresh, {...fresh, source:"Other feed"}, rejected];
  const previouslyHeld = {...held, verification:{status:"awaiting"}};
  const rows = summarizeBoardAdmissions(candidates, [held, fresh], [previouslyHeld]);
  assert.deepEqual(rows, [{board:"greenhouse:example",company:"Example|<name>",candidateOpportunities:3,proposedCurrent:2,proposedNew:1}]);
  assert.match(formatBoardAdmissions(rows), /not published gains/);
  assert.doesNotMatch(formatBoardAdmissions(rows), /Example\|<name>/);
});

test("reviewed custom careers routes identify only their fixed employer board", () => {
  for (const [url, key, company] of [
    ["https://job-boards.eu.greenhouse.io/imc/jobs/4823805101", "imc", "IMC Trading"],
    ["https://block.xyz/careers/jobs/5428321008", "block", "Block"],
    ["https://www.okta.com/company/careers/opportunity/8404911", "okta", "Okta"],
    ["https://www.qualtrics.com/careers/us/en/job/8335545", "qualtrics", "Qualtrics"],
    ["https://www.brex.com/careers/8924533002", "brex", "Brex"],
    ["https://careers.formlabs.com/job/8400855/apply/", "formlabs", "Formlabs"],
    ["https://careers.roblox.com/jobs/8242621", "roblox", "Roblox"],
    ["https://www.samsara.com/company/careers/roles/8214590?gh_jid=8214590", "samsara", "Samsara"],
    ["https://www.akunacapital.com/careers/job/8016687", "akunacapital", "Akuna Capital"],
    ["https://akunacapital.com/careers/job/8016687/", "akunacapital", "Akuna Capital"],
    ["https://careers.datadoghq.com/detail/8186363", "datadog", "Datadog"],
    ["https://www.asana.com/jobs/apply/8357334", "asana", "Asana"],
  ]) {
    const board = discoverAtsBoard(url, "Untrusted label", "test")!;
    assert.equal(board.id, `greenhouse:${key}`);
    assert.equal(board.company, company);
    assert.equal(employerBoardIdentity(url), `greenhouse:${new URL(url).hostname === "job-boards.eu.greenhouse.io" ? "eu" : "us"}:${key}`);
  }
  for (const url of [
    "http://careers.formlabs.com/job/8400855/apply", "https://user@careers.formlabs.com/job/8400855/apply",
    "https://careers.formlabs.com:8443/job/8400855/apply", "https://careers.formlabs.com.evil.example/job/8400855/apply",
    "https://careers.formlabs.com/job/8400855/other", "https://careers.formlabs.com/internships/",
    "https://www.samsara.com/company/careers/roles?gh_jid=8214590", "https://www.mongodb.com/careers/job",
    "https://www.jumptrading.com/hr/job", "invalid",
  ]) assert.equal(reviewedGreenhouseBoard(url), null, url);
});

test("Block API HTTP links upgrade only on reviewed posting paths and retain identity", () => {
  const url = "http://block.xyz/careers/jobs/5428321008";
  const secure = reviewedAtsApplicationUrl(url);
  assert.equal(secure, url.replace("http:", "https:"));
  assert.equal(opportunityIdentity(secure), opportunityIdentity(url));
  assert.equal(reviewedGreenhouseBoard(url), null, "HTTP itself grants no reviewed board evidence");
  for (const value of ["http://lookalike.example/careers/jobs/5428321008", "http://user:pass@block.xyz/careers/jobs/5428321008",
    "http://block.xyz:8080/careers/jobs/5428321008", "http://block.xyz/careers/jobs", "http://block.xyz/careers/jobs/not-a-job"])
    assert.equal(reviewedAtsApplicationUrl(value), value);
});

test("the reviewed IMC European board never trusts another regional board or a landing page", () => {
  assert.equal(employerBoardIdentity("https://job-boards.eu.greenhouse.io/imc/jobs/4823805101"), "greenhouse:eu:imc");
  assert.equal(employerBoardIdentity("https://job-boards.greenhouse.io/imc/jobs/4823805101"), "greenhouse:us:imc");
  for (const url of ["https://job-boards.eu.greenhouse.io/other/jobs/4823805101", "https://job-boards.eu.greenhouse.io/imc",
    "https://job-boards.eu.greenhouse.io/imc/jobs/not-a-job", "http://job-boards.eu.greenhouse.io/imc/jobs/4823805101"])
    assert.equal(reviewedGreenhouseBoard(url), null);
  assert.equal(opportunityIdentity("https://job-boards.eu.greenhouse.io/imc/jobs/4823805101?gh_jid=9999999"),
    opportunityIdentity("https://job-boards.eu.greenhouse.io/imc/jobs/4823805101"));
});

test("custom careers links still require exact current ATS membership and preserve qualification gates", async () => {
  const url = "https://careers.formlabs.com/job/8400855/apply";
  const board = createAtsBoard({ provider: "greenhouse", key: "formlabs", company: "Formlabs" });
  const result = { board, jobs: [], liveIdentities: new Set([jobIdentity(url)!]), experienceConflictUrls: [url] };
  const boards = new Map([[board.id, result]]);
  const verify = createSourceListingVerifier({ boardResults: boards, fetchImpl: async () => { throw new Error("Unexpected request"); } });
  assert.equal(await verify(url), true);
  assert.equal(await verify("https://careers.formlabs.com/job/9999999/apply"), false);
  assert.equal(await createSourceListingVerifier({ fetchImpl: async () => { throw new Error("Unavailable"); } })(url), false);
  assert.equal(currentAtsExperienceConflict({ company: "Formlabs", applyUrl: url }, boards), true);
  assert.equal(currentAtsExperienceConflict({ company: "Different Employer", applyUrl: url }, boards), false);
  assert.equal(currentAtsExperienceConflict({ company: "Formlabs", applyUrl: "https://careers.formlabs.com/job/9999999/apply" }, boards), false);
});
const board = createAtsBoard({ provider: "greenhouse", key: "example", company: "Example" });
const history = { version: 1 as const, boards: [{ provider: "greenhouse" as const, key: "example", company: "Example", lastDiscoveredAt: "2026-10-21T00:00:00Z" }] };

const priorJob = { id: "old", company: "Example", title: "Software Engineer", category: "New grad", applyUrl: "https://example.com/jobs/old", sources: ["Feed"] } as PublicJob;
const generatedAt = "2026-10-29T05:02:00Z";
const evidence = (overrides: Partial<Parameters<typeof createListingChangeEvidence>[0]> = {}) => createListingChangeEvidence({
  startedAt: now, generatedAt, listingHealth: {}, workdayChecks: [], boardRegistry: [], boardResults: new Map(), sourceDiagnostics: [], retired: new Set(), ...overrides,
});
const changesFor = (overrides: Partial<Parameters<typeof buildListingChanges>[0]> = {}) => buildListingChanges({
  generatedAt, previousGeneratedAt: "2026-10-29T04:00:00Z", previous: [priorJob], current: [], acceptedBeforeDedup: [], candidateUrls: [], outcomeFor: () => undefined, boardState: () => null, evidenceFor: evidence(), ...overrides,
});

test("reviewed query-based application links retain distinct exact posting identities", async () => {
  for (const url of ["https://www.samsara.com/company/careers/roles/8214590", "https://www.asana.com/jobs/apply/8357334",
    "https://careers.datadoghq.com/detail/8186363", "https://www.brex.com/careers/8924533002"])
    assert.equal(opportunityIdentity(`${url}?gh_jid=9999999`), opportunityIdentity(url), "Path-based identities retain their existing normalization");
  for (const [base, key] of [["https://www.mongodb.com/careers/job/", "mongodb"],
    ["https://www.jumptrading.com/hr/job", "jumptrading"], ["https://stripe.com/jobs/search", "stripe"],
    ["https://careers.withwaymo.com/jobs", "waymo"], ["https://databricks.com/company/careers/open-positions/job", "databricks"],
    ["https://www.okta.com/company/careers/job-listing/", "okta"], ["https://careers.nintendo.com/", "nintendo"], ["https://www.workato.com/careers", "workato"]]) {
    const first = `${base}?gh_jid=8346138&utm_source=test`;
    const second = `${base}?gh_jid=8346144`;
    assert.match(canonicalizeUrl(first)!, /gh_jid=8346138/);
    assert.doesNotMatch(canonicalizeUrl(first)!, /utm_source/);
    assert.notEqual(opportunityIdentity(first), opportunityIdentity(second));
    assert.equal(discoverAtsBoard(first, "Example", "test")!.key, key);
    for (const suffix of ["", "?gh_jid=bad", "?gh_jid=123", "?gh_jid=8346138&gh_jid=8346144"])
      assert.equal(reviewedGreenhouseBoard(`${base}${suffix}`), null);
    assert.equal(reviewedGreenhouseBoard(first.replace("https://", "http://")), null);
    assert.equal(reviewedGreenhouseBoard(first.replace(new URL(first).hostname, "lookalike.example")), null);
    const board = createAtsBoard({ provider: "greenhouse", key, company: "Example" });
    const verify = createSourceListingVerifier({ boardResults: new Map([[board.id, { board, jobs: [], liveIdentities: new Set([jobIdentity(first)!]) }]]),
      fetchImpl: async () => { throw new Error("No posting fallback"); } });
    assert.equal(await verify(first), true);
    assert.equal(await verify(second), false);
  }
});

test("investigation summaries group unique opportunities and sanitize employer table cells", () => {
  const a = {...priorJob, company: "Example|<corp>\n", applyUrl: "https://example.com/jobs/1234567"};
  const alias = {...a, id: "alias", applyUrl: `${a.applyUrl}?utm_source=feed`};
  const report = changesFor({ previous: [a, alias], evidenceFor: evidence() });
  const summary = formatListingChangesSummary(report);
  assert.equal(report.removedOpportunities.length, 1);
  assert.match(summary, /Largest investigation groups/);
  assert.match(summary, /not-returned-by-sources \| unknown \| 1/);
  assert.doesNotMatch(summary, /Example\|<corp>/);
  assert.match(summary, /absent membership alone does not prove closure/);
});

test("removal diagnoses require current posting evidence for closure, not board absence or stale screening", () => {
  const health = (checkedAt: string) => ({ [jobIdentity(priorJob.applyUrl)!]: { url: priorJob.applyUrl, status: "closed" as const, checkedAt, httpStatus: 404 } });
  for (const checkedAt of ["2026-10-28T05:00:00Z", "2026-10-30T05:00:00Z"]) {
    const report = changesFor({ outcomeFor: () => "closed", evidenceFor: evidence({ listingHealth: health(checkedAt) }) });
    assert.equal(report.removedOpportunities[0].category, "unresolved");
    assert.equal(report.removedOpportunities[0].evidence!.postingCheck!.currentRun, false);
  }
  const fresh = changesFor({ evidenceFor: evidence({ listingHealth: health("2026-10-29T05:01:00Z") }) });
  assert.equal(fresh.categoryCounts["confirmed-closed"], 1);
  assert.equal(changesFor({ boardState: () => "absent", outcomeFor: () => "closed" }).categoryCounts.unresolved, 1);
  assert.equal(changesFor({ outcomeFor: () => "role" }).categoryCounts["scope-exclusion"], 1);
  assert.equal(changesFor({ outcomeFor: () => "pendingVerification" }).categoryCounts["verification-pending"], 1);
  assert.equal(changesFor({ acceptedBeforeDedup: [priorJob] }).categoryCounts.deduplicated, 1);
});

test("Workday alias compaction reconciles openings separately from rows and retains exact site evidence", () => {
  const url = (site: string, slug = "Old") => `https://example.wd1.myworkdayjobs.com/${site}/job/Austin/${slug}_JR12345`;
  const a = { ...priorJob, applyUrl: url("External") };
  const alias = { ...a, id: "alias", applyUrl: url("en-US/External", "New") };
  const internal = { ...a, id: "internal", applyUrl: url("Internal") };
  const e = evidence({ workdayChecks: [{ url: alias.applyUrl, status: "closed" }] });
  const report = changesFor({ previous: [a, alias, internal], current: [internal], acceptedBeforeDedup: [internal], evidenceFor: e });
  assert.deepEqual(report.reconciliation, { unit: "opportunities", previous: 2, current: 1, retained: 1, added: 0, removed: 1, net: -1 });
  assert.equal(report.removedCount, 2);
  assert.equal(report.removedOpportunities.length, 1);
  assert.equal(report.removedOpportunities[0].previousUrls.length, 2);
  assert.equal(report.categoryCounts["confirmed-closed"], 1);
  assert.equal(e(internal).workdayChecks.length, 0);
  const compact = changesFor({ previous: [a, alias], current: [alias], acceptedBeforeDedup: [alias] });
  assert.equal(compact.reconciliation.removed, 0);
  assert.equal(compact.rowCounts.net, -1);
  assert.equal(compact.rowCounts.previousDuplicateRows, 1);
  assert.equal(compact.urlChanges.length, 1);
  const conflict = changesFor({ previous: [a], evidenceFor: evidence({ workdayChecks: [{ url: a.applyUrl, status: "closed" }, { url: alias.applyUrl, status: "live" }] }) });
  assert.equal(conflict.categoryCounts.unresolved, 1);
  assert.match(conflict.removedOpportunities[0].explanation, /conflict/);
  assert.match(formatListingChangesSummary(report), /2 \+ 0 added - 1 removed = 1/);
  assert.match(formatListingChangesSummary(report), /Proposed openings:/);
  assert.match(formatListingChangesSummary(report), /If blocked: the blocked-coverage Actions artifact/);
});

test("report evidence distinguishes posting failures, healthy board omissions and unattempted sources", () => {
  const job = { ...priorJob, applyUrl: "https://boards.greenhouse.io/example/jobs/1234567" };
  const healthyBoard = { board, jobs: [], liveIdentities: new Set<string>() };
  const runEvidence = evidence({ boardResults: new Map([[board.id, healthyBoard]]), boardRegistry: [{ ...board, status: "ok", rows: 0, durationMs: 1 }] });
  const r = changesFor({ previous: [job], boardState: () => "absent", evidenceFor: runEvidence });
  assert.equal(r.removedOpportunities[0].category, "unresolved");
  assert.equal(r.removedOpportunities[0].evidence!.board!.membership, "absent");
  assert.equal(r.removedOpportunities[0].evidence!.sources[0].status, "not-checked");
  const failed = changesFor({ evidenceFor: evidence({ sourceDiagnostics: [{ name: "Feed", kind: "markdown", status: "failed", outcome: "cooldown", rows: 0, requestCount: 0, durationMs: 0 }] }) });
  assert.equal(failed.categoryCounts["source-unavailable"], 1);
  assert.equal(failed.removedOpportunities[0].requiresInvestigation, true);
  const recovery = changesFor({ previous: [{ ...priorJob, sources: ["Employer recovery"] }], evidenceFor: evidence({ sourceDiagnostics: [{ name: "Original employer link recovery", kind: "employer_recovery", status: "ok", outcome: "partial", rows: 10, requestCount: 2, durationMs: 1 }] }) });
  assert.equal(recovery.categoryCounts["source-unavailable"], 1);
  assert.equal(recovery.removedOpportunities[0].evidence!.sources[0].diagnosticName, "Original employer link recovery");
  assert.equal(recovery.removedOpportunities[0].evidence!.sources[0].outcome, "partial");
  const partialBoard = changesFor({ previous: [job], evidenceFor: evidence({ boardRegistry: [{ ...board, status: "ok", outcome: "rate_limited", rows: 1, durationMs: 1 }] }) });
  assert.equal(partialBoard.categoryCounts["source-unavailable"], 1);
  assert.equal(partialBoard.categoryCounts["confirmed-closed"], 0);
  assert.equal(changesFor({ previous: [job], evidenceFor: evidence({ retired: new Set([board.id]) }) }).categoryCounts["confirmed-closed"], 0);
});

test("screening diagnostics follow locale aliases without crossing Workday sites and preserve the verification reason", () => {
  const tracker = createScreeningTracker();
  const url = "https://example.wd1.myworkdayjobs.com/External/job/Austin/Engineer_JR12345";
  tracker.record(url, "pendingVerification", "Employer ownership not verified.");
  const alias = url.replace("/External/", "/en-US/external/");
  assert.equal(tracker.opportunityOutcomeFor(alias), "pendingVerification");
  assert.equal(tracker.opportunityOutcomeFor(url.replace("/External/", "/Internal/")), undefined);
  const e = evidence({ screeningFor: tracker.decisionsFor });
  assert.equal(e({ ...priorJob, applyUrl: alias }).screening[0].detail, "Employer ownership not verified.");
});

test("successful source omission retains the official board without granting employer trust", () => {
  const result = selectRefreshBoards([], history, [], now);
  assert.equal(result.retained, 1);
  assert.equal(result.boards[0].endpoint, board.endpoint);
  assert.deepEqual(result.history, history);
  const rediscovered = selectRefreshBoards([board, board], history, [], now);
  assert.equal(rediscovered.boards.length, 1);
  assert.equal(rediscovered.history.boards[0].lastDiscoveredAt, now.toISOString());
});

test("retention expires and request limits fail visibly instead of silently dropping boards", () => {
  assert.equal(selectRefreshBoards([], history, [], new Date("2027-02-01")).boards.length, 0);
  const many = { version: 1 as const, boards: Array.from({ length: MAX_RETAINED_BOARDS + 1 }, (_, i) => ({ ...history.boards[0], key: `board${i}` })) };
  assert.throws(() => selectRefreshBoards([], many, [], now), /budget exceeded/);
  assert.equal(selectRefreshBoards([], { version: 1, boards: many.boards.slice(0, MAX_RETAINED_BOARDS) }, [], now).retained, MAX_RETAINED_BOARDS);
  const discovered = Array.from({ length: MAX_REFRESH_BOARDS - MAX_RETAINED_BOARDS + 1 }, (_, i) => discoverAtsBoard(`https://job-boards.greenhouse.io/new${i}/jobs/1234567`, `New ${i}`, "Direct ATS")!);
  const full = { version: 1 as const, boards: many.boards.slice(0, MAX_RETAINED_BOARDS) };
  assert.throws(() => selectRefreshBoards(discovered, full, [], now), /budget exceeded/);
  assert.equal(selectRefreshBoards(discovered.slice(1), full, [], now).boards.length, MAX_REFRESH_BOARDS);
  assert.throws(() => selectRefreshBoards([], { version: 1, boards: [{ ...history.boards[0], lastDiscoveredAt: "invalid" }] }, [], now), /Invalid/);
  const healthy = completeBoardHistory(history, [{ provider: "greenhouse", key: "example", company: "Example", status: "ok", rows: 1, durationMs: 1 }], new Date("2027-01-01"));
  assert.equal(selectRefreshBoards([], healthy, [], new Date("2027-02-01")).retained, 1);
  const empty = completeBoardHistory(history, [{ provider: "greenhouse", key: "example", company: "Example", status: "ok", rows: 0, durationMs: 1 }], new Date("2027-01-01"));
  assert.equal(selectRefreshBoards([], empty, [], new Date("2027-02-01")).retained, 0);
});

test("an hour without feeds does not count every known board toward the retained limit", () => {
  const boards = (count: number, lastDiscoveredAt: string, prefix: string) => Array.from({ length: count }, (_, i) => ({ ...history.boards[0], key: `${prefix}${i}`, lastDiscoveredAt }));
  const anHourAgo = new Date(now.getTime() - 3600_000).toISOString();
  const outage = { version: 1 as const, boards: [...boards(490, "2026-10-01T00:00:00Z", "old"), ...boards(469, anHourAgo, "current")] };
  assert.equal(selectRefreshBoards([], outage, [], now).retained, 959);
  // Slow growth and the total request count still stop the refresh.
  assert.throws(() => selectRefreshBoards([], { version: 1, boards: boards(MAX_RETAINED_BOARDS + 1, "2026-10-01T00:00:00Z", "old") }, [], now), /budget exceeded/);
  assert.throws(() => selectRefreshBoards([], { version: 1, boards: boards(MAX_REFRESH_BOARDS + 1, anHourAgo, "current") }, [], now), /budget exceeded/);
});

test("European Lever boards retain their region and permanent missing boards retire", () => {
  const eu = discoverAtsBoard("https://jobs.eu.lever.co/example/123", "Example", "test")!;
  const first = selectRefreshBoards([eu, board], { version: 1, boards: [] }, [], now);
  const next = selectRefreshBoards([], first.history, [], now);
  assert.ok(next.boards.some(b => b.id === eu.id && b.endpoint.includes("api.eu.lever.co")));
  assert.equal(completeBoardHistory(next.history, [{ provider: "greenhouse", key: "example", company: "Example", status: "failed", rows: 0, durationMs: 1, message: "404 Not Found" }]).boards.length, 1);
  assert.equal(completeBoardHistory(next.history, [{ provider: "greenhouse", key: "example", company: "Example", status: "failed", rows: 0, durationMs: 1, message: "503 Unavailable" }]).boards.length, 2);
});

test("malformed official responses fail rather than falsely confirming every job closed", async () => {
  const original = globalThis.fetch;
  try {
    for (const provider of ["greenhouse", "lever", "ashby"] as const) {
      const b = createAtsBoard({ provider, key: "example", company: "Example" });
      globalThis.fetch = async () => Response.json({ error: "unexpected response" });
      await assert.rejects(fetchAtsBoard(b), /Invalid.*payload/);
      globalThis.fetch = async () => Response.json(provider === "lever" ? [{}] : { jobs: [{}] });
      await assert.rejects(fetchAtsBoard(b), /missing job title or URL/);
      globalThis.fetch = async () => Response.json(provider === "lever" ? [] : { jobs: [] });
      assert.equal((await fetchAtsBoard(b)).liveIdentities.size, 0);
    }
  } finally { globalThis.fetch = original; }
});

test("an incomplete Ashby title holds only that posting without confirming closure", async () => {
  const original = globalThis.fetch;
  const board = createAtsBoard({provider: "ashby", key: "example", company: "Example"});
  const incompleteUrl = "https://jobs.ashbyhq.com/example/incomplete/application";
  const validUrl = "https://jobs.ashbyhq.com/example/valid/application";
  try {
    globalThis.fetch = async () => Response.json({jobs: [
      {title: " ", applyUrl: incompleteUrl, isListed: true},
      {title: "Software Engineer Intern", applyUrl: validUrl, location: "Austin, TX", isListed: true},
    ]});
    const result = await fetchAtsBoard(board, now);
    assert.equal(result.jobs.length, 1);
    assert.equal(result.jobs[0].applyUrl, validUrl);
    assert.equal(result.liveIdentities.has(jobIdentity(validUrl)!), true);
    assert.equal(result.liveIdentities.has(jobIdentity(incompleteUrl)!), false);
    assert.equal(result.unverifiedIdentities?.has(jobIdentity(incompleteUrl)!), true);
    const results = new Map([[board.id, result]]);
    const prior = {...priorJob, applyUrl: incompleteUrl};
    assert.equal(boardRecoveryPolicy([], results).confirmedClosed(prior), false);
    assert.equal(evidence({boardResults: results})(prior).board?.membership, "unknown");
    // A missing URL is still a malformed response, not an empty healthy board.
    globalThis.fetch = async () => Response.json({jobs: [{title: "", isListed: true}]});
    await assert.rejects(fetchAtsBoard(board, now), /missing job title or URL/);
  } finally { globalThis.fetch = original; }
});

test("coverage guard blocks unexplained removals by collection, even if additions hide total loss", () => {
  const jobs = Array.from({ length: 100 }, (_, i) => ({ id: `${i}`, title: "Software Engineer", category: "New grad", applyUrl: `https://example.com/jobs/${i}` } as PublicJob));
  const current = [...jobs.slice(30), ...jobs.slice(0, 30).map(j => ({ ...j, id: `new${j.id}`, applyUrl: `${j.applyUrl}-new` }))];
  const changes = buildListingChanges({ generatedAt: now.toISOString(), previousGeneratedAt: null, previous: jobs, current, acceptedBeforeDedup: current, candidateUrls: current.map(j => j.applyUrl), outcomeFor: () => undefined, boardState: () => null });
  const coverage = assessCoverage(jobs, current, changes);
  assert.equal(coverage.find(c => c.collection === "fulltime")!.unexplained, 30);
  assert.throws(() => assertCoverageSafe(coverage), /Refusing unexplained/);
  const closed = { ...changes, removed: changes.removed.map(j => ({ ...j, reason: "closed" as const })) };
  assert.doesNotThrow(() => assertCoverageSafe(assessCoverage(jobs, [], closed)));
  assert.equal(assessCoverage(jobs, [], closed)[1].largeDrop, true);
  const policy = {...changes, removed: changes.removed.map(j => ({...j, reason: "pendingVerification" as const}))};
  assert.throws(() => assertCoverageSafe(assessCoverage(jobs, [], policy)));
});

test("a healthy feed withdrawing one employer is explained, but outages and partial withdrawals still block", () => {
  const prior = (i: number, company: string, sources = ["Feed A"]) => ({ id: `${company}${i}`, company, title: "Financial Representative Intern", category: "Internship", sources, applyUrl: `https://example.com/${company}/${i}` } as PublicJob);
  const withdrawn = Array.from({ length: 40 }, (_, i) => prior(i, "Mutual"));
  const kept = Array.from({ length: 60 }, (_, i) => prior(i, "Other"));
  const jobs = [...withdrawn, ...kept];
  const candidates = kept.map(job => ({ source: "Feed A", company: job.company, applyUrl: job.applyUrl }));
  const build = (diagnostics: Parameters<typeof sourceWithdrawals>[1], rows = candidates) => buildListingChanges({ generatedAt: now.toISOString(), previousGeneratedAt: null, previous: jobs, current: kept,
    acceptedBeforeDedup: kept, candidateUrls: rows.map(row => row.applyUrl), outcomeFor: () => undefined, boardState: () => null,
    withdrawnBySource: sourceWithdrawals(rows, diagnostics) });
  const healthy = build([{ name: "Feed A", status: "ok", rows: 60 }]);
  assert.equal(healthy.counts["withdrawn-by-source"], 40);
  assert.doesNotThrow(() => assertCoverageSafe(assessCoverage(jobs, kept, healthy)));
  // A failed or empty feed is an outage, not a withdrawal.
  for (const diagnostics of [[{ name: "Feed A", status: "failed", rows: 0 }], [{ name: "Feed A", status: "ok", rows: 0 }], []])
    assert.throws(() => assertCoverageSafe(assessCoverage(jobs, kept, build(diagnostics))), /Refusing unexplained/);
  // The feed still lists the employer, so the missing rows stay unexplained.
  const partial = build([{ name: "Feed A", status: "ok", rows: 61 }], [...candidates, { source: "Feed A", company: "mutual ", applyUrl: "https://example.com/Mutual/99" }]);
  assert.equal(partial.counts["withdrawn-by-source"], undefined);
  assert.throws(() => assertCoverageSafe(assessCoverage(jobs, kept, partial)), /Refusing unexplained/);
  // Every source must have withdrawn the employer.
  const twoSources = sourceWithdrawals(candidates, [{ name: "Feed A", status: "ok", rows: 60 }]);
  assert.equal(twoSources(prior(0, "Mutual", ["Feed A", "Feed B"])), false);
});

test("restoring employer coverage cannot reintroduce seasonal retail operations", () => {
  assert.deepEqual(classifyRoleTags({ title: "Seasonal Operations Associate (Part-Time) - Dadeland Mall", category: "New grad" }), []);
  for (const title of ["Operations Associate (Full-Time)", "Sales Associate (Full-Time) - Garden State Plaza"]) {
    assert.deepEqual(classifyRoleTags({ title, category: "New grad", rawText: "Support the retail store team" }), []);
  }
  assert.ok(classifyRoleTags({ title: "Retail Operations Analyst", category: "New grad", rawText: "Support the retail store team" }).includes("operations-supply-chain"));
  assert.ok(classifyRoleTags({ title: "Sales Associate", category: "New grad", rawText: "Financial services" }).includes("marketing-sales"));
});

test("restored Australian listings cannot qualify as UK jobs through New South Wales", () => {
  assert.equal(getJobLocationMetadata({ location: "Australia; Melbourne, Victoria, Australia; Sydney, New South Wales, Australia" }).eligible, false);
  assert.deepEqual(getJobLocationMetadata({ location: "Cardiff, Wales, United Kingdom" }).regions, ["uk"]);
  assert.deepEqual(getJobLocationMetadata({ location: "South Wales" }).regions, ["uk"]);
  assert.deepEqual(getJobLocationMetadata({ location: "Sydney, New South Wales, Australia; London, United Kingdom" }).regions, ["uk"]);
});

test("an unrelated board failure cannot restore jobs omitted by healthy sources", () => {
  const prior = { company: "Example", applyUrl: "https://boards.greenhouse.io/example/jobs/123", sources: ["Healthy feed"] } as PublicJob;
  const diagnostics = [{ provider: "greenhouse" as const, key: "other", company: "Other", status: "failed" as const, rows: 0, durationMs: 1, message: "timeout" }];
  assert.equal(boardRecoveryPolicy(diagnostics, new Map()).mayRecover(prior, new Set()), false);
  assert.equal(boardRecoveryPolicy(diagnostics, new Map()).mayRecover(prior, new Set(["Healthy feed"])), true);
  const healthy = new Map([[board.id, { board, jobs: [], liveIdentities: new Set<string>() }]]);
  assert.equal(boardRecoveryPolicy(diagnostics, healthy).mayRecover(prior, new Set(["Healthy feed"])), false);
  const permanent = [{ ...diagnostics[0], key: "example", message: "404 Not Found" }];
  assert.equal(boardRecoveryPolicy(permanent, new Map()).mayRecover(prior, new Set(["Healthy feed"])), false);
});

test("collector refreshes an omitted board, still detects closure, and fails on corrupt history", async () => {
  const root = await mkdtemp(path.join(tmpdir(), "empluzzed-coverage-"));
  const original = globalThis.fetch;
  const h = { ...history, boards: [{ ...history.boards[0], lastDiscoveredAt: new Date().toISOString() }] };
  try {
    await mkdir(path.join(root, "data"));
    await writeFile(path.join(root, "data/source-licenses.json"), JSON.stringify({ repositories: [] }));
    await writeFile(path.join(root, "data/board-history.json"), JSON.stringify(h));
    const url = "https://boards.greenhouse.io/example/jobs/1234567";
    const previous = [{ company: "Example", title: "Software Engineer", applyUrl: url, sources: ["Old feed"] } as PublicJob];
    globalThis.fetch = async input => {
      assert.equal(String(input), board.endpoint);
      return Response.json({ jobs: [{ title: "Software Engineer I", absolute_url: url, location: { name: "New York, NY" } }] });
    };
    const live = await loadCandidates(root, [], previous);
    assert.equal(live.boardCoverage.retained, 1);
    assert.equal(live.candidates.length, 1);
    assert.equal(live.pinnedCompanies.length, 0);
    assert.equal(boardRecoveryPolicy(live.boardRegistry, live.boardResults).confirmedClosed(previous[0]), false);
    globalThis.fetch = async () => Response.json({ jobs: [] });
    const closed = await loadCandidates(root, [], previous);
    assert.equal(boardRecoveryPolicy(closed.boardRegistry, closed.boardResults).confirmedClosed(previous[0]), true);
    globalThis.fetch = async () => Response.json({ unexpected: [] });
    const malformed = await loadCandidates(root, [], previous);
    assert.equal(malformed.boardRegistry[0].status, "failed");
    assert.equal(boardRecoveryPolicy(malformed.boardRegistry, malformed.boardResults).affected(previous[0]), true);
    await writeFile(path.join(root, "data/board-history.json"), "{");
    await assert.rejects(loadCandidates(root, [], previous), SyntaxError);
  } finally { globalThis.fetch = original; await rm(root, { recursive: true, force: true }); }
});

test("one suspicious employer is set aside so the rest of the board still publishes, but a mass wipe still blocks", () => {
  const recent = new Date(now.getTime() - 3600_000).toISOString();
  const stale = new Date(now.getTime() - 80 * 3600_000).toISOString();
  const job = (i: number, company: string, lastVerifiedAt = recent) => ({ id: `${company}${i}`, company, title: "Software Engineer Intern", category: "Internship",
    sources: ["Feed A"], lastVerifiedAt, applyUrl: `https://example.com/${company}/${i}` } as PublicJob);
  const suspect = [...Array.from({ length: 38 }, (_, i) => job(i, "Mutual")), job(38, "Mutual", stale), { ...job(39, "Mutual"), verification: { status: "awaiting", since: recent, lastVerifiedAt: recent, checkedAt: recent, reason: "source-unavailable", source: "Feed A" } } as PublicJob];
  const others = Array.from({ length: 400 }, (_, i) => job(i, `Employer${i % 40}`));
  const previous = [...suspect, ...others];
  const changesFor = (current: PublicJob[]) => buildListingChanges({ generatedAt: now.toISOString(), previousGeneratedAt: null, previous, current,
    acceptedBeforeDedup: current, candidateUrls: current.map(row => row.applyUrl), outcomeFor: () => undefined, boardState: () => null });
  const changes = changesFor(others);
  assert.throws(() => assertCoverageSafe(assessCoverage(previous, others, changes)), /Refusing unexplained/);
  const plan = planContainment(previous, others, changes, now);
  assert.deepEqual(plan.employers.map(row => [row.company, row.unexplained, row.restored]), [["Mutual", 40, 38]]);
  // Stale and previously held listings are not put back on the board.
  assert.equal(plan.restore.some(row => row.id === "Mutual38" || row.id === "Mutual39"), false);
  assert.equal(plan.employers[0].liveUntil, new Date(Date.parse(recent) + CONTAINMENT_LIVE_HOURS * 3600_000).toISOString());
  const published = [...others, ...plan.restore];
  assert.doesNotThrow(() => assertCoverageSafe(assessCoverage(previous, published, changesFor(published), plan.contained)));
  // No containment when nothing is blocked.
  assert.equal(planContainment(previous, previous, changesFor(previous), now).employers.length, 0);
  // Unexplained loss spread across many employers is a mass wipe.
  const spread = others.filter((_, i) => i % 40 >= 10);
  const wipe = changesFor(spread);
  assert.equal(planContainment(previous, spread, wipe, now).employers.length, 0);
  assert.throws(() => assertCoverageSafe(assessCoverage(previous, spread, wipe)), /Refusing unexplained/);
  // One employer that is most of the board is not contained either.
  const giant = Array.from({ length: 200 }, (_, i) => job(i, "Giant"));
  const big = [...giant, ...others];
  const bigChanges = buildListingChanges({ generatedAt: now.toISOString(), previousGeneratedAt: null, previous: big, current: others,
    acceptedBeforeDedup: others, candidateUrls: others.map(row => row.applyUrl), outcomeFor: () => undefined, boardState: () => null });
  assert.equal(planContainment(big, others, bigChanges, now).employers.length, 0);
});

test("locations employers write on their own boards resolve to the right country", () => {
  for (const [location, region] of [["Pittsburgh", "us"], ["San Diego - Headquarters", "us"], ["Houston HQ", "us"], ["Remote, US", "us"], ["US - Remote", "us"], ["Remote (US)", "us"],
    ["Wisconsin - Madison", "us"], ["Remote - Arizona", "us"], ["Vienna, VA", "us"], ["Melbourne, Florida, United States", "us"], ["Bay Area", "us"], ["Leeds", "uk"], ["GB-London", "uk"],
    ["London, Paris", "uk"], ["Burnaby", "canada"]] as const) assert.deepEqual(getSupportedJobRegions(location), [region], location);
  for (const location of ["Remote", "Hybrid", "In-Office", "Paris", "Dublin", "Vienna", "Melbourne", "Manchester", "Georgia - Tbilisi", "Bangalore, India", "Remote - Mexico", "AUS - Sydney"])
    assert.deepEqual(getSupportedJobRegions(location), [], location);
});
