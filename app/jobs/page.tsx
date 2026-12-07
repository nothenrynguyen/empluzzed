import { BoardPage, boardMetadata } from "../job-board/BoardPage";

export const metadata = boardMetadata("fulltime");

export default function JobsPage() {
  return <BoardPage type="fulltime" />;
}
