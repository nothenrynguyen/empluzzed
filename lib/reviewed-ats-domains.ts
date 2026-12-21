// Exact employer-owned routes reviewed against the employer's public ATS
// response and careers site. This identifies a board, never a live vacancy.
const REVIEWED_ROUTES = [
  { host: "job-boards.eu.greenhouse.io", path: /^\/imc\/jobs\/\d{6,}\/?$/, key: "imc", company: "IMC Trading" },
  { host: "block.xyz", path: /^\/careers\/jobs\/\d{6,}\/?$/, key: "block", company: "Block" },
  { host: "www.okta.com", path: /^\/company\/careers\/opportunity\/\d{6,}\/?$/, key: "okta", company: "Okta" },
  { host: "www.qualtrics.com", path: /^\/careers\/us\/en\/job\/\d{6,}\/?$/, key: "qualtrics", company: "Qualtrics" },
  { host: "www.brex.com", path: /^\/careers\/\d{6,}\/?$/, key: "brex", company: "Brex" },
  { host: "www.mongodb.com", path: /^\/careers\/job\/?$/, key: "mongodb", company: "MongoDB", queryId: true },
  { host: "www.jumptrading.com", path: /^\/hr\/job\/?$/, key: "jumptrading", company: "Jump Trading", queryId: true },
  { host: "stripe.com", path: /^\/jobs\/search\/?$/, key: "stripe", company: "Stripe", queryId: true },
  { host: "careers.withwaymo.com", path: /^\/jobs\/?$/, key: "waymo", company: "Waymo", queryId: true },
  { host: "careers.formlabs.com", path: /^\/job\/\d{6,}(?:\/apply)?\/?$/, key: "formlabs", company: "Formlabs" },
  { host: "careers.roblox.com", path: /^\/jobs\/\d{6,}\/?$/, key: "roblox", company: "Roblox" },
  { host: "www.samsara.com", path: /^\/company\/careers\/roles\/\d{6,}\/?$/, key: "samsara", company: "Samsara" },
  { host: "www.akunacapital.com", path: /^\/careers\/job\/\d{6,}\/?$/, key: "akunacapital", company: "Akuna Capital" },
  { host: "akunacapital.com", path: /^\/careers\/job\/\d{6,}\/?$/, key: "akunacapital", company: "Akuna Capital" },
  { host: "careers.datadoghq.com", path: /^\/detail\/\d{6,}\/?$/, key: "datadog", company: "Datadog" },
  { host: "www.asana.com", path: /^\/jobs\/apply\/\d{6,}\/?$/, key: "asana", company: "Asana" },
  // Added December 21, 2026 from each board's own API links. Without a route here
  // every posting on the board shares one address and only one job is kept.
  { host: "www.equipmentshare.com", path: /^\/careers\/openings\/?$/, key: "equipmentsharecom", company: "EquipmentShare", queryId: true },
  { host: "databricks.com", path: /^\/company\/careers\/open-positions\/job\/?$/, key: "databricks", company: "Databricks", queryId: true },
  { host: "www.okta.com", path: /^\/company\/careers\/job-listing\/?$/, key: "okta", company: "Okta", queryId: true },
  { host: "www.pinterestcareers.com", path: /^\/jobs\/?$/, key: "pinterest", company: "Pinterest", queryId: true },
  { host: "ursamajor.com", path: /^\/careers\/?$/, key: "ursamajor", company: "Ursa Major", queryId: true },
  { host: "www.neros.tech", path: /^\/role\/?$/, key: "nerostechnologies", company: "Neros Technologies", queryId: true },
  { host: "www.tower-research.com", path: /^\/open-positions\/?$/, key: "towerresearchcapital", company: "Tower Research Capital", queryId: true },
  { host: "www.axogeninc.com", path: /^\/about-axogen\/careers\/?$/, key: "axogen", company: "Axogen", queryId: true },
  { host: "www.corcept.com", path: /^\/careers\/current-opportunities\/?$/, key: "corcepttherapeutics", company: "Corcept Therapeutics", queryId: true },
  { host: "www.ls3p.com", path: /^\/openpositions\/?$/, key: "ls3p", company: "LS3P", queryId: true },
  { host: "careers.nintendo.com", path: /^\/?$/, key: "nintendo", company: "Nintendo", queryId: true },
  { host: "www.hourglasscosmetics.com", path: /^\/pages\/careers\/?$/, key: "hourglasscosmetics", company: "Hourglass Cosmetics", queryId: true },
  { host: "www.workato.com", path: /^\/careers\/?$/, key: "workato", company: "Workato", queryId: true },
  { host: "www.burns-group.com", path: /^\/careers\/current-openings\/?$/, key: "burnsengineeringinc", company: "Burns Engineering", queryId: true },
  { host: "relaypro.com", path: /^\/careers\/?$/, key: "relaypro", company: "Relay", queryId: true },
  { host: "www.sagesure.com", path: /^\/careers\/current-job-openings\/?$/, key: "sagesure", company: "SageSure", queryId: true },
  { host: "prizepicks.com", path: /^\/position\/?$/, key: "prizepicks", company: "PrizePicks", queryId: true },
  { host: "www.ue.org", path: /^\/about-ue\/careers\/job-openings\/?$/, key: "unitededucators", company: "United Educators", queryId: true },
  { host: "www.octant.bio", path: /^\/jobs\/?$/, key: "octantbio", company: "Octant Bio", queryId: true },
  { host: "nanopath.com", path: /^\/careers\/?$/, key: "nanopathinc", company: "Nanopath", queryId: true },
  { host: "www.fglife.com", path: /^\/about\/careers\/intern\/apply\.html\/?$/, key: "fidelityguarantylifeinternships", company: "Fidelity & Guaranty Life", queryId: true },
  { host: "www.fanduel.careers", path: /^\/open-positions\/?$/, key: "fanduel", company: "FanDuel", queryId: true },
  { host: "nimble.ai", path: /^\/careers\/?$/, key: "nimblerobotics", company: "Nimble Robotics", queryId: true },
];

// Block's current API emits HTTP links. Its employer server redirects these
// exact posting routes to the identical HTTPS path. No other host is upgraded.
export function reviewedAtsApplicationUrl(value: string): string {
  try {
    const url = new URL(value);
    if (url.protocol === "http:" && url.hostname === "block.xyz" && !url.username && !url.password && !url.port
      && /^\/careers\/jobs\/\d{6,}\/?$/.test(url.pathname)) {
      url.protocol = "https:";
      return url.href;
    }
  } catch { /* Invalid links still fail normal URL validation. */ }
  return value;
}

export function reviewedGreenhouseBoard(value: string): { key: string; company: string } | null {
  try {
    const url = new URL(value);
    if (url.protocol !== "https:" || url.username || url.password || url.port) return null;
    const route = REVIEWED_ROUTES.find(route => route.host === url.hostname && route.path.test(url.pathname)
      && (!route.queryId || url.searchParams.getAll("gh_jid").length === 1 && /^\d{6,}$/.test(url.searchParams.get("gh_jid") ?? "")));
    return route ? { key: route.key, company: route.company } : null;
  } catch {
    return null;
  }
}

// Only these routes need the query parameter to identify a posting. On routes
// whose path already identifies the posting, it remains redundant tracking.
export function reviewedGreenhouseQueryId(value: string): string | null {
  if (!reviewedGreenhouseBoard(value)) return null;
  const url = new URL(value);
  return REVIEWED_ROUTES.some(route => route.queryId && route.host === url.hostname && route.path.test(url.pathname))
    ? url.searchParams.get("gh_jid") : null;
}
