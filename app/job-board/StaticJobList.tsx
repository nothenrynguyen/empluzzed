import { applyHref } from "@/lib/jobs";
import { listingDateDisplay } from "@/lib/listing-date-display";
import { BOARD_PAGES, type BoardSummary, type BoardType } from "@/lib/seo";
import { displayText, getLinkedInUrl, getLocationDisplay } from "./job-board-utils";

/**
 * Server-rendered stand-in shown until the interactive board has loaded its snapshot.
 * It uses the board's own table styling and placeholder controls, so the swap to the live board is barely
 * visible, while search engines and visitors without JavaScript still get real listings.
 */
export function StaticJobList({ type, summary }: { type: BoardType; summary: BoardSummary | null }) {
  const { noun } = BOARD_PAGES[type];
  return <>
    <div className="board-preferences-bar board-skeleton" aria-hidden="true"><span className="skeleton-pill skeleton-date" /></div>
    <div className="board-skeleton board-skeleton-controls" aria-hidden="true">
      <div className="skeleton-row">{[88, 92, 58, 104, 136, 76].map((width, index) => <span key={index} className="skeleton-pill" style={{ width }} />)}</div>
      <div className="skeleton-filters" />
    </div>
    {summary && summary.total > 0 ? <section className="job-table static-board" aria-label={`Newest ${noun}`} aria-busy="true">
      <p className="sr-only">{summary.total.toLocaleString("en-US")} current {noun} from {summary.employers.toLocaleString("en-US")} employers. Loading the full board with filters.</p>
      <div className="job-table-head with-more-actions" aria-hidden="true">
        <span>Company</span><span>Position</span><span>Location</span><span>Date</span><span>Apply</span><span>LinkedIn</span><span />
      </div>
      {[...summary.newest].sort((a, b) => Date.parse(b.postedAt) - Date.parse(a.postedAt)).slice(0, 25).map((job) => {
        const date = listingDateDisplay(job);
        return <div className="job-table-row with-more-actions" key={job.id}>
          <div className="job-table-company">{displayText(job.company)}</div>
          <div className="job-table-title">{displayText(job.title)}</div>
          <div className="job-table-location"><span className="location-label">{getLocationDisplay(job.location, job.workMode).compact}</span></div>
          <div className="job-table-date"><time dateTime={date.dateTime}>{date.text}</time></div>
          <div className="job-table-action"><a className="button table-button primary" href={applyHref(job)} target="_blank" rel="noopener nofollow">Apply</a></div>
          <div className="job-table-action"><a className="button table-button secondary" href={getLinkedInUrl(job)} target="_blank" rel="noopener nofollow">LinkedIn</a></div>
          <div className="job-table-action" aria-hidden="true" />
        </div>;
      })}
    </section> : <p className="state-card">Loading jobs...</p>}
  </>;
}
