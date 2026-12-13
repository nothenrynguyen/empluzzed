// Per-Pacific-day coverage rollup (ROADMAP C1). Each hourly refresh adds one run's
// deltas to the day it ran in, so one file answers "how many verified jobs did we
// add yesterday, and from where". Pure functions; the refresh script does the I/O.

export const COVERAGE_DAILY_MAX_DAYS = 120;

export type CoverageRun = {
  runAt: string;
  previousCurrent: { applyUrl: string; sources?: string[] }[];
  current: { applyUrl: string; sources?: string[] }[];
  held: { applyUrl: string }[];
  /** Jobs held for verification before this run; additions that come from here are restorations, not new finds. */
  previousHeld?: { applyUrl: string }[];
  removalCategories: Record<string, number>;
  verificationRequests: number;
  identity: (applyUrl: string) => string | null;
  /** Earlier removals a second refresh confirmed closed (C6): moved from unresolved to confirmed-closed on the day they left. */
  confirmedClosures?: { removedAt: string | null; count: number };
};

export type CoverageDay = {
  date: string;
  runs: number;
  verifiedAdded: number;
  /** Part of verifiedAdded that came back from the verification hold rather than being new. */
  restoredFromHeld: number;
  addedBySource: Record<string, number>;
  leftCurrent: number;
  movedToHeld: number;
  removalCategories: Record<string, number>;
  /** Part of removalCategories["confirmed-closed"] that a second refresh confirmed after an unresolved board absence. */
  confirmedOnRecheck?: number;
  verificationRequests: number;
  currentStart: number;
  currentEnd: number;
  net: number;
};

export type CoverageDailyHistory = { version: 1; timeZone: "America/Los_Angeles"; days: CoverageDay[] };

export function pacificDate(iso: string): string {
  const parts = new Intl.DateTimeFormat("en-CA", { timeZone: "America/Los_Angeles", year: "numeric", month: "2-digit", day: "2-digit" }).formatToParts(new Date(iso));
  const part = (type: string) => parts.find(p => p.type === type)!.value;
  return `${part("year")}-${part("month")}-${part("day")}`;
}

/** Groups a listing's sources into one family so additions can be credited. Direct employer boards win. */
export function sourceFamily(sources: string[] = []): string {
  if (sources.some(s => s.startsWith("Direct ATS"))) return "direct-ats";
  if (sources.includes("Employer recovery")) return "employer-recovery";
  if (sources.some(s => s.startsWith("USAJOBS"))) return "usajobs";
  const first = sources[0];
  if (!first) return "unknown";
  const name = first.toLowerCase().replace(/\b20\d\d\b/g, " ").replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "");
  return `feed:${name || "unnamed"}`;
}

export function emptyCoverageHistory(): CoverageDailyHistory {
  return { version: 1, timeZone: "America/Los_Angeles", days: [] };
}

export function updateCoverageDaily(history: CoverageDailyHistory | null | undefined, run: CoverageRun): CoverageDailyHistory {
  const base = history?.version === 1 && Array.isArray(history.days) ? history : emptyCoverageHistory();
  const keys = (rows: { applyUrl: string }[]) => new Set(rows.map(row => run.identity(row.applyUrl)).filter((key): key is string => !!key));
  const before = keys(run.previousCurrent);
  const after = keys(run.current);
  const held = keys(run.held);
  const wasHeld = keys(run.previousHeld ?? []);

  const addedBySource: Record<string, number> = {};
  let verifiedAdded = 0, restoredFromHeld = 0;
  const seen = new Set<string>();
  for (const job of run.current) {
    const key = run.identity(job.applyUrl);
    if (!key || before.has(key) || seen.has(key)) continue;
    seen.add(key);
    verifiedAdded++;
    if (wasHeld.has(key)) restoredFromHeld++;
    const family = sourceFamily(job.sources);
    addedBySource[family] = (addedBySource[family] ?? 0) + 1;
  }
  let leftCurrent = 0, movedToHeld = 0;
  for (const key of before) {
    if (after.has(key)) continue;
    leftCurrent++;
    if (held.has(key)) movedToHeld++;
  }

  const date = pacificDate(run.runAt);
  const days = base.days.filter(day => day.date !== date);
  const prior = base.days.find(day => day.date === date);
  const day: CoverageDay = prior ? { ...prior, addedBySource: { ...prior.addedBySource }, removalCategories: { ...prior.removalCategories } } : {
    date, runs: 0, verifiedAdded: 0, restoredFromHeld: 0, addedBySource: {}, leftCurrent: 0, movedToHeld: 0, removalCategories: {},
    verificationRequests: 0, currentStart: before.size, currentEnd: before.size, net: 0,
  };
  day.runs++;
  day.verifiedAdded += verifiedAdded;
  day.restoredFromHeld = (day.restoredFromHeld ?? 0) + restoredFromHeld;
  for (const [family, count] of Object.entries(addedBySource)) day.addedBySource[family] = (day.addedBySource[family] ?? 0) + count;
  day.leftCurrent += leftCurrent;
  day.movedToHeld += movedToHeld;
  for (const [category, count] of Object.entries(run.removalCategories)) if (count) day.removalCategories[category] = (day.removalCategories[category] ?? 0) + count;
  day.verificationRequests += run.verificationRequests;
  day.currentEnd = after.size;
  day.net = day.currentEnd - day.currentStart;

  days.push(day);
  const confirmed = run.confirmedClosures;
  const removalDay = confirmed?.count && confirmed.removedAt ? days.find(row => row.date === pacificDate(confirmed.removedAt!)) : undefined;
  if (removalDay) {
    const moved = Math.min(confirmed!.count, removalDay.removalCategories.unresolved ?? 0);
    if (moved) {
      removalDay.removalCategories = { ...removalDay.removalCategories, unresolved: removalDay.removalCategories.unresolved - moved,
        "confirmed-closed": (removalDay.removalCategories["confirmed-closed"] ?? 0) + moved };
      removalDay.confirmedOnRecheck = (removalDay.confirmedOnRecheck ?? 0) + moved;
    }
  }
  days.sort((a, b) => a.date.localeCompare(b.date));
  return { ...base, days: days.slice(-COVERAGE_DAILY_MAX_DAYS) };
}

/** Latest complete day and its 7-day trailing average of verified additions. */
export function coverageDailySummary(history: CoverageDailyHistory, today: string) {
  const complete = history.days.filter(day => day.date < today);
  const last7 = complete.slice(-7);
  const average = last7.length ? Math.round(last7.reduce((sum, day) => sum + day.verifiedAdded, 0) / last7.length) : null;
  return { yesterday: complete.at(-1) ?? null, sevenDayAverageVerifiedAdded: average, daysCounted: last7.length };
}
