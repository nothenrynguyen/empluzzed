import { readFileSync } from "node:fs";
import path from "node:path";
import { buildCompanyPages, type CompanyPage } from "./company-pages";
import type { JobsSnapshot } from "./jobs";
import { buildRolePages, type RolePage } from "./role-pages";
import { summarizeBoard, type BoardSummary, type BoardType } from "./seo";

// Build-time only: server components read the committed snapshot so the static HTML lists real jobs.
const snapshots = new Map<BoardType, JobsSnapshot | null>();
const summaries = new Map<BoardType, BoardSummary | null>();
let companyPages: CompanyPage[] | null = null;
let rolePages: RolePage[] | null = null;

function readSnapshot(type: BoardType): JobsSnapshot | null {
  if (snapshots.has(type)) return snapshots.get(type) ?? null;
  let snapshot: JobsSnapshot | null = null;
  try {
    const file = path.join(process.cwd(), "public", `${type}.json`);
    snapshot = JSON.parse(readFileSync(file, "utf8")) as JobsSnapshot;
  } catch {
    snapshot = null;
  }
  snapshots.set(type, snapshot);
  return snapshot;
}

export function readBoardSummary(type: BoardType): BoardSummary | null {
  if (summaries.has(type)) return summaries.get(type) ?? null;
  const snapshot = readSnapshot(type);
  const summary = snapshot ? summarizeBoard(snapshot.jobs ?? [], snapshot.generatedAt ?? null) : null;
  summaries.set(type, summary);
  return summary;
}

/** Companies with their own page, built from both committed snapshots. */
export function readCompanyPages(): CompanyPage[] {
  companyPages ??= buildCompanyPages({
    internships: readSnapshot("internships")?.jobs ?? [],
    fulltime: readSnapshot("fulltime")?.jobs ?? [],
  });
  return companyPages;
}

export function findCompanyPage(slug: string): CompanyPage | undefined {
  return readCompanyPages().find((page) => page.slug === slug);
}

/** Role pages, built from both committed snapshots. */
export function readRolePages(): RolePage[] {
  rolePages ??= buildRolePages({
    internships: readSnapshot("internships")?.jobs ?? [],
    fulltime: readSnapshot("fulltime")?.jobs ?? [],
  });
  return rolePages;
}

export function findRolePage(slug: string): RolePage | undefined {
  return readRolePages().find((page) => page.slug === slug);
}
