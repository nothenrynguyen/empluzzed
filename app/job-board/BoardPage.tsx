import type { Metadata } from "next";
import { Suspense } from "react";
import { readBoardSummary } from "@/lib/board-snapshot-file";
import { BOARD_PAGES, boardDescription, type BoardType } from "@/lib/seo";
import { JobBoard } from "../JobBoard";
import { PageTransition } from "../PageTransition";
import { SiteFooter } from "../SiteFooter";
import { StaticJobList } from "./StaticJobList";

const TITLES: Record<BoardType, string> = {
  internships: "Internships, verified hourly | empluzzed",
  fulltime: "Early-career jobs, verified hourly | empluzzed",
};

export function boardMetadata(type: BoardType): Metadata {
  const { path } = BOARD_PAGES[type];
  const description = boardDescription(type, readBoardSummary(type));
  return {
    title: TITLES[type],
    description,
    alternates: { canonical: path },
    openGraph: { title: TITLES[type], description, url: path, type: "website", siteName: "empluzzed" },
  };
}

export function BoardPage({ type }: { type: BoardType }) {
  const summary = readBoardSummary(type);
  const loading = <StaticJobList type={type} summary={summary} />;
  return <PageTransition>
    <main className="board-page">
      <section className="board-shell">
        <div className="board-intro">
          <div><p className="eyebrow">Job board</p><h1>{BOARD_PAGES[type].heading}</h1><p>No sign-up. No BS. Here are the jobs, with hourly refreshes.</p></div>
        </div>
        <Suspense fallback={loading}><JobBoard type={type} loading={loading} /></Suspense>
      </section>
      <SiteFooter />
    </main>
  </PageTransition>;
}
