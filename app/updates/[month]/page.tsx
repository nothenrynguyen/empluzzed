import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { SiteFooter } from "../../SiteFooter";
import { findUpdate, updates } from "../updates";

export const dynamicParams = false;

export function generateStaticParams() {
  return updates.map((update) => ({ month: update.date }));
}

export async function generateMetadata({ params }: { params: Promise<{ month: string }> }): Promise<Metadata> {
  const update = findUpdate((await params).month);
  if (!update) return {};
  return { title: `${update.label} | Updates | empluzzed`, description: update.description, alternates: { canonical: `/updates/${update.date}` } };
}

export default async function MonthlyUpdatePage({ params }: { params: Promise<{ month: string }> }) {
  const { month } = await params;
  const index = updates.findIndex((update) => update.date === month);
  if (index === -1) notFound();
  const update = updates[index];
  const newer = updates[index - 1];
  const older = updates[index + 1];

  return <><main className="board-page updates-page">
    <Link href="/updates" className="updates-back"><span aria-hidden="true">←</span> All updates</Link>
    <article className="update-detail">
      <header className="updates-hero">
        <p className="eyebrow"><time dateTime={update.date}>{update.label}</time></p>
        <h1>{update.title}</h1>
        <p>{update.intro}</p>
      </header>
      {update.sections.map((section) => <section key={section.heading} className="update-section">
        <h2>{section.heading}</h2>
        <ul>{section.items.map((item) => <li key={item}>{item}</li>)}</ul>
      </section>)}
    </article>
    <nav className="update-pager" aria-label="More updates">
      {older ? <Link href={`/updates/${older.date}`} className="update-pager-older"><span>← Earlier</span>{older.label}</Link> : <span />}
      {newer ? <Link href={`/updates/${newer.date}`} className="update-pager-newer"><span>Later →</span>{newer.label}</Link> : null}
    </nav>
  </main><SiteFooter /></>;
}
