import { hasCompanyTier, type CompanyTier } from "./company-tiers";
import { isInCollection } from "./job-collections";
import { getJobLocationMetadata } from "./job-location-policy";
import {
  JOB_METROS,
  type JobMetro,
  type JobRegion,
} from "./job-locations";
import type { PublicJob } from "./jobs";
import { matchesRoleSelection, type RoleSelection } from "./role-areas";
import {matchesJobDateWindow,type JobDateWindow} from "./job-date-window";

export type JobCollection = "internships" | "fulltime";

type JobBoardFilters = {
  type: JobCollection;
  roleSelection: RoleSelection;
  query: string;
  regions: readonly JobRegion[];
  metros: readonly JobMetro[];
  modes: readonly string[];
  terms: readonly string[];
  companyTiers: readonly CompanyTier[];
  dateWindow?: JobDateWindow;
  now?: Date;
  since?: string | null;
};

export function filterJobs(jobs: readonly PublicJob[], filters: JobBoardFilters): PublicJob[] {
  const normalizedQuery = filters.query.trim().toLowerCase();

  return jobs
    .filter((job) => {
      const search = `${job.company} ${job.title} ${job.location}`.toLowerCase();
      const { eligible, regions: jobRegions, metros: jobMetros } = getJobLocationMetadata(job);

      return isInCollection(job, filters.type)
        && matchesJobDateWindow(job.firstPublishedAt,filters.dateWindow??'all',filters.now,filters.since??null)
        && eligible
        && (!normalizedQuery || search.includes(normalizedQuery))
        && matchesRoleSelection(job, filters.roleSelection)
        && (filters.regions.length === 0 || filters.regions.some((region) => jobRegions.includes(region)))
        && (filters.metros.length === 0 || filters.metros.some((metro) => jobMetros.includes(metro)))
        && (filters.modes.length === 0 || filters.modes.includes(job.workMode))
        && (filters.terms.length === 0 || filters.terms.includes(job.term))
        && (filters.companyTiers.length === 0 || filters.companyTiers.some((tier) => hasCompanyTier(job.company, tier)));
    })
    .sort((a, b) => new Date(filters.dateWindow&&filters.dateWindow!=='all'?b.firstPublishedAt!:b.postedAt).getTime()
      - new Date(filters.dateWindow&&filters.dateWindow!=='all'?a.firstPublishedAt!:a.postedAt).getTime());
}

export function getJobTerms(jobs: readonly PublicJob[]): string[] {
  return [...new Set(jobs.map((job) => job.term).filter((term) => term !== "Not stated"))].sort();
}

export function getAvailableMetroOptions(jobs: readonly PublicJob[], type: JobCollection, regions: readonly JobRegion[]) {
  const available = new Set(
    jobs
      .filter((job) => isInCollection(job, type))
      .filter((job) => {
        const metadata = getJobLocationMetadata(job);
        return metadata.eligible && (regions.length === 0 || regions.some((region) => metadata.regions.includes(region)));
      })
      .flatMap((job) => getJobLocationMetadata(job).metros),
  );

  return JOB_METROS.filter(([metro]) => metro !== "raleigh-durham" && available.has(metro));
}

