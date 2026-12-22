import { isInCollection } from "../job-collections";
import type { PublicJob } from "../jobs";
import type { buildListingChanges } from "./listing-changes";
import { workdayOpportunityIdentity } from "../workday-identity";
import { smartRecruitersOpportunityIdentity } from "../smartrecruiters";
import { opportunityIdentity } from "../source-normalization";

export const employerKey = (company: string) => (company ?? "").trim().toLowerCase();
const unexplainedReasons = ["not-returned-by-sources", "reason-unavailable"];

/**
 * A feed that loaded normally but no longer lists an employer at all has
 * withdrawn that employer (for example Dreamwork dropping all 98 Northwestern
 * Mutual rows on December 18, 2026). That is the feed's own decision, not an
 * outage or a parser break, so it should not block the whole refresh. A job
 * qualifies only when every source that listed it loaded with rows this run
 * and none of them returns any row for the same employer.
 */
export function sourceWithdrawals(
  candidates: { source: string; company: string }[],
  diagnostics: { name: string; status: string; rows?: number | null; outcome?: string | null }[],
) {
  const key = (source: string, company: string) => `${source}\u0000${company.trim().toLowerCase()}`;
  const listed = new Set(candidates.map(row => key(row.source, row.company)));
  const healthy = new Set(diagnostics.filter(row => row.status === "ok" && (row.rows ?? 0) > 0 && (!row.outcome || row.outcome === "healthy")).map(row => row.name));
  return (job: PublicJob) => {
    const sources = job.sources ?? [];
    return sources.length > 0 && sources.every(source => healthy.has(source) && !listed.has(key(source, job.company)));
  };
}

/**
 * Contained employers are judged separately (see planContainment), so the
 * guard measures the rest of the board without them.
 */
export function assessCoverage(previous: PublicJob[], current: PublicJob[], changes: ReturnType<typeof buildListingChanges>, contained: ReadonlySet<string> = new Set()) {
  const judged = (job: { company: string }) => contained.size === 0 || !contained.has(employerKey(job.company));
  previous = previous.filter(judged);
  current = current.filter(judged);
  return (["internships", "fulltime"] as const).map(collection => {
    const prior = previous.filter(job => isInCollection(job, collection));
    const ids = new Set(prior.map(job => job.id));
    const removed = changes.removed.filter(job => ids.has(job.id) && judged(job));
    const unexplained = removed.filter(job => unexplainedReasons.includes(job.reason)).length;
    const count = current.filter(job => isInCollection(job, collection)).length;
    // Exact employer URL aliases are rows, not separate opportunities. Compaction
    // must not resemble a policy-driven loss while real removals stay gated.
    const identity = (job: PublicJob) => workdayOpportunityIdentity(job.applyUrl) ?? smartRecruitersOpportunityIdentity(job.applyUrl) ?? job.id;
    const previousOpportunities = new Set(prior.map(identity)).size;
    const currentOpportunities = new Set(current.filter(job => isInCollection(job, collection)).map(identity)).size;
    const largeDrop = previousOpportunities - currentOpportunities >= Math.max(50, Math.ceil(previousOpportunities * 0.05));
    // Explained closures may be large on their own (the daily Workday file can
    // clear hundreds at once), so only the rest of the drop is judged.
    const isExplained = (job: (typeof removed)[number]) => ["closed", "expired", "deduplicated", "absent-from-employer-board"].includes(job.reason);
    const explained = new Set(removed.filter(isExplained).map(job => opportunityIdentity(job.applyUrl))).size;
    const policyCut = largeDrop && (removed.length === 0 || removed.some(job => !isExplained(job))
      && previousOpportunities - currentOpportunities - explained >= Math.max(50, Math.ceil(previousOpportunities * 0.05)));
    return { collection, previous: prior.length, current: count, removed: removed.length, unexplained,
      previousOpportunities, currentOpportunities,
      largeDrop,
      blocked: policyCut || unexplained >= Math.max(25, Math.ceil(prior.length * 0.02)) };
  });
}

