import type { CandidateJob } from "./source-normalization";
import { canonicalizeUrl, inferTerm, inferWorkMode, jobIdentity } from "./source-normalization";
import { hasRequiredExperienceConflict, qualificationText } from "./early-career-evidence";
import { reviewedAtsApplicationUrl, reviewedGreenhouseBoard } from "./reviewed-ats-domains";
import { parseSmartRecruitersJobUrl } from "./smartrecruiters";

export type AtsProvider = "greenhouse" | "lever" | "ashby" | "smartrecruiters" | "workable" | "oracle";
/** Providers whose public list APIs page through results (ROADMAP C11). */
export const PAGED_ATS_PROVIDERS = new Set<AtsProvider>(["smartrecruiters", "workable", "oracle"]);
const PROVIDER_LABELS: Record<AtsProvider, string> = {
  greenhouse: "Greenhouse", lever: "Lever", ashby: "Ashby", smartrecruiters: "SmartRecruiters", workable: "Workable", oracle: "Oracle",
};

export type AtsBoard = {
  id: string;
  provider: AtsProvider;
  key: string;
  company: string;
  source: string;
  endpoint: string;
  /** Exact posting URLs from feeds that point to this board. A board posting
   * that matches one by its native posting ID also confirms that URL, so a
   * slug or language variant is not mistaken for a closed job. */
  aliasUrls?: string[];
};

export type AtsBoardSeed = Pick<AtsBoard, "provider" | "key" | "company">;

type BoardJob = {
  title: string;
  location: string;
  applyUrl: string;
  postedAt?: string | number | null;
  description?: string;
};

const ORACLE_HOST = /^[a-z0-9-]+\.fa\.[a-z0-9]+\.oraclecloud\.com$/;
const ORACLE_SITE = /^[A-Za-z0-9_-]{1,40}$/;
const ORACLE_JOB_PATH = /^\/hcmUI\/CandidateExperience\/[a-z]{2}(?:-[a-z]{2})?\/sites\/([A-Za-z0-9_-]{1,40})\/job\/([A-Za-z0-9_-]{1,40})\/?$/i;
const WORKABLE_JOB_PATH = /^\/([a-z0-9][a-z0-9-]{0,80})\/j\/([0-9a-z]{6,12})(?:\/(?:apply)?)?\/?$/i;

export type AtsPostingReference = { provider: "smartrecruiters" | "workable" | "oracle"; key: string; postingId: string };

/** The board and native posting ID behind an exact public SmartRecruiters,
 * Workable or Oracle Recruiting Cloud posting URL. Landing pages, search pages
 * and unrecognized routes return null, so they never get board evidence. */
export function atsPostingReference(value: string): AtsPostingReference | null {
  try {
    const url = new URL(value);
    if (url.protocol !== "https:" || url.username || url.password || url.port) return null;
    const host = url.hostname.toLowerCase();
    if (host === "jobs.smartrecruiters.com") {
      const posting = parseSmartRecruitersJobUrl(url.href);
      return posting ? { provider: "smartrecruiters", key: posting.companyIdentifier, postingId: posting.jobId } : null;
    }
    if (host === "apply.workable.com") {
      const match = url.pathname.match(WORKABLE_JOB_PATH);
      if (!match || ["api", "j"].includes(match[1].toLowerCase())) return null;
      return { provider: "workable", key: match[1], postingId: match[2].toUpperCase() };
    }
    if (ORACLE_HOST.test(host)) {
      const match = url.pathname.match(ORACLE_JOB_PATH);
      return match ? { provider: "oracle", key: `${host}/${match[1]}`, postingId: match[2] } : null;
    }
  } catch { /* Invalid links have no board. */ }
  return null;
}

function postingKey(reference: AtsPostingReference | null): string | null {
  return reference ? `${reference.provider}:${reference.key.toLowerCase()}:${reference.postingId.toLowerCase()}` : null;
}

function oracleBoardParts(key: string): { host: string; site: string } {
  const [host, site, ...rest] = key.split("/");
  if (rest.length || !host || !site || !ORACLE_HOST.test(host) || !ORACLE_SITE.test(site)) throw new Error("Invalid Oracle board key: expected host/site");
  return { host, site };
}

