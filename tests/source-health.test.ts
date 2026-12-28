import assert from "node:assert/strict";
import test from "node:test";
import { createAtsBoard } from "../lib/ats-boards";
import { selectRefreshBoards } from "../lib/ingestion/board-history";
import { countHealth } from "../lib/ingestion/source-health";
import { recordWorkdayAttempt, runWorkdayCanaryPlan, workdayCooldown, workdayJitter, type WorkdaySchedule } from "../lib/ingestion/workday-schedule";
import { buildJobsSummary } from "../lib/job-summary";
import { buildRefreshReport } from "../lib/ingestion/refresh-report";
import type { PublicJob } from "../lib/jobs";
import { createWorkdayBoard, fetchWorkdayBoard } from "../lib/workday";
import { loadCandidates } from "../lib/ingestion/load-candidates";
import { mkdtemp, mkdir, writeFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { readFile } from "node:fs/promises";
import { persistRefreshState } from "../lib/ingestion/refresh-state";
import { createWorkdayRequestGate } from "../lib/ingestion/workday-request-gate";
import { selectBalancedScopedChecks, scopedListingIsLive, type ScopedListingCache } from "../lib/ingestion/scoped-listing-cache";
import { assertCoverageSafe } from "../lib/ingestion/coverage-guard";

const now = new Date("2026-10-29T12:00:00Z");

test("blocked refresh observations survive restart while public files stay untouched", async () => {
  const root = await mkdtemp(path.join(tmpdir(), "empluzzed-blocked-state-"));
  try {
    await mkdir(path.join(root, "public"));
    await writeFile(path.join(root, "public/jobs.json"), "last published snapshot");
    const cache: ScopedListingCache = {
      checked: { status: "live", checkedAt: now.toISOString(), firstSeenAt: now.toISOString() },
      invalidated: { status: "unknown", checkedAt: now.toISOString(), firstSeenAt: now.toISOString() },
      pending: { status: "unknown", checkedAt: null, firstSeenAt: now.toISOString() },
    };
    await persistRefreshState(root, { scopedCache: cache, listingHealth: {}, sourceTargets: {},
      workdayContinuity: {}, workdaySchedule: {}, recoveryState: {} });
    assert.throws(() => assertCoverageSafe([{collection: "internships", previous: 100, current: 20,
      removed: 80, unexplained: 80, previousOpportunities: 100, currentOpportunities: 20, largeDrop: true, blocked: true}]), /Refusing/);
    const restored = JSON.parse(await readFile(path.join(root, "data/scoped-listing-health.json"), "utf8"));
    assert.equal(await readFile(path.join(root, "public/jobs.json"), "utf8"), "last published snapshot");
    assert.equal(scopedListingIsLive(restored.checked, now), true);
    assert.equal(scopedListingIsLive(restored.invalidated, now), false);
    assert.equal(scopedListingIsLive(restored.checked, new Date(now.getTime() + 24 * 3600000)), false);
    assert.deepEqual(selectBalancedScopedChecks(Object.keys(cache).map(id => [id, "https://example.com"]), restored, now).map(([id]) => id), ["pending"]);
  } finally { await rm(root, {recursive: true, force: true}); }
});

test("Workday denial pauses queued checks and survives restart with Retry-After", async () => {
  const state: WorkdaySchedule = {};
  let requests = 0;
  const fetcher = (async () => { requests++; return new Response(null, {status: 429, headers: {"retry-after": "10800"}}); }) as typeof fetch;
  const gate = createWorkdayRequestGate(state, fetcher, () => now, 0);
  const url = "https://example.wd1.myworkdayjobs.com/External/job/USA/Intern_JR1";
  const results = await Promise.allSettled([gate.fetch(url), gate.fetch(url.replace("JR1", "JR2"))]);
  assert.equal(requests, 1);
  assert.equal(results[0].status, "fulfilled");
  assert.equal(results[1].status, "rejected");
  const restored: WorkdaySchedule = JSON.parse(JSON.stringify(state));
  const later = new Date(now.getTime() + 3600000);
  const next = createWorkdayRequestGate(restored, fetcher, () => later, 0);
  assert.equal(next.canRequest(url), false);
  await assert.rejects(next.fetch(url), /cooldown/);
  assert.equal(requests, 1);
  assert.equal(restored["example.wd1.myworkdayjobs.com"].nextAttemptAt, new Date(now.getTime() + 10800000).toISOString());
  assert.equal(createWorkdayRequestGate(restored, fetcher, () => new Date(now.getTime() + 10800000), 0).canRequest(url), true);
});

test("collector excludes retired application URLs while preserving unrelated feed candidates", async () => {
  const root = await mkdtemp(path.join(tmpdir(), "empluzzed-retired-board-"));
  const original = globalThis.fetch;
  try {
    await mkdir(path.join(root, "data"));
    await writeFile(path.join(root, "data/source-licenses.json"), JSON.stringify({repositories: [{repository: "owner/jobs", status: "licensed", licenseUrl: "https://github.com/owner/jobs/blob/main/LICENSE"}]}));
    await writeFile(path.join(root, "data/retired-boards.json"), JSON.stringify([{id: "greenhouse:oldmissioncapital"}]));
    const retiredUrl = "https://boards.greenhouse.io/oldmissioncapital/jobs/123";
    let calls = 0;
    globalThis.fetch = async input => {
      calls++;
      assert.equal(String(input), "https://raw.githubusercontent.com/owner/jobs/main/README.md");
      return new Response(`| Company | Title | Location | Application | Date Posted |\n| --- | --- | --- | --- | --- |\n| Old Mission | Software Engineer Intern | Chicago, IL | [Apply](${retiredUrl}) | Oct 29, 2026 |\n| Other | Software Engineer Intern | Austin, TX | [Apply](https://example.com/apply) | Oct 29, 2026 |\n`);
    };
    const result = await loadCandidates(root, [{id: "test", name: "Test", kind: "markdown", repository: "owner/jobs", url: "https://raw.githubusercontent.com/owner/jobs/main/README.md", active: true, trustedCoverage: false}]);
    assert.equal(calls, 1);
    assert.deepEqual(result.candidates.map(candidate => candidate.company), ["Other"]);
    assert.deepEqual(result.preScreened, [{url: retiredUrl, outcome: "closed"}]);
    assert.deepEqual(result.retiredBoardIds, ["greenhouse:oldmissioncapital"]);
    assert.equal(result.boardRegistry.length, 0);
  } finally {globalThis.fetch = original; await rm(root, {recursive: true, force: true});}
});

test("a feed that answers 503 is read again, and a refresh with every feed down stops before touching the board", async () => {
  process.env.FEED_RETRY_PAUSES_MS = "0,0";
  const root = await mkdtemp(path.join(tmpdir(), "empluzzed-feed-retry-"));
  const original = globalThis.fetch;
  try {
    await mkdir(path.join(root, "data"));
    await writeFile(path.join(root, "data/source-licenses.json"), JSON.stringify({repositories: [{repository: "owner/jobs", status: "licensed", licenseUrl: "https://github.com/owner/jobs/blob/main/LICENSE"}]}));
    const feed = (file: string) => ({id: file, name: file, kind: "markdown" as const, repository: "owner/jobs", url: `https://raw.githubusercontent.com/owner/jobs/main/${file}.md`, active: true, trustedCoverage: false});
    const calls: Record<string, number> = {};
    let answer = (file: string, call: number) => file === "blip" && call < 3 ? 503 : file === "missing" ? 404 : 200;
    globalThis.fetch = async input => {
      const file = String(input).split("/").at(-1)!.replace(".md", "");
      calls[file] = (calls[file] ?? 0) + 1;
      const status = answer(file, calls[file]);
      return new Response(status === 200 ? "| Company | Title | Location | Application | Date Posted |\n| --- | --- | --- | --- | --- |\n| Other | Software Engineer Intern | Austin, TX | [Apply](https://example.com/apply) | Oct 29, 2026 |\n" : "", {status});
    };
    const result = await loadCandidates(root, [feed("blip"), feed("missing")]);
    assert.equal(calls.blip, 3);
    assert.equal(calls.missing, 1);
    assert.deepEqual(result.sourceDiagnostics.slice(0, 2).map(row => row.status), ["ok", "failed"]);
    answer = () => 503;
    await assert.rejects(loadCandidates(root, [feed("a"), feed("b")]), /All 2 job feeds failed/);
    assert.equal(calls.a, 3);
  } finally {delete process.env.FEED_RETRY_PAUSES_MS; globalThis.fetch = original; await rm(root, {recursive: true, force: true});}
});

test("collector persists a rate limit and makes zero board requests during the next refresh cooldown", async () => {
  process.env.WORKDAY_DIRECT_COLLECTION = "on";
  const root = await mkdtemp(path.join(tmpdir(), "empluzzed-workday-health-"));
  const original = globalThis.fetch;
  let calls = 0;
  try {
    await mkdir(path.join(root, "data"));
    await writeFile(path.join(root, "data/source-licenses.json"), JSON.stringify({repositories: []}));
    await writeFile(path.join(root, "data/workday-boards.json"), JSON.stringify([
      {host: "example.wd1.myworkdayjobs.com", tenant: "example", site: "Careers", company: "Example", searchTerms: ["intern"]},
    ]));
    globalThis.fetch = async () => {calls++; return new Response(null, {status: 429, headers: {"retry-after": "10800"}});};
    const first = await loadCandidates(root, []);
    assert.equal(first.sourceDiagnostics.find(record => record.kind === "workday")!.outcome, "rate_limited");
    assert.equal(first.sourceDiagnostics.find(record => record.kind === "workday")!.requestCount, 1);
    await writeFile(path.join(root, "data/workday-schedule.json"), JSON.stringify(first.workdaySchedule));
    const second = await loadCandidates(root, []);
    assert.equal(calls, 1);
    assert.equal(second.sourceDiagnostics.find(record => record.kind === "workday")!.outcome, "cooldown");
    assert.equal(second.sourceDiagnostics.find(record => record.kind === "workday")!.requestCount, 0);
    assert.equal(second.boardRegistry[0].status, "failed");
    assert.deepEqual(second.workdaySchedule, first.workdaySchedule);
    // Persisted expiry must cause a real collector attempt, then reset the
    // streak on usable success. This uses only the injected provider fixture.
    const expired = JSON.parse(JSON.stringify(second.workdaySchedule));
    expired["example.wd1.myworkdayjobs.com"].nextAttemptAt = new Date(Date.now() - 1).toISOString();
    await writeFile(path.join(root, "data/workday-schedule.json"), JSON.stringify(expired));
    globalThis.fetch = async () => { calls++; return Response.json({total: 0, jobPostings: []}); };
    const third = await loadCandidates(root, []);
    assert.ok(calls > 1);
    assert.equal(third.sourceDiagnostics.find(record => record.kind === "workday")!.outcome, "healthy");
    assert.ok(third.workdaySchedule);
    assert.equal(third.workdaySchedule["example.wd1.myworkdayjobs.com"], undefined);
    // A new failed attempt after expiry advances, rather than renewing a skip.
    await writeFile(path.join(root, "data/workday-schedule.json"), JSON.stringify(expired));
    globalThis.fetch = async () => { calls++; return new Response(null, {status: 429}); };
    const fourth = await loadCandidates(root, []);
    assert.ok(fourth.workdaySchedule);
    assert.equal(fourth.workdaySchedule["example.wd1.myworkdayjobs.com"].failures, 2);
    assert.ok(Date.parse(fourth.workdaySchedule["example.wd1.myworkdayjobs.com"].nextAttemptAt) > Date.now() + 3 * 3_600_000);
  } finally {delete process.env.WORKDAY_DIRECT_COLLECTION; globalThis.fetch = original; await rm(root, {recursive: true, force: true});}
});

test("collector probes one Workday host and defers the rest when the canary is rate limited", async () => {
  process.env.WORKDAY_DIRECT_COLLECTION = "on";
  const root = await mkdtemp(path.join(tmpdir(), "empluzzed-workday-canary-"));
  const original = globalThis.fetch;
  const hosts: string[] = [];
  try {
    await mkdir(path.join(root, "data"));
    await writeFile(path.join(root, "data/source-licenses.json"), JSON.stringify({repositories: []}));
    await writeFile(path.join(root, "data/workday-boards.json"), JSON.stringify(["one", "two", "three"].map(tenant =>
      ({host: `${tenant}.wd1.myworkdayjobs.com`, tenant, site: "Careers", company: tenant, searchTerms: ["intern"]}))));
    globalThis.fetch = async input => {hosts.push(new URL(String(input instanceof Request ? input.url : input)).hostname); return new Response(null, {status: 429});};
    const result = await loadCandidates(root, []);
    assert.equal(new Set(hosts).size, 1);
    assert.equal(result.workdayPaused, true);
    const workday = result.sourceDiagnostics.filter(record => record.kind === "workday");
    assert.deepEqual(workday.map(record => record.outcome).sort(), ["cooldown", "cooldown", "rate_limited"]);
    assert.equal(workday.filter(record => record.outcome === "cooldown").every(record => record.requestCount === 0), true);
    // Deferred hosts keep no new failure, so the next run probes one host again.
    assert.equal(Object.keys(result.workdaySchedule!).length, 1);
  } finally {delete process.env.WORKDAY_DIRECT_COLLECTION; globalThis.fetch = original; await rm(root, {recursive: true, force: true});}
});

test("disabled direct Workday makes no Workday requests, keeps outage holds and does not degrade the refresh", async () => {
  delete process.env.WORKDAY_DIRECT_COLLECTION;
  const root = await mkdtemp(path.join(tmpdir(), "empluzzed-workday-disabled-"));
  const original = globalThis.fetch;
  const hosts: string[] = [];
  try {
    await mkdir(path.join(root, "data"));
    await writeFile(path.join(root, "data/source-licenses.json"), JSON.stringify({repositories: []}));
    await writeFile(path.join(root, "data/workday-boards.json"), JSON.stringify(["one", "two"].map(tenant =>
      ({host: `${tenant}.wd1.myworkdayjobs.com`, tenant, site: "Careers", company: tenant, searchTerms: ["intern"]}))));
    globalThis.fetch = async input => {hosts.push(new URL(String(input instanceof Request ? input.url : input)).hostname); return new Response(null, {status: 500});};
    const result = await loadCandidates(root, []);
    assert.deepEqual(hosts.filter(host => host.endsWith(".myworkdayjobs.com")), []);
    assert.equal(result.workdayPaused, true);
    assert.deepEqual(result.workdaySchedule, {});
    const boards = result.boardRegistry.filter(record => record.provider === "workday");
    // Still recorded as failed, so prior Workday jobs are held rather than closed.
    assert.deepEqual(boards.map(record => [record.status, record.outcome]), [["failed", "disabled"], ["failed", "disabled"]]);
    const report = buildRefreshReport({ startedAt: new Date(), sourceDiagnostics: [
      {name: "Feed", kind: "markdown", status: "ok", rows: 5, durationMs: 1, requestCount: 1},
      ...result.sourceDiagnostics.filter(record => record.kind === "workday")],
      boardDiagnostics: boards, verificationDiagnostics: [], candidates: 0, accepted: 0, quarantined: 0, rejected: 0,
      preservedFromLastHealthySnapshot: 0, checksAttempted: 0, checksCompleted: 0, knownClosed: 0 });
    assert.equal(report.status, "healthy");
    assert.deepEqual([report.sources.healthy, report.sources.failed, report.sources.disabled], [1, 0, 2]);
    assert.deepEqual([report.boards.failed, report.boards.disabled], [0, 2]);
    assert.equal(countHealth(boards).total, 0);
  } finally {globalThis.fetch = original; await rm(root, {recursive: true, force: true});}
});

test("retired addresses cannot return through rediscovery, history or snapshot bootstrap", () => {
  const board = createAtsBoard({provider: "greenhouse", key: "example", company: "Example"});
  const history = {version: 1 as const, boards: [{provider: "greenhouse" as const, key: "example", company: "Example", lastDiscoveredAt: now.toISOString()}]};
  const retired = new Set([board.id]);
  const prior = {company: "Example", applyUrl: "https://boards.greenhouse.io/example/jobs/1"} as PublicJob;
  assert.equal(selectRefreshBoards([board], history, [prior], now, retired).boards.length, 0);
  assert.equal(selectRefreshBoards([], {version: 1, boards: []}, [prior], now, retired).boards.length, 0);
  const replacement = createAtsBoard({provider: "ashby", key: "example", company: "Example"});
  assert.deepEqual(selectRefreshBoards([replacement, board], history, [], now, retired).boards.map(b => b.id), [replacement.id]);
});

test("Workday cooldowns survive serialization, expire, back off and reset", () => {
  let state: WorkdaySchedule = {};
  recordWorkdayAttempt(state, "example", "rate_limited", now, "429 Too Many Requests", 3 * 3_600_000);
  state = JSON.parse(JSON.stringify(state));
  assert.ok(workdayCooldown(state, "example", new Date(now.getTime() + 2 * 3_600_000)));
  assert.equal(workdayCooldown(state, "example", new Date(now.getTime() + 3 * 3_600_000)), null);
  const previous = {...state.example};
  recordWorkdayAttempt(state, "example", "cooldown", now, "skipped");
  assert.deepEqual(state.example, previous);
  recordWorkdayAttempt(state, "example", "rate_limited", now, "429 Too Many Requests");
  const second = Date.parse(state.example.nextAttemptAt) - now.getTime();
  assert.ok(second >= 3.2 * 3_600_000 && second <= 4.8 * 3_600_000);
  recordWorkdayAttempt(state, "example", "healthy", now, "");
  assert.equal(workdayCooldown(state, "example", now), null);
  recordWorkdayAttempt(state, "example", "unavailable", now, "500 Internal Server Error");
  assert.equal(state.example.failures, 1);
  recordWorkdayAttempt(state, "denied", "unavailable", now, "403 Forbidden");
  const denied = Date.parse(state.denied.nextAttemptAt) - now.getTime();
  assert.ok(denied >= 19.2 * 3_600_000 && denied <= 24 * 3_600_000);
});

test("Workday backoff jitter is stable per host and spreads simultaneous failures", () => {
  const hosts = Array.from({length: 58}, (_, index) => `tenant${index}.wd5.myworkdayjobs.com`);
  const state: WorkdaySchedule = {};
  for (const host of hosts) for (let attempt = 0; attempt < 10; attempt += 1) recordWorkdayAttempt(state, host, "rate_limited", now, "429 ");
  const expiries = new Set(hosts.map(host => state[host].nextAttemptAt.slice(0, 16)));
  assert.ok(expiries.size > 40, `expected spread expiries, got ${expiries.size}`);
  for (const host of hosts) {
    const delay = Date.parse(state[host].nextAttemptAt) - now.getTime();
    assert.ok(delay >= 9.6 * 3_600_000 && delay <= 14.4 * 3_600_000);
    assert.equal(workdayJitter(host), workdayJitter(host));
  }
  // Retry-After still wins when it asks for longer than the jittered backoff.
  const longer: WorkdaySchedule = {};
  recordWorkdayAttempt(longer, hosts[0], "rate_limited", now, "429 ", 20 * 3_600_000);
  assert.equal(longer[hosts[0]].nextAttemptAt, new Date(now.getTime() + 20 * 3_600_000).toISOString());
});

test("Workday canary failure defers every other board without a request", async () => {
  const hosts = ["a", "b", "c", "d"];
  const state: WorkdaySchedule = {b: {failures: 10, reason: "429 ", nextAttemptAt: "2026-10-29T10:00:00Z"},
    c: {failures: 10, reason: "429 ", nextAttemptAt: "2026-10-29T09:00:00Z"}, d: {failures: 10, reason: "429 ", nextAttemptAt: "2026-10-29T11:00:00Z"}};
  const calls: string[] = [];
  const plan = await runWorkdayCanaryPlan(hosts, {hostOf: host => host, state, pauseMs: 0,
    task: async host => { calls.push(host); return 429; },
    paused: attempt => attempt.status === "fulfilled" && attempt.value === 429});
  // A host in good standing is the preferred canary.
  assert.deepEqual(calls, ["a"]);
  assert.equal(plan.stopped, "a");
  assert.deepEqual(plan.results.map(result => result.status), ["fulfilled", "deferred", "deferred", "deferred"]);
  // Without a healthy host, the longest-expired cooldown is probed first.
  calls.length = 0;
  await runWorkdayCanaryPlan(["b", "c", "d"], {hostOf: host => host, state, pauseMs: 0,
    task: async host => { calls.push(host); return 429; },
    paused: attempt => attempt.status === "fulfilled" && attempt.value === 429});
  assert.deepEqual(calls, ["c"]);
});

test("Workday fan-out runs in spaced batches after a healthy canary and stops on a 429", async () => {
  const hosts = Array.from({length: 8}, (_, index) => `h${index}`);
  const calls: string[] = [];
  const sleeps: number[] = [];
  const plan = await runWorkdayCanaryPlan(hosts, {hostOf: host => host, state: {}, batchSize: 3, pauseMs: 500,
    sleep: async ms => { sleeps.push(ms); },
    task: async host => { calls.push(host); if (host === "h2") throw new Error("429 Too Many Requests"); return 200; },
    paused: attempt => attempt.status === "rejected" && /^429\b/.test((attempt.reason as Error).message)});
  // Canary h0, then batch h1-h3 (h2 is refused), then nothing further.
  assert.deepEqual(calls, ["h0", "h1", "h2", "h3"]);
  assert.deepEqual(sleeps, [500]);
  assert.equal(plan.stopped, "h2");
  assert.deepEqual(plan.results.map(result => result.status), ["fulfilled", "fulfilled", "rejected", "fulfilled", "deferred", "deferred", "deferred", "deferred"]);
  // All healthy: every board runs.
  const healthy = await runWorkdayCanaryPlan(hosts, {hostOf: host => host, state: {}, pauseMs: 0, task: async () => 200, paused: () => false});
  assert.equal(healthy.stopped, null);
  assert.ok(healthy.results.every(result => result.status === "fulfilled"));
});

test("a refused Workday canary pauses the run-wide request gate", async () => {
  let calls = 0;
  const gate = createWorkdayRequestGate({}, async () => { calls++; return new Response("ok"); }, () => now, 0, {paused: true});
  assert.equal(gate.canRequest("https://other.wd1.myworkdayjobs.com/x"), false);
  assert.equal(gate.canRequest("https://example.com/x"), true);
  await assert.rejects(gate.fetch("https://other.wd1.myworkdayjobs.com/x"), /cooldown/);
  assert.equal(calls, 0);
});

test("health groups include every employer and separate recovery from feeds", () => {
  const report = buildRefreshReport({startedAt: now, completedAt: now,
    sourceDiagnostics: [
      {name: "Community", kind: "markdown", status: "ok", rows: 1, requestCount: 1, durationMs: 1},
      {name: "Workday", kind: "workday", status: "failed", outcome: "partial", rows: 1, requestCount: 1, durationMs: 1},
      {name: "Recovery", kind: "employer_recovery", status: "ok", outcome: "partial", rows: 1, requestCount: 1, durationMs: 1},
    ], boardDiagnostics: [
      {company: "One", provider: "ashby", key: "one", status: "ok", rows: 1, durationMs: 1},
      {company: "Two", provider: "workday", key: "two", status: "ok", outcome: "partial", rows: 1, durationMs: 1},
      {company: "Three", provider: "workday", key: "three", status: "failed", outcome: "cooldown", rows: 0, durationMs: 0, requestCount: 0},
    ], verificationDiagnostics: [], candidates: 1, accepted: 1, quarantined: 0, rejected: 0,
    preservedFromLastHealthySnapshot: 0, checksAttempted: 0, checksCompleted: 0, knownClosed: 0});
  const summary = buildJobsSummary({generatedAt: now.toISOString(), jobs: [], sourceHealth: [], quarantinedCount: 0}, report);
  assert.equal(summary.health!.feeds.total, 1);
  assert.equal(summary.health!.feeds.healthy, 1);
  assert.equal(summary.health!.employers.total, 3);
  assert.equal(summary.health!.employers.healthy, 1);
  assert.equal(summary.health!.employers.partial, 1);
  assert.equal(summary.health!.employers.cooldown, 1);
  assert.equal(summary.health!.recovery.partial, 1);
  assert.equal(report.status, "degraded");
  assert.equal(countHealth([{status: "ok", detailFailures: 3}]).partial, 1);
});

test("Workday detail rate limits expose causes and Retry-After without retrying or renewing evidence", async () => {
  const board = createWorkdayBoard({host: "example.wd1.myworkdayjobs.com", tenant: "example", site: "Careers", company: "Example", searchTerms: ["intern"]});
  let requests = 0;
  const result = await fetchWorkdayBoard(board, now, {retryDelayMs: 0, fetchImpl: (async (_url, init) => {
    requests++;
    if (init?.method === "POST") return Response.json({total: 2, jobPostings: [
      {title: "Software Engineer Intern", externalPath: "/job/USA/Intern_JR1"},
      {title: "Software Engineer Intern", externalPath: "/job/USA/Intern_JR2"},
    ]});
    return new Response(null, {status: 429, headers: {"retry-after": "10800"}});
  }) as typeof fetch});
  assert.ok(requests <= 3);
  assert.equal(result.diagnostics.requestCount, requests);
  assert.equal(result.diagnostics.accessDenied, 429);
  assert.equal(result.diagnostics.retryAfterMs, 10_800_000);
  assert.equal(result.diagnostics.detailFailures, 2);
  assert.equal(Object.values(result.diagnostics.failureReasons).reduce((a,b) => a+b, 0), 2);
  assert.ok(result.checks.every(check => check.status === "unknown"));
  assert.equal(result.jobs.length, 0);
});
