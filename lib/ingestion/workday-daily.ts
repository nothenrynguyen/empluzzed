import { isEarlyCareerTitle } from "../ats-boards";
import { evaluateCompanyQuality, type CompanyTrustEntry, type VerifiedCompany } from "../company-quality";
import { hasRequiredExperienceConflict } from "../early-career-evidence";
import { getJobLocationMetadata } from "../job-location-policy";
import { classifyRoleTags } from "../role-areas";
import { canonicalizeUrl, inferTerm, inferWorkMode, type CandidateJob } from "../source-normalization";
import { workdayRequisition } from "../workday-identity";

// Owner decision (December 22, 2026): Stapply's free daily Workday file (CC0)
// adds jobs, shows that a listed job is still open, and clears jobs that have
// left it. A separate daily workflow reads the file; the hourly refresh reads
// only the small committed result and never contacts Workday or Stapply.
export const WORKDAY_DAILY_SOURCE = "Stapply Workday";
export const WORKDAY_DAILY_URL = "https://storage.stapply.ai/jobs/v1/workday/jobs.parquet";
const HOUR = 3_600_000;
/** A result older than this is an outage: it adds, confirms and closes nothing. */
export const WORKDAY_DAILY_MAX_AGE_HOURS = 72;
/** New jobs must have been posted this recently. A published job may stay longer while listed. */
export const WORKDAY_DAILY_MAX_POSTING_DAYS = 120;
const MIN_ROWS = 500_000;
const MIN_ROWS_SHARE = 0.7;
const MIN_TENANT_SHARE = 0.5;

export type WorkdayDailyRow = {
  url: string; title: string; company: string; location: string | null; country_iso: string | null; posted_at: string | null;
  is_stale: boolean | null; employment_type: string | null; commitment: string | null; description?: string | null;
};
export type WorkdayDailyJob = Pick<CandidateJob, "company" | "title" | "term" | "location" | "workMode" | "postedAt" | "category" | "applyUrl">;
export type WorkdayDaily = {
  version: 1;
  /** Newest collection time inside the file, not the time we downloaded it. */
  datasetAt: string;
  rows: number;
  /** Rows per employer host, only for employers with a job we follow. */
  tenants: Record<string, number>;
  /** Followed jobs in the file. */
  listed: string[];
  /** Followed jobs missing from the file, with the first and latest file that lacked them. */
  absent: Record<string, { since: string; latest: string }>;
  jobs: WorkdayDailyJob[];
};

function workdayUrl(value: string) {
  try {
    const url = new URL(value);
    if (url.protocol !== "https:" || url.username || url.password || !/^[a-z0-9-]+\.wd\d+\.myworkdayjobs\.com$/i.test(url.hostname)) return null;
    const parts = url.pathname.split("/").filter(Boolean);
    const job = parts.findIndex(part => part.toLowerCase() === "job");
    if (job < 1) return null;
    return { tenant: url.hostname.split(".")[0].toLowerCase(), site: `${url.hostname}/${parts[job - 1]}`.toLowerCase(), requisition: workdayRequisition(decodeURIComponent(parts.at(-1)!)) };
  } catch { return null; }
}

/** One requisition at one employer, whichever of its career sites lists it. */
export function workdayDailyKey(value: string): string | null {
  const url = workdayUrl(value);
  return url?.requisition ? `${url.tenant}:${url.requisition}` : null;
}
export const workdayDailySite = (value: string) => workdayUrl(value)?.site ?? null;

const COUNTRIES: Record<string, string> = { US: "United States", CA: "Canada", GB: "United Kingdom" };
const isInternship = (title: string) => /\bintern(?:ship)?\b|\bco-?op\b/i.test(title);

/** Cheap checks that need no description. */
export function mayBeDailyJob(row: WorkdayDailyRow, now: Date, publishedKeys: ReadonlySet<string>): boolean {
  if (row.is_stale || !row.country_iso || !COUNTRIES[row.country_iso] || !row.title || !row.company) return false;
  if (row.employment_type === "PART_TIME" || /\bpart[- ]?time\b/i.test(`${row.title} ${row.commitment ?? ""}`)) return false;
  // Description wording alone lets in many store and sales jobs, so the title must say it.
  if (!isEarlyCareerTitle(row.title)) return false;
  const key = workdayDailyKey(row.url);
  const posted = Date.parse(row.posted_at ?? "");
  if (!key || !Number.isFinite(posted) || posted > now.getTime()) return false;
  return now.getTime() - posted <= WORKDAY_DAILY_MAX_POSTING_DAYS * 24 * HOUR || publishedKeys.has(key);
}

