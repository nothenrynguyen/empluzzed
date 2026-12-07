import sourceCatalog from "@/data/sources.json";
import pinnedBoards from "@/data/pinned-boards.json";
import workdayBoards from "@/data/workday-boards.json";
import { MIT_LICENSE_TEXT, sourceLicenseReview } from "@/lib/source-licenses";
import { AnimatedCount } from "../AnimatedCount";

const sourcesByRepository = new Map<string, string[]>();
for (const source of sourceCatalog.sources) {
  const names = sourcesByRepository.get(source.repository) ?? [];
  names.push(source.name);
  sourcesByRepository.set(source.repository, names);
}

const licenses = [...sourceLicenseReview.repositories].sort((a, b) => a.repository.localeCompare(b.repository));
const licensedCount = licenses.filter((license) => license.status === "licensed").length;
const unresolvedCount = licenses.length - licensedCount;

/** Sources, licenses and credits. Lives on /about#sources (formerly /sources). */
export function DataSources() {
  return <section id="sources" className="about-sources" aria-labelledby="sources-title">
    <div className="about-section-heading"><div><p className="eyebrow">Data sources</p><h2 id="sources-title">Where the jobs come from.</h2></div></div>
    <div className="sources-hero">
      <p>I use reviewed community lists, employer career boards, and USAJOBS to find openings. Listings go through duplicate, role, location, and employer checks.</p>
      <p>Feeds without recorded reuse permission stay out. A source license does not guarantee that its jobs qualify or are still open.</p>
    </div>
    <section className="pinned-source-note" aria-labelledby="federal-source-title">
      <p className="eyebrow">Federal jobs</p>
      <h3 id="federal-source-title">USAJOBS</h3>
      <p>We search official federal postings for paid student and recent-graduate opportunities, then check the current announcement. Unpaid roles and standing recruiting notices are held out. Federal listings link to official application instructions and show retrieval dates and available eligibility details.</p>
      <p>empluzzed is independent and is not operated, sponsored, approved or endorsed by the U.S. Office of Personnel Management or another federal agency.</p>
      <a href="https://developer.usajobs.gov/guides/terms-of-service" target="_blank" rel="noreferrer">USAJOBS public-data terms</a>
    </section>

    <section className="source-audit" aria-label="Community data sources">
      <div className="source-summary" aria-label="Data source summary">
        <div><AnimatedCount value={sourceCatalog.sources.length} /><span>cataloged community feeds</span></div>
        <div><AnimatedCount value={sourceCatalog.sources.filter((source) => source.active).length} /><span>active community feeds</span></div>
        <div><AnimatedCount value={licenses.length} /><span>unique repositories</span></div>
        <div><AnimatedCount value={licensedCount} /><span>MIT licensed</span></div>
        <div><AnimatedCount value={unresolvedCount} /><span>no license detected</span></div>
        <div><AnimatedCount value={pinnedBoards.length + workdayBoards.length} /><span>pinned employer boards</span></div>
      </div>

      <details className="sources-full-list">
        <summary>See every pinned employer board and community feed</summary>
        <div className="pinned-source-note">
          <p className="eyebrow">Direct employer coverage</p>
          <h3>Direct from employer career boards.</h3>
          <p>I keep a reviewed list of Greenhouse, Lever, Ashby, and Workday boards alongside boards discovered from job links. These pinned boards can contribute roles even when community lists miss them.</p>
          <ul aria-label="Pinned employer boards">
            {pinnedBoards.map((board) => <li key={`${board.provider}:${board.key}`}>{board.company}</li>)}
            {workdayBoards.map((board) => <li key={`workday:${board.tenant}:${board.site}`}>{board.company}</li>)}
          </ul>
        </div>

        <p>License review recorded <time dateTime={sourceLicenseReview.reviewedAt}>{sourceLicenseReview.reviewedAt}</time>. The catalog includes inactive feeds.</p>
        <div className="source-license-list">
          {licenses.map((license) => {
            const sourceNames = sourcesByRepository.get(license.repository) ?? [];
            const licensed = license.status === "licensed";
            return (
              <article className="source-license-row" key={license.repository}>
                <div className="source-license-main">
                  <div className="source-license-topline">
                    <span className={`license-status ${licensed ? "licensed" : "unresolved"}`}>
                      {licensed ? "MIT licensed" : "License not found"}
                    </span>
                    <span>{sourceNames.length} {sourceNames.length === 1 ? "feed" : "feeds"}</span>
                  </div>
                  <h3>
                    <a href={`https://github.com/${license.repository}`} target="_blank" rel="noreferrer">
                      {license.repository}
                    </a>
                  </h3>
                  <p>{license.note}</p>
                  {license.copyright && <p className="source-copyright">{license.copyright}</p>}
                </div>
                <div className="source-license-feeds">
                  <ul aria-label={`Feeds from ${license.repository}`}>
                    {sourceNames.map((name) => <li key={name}>{name}</li>)}
                  </ul>
                  {license.licenseUrl && (
                    <a className="source-license-link" href={license.licenseUrl} target="_blank" rel="noreferrer">
                      Read repository license <span aria-hidden="true">↗</span>
                    </a>
                  )}
                </div>
              </article>
            );
          })}
        </div>
      </details>
    </section>

    <div className="source-notes-grid">
      <section className="source-notices" aria-labelledby="source-notices-title">
        <div>
          <p className="eyebrow">Credits</p>
          <h3 id="source-notices-title">Credit where it is due.</h3>
          <p>empluzzed credits each community project above. Copyright and permission notices are preserved in the repository&apos;s third-party notices file.</p>
        </div>
        <details>
          <summary>View MIT permission notice</summary>
          <pre>{MIT_LICENSE_TEXT}</pre>
        </details>
      </section>

      <section className="source-disclaimer" aria-labelledby="source-disclaimer-title">
        <div>
          <p className="eyebrow">Boundaries</p>
          <h3 id="source-disclaimer-title">Credit is not endorsement.</h3>
        </div>
        <div>
          <p>Upstream maintainers do not sponsor, operate, or endorse empluzzed. Company names and trademarks belong to their respective owners.</p>
          <p>Job links lead to third-party employer or recruiting sites. Listings can change or close at any time, so confirm the details on the employer&apos;s page before applying.</p>
        </div>
      </section>
    </div>
  </section>;
}
