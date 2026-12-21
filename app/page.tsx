import type { Metadata } from "next";
import { LandingCollections } from "./LandingCollections";
import { PageTransition } from "./PageTransition";
import { SiteFooter } from "./SiteFooter";
import { LandingHeadline } from "./LandingHeadline";
import { sharePreview } from "@/lib/seo";

export const metadata: Metadata = {
  title: "empluzzed: internships and early-career jobs, verified hourly",
  description: "Free internship and early-career job board. Listings are checked against employer career sites every hour, there is no sign-up, and Apply goes straight to the employer.",
  alternates: { canonical: "/" },
  openGraph: { title: "empluzzed", description: "Internships and early-career jobs, verified hourly. No sign-up.", url: "/", ...sharePreview() },
};

export default function Home() {
  return <PageTransition>
    <main className="home-page">
      <section className="landing-shell">
        <div className="landing-intro">
        <div className="landing-hero"><p className="eyebrow">Your next opportunity</p>
        <LandingHeadline />
        <p className="landing-copy">Find your next role. No sign-up. Always free.<br />Hourly refreshes from reviewed sources.</p>
        <div className="live-line"><i />Currently live</div>
        </div>
        <LandingCollections />
        </div>
      </section>
      <SiteFooter />
    </main>
  </PageTransition>;
}
