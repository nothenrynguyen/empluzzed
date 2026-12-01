import { test } from "node:test";
import assert from "node:assert/strict";
import { trustedWorkdayFeedPolicy } from "../lib/ingestion/trusted-workday-feed";
import type { CandidateJob } from "../lib/source-normalization";
import type { JobSource } from "../lib/source-catalog";
import type { BoardRefreshDiagnostic } from "../lib/ingestion/types";
import { employerBoardIdentity } from "../lib/ingestion/reviewed-employer-coverage";

const now = new Date("2026-11-18T01:00:00Z");
const candidate: CandidateJob = { company: "Acme", title: "Software Engineer Intern", location: "Los Angeles, CA",
  term: "Summer 2027", category: "Internship", workMode: "in_person", postedAt: "2026-11-17T00:00:00Z",
  postedAtSource: "date_only", source: "Reviewed feed", salary: null, rawText: "Software Engineer Intern",
  applyUrl: "https://acme.wd5.myworkdayjobs.com/en-US/External/job/USA/Software-Intern_JR12345" };
const source: JobSource = { id: "feed", name: candidate.source, repository: "owner/repo", url: "https://example.com",
  kind: "markdown", active: true, trustedCoverage: false, workdayFeedFallback: true };
const board: BoardRefreshDiagnostic = { id: employerBoardIdentity(candidate.applyUrl)!, provider: "workday", key: "acme",
  company: candidate.company, status: "failed", outcome: "rate_limited", rows: 0, durationMs: 0, message: "429 Too Many Requests" };
const input = { sources: [source], candidates: [candidate], diagnostics: [{ name: source.name, kind: "markdown" as const,
  status: "ok" as const, rows: 1, requestCount: 1, durationMs: 0 }], boards: [board], state: {}, now };

test("a current opted-in feed grants availability evidence during an exact-site outage, not employer verification", () => {
  const policy = trustedWorkdayFeedPolicy(input);
  assert.deepEqual(policy.evidenceFor(candidate), { kind: "trusted-feed", source: source.name,
    observedAt: now.toISOString(), expiresAt: "2026-12-17T00:00:00.000Z" });
  assert.equal(candidate.lastVerifiedAt, undefined);
  assert.equal("verifiedCompany" in candidate, false);
  assert.equal(trustedWorkdayFeedPolicy({ ...input, sources: [{ ...source, workdayFeedFallback: false }] }).evidenceFor(candidate), undefined);
  assert.equal(trustedWorkdayFeedPolicy({ ...input, sources: [{ ...source, active: false }] }).evidenceFor(candidate), undefined);
  assert.equal(trustedWorkdayFeedPolicy({ ...input, diagnostics: [{ ...input.diagnostics[0], status: "failed" }] }).evidenceFor(candidate), undefined);
  assert.equal(trustedWorkdayFeedPolicy({ ...input, diagnostics: [{ ...input.diagnostics[0], outcome: "partial" }] }).evidenceFor(candidate), undefined);
});

test("successful, absent, terminal and different Workday sites cannot create outage fallback", () => {
  for (const boards of [[], [{ ...board, status: "ok" as const, outcome: "healthy" as const }],
    [{ ...board, message: "404 Not Found" }], [{ ...board, id: board.id!.replace("external", "internal") }]]) {
    assert.equal(trustedWorkdayFeedPolicy({ ...input, boards }).evidenceFor(candidate), undefined);
  }
  const closed = { ...candidate, sourceActive: false };
  assert.equal(trustedWorkdayFeedPolicy({ ...input, candidates: [closed] }).evidenceFor(closed), undefined);
  const notWorkday = { ...candidate, applyUrl: "https://example.com/jobs/JR12345" };
  assert.equal(trustedWorkdayFeedPolicy({ ...input, candidates: [notWorkday] }).evidenceFor(notWorkday), undefined);
});

test("unchanged fetches, new dates, renamed jobs and different feeds never renew the fixed observation deadline", () => {
  const initial = trustedWorkdayFeedPolicy(input);
  const next = { ...candidate, title: "Renamed intern", postedAt: "2026-11-26T00:00:00Z", source: "Other reviewed feed" };
  const later = trustedWorkdayFeedPolicy({ ...input, sources: [{ ...source, name: next.source }],
    diagnostics: [{ ...input.diagnostics[0], name: next.source }], candidates: [next], state: initial.state,
    now: new Date("2026-12-18T01:00:00Z") });
  assert.equal(later.evidenceFor(next), undefined);
  assert.deepEqual(later.state, initial.state);
  assert.equal(later.counts.expired, 1);
});

