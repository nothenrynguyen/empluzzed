import { readBoardSummary } from "@/lib/board-snapshot-file";
import { boardMetadata } from "../../job-board/BoardPage";
import { StaticJobList } from "../../job-board/StaticJobList";

export const metadata = boardMetadata("internships");

// The board lives in the shared (boards) layout; this page only supplies its loading list.
export default function InternshipsPage() {
  return <StaticJobList type="internships" summary={readBoardSummary("internships")} />;
}
