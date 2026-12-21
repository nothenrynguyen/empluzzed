import { readFile, writeFile, mkdir } from "node:fs/promises";
import { parseMarkdownSource } from "../lib/source-parsers";
import { canonicalizeUrl, jobIdentity } from "../lib/source-normalization";
import { semanticJobIdentity } from "../lib/job-dedup";
import { workdayRequisition } from "../lib/workday-identity";
import { getJobLocationMetadata } from "../lib/job-location-policy";
import { getFreshnessRejection } from "../lib/job-freshness";
import { classifyRoleTags } from "../lib/role-areas";
import { normalizeCompanyName } from "../lib/company-quality";
import type { JobsSnapshot } from "../lib/jobs";

// Coverage gap check (roadmap G2): which employers do popular GitHub internship and
// new-grad lists show that the board misses? The lists are read only as leads for
// employer names and hiring systems. Nothing here feeds ingestion or republishes rows;
// closing a gap means adding the employer's own board through a permitted reader.
//
//   npm run measure:list-gap            fetch the lists, then compare
//   npm run measure:list-gap -- --offline   reuse the last capture in .cache/list-gap
//   add --top=60 to change how many employers the Markdown summary shows.

const directory = ".cache/list-gap";
/** One requisition at one Workday employer, whichever career site lists it. */
function workdayRequisitionIdentity(value: string): string | null {
  const url = URL.canParse(value) ? new URL(value) : null;
  const requisition = url && /\.myworkdayjobs\.com$/i.test(url.hostname) ? workdayRequisition(url.pathname.replace(/\/+$/, "")) : null;
  return requisition ? `${url!.hostname.split(".")[0].toLowerCase()}:${requisition}` : null;
}
const RECENT_DAYS = 120;
const offline = process.argv.includes("--offline");
const top = Number(process.argv.find(arg => arg.startsWith("--top="))?.slice(6) ?? 40);

type ListRow = { list: string; company: string; title: string; url: string; category: "Internship" | "New grad"; location: string; term: string; postedAt: string };
type Kind = "simplify-json" | "markdown";
const LISTS: { name: string; repo: string; path: string; kind: Kind; category: ListRow["category"] }[] = [
  { name: "Simplify Summer 2027 Internships", repo: "SimplifyJobs/Summer2027-Internships", path: "dev/.github/scripts/listings.json", kind: "simplify-json", category: "Internship" },
  { name: "Simplify New Grad Positions", repo: "SimplifyJobs/New-Grad-Positions", path: "dev/.github/scripts/listings.json", kind: "simplify-json", category: "New grad" },
  { name: "SpeedyApply SWE Internships", repo: "speedyapply/2027-SWE-College-Jobs", path: "main/README.md", kind: "markdown", category: "Internship" },
  { name: "SpeedyApply SWE New Grad", repo: "speedyapply/2027-SWE-College-Jobs", path: "main/NEW_GRAD_USA.md", kind: "markdown", category: "New grad" },
  { name: "SpeedyApply AI Internships", repo: "speedyapply/2027-AI-College-Jobs", path: "main/README.md", kind: "markdown", category: "Internship" },
  { name: "SpeedyApply AI New Grad", repo: "speedyapply/2027-AI-College-Jobs", path: "main/NEW_GRAD_USA.md", kind: "markdown", category: "New grad" },
];
const cacheFile = (list: typeof LISTS[number]) => `${directory}/${list.repo.replace("/", "__")}__${list.path.split("/").pop()}`;

await mkdir(directory, { recursive: true });
if (!offline) {
  for (const list of LISTS) {
    const response = await fetch(`https://raw.githubusercontent.com/${list.repo}/${list.path}`, { headers: { "user-agent": "empluzzed-coverage-gap" }, signal: AbortSignal.timeout(30_000) });
    if (!response.ok) throw new Error(`${list.name}: HTTP ${response.status}`);
    await writeFile(cacheFile(list), await response.text());
  }
}

const snapshot: JobsSnapshot = JSON.parse(await readFile("public/jobs.json", "utf8"));
const now = new Date();
const ours = {
  identities: new Set(snapshot.jobs.map(job => jobIdentity(job.applyUrl))),
  direct: new Set(snapshot.jobs.flatMap(job => job.directApplyUrl ? [jobIdentity(job.directApplyUrl)] : [])),
  requisitions: new Set(snapshot.jobs.map(job => workdayRequisitionIdentity(job.applyUrl)).filter(Boolean)),
  semantics: new Set(snapshot.jobs.map(semanticJobIdentity)),
  byEmployer: new Map<string, number>(),
};
for (const job of snapshot.jobs) {
  const key = normalizeCompanyName(job.company);
  ours.byEmployer.set(key, (ours.byEmployer.get(key) ?? 0) + 1);
}