export type AtsBoardResult = {
  board: AtsBoard;
  jobs: CandidateJob[];
  liveIdentities: Set<string>;
  /** Native posting keys for paged providers; see {@link boardListsPosting}. */
  livePostingKeys?: Set<string>;
  unverifiedIdentities?: Set<string>;
  /** Why a paged board's list is partial (page ceiling or a short list). */
  incomplete?: string;
  /** Feed URLs for this board whose native posting ID the board does not list. */
  unlistedAliases?: number;
  ineligibleUrls?: string[];
  experienceConflictUrls?: string[];
};

const ASHBY_BOARD_ALIASES: Record<string, string> = { "luma-ai": "lumaai", "commure-athelas": "Commure" };

export function createAtsBoard(seed: AtsBoardSeed, source = "Pinned ATS"): AtsBoard {
  // Current board links verified on the employers' official careers pages.
  const originalKey = seed.key.trim();
  const key = seed.provider === "ashby" ? ASHBY_BOARD_ALIASES[originalKey.toLowerCase()] ?? originalKey : originalKey;
  const normalizedKey = key.toLowerCase();
  if (seed.provider === "smartrecruiters" || seed.provider === "workable") {
    if (!/^[A-Za-z0-9][A-Za-z0-9_.-]{0,100}$/.test(key)) throw new Error(`Invalid ${seed.provider} board key`);
    return {
      id: `${seed.provider}:${normalizedKey}`, provider: seed.provider, key, company: seed.company, source,
      endpoint: seed.provider === "smartrecruiters"
        ? `https://api.smartrecruiters.com/v1/companies/${encodeURIComponent(key)}/postings`
        : `https://apply.workable.com/api/v1/widget/accounts/${encodeURIComponent(key)}`,
    };
  }
  if (seed.provider === "oracle") {
    const { host, site } = oracleBoardParts(key);
    return {
      id: `oracle:${host}:${site.toLowerCase()}`, provider: "oracle", key: `${host}/${site}`, company: seed.company, source,
      endpoint: `https://${host}/hcmRestApi/resources/latest/recruitingCEJobRequisitions`,
    };
  }
  const endpoint = seed.provider === "greenhouse"
    ? `https://boards-api.greenhouse.io/v1/boards/${encodeURIComponent(key)}/jobs?content=true`
    : seed.provider === "lever"
      ? `https://api.lever.co/v0/postings/${encodeURIComponent(key)}?mode=json&limit=1000`
      : `https://api.ashbyhq.com/posting-api/job-board/${encodeURIComponent(key)}`;

  return {
    id: seed.provider === "lever" ? `lever:api.lever.co:${normalizedKey}` : `${seed.provider}:${normalizedKey}`,
    provider: seed.provider,
    key,
    company: seed.company,
    source,
    endpoint,
  };
}

export function discoverAtsBoard(applyUrl: string, company: string, source: string): AtsBoard | null {
  const reviewed = reviewedGreenhouseBoard(applyUrl);
  if (reviewed) return createAtsBoard({ provider: "greenhouse", ...reviewed }, source);
  const posting = atsPostingReference(applyUrl);
  if (posting) {
    try { return createAtsBoard({ provider: posting.provider, key: posting.key, company }, source); }
    catch { return null; }
  }
  const canonical = canonicalizeUrl(applyUrl);
  if (!canonical) return null;
  const url = new URL(canonical);
  const [encodedKey] = url.pathname.split("/").filter(Boolean);
  if (!encodedKey || encodedKey === "embed") return null;
  let key: string;
  try {
    key = decodeURIComponent(encodedKey);
  } catch {
    return null;
  }

  if (/^(?:job-boards\.|boards\.)greenhouse\.io$/i.test(url.hostname)) {
    return createAtsBoard({ provider: "greenhouse", key, company }, source);
  }
  if (/^jobs(?:\.eu)?\.lever\.co$/i.test(url.hostname)) {
    const apiHost = url.hostname === "jobs.eu.lever.co" ? "api.eu.lever.co" : "api.lever.co";
    return {
      id: `lever:${apiHost}:${key.toLowerCase()}`,
      provider: "lever",
      key,
      company,
      source,
      endpoint: `https://${apiHost}/v0/postings/${encodeURIComponent(key)}?mode=json&limit=1000`,
    };
  }
  if (url.hostname === "jobs.ashbyhq.com") {
    return createAtsBoard({ provider: "ashby", key, company }, source);
  }
  return null;
}

