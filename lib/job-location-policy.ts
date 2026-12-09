import { classifyJobMetros, getSupportedJobRegions, type JobMetro, type JobRegion } from "./job-locations";

// Country eligibility is shared by ingestion, recovery, and browser filtering.
// Metros only narrow search results and never determine board eligibility.
type JobLocationMetadata = { eligible: boolean; regions: JobRegion[]; metros: JobMetro[] };
// Location parsing is regex-heavy and many listings share the same location text, so results are
// remembered per string. Each call returns fresh arrays so callers can store them. Bounded so long-running ingestion jobs cannot grow it without limit.
const locationCache = new Map<string, JobLocationMetadata>();
const LOCATION_CACHE_LIMIT = 20_000;

export function getJobLocationMetadata(job: { location: string }): JobLocationMetadata {
  const cached = locationCache.get(job.location);
  if (cached) return { eligible: cached.eligible, regions: [...cached.regions], metros: [...cached.metros] };
  const regions = getSupportedJobRegions(job.location);
  const metadata = { eligible: regions.length > 0, regions, metros: classifyJobMetros(job.location) };
  if (locationCache.size >= LOCATION_CACHE_LIMIT) locationCache.clear();
  locationCache.set(job.location, { eligible: metadata.eligible, regions: [...regions], metros: [...metadata.metros] });
  return metadata;
}