type SimplifyListing = { company_name: string; title: string; url: string; active: boolean; is_visible?: boolean; terms?: string[]; locations?: string[]; date_posted: number };
const rows: ListRow[] = [];
for (const list of LISTS) {
  const text = await readFile(cacheFile(list), "utf8");
  if (list.kind === "simplify-json") {
    for (const item of JSON.parse(text) as SimplifyListing[]) {
      if (!item.active || item.is_visible === false) continue;
      const postedAt = new Date(item.date_posted * 1000);
      if (now.getTime() - postedAt.getTime() > RECENT_DAYS * 86_400_000) continue;
      rows.push({ list: list.name, company: item.company_name, title: item.title, url: item.url, category: list.category,
        location: (item.locations ?? []).join("; ") || "Not stated", term: item.terms?.[0] ?? "Not stated", postedAt: postedAt.toISOString() });
    }
  } else {
    for (const job of parseMarkdownSource(text, list.name, now)) {
      rows.push({ list: list.name, company: job.company, title: job.title, url: job.applyUrl, category: list.category, location: job.location, term: job.term, postedAt: job.postedAt });
    }
  }
}

// Hiring system from the apply link, and whether Empluzzed has a reader for it.
const boards: { id: string; provider: string; key: string; status: string; rows?: number }[] = JSON.parse(await readFile("data/company-boards.json", "utf8"));
const boardById = new Map(boards.map(board => [board.id.toLowerCase(), board]));
const workdayBoards: { host: string; site: string }[] = JSON.parse(await readFile("data/workday-boards.json", "utf8"));
const workdaySites = new Set(workdayBoards.map(board => `${board.host}/${board.site}`.toLowerCase()));
const SYSTEMS: [RegExp, string][] = [
  [/greenhouse\.io$/, "Greenhouse"], [/(^|\.)lever\.co$/, "Lever"], [/ashbyhq\.com$/, "Ashby"], [/myworkdayjobs\.com$|myworkdaysite\.com$/, "Workday"],
  [/smartrecruiters\.com$/, "SmartRecruiters"], [/icims\.com$/, "iCIMS"], [/oraclecloud\.com$|taleo\.net$/, "Oracle"], [/successfactors\.|jobs\.sap\.com$/, "SuccessFactors"],
  [/eightfold\.ai$/, "Eightfold"], [/workable\.com$/, "Workable"], [/jobvite\.com$/, "Jobvite"], [/avature\.net$/, "Avature"], [/ultipro\.com$|ukg\.net$/, "UKG"],
  [/adp\.com$/, "ADP"], [/dayforcehcm\.com$/, "Dayforce"], [/paylocity\.com$/, "Paylocity"], [/bamboohr\.com$/, "BambooHR"], [/brassring\.com$/, "BrassRing"],
  [/rippling\.com$/, "Rippling"], [/gem\.com$/, "Gem"], [/applytojob\.com$/, "JazzHR"], [/phenompeople\.com$/, "Phenom"], [/amazon\.jobs$/, "Amazon (own site)"],
  [/microsoft\.com$/, "Microsoft (own site)"], [/google\.com$/, "Google (own site)"],
];
function hiringSystem(value: string): { system: string; board: string | null; readable: string } {
  let url: URL;
  try { url = new URL(canonicalizeUrl(value) ?? value); } catch { return { system: "Unknown", board: null, readable: "no" }; }
  const host = url.hostname.replace(/^www\./, "");
  const parts = url.pathname.split("/").filter(Boolean).map(part => decodeURIComponent(part).toLowerCase());
  const system = SYSTEMS.find(([pattern]) => pattern.test(host))?.[1] ?? (url.searchParams.has("gh_jid") ? "Greenhouse (embedded)" : "Custom site");
  if (system === "Greenhouse" || system === "Lever" || system === "Ashby") {
    const key = parts[0] === "embed" ? url.searchParams.get("for")?.toLowerCase() : parts[0];
    const id = !key ? null : system === "Lever" ? `lever:api.lever.co:${key}` : `${system.toLowerCase()}:${key}`;
    const known = id ? boardById.get(id) : undefined;
    return { system, board: key ?? null, readable: !known ? "yes, board not added" : known.status === "ok" ? "yes, board added" : "yes, board added but failing" };
  }
  if (system === "Workday") {
    const job = parts.indexOf("job");
    const site = job > 0 ? parts[job - 1] : parts.filter(part => !/^[a-z]{2}-[a-z]{2}$/.test(part))[0];
    const board = site ? `${host}/${site}` : host;
    return { system, board, readable: workdaySites.has(board) ? "yes, board added" : "yes, Workday site not added" };
  }
  if (system === "SmartRecruiters" || system === "Microsoft (own site)") return { system, board: parts[0] ?? null, readable: "partly, single-posting checks only" };
  if (system === "Greenhouse (embedded)") return { system, board: host, readable: "likely, needs the Greenhouse board key" };
  return { system, board: host, readable: "no reader" };
}

// Compare each unique list row with the board.
const seen = new Set<string>();
type Gap = ListRow & { match: string | null; exclusion: string | null; system: string; board: string | null; readable: string };
const compared: Gap[] = [];
for (const row of rows) {
  const id = jobIdentity(row.url);
  if (!id || seen.has(id)) continue;
  seen.add(id);
  const requisition = workdayRequisitionIdentity(row.url);
  const match = ours.identities.has(id) || ours.direct.has(id) || (requisition && ours.requisitions.has(requisition)) ? "link"
    : ours.semantics.has(semanticJobIdentity(row)) ? "same title and place" : null;
  const candidate = { ...row, postedAtSource: "date_only" as const, rawText: "", sourceActive: true };
  const exclusion = !getJobLocationMetadata(row).eligible ? "location" : !classifyRoleTags(candidate).length ? "role" : getFreshnessRejection(candidate, now) ? "season ended" : null;
  compared.push({ ...row, match, exclusion, ...hiringSystem(row.url) });
}

