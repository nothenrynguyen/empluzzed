import type { BoardRefreshDiagnostic, RefreshReport, SourceRefreshDiagnostic, VerificationDiagnostic } from "./types";

type RefreshReportInput = {
  listingChanges?: RefreshReport["listingChanges"];
  coverage?: RefreshReport["coverage"];
  startedAt: Date;
  completedAt?: Date;
  sourceDiagnostics: SourceRefreshDiagnostic[];
  boardDiagnostics: BoardRefreshDiagnostic[];
  verificationDiagnostics: VerificationDiagnostic[];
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

export function buildRefreshReport(input: RefreshReportInput): RefreshReport {
  const completedAt = input.completedAt ?? new Date();
  // Intentionally disabled sources are reported but neither healthy nor failed.
  const activeSources = input.sourceDiagnostics.filter(source => source.outcome !== "disabled");
  const activeBoards = input.boardDiagnostics.filter(board => board.outcome !== "disabled");
  const disabledSources = input.sourceDiagnostics.length - activeSources.length;
  const disabledBoards = input.boardDiagnostics.length - activeBoards.length;
  const failedSources = activeSources.filter((source) => source.status === "failed").length;
  const emptySources = activeSources.filter((source) => source.status === "ok" && source.rows === 0).length;
  const failedBoards = activeBoards.filter((board) => board.status === "failed").length;
  const allSourcesFailed = activeSources.length > 0 && failedSources === activeSources.length;
  const incomplete = [...activeSources, ...activeBoards]
    .some(record => (record.outcome && record.outcome !== "healthy") || !!record.detailFailures);

  return {
    ...(input.listingChanges ? { listingChanges: input.listingChanges } : {}),
    ...(input.coverage ? { coverage: input.coverage } : {}),
    version: 1,
    startedAt: input.startedAt.toISOString(),
    completedAt: completedAt.toISOString(),
    durationMs: Math.max(0, completedAt.getTime() - input.startedAt.getTime()),
    status: allSourcesFailed ? "failed" : failedSources > 0 || failedBoards > 0 || emptySources > 0 || incomplete ? "degraded" : "healthy",
    sources: {
      total: input.sourceDiagnostics.length,
      healthy: activeSources.length - failedSources,
      failed: failedSources,
      disabled: disabledSources,
      empty: emptySources,
      requestCount: input.sourceDiagnostics.reduce((total, source) => total + source.requestCount, 0),
      durationMs: input.sourceDiagnostics.reduce((total, source) => total + source.durationMs, 0),
      records: input.sourceDiagnostics,
    },
    boards: {
      total: input.boardDiagnostics.length,
      healthy: activeBoards.length - failedBoards,
      failed: failedBoards,
      disabled: disabledBoards,
      requestCount: input.boardDiagnostics.reduce((total, board) => total + (board.requestCount ?? ((board.listRequests ?? 1) + (board.detailRequests ?? 0) + (board.retryRequests ?? 0))), 0),
      retryRequests: input.boardDiagnostics.reduce((total, board) => total + (board.retryRequests ?? 0), 0),
      detailFailures: input.boardDiagnostics.reduce((total, board) => total + (board.detailFailures ?? 0), 0),
      durationMs: input.boardDiagnostics.reduce((total, board) => total + board.durationMs, 0),
      records: input.boardDiagnostics,
    },
    verification: input.verificationDiagnostics,
    listings: {
      candidates: input.candidates,
      accepted: input.accepted,
      quarantined: input.quarantined,
      rejected: input.rejected,
      preservedFromLastHealthySnapshot: input.preservedFromLastHealthySnapshot,
      checksAttempted: input.checksAttempted,
      checksCompleted: input.checksCompleted,
      knownClosed: input.knownClosed,
      screening: input.screening ?? null,
    },
  };
}
