import Image from "next/image";
import { useState } from "react";
import { trackActivity } from "@/lib/activity-client";
import { VerificationStatus } from "./VerificationStatus";
import { companyTierLabel } from "@/lib/company-tiers";
import { applyHref, type PublicJob } from "@/lib/jobs";
import {listingDateDisplay} from "@/lib/listing-date-display";
import {isNewSince} from "@/lib/last-visit";
import { displayText, getLinkedInUrl, getLocationDisplay, modeLabels, type ViewMode } from "./job-board-utils";

const logoToken = process.env.NEXT_PUBLIC_LOGO_DEV_TOKEN;

function ListingDate({ job, added=false, showLabel=false }: { job: PublicJob; added?:boolean; showLabel?:boolean }) {
  const {text,dateTime,explanation}=listingDateDisplay(job,added);
  return <span title={explanation} aria-label={`${added?'Added ':''}${text}. ${explanation}`}>
    {added&&showLabel?'Added ':null}<time dateTime={dateTime}>{text}</time>
  </span>;
}

type JobResultsProps = {
  addedDates?:boolean;
  newSince?:string|null;
  activeView: ViewMode;
  exitingView: ViewMode | null;
  jobs: readonly PublicJob[];
  totalJobCount: number;
  emptyMessage: string;
  expandedJobId: string | null;
  onHideCompany?: (name: string) => void;
  onToggleExpanded: (jobId: string) => void;
};

export function JobResults({
  addedDates=false,
  newSince=null,
  activeView,
  exitingView,
  jobs,
  totalJobCount,
  emptyMessage,
  expandedJobId,
  onHideCompany,
  onToggleExpanded,
}: JobResultsProps) {
  const isSwitching = exitingView !== null;
  const renderCompact = (className = "") => (
    <CompactJobView
      addedDates={addedDates}
      newSince={newSince}
      className={className}
      jobs={jobs}
      totalJobCount={totalJobCount}
      emptyMessage={emptyMessage}
      onHideCompany={onHideCompany}
    />
  );
  const renderCards = (className = "") => (
    <CardJobView
      addedDates={addedDates}
      newSince={newSince}
      className={className}
      jobs={jobs}
      totalJobCount={totalJobCount}
      emptyMessage={emptyMessage}
      expandedJobId={expandedJobId}
      onHideCompany={onHideCompany}
      onToggleExpanded={onToggleExpanded}
    />
  );

  return (
    <div className={`layout-stage ${isSwitching ? "is-switching" : ""}`}>
      {exitingView ? <div className="panel-exit" inert aria-hidden="true">
        {exitingView === "compact" ? renderCompact() : renderCards()}
      </div> : null}
      {activeView === "compact"
        ? renderCompact(isSwitching ? "panel-enter compact-enter" : "")
        : renderCards(isSwitching ? "panel-enter cards-enter" : "")}
    </div>
  );
}

