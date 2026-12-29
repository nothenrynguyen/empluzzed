import { load } from "./html";
import type { JobSource } from "./source-catalog";
import { classifyRoleTags, ROLE_TAGS } from "./role-areas";
import { isEarlyCareerTitle } from "./ats-boards";
import {
  canonicalizeUrl,
  inferTerm,
  inferWorkMode,
  normalizeDisplayText,
  parsePostedAt,
  type CandidateJob,
} from "./source-normalization";

type ApplyGuyJob = {
  company?: string;
  title?: string;
  category?: string;
  location?: string;
  season?: string;
  posted?: string;
  listingUrl?: string;
};

function cleanText(value: string): string {
  return value
    .replace(/<br\s*\/?>/gi, " / ")
    .replace(/<[^>]+>/g, " ")
    .replace(/\[([^\]]+)]\([^)]+\)/g, "$1")
    .replace(/[*_~`]+/g, "")
    .replace(/&amp;/g, "&")
    .replace(/&nbsp;/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

function extractUrl(value: string): string | null {
  const markdown = value.match(/\[[^\]]*]\((https?:\/\/[^)\s]+)\)/i)?.[1];
  const html = value.match(/href=["'](https?:\/\/[^"']+)["']/i)?.[1];
  const raw = value.match(/https?:\/\/[^\s"'<>|)]+/i)?.[0];
  return canonicalizeUrl(markdown ?? html ?? raw ?? "");
}

function splitRow(line: string): string[] {
  return line.trim().replace(/^\|/, "").replace(/\|$/, "").split("|").map((cell) => cell.trim());
}

function isDivider(line: string): boolean {
  return /^\s*\|?\s*:?-{3,}/.test(line);
}

function findColumn(headers: string[], candidates: string[]): number {
  return headers.findIndex((header) => candidates.some((candidate) => header.includes(candidate)));
}

function postingDateColumn(headers: string[]): number {
  // Graduation/start/deadline dates describe eligibility, not posting freshness.
  const postingHeaders = headers.map(header => /\b(?:grad(?:uation)?|start|closing|deadline|end)\b/i.test(header) ? "" : header);
  for (const label of ["date posted", "posted", "date added", "added", "age", "date"]) {
    const index = postingHeaders.findIndex(header => header === label || header.startsWith(`${label} `));
    if (index >= 0) return index;
  }
  return -1;
}

export function parseMarkdownSource(markdown: string, source: string, now = new Date()): CandidateJob[] {
  const lines = markdown.split("\n");
  const jobs: CandidateJob[] = [];
  let lastCompany = "";
  let section = "Other";

  for (let index = 0; index < lines.length - 1; index += 1) {
    const heading = lines[index].match(/^\s*#{2,4}\s+(.+?)\s*#*\s*$/);
    if (heading) section = cleanText(heading[1]);
    if (!lines[index].includes("|") || !isDivider(lines[index + 1])) continue;

    const headers = splitRow(lines[index]).map((header) => cleanText(header).toLowerCase());
    const companyIndex = findColumn(headers, ["company", "employer", "organization"]);
    const titleIndex = findColumn(headers, ["position", "role", "title", "job"]);
    const locationIndex = findColumn(headers, ["location"]);
    const termIndex = findColumn(headers, ["term", "season"]);
    const applyIndex = findColumn(headers, ["application", "apply", "posting", "link"]);
    const dateIndex = postingDateColumn(headers);
    if (companyIndex < 0 || titleIndex < 0 || dateIndex < 0) continue;
    const effectiveApplyIndex = applyIndex >= 0 ? applyIndex : titleIndex;

    index += 2;
    while (index < lines.length && lines[index].includes("|") && !isDivider(lines[index])) {
      const cells = splitRow(lines[index]);
      const rawCompany = cleanText(cells[companyIndex] ?? "");
      const company = /^↳|^same$/i.test(rawCompany) || !rawCompany ? lastCompany : rawCompany.replace(/^[^\p{L}\p{N}]+/u, "");
      if (company) lastCompany = company;
      const title = cleanText(cells[titleIndex] ?? "");
      const location = cleanText(cells[locationIndex] ?? "") || "Location not stated";
      const applyUrl = extractUrl(cells[effectiveApplyIndex] ?? "");
      const posted = parsePostedAt(cleanText(cells[dateIndex] ?? ""), now);
      const rawText = cleanText(cells.join(" | "));
      const closed = /(?:🔒|\bclosed\b|\bexpired\b)/i.test(rawText);
      if (company && title && applyUrl && posted && !closed) {
        jobs.push({
          company,
          title,
          term: inferTerm(`${cleanText(cells[termIndex] ?? "")} ${title} ${section}`),
          location,
          workMode: inferWorkMode(`${title} ${location} ${rawText}`),
          postedAt: posted.postedAt,
          postedAtSource: posted.source,
          applyUrl,
          category: /new grad|early career/i.test(`${section} ${source}`) ? "New grad" : /quant/i.test(section) ? "Quant" : "Internship",
          salary: null,
          source,
          rawText,
        });
      }
      index += 1;
    }
  }

  const $ = load(markdown);
  $("table").each((_, table) => {
    const headers = $(table).find("thead th").map((__, cell) => cleanText($(cell).text()).toLowerCase()).get();
    const companyIndex = findColumn(headers, ["company", "employer", "organization"]);
    const titleIndex = findColumn(headers, ["position", "role", "title", "job"]);
    const locationIndex = findColumn(headers, ["location"]);
    const termIndex = findColumn(headers, ["term", "season"]);
    const applyIndex = findColumn(headers, ["application", "apply", "posting", "link"]);
    const dateIndex = postingDateColumn(headers);
    if (companyIndex < 0 || titleIndex < 0 || dateIndex < 0) return;
    const effectiveApplyIndex = applyIndex >= 0 ? applyIndex : titleIndex;
    let htmlLastCompany = "";
    $(table).find("tbody tr").each((__, row) => {
      const cells = $(row).children("td").toArray();
      const cell = (cellIndex: number) => cells[cellIndex] ? $(cells[cellIndex]) : null;
      const rawCompany = cleanText(cell(companyIndex)?.text() ?? "");
      const company = /^↳|^same$/i.test(rawCompany) || !rawCompany ? htmlLastCompany : rawCompany.replace(/^[^\p{L}\p{N}]+/u, "");
      if (company) htmlLastCompany = company;
      const title = cleanText(cell(titleIndex)?.text() ?? "");
      const location = cleanText(cell(locationIndex)?.text() ?? "") || "Location not stated";
      const applyUrl = canonicalizeUrl(cell(effectiveApplyIndex)?.find("a[href]").first().attr("href") ?? "");
      const posted = parsePostedAt(cleanText(cell(dateIndex)?.text() ?? ""), now);
      const rawText = cleanText(cells.map((item) => $(item).text()).join(" | "));
      const closed = /(?:🔒|\bclosed\b|\bexpired\b)/i.test(rawText) || $(row).is(".closed,.expired");
      if (company && title && applyUrl && posted && !closed) {
        jobs.push({
          company,
          title,
          term: inferTerm(`${cleanText(cell(termIndex)?.text() ?? "")} ${title}`),
          location,
          workMode: inferWorkMode(`${title} ${location} ${rawText}`),
          postedAt: posted.postedAt,
          postedAtSource: posted.source,
          applyUrl,
          category: /new grad|early career/i.test(`${title} ${source}`) ? "New grad" : /quant/i.test(title) ? "Quant" : "Internship",
          salary: null,
          source,
          rawText,
        });
      }
    });
  });
  return jobs;
}

export function parseApplyGuySource(payload: string, source: string, categories: string[] = []): CandidateJob[] {
  const parsed = JSON.parse(payload) as { jobs?: ApplyGuyJob[] };
  const allowedCategories = new Set(categories.map((category) => category.toLowerCase()));
  const jobs: CandidateJob[] = [];
  for (const job of parsed.jobs ?? []) {
    if (allowedCategories.size > 0 && !allowedCategories.has(String(job.category ?? "").toLowerCase())) continue;
    const applyUrl = canonicalizeUrl(job.listingUrl ?? "");
    const posted = job.posted ? parsePostedAt(job.posted) : null;
    const company = normalizeDisplayText(job.company ?? "");
    const title = normalizeDisplayText(job.title ?? "");
    const location = normalizeDisplayText(job.location ?? "") || "Location not stated";
    if (!applyUrl || new URL(applyUrl).hostname.endsWith("applyguy.ai") || !posted || !company || !title) continue;
    const season = normalizeDisplayText(job.season ?? "");
    const rawText = `${title} ${job.category ?? ""} ${location} ${season}`;
    jobs.push({
      company,
      title,
      term: season && !/not specified/i.test(season) ? season : inferTerm(rawText),
      location,
      workMode: inferWorkMode(rawText),
      postedAt: posted.postedAt,
      postedAtSource: posted.source,
      applyUrl,
      category: "Internship",
      salary: null,
      source,
      rawText,
    });
  }
  return jobs;
}

export function sourceAllowsAtsExpansion(sourceName: string, sources: JobSource[]): boolean {
  return sources.find((source) => source.name === sourceName)?.expandAtsBoards !== false;
}

type KeryxJob = { company?: string; title?: string; location?: string | null; url?: string; status?: string; cycle?: string;
  program?: string; posted_at?: string | null; sources?: { label?: string }[] };

/**
 * Keryx publishes every collection in one data file. Its Markdown pages stopped
 * naming where each listing came from on December 26, 2026, and only the data
 * file still does, so read that for any collection page of the repository.
 */
export function keryxDataUrl(collectionUrl: string): string {
  return collectionUrl.replace(/^(https:\/\/raw\.githubusercontent\.com\/[^/]+\/[^/]+\/[^/]+\/).*$/, "$1data/jobs.json");
}

/** The collection comes from the source name, for example "Keryx Non-Software Summer 2027" or "... New Grad 2027". */
function keryxCollection(source: string): { program: string; cycle: string } | null {
  const match = source.match(/\b(spring|summer|fall|winter|new grad) (20\d{2})\b/i);
  if (!match) return null;
  return /new grad/i.test(match[1]) ? { program: "new-grad", cycle: match[2] } : { program: "internship", cycle: `${match[1].toLowerCase()}-${match[2]}` };
}

export function parseKeryxSource(text: string, source: string, now = new Date()): CandidateJob[] {
  const rows = (JSON.parse(text) as { jobs?: KeryxJob[] }).jobs;
  const collection = keryxCollection(source);
  if (!Array.isArray(rows) || !collection) throw new Error("Unrecognized Keryx data file or collection name");
  const direct = (job: KeryxJob) => Array.isArray(job.sources) && job.sources.some(row => /^(?:workday|greenhouse|lever|ashby|smartrecruiters) direct$/i.test(row.label ?? ""));
  // A changed layout must show up as a failed source, never as an empty one.
  if (!rows.some(direct)) throw new Error("Keryx data file names no direct employer sources");
  const jobs: CandidateJob[] = [];
  for (const row of rows) {
    if (row.status !== "open" || row.program !== collection.program || row.cycle !== collection.cycle || !direct(row)) continue;
    const applyUrl = canonicalizeUrl(row.url ?? "");
    if (!applyUrl) continue;
    const url = new URL(applyUrl);
    const directAts = url.hostname.endsWith(".myworkdayjobs.com") || ["boards.greenhouse.io", "job-boards.greenhouse.io", "job-boards.eu.greenhouse.io", "jobs.lever.co", "jobs.eu.lever.co", "jobs.ashbyhq.com", "jobs.smartrecruiters.com"].includes(url.hostname);
    if (!directAts || url.protocol !== "https:" || url.username || url.password) continue;
    const company = cleanText(row.company ?? "");
    const title = cleanText(row.title ?? "");
    const category = /new grad/i.test(source) ? "New grad" : "Internship";
    const rawText = `${company} ${title} ${cleanText(row.location ?? "")}`;
    const families = classifyRoleTags({ title, category, rawText }).map(tag => ROLE_TAGS.find(role => role.value === tag)?.family);
    if (!company || !title || !isEarlyCareerTitle(title, "") || (families.includes("software") && !families.includes("product")) || !families.some(family => ["engineering", "product", "design", "operations", "marketing", "finance-quant", "it-security"].includes(family ?? ""))) continue;
    // Academic hints and discovery sources are not employer statements. Keep
    // them out of eligibility and risk classification. Missing dates are first
    // observed here, never invented as employer posting dates.
    const dateText = cleanText(row.posted_at ?? "");
    const missingDate = /^(?:—|-|not (?:stated|available)|unknown|date unknown)?$/i.test(dateText);
    if (!missingDate && !/^\d{4}-\d{2}-\d{2}$/.test(dateText)) continue;
    const posted = missingDate ? null : parsePostedAt(dateText, now);
    if (!missingDate && (!posted || posted.postedAt.slice(0, 10) !== dateText)) continue;
    jobs.push({ company, title, category, location: cleanText(row.location ?? "") || "Location not stated",
      term: inferTerm(`${title} ${source}`), workMode: inferWorkMode(rawText),
      postedAt: posted?.postedAt ?? now.toISOString(), postedAtSource: posted?.source ?? "first_seen",
      applyUrl, salary: null, source, rawText });
  }
  return jobs;
}
