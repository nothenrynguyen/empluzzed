import Link from "next/link";
import { LogoMark } from "./LogoMark";

export function SiteHeader() {
  return (
    <header className="site-header">
      <Link className="wordmark" href="/"><LogoMark />empluzzed</Link>
      <nav className="header-links" aria-label="Primary navigation">
        <Link href="/internships">Internships</Link>
        <Link href="/jobs"><span className="desktop-nav-label">Early Career</span><span className="mobile-nav-label">Jobs</span></Link>
        <Link href="/applications"><span className="desktop-nav-label">Applications</span><span className="mobile-nav-label">Tracker</span></Link>
        <Link href="/about">About</Link>
      </nav>
    </header>
  );
}