export function isEarlyCareerTitle(title: string, description = ""): boolean {
  const explicitEarlyCareer = /\b(?:intern(?:ship)?|co-?op|new (?:college )?grad(?:uate)?|early career|university grad(?:uate)?|entry[- ]level)\b/i.test(title);
  if (/\b(?:senior|sr\.?|staff|principal|director|head|lead)\b/i.test(title)) return false;
  const titleSignal = /\bgraduate\b|\bassociate (?:software |electrical |mechanical |civil |structural |systems? )?engineer\b|\bassociate consultant\b|\bintern(ship)?\b|\bco-?op\b|\bnew (?:college )?grad(uate)?\b|\bentry[- ]level\b|\bearly career\b|\buniversity (?:grad|graduate|hire)\b|\bcampus (?:hire|recruit)\b|\bjunior\b|\bjr\.?\b|\b(?:engineer|scientist|analyst|specialist) i\b|\bassociate solutions? engineer\b|\bsupport engineer(?:ing)? tier 1\b/i.test(title);

  const normalizedDescription = qualificationText(description).replace(/\s+/g, " ");
  const descriptionSignal = /\b(?:entry[- ]level|new (?:college )?grad(?:uate)?|early career|university grad(?:uate)?)\b/i.test(normalizedDescription)
    || /\b(?:0|1)\s*(?:-|to)\s*[123]\s+(?:years?|yrs?)\b[^.]{0,60}\bexperience\b/i.test(normalizedDescription)
    || /\b(?:experience|professional experience)\b[^.]{0,60}\b(?:0|1)\s*(?:-|to)\s*[123]\s+(?:years?|yrs?)\b/i.test(normalizedDescription)
    || /\bup to\s+3\s+(?:years?|yrs?)\b[^.]{0,60}\bexperience\b/i.test(normalizedDescription)
    || /\b(?:one|1)\+?\s+(?:years?|yrs?)\b[^.]{0,60}\bexperience\b/i.test(normalizedDescription);
  const descriptionQualifiedProductProgramManager = /\b(?:product|technical program) manager\b/i.test(title) && descriptionSignal;
  if (/\bmanager\b/i.test(title) && !explicitEarlyCareer && !descriptionQualifiedProductProgramManager) return false;
  return titleSignal || (descriptionSignal && !hasRequiredExperienceConflict(description));
}

function validPostedAt(value: unknown): string | null {
  const date = typeof value === "number" ? new Date(value) : typeof value === "string" ? new Date(value) : null;
  return date && Number.isFinite(date.getTime()) ? date.toISOString() : null;
}

function parseBoardJobs(board: AtsBoard, payload: unknown): BoardJob[] {
  const rows: unknown = board.provider === "lever" ? payload : payload && typeof payload === "object" ? (payload as { jobs?: unknown }).jobs : null;
  if (!Array.isArray(rows) || rows.some(row => !row || typeof row !== "object" || Array.isArray(row))) {
    throw new Error(`Invalid ${board.provider} board payload: expected job records`);
  }
  for (const row of rows as Record<string, unknown>[]) {
    const title = board.provider === "lever" ? row.text : row.title;
    const url = board.provider === "greenhouse" ? row.absolute_url : board.provider === "lever" ? row.applyUrl ?? row.hostedUrl : row.applyUrl ?? row.jobUrl;
    if (typeof title !== "string" || (board.provider !== "ashby" && !title.trim()) || typeof url !== "string" || !canonicalizeUrl(url)) {
      throw new Error(`Invalid ${board.provider} board payload: missing job title or URL`);
    }
  }
  if (board.provider === "greenhouse") {
    const jobs = (payload as { jobs?: Array<Record<string, unknown>> }).jobs ?? [];
    return jobs.map((job) => ({
      title: String(job.title ?? ""),
      location: String((job.location as { name?: unknown } | undefined)?.name ?? "Location not stated"),
      applyUrl: String(job.absolute_url ?? ""),
      description: String(job.content ?? ""),
    }));
  }
  if (board.provider === "lever") {
    const jobs = Array.isArray(payload) ? payload as Array<Record<string, unknown>> : [];
    return jobs.map((job) => {
      const categories = job.categories as { location?: unknown; commitment?: unknown; team?: unknown } | undefined;
      return {
        title: String(job.text ?? ""),
        location: String(categories?.location ?? "Location not stated"),
        applyUrl: String(job.applyUrl ?? job.hostedUrl ?? ""),
        postedAt: typeof job.createdAt === "number" ? job.createdAt : null,
        description: [String(job.descriptionPlain ?? job.description ?? ""),
          ...(Array.isArray(job.lists) ? job.lists.flatMap(section => {
            if (!section || typeof section !== "object") return [];
            const { text, content } = section as Record<string, unknown>;
            return [typeof text === "string" ? text : "", typeof content === "string" ? content : ""];
          }) : []), String(categories?.commitment ?? ""), String(categories?.team ?? "")].join("\n"),
      };
    });
  }
  const jobs = (payload as { jobs?: Array<Record<string, unknown>> }).jobs ?? [];
  return jobs
    .filter((job) => job.isListed !== false)
    .map((job) => ({
      title: String(job.title ?? ""),
      location: String(job.location ?? "Location not stated"),
      applyUrl: String(job.applyUrl ?? job.jobUrl ?? ""),
      postedAt: typeof job.publishedAt === "string" ? job.publishedAt : null,
      description: `${String(job.descriptionPlain ?? "")} ${String(job.department ?? "")} ${String(job.team ?? "")}`,
    }));
}

