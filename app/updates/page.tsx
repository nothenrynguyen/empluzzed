import type { Metadata } from "next";
import Link from "next/link";
import { SiteFooter } from "../SiteFooter";
import { updates } from "./updates";

export const metadata: Metadata = {
  title: "Updates | empluzzed",
  description: "Monthly highlights of improvements to empluzzed.",
};

export default function UpdatesPage() {
  return <><main className="board-page updates-page">
    <section className="updates-hero">
      <p className="eyebrow">Updates</p>
      <h1>Always moving <span>forward.</span></h1>
      <p>A monthly look at the improvements shaping empluzzed.</p>
      <p className="updates-latest">Latest update: <time dateTime={updates[0].date}>{updates[0].label}</time></p>
    </section>
    <section aria-label="Monthly updates">
      <ol className="updates-list">
        {updates.map((update) => <li key={update.date}>
          <Link href={`/updates/${update.date}`} className="updates-entry">
            <time dateTime={update.date}>{update.label}</time>
            <div><h2>{update.title}</h2><p>{update.description}</p><span className="updates-read-more">Read the full update <span aria-hidden="true">→</span></span></div>
          </Link>
        </li>)}
      </ol>
    </section>
    <p className="updates-more">Curious where listings come from? <Link href="/about#sources">Explore our sources</Link>.</p>
  </main><SiteFooter /></>;
}
