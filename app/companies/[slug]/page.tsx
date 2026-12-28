import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { findCompanyPage, readCompanyPages } from "@/lib/board-snapshot-file";
import { companyJobSummary, companyPageDescription, companyPageTitle, MAX_COMPANY_PAGE_ROWS, type CompanyJob } from "@/lib/company-pages";
import { applyHref } from "@/lib/jobs";
import { listingDateDisplay } from "@/lib/listing-date-display";
import { BOARD_PAGES, sharePreview, type BoardType } from "@/lib/seo";
import { displayText, getLocationDisplay } from "../../job-board/job-board-utils";
import { SiteFooter } from "../../SiteFooter";

// One static page per company with enough current jobs. Companies that drop below the bar leave on the next build.
// The export drops this route's client navigation data (scripts/trim-export.mjs), so links to it are plain anchors.
export const dynamicParams = false;

export function generateStaticParams() {
  return readCompanyPages().map((page) => ({ slug: page.slug }));
}

export async function generateMetadata({ params }: { params: Promise<{ slug: string }> }): Promise<Metadata> {
  const page = findCompanyPage((await params).slug);
  if (!page) return {};
  const title = companyPageTitle(page);
  const description = companyPageDescription(page);
  const path = `/companies/${page.slug}`;
  return { title, description, alternates: { canonical: path }, openGraph: { title, description, url: path, ...sharePreview() } };
}

function JobRows({ jobs, label, board, company }: { jobs: CompanyJob[]; label: string; board: BoardType; company: string }) {
  const more = jobs.length - MAX_COMPANY_PAGE_ROWS;
  return <section className="company-section" aria-label={label}>
    <h2>{label} <span>{jobs.length.toLocaleString("en-US")}</span></h2>
    <div className="job-table company-jobs">
      <div className="job-table-head" aria-hidden="true"><span>Position</span><span>Location</span><span>Date</span><span>Apply</span></div>
      {jobs.slice(0, MAX_COMPANY_PAGE_ROWS).map((job) => {
        const date = listingDateDisplay(job);
        return <div className="job-table-row" key={job.id}>
          <div className="job-table-title">{displayText(job.title)}</div>
          <div className="job-table-location"><span className="location-label">{getLocationDisplay(job.location, job.workMode).compact}</span></div>
          <div className="job-table-date"><time dateTime={date.dateTime}>{date.text}</time></div>
          <div className="job-table-action" data-label="Apply"><a className="button table-button primary" href={applyHref(job)} target="_blank" rel="noopener nofollow" aria-label={`Apply: ${displayText(job.title)}`}>Apply</a></div>
        </div>;
      })}
    </div>
    {more > 0 ? <p className="company-more">Showing the {MAX_COMPANY_PAGE_ROWS} newest. {more.toLocaleString("en-US")} more {company} roles are on the <Link href={BOARD_PAGES[board].path}>{BOARD_PAGES[board].heading} board</Link>; search for {company} there.</p> : null}
  </section>;
}

export default async function CompanyPage({ params }: { params: Promise<{ slug: string }> }) {
  const page = findCompanyPage((await params).slug);
  if (!page) notFound();
  return <><main className="board-page updates-page company-page">
    <Link href="/companies" className="updates-back"><span aria-hidden="true">←</span> All companies</Link>
    <header className="updates-hero">
      <p className="eyebrow">Hiring now</p>
      <h1>{page.name}</h1>
      <p>{companyJobSummary(page)} open right now. Every listing is verified and refreshed hourly, and Apply goes to the employer.</p>
    </header>
    {page.internships.length ? <JobRows jobs={page.internships} label="Internships" board="internships" company={page.name} /> : null}
    {page.fulltime.length ? <JobRows jobs={page.fulltime} label="Early-career jobs" board="fulltime" company={page.name} /> : null}
    <p className="updates-more">Looking beyond {page.name}? Browse all <Link href={BOARD_PAGES.internships.path}>internships</Link> or <Link href={BOARD_PAGES.fulltime.path}>early-career jobs</Link>.</p>
  </main><SiteFooter /></>;
}
