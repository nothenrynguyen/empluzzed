import { PageTransition } from "../PageTransition";
import { SiteFooter } from "../SiteFooter";
import { BoardShell } from "../job-board/BoardShell";

/**
 * Shared by /internships and /jobs. Because the layout stays mounted when moving between the two,
 * the heading, filters and categories stay on screen and only the listings change.
 * Each page supplies its server-rendered newest-jobs list, shown until the full board loads.
 */
export default function BoardsLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return <PageTransition>
    <main className="board-page">
      <BoardShell loading={children} />
      <SiteFooter />
    </main>
  </PageTransition>;
}