const missing = compared.filter(row => !row.match && !row.exclusion);
const employers = new Map<string, { company: string; internships: number; newGrad: number; systems: Map<string, number>; boards: Set<string>; readable: Map<string, number>; lists: Set<string>; examples: string[] }>();
for (const row of missing) {
  const key = normalizeCompanyName(row.company) || row.company.toLowerCase();
  const entry = employers.get(key) ?? { company: row.company, internships: 0, newGrad: 0, systems: new Map<string, number>(), boards: new Set<string>(), readable: new Map<string, number>(), lists: new Set<string>(), examples: [] as string[] };
  if (row.category === "Internship") entry.internships++; else entry.newGrad++;
  entry.systems.set(row.system, (entry.systems.get(row.system) ?? 0) + 1);
  entry.readable.set(row.readable, (entry.readable.get(row.readable) ?? 0) + 1);
  if (row.board) entry.boards.add(row.board);
  entry.lists.add(row.list);
  if (entry.examples.length < 3) entry.examples.push(row.url);
  employers.set(key, entry);
}
const most = (counts: Map<string, number>) => [...counts].sort((a, b) => b[1] - a[1])[0]?.[0] ?? "";
const ranked = [...employers].map(([key, entry]) => ({
  company: entry.company, missing: entry.internships + entry.newGrad, internships: entry.internships, newGrad: entry.newGrad,
  onBoardNow: ours.byEmployer.get(key) ?? 0, system: most(entry.systems), readable: most(entry.readable),
  boards: [...entry.boards].slice(0, 3), lists: [...entry.lists], examples: entry.examples,
})).sort((a, b) => b.missing - a.missing || a.company.localeCompare(b.company));

const tally = (values: string[]) => Object.fromEntries([...values.reduce((map, value) => map.set(value, (map.get(value) ?? 0) + 1), new Map<string, number>())].sort((a, b) => b[1] - a[1]));
const summary = {
  measuredAt: now.toISOString(), snapshotGeneratedAt: snapshot.generatedAt, recentDays: RECENT_DAYS,
  lists: LISTS.map(list => ({ name: list.name, repo: list.repo, rows: rows.filter(row => row.list === list.name).length })),
  uniqueListRows: compared.length,
  alreadyOnBoard: compared.filter(row => row.match).length,
  outsideBoardRules: tally(compared.filter(row => !row.match && row.exclusion).map(row => row.exclusion!)),
  missing: { total: missing.length, internships: missing.filter(row => row.category === "Internship").length, newGrad: missing.filter(row => row.category === "New grad").length },
  missingBySystem: tally(missing.map(row => row.system)),
  missingByReadability: tally(missing.map(row => row.readable)),
  employersMissing: ranked.length,
};
await writeFile(`${directory}/list-gap-report.json`, JSON.stringify({ ...summary, note: "Missing means a lead from a community list, not a verified vacancy. Close gaps through the employer's own board.", employers: ranked, rows: missing }, null, 2));

const cell = (value: string | number) => String(value).replace(/\|/g, "/");
const lines = [
  `# Coverage gap against GitHub job lists`, ``,
  `Measured ${summary.measuredAt} against snapshot ${summary.snapshotGeneratedAt}. List rows posted in the last ${RECENT_DAYS} days and marked open.`, ``,
  `- Unique list postings compared: ${summary.uniqueListRows}`,
  `- Already on Empluzzed: ${summary.alreadyOnBoard}`,
  `- Outside board rules (location, role or ended season): ${Object.values(summary.outsideBoardRules).reduce((a, b) => a + b, 0)}`,
  `- Missing and eligible: ${summary.missing.total} (${summary.missing.internships} internships, ${summary.missing.newGrad} new grad) across ${summary.employersMissing} employers`, ``,
  `Missing by hiring system: ${Object.entries(summary.missingBySystem).slice(0, 10).map(([k, v]) => `${k} ${v}`).join(", ")}.`, ``,
  `Missing by readability: ${Object.entries(summary.missingByReadability).map(([k, v]) => `${k} ${v}`).join(", ")}.`, ``,
  `| # | Employer | Missing | Interns | New grad | On board now | Hiring system | Can we read it | Board |`,
  `|---|---|---|---|---|---|---|---|---|`,
  ...ranked.slice(0, top).map((row, index) => `| ${index + 1} | ${cell(row.company)} | ${row.missing} | ${row.internships} | ${row.newGrad} | ${row.onBoardNow} | ${row.system} | ${row.readable} | ${cell(row.boards.join(", "))} |`),
];
await writeFile(`${directory}/list-gap-report.md`, lines.join("\n") + "\n");
console.log(lines.join("\n"));