async function getBoardJson(url: string): Promise<unknown> {
  const response = await fetch(url, {
    headers: { accept: "application/json", "user-agent": "empluzzed/0.2" },
    signal: AbortSignal.timeout(12_000),
  });
  if (!response.ok) throw new Error(`${response.status} ${response.statusText}`);
  return response.json();
}

/** Request ceiling per paged board. A larger board keeps the postings read so
 * far and reports itself incomplete. That is safe because a paged board never
 * confirms a closure: feed URLs it does not list stay unverified. */
export const MAX_BOARD_PAGES = 40;
const SMARTRECRUITERS_COUNTRIES = ["us", "ca"] as const;
const COUNTRY_NAMES: Record<string, string> = { us: "United States", ca: "Canada" };

function record(value: unknown): Record<string, unknown> | null {
  return value && typeof value === "object" && !Array.isArray(value) ? value as Record<string, unknown> : null;
}
const text = (value: unknown) => typeof value === "string" ? value.trim() : "";

function invalid(provider: AtsProvider, detail: string): never {
  throw new Error(`Invalid ${provider} board payload: ${detail}`);
}

// SmartRecruiters lists only public, active postings. Locations outside the
// United States and Canada are never eligible here, so the board asks for
// those two countries rather than paging through global employers.
async function loadSmartRecruitersJobs(board: AtsBoard, notes: Set<string>): Promise<BoardJob[]> {
  const jobs = new Map<string, BoardJob>();
  let requests = 0;
  for (const country of SMARTRECRUITERS_COUNTRIES) {
    for (let offset = 0, total = Infinity; offset < total;) {
      if (++requests > MAX_BOARD_PAGES) { notes.add(`Stopped after ${MAX_BOARD_PAGES} pages; later postings were not read.`); break; }
      const payload = record(await getBoardJson(`${board.endpoint}?limit=100&offset=${offset}&country=${country}`));
      const rows = payload?.content;
      if (!payload || !Array.isArray(rows) || typeof payload.totalFound !== "number") invalid("smartrecruiters", "expected job records");
      total = payload.totalFound as number;
      if (!rows.length && offset < total) notes.add(`The list ended at ${offset} of ${total} stated postings.`);
      if (!rows.length) break;
      for (const value of rows) {
        const row = record(value);
        const id = row && (typeof row.id === "string" || typeof row.id === "number") ? String(row.id) : "";
        if (!row || !/^\d+$/.test(id) || typeof row.name !== "string") invalid("smartrecruiters", "missing job title or URL");
        const location = record(row.location);
        const countryCode = text(location?.country).toLowerCase();
        const place = text(location?.fullLocation) || [text(location?.city), text(location?.region), COUNTRY_NAMES[countryCode] ?? countryCode.toUpperCase()].filter(Boolean).join(", ");
        jobs.set(id, {
          title: row.name as string,
          location: [place, location?.remote === true ? "Remote" : ""].filter(Boolean).join(" / ") || "Location not stated",
          applyUrl: `https://jobs.smartrecruiters.com/${board.key}/${id}`,
          postedAt: text(row.releasedDate) || null,
        });
      }
      offset += rows.length;
    }
  }
  return [...jobs.values()];
}

