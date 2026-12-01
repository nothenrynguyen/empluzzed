import type { JobSource } from "../source-catalog";
import type { CandidateJob } from "../source-normalization";
import type { BoardRefreshDiagnostic, SourceRefreshDiagnostic } from "./types";
import { workdayOpportunityIdentity } from "../workday-identity";
import { employerBoardIdentity } from "./reviewed-employer-coverage";

export type TrustedFeedState = Record<string, { firstSeenAt: string; expiresAt: string; postedAt?: string }>;

// Roadmap C9 follow-up (option 2, December 1, 2026). Direct Workday is
// provider-blocked, so a current feed listing is the only availability signal.
// A dated listing is trusted until 30 days after the earliest posting date ever
// seen for it. An undated listing gets 3 days from first sighting, or 30 days
// when feeds from at least two different repository owners list it in the
// same refresh. Deadlines derive only from the first sighting and the earliest
// date, so refetches, reposted dates, renames and extra copies of one feed
// never extend them.
const DAY = 86_400_000;
export const TRUSTED_FEED_DATED_DAYS = 30;
export const TRUSTED_FEED_UNDATED_DAYS = 3;
export const TRUSTED_FEED_CORROBORATED_DAYS = 30;
const owner = (repository: string) => repository.split("/")[0].toLowerCase();

// This grants temporary availability evidence only. Employer quality, scope,
// permissions, closures and admission checks remain the caller's responsibility.
export function trustedWorkdayFeedPolicy(input: {
  sources: JobSource[]; diagnostics: SourceRefreshDiagnostic[];
  boards: BoardRefreshDiagnostic[]; candidates: CandidateJob[];
  state: TrustedFeedState; now: Date;
}) {
  const { now } = input;
  if (!input.state || typeof input.state !== "object" || Array.isArray(input.state)
    || Object.entries(input.state).some(([key, row]) => !key.startsWith("workday:") || !row
      || !Number.isFinite(Date.parse(row.firstSeenAt)) || !Number.isFinite(Date.parse(row.expiresAt))
      || Date.parse(row.firstSeenAt) > now.getTime()
      || row.postedAt !== undefined && !Number.isFinite(Date.parse(row.postedAt)))) {
    throw new Error("Invalid trusted-feed observation state");
  }
  const allowed = new Map(input.sources.filter(source => source.active && source.workdayFeedFallback)
    .map(source => [source.name, source]));
  const healthy = new Set(input.diagnostics.filter(row => row.status === "ok" && row.rows > 0
    && (!row.outcome || row.outcome === "healthy") && !row.detailFailures).map(row => row.name));
  const outages = new Set(input.boards.filter(row => row.provider === "workday" && row.id
    && !/^(?:404|410)\b/.test(row.message ?? "") && (row.status === "failed"
      || ["cooldown", "rate_limited", "unavailable", "partial"].includes(row.outcome ?? ""))).map(row => row.id));
  const state = structuredClone(input.state);
  const observations = new WeakMap<CandidateJob, { kind: "trusted-feed"; source: string; observedAt: string; expiresAt: string }>();
  const counts = { observed: 0, eligible: 0, expired: 0, corroborated: 0 };
  const owners = new Map<string, Set<string>>();
  for (const candidate of input.candidates) {
    const key = workdayOpportunityIdentity(candidate.applyUrl);
    const source = allowed.get(candidate.source);
    if (!key || !source || !healthy.has(candidate.source) || candidate.sourceActive === false) continue;
    owners.set(key, (owners.get(key) ?? new Set()).add(owner(source.repository)));
  }
  for (const candidate of input.candidates) {
    const key = workdayOpportunityIdentity(candidate.applyUrl);
    if (!key || !allowed.has(candidate.source) || !healthy.has(candidate.source) || candidate.sourceActive === false) continue;
    const first = state[key]?.firstSeenAt ?? now.toISOString();
    counts.observed += 1;
    const dated = candidate.postedAtSource === "exact" || candidate.postedAtSource === "date_only";
    const posted = Date.parse(candidate.postedAt);
    if (dated && (!Number.isFinite(posted) || posted > now.getTime())) {
      counts.expired += 1;
      continue;
    }
    const stored = state[key]?.postedAt ? Date.parse(state[key].postedAt!) : Infinity;
    const earliest = dated ? Math.min(posted, stored) : stored;
    const corroborated = (owners.get(key)?.size ?? 0) >= 2;
    const limits = [Number.isFinite(earliest) ? earliest + TRUSTED_FEED_DATED_DAYS * DAY : Date.parse(first) + TRUSTED_FEED_UNDATED_DAYS * DAY];
    if (corroborated) limits.push(Date.parse(first) + TRUSTED_FEED_CORROBORATED_DAYS * DAY);
    const deadline = Math.max(...limits);
    state[key] = { firstSeenAt: first, expiresAt: new Date(deadline).toISOString(),
      ...(Number.isFinite(earliest) ? { postedAt: new Date(earliest).toISOString() } : {}) };
    if (deadline <= now.getTime()) {
      counts.expired += 1;
      continue;
    }
    if (corroborated) counts.corroborated += 1;
    if (!outages.has(employerBoardIdentity(candidate.applyUrl) ?? "")) continue;
    counts.eligible += 1;
    observations.set(candidate, { kind: "trusted-feed", source: candidate.source,
      observedAt: now.toISOString(), expiresAt: new Date(deadline).toISOString() });
  }
  return { state, counts, evidenceFor: (candidate: CandidateJob) => observations.get(candidate) };
}