/** The full check, with the description used for screening only and never kept. */
export function toDailyJob(row: WorkdayDailyRow, registry: VerifiedCompany[], trust: CompanyTrustEntry[],
  reviewedSite: (posting: { company: string; applyUrl: string }) => boolean): WorkdayDailyJob | null {
  const applyUrl = canonicalizeUrl(row.url);
  const description = row.description ?? "";
  if (!applyUrl || hasRequiredExperienceConflict(description)) return null;
  let location = (row.location ?? "").split(/\s*\|\s*/).filter(Boolean).join("; ");
  if (!getJobLocationMetadata({ location }).eligible) location = [location, COUNTRIES[row.country_iso!]].filter(Boolean).join(", ");
  if (!getJobLocationMetadata({ location }).eligible) return null;
  const quality = evaluateCompanyQuality({ name: row.company, title: row.title, applyUrl }, `${row.title} ${description}`, registry, trust);
  if (quality.status === "rejected") return null;
  // The refresh applies the same employer rule; storing jobs it cannot admit would only grow the file.
  if (quality.status !== "approved" && !(quality.coverageExceptionAllowed && reviewedSite({ company: row.company, applyUrl }))) return null;
  const term = inferTerm(row.title);
  const job: WorkdayDailyJob = {
    company: row.company, title: row.title, location, applyUrl,
    term: term === "Not stated" && isInternship(row.title) ? inferTerm(description) : term,
    workMode: inferWorkMode(`${row.title} ${location} ${description}`),
    postedAt: new Date(row.posted_at!).toISOString(),
    category: isInternship(row.title) ? "Internship" : "New grad",
  };
  // The refresh sees no description, so the title must also be enough for a role category.
  return classifyRoleTags({ ...job, rawText: "" }).length ? job : null;
}

export function buildWorkdayDaily(input: {
  previous: WorkdayDaily | null; datasetAt: string; rows: number; now: Date;
  followed: ReadonlyMap<string, string>; listed: ReadonlySet<string>; tenants: ReadonlyMap<string, number>; sites: ReadonlySet<string>; jobs: WorkdayDailyJob[];
}): WorkdayDaily {
  const { previous, datasetAt, now } = input;
  const age = now.getTime() - Date.parse(datasetAt);
  if (!(age >= -HOUR && age <= 36 * HOUR)) throw new Error(`Workday file is not current (${datasetAt}); keeping the last result.`);
  if (input.rows < Math.max(MIN_ROWS, (previous?.rows ?? 0) * MIN_ROWS_SHARE)) throw new Error(`Workday file shrank to ${input.rows} rows (${previous?.rows ?? "no"} before); keeping the last result.`);
  const followed = [...input.followed];
  const working = new Set(followed.filter(([key]) => input.listed.has(key)).map(([key]) => key.split(":")[0]));
  const absent: WorkdayDaily["absent"] = {};
  const tenants: Record<string, number> = {};
  for (const [key, url] of followed) {
    const tenant = key.split(":")[0];
    const count = input.tenants.get(tenant) ?? 0;
    if (count) tenants[tenant] = count;
    if (input.listed.has(key)) continue;
    // Absence means something only where the file clearly covers this career
    // site: it has the site, still lists another job we follow at the employer,
    // and did not suddenly lose most of that employer's rows.
    const before = previous?.absent[key];
    if (!input.sites.has(workdayDailySite(url) ?? "") || !working.has(tenant) || count < (previous?.tenants[tenant] ?? 0) * MIN_TENANT_SHARE) {
      if (before) absent[key] = before;
      continue;
    }
    absent[key] = { since: before?.since ?? datasetAt, latest: datasetAt };
  }
  return { version: 1, datasetAt, rows: input.rows, tenants, listed: followed.map(([key]) => key).filter(key => input.listed.has(key)).sort(), absent,
    jobs: input.jobs.toSorted((a, b) => a.applyUrl.localeCompare(b.applyUrl)) };
}

/** What the hourly refresh may take from the committed result. */
export function workdayDailyPolicy(daily: WorkdayDaily | null, now: Date) {
  const observed = Date.parse(daily?.datasetAt ?? "");
  const age = now.getTime() - observed;
  const fresh = !!daily && daily.version === 1 && age >= -HOUR && age <= WORKDAY_DAILY_MAX_AGE_HOURS * HOUR;
  const jobs = fresh ? daily.jobs : [];
  const listed = new Set(fresh ? [...daily.listed, ...jobs.map(job => workdayDailyKey(job.applyUrl)!)] : []);
  const evidence = { kind: "trusted-feed" as const, source: WORKDAY_DAILY_SOURCE, observedAt: daily?.datasetAt ?? "",
    expiresAt: fresh ? new Date(observed + WORKDAY_DAILY_MAX_AGE_HOURS * HOUR).toISOString() : "" };
  return {
    fresh,
    candidates: jobs.map((job): CandidateJob => ({ ...job, postedAtSource: "date_only", salary: null, source: WORKDAY_DAILY_SOURCE, rawText: `${job.title} ${job.location}`, sourceActive: true })),
    evidenceFor: (job: { applyUrl: string }) => listed.has(workdayDailyKey(job.applyUrl) ?? "") ? evidence : undefined,
    /** Missing from two different daily files in a row; one miss is never enough. */
    isClosed: (job: { applyUrl: string }) => {
      const key = workdayDailyKey(job.applyUrl);
      const row = fresh && key && !listed.has(key) ? daily.absent[key] : undefined;
      return !!row && row.latest === daily!.datasetAt && Date.parse(row.latest) - Date.parse(row.since) >= 12 * HOUR;
    },
  };
}
