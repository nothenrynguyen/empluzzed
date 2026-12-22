import { test } from "node:test";
import assert from "node:assert/strict";
import { buildWorkdayDaily, mayBeDailyJob, toDailyJob, workdayDailyKey, workdayDailyPolicy, type WorkdayDaily, type WorkdayDailyRow } from "../lib/ingestion/workday-daily";
import { assessCoverage } from "../lib/ingestion/coverage-guard";
import type { buildListingChanges } from "../lib/ingestion/listing-changes";
import type { PublicJob } from "../lib/jobs";

const now = new Date("2026-12-22T18:00:00Z");
const today = "2026-12-22T12:00:00.000Z", yesterday = "2026-12-21T12:00:00.000Z";
const url = (id: string, site = "External") => `https://acme.wd5.myworkdayjobs.com/en-US/${site}/job/Austin-TX/Software-Engineer-I_${id}`;
const row: WorkdayDailyRow = { url: url("JR12345"), title: "Software Engineer I", company: "Acme", location: "Austin, TX", country_iso: "US",
  posted_at: "2026-12-01T00:00:00+00:00", is_stale: false, employment_type: "FULL_TIME", commitment: null, description: "Build software." };
const none = new Set<string>();

test("the daily file only offers recent full-time or internship jobs whose title says early career", () => {
  assert.equal(mayBeDailyJob(row, now, none), true);
  for (const change of [{ title: "Senior Software Engineer" }, { title: "Store Associate" }, { employment_type: "PART_TIME" }, { country_iso: "IN" }, { is_stale: true },
    { posted_at: null }, { posted_at: "2027-01-01T00:00:00+00:00" }, { url: "https://example.com/job/1" }]) {
    assert.equal(mayBeDailyJob({ ...row, ...change }, now, none), false, JSON.stringify(change));
  }
  const old = { ...row, posted_at: "2026-06-01T00:00:00+00:00" };
  assert.equal(mayBeDailyJob(old, now, none), false);
  assert.equal(mayBeDailyJob(old, now, new Set([workdayDailyKey(old.url)!])), true);
});

test("a daily job needs a reviewed employer and never keeps its description", () => {
  const job = toDailyJob(row, [], [], () => true)!;
  assert.equal(job.category, "New grad");
  assert.equal(JSON.stringify(job).includes("Build software"), false);
  assert.equal(toDailyJob(row, [], [], () => false), null);
  assert.equal(toDailyJob({ ...row, description: "This is an unpaid role." }, [], [], () => true), null);
  assert.equal(toDailyJob({ ...row, description: "Requirements\nMinimum 5 years of experience" }, [], [], () => true), null);
  assert.match(toDailyJob({ ...row, location: "Headquarters" }, [], [], () => true)!.location, /United States$/);
});

const build = (previous: WorkdayDaily | null, datasetAt: string, listed: string[], extra: Partial<Parameters<typeof buildWorkdayDaily>[0]> = {}) => buildWorkdayDaily({
  previous, datasetAt, now: new Date(Date.parse(datasetAt) + 3_600_000), rows: 1_000_000,
  followed: new Map(["JR11111", "JR22222"].map(id => [workdayDailyKey(url(id))!, url(id)])), listed: new Set(listed.map(id => workdayDailyKey(url(id))!)),
  tenants: new Map([["acme", 100]]), sites: new Set(["acme.wd5.myworkdayjobs.com/external"]), jobs: [], ...extra });
const gone = { applyUrl: url("JR22222") }, open = { applyUrl: url("JR11111") };

test("a job closes only after two different daily files in a row lack it", () => {
  const first = build(null, yesterday, ["JR11111"]);
  assert.equal(workdayDailyPolicy(first, now).isClosed(gone), false);
  assert.equal(workdayDailyPolicy(build(first, yesterday, ["JR11111"]), now).isClosed(gone), false, "the same file twice is one miss");
  const second = workdayDailyPolicy(build(first, today, ["JR11111"]), now);
  assert.equal(second.isClosed(gone), true);
  assert.equal(second.isClosed(open), false);
  assert.equal(second.evidenceFor(open)?.observedAt, today);
  assert.equal(second.evidenceFor(gone), undefined);
  const back = build(first, today, ["JR11111", "JR22222"]);
  assert.deepEqual(back.absent, {});
});

test("a broken employer, site or file never closes jobs", () => {
  const first = build(null, yesterday, ["JR11111"]);
  for (const [name, listed, extra] of [["no followed job listed", [], {}], ["site missing", ["JR11111"], { sites: new Set<string>() }],
    ["employer lost most rows", ["JR11111"], { tenants: new Map([["acme", 40]]) }]] as const) {
    assert.equal(workdayDailyPolicy(build(first, today, [...listed], extra), now).isClosed(gone), false, name);
  }
  assert.throws(() => build(first, today, ["JR11111"], { rows: 600_000 }), /shrank/);
  assert.throws(() => build(null, today, ["JR11111"], { rows: 1_000 }), /shrank/);
  assert.throws(() => build(first, today, ["JR11111"], { now: new Date("2026-12-25T00:00:00Z") }), /not current/);
});

test("an old daily file adds, confirms and closes nothing", () => {
  const daily = build(build(null, yesterday, ["JR11111"]), today, ["JR11111"]);
  const stale = workdayDailyPolicy({ ...daily, jobs: [toDailyJob(row, [], [], () => true)!] }, new Date("2026-12-26T00:00:00Z"));
  assert.equal(stale.fresh, false);
  assert.deepEqual(stale.candidates, []);
  assert.equal(stale.evidenceFor(open), undefined);
  assert.equal(stale.isClosed(gone), false);
  assert.equal(workdayDailyPolicy(null, now).fresh, false);
});

test("many confirmed closures do not hide or trigger a policy-driven drop", () => {
  const jobs = Array.from({ length: 1000 }, (_, i) => ({ id: `${i}`, company: "Acme", title: "Software Engineer", category: "New grad", applyUrl: `https://example.com/jobs/${i}` } as PublicJob));
  const changes = (closed: number, policy: number) => ({ removed: jobs.slice(0, closed + policy).map((job, i) => ({ ...job, reason: i < closed ? "closed" : "pendingVerification" })) }) as unknown as ReturnType<typeof buildListingChanges>;
  const blocked = (closed: number, policy: number) => assessCoverage(jobs, jobs.slice(closed + policy), changes(closed, policy)).find(row => row.collection === "fulltime")!.blocked;
  assert.equal(blocked(200, 10), false);
  assert.equal(blocked(200, 60), true);
});
