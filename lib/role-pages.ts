import type { PublicJob } from "./jobs";
import { companySlug, cleanCompanyName, type CompanyJob } from "./company-pages";
import type { RoleTag } from "./role-areas";
import type { BoardType } from "./seo";

/** Newest jobs listed on a role page; the rest are counted and linked to the filtered board. */
export const MAX_ROLE_PAGE_ROWS = 40;

/** One employer posting in bulk should not fill the list, so each gets at most this many rows, all with different titles. */
export const MAX_ROLE_ROWS_PER_COMPANY = 3;

/** A listed role keeps its page (and its indexed URL) until it falls below this many current jobs. */
export const MIN_ROLE_PAGE_JOBS = 25;

/** Employers named under "Most openings". */
export const MAX_ROLE_TOP_COMPANIES = 8;

type RolePageDefinition = { tag: RoleTag; name: string; boards: readonly BoardType[] };

const BOTH = ["internships", "fulltime"] as const;
const INTERNSHIPS = ["internships"] as const;
const FULLTIME = ["fulltime"] as const;

/**
 * Role and board pairs that had at least 100 current jobs on December 28, 2026. The list is fixed
 * rather than recomputed each hour, so a role hovering around the bar does not turn an indexed URL
 * into a 404 and back.
 */
export const ROLE_PAGE_DEFINITIONS: readonly RolePageDefinition[] = [
  { tag: "software-engineering", name: "Software Engineering", boards: BOTH },
  { tag: "ai-ml-engineering", name: "AI and Machine Learning", boards: BOTH },
  { tag: "data-science", name: "Data Science", boards: INTERNSHIPS },
  { tag: "analytics", name: "Data Analytics", boards: INTERNSHIPS },
  { tag: "cybersecurity", name: "Cybersecurity", boards: INTERNSHIPS },
  { tag: "it-support-network", name: "IT and Networking", boards: BOTH },
  { tag: "general-engineering", name: "General Engineering", boards: BOTH },
  { tag: "mechanical", name: "Mechanical Engineering", boards: BOTH },
  { tag: "hardware-electrical", name: "Electrical and Hardware Engineering", boards: BOTH },
  { tag: "civil-infrastructure", name: "Civil Engineering", boards: BOTH },
  { tag: "process-manufacturing", name: "Process and Manufacturing Engineering", boards: BOTH },
  { tag: "systems-test", name: "Systems and Test Engineering", boards: BOTH },
  { tag: "materials-chemical", name: "Materials and Chemical Engineering", boards: INTERNSHIPS },
  { tag: "solutions-support", name: "Solutions and Customer Engineering", boards: FULLTIME },
  { tag: "product", name: "Product Management", boards: INTERNSHIPS },
  { tag: "program-management", name: "Program and Project Management", boards: INTERNSHIPS },
  { tag: "finance", name: "Finance", boards: BOTH },
  { tag: "quant", name: "Quant", boards: INTERNSHIPS },
  { tag: "business-analyst", name: "Business Analyst", boards: BOTH },
  { tag: "operations-supply-chain", name: "Operations and Supply Chain", boards: BOTH },
  { tag: "marketing-sales", name: "Marketing and Sales", boards: BOTH },
];

export type RolePage = {
  slug: string;
  tag: RoleTag;
  name: string;
  board: BoardType;
  heading: string;
  total: number;
  employers: number;
  newest: CompanyJob[];
  topCompanies: { slug: string; name: string; count: number }[];
};

const KIND = { internships: "internships", fulltime: "new-grad-jobs" } as const;
const HEADING = { internships: "Internships", fulltime: "New Grad Jobs" } as const;

function publishedTime(job: PublicJob): number {
  const value = Date.parse(job.firstPublishedAt ?? job.postedAt);
  return Number.isFinite(value) ? value : 0;
}

export function buildRolePages(boards: Record<BoardType, readonly PublicJob[]>, minJobs = MIN_ROLE_PAGE_JOBS): RolePage[] {
  const pages: RolePage[] = [];
  for (const { tag, name, boards: listed } of ROLE_PAGE_DEFINITIONS) {
    for (const board of listed) {
      const jobs = boards[board].filter((job) => job.roleTags?.includes(tag));
      if (jobs.length < minJobs) continue;
      const companies = new Map<string, { slug: string; name: string; count: number }>();
      for (const job of jobs) {
        const slug = companySlug(job.company);
        if (!slug) continue;
        const entry = companies.get(slug) ?? { slug, name: cleanCompanyName(job.company), count: 0 };
        entry.count++;
        companies.set(slug, entry);
      }
      const shown = new Map<string, Set<string>>();
      const newest = [...jobs]
        .sort((a, b) => publishedTime(b) - publishedTime(a) || a.company.localeCompare(b.company) || a.title.localeCompare(b.title))
        .filter((job) => {
          const slug = companySlug(job.company);
          const titles = shown.get(slug) ?? new Set<string>();
          shown.set(slug, titles);
          const title = job.title.trim().toLowerCase();
          if (titles.has(title) || titles.size >= MAX_ROLE_ROWS_PER_COMPANY) return false;
          titles.add(title);
          return true;
        })
        .slice(0, MAX_ROLE_PAGE_ROWS)
        .map((job) => ({ ...job, board }));
      pages.push({
        slug: `${tag}-${KIND[board]}`, tag, name, board, heading: `${name} ${HEADING[board]}`,
        total: jobs.length, employers: companies.size, newest,
        topCompanies: [...companies.values()].sort((a, b) => b.count - a.count || a.name.localeCompare(b.name)).slice(0, MAX_ROLE_TOP_COMPANIES),
      });
    }
  }
  return pages;
}

const count = (value: number, one: string, many: string) => `${value.toLocaleString("en-US")} ${value === 1 ? one : many}`;

/** "1,425 internships at 610 companies" */
export function rolePageSummary(page: Pick<RolePage, "board" | "total" | "employers">): string {
  const jobs = page.board === "internships" ? count(page.total, "internship", "internships") : count(page.total, "early-career job", "early-career jobs");
  return `${jobs} at ${count(page.employers, "company", "companies")}`;
}

export const rolePageTitle = (page: Pick<RolePage, "heading">) => `${page.heading} Hiring Now | empluzzed`;

export function rolePageDescription(page: RolePage): string {
  return `${page.heading}: ${rolePageSummary(page)}, verified and refreshed hourly. No sign-up, and Apply goes to the employer.`;
}

/** The board already filtered to this role. */
export const roleBoardHref = (page: Pick<RolePage, "board" | "tag">) => `${page.board === "internships" ? "/internships" : "/jobs"}?role=${page.tag}`;
