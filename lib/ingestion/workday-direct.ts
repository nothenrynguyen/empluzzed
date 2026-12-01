// Roadmap C2 closeout (December 1, 2026): every direct Workday source has
// answered 401/403/429 since about November 14, including the canary-first
// paced retry. Direct Workday collection is therefore off by default. Workday
// jobs still arrive through feeds (roadmap C9). Downstream outage handling is
// unchanged: disabled boards are still recorded as failed so prior Workday
// jobs are held, never treated as closed. Set WORKDAY_DIRECT_COLLECTION=on to
// resume the canary-first schedule.
export const WORKDAY_DISABLED_MESSAGE = "Direct Workday collection is disabled (provider-blocked since November 2026).";

export function workdayDirectCollectionEnabled(env: Record<string, string | undefined> = process.env): boolean {
  return env.WORKDAY_DIRECT_COLLECTION === "on";
}