test("old, future or invalid source dates are rejected and unknown dates have at most three days", () => {
  for (const postedAt of ["2026-09-01T00:00:00Z", "2026-12-01T00:00:00Z", "invalid"]) {
    const row = { ...candidate, postedAt };
    assert.equal(trustedWorkdayFeedPolicy({ ...input, candidates: [row] }).evidenceFor(row), undefined);
  }
  const row = { ...candidate, postedAtSource: "first_seen" as const };
  const initial = trustedWorkdayFeedPolicy({ ...input, candidates: [row] });
  assert.equal(initial.evidenceFor(row)?.expiresAt, "2026-11-21T01:00:00.000Z");
  assert.equal(trustedWorkdayFeedPolicy({ ...input, candidates: [row], state: initial.state,
    now: new Date("2026-11-21T01:00:00Z") }).evidenceFor(row), undefined);
  assert.throws(() => trustedWorkdayFeedPolicy({ ...input, state: { invalid: { firstSeenAt: now.toISOString(), expiresAt: now.toISOString() } } }), /Invalid/);
});

test("a dated listing stays trusted for 30 days from its earliest posting date while a feed lists it", () => {
  const day20 = trustedWorkdayFeedPolicy({ ...input, now: new Date("2026-12-07T00:00:00Z") });
  assert.equal(day20.evidenceFor(candidate)?.expiresAt, "2026-12-17T00:00:00.000Z");
  assert.equal(day20.state[Object.keys(day20.state)[0]].postedAt, "2026-11-17T00:00:00.000Z");
  // A later reposted date cannot move the earliest date forward.
  const reposted = { ...candidate, postedAt: "2026-12-10T00:00:00Z" };
  const after = trustedWorkdayFeedPolicy({ ...input, candidates: [reposted], state: day20.state, now: new Date("2026-12-17T00:00:00Z") });
  assert.equal(after.evidenceFor(reposted), undefined);
});

test("an undated listing from two different repository owners gets 30 days; copies from one owner do not", () => {
  const undated = { ...candidate, postedAtSource: "first_seen" as const };
  const sources = [source, { ...source, id: "second", name: "Second feed", repository: "other-owner/list" },
    { ...source, id: "sibling", name: "Sibling feed", repository: "OWNER/another-list" }];
  const diagnostics = sources.map(row => ({ ...input.diagnostics[0], name: row.name }));
  const later = new Date("2026-11-30T01:00:00Z");
  const sameOwner = [undated, { ...undated, source: "Sibling feed" }];
  const single = trustedWorkdayFeedPolicy({ ...input, sources, diagnostics, candidates: sameOwner });
  assert.equal(single.evidenceFor(undated)?.expiresAt, "2026-11-21T01:00:00.000Z");
  assert.equal(single.counts.corroborated, 0);
  const pair = [undated, { ...undated, source: "Second feed" }];
  const two = trustedWorkdayFeedPolicy({ ...input, sources, diagnostics, candidates: pair });
  assert.equal(two.evidenceFor(undated)?.expiresAt, "2026-12-18T01:00:00.000Z");
  assert.equal(two.counts.corroborated, 2);
  assert.ok(trustedWorkdayFeedPolicy({ ...input, sources, diagnostics, candidates: pair, state: two.state, now: later }).evidenceFor(undated));
  // Once the second owner stops listing it, the three-day limit applies again.
  assert.equal(trustedWorkdayFeedPolicy({ ...input, sources, diagnostics, candidates: [undated], state: two.state, now: later }).evidenceFor(undated), undefined);
  // An unhealthy second feed does not corroborate.
  const unhealthy = diagnostics.map(row => row.name === "Second feed" ? { ...row, status: "failed" as const } : row);
  assert.equal(trustedWorkdayFeedPolicy({ ...input, sources, diagnostics: unhealthy, candidates: pair }).counts.corroborated, 0);
});

test("the Workday feed fallback is limited to the reviewed list owners approved on December 1, 2026", async () => {
  const { sources } = JSON.parse(await import("node:fs/promises").then(fs => fs.readFile(new URL("../data/sources.json", import.meta.url), "utf8"))) as { sources: JobSource[] };
  const owners = [...new Set(sources.filter(row => row.active && row.workdayFeedFallback).map(row => row.repository.split("/")[0].toLowerCase()))].sort();
  assert.deepEqual(owners, ["applyguy", "aprameyak", "dreamworkhq", "godlydonuts", "sndsh404", "vanshb03", "zshah101"]);
  for (const row of sources.filter(row => row.active && /^(Aprameya|Keryx)/.test(row.name))) assert.equal(row.workdayFeedFallback, true, row.name);
});