export function assertCoverageSafe(coverage: ReturnType<typeof assessCoverage>) {
  const blocked = coverage.filter(row => row.blocked);
  if (blocked.length) throw new Error(`Refusing unexplained or policy-driven coverage loss: ${blocked.map(row => `${row.collection}: ${row.unexplained} unexplained removals (${row.previous} -> ${row.current})`).join("; ")}. Inspect listing changes before publishing.`);
}

/** Most employers one refresh may set aside before the loss counts as a mass wipe. */
export const MAX_CONTAINED_EMPLOYERS = 3;
/** Set-aside employers may not hold more than this share of the prior board. */
export const MAX_CONTAINED_SHARE = 0.15;
/** How long an employer's last good listings stay live while set aside. */
export const CONTAINMENT_LIVE_HOURS = 72;

export type ContainmentPlan = ReturnType<typeof planContainment>;

/**
 * When the guard would block, a few employers usually explain the whole loss
 * (December 18, 2026: one feed dropped all 98 Northwestern Mutual internships
 * and every refresh stalled for 28 hours). Instead of holding the entire board,
 * set aside the employers with the most unexplained removals, keep their last
 * good listings live for CONTAINMENT_LIVE_HOURS after their last positive
 * verification, and publish everything else. The rest of the board must then
 * pass the unchanged guard on its own. A loss spread over more than
 * MAX_CONTAINED_EMPLOYERS employers, or one bigger than MAX_CONTAINED_SHARE of
 * the prior board, is a mass wipe and still blocks publication.
 */
export function planContainment(previous: PublicJob[], tracked: PublicJob[], changes: ReturnType<typeof buildListingChanges>, now: Date) {
  const none = { employers: [] as { key: string; company: string; unexplained: number; restored: number; liveUntil: string | null }[], contained: new Set<string>(), restore: [] as PublicJob[] };
  if (!assessCoverage(previous, tracked, changes).some(row => row.blocked)) return none;
  const unexplained = changes.removed.filter(job => unexplainedReasons.includes(job.reason));
  const groups = [...Map.groupBy(unexplained, job => employerKey(job.company))]
    .map(([key, rows]) => ({ key, company: rows[0].company, count: new Set(rows.map(row => opportunityIdentity(row.applyUrl))).size }))
    .sort((a, b) => b.count - a.count || a.key.localeCompare(b.key));
  const contained = new Set<string>();
  for (const group of groups.slice(0, MAX_CONTAINED_EMPLOYERS)) {
    contained.add(group.key);
    if (!assessCoverage(previous, tracked, changes, contained).some(row => row.blocked)) break;
  }
  if (assessCoverage(previous, tracked, changes, contained).some(row => row.blocked)) return none;
  const containedPrior = previous.filter(job => contained.has(employerKey(job.company)));
  if (containedPrior.length > previous.length * MAX_CONTAINED_SHARE) return none;
  const trackedIds = new Set(tracked.map(job => opportunityIdentity(job.applyUrl)));
  const removedIds = new Set(unexplained.map(job => opportunityIdentity(job.applyUrl)));
  const seen = new Set<string | null>();
  const liveUntil = (job: PublicJob) => {
    const positive = Date.parse(job.lastVerifiedAt ?? "");
    return Number.isFinite(positive) && positive <= now.getTime() ? positive + CONTAINMENT_LIVE_HOURS * 3600_000 : null;
  };
  // Only listings that were current keep their last good version live. A held
  // listing never becomes current this way, and an expired one stays removed.
  const restore = containedPrior.filter(job => {
    const id = opportunityIdentity(job.applyUrl);
    const until = liveUntil(job);
    if (!id || seen.has(id) || trackedIds.has(id) || !removedIds.has(id) || job.verification || until === null || until <= now.getTime()) return false;
    seen.add(id);
    return true;
  });
  const employers = groups.filter(group => contained.has(group.key)).map(group => {
    const rows = restore.filter(job => employerKey(job.company) === group.key);
    const until = Math.max(...rows.map(job => liveUntil(job)!));
    return { key: group.key, company: group.company, unexplained: group.count, restored: rows.length, liveUntil: rows.length ? new Date(until).toISOString() : null };
  });
  return { employers, contained, restore };
}
