import { test } from "node:test";
import assert from "node:assert/strict";
import { coverageDailySummary, pacificDate, sourceFamily, updateCoverageDaily, COVERAGE_DAILY_MAX_DAYS, type CoverageRun } from "../lib/coverage-daily";

const identity = (url: string) => url.replace(/\?.*$/, "");
const job = (n: number, sources = ["Direct ATS (Greenhouse)"]) => ({ applyUrl: `https://boards.example/${n}`, sources });
const run = (overrides: Partial<CoverageRun>): CoverageRun => ({
  runAt: "2026-12-06T18:00:00Z", previousCurrent: [], current: [], held: [], previousHeld: [],
  removalCategories: {}, verificationRequests: 0, identity, ...overrides,
});

test("days follow Pacific time, not UTC", () => {
  assert.equal(pacificDate("2026-12-07T06:20:58Z"), "2026-12-06");
  assert.equal(pacificDate("2026-12-07T08:00:00Z"), "2026-12-07");
  assert.equal(pacificDate("2026-07-01T06:59:00Z"), "2026-06-30");
});

test("source families credit direct boards first and name feeds without years", () => {
  assert.equal(sourceFamily(["Dreamwork New Grad US", "Direct ATS (Ashby)"]), "direct-ats");
  assert.equal(sourceFamily(["Employer recovery"]), "employer-recovery");
  assert.equal(sourceFamily(["USAJOBS selective review"]), "usajobs");
  assert.equal(sourceFamily(["Keryx Non-Software Summer 2027"]), "feed:keryx-non-software-summer");
  assert.equal(sourceFamily(["New-Grad-2027 2027"]), "feed:new-grad");
  assert.equal(sourceFamily([]), "unknown");
});

test("one run counts additions, restorations, removals and holds", () => {
  const history = updateCoverageDaily(null, run({
    previousCurrent: [job(1), job(2), job(3)],
    current: [job(1), job(4, ["Vansh Summer 2027"]), job(5), job(5)],
    held: [job(2)], previousHeld: [job(5)],
    removalCategories: { "confirmed-closed": 1, "verification-pending": 1, unresolved: 0 },
    verificationRequests: 150,
  }));
  assert.deepEqual(history.days, [{
    date: "2026-12-06", runs: 1, verifiedAdded: 2, restoredFromHeld: 1,
    addedBySource: { "feed:vansh-summer": 1, "direct-ats": 1 },
    leftCurrent: 2, movedToHeld: 1, removalCategories: { "confirmed-closed": 1, "verification-pending": 1 },
    verificationRequests: 150, currentStart: 3, currentEnd: 3, net: 0,
  }]);
});

test("runs on the same Pacific day accumulate and a new day starts fresh", () => {
  let history = updateCoverageDaily(null, run({ runAt: "2026-12-06T09:00:00Z", previousCurrent: [job(1)], current: [job(1), job(2)], verificationRequests: 10 }));
  history = updateCoverageDaily(history, run({ runAt: "2026-12-07T07:30:00Z", previousCurrent: [job(1), job(2)], current: [job(1), job(2), job(3)], verificationRequests: 5 }));
  history = updateCoverageDaily(history, run({ runAt: "2026-12-07T08:30:00Z", previousCurrent: [job(1), job(2), job(3)], current: [job(2), job(3)] }));
  assert.equal(history.days.length, 2);
  const [first, second] = history.days;
  assert.deepEqual([first.date, first.runs, first.verifiedAdded, first.verificationRequests, first.currentStart, first.currentEnd, first.net], ["2026-12-06", 2, 2, 15, 1, 3, 2]);
  assert.deepEqual([second.date, second.runs, second.verifiedAdded, second.leftCurrent, second.net], ["2026-12-07", 1, 0, 1, -1]);
});

test("history is bounded and the summary uses only complete days", () => {
  let history = updateCoverageDaily(null, run({}));
  const start = Date.parse("2026-01-01T20:00:00Z");
  for (let i = 0; i < COVERAGE_DAILY_MAX_DAYS + 10; i++)
    history = updateCoverageDaily(history, run({ runAt: new Date(start + i * 86400000).toISOString(), current: [job(i)] }));
  assert.equal(history.days.length, COVERAGE_DAILY_MAX_DAYS);
  const today = history.days.at(-1)!.date;
  const summary = coverageDailySummary(history, today);
  assert.equal(summary.yesterday?.date, history.days.at(-2)!.date);
  assert.equal(summary.daysCounted, 7);
  assert.equal(summary.sevenDayAverageVerifiedAdded, 1);
});

test("board absences confirmed on a second refresh move from unresolved to closed on the day they left (C6)", () => {
  let history = updateCoverageDaily(null, run({ runAt: "2026-12-07T07:30:00Z", previousCurrent: [job(1), job(2), job(3)], current: [job(3)],
    removalCategories: { unresolved: 2 } }));
  history = updateCoverageDaily(history, run({ runAt: "2026-12-07T08:30:00Z", previousCurrent: [job(3)], current: [job(3)],
    confirmedClosures: { removedAt: "2026-12-07T07:30:00Z", count: 5 } }));
  const day = history.days.find(row => row.date === "2026-12-06")!;
  assert.deepEqual(day.removalCategories, { unresolved: 0, "confirmed-closed": 2 });
  assert.equal(day.confirmedOnRecheck, 2);
  assert.equal(history.days.find(row => row.date === "2026-12-07")!.confirmedOnRecheck, undefined);
});
