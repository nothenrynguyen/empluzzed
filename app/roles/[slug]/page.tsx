import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { findCompanyPage, findRolePage, readRolePages } from "@/lib/board-snapshot-file";
import { applyHref } from "@/lib/jobs";
import { listingDateDisplay } from "@/lib/listing-date-display";
import { roleBoardHref, rolePageDescription, rolePageSummary, rolePageTitle } from "@/lib/role-pages";
import { sharePreview } from "@/lib/seo";
import { displayText, getLocationDisplay } from "../../job-board/job-board-utils";
import { SiteFooter } from "../../SiteFooter";

// One static page per role and board. The export drops this route's client navigation data
// (scripts/trim-export.mjs), so links to it are plain anchors.
export const dynamicParams = false;

export function generateStaticParams() {
  return readRolePages().map((page) => ({ slug: page.slug }));
}

export async function generateMetadata({ params }: { params: Promise<{ slug: string }> }): Promise<Metadata> {
  const page = findRolePage((await params).slug);
  if (!page) return {};
  const title = rolePageTitle(page);
  const description = rolePageDescription(page);
  const path = `/roles/${page.slug}`;
  return { title, description, alternates: { canonical: path },
    openGraph: { title, description, url: path, ...sharePreview(page.board === "internships" ? "internships" : "early-career") } };
}

export default async function RolePageView({ params }: { params: Promise<{ slug: string }> }) {
  const page = findRolePage((await params).slug);
  if (!page) notFound();
  const sibling = readRolePages().find((other) => other.tag === page.tag && other.board !== page.board);
  return <><main className="board-page updates-page company-page">
    <Link href="/roles" className="updates-back"><span aria-hidden="true">←</span> All roles</Link>
    <header className="updates-hero">
      <p className="eyebrow">Hiring now</p>
      <h1>{page.heading}</h1>
      <p>{rolePageSummary(page)} open right now across the US, Canada and the UK. Every listing is verified and refreshed hourly, and Apply goes to the employer.</p>
      <p className="role-page-actions"><Link className="button primary" href={roleBoardHref(page)}>Open with filters</Link></p>
    </header>
    <section className="company-section" aria-label="Newest openings">
      <h2>Newest openings</h2>
      <div className="job-table role-jobs">
        <div className="job-table-head" aria-hidden="true"><span>Company</span><span>Position</span><span>Location</span><span>Date</span><span>Apply</span></div>
        {page.newest.map((job) => {
          const date = listingDateDisplay(job);
          return <div className="job-table-row" key={job.id}>
            <div className="job-table-company">{displayText(job.company)}</div>
            <div className="job-table-title">{displayText(job.title)}</div>
            <div className="job-table-location"><span className="location-label">{getLocationDisplay(job.location, job.workMode).compact}</span></div>
            <div className="job-table-date"><time dateTime={date.dateTime}>{date.text}</time></div>
            <div className="job-table-action" data-label="Apply"><a className="button table-button primary" href={applyHref(job)} target="_blank" rel="noopener nofollow" aria-label={`Apply: ${displayText(job.title)} at ${displayText(job.company)}`}>Apply</a></div>
          </div>;
        })}
      </div>
      {page.total > page.newest.length ? <p className="company-more">Showing {page.newest.length} of the newest, with up to 3 per company. <Link href={roleBoardHref(page)}>See the rest on the board</Link>.</p> : null}
    </section>
    <section className="company-section" aria-label="Companies with the most openings">
      <h2>Most openings</h2>
      <ul className="company-list">
        {page.topCompanies.map((company) => {
          const body = <><strong>{displayText(company.name)}</strong><span>{company.count.toLocaleString("en-US")} {company.count === 1 ? "opening" : "openings"}</span></>;
          return <li key={company.slug}>{findCompanyPage(company.slug) ? <a href={`/companies/${company.slug}`}>{body}</a> : <div className="company-list-item">{body}</div>}</li>;
        })}
      </ul>
    </section>
    <p className="updates-more">{sibling ? <>Also see <a href={`/roles/${sibling.slug}`}>{sibling.heading}</a>, or browse</> : "Browse"} <Link href="/roles">every role</Link>.</p>
  </main><SiteFooter /></>;
}