// Workable throttles bursts (HTTP 429 seen live on back-to-back requests), so
// its boards are read one at a time with a pause between them.
let workableQueue: Promise<unknown> = Promise.resolve();
function nextWorkableSlot(): Promise<void> {
  const spacing = Number(process.env.WORKABLE_REQUEST_SPACING_MS ?? 2_000);
  const slot = workableQueue.then(() => new Promise<void>(resolve => setTimeout(resolve, spacing)));
  workableQueue = slot;
  return slot;
}

// Workable's documented public widget endpoint returns every published job.
async function loadWorkableJobs(board: AtsBoard): Promise<BoardJob[]> {
  await nextWorkableSlot();
  const payload = record(await getBoardJson(board.endpoint));
  const rows = payload?.jobs;
  if (!Array.isArray(rows)) invalid("workable", "expected job records");
  return rows.map(value => {
    const row = record(value);
    const shortcode = text(row?.shortcode);
    if (!row || !/^[0-9a-z]{6,12}$/i.test(shortcode) || typeof row.title !== "string") invalid("workable", "missing job title or URL");
    const firstLocation = Array.isArray(row.locations) ? record(row.locations[0]) : null;
    const place = [text(row.city) || text(firstLocation?.city), text(row.state) || text(firstLocation?.region), text(row.country) || text(firstLocation?.country)].filter(Boolean).join(", ");
    return {
      title: row.title as string,
      location: [place, row.telecommuting === true ? "Remote" : ""].filter(Boolean).join(" / ") || "Location not stated",
      applyUrl: `https://apply.workable.com/${board.key}/j/${shortcode.toUpperCase()}`,
      postedAt: text(row.published_on) || text(row.created_at) || null,
      description: text(row.department),
    };
  });
}

// Oracle Recruiting Cloud candidate-experience sites read this public
// requisition finder anonymously. Pages advance by the rows actually returned.
async function loadOracleJobs(board: AtsBoard, notes: Set<string>): Promise<BoardJob[]> {
  const { host, site } = oracleBoardParts(board.key);
  const jobs = new Map<string, BoardJob>();
  for (let offset = 0, total = Infinity, requests = 0; offset < total;) {
    if (++requests > MAX_BOARD_PAGES) { notes.add(`Stopped after ${MAX_BOARD_PAGES} pages; later postings were not read.`); break; }
    const payload = record(await getBoardJson(`${board.endpoint}?onlyData=true&expand=requisitionList.secondaryLocations&finder=findReqs;siteNumber=${encodeURIComponent(site)},limit=100,offset=${offset},sortBy=POSTING_DATES_DESC`));
    const search = Array.isArray(payload?.items) ? record(payload.items[0]) : null;
    const rows = search?.requisitionList;
    if (!search || !Array.isArray(rows) || typeof search.TotalJobsCount !== "number") invalid("oracle", "expected job records");
    total = search.TotalJobsCount as number;
    // Large Oracle sites (seen live: Oracle, BNY, Emerson) stop returning rows
    // before their stated total. Keep what was listed.
    if (!rows.length && offset < total) notes.add(`The list ended at ${offset} of ${total} stated postings.`);
    if (!rows.length) break;
    for (const value of rows) {
      const row = record(value);
      const id = row && (typeof row.Id === "string" || typeof row.Id === "number") ? String(row.Id) : "";
      if (!row || !/^[A-Za-z0-9_-]{1,40}$/.test(id) || typeof row.Title !== "string") invalid("oracle", "missing job title or URL");
      jobs.set(id, {
        title: row.Title as string,
        location: text(row.PrimaryLocation) || "Location not stated",
        applyUrl: `https://${host}/hcmUI/CandidateExperience/en/sites/${site}/job/${id}`,
        postedAt: text(row.PostedDate) || null,
        description: text(row.ShortDescriptionStr),
      });
    }
    offset += rows.length;
  }
  return [...jobs.values()];
}

async function loadBoardJobs(board: AtsBoard, notes: Set<string>): Promise<BoardJob[]> {
  if (board.provider === "smartrecruiters") return loadSmartRecruitersJobs(board, notes);
  if (board.provider === "workable") return loadWorkableJobs(board);
  if (board.provider === "oracle") return loadOracleJobs(board, notes);
  return parseBoardJobs(board, await getBoardJson(board.endpoint));
}

