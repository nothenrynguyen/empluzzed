import type { Metadata } from "next";
import { readBoardSummary } from "@/lib/board-snapshot-file";
import { BOARD_PAGES, boardDescription, sharePreview, type BoardType } from "@/lib/seo";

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
    openGraph: { title: TITLES[type], description, url: path, ...sharePreview(type === "internships" ? "internships" : "early-career") },
  };
}