function CompactJobView({ addedDates, newSince, className, jobs, totalJobCount, emptyMessage, onHideCompany }: {
  addedDates:boolean;
  newSince:string|null;
  className: string;
  jobs: readonly PublicJob[];
  totalJobCount: number;
  emptyMessage: string;
  onHideCompany?: (name: string) => void;
}) {
  return (
    <div className={`layout-panel compact-panel ${className}`}>
      <div className="job-table" role="table" aria-label="Job listings">
        <div className={`job-table-head ${onHideCompany ? "with-more-actions" : ""}`} role="row">
          <span role="columnheader">Company</span>
          <span role="columnheader">Position</span>
          <span role="columnheader">Location</span>
          <span role="columnheader">{addedDates?'Added':'Date'}</span>
          <span role="columnheader">{jobs.some(job => job.verification) ? "Listing" : "Apply"}</span>
          <span role="columnheader">LinkedIn</span>
          {onHideCompany ? <span role="columnheader"><span className="sr-only">More actions</span></span> : null}
        </div>
        {jobs.map((job) => {
          const location = getLocationDisplay(job.location, job.workMode);
          return (
            <div className={`job-table-row ${onHideCompany ? "with-more-actions" : ""}`} role="row" key={job.id}>
              <div className="job-table-company" role="cell" data-label="Company">{displayText(job.company)}</div>
              <div className="job-table-title" role="cell" data-label="Position">
                {displayText(job.title)}
                {isNewSince(job.firstPublishedAt, newSince) ? <span className="new-badge inline-new-badge" title="Added since your last visit">New</span> : null}
                <VerificationStatus job={job} />
                <FederalEligibility job={job} />
              </div>
              <div className="job-table-location" role="cell" data-label="Location">
                {location.hasMore
                  ? <details className="location-with-more" onKeyDown={(event) => {
                    if (event.key === "Escape" && event.currentTarget.open) {
                      event.stopPropagation();
                      event.currentTarget.open = false;
                      event.currentTarget.querySelector("summary")?.focus();
                    }
                  }}>
                    <summary className="location-label" aria-label={`All locations: ${location.compact}`}>{location.compact}</summary>
                    <span className="location-popover">{location.full}</span>
                  </details>
                  : <span className="location-label" title={location.full}>{location.compact}</span>}
              </div>
              <div className="job-table-date" role="cell" data-label={addedDates?'Added':'Date'}><ListingDate job={job} added={addedDates} /></div>
              <div className="job-table-action" role="cell" data-label={job.verification ? "Listing" : "Apply"}><a className="button table-button primary" href={applyHref(job)} target="_blank" rel="noreferrer" title={job.verification ? "Open the employer listing. Availability is awaiting verification." : undefined} onClick={() => trackActivity("apply_click")}>{job.verification ? "Open" : "Apply"}</a></div>
              <div className="job-table-action" role="cell" data-label="LinkedIn"><a className="button table-button secondary" href={getLinkedInUrl(job)} target="_blank" rel="noreferrer">LinkedIn</a></div>
              {onHideCompany ? <div className="job-table-action" role="cell" data-label="More"><CompanyActions company={job.company} onHide={onHideCompany} /></div> : null}
            </div>
          );
        })}
        {totalJobCount === 0 ? <p className="job-table-empty">{emptyMessage}</p> : null}
      </div>
    </div>
  );
}

function CardJobView({ addedDates, newSince, className, jobs, totalJobCount, emptyMessage, expandedJobId, onToggleExpanded, onHideCompany }: {
  addedDates:boolean;
  newSince:string|null;
  className: string;
  jobs: readonly PublicJob[];
  totalJobCount: number;
  emptyMessage: string;
  expandedJobId: string | null;
  onHideCompany?: (name: string) => void;
  onToggleExpanded: (jobId: string) => void;
}) {
  return (
    <div className={`layout-panel cards-panel ${className}`}>
      <div className="job-grid">
        {jobs.map((job) => {
          const location = getLocationDisplay(job.location, job.workMode);
          const workMode = modeLabels[job.workMode];
          const highlight = job.salary ? displayText(job.salary) : job.term !== "Not stated" ? displayText(job.term) : null;
          const place = [workMode === "Remote" && !/remote/i.test(location.compact) ? "Remote" : location.compact, workMode && workMode !== "Remote" ? workMode : ""].filter(Boolean).join(" · ");
          const isExpanded = expandedJobId === job.id;
          return (
            <article className="job-tile" key={job.id}>
              <div className="job-tile-top">
                <CompanyMark company={job.company} />
                {isNewListing(job, addedDates) || isNewSince(job.firstPublishedAt, newSince) ? <span className="new-badge">New</span> : null}
                <div className="job-tile-tools">
                  <button className="tile-icon-button" type="button" onClick={() => onToggleExpanded(job.id)} aria-expanded={isExpanded} aria-label={`Company info for ${job.company}`} title="Company info">i</button>
                  {onHideCompany ? <CompanyActions company={job.company} onHide={onHideCompany} /> : null}
                </div>
              </div>
              <p className="job-tile-company">{displayText(job.company)}</p>
              <h2 className="job-tile-title" title={displayText(job.title)}>{displayText(job.title)}</h2>
              <VerificationStatus job={job} />
              <FederalEligibility job={job} />
              <div className="job-tile-highlight">
                {highlight ? <strong className={job.salary ? "is-pay" : ""}>{highlight}</strong> : null}
                {job.salary && job.term !== "Not stated" ? <span>{displayText(job.term)}</span> : null}
                {place ? <span className="job-tile-place" title={location.full}>{place}</span> : null}
              </div>
              <p className="job-tile-date"><ListingDate job={job} added={addedDates} showLabel /></p>
              {isExpanded ? (
                <div className="job-tile-info">
                  <p><strong>Employees:</strong> {job.employeeCount ? `${job.employeeCount.toLocaleString()}+` : "Not listed"}</p>
                  <p><strong>Status:</strong> {companyTierLabel(job.company)}</p>
                </div>
              ) : null}
              <div className="job-tile-actions">
                <a className="button secondary" href={getLinkedInUrl(job)} target="_blank" rel="noreferrer" aria-label={`${job.company} on LinkedIn`} title="LinkedIn"><span className="linkedin-mark">in</span></a>
                <a className="button primary apply-pill" href={applyHref(job)} target="_blank" rel="noreferrer" onClick={() => trackActivity("apply_click")}>{job.verification ? "Check listing" : "Apply"}</a>
              </div>
            </article>
          );
        })}
        {totalJobCount === 0 ? <p className="state-card">{emptyMessage}</p> : null}
      </div>
    </div>
  );
}

