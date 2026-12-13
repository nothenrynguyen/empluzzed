import { test } from "node:test";
import assert from "node:assert/strict";
import { buildHealthReport, employerChanges, weekOfCoverage } from "../scripts/health-report.mjs";
import { publishWeeklyHealth } from "../scripts/weekly-health-issue.mjs";

const now = new Date("2026-12-14T17:00:00Z"); // Monday 9:00 am PST
const jobs = (company, count) => Array.from({ length: count }, () => ({ company }));
const base = {
  now,
  coverageDaily: { days: ["2026-12-06", "2026-12-07", "2026-12-08", "2026-12-09", "2026-12-10", "2026-12-11", "2026-12-12", "2026-12-13", "2026-12-14"]
    .map(date => ({ date, verifiedAdded: 10, net: 2, leftCurrent: 8, removalCategories: { unresolved: 5, "confirmed-closed": 3 } })) },
  refreshReport: { completedAt: "2026-12-14T16:21:00Z", status: "degraded", boards: { records: [
    { id: "greenhouse:acme", company: "Acme", status: "failed", message: "404 " },
    { id: "workday:x.wd1.myworkdayjobs.com:x", company: "X", status: "failed", message: "Direct Workday collection is disabled." },
    { id: "ashby:ok", company: "Ok", status: "ok" },
  ] } },
  boardHistory: { boards: [{ provider: "greenhouse", key: "acme", company: "Acme", lastHealthyAt: "2026-12-10T00:00:00Z" }] },
  pinned: [{ provider: "greenhouse", key: "acme", company: "Acme" }],
  catalog: { sources: [{ id: "a", name: "Feed A", active: true }, { id: "b", name: "Feed B", active: false }] },
  sourceHealth: { sources: { a: { status: "failed", consecutiveFailures: 3 }, b: { status: "failed", consecutiveFailures: 9 } } },
};

test("a quiet week needs nothing and lists small breaks as able to wait", () => {
  const report = buildHealthReport({ ...base, previousJobs: [...jobs("TikTok", 40), ...jobs("Acme", 5), ...jobs("Other", 3000)], currentJobs: [...jobs("TikTok", 20), ...jobs("Acme", 8), ...jobs("Other", 3000)] });
  assert.equal(report.needsYou, false);
  assert.match(report.markdown, /Nothing needs you this week/);
  assert.match(report.markdown, /TikTok -20/);
  assert.match(report.markdown, /Acme \(greenhouse:acme\), pinned: 404, down 4 days/);
  assert.doesNotMatch(report.markdown, /Direct Workday/);
  assert.match(report.markdown, /Feed Feed A: failed, 3 failed daily checks/);
  assert.doesNotMatch(report.markdown, /Feed B/);
});

test("one employer losing 100+ jobs, a stopped refresh and repeated failures each need the owner", () => {
  const report = buildHealthReport({ ...base, failedRuns: 4, refreshReport: { ...base.refreshReport, completedAt: "2026-12-14T08:00:00Z" },
    previousJobs: [...jobs("TikTok", 186), ...jobs("Other", 5000)], currentJobs: [...jobs("TikTok", 0), ...jobs("Other", 5000)] });
  assert.equal(report.needsYou, true);
  assert.equal(report.needs.length, 3);
  assert.match(report.markdown, /3 things need you/);
  assert.match(report.markdown, /TikTok went from 186 to 0/);
  assert.match(report.markdown, /4 hourly refreshes failed/);
  assert.match(report.markdown, /looks stopped/);
});

test("a 5% fall in current jobs needs the owner even when spread across employers", () => {
  const previousJobs = Array.from({ length: 100 }, (_, index) => jobs(`Co${index}`, 10)).flat();
  const currentJobs = Array.from({ length: 100 }, (_, index) => jobs(`Co${index}`, 9)).flat();
  const report = buildHealthReport({ ...base, previousJobs, currentJobs });
  assert.equal(report.needs.length, 1);
  assert.match(report.needs[0], /fell from 1,000 to 900/);
});

test("the week uses the last seven whole Pacific days", () => {
  const week = weekOfCoverage(base.coverageDaily.days, "2026-12-14");
  assert.deepEqual([week.days, week.from, week.to, week.verifiedAdded, week.net], [7, "2026-12-07", "2026-12-13", 70, 14]);
  assert.deepEqual(week.removalCategories, { unresolved: 35, "confirmed-closed": 21 });
});

test("employer changes sort the largest loss and gain first", () => {
  const changes = employerChanges([...jobs("A", 5), ...jobs("B", 1)], [...jobs("A", 1), ...jobs("C", 4)]);
  assert.deepEqual(changes.losses.map(row => [row.company, row.change]), [["A", -4], ["B", -1]]);
  assert.deepEqual(changes.gains.map(row => [row.company, row.change]), [["C", 4]]);
});

test("each week opens one new report and closes last week's", async () => {
  const issues = [{ number: 3, body: "<!-- empluzzed-refresh-incident -->" }, { number: 50, body: "<!-- empluzzed-weekly-health -->\nold" }];
  const calls = [];
  const github = { paginate: async () => issues, rest: { issues: { listForRepo: () => {},
    create: async data => { calls.push(["create", data]); return { data: { number: 51 } }; },
    update: async data => { calls.push(["update", data]); } } } };
  const result = await publishWeeklyHealth({ github, context: { repo: { owner: "o", repo: "r" }, serverUrl: "https://github.com", runId: 9 }, title: "Weekly health", body: "Nothing needs you" });
  assert.deepEqual(result, { created: 51, closed: [50] });
  assert.equal(calls[0][0], "create");
  assert.deepEqual(calls[1], ["update", { owner: "o", repo: "r", issue_number: 50, state: "closed", state_reason: "completed" }]);
});

test("the weekly title says whether anything needs the owner", async () => {
  const { weeklyHealthTitle } = await import("../scripts/weekly-health-issue.mjs");
  assert.equal(weeklyHealthTitle(now, 0), "Weekly health Dec 14: nothing needs you");
  assert.equal(weeklyHealthTitle(now, 2), "Weekly health Dec 14: 2 things need you");
});
