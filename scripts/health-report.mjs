// Weekly health report: one short summary that says whether anything needs the
// owner. Dependency-free so the weekly workflow runs it without `npm ci`.
//
// Usage: node scripts/health-report.mjs --previous-jobs=<path> --failed-runs=<n> --out=<path>
import { appendFile, readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import { pathToFileURL } from "node:url";

// One employer losing this many current jobs in a week is worth a look.
// Smaller single-source breaks are listed but do not need the owner.
export const EMPLOYER_LOSS_THRESHOLD = 100;
// A week-over-week fall in current jobs this large needs the owner.
export const TOTAL_DROP_SHARE = 0.05;
// Hourly refreshes retry on their own, so a few failures are noise.
export const FAILED_RUN_THRESHOLD = 3;
// The hourly refresh normally completes every hour.
export const STALE_REFRESH_HOURS = 6;

const PACIFIC = "America/Los_Angeles";

export function pacificTime(iso) {
  if (!iso) return "unknown";
  return new Intl.DateTimeFormat("en-US", { timeZone: PACIFIC, month: "short", day: "numeric", hour: "numeric", minute: "2-digit", timeZoneName: "short" }).format(new Date(iso));
}

export function pacificDay(date) {
  return new Intl.DateTimeFormat("en-CA", { timeZone: PACIFIC, year: "numeric", month: "2-digit", day: "2-digit" }).format(date);
}

function countByCompany(jobs) {
  const counts = new Map();
  for (const job of jobs ?? []) counts.set(job.company, (counts.get(job.company) ?? 0) + 1);
  return counts;
}

export function employerChanges(previousJobs, currentJobs) {
  const before = countByCompany(previousJobs);
  const after = countByCompany(currentJobs);
  const companies = new Set([...before.keys(), ...after.keys()]);
  const rows = [...companies].map(company => ({ company, before: before.get(company) ?? 0, after: after.get(company) ?? 0 }))
    .map(row => ({ ...row, change: row.after - row.before }));
  return {
    losses: rows.filter(row => row.change < 0).sort((a, b) => a.change - b.change || a.company.localeCompare(b.company)),
    gains: rows.filter(row => row.change > 0).sort((a, b) => b.change - a.change || a.company.localeCompare(b.company)),
  };
}

export function weekOfCoverage(days, today) {
  // Whole Pacific days only: today's row is still filling in.
  const complete = (days ?? []).filter(day => day.date < today).slice(-7);
  const removalCategories = {};
  for (const day of complete) for (const [category, count] of Object.entries(day.removalCategories ?? {})) removalCategories[category] = (removalCategories[category] ?? 0) + count;
  return {
    days: complete.length,
    from: complete[0]?.date ?? null,
    to: complete.at(-1)?.date ?? null,
    verifiedAdded: complete.reduce((sum, day) => sum + (day.verifiedAdded ?? 0), 0),
    net: complete.reduce((sum, day) => sum + (day.net ?? 0), 0),
    leftCurrent: complete.reduce((sum, day) => sum + (day.leftCurrent ?? 0), 0),
    removalCategories,
  };
}

// Direct Workday collection is off on purpose (provider-blocked); those
// boards are not broken sources and stay out of the list.
const DISABLED_ON_PURPOSE = /collection is disabled/i;

function boardKey(board) {
  return board.provider === "lever" ? `lever:api.lever.co:${board.key.toLowerCase()}` : `${board.provider}:${board.key.toLowerCase()}`;
}

export function brokenBoards(boardRecords, boardHistory, pinned, now) {
  const pinnedIds = new Set((pinned ?? []).map(boardKey));
  const history = new Map((boardHistory?.boards ?? []).map(board => [boardKey(board), board]));
  return (boardRecords ?? []).filter(record => record.status === "failed" && !DISABLED_ON_PURPOSE.test(record.message ?? "")).map(record => {
    const lastHealthyAt = history.get(record.id)?.lastHealthyAt ?? null;
    const daysDown = lastHealthyAt ? Math.floor((now - new Date(lastHealthyAt)) / 86_400_000) : null;
    return { id: record.id, company: record.company, message: record.message ?? "", pinned: pinnedIds.has(record.id), lastHealthyAt, daysDown };
  }).sort((a, b) => (b.daysDown ?? Infinity) - (a.daysDown ?? Infinity) || a.company.localeCompare(b.company));
}

export function brokenFeeds(catalog, health) {
  return (catalog?.sources ?? []).filter(source => source.active).map(source => ({ source, record: health?.sources?.[source.id] }))
    .filter(({ record }) => record && record.status !== "healthy")
    .map(({ source, record }) => ({ name: source.name, status: record.status, consecutiveFailures: record.consecutiveFailures ?? 0, consecutiveEmpty: record.consecutiveEmpty ?? 0, lastSuccessAt: record.lastSuccessAt }));
}

export function buildHealthReport({ now = new Date(), coverageDaily, refreshReport, currentJobs, previousJobs, boardHistory, pinned, catalog, sourceHealth, failedRuns = 0, previousSnapshotAt = null }) {
  const needs = [];
  const notes = [];
  const week = weekOfCoverage(coverageDaily?.days, pacificDay(now));
  const current = currentJobs?.length ?? 0;
  const before = previousJobs ? previousJobs.length : null;

  const refreshedAt = refreshReport?.completedAt ?? null;
  const hoursSinceRefresh = refreshedAt ? (now - new Date(refreshedAt)) / 3_600_000 : Infinity;
  if (hoursSinceRefresh > STALE_REFRESH_HOURS) needs.push(`The last finished refresh was ${pacificTime(refreshedAt)}, so the hourly refresh looks stopped. Check the Sync verified jobs workflow and the hourly scheduler.`);
  if (failedRuns >= FAILED_RUN_THRESHOLD) needs.push(`${failedRuns} hourly refreshes failed this week. Open the latest failed run in the Sync verified jobs workflow.`);
  if (before !== null && before > 0 && (before - current) / before >= TOTAL_DROP_SHARE) needs.push(`Current jobs fell from ${before.toLocaleString("en-US")} to ${current.toLocaleString("en-US")} this week (${Math.round((before - current) / before * 100)}%).`);

  const changes = previousJobs ? employerChanges(previousJobs, currentJobs) : { losses: [], gains: [] };
  for (const loss of changes.losses.filter(row => -row.change >= EMPLOYER_LOSS_THRESHOLD)) {
    needs.push(`${loss.company} went from ${loss.before} to ${loss.after} current jobs. If ${loss.company} did not really close them, its source probably broke.`);
  }

  const boards = brokenBoards(refreshReport?.boards?.records, boardHistory, pinned, now);
  const feeds = brokenFeeds(catalog, sourceHealth);
  if (failedRuns > 0 && failedRuns < FAILED_RUN_THRESHOLD) notes.push(`${failedRuns} hourly refresh${failedRuns === 1 ? "" : "es"} failed and the next one recovered.`);

  const lines = [];
  lines.push(needs.length ? `**${needs.length} thing${needs.length === 1 ? "" : "s"} need${needs.length === 1 ? "s" : ""} you this week.**` : "**Nothing needs you this week.** empluzzed refreshed on its own.");
  lines.push("");
  if (needs.length) { for (const item of needs) lines.push(`- ${item}`); lines.push(""); }

  lines.push("## This week");
  lines.push("");
  lines.push(`- **Current jobs:** ${current.toLocaleString("en-US")}${before !== null ? ` (${current - before >= 0 ? "+" : ""}${(current - before).toLocaleString("en-US")} since ${pacificTime(previousSnapshotAt)})` : ""}`);
  if (week.days) lines.push(`- **Verified additions:** ${week.verifiedAdded.toLocaleString("en-US")} over ${week.days} days (${week.from} to ${week.to}), net ${week.net >= 0 ? "+" : ""}${week.net.toLocaleString("en-US")}`);
  if (week.days) {
    const categories = Object.entries(week.removalCategories).sort((a, b) => b[1] - a[1]).map(([category, count]) => `${category} ${count}`).join(", ");
    lines.push(`- **Jobs that left:** ${week.leftCurrent.toLocaleString("en-US")}${categories ? ` (${categories})` : ""}`);
  }
  lines.push(`- **Last refresh:** ${pacificTime(refreshedAt)}, ${refreshReport?.status ?? "unknown"}`);
  lines.push(`- **Failed hourly refreshes:** ${failedRuns}`);
  lines.push("");

  const smallerLosses = changes.losses.filter(row => -row.change < EMPLOYER_LOSS_THRESHOLD && -row.change >= 10).slice(0, 8);
  if (changes.gains.length || smallerLosses.length) {
    lines.push("## Employers that moved");
    lines.push("");
    if (changes.gains.length) lines.push(`- **Most added:** ${changes.gains.slice(0, 5).map(row => `${row.company} +${row.change}`).join(", ")}`);
    if (smallerLosses.length) lines.push(`- **Lost 10 or more (can wait):** ${smallerLosses.map(row => `${row.company} ${row.change}`).join(", ")}`);
    lines.push("");
  }

  if (boards.length || feeds.length) {
    lines.push("## Broken sources (can wait)");
    lines.push("");
    lines.push(`Single broken sources do not need you unless an employer above lost ${EMPLOYER_LOSS_THRESHOLD} or more jobs. Pinned boards that stay down for 14 days are unpinned automatically.`);
    lines.push("");
    for (const board of boards.slice(0, 15)) lines.push(`- ${board.company} (${board.id})${board.pinned ? ", pinned" : ""}: ${(board.message || "failed").trim().replace(/\.$/, "")}${board.daysDown !== null ? `, down ${board.daysDown} day${board.daysDown === 1 ? "" : "s"}` : ", never healthy"}`);
    if (boards.length > 15) lines.push(`- ${boards.length - 15} more boards failed`);
    for (const feed of feeds) lines.push(`- Feed ${feed.name}: ${feed.status}${feed.consecutiveFailures ? `, ${feed.consecutiveFailures} failed daily checks in a row` : ""}${feed.consecutiveEmpty ? `, empty ${feed.consecutiveEmpty} checks in a row` : ""}`);
    lines.push("");
  }
  for (const note of notes) lines.push(note);
  if (notes.length) lines.push("");
  lines.push(`Thresholds: one employer losing ${EMPLOYER_LOSS_THRESHOLD}+ jobs, current jobs falling ${TOTAL_DROP_SHARE * 100}%+, ${FAILED_RUN_THRESHOLD}+ failed refreshes, or no refresh for ${STALE_REFRESH_HOURS}+ hours. Set in \`scripts/health-report.mjs\`.`);

  return { needsYou: needs.length > 0, needs, markdown: `${lines.join("\n")}\n` };
}

function argument(name) {
  const prefix = `--${name}=`;
  return process.argv.find(value => value.startsWith(prefix))?.slice(prefix.length);
}

async function readJson(file, fallback) {
  try { return JSON.parse(await readFile(file, "utf8")); }
  catch (error) { if (error.code === "ENOENT" && fallback !== undefined) return fallback; throw error; }
}

async function main() {
  const root = path.resolve(import.meta.dirname, "..");
  const previousPath = argument("previous-jobs");
  const previous = previousPath ? await readJson(previousPath, null) : null;
  const current = await readJson(path.join(root, "public/jobs.json"));
  const report = buildHealthReport({
    coverageDaily: await readJson(path.join(root, "data/coverage-daily.json"), { days: [] }),
    refreshReport: await readJson(path.join(root, "data/refresh-report.json"), null),
    currentJobs: current.jobs,
    previousJobs: previous?.jobs ?? null,
    previousSnapshotAt: previous?.generatedAt ?? null,
    boardHistory: await readJson(path.join(root, "data/board-history.json"), { boards: [] }),
    pinned: await readJson(path.join(root, "data/pinned-boards.json"), []),
    catalog: await readJson(path.join(root, "data/sources.json"), { sources: [] }),
    sourceHealth: await readJson(path.join(root, "data/source-health.json"), { sources: {} }),
    failedRuns: Number(argument("failed-runs") ?? 0) || 0,
  });
  const out = argument("out") ?? path.join(root, ".cache/health-report.md");
  await writeFile(out, report.markdown);
  if (process.env.GITHUB_OUTPUT) await appendFile(process.env.GITHUB_OUTPUT, `needs_you=${report.needsYou}\nneeds_count=${report.needs.length}\n`);
  console.log(report.markdown);
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) await main();
