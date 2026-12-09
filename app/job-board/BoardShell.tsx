"use client";

import Link from "next/link";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { Suspense, useState, type MouseEvent, type ReactNode } from "react";
import { BOARD_PAGES, type BoardType } from "@/lib/seo";
import { JobBoard } from "../JobBoard";

const SWITCH_ORDER: readonly BoardType[] = ["internships", "fulltime"];
const boardForPath = (pathname: string): BoardType => pathname.replace(/\/$/, "") === BOARD_PAGES.fulltime.path ? "fulltime" : "internships";

/** Board heading, Internships / Early Career slider and the board itself. Stays mounted across the two board URLs. */
export function BoardShell({ loading }: { loading: ReactNode }) {
  const pathname = usePathname();
  const routeType = boardForPath(pathname);
  // The slider and listings move on click; the URL catches up a moment later.
  const [pending, setPending] = useState<{ type: BoardType; from: BoardType } | null>(null);
  // Once the URL has moved (or the visitor went Back), the route is the source of truth again.
  if (pending && pending.from !== routeType) setPending(null);
  const type = pending && pending.from === routeType ? pending.type : routeType;
  const select = (next: BoardType) => {
    if (next === type) return;
    setPending({ type: next, from: routeType });
  };

  return <section className="board-shell">
    <div className="board-intro">
      <div>
        <p className="eyebrow">Job board</p>
        <h1 key={type} className="board-heading">{BOARD_PAGES[type].heading}</h1>
        <p>No sign-up. No BS. Here are the jobs, with hourly refreshes.</p>
      </div>
    </div>
    <div className="board-switch-row">
      <Suspense fallback={<BoardSwitch current={type} />}><BoardSwitch current={type} onSelect={select} /></Suspense>
    </div>
    <Suspense fallback={loading}><JobBoard type={type} loading={type === routeType ? loading : undefined} /></Suspense>
  </section>;
}

/** Sliding toggle between the two boards. Plain links, so it still works without JavaScript; each board keeps its own saved filters. */
function BoardSwitch({ current, onSelect }: { current: BoardType; onSelect?: (type: BoardType) => void }) {
  return <nav className="board-switch" aria-label="Switch board" data-active={SWITCH_ORDER.indexOf(current)}>
    <span className="board-switch-thumb" aria-hidden="true" />
    {SWITCH_ORDER.map((type) => onSelect
      ? <SwitchLink key={type} type={type} current={current} onSelect={onSelect} />
      : <Link key={type} href={BOARD_PAGES[type].path} className={type === current ? "selected" : undefined} aria-current={type === current ? "page" : undefined}>{BOARD_PAGES[type].heading}</Link>)}
  </nav>;
}

function SwitchLink({ type, current, onSelect }: { type: BoardType; current: BoardType; onSelect: (type: BoardType) => void }) {
  const router = useRouter();
  const searchParams = useSearchParams();
  const query = searchParams.toString();
  const href = `${BOARD_PAGES[type].path}${query ? `?${query}` : ""}`;
  const onClick = (event: MouseEvent<HTMLAnchorElement>) => {
    if (event.defaultPrevented || event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
    event.preventDefault();
    onSelect(type);
    router.push(href, { scroll: false });
  };
  return <Link href={href} scroll={false} onClick={onClick} className={type === current ? "selected" : undefined} aria-current={type === current ? "page" : undefined}>{BOARD_PAGES[type].heading}</Link>;
}
