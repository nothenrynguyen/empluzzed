// One-off: rebuild data/coverage-daily.json from the published refresh commits in git
// history, so the C1 scoreboard starts with real days instead of empty.
// Usage: npx tsx scripts/backfill-coverage-daily.ts <since-iso> (needs history back to the commit before <since>).
import { execFileSync } from "node:child_process";
import { writeFile } from "node:fs/promises";
import { updateCoverageDaily, type CoverageDailyHistory } from "../lib/coverage-daily";
import { opportunityIdentity } from "../lib/source-normalization";

const since = process.argv[2];
if (!since) throw new Error("Pass the first UTC time to include, for example 2026-11-30T08:00:00Z.");
const git = (...args: string[]) => execFileSync("git", args, { encoding: "utf8", maxBuffer: 1 << 30 });
const showJson = <T>(commit: string, file: string): T | null => { try { return JSON.parse(git("show", `${commit}:${file}`)) as T; } catch { return null; } };

type Snapshot = { generatedAt: string; jobs: { applyUrl: string; sources?: string[] }[]; awaitingVerification?: { applyUrl: string }[] };
const commits = git("log", "--reverse", "--format=%H", "origin/main", "--", "public/jobs.json").trim().split("\n");
let history: CoverageDailyHistory | null = null;
let previous: Snapshot | null = null;
for (const commit of commits) {
  const snapshot = showJson<Snapshot>(commit, "public/jobs.json");
  if (!snapshot) continue;
  if (previous && snapshot.generatedAt >= since && snapshot.generatedAt !== previous.generatedAt) {
    const changes = showJson<{ categoryCounts?: Record<string, number> }>(commit, "data/listing-changes.json");
    const report = showJson<{ verification?: { requests?: number }[] }>(commit, "data/refresh-report.json");
    history = updateCoverageDaily(history, {
      runAt: snapshot.generatedAt, previousCurrent: previous.jobs, current: snapshot.jobs, held: snapshot.awaitingVerification ?? [], previousHeld: previous.awaitingVerification ?? [],
      removalCategories: changes?.categoryCounts ?? {}, identity: opportunityIdentity,
      verificationRequests: (report?.verification ?? []).reduce((sum, row) => sum + (row.requests ?? 0), 0),
    });
  }
  previous = snapshot;
}
if (!history) throw new Error("No published refreshes found after the start time.");
await writeFile("data/coverage-daily.json", `${JSON.stringify(history, null, 2)}\n`);
for (const day of history.days) console.log(`${day.date}: runs ${day.runs}, +${day.verifiedAdded} verified (${day.restoredFromHeld} restored from held), -${day.leftCurrent} left current (${day.movedToHeld} to held), net ${day.net}, requests ${day.verificationRequests}`);
