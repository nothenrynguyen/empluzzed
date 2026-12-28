import type { PublicJob } from "./jobs";

/** Public origin used for canonical links, the sitemap and robots.txt. */
export const SITE_URL = "https://empluzzed.fyi";

export type BoardType = "internships" | "fulltime";

export const BOARD_PAGES: Record<BoardType, { path: string; noun: string; heading: string }> = {
  internships: { path: "/internships", noun: "internships", heading: "Internships" },
  fulltime: { path: "/jobs", noun: "early-career jobs", heading: "Early Career Jobs" },
};

/** Public pages worth indexing. Personal tools (/applications) and owner pages (/analytics) stay out. */
export const INDEXED_PAGES: ReadonlyArray<{ path: string; changeFrequency: "hourly" | "daily" | "weekly" | "monthly"; priority: number }> = [
  { path: "/", changeFrequency: "hourly", priority: 1 },
  { path: "/internships", changeFrequency: "hourly", priority: 0.9 },
  { path: "/jobs", changeFrequency: "hourly", priority: 0.9 },
  { path: "/about", changeFrequency: "daily", priority: 0.5 },
  { path: "/companies", changeFrequency: "daily", priority: 0.6 },
  { path: "/roles", changeFrequency: "daily", priority: 0.6 },
  { path: "/updates", changeFrequency: "weekly", priority: 0.4 },
  { path: "/privacy", changeFrequency: "monthly", priority: 0.2 },
];

/** Pages folded into /about. vercel.json sends each to its section with a permanent (308) redirect. */
export const MERGED_INTO_ABOUT: ReadonlyArray<{ source: string; destination: string }> = [
  { source: "/methodology", destination: "/about#how-it-works" },
  { source: "/sources", destination: "/about#sources" },
  { source: "/feedback", destination: "/about#feedback" },
];

export const NOT_INDEXED_PATHS = ["/analytics", "/applications"] as const;

export type ShareImage = "internships" | "early-career" | "default";

/** Fields every page's link preview shares. A page's own `openGraph` replaces the layout's, so each one spreads this in. */
export function sharePreview(image: ShareImage = "default") {
  const alt = {
    internships: "empluzzed: internships, verified hourly. Free, with no sign-up.",
    "early-career": "empluzzed: early-career jobs, verified hourly. Free, with no sign-up.",
    default: "empluzzed: internships and early-career jobs, verified hourly. Free, with no sign-up.",
  }[image];
  return { type: "website" as const, siteName: "empluzzed", images: [{ url: `/share/${image}.jpg`, width: 1200, height: 630, alt }] };
}

export type SitemapEntry = { url: string; lastModified?: Date; changeFrequency: "hourly" | "daily" | "weekly" | "monthly"; priority: number };

export function absoluteUrl(path: string): string {
  return path === "/" ? SITE_URL : `${SITE_URL}${path}`;
}

/** Every indexable page, and one entry per monthly update, company page and role page. `refreshedAt` dates the hourly job pages. */
export function sitemapEntries(updateMonths: readonly string[], refreshedAt: Date | null, companySlugs: readonly string[] = [], roleSlugs: readonly string[] = []): SitemapEntry[] {
  const pages = INDEXED_PAGES.map(({ path, changeFrequency, priority }): SitemapEntry => ({
    url: absoluteUrl(path),
    ...(refreshedAt && changeFrequency === "hourly" ? { lastModified: refreshedAt } : {}),
    changeFrequency,
    priority,
  }));
  const months = updateMonths.map((month): SitemapEntry => ({ url: absoluteUrl(`/updates/${month}`), changeFrequency: "monthly", priority: 0.3 }));
  const companies = companySlugs.map((slug): SitemapEntry => ({
    url: absoluteUrl(`/companies/${slug}`),
    ...(refreshedAt ? { lastModified: refreshedAt } : {}),
    changeFrequency: "hourly",
    priority: 0.7,
  }));
  const roles = roleSlugs.map((slug): SitemapEntry => ({
    url: absoluteUrl(`/roles/${slug}`),
    ...(refreshedAt ? { lastModified: refreshedAt } : {}),
    changeFrequency: "hourly",
    priority: 0.8,
  }));
  return [...pages, ...months, ...roles, ...companies];
}

export type BoardSummary = { total: number; employers: number; newest: PublicJob[]; generatedAt: string | null };

function publishedTime(job: PublicJob): number {
  const value = Date.parse(job.firstPublishedAt ?? job.postedAt);
  return Number.isFinite(value) ? value : 0;
}

/** Counts and the newest current jobs, for the HTML a crawler sees before the interactive board loads. */
export function summarizeBoard(jobs: readonly PublicJob[], generatedAt: string | null, limit = 60): BoardSummary {
  const employers = new Set(jobs.map((job) => job.company.trim().toLowerCase()).filter(Boolean));
  const newest = [...jobs]
    .sort((a, b) => publishedTime(b) - publishedTime(a) || a.company.localeCompare(b.company) || a.title.localeCompare(b.title))
    .slice(0, limit);
  return { total: jobs.length, employers: employers.size, newest, generatedAt };
}

const count = (value: number) => value.toLocaleString("en-US");

export function boardDescription(type: BoardType, summary: BoardSummary | null): string {
  const { noun } = BOARD_PAGES[type];
  if (!summary || summary.total === 0) return `Browse ${noun} checked against employer career sites and refreshed hourly. No sign-up, and Apply goes to the employer.`;
  return `Browse ${count(summary.total)} current ${noun} from ${count(summary.employers)} employers, checked against employer career sites and refreshed hourly. No sign-up, and Apply goes to the employer.`;
}
