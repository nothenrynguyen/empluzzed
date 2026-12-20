import { isInCollection } from "../job-collections";
import type { PublicJob } from "../jobs";
import type { buildListingChanges } from "./listing-changes";
import { workdayOpportunityIdentity } from "../workday-identity";
import { smartRecruitersOpportunityIdentity } from "../smartrecruiters";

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

export function assessCoverage(previous: PublicJob[], current: PublicJob[], changes: ReturnType<typeof buildListingChanges>) {
  return (["internships", "fulltime"] as const).map(collection => {
    const prior = previous.filter(job => isInCollection(job, collection));
    const ids = new Set(prior.map(job => job.id));
    const removed = changes.removed.filter(job => ids.has(job.id));
    const unexplained = removed.filter(job => ["not-returned-by-sources", "reason-unavailable"].includes(job.reason)).length;
    const count = current.filter(job => isInCollection(job, collection)).length;
    // Exact employer URL aliases are rows, not separate opportunities. Compaction
    // must not resemble a policy-driven loss while real removals stay gated.
    const identity = (job: PublicJob) => workdayOpportunityIdentity(job.applyUrl) ?? smartRecruitersOpportunityIdentity(job.applyUrl) ?? job.id;
    const previousOpportunities = new Set(prior.map(identity)).size;
    const currentOpportunities = new Set(current.filter(job => isInCollection(job, collection)).map(identity)).size;
    const largeDrop = previousOpportunities - currentOpportunities >= Math.max(50, Math.ceil(previousOpportunities * 0.05));
    const policyCut = largeDrop && (removed.length === 0 || removed.some(job => !["closed", "expired", "deduplicated", "absent-from-employer-board"].includes(job.reason)));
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
