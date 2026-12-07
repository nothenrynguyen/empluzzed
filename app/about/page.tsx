import type { Metadata } from "next";
import Link from "next/link";
import { SiteFooter } from "../SiteFooter";
import { DataSources } from "./DataSources";
import { HowItWorks } from "./HowItWorks";

export const metadata: Metadata = {
  title: "About | empluzzed",
  description: "How empluzzed finds, checks and refreshes listings, where they come from, and how to share feedback.",
  alternates: { canonical: "/about" },
};

/** One info page. /methodology, /sources and /feedback redirect to the sections below (see vercel.json). */
export default function AboutPage() {
  return <><main className="about-page board-page">
    <section className="about-page-hero"><p className="eyebrow">About empluzzed</p><h1>Less searching.<br /><span>More possibilities.</span></h1><p>A simpler place to find your next internship or early-career role.<br />Free to browse, with employer application links preferred.</p></section>
    <section className="about-story"><div><p className="eyebrow">Why it exists</p><h2>Job hunting already<br />has enough steps.</h2></div><div><p>I built empluzzed because I was tired of checking different job lists and wondering what I&apos;d missed.</p><p>I wanted one place to browse, save interesting roles and open the employer&apos;s application. No account needed to get started. Some links still open a source board before the employer application.</p><p>This is for my own job search and people like me. Always free. We&apos;re all gonna make it.</p><p className="about-story-signature">Built by Henry, for my own search and yours.</p></div></section>
    <nav className="about-jump" aria-label="On this page"><a href="#how-it-works">How it works</a><a href="#sources">Data sources</a><a href="#feedback">Feedback</a><Link href="/privacy">Privacy</Link></nav>
    <HowItWorks />
    <section className="about-tracker"><div><p className="eyebrow">Make it your own</p><h2>A shortlist today.<br />A tracker when you need it.</h2><p>Save roles for later, or keep applications from any source together with dates, statuses and notes.</p><Link href="/applications">Open Applications <span aria-hidden="true">↗</span></Link></div><div className="about-storage-note"><span className="about-storage-icon" aria-hidden="true">↳</span><h3>Yours, in this browser.</h3><p>Records stay in the browser profile you&apos;re using. There&apos;s no account or cross-device sync yet. Download a backup before clearing site storage.</p></div></section>
    <DataSources />
    <section id="feedback" className="about-feedback" aria-labelledby="feedback-title">
      <div><p className="eyebrow">Feedback</p><h2 id="feedback-title">Room to improve.</h2><p>Found a bug, a bad listing, or something I could make easier? Let me know. Bugs, ideas, and general thoughts are welcome.</p></div>
      <div className="feedback-contact"><div className="feedback-contact-title"><span className="feedback-linkedin-icon" aria-hidden="true">in</span><a href="https://www.linkedin.com/posts/henrynguyen02_no-sign-up-no-bs-here-are-the-jobs-share-7494661754723921921-i2kj/" target="_blank" rel="noreferrer">Leave a comment on LinkedIn</a></div><p>Prefer a private conversation? Send me a <a href="https://www.linkedin.com/in/henrynguyen02/" target="_blank" rel="noreferrer">message on LinkedIn</a>.</p></div>
    </section>
  </main><SiteFooter /></>;
}
