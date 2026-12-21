// Requisition formats reviewed one by one, with an optional number group after them.
const REVIEWED_REQUISITION = /_((?:JR-?\d+|\d{2}WD\d+|\d{6,}|R-\d+|R\d{2}-\d{4,}|R\d{5,}|RQ\d+|REQ-\d{4}-\d+|REQ-?\d+|REF\d+[A-Z]|DT-\d+|HR\d+|J\d+|Q\d{3}[A-Z]{2,}\d+))(-\d+)?$/i;
// Less common formats: R4136, 9360, J-00357286, 35388R, R_2121, 26_09297,
// 2026-01811, SOSJ12501. Later number groups need three or more digits, because
// Workday adds a short -1, -2 suffix to repeat postings of one requisition.
const OTHER_REQUISITION = /_((?:(?:[A-Z]{1,4}|\d{2})_)?(?:[A-Z]{1,8}-?)?\d+(?:-\d{3,})*(?:[A-Z]{1,8})?)(?:-\d{1,2})?$/i;

/** The requisition at the end of a Workday posting slug, without the repeat-posting suffix. */
export function workdayRequisition(slug: string): string | null {
  const reviewed = slug.match(REVIEWED_REQUISITION);
  if (reviewed) {
    const [, id, group = ""] = reviewed;
    // R-26-19965, 202612-132454 and JR26-77 carry a year or month first. The
    // number after it names the job, so dropping it would merge different jobs.
    const partOfId = group.length > 3 || /^\D*(?:20)?2\d$/.test(id);
    return (partOfId ? id + group : id).toLowerCase();
  }
  const id = slug.match(OTHER_REQUISITION)?.[1];
  // Too few digits, or a bare year, could name many postings on one site.
  if (!id || id.replace(/\D/g, "").length < 3 || /^\D*20\d{2}\D*$/.test(id)) return null;
  return id.toLowerCase();
}

// Browser-safe opportunity identity. Locale and slug changes are aliases, but
// different hosts, career sites and requisitions must never share evidence.
export function workdayOpportunityIdentity(value: string): string | null {
  try {
    const url = new URL(value);
    if (url.protocol !== "https:" || url.username || url.password || !/^[a-z0-9-]+\.wd\d+\.myworkdayjobs\.com$/i.test(url.hostname)) return null;
    const parts = url.pathname.split("/").filter(Boolean).map(decodeURIComponent);
    const job = parts.findIndex(part => part.toLowerCase() === "job");
    if (job < 1 || job !== parts.length - 3) return null;
    const site = parts[job - 1].toLowerCase();
    const requisition = workdayRequisition(parts.at(-1)!);
    return requisition ? `workday:${url.hostname.toLowerCase()}:${site}:${requisition}` : null;
  } catch { return null; }
}
