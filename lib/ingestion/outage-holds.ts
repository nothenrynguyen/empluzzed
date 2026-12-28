import type { PublicJob } from "../jobs";
import { opportunityIdentity } from "../source-normalization";
import type { buildListingChanges } from "./listing-changes";

import { preserveSmartRecruitersJobIds } from "./preserve-job-ids";

type Changes = ReturnType<typeof buildListingChanges>;
type Removal = Changes["removedOpportunities"][number];

export function outageHoldSource(row: Removal): string | null {
  const e = row.evidence;
  if (!e || e.board?.retired || ["confirmed-closed", "scope-exclusion", "deduplicated"].includes(row.category)) return null;
  if (e.screening.some(s => ["closed", "role", "location", "employer", "expired", "source-permission"].includes(s.reason))
    || e.workdayChecks.some(c => c.status === "closed" || c.status === "ineligible")
    || e.postingCheck?.currentRun && e.postingCheck.status === "closed"
    || e.board?.membership === "absent") return null;
  // A known positive result with an unexplained admission failure needs
  // investigation, not an outage exception.
  if (e.workdayChecks.some(c => c.status === "live") || e.postingCheck?.currentRun && e.postingCheck.status === "live"
    || e.board?.membership === "present") return null;
  if (e.recoveryDenial) return "Employer recovery";
  if (e.board?.outage) return e.board.id;
  const failed = e.sources.find(s => s.status === "failed" && s.outage);
  if (failed) return failed.diagnosticName ?? failed.name;
  const posting = e.postingCheck;
  if (posting?.currentRun && posting.status === "unknown" && (posting.httpStatus === null
    || [401, 403, 408, 429].includes(posting.httpStatus) || posting.httpStatus >= 500)) return "Employer posting check";
  return null;
}

export function buildOutageHolds(previous: PublicJob[], changes: Changes, now: Date,
  lastPositiveAt: (job: PublicJob) => string | null = job => job.lastVerifiedAt ?? null): PublicJob[] {
  const prior = new Map(previous.map(job => [opportunityIdentity(job.applyUrl), job]));
  return preserveSmartRecruitersJobIds(changes.removedOpportunities.flatMap(row => {
    const source = outageHoldSource(row), job = prior.get(row.identity);
    if (!source || !job) return [];
    const old = job.verification;
    const positive = old?.lastVerifiedAt ?? lastPositiveAt(job);
    const validPositive = positive && Number.isFinite(Date.parse(positive)) && Date.parse(positive) <= now.getTime() ? positive : null;
    return [{...job, lastVerifiedAt: validPositive, verification: {
      status: "awaiting" as const, since: old?.since ?? now.toISOString(), lastVerifiedAt: validPositive,
      checkedAt: now.toISOString(), reason: "source-unavailable" as const, source,
    }}];
  }), previous);
}

// Added to a held job after buildOutageHolds, by first-publication dates and
// direct Apply links. They carry no availability evidence, so a hold may differ
// here from the one the evidence proves.
const DISPLAY_FIELDS = new Set(["firstPublishedAt", "directApplyUrl"]);

/** Same hold as the evidence proves, whatever the field order. Every field except the ones below must match. */
function matchesApprovedHold(job: PublicJob, approved: PublicJob): boolean {
  const a = job as unknown as Record<string, unknown>, b = approved as unknown as Record<string, unknown>;
  return [...new Set([...Object.keys(a), ...Object.keys(b)])].every(field => {
    if (DISPLAY_FIELDS.has(field)) return true;
    // Conflicting published aliases may be released from a hold, never added.
    if (field === "previousIds") return (job.previousIds ?? []).every(old => approved.previousIds?.includes(old));
    return JSON.stringify(a[field]) === JSON.stringify(b[field]);
  });
}

export function validateOutageHolds(previous: PublicJob[], current: PublicJob[], holds: PublicJob[], changes: Changes, now: Date,
  lastPositiveAt?: (job: PublicJob) => string | null) {
  const expected = new Map(buildOutageHolds(previous, changes, now, lastPositiveAt).map(job => [opportunityIdentity(job.applyUrl), job]));
  const active = new Set(current.map(job => opportunityIdentity(job.applyUrl)));
  const seen = new Set<string | null>();
  for (const job of holds) {
    const id = opportunityIdentity(job.applyUrl), approved = expected.get(id);
    if (!approved || active.has(id) || seen.has(id) || job.id !== approved.id
      || job.verification?.status !== "awaiting" || job.verification.source !== approved.verification?.source
      || job.verification.checkedAt !== now.toISOString() || !matchesApprovedHold(job, approved))
      throw new Error(`Unproven outage hold: publication blocked. ${job.company}: ${job.title} (${job.applyUrl})`);
    seen.add(id);
  }
}
