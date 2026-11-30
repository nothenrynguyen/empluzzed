// Read-only measurement: how Workday-hosted jobs that arrive through other
// sources are screened while direct Workday collection is unavailable.
// Usage: npx tsx scripts/measure-workday-feed-coverage.ts [baseline-commit]
// Uses committed files only; makes no network requests.
import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { normalizeCompanyName } from "../lib/company-quality";
import { workdayOpportunityIdentity } from "../lib/workday-identity";

type Row = { company: string; applyUrl: string; reason?: string };
const jobsOf = (text: string) => { const raw = JSON.parse(text); return (Array.isArray(raw) ? raw : raw.jobs) as Row[]; };
const ids = (rows: Row[]) => new Set(rows.map(row => workdayOpportunityIdentity(row.applyUrl)).filter((id): id is string => !!id));

const published = ids(jobsOf(readFileSync("public/jobs.json", "utf8")));
const held = (JSON.parse(readFileSync("data/quarantine.json", "utf8")).jobs as Row[]);
const boards = JSON.parse(readFileSync("data/workday-boards.json", "utf8")) as Array<{ host: string; site: string; company: string }>;
const reviewed = new Map(boards.map(board => [board.host, board]));
const baselineCommit = process.argv[2];
const baseline = baselineCommit ? ids(jobsOf(execFileSync("git", ["show", `${baselineCommit}:public/jobs.json`], { encoding: "utf8", maxBuffer: 1 << 30 }))) : null;

const reasonsById = new Map<string, Row[]>();
for (const row of held) {
  const id = workdayOpportunityIdentity(row.applyUrl);
  if (id && !published.has(id)) (reasonsById.get(id) ?? reasonsById.set(id, []).get(id)!).push(row);
}
const has = (rows: Row[] | undefined, pattern: RegExp) => !!rows?.some(row => pattern.test(row.reason ?? ""));
const count = (predicate: (rows: Row[]) => boolean) => [...reasonsById.values()].filter(predicate).length;

let onReviewed = 0, nameMatches = 0, sameSite = 0;
for (const rows of reasonsById.values()) {
  if (!has(rows, /Employer identity/)) continue;
  const url = new URL(rows[0].applyUrl);
  const board = reviewed.get(url.hostname);
  if (!board) continue;
  onReviewed++;
  const name = normalizeCompanyName(rows[0].company), boardName = normalizeCompanyName(board.company);
  if (name === boardName || name.startsWith(boardName) || boardName.startsWith(name)) nameMatches++;
  if (url.pathname.toLowerCase().split("/").includes(board.site.toLowerCase())) sameSite++;
}

const result: Record<string, unknown> = {
  publishedWorkdayHosted: published.size,
  heldWorkdayHosted: reasonsById.size,
  heldOnEmployerIdentity: count(rows => has(rows, /Employer identity/)),
  heldOnAvailabilityOnly: count(rows => has(rows, /availability/) && !has(rows, /Employer identity|role/)),
  heldOnRole: count(rows => has(rows, /role does not/) && !has(rows, /Employer identity/)),
  identityHeldOnReviewedWorkdaySites: { total: onReviewed, companyNameMatchesBoard: nameMatches, sameCareerSitePath: sameSite },
};
if (baseline) {
  const lost = [...baseline].filter(id => !published.has(id));
  result.sinceBaseline = {
    baselineCommit, publishedAtBaseline: baseline.size, lost: lost.length,
    goneFromAllSources: lost.filter(id => !reasonsById.has(id)).length,
    stillListedHeldOnIdentity: lost.filter(id => has(reasonsById.get(id), /Employer identity/)).length,
    stillListedHeldOnAvailability: lost.filter(id => has(reasonsById.get(id), /availability/) && !has(reasonsById.get(id), /Employer identity/)).length,
  };
}
console.log(JSON.stringify(result, null, 2));
