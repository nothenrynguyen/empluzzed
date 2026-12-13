import test from "node:test";
import assert from "node:assert/strict";
import { confirmBoardClosures } from "../lib/ingestion/listing-changes";
import type { ListingChangeEvidence } from "../lib/ingestion/listing-change-evidence";

const board = (membership: "present" | "absent" | "unknown", extra: Partial<NonNullable<ListingChangeEvidence["board"]>> = {}) => ({
  screening: [], runStartedAt: "", postingCheck: null, workdayChecks: [], sources: [],
  board: { id: "greenhouse:acme", status: "ok", outcome: null, outage: false, membership, retired: false, ...extra },
}) as unknown as ListingChangeEvidence;
const removal = (n: number, extra: Record<string, unknown> = {}) => ({ identity: `id${n}`, company: "Acme", title: "Intern", applyUrl: `https://job-boards.greenhouse.io/acme/jobs/${n}`,
  category: "unresolved" as const, reason: "absent-from-employer-board" as const, evidence: board("absent"), ...extra });

test("a board absence is confirmed closed only when a second refresh finds the healthy board still without it (C6)", () => {
  const now: Record<string, ListingChangeEvidence> = {
    "https://job-boards.greenhouse.io/acme/jobs/1": board("absent"),
    "https://job-boards.greenhouse.io/acme/jobs/2": board("present"),
    "https://job-boards.greenhouse.io/acme/jobs/3": board("unknown"),
    "https://job-boards.greenhouse.io/acme/jobs/4": board("absent", { status: "failed", outage: true }),
    "https://job-boards.greenhouse.io/acme/jobs/5": board("absent"),
    "https://job-boards.greenhouse.io/acme/jobs/6": board("absent"),
    "https://job-boards.greenhouse.io/acme/jobs/7": board("absent"),
  };
  const result = confirmBoardClosures({
    previousReport: { generatedAt: "2026-12-13T07:20:00Z", removedOpportunities: [
      removal(1), removal(2), removal(3), removal(4),
      removal(5), // republished since: still tracked
      removal(6, { category: "source-unavailable" }),
      removal(7, { evidence: board("absent", { outcome: "partial" }) }),
    ] },
    trackedIdentities: new Set(["id5"]),
    evidenceFor: job => now[job.applyUrl],
  });
  assert.equal(result.removedAt, "2026-12-13T07:20:00Z");
  assert.equal(result.checked, 5);
  assert.deepEqual(result.confirmed.map(row => row.identity), ["id1"]);
  assert.deepEqual(confirmBoardClosures({ previousReport: null, trackedIdentities: new Set(), evidenceFor: () => board("absent") }),
    { removedAt: null, checked: 0, confirmed: [] });
});
