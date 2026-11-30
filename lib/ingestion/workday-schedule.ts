import type { HealthOutcome } from "./source-health";

export type WorkdaySchedule = Record<string, { nextAttemptAt: string; failures: number; reason: string }>;

const HOUR = 3_600_000;
const MAX_DELAY = 24 * HOUR;

export function workdayCooldown(state: WorkdaySchedule, host: string, now: Date) {
  const entry = state[host];
  return entry && Date.parse(entry.nextAttemptAt) > now.getTime() ? entry : null;
}

/** Stable value in [0, 1) per host, so retries spread out without randomness in tests. */
export function workdayJitter(host: string): number {
  let hash = 0x811c9dc5;
  for (let index = 0; index < host.length; index += 1) {
    hash ^= host.charCodeAt(index);
    hash = Math.imul(hash, 0x01000193) >>> 0;
  }
  return hash / 2 ** 32;
}

export function recordWorkdayAttempt(state: WorkdaySchedule, host: string, outcome: HealthOutcome,
  now: Date, reason: string, retryAfterMs = 0): void {
  if (outcome === "healthy" || outcome === "partial") { delete state[host]; return; }
  if (outcome === "cooldown") return;
  const failures = Math.min(10, (state[host]?.failures ?? 0) + 1);
  // Keep retries within the existing 24-hour listing-evidence lifetime. Access
  // denials get a full day; rate limits back off from two to twelve hours.
  const hours = /^(401|403)\b/.test(reason) ? 24 : Math.min(outcome === "rate_limited" ? 12 : 6, (outcome === "rate_limited" ? 2 : 1) * 2 ** (failures - 1));
  // Spread each backoff across 80% to 120% of its base so hosts that failed in
  // the same run do not all expire, and retry, in the same burst.
  const spread = Math.min(MAX_DELAY, Math.round(hours * HOUR * (0.8 + 0.4 * workdayJitter(host))));
  const delay = Math.max(spread, Math.min(MAX_DELAY, Math.max(0, retryAfterMs)));
  state[host] = { failures, reason, nextAttemptAt: new Date(now.getTime() + delay).toISOString() };
}

/** True when a Workday result means the provider asked us to stop (401, 403 or 429). */
export function isWorkdayAccessPause(outcome: HealthOutcome, message: string): boolean {
  return outcome === "rate_limited" || /^(401|403|429)\b/.test(message);
}

export type WorkdayAttempt<R> =
  | { status: "fulfilled"; value: R }
  | { status: "rejected"; reason: unknown }
  | { status: "deferred"; reason: string };

/**
 * Canary-first Workday collection. One due host is probed alone. Only if the
 * provider accepts it do the rest run, in small batches with a pause between
 * them, and any access pause stops every remaining batch. Deferred boards make
 * no request this run and keep their existing schedule entry, so the next run
 * starts with a single probe again instead of a synchronized burst.
 */
export async function runWorkdayCanaryPlan<T, R>(items: T[], options: {
  hostOf: (item: T) => string;
  state: WorkdaySchedule;
  task: (item: T) => Promise<R>;
  paused: (result: WorkdayAttempt<R>) => boolean;
  batchSize?: number;
  pauseMs?: number;
  sleep?: (ms: number) => Promise<void>;
}): Promise<{ results: WorkdayAttempt<R>[]; canary: T | null; stopped: string | null }> {
  const { hostOf, state, task, paused, batchSize = 3, pauseMs = 3_000 } = options;
  const sleep = options.sleep ?? ((ms: number) => new Promise<void>(resolve => setTimeout(resolve, ms)));
  const results: WorkdayAttempt<R>[] = new Array(items.length);
  // Prefer a host in good standing, then the one whose cooldown expired longest ago.
  const order = items.map((_, index) => index).sort((a, b) => {
    const left = state[hostOf(items[a])]; const right = state[hostOf(items[b])];
    if (!left || !right) return Number(!!left) - Number(!!right);
    return Date.parse(left.nextAttemptAt) - Date.parse(right.nextAttemptAt);
  });
  const attempt = async (index: number) => {
    try { results[index] = { status: "fulfilled", value: await task(items[index]) }; }
    catch (reason) { results[index] = { status: "rejected", reason }; }
    return paused(results[index]);
  };
  let stopped: string | null = null;
  const [first, ...rest] = order;
  if (first !== undefined && await attempt(first)) stopped = hostOf(items[first]);
  for (let start = 0; start < rest.length && !stopped; start += batchSize) {
    if (pauseMs > 0) await sleep(pauseMs);
    const batch = rest.slice(start, start + batchSize);
    const pauses = await Promise.all(batch.map(attempt));
    const pausedIndex = batch.find((_, position) => pauses[position]);
    if (pausedIndex !== undefined) stopped = hostOf(items[pausedIndex]);
  }
  for (const index of order) {
    results[index] ??= { status: "deferred", reason: `Deferred: Workday paused requests at ${stopped}` };
  }
  return { results, canary: first === undefined ? null : items[first], stopped };
}
