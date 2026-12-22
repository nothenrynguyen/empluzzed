import type { AtsBoardResult, AtsProvider } from "../ats-boards";
import type { JobsSnapshot } from "../jobs";
import type { CandidateJob } from "../source-normalization";

export type SourceRefreshDiagnostic = {
  name: string;
  kind: "engine_json" | "applyguy_json" | "markdown" | "keryx_markdown" | "cyber_json" | "workday" | "usajobs" | "employer_recovery" | "workday_daily";
  status: "ok" | "failed";
  rows: number;
  durationMs: number;
  requestCount: number;
  message?: string;
  outcome?: import("./source-health").HealthOutcome;
  detailFailures?: number;
  detailRequests?: number;
};

export type BoardRefreshDiagnostic = {
  requestCount?: number;
  id?: string;
  provider: AtsProvider | "workday";
  key: string;
  company: string;
  status: "ok" | "failed";
  rows: number;
  searchedRows?: number;
  listRequests?: number;
  detailRequests?: number;
  detailFailures?: number;
  retryRequests?: number;
  durationMs: number;
  message?: string;
  outcome?: import("./source-health").HealthOutcome;
};

export type VerificationDiagnostic = {
  queue?: Awaited<ReturnType<typeof import("./reviewed-career-pages").enrichReviewedCareerPages>>["queue"];
  indexStatus?: "live" | "unknown" | "unused";
  indexed?: number;
  provider: "smartrecruiters" | "microsoft" | "scoped_employer" | "source_listing" | "reviewed_career_pages" | "employer_mirrors" | "public_career_index" | "source_redirects";
  requests?: number;
  reused?: number;
  /** source_redirects only: per-run budget and yield for the employer-identity backlog (ROADMAP C4). */
  redirects?: { budget: number; resolved: number; prioritized: number; throttled: boolean;
    /** Current feed rows whose link leads to a hiring system we cannot use yet, and the top systems. */
    unsupportedRows?: number; unsupported?: { host: string; rows: number }[] };
  attempted: number;
  verified: number;
};

export type CandidateLoadResult = {
  /** Dreamwork page URL to the employer link that page names (used for the Apply button only). */
  directApplyLinks?: Map<string, string>;
  reviewedCareerRequests?: number;
  reviewedCareerObservations?: import("../listing-health").ListingHealthRecord[];
  retiredBoardIds?: string[];
  workdaySchedule?: import("./workday-schedule").WorkdaySchedule;
  /** True when Workday refused the canary or a fan-out batch this run. */
  workdayPaused?: boolean;
  workdayChecks?: import("./workday-continuity").WorkdayCheck[];
  /** Stapply's daily Workday file: proof that a listed job is still open. */
  workdayDaily?: ReturnType<typeof import("./workday-daily").workdayDailyPolicy>;
  workdayEvidence?: ReturnType<typeof import("./workday-continuity").currentWorkdayEvidence>;
  recoveryState?: import("./employer-recovery").RecoveryState;
  boardHistory: import("./board-history").BoardHistory;
  boardCoverage: { discovered: number; retained: number; limits?: { retained: number; total: number } };
  preScreened?: Array<{ url: string; outcome: "employer" | "role" | "closed" | "pendingVerification" }>;
  candidates: CandidateJob[];
  health: JobsSnapshot["sourceHealth"];
  sourceDiagnostics: SourceRefreshDiagnostic[];
  boardResults: Map<string, AtsBoardResult>;
  boardRegistry: BoardRefreshDiagnostic[];
  verificationDiagnostics: VerificationDiagnostic[];
  pinnedCompanies: string[];
};

export type RefreshReport = {
  listingChanges?: { path: string; reconciliation: ReturnType<typeof import("./listing-changes").buildListingChanges>["reconciliation"]; categoryCounts: Record<string, number> };
  coverage?: { boards: { discovered: number; retained: number }; collections: ReturnType<typeof import("./coverage-guard").assessCoverage>; containment?: import("./coverage-guard").ContainmentPlan["employers"] };
  version: 1;
  startedAt: string;
  completedAt: string;
  durationMs: number;
  status: "healthy" | "degraded" | "failed";
  sources: {
    total: number;
    healthy: number;
    failed: number;
    disabled?: number;
    empty: number;
    requestCount: number;
    durationMs: number;
    records: SourceRefreshDiagnostic[];
  };
  boards: {
    total: number;
    healthy: number;
    failed: number;
    disabled?: number;
    requestCount: number;
    retryRequests: number;
    detailFailures: number;
    durationMs: number;
    records: BoardRefreshDiagnostic[];
  };
  verification: VerificationDiagnostic[];
  listings: {
    candidates: number;
    accepted: number;
    quarantined: number;
    rejected: number;
    preservedFromLastHealthySnapshot: number;
    checksAttempted: number;
    checksCompleted: number;
    knownClosed: number;
    screening?: import("./screening").ScreeningMetrics | null;
  };
};
