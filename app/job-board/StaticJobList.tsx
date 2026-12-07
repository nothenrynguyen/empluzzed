import { applyHref } from "@/lib/jobs";
import { BOARD_PAGES, type BoardSummary, type BoardType } from "@/lib/seo";

/**
 * Server-rendered list shown until the interactive board has loaded its snapshot.
 * Search engines and visitors without JavaScript get real listings instead of a loading message.
 */
export function StaticJobList({ type, summary }: { type: BoardType; summary: BoardSummary | null }) {
  const { noun } = BOARD_PAGES[type];
  if (!summary || summary.total === 0) return <p className="state-card">Loading jobs...</p>;
  return <section className="state-card static-board" aria-label={`Newest ${noun}`}>
    <p>
      {summary.total.toLocaleString("en-US")} current {noun} from {summary.employers.toLocaleString("en-US")} employers.
      {" "}Loading the full board with filters...
    </p>
    <h2>Newest {noun}</h2>
    <ul>
      {summary.newest.map((job) => <li key={job.id}>
        <a href={applyHref(job)} target="_blank" rel="noopener nofollow">{job.title}</a>
        <span>{job.company}</span>
        <span>{job.location}</span>
      </li>)}
    </ul>
  </section>;
}