export async function fetchAtsBoard(board: AtsBoard, now = new Date()): Promise<AtsBoardResult> {
  const notes = new Set<string>();
  const parsed = await loadBoardJobs(board, notes);
  const aliases = new Map<string, string[]>();
  for (const url of board.aliasUrls ?? []) {
    const key = postingKey(atsPostingReference(url));
    if (key) aliases.set(key, [...(aliases.get(key) ?? []), url]);
  }
  const liveIdentities = new Set<string>();
  const livePostingKeys = new Set<string>();
  const unverifiedIdentities = new Set<string>();
  const ineligibleUrls: string[] = [];
  const experienceConflictUrls: string[] = [];
  const jobs: CandidateJob[] = [];

  for (const job of parsed) {
    const boardUrl = canonicalizeUrl(reviewedAtsApplicationUrl(job.applyUrl));
    const key = PAGED_ATS_PROVIDERS.has(board.provider) && boardUrl ? postingKey(atsPostingReference(boardUrl)) : null;
    const matchedAliases = (key && aliases.get(key)) || [];
    // Prefer the exact URL a feed already lists, so the same opening is not
    // published twice under two spellings of one native posting ID.
    const applyUrl = canonicalizeUrl(matchedAliases[0] ?? "") ?? boardUrl;
    const identity = applyUrl && jobIdentity(applyUrl);
    if (!applyUrl || !boardUrl || !identity) continue;
    const identities = [...new Set([identity, jobIdentity(boardUrl), ...matchedAliases.map(jobIdentity)].filter((id): id is string => !!id))];
    // An Ashby posting can have a real URL but an empty title. Hold that
    // posting without discarding the valid board or claiming it is closed.
    if (!job.title.trim()) { for (const id of identities) unverifiedIdentities.add(id); continue; }
    for (const id of identities) liveIdentities.add(id);
    if (key) livePostingKeys.add(key);
    if (!isEarlyCareerTitle(job.title) && hasRequiredExperienceConflict(job.description ?? "")) experienceConflictUrls.push(applyUrl);
    if (!isEarlyCareerTitle(job.title, job.description)) {
      ineligibleUrls.push(applyUrl);
      continue;
    }
    const postedAt = validPostedAt(job.postedAt);
    const text = `${job.title} ${job.location} ${job.description ?? ""}`;
    jobs.push({
      company: board.company,
      title: job.title,
      term: inferTerm(text),
      location: job.location || "Location not stated",
      workMode: inferWorkMode(text),
      postedAt: postedAt ?? now.toISOString(),
      postedAtSource: postedAt ? "exact" : "first_seen",
      applyUrl,
      category: /\bintern(ship)?\b|\bco-?op\b/i.test(job.title) ? "Internship" : "New grad",
      salary: null,
      source: `Direct ATS (${PROVIDER_LABELS[board.provider]})`,
      rawText: text,
    });
  }
  // A paged provider's list is not closure evidence for a feed URL it omits.
  // SmartRecruiters, for one, re-posts a live job under a new posting ID and
  // still answers the old ID as active. Leave omitted feed URLs to the existing
  // posting and page checks rather than mark them closed.
  let unlistedAliases = 0;
  for (const [key, urls] of aliases) {
    if (livePostingKeys.has(key)) continue;
    for (const url of urls) {
      const identity = jobIdentity(url);
      if (identity && !liveIdentities.has(identity) && !unverifiedIdentities.has(identity)) { unverifiedIdentities.add(identity); unlistedAliases += 1; }
    }
  }
  return { board, jobs, liveIdentities, ...(PAGED_ATS_PROVIDERS.has(board.provider) ? { livePostingKeys, unlistedAliases } : {}), ...(notes.size ? { incomplete: [...notes].join(" ") } : {}), unverifiedIdentities, ineligibleUrls, experienceConflictUrls };
}

/** Whether a current board result lists this exact posting, by URL identity or native posting ID. */
export function boardListsPosting(result: Pick<AtsBoardResult, "liveIdentities" | "livePostingKeys">, url: string): boolean {
  const identity = jobIdentity(url);
  if (identity && result.liveIdentities.has(identity)) return true;
  const key = postingKey(atsPostingReference(url));
  return !!key && !!result.livePostingKeys?.has(key);
}
