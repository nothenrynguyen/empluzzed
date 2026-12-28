import type { Metadata } from "next";
import { readRolePages } from "@/lib/board-snapshot-file";
import { rolePageSummary } from "@/lib/role-pages";
import type { BoardType } from "@/lib/seo";
import { SiteFooter } from "../SiteFooter";

export const metadata: Metadata = {
  title: "Internships and new grad jobs by role | empluzzed",
  description: "Pick a role to see its newest internships and new grad jobs, verified and refreshed hourly. No sign-up, and Apply goes to the employer.",
  alternates: { canonical: "/roles" },
};

const SECTIONS: { board: BoardType; heading: string }[] = [
  { board: "internships", heading: "Internships" },
  { board: "fulltime", heading: "New grad jobs" },
];

export default function RolesPage() {
  const pages = readRolePages();
  return <><main className="board-page updates-page company-index">
    <section className="updates-hero">
      <p className="eyebrow">Roles</p>
      <h1>Find jobs by <span>role.</span></h1>
      <p>Each page lists the newest openings for one role and the companies hiring most for it, with Apply links straight to the employer.</p>
    </section>
    {SECTIONS.map(({ board, heading }) => <section className="company-section" key={board} aria-label={heading}>
      <h2>{heading}</h2>
      <ul className="company-list">
        {pages.filter((page) => page.board === board).map((page) => <li key={page.slug}>
          <a href={`/roles/${page.slug}`}><strong>{page.name}</strong><span>{rolePageSummary(page)}</span></a>
        </li>)}
      </ul>
    </section>)}
  </main><SiteFooter /></>;
}