const NEW_LISTING_MS = 24 * 60 * 60 * 1000;

function isNewListing(job: PublicJob, added: boolean) {
  const timestamp = Date.parse((added ? job.firstPublishedAt : job.postedAt) ?? "");
  return Number.isFinite(timestamp) && Date.now() - timestamp < NEW_LISTING_MS;
}

function CompanyMark({ company }: { company: string }) {
  const [failed, setFailed] = useState(false);
  if (!logoToken || failed) return null;
  return <CompanyLogo company={company} onError={() => setFailed(true)} />;
}

function CompanyLogo({ company, onError }: { company: string; onError: () => void }) {
  if (!logoToken) return null;

  const logoUrl = `https://img.logo.dev/name/${encodeURIComponent(company)}?token=${encodeURIComponent(logoToken)}&size=80&format=png&theme=dark&fallback=404`;
  return (
    <div className="company-logo" aria-hidden="true">
      <Image src={logoUrl} alt="" width={40} height={40} unoptimized onError={onError} />
    </div>
  );
}

function CompanyActions({ company, onHide }: { company: string; onHide: (name: string) => void }) {
  return <details className="company-actions" onBlur={(event) => {
    if (!event.currentTarget.contains(event.relatedTarget)) event.currentTarget.open = false;
  }} onKeyDown={(event) => {
    if (event.key === "Escape") {
      event.currentTarget.open = false;
      event.currentTarget.querySelector("summary")?.focus();
    }
  }}>
    <summary aria-label={`More actions for ${company}`} title="More actions"><span aria-hidden="true">&#8942;</span></summary>
    <div className="company-actions-panel"><button type="button" onClick={() => onHide(company)}>Hide company<span className="sr-only"> {company}</span></button></div>
  </details>;
}

function FederalEligibility({ job }: { job: PublicJob }) {
  if (!job.federal) return null;
  return (
    <details className="federal-eligibility">
      <summary>{job.federal.citizenshipRequired ? "U.S. citizenship required" : "Federal eligibility requirements"}</summary>
      <p>{job.federal.eligibility}</p>
      {job.federal.qualifications ? <details><summary>Qualifications and education (excerpt)</summary><p>{job.federal.qualifications} Read the official announcement for the complete requirements.</p></details> : null}
      <p>USAJOBS · Retrieved {job.federal.retrievedAt.slice(0, 10)} · Closes {job.federal.closes}</p>
      <p>empluzzed is independent and is not endorsed by the U.S. government.</p>
      <a href={applyHref(job)} target="_blank" rel="noreferrer">Read official requirements</a>
    </details>
  );
}
