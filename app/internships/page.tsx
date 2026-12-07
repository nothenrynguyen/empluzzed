import { BoardPage, boardMetadata } from "../job-board/BoardPage";

export const metadata = boardMetadata("internships");

export default function InternshipsPage() {
  return <BoardPage type="internships" />;
}
