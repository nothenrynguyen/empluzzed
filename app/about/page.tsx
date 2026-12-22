import type { Metadata } from "next";
import Link from "next/link";
import { MIT_LICENSE_TEXT, sourceLicenseReview } from "@/lib/source-licenses";
import { SiteFooter } from "../SiteFooter";

export const metadata: Metadata = {
  title: "About | empluzzed",
  description: "Why empluzzed exists, how jobs get on the board, where they come from, and how to share feedback.",
  alternates: { canonical: "/about" },
};

const howItWorks = [
  { title: "Found", copy: "From reviewed community job lists, an open Workday job file, USAJOBS, and employer career boards checked directly." },
  { title: "Cleaned up", copy: "Duplicates are merged, and Apply goes to the employer whenever I can find their posting." },
  { title: "Filtered", copy: "Paid internships and early-career roles in tech, data, engineering, product, design, business, finance and IT, in the U.S., Canada and U.K. Unpaid, fee-based and commission-only listings are removed." },
  { title: "Refreshed hourly", copy: "Jobs drop off once the employer closes them." },
];

/** Lists without a license are never read, so only licensed lists are credited. */
const repositories = sourceLicenseReview.repositories.filter((repo) => repo.status === "licensed").sort((a, b) => a.repository.localeCompare(b.repository));

/** The one info page. /methodology, /sources and /feedback redirect to its sections (see vercel.json). */
export default function AboutPage() {
  return <><main className="about-page board-page">
    <section className="about-page-hero">
      <h1>One place.<br />No bullshit.<br /><span>Always free.</span></h1>
      <p>I got tired of checking a million job lists, then landing on sites that want an account before showing anything. So I put internships and early-career jobs in one place, cleaned up the duplicates, and link to the employer when I can.</p>
      <p className="about-story-signature">Henry, job hunting too</p>
    </section>

    <section id="how-it-works" className="about-block" aria-labelledby="how-it-works-title">
      <h2 id="how-it-works-title">How jobs get on the board</h2>
      <dl className="about-steps">
        {howItWorks.map((step) => <div key={step.title}><dt>{step.title}</dt><dd>{step.copy}</dd></div>)}
      </dl>
      <p className="about-note">Listings are leads, not endorsements. Check the employer&apos;s page before you apply, and never pay to apply.</p>
    </section>

    <section className="about-block" aria-labelledby="your-data-title">
      <h2 id="your-data-title">Your settings stay with you</h2>
      <p>Filters and hidden companies live in this browser. No account, no sync. Analytics is optional and off until you allow it (<Link href="/privacy">privacy details</Link>).</p>
    </section>

    <section id="sources" className="about-block" aria-labelledby="sources-title">
      <h2 id="sources-title">Credits</h2>
      <p>Thanks to the people who maintain the community job lists below, to <a href="https://data.stapply.ai" target="_blank" rel="noreferrer">Stapply</a> for its open Workday job file, and to USAJOBS for federal postings. None of them run or endorse empluzzed, and empluzzed is not affiliated with any federal agency.</p>
      <details className="about-credits">
        <summary>Community job lists ({repositories.length})</summary>
        <ul>
          {repositories.map((repo) => <li key={repo.repository}>
<a href={`https://github.com/${repo.repository}`} target="_blank" rel="noreferrer">{repo.repository}</a></li>)}
        </ul>
        <p>Each list is used under its MIT license. Federal listings follow the <a href="https://developer.usajobs.gov/guides/terms-of-service" target="_blank" rel="noreferrer">USAJOBS terms</a>. Stapply dedicates its file to the public domain (<a href="https://creativecommons.org/publicdomain/zero/1.0/" target="_blank" rel="noreferrer">CC0</a>).</p>
        <details>
          <summary>MIT permission notice</summary>
          <pre>{MIT_LICENSE_TEXT}</pre>
        </details>
      </details>
    </section>

    <section id="feedback" className="about-block" aria-labelledby="feedback-title">
      <h2 id="feedback-title">Feedback</h2>
      <p>Found a bug, a bad listing, or something I could make easier? <a href="https://www.linkedin.com/posts/henrynguyen02_no-sign-up-no-bs-here-are-the-jobs-share-7494661754723921921-i2kj/" target="_blank" rel="noreferrer">Comment on the LinkedIn post</a> or <a href="https://www.linkedin.com/in/henrynguyen02/" target="_blank" rel="noreferrer">message me on LinkedIn</a>.</p>
    </section>
  </main><SiteFooter /></>;
}
