import { normalizeCompanyName } from "../company-quality";
import type { WorkdayBoardSeed } from "../workday";

type ReviewedSite = Pick<WorkdayBoardSeed, "host" | "site" | "company" | "aliases">;
type Posting = { company: string; applyUrl: string };

// Employer identity from an owner-reviewed Workday career site (roadmap C9).
// A Workday tenant host and career site belong to one employer, so a posting
// URL on a reviewed site, with a company name matching that site's reviewed
// employer, identifies the employer even when direct Workday collection is
// refused. This grants identity only: role, location, freshness, closure and
// availability gates are unchanged, and explicit blocks still win upstream.
function reviewedSiteLookup(boards: ReviewedSite[]) {
  const sites = new Map<string, Array<{ site: string; name: string; company: string; alias: boolean }>>();
  for (const board of boards) {
    const host = board.host.toLowerCase();
    if (!/^[a-z0-9.-]+\.myworkdayjobs\.com$/.test(host) || !board.site.trim() || !normalizeCompanyName(board.company)) continue;
    for (const [index, value] of [board.company, ...(board.aliases ?? [])].entries()) {
      const name = normalizeCompanyName(value);
      if (name) (sites.get(host) ?? sites.set(host, []).get(host)!).push({ site: board.site.toLowerCase(), name, company: board.company, alias: index > 0 });
    }
  }
  return (candidate: Posting) => {
    let url: URL;
    try { url = new URL(candidate.applyUrl); } catch { return undefined; }
    if (url.protocol !== "https:" || url.username || url.password) return undefined;
    const reviewed = sites.get(url.hostname.toLowerCase());
    if (!reviewed) return undefined;
    // Workday paths are /{site}/job/... or /{locale}/{site}/job/...
    const segments = url.pathname.toLowerCase().split("/").filter(Boolean);
    const jobIndex = segments.indexOf("job");
    if (jobIndex < 1 || jobIndex > 2) return undefined;
    const site = segments[jobIndex - 1];
    const company = normalizeCompanyName(candidate.company);
    if (!company) return undefined;
    // A source may shorten or extend the reviewed name ("Motorola" for
    // "Motorola Solutions"); a different brand on the same tenant stays held.
    // An alias is one exact spelling, so it must match in full.
    return reviewed.find(entry => entry.site === site && (company === entry.name
      || !entry.alias && (company.startsWith(`${entry.name} `) || entry.name.startsWith(`${company} `))));
  };
}

export function reviewedWorkdaySiteMatcher(boards: ReviewedSite[]) {
  const find = reviewedSiteLookup(boards);
  return (candidate: Posting) => !!find(candidate);
}

/** The reviewed employer name when a feed used an alias, such as the tenant slug
 * "Gaig" for Great American Insurance Group. Other names are left as they are. */
export function reviewedWorkdayDisplayName(boards: ReviewedSite[]) {
  const find = reviewedSiteLookup(boards);
  return (candidate: Posting) => {
    const match = find(candidate);
    return match?.alias ? match.company : undefined;
  };
}
