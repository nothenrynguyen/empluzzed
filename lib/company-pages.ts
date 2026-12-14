import type { PublicJob } from "./jobs";
import type { BoardType } from "./seo";

/**
 * A company needs at least this many current jobs, across both boards, to get its own page.
 * Every hourly deployment stores all pages, and the free Vercel plan keeps 10 GB of deployments,
 * so pages are limited to larger employers and to the newest roles on each board.
 */
export const MIN_COMPANY_PAGE_JOBS = 10;

/** Newest roles listed per board on a company page; the rest are counted and linked to the board. */
export const MAX_COMPANY_PAGE_ROWS = 20;

export type CompanyJob = PublicJob & { board: BoardType };

export type CompanyPage = {
  slug: string;
  name: string;
  internships: CompanyJob[];
  fulltime: CompanyJob[];
  total: number;
};

/**
 * Feeds sometimes decorate company names with markers (a passport for sponsorship, a flag for
 * citizenship) or cut long names short with an ellipsis. Pages show the plain name.
 */
export function cleanCompanyName(name: string): string {
  return name
    .replace(/[\u{1F000}-\u{1FAFF}\u{2600}-\u{27BF}\u{FE0F}\u{200D}]/gu, "")
    .replace(/\s+/g, " ")
    .trim();
}

/** URL-safe slug for a company, stable across refreshes: "Nestlé" becomes "nestle", "AT&T" becomes "at-and-t". */
export function companySlug(name: string): string {
  return cleanCompanyName(name)
    .replace(/…$/, "")
    .normalize("NFKD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase()
    .replace(/&/g, " and ")
    .replace(/['’]/g, "")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 80)
    .replace(/-+$/g, "");
}

function publishedTime(job: PublicJob): number {
  const value = Date.parse(job.firstPublishedAt ?? job.postedAt);
  return Number.isFinite(value) ? value : 0;
}

const newestFirst = (a: PublicJob, b: PublicJob) => publishedTime(b) - publishedTime(a) || a.title.localeCompare(b.title);

/** The most common spelling wins; ties go to the full (not truncated) name, then alphabetical order. */
function preferredName(names: Map<string, number>): string {
  return [...names].sort(([a, countA], [b, countB]) =>
    countB - countA || Number(a.endsWith("…")) - Number(b.endsWith("…")) || a.localeCompare(b))[0][0];
}

/** Groups current jobs by company and keeps companies with enough jobs for a useful page, largest first. */
export function buildCompanyPages(boards: Record<BoardType, readonly PublicJob[]>, minJobs = MIN_COMPANY_PAGE_JOBS): CompanyPage[] {
  const groups = new Map<string, { names: Map<string, number>; internships: CompanyJob[]; fulltime: CompanyJob[] }>();
  for (const board of ["internships", "fulltime"] as const) {
    for (const job of boards[board]) {
      const slug = companySlug(job.company);
      if (!slug) continue;
      const group = groups.get(slug) ?? { names: new Map(), internships: [], fulltime: [] };
      const name = cleanCompanyName(job.company);
      group.names.set(name, (group.names.get(name) ?? 0) + 1);
      const list: CompanyJob[] = board === "internships" ? group.internships : group.fulltime;
      list.push({ ...job, board });
      groups.set(slug, group);
    }
  }
  const pages: CompanyPage[] = [];
  for (const [slug, group] of groups) {
    const total = group.internships.length + group.fulltime.length;
    if (total < minJobs) continue;
    pages.push({
      slug,
      name: preferredName(group.names),
      internships: group.internships.sort(newestFirst),
      fulltime: group.fulltime.sort(newestFirst),
      total,
    });
  }
  return pages.sort((a, b) => b.total - a.total || a.name.localeCompare(b.name));
}

const count = (value: number, one: string, many: string) => `${value.toLocaleString("en-US")} ${value === 1 ? one : many}`;

/** "12 internships and 3 early-career jobs", leaving out a board with none. */
export function companyJobSummary(page: Pick<CompanyPage, "internships" | "fulltime">): string {
  const parts = [
    page.internships.length ? count(page.internships.length, "internship", "internships") : null,
    page.fulltime.length ? count(page.fulltime.length, "early-career job", "early-career jobs") : null,
  ].filter(Boolean);
  return parts.join(" and ");
}

export function companyPageTitle(page: Pick<CompanyPage, "name" | "internships" | "fulltime">): string {
  const kinds = [page.internships.length ? "Internships" : null, page.fulltime.length ? "New Grad Jobs" : null].filter(Boolean).join(" and ");
  return `${page.name} ${kinds} | empluzzed`;
}

export function companyPageDescription(page: CompanyPage): string {
  return `${companyJobSummary(page)} open at ${page.name} right now, verified and refreshed hourly. No sign-up, and Apply goes to the employer.`;
}
