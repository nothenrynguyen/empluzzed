import { normalizeCompanyName } from "../company-quality";
import type { WorkdayBoardSeed } from "../workday";

// Employer identity from an owner-reviewed Workday career site (roadmap C9).
// A Workday tenant host and career site belong to one employer, so a posting
// URL on a reviewed site, with a company name matching that site's reviewed
// employer, identifies the employer even when direct Workday collection is
// refused. This grants identity only: role, location, freshness, closure and
// availability gates are unchanged, and explicit blocks still win upstream.
export function reviewedWorkdaySiteMatcher(boards: Pick<WorkdayBoardSeed, "host" | "site" | "company">[]) {
  const sites = new Map<string, Array<{ site: string; company: string }>>();
  for (const board of boards) {
    const host = board.host.toLowerCase();
    if (!/^[a-z0-9.-]+\.myworkdayjobs\.com$/.test(host) || !board.site.trim() || !normalizeCompanyName(board.company)) continue;
    (sites.get(host) ?? sites.set(host, []).get(host)!).push({ site: board.site.toLowerCase(), company: normalizeCompanyName(board.company) });
  }
  return (candidate: { company: string; applyUrl: string }) => {
    let url: URL;
    try { url = new URL(candidate.applyUrl); } catch { return false; }
    if (url.protocol !== "https:" || url.username || url.password) return false;
    const reviewed = sites.get(url.hostname.toLowerCase());
    if (!reviewed) return false;
    // Workday paths are /{site}/job/... or /{locale}/{site}/job/...
    const segments = url.pathname.toLowerCase().split("/").filter(Boolean);
    const jobIndex = segments.indexOf("job");
    if (jobIndex < 1 || jobIndex > 2) return false;
    const site = segments[jobIndex - 1];
    const company = normalizeCompanyName(candidate.company);
    if (!company) return false;
    // A source may shorten or extend the reviewed name ("Motorola" for
    // "Motorola Solutions"); a different brand on the same tenant stays held.
    return reviewed.some(entry => entry.site === site
      && (company === entry.company || company.startsWith(`${entry.company} `) || entry.company.startsWith(`${company} `)));
  };
}
