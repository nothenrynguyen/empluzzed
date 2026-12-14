import type { Metadata } from "next";
import Link from "next/link";
import { readCompanyPages } from "@/lib/board-snapshot-file";
import { companyJobSummary, MIN_COMPANY_PAGE_JOBS } from "@/lib/company-pages";
import { SiteFooter } from "../SiteFooter";

export function generateMetadata(): Metadata {
  const count = readCompanyPages().length.toLocaleString("en-US");
  const description = `Internships and early-career jobs at ${count} companies hiring right now, verified and refreshed hourly. No sign-up, and Apply goes to the employer.`;
  return { title: "Companies hiring interns and new grads | empluzzed", description, alternates: { canonical: "/companies" } };
}

export default function CompaniesPage() {
  const pages = readCompanyPages();
  const alphabetical = [...pages].sort((a, b) => a.name.localeCompare(b.name, "en", { sensitivity: "base" }));
  return <><main className="board-page updates-page company-index">
    <section className="updates-hero">
      <p className="eyebrow">Companies</p>
      <h1>Who&apos;s hiring <span>now.</span></h1>
      <p>{pages.length.toLocaleString("en-US")} companies with at least {MIN_COMPANY_PAGE_JOBS} open internships or early-career jobs today. Each page lists that company&apos;s newest roles, with Apply links straight to the employer.</p>
    </section>
    <ul className="company-list">
      {alphabetical.map((page) => <li key={page.slug}>
        <Link href={`/companies/${page.slug}`}><strong>{page.name}</strong><span>{companyJobSummary(page)}</span></Link>
      </li>)}
    </ul>
  </main><SiteFooter /></>;
}
