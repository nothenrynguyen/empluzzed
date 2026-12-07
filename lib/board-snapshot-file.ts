import { readFileSync } from "node:fs";
import path from "node:path";
import type { JobsSnapshot } from "./jobs";
import { summarizeBoard, type BoardSummary, type BoardType } from "./seo";

// Build-time only: server components read the committed snapshot so the static HTML lists real jobs.
const cache = new Map<BoardType, BoardSummary | null>();

export function readBoardSummary(type: BoardType): BoardSummary | null {
  if (cache.has(type)) return cache.get(type) ?? null;
  let summary: BoardSummary | null = null;
  try {
    const file = path.join(process.cwd(), "public", `${type}.json`);
    const snapshot = JSON.parse(readFileSync(file, "utf8")) as JobsSnapshot;
    summary = summarizeBoard(snapshot.jobs ?? [], snapshot.generatedAt ?? null);
  } catch {
    summary = null;
  }
  cache.set(type, summary);
  return summary;
}
