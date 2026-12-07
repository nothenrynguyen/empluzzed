export type PostedAtSource = "exact" | "date_only" | "relative_derived" | "first_seen";

export type PublicJob = {
  availabilityEvidence?: { kind: "trusted-feed"; source: string; observedAt: string; expiresAt: string };
  lastVerifiedAt?: string | null;
  verification?: { status: "awaiting"; since: string; lastVerifiedAt: string | null;
    checkedAt: string; reason: "source-unavailable"; source: string };
  id: string;
  previousIds?: string[];
  company: string;
  title: string;
  term: string;
  location: string;
  regions?: import("./job-locations").JobRegion[];
  metros?: import("./job-locations").JobMetro[];
  workMode: "remote" | "hybrid" | "in_person" | "unknown";
  postedAt: string;
  firstPublishedAt?: string;
  postedAtSource: PostedAtSource;
  applyUrl: string;
  /** Employer link for the Apply button when applyUrl is an aggregator page (Dreamwork) that names one. */
  directApplyUrl?: string;
  linkedInUrl: string | null;
  category: string;
  roleTags?: import("./role-areas").RoleTag[];
  salary: string | null;
  sources: string[];
  verifiedCompany: boolean;
  employeeCount?: number | null;
  federal?: { retrievedAt: string; closes: string; citizenshipRequired: true | null; eligibility: string; qualifications?: string };
};

export type JobsSnapshot = {
  listingCounts?: { current: number; awaitingVerification: number };
  awaitingVerification?: PublicJob[];
  screening?: import("./ingestion/screening").ScreeningMetrics | null;
  generatedAt: string;
  jobs: PublicJob[];
  quarantinedCount: number;
  sourceHealth: Array<{ name: string; status: "ok" | "failed"; rows: number; outcome?: import("./ingestion/source-health").HealthOutcome }>;
};

export function allSnapshotJobs(snapshot: JobsSnapshot | null): PublicJob[] {
  return snapshot ? [...snapshot.jobs, ...(snapshot.awaitingVerification ?? [])] : [];
}

export function daysAgo(postedAt: string, now = new Date()): number {
  const timestamp = new Date(postedAt).getTime();
  if (!Number.isFinite(timestamp)) return 0;
  return Math.max(0, Math.floor((now.getTime() - timestamp) / 86_400_000));
}

/** Where the Apply button should send someone: the employer link when we know it, else the listing URL. */
export function applyHref(job: Pick<PublicJob, "applyUrl" | "directApplyUrl">): string {
  return job.directApplyUrl ?? job.applyUrl;
}
