"use client";

import { useRouter, useSearchParams } from "next/navigation";
import { useCallback, useEffect, useMemo, useState, useSyncExternalStore, type ReactNode } from "react";
import { filterJobs, getAvailableMetroOptions, getJobTerms } from "@/lib/job-board";
import type { JobDateWindow } from "@/lib/job-date-window";
import { formatSnapshotAge } from "@/lib/job-locations";
import type { JobsSnapshot } from "@/lib/jobs";
import { getJobRoleTags, getRoleSelection, getRoleTagsForFamily } from "@/lib/role-areas";
import { JobFilters, RoleTabs } from "./job-board/JobFilters";
import { JobResults } from "./job-board/JobResults";
import { getPaginationState, LAYOUT_TRANSITION_MS, PAGE_SIZE, type ViewMode } from "./job-board/job-board-utils";
import { useHiddenCompanies } from "./useHiddenCompanies";
import { companyPreferenceKey } from "@/lib/hidden-companies";
import { HiddenCompanies } from "./job-board/HiddenCompanies";
import { useBoardActivity } from "./ActivityTracking";
import { createSnapshotPoller, SNAPSHOT_POLL_MS } from "@/lib/snapshot-polling";
import { cachedSnapshot, pendingSnapshot, prefetchWhenIdle, rememberSnapshot } from "@/lib/snapshot-cache";
import {useBoardPreferences} from "./useBoardPreferences";
import {useLastVisit} from "./useLastVisit";
import {BoardFreshnessControls} from "./job-board/BoardFreshnessControls";

type JobBoardProps = {
  type: "internships" | "fulltime";
  /** Shown until the snapshot loads; the pages pass a server-rendered list of the newest jobs. */
  loading?: ReactNode;
};

const EMPTY_JOBS: JobsSnapshot["jobs"] = [];
const reducedMotionQuery = "(prefers-reduced-motion: reduce)";
const getReducedMotion = () => window.matchMedia(reducedMotionQuery).matches;
const getServerReducedMotion = () => true;
const subscribeReducedMotion = (onChange: () => void) => {
  const preference = window.matchMedia(reducedMotionQuery);
  preference.addEventListener("change", onChange);
  return () => preference.removeEventListener("change", onChange);
};

function BoardStatus({ message, error = false }: { message: string; error?: boolean }) {
  const [announcement, setAnnouncement] = useState("");
  useEffect(() => {
    const timer = window.setTimeout(() => setAnnouncement(message), 300);
    return () => window.clearTimeout(timer);
  }, [message]);
  return <p className="sr-only" role={error ? "alert" : "status"} aria-atomic="true">{announcement}</p>;
}

export function JobBoard({ type, loading }: JobBoardProps) {
  const reducedMotion = useSyncExternalStore(subscribeReducedMotion, getReducedMotion, getServerReducedMotion);
  const searchParams = useSearchParams();
  const router=useRouter();
  const {preferences,update:remember,reset:resetPreferences,storageError:preferenceError}=useBoardPreferences(type);
  const roleParam = searchParams.get("role");
  const specialtyParam = searchParams.get("specialty");
  const explicitRole=roleParam!==null||specialtyParam!==null;
  const linkedRole=useMemo(()=>getRoleSelection(roleParam,specialtyParam),[roleParam,specialtyParam]);
  const roleSelection=explicitRole?linkedRole:preferences.role;
  useEffect(()=>{
    if(explicitRole&&(preferences.role.family!==linkedRole.family||preferences.role.specialty!==linkedRole.specialty))remember({role:linkedRole});
  },[explicitRole,linkedRole,preferences.role,remember]);
  // A board visited earlier in this tab (or prefetched) renders right away; the server and first hydration both start empty.
  // The board stays mounted when switching between Internships and Early Career, so loaded data and
  // errors are tagged with their board. A board already in the tab cache renders in the same frame.
  const [loadedState, setLoadedState] = useState<{ type: JobBoardProps["type"]; snapshot: JobsSnapshot } | null>(null);
  const [errorType, setErrorType] = useState<JobBoardProps["type"] | null>(null);
  const snapshot = loadedState?.type === type ? loadedState.snapshot : cachedSnapshot(type);
  const error = errorType === type && !snapshot;
  const setSnapshot = useCallback((next: JobsSnapshot) => setLoadedState({ type, snapshot: next }), [type]);
  const [shownType, setShownType] = useState(type);
  const [query, setQuery] = useState("");
  const {regions,metros,modes,terms:selectedTerms,companyTiers,dateWindow:rememberedWindow}=preferences;
  const lastVisit=useLastVisit(type);
  // "Since last visit" needs a previous visit to this board; without one the board shows everything.
  const dateWindow=rememberedWindow==='since'&&!lastVisit?'all':rememberedWindow;
  const { companies: hiddenCompanies, update: updateHiddenCompany, storageError: hiddenError } = useHiddenCompanies();
  const hiddenKeys = useMemo(() => new Set(hiddenCompanies.map((company) => company.key)), [hiddenCompanies]);
  const [hiddenCompaniesOpen, setHiddenCompaniesOpen] = useState(false);
  const [lastHidden, setLastHidden] = useState<string | null>(null);
  const [viewMode, setViewMode] = useState<ViewMode>("compact");
  const [activeView, setActiveView] = useState<ViewMode>("compact");
  const [exitingView, setExitingView] = useState<ViewMode | null>(null);
  const [page, setPage] = useState(0);
  const [expandedJobId, setExpandedJobId] = useState<string | null>(null);
  const [now, setNow] = useState(() => new Date());
  if (shownType !== type) {
    // Switched boards: keep search and filters, start the new list from its first page.
    setShownType(type);
    setPage(0);
    setExpandedJobId(null);
  }

  useEffect(() => {
    let poller: ReturnType<typeof createSnapshotPoller> | null = null;
    let disposed = false;
    const start = () => {
      if (disposed) return;
      const cached = cachedSnapshot(type);
      if (cached) setSnapshot(cached);
      poller = createSnapshotPoller({
        type,
        since: cached?.generatedAt,
        onSnapshot: (next) => { rememberSnapshot(type, next); setSnapshot(next); setErrorType(null); },
        onInitialError: () => setErrorType(type),
      });
      void poller.refresh();
    };
    // If a background prefetch of this board is already downloading, reuse it instead of starting a second download.
    const inflight = pendingSnapshot(type);
    if (inflight) void inflight.then(start); else start();
    const timer = window.setInterval(() => { void poller?.refresh(); }, SNAPSHOT_POLL_MS);
    const onVisible = () => { void poller?.refresh(); };
    document.addEventListener("visibilitychange", onVisible);
    return () => {
      disposed = true;
      poller?.stop();
      window.clearInterval(timer);
      document.removeEventListener("visibilitychange", onVisible);
    };
  }, [type, setSnapshot]);

  const loaded = snapshot !== null;
  useEffect(() => {
    if (!loaded) return;
    return prefetchWhenIdle(type === "internships" ? "fulltime" : "internships");
  }, [loaded, type]);

  useEffect(() => {
    const timer = window.setInterval(() => setNow(new Date()), 60_000);
    return () => window.clearInterval(timer);
  }, []);

  useEffect(() => {
    if (!exitingView) return;
    const timer = window.setTimeout(() => setExitingView(null), reducedMotion ? 0 : LAYOUT_TRANSITION_MS);
    return () => window.clearTimeout(timer);
  }, [exitingView, reducedMotion]);

  const sourceJobs = snapshot?.jobs ?? EMPTY_JOBS;
  const roleSpecialties = useMemo(() => {
    const availableTags = new Set(sourceJobs.flatMap((job) => getJobRoleTags(job)));
    return getRoleTagsForFamily(roleSelection.family).filter((specialty) => roleSelection.family === "product" || roleSelection.family === "design" || availableTags.has(specialty.value));
  }, [sourceJobs, roleSelection.family]);
  const terms = useMemo(() => getJobTerms(sourceJobs), [sourceJobs]);
  const metroOptions = useMemo(
    () => getAvailableMetroOptions(sourceJobs, type, regions),
    [sourceJobs, type, regions],
  );
  const filterFor = useCallback((range: JobDateWindow) => filterJobs(sourceJobs, {
      type,
      roleSelection,
      query,
      regions,
      metros,
      modes,
      terms: selectedTerms,
      companyTiers: roleSelection.family === "engineering" ? [] : companyTiers,
      dateWindow: range,
      now,
      since: lastVisit,
    }).filter((job) => !hiddenKeys.has(companyPreferenceKey(job.company))),
    [sourceJobs, type, roleSelection, query, regions, metros, modes, selectedTerms, companyTiers, hiddenKeys, now, lastVisit],
  );
  const jobs = useMemo(() => filterFor(dateWindow), [filterFor, dateWindow]);
  const newSinceCount = useMemo(
    () => lastVisit ? (dateWindow === "since" ? jobs : filterFor("since")).length : 0,
    [filterFor, dateWindow, jobs, lastVisit],
  );

  useBoardActivity(snapshot !== null, jobs.length, {
    search: query, region: regions.join(","), metro: metros.join(","), workplace: modes.join(","),
    term: selectedTerms.join(","), company_tier: companyTiers.join(","), role: `${roleSelection.family}:${roleSelection.specialty ?? ""}`,
    saved: "false", status: "All",
  });

  if (error) return <><BoardStatus error message="The latest job snapshot could not be loaded. Please try again shortly." /><p className="state-card">The latest job snapshot could not be loaded. Please try again shortly.</p></>;
  if (!snapshot) return <><BoardStatus message="Loading jobs..." />{loading ?? <p className="state-card">Loading jobs...</p>}</>;

  const { pageCount, safePage, startIndex, endIndex } = getPaginationState(jobs.length, page);
  const visibleJobs = jobs.slice(startIndex, endIndex);
  const emptyMessage = query.trim().toLowerCase() === "henwoo"
      ? "lmaoo imagine if this actually returned smth"
      : "No jobs match these filters.";

  const resetPage = () => setPage(0);
  const changeView = (nextView: ViewMode) => {
    if (nextView === activeView) return;
    setViewMode(nextView);
    setExitingView(reducedMotion ? null : activeView);
    setActiveView(nextView);
  };

  return (
    <>
      <BoardStatus message={`${jobs.length} matching ${jobs.length === 1 ? "role" : "roles"}.${jobs.length > 0 ? ` Page ${safePage + 1} of ${pageCount}.` : ""}`} />
      <BoardFreshnessControls value={dateWindow} lastVisit={lastVisit} newSinceCount={newSinceCount} onChange={value=>{remember({dateWindow:value});resetPage();}}
        storageError={preferenceError} onReset={()=>{resetPreferences();setQuery('');resetPage();router.replace(`${type==='internships'?'/internships':'/jobs'}?role=all`,{scroll:false});}} />
      <div className="role-toolbar">
        <RoleTabs selection={roleSelection} type={type} onNavigate={resetPage} />
      </div>
      {hiddenCompanies.length || hiddenCompaniesOpen ? <div className="hidden-companies-toolbar"><button className="hidden-companies-toggle" type="button" aria-expanded={hiddenCompaniesOpen} aria-controls="hidden-companies-panel" title="Companies hidden in this browser" onClick={() => setHiddenCompaniesOpen((open) => !open)}>{hiddenCompaniesOpen ? "Hide company list" : "Show hidden companies"} ({hiddenCompanies.length})</button></div> : null}
      {hiddenCompaniesOpen ? <HiddenCompanies companies={hiddenCompanies} onRestore={(name) => { if (updateHiddenCompany(name, false)) { setLastHidden(null); resetPage(); } }} /> : null}
      {lastHidden && hiddenKeys.has(companyPreferenceKey(lastHidden)) ? <div className="hidden-company-notice" role="status">{lastHidden} hidden from your feed. <button type="button" onClick={() => { if (updateHiddenCompany(lastHidden, false)) { setLastHidden(null); resetPage(); } }}>Undo</button></div> : null}
      {hiddenError ? <p role="alert" className="state-card">Could not save your hidden-company preference. Check that browser storage is available and try again.</p> : null}
      <div className="board-stats" title={`Job feed refreshed ${new Date(snapshot.generatedAt).toLocaleString()}. Refreshes run hourly; individual employer verification may be older.`}>
        <span className="live-status"><i />Live</span>
        <span className="refresh-age">&middot; updated {formatSnapshotAge(snapshot.generatedAt, now)}</span>
        <span className="matching-count"><strong>{jobs.length}</strong> matching roles</span>
      </div>
      <JobFilters
        query={query}
        regions={regions}
        metros={metros}
        metroOptions={metroOptions}
        modes={modes}
        selectedTerms={selectedTerms}
        terms={terms}
        companyTiers={companyTiers}
        roleSpecialties={roleSpecialties}
        roleSelection={roleSelection}
        type={type}
        viewMode={viewMode}
        onQueryChange={(value) => { setQuery(value); resetPage(); }}
        onRegionsChange={(values) => { remember({regions:values,metros:[]}); resetPage(); }}
        onMetrosChange={(values) => { remember({metros:values}); resetPage(); }}
        onModesChange={(values) => { remember({modes:values}); resetPage(); }}
        onTermsChange={(values) => { remember({terms:values}); resetPage(); }}
        onCompanyTiersChange={(values) => { remember({companyTiers:values}); resetPage(); }}
        onRoleNavigate={resetPage}
        onViewChange={changeView}
      />
      <div key={type} className="board-results-swap">
      <JobResults
        addedDates={dateWindow!=='all'}
        newSince={lastVisit}
        activeView={activeView}
        exitingView={reducedMotion ? null : exitingView}
        jobs={visibleJobs}
        totalJobCount={jobs.length}
        emptyMessage={hiddenCompanies.length ? `${emptyMessage} Some companies are hidden. Open Show hidden companies above to restore them.` : emptyMessage}
        expandedJobId={expandedJobId}
        onHideCompany={(name) => { if (updateHiddenCompany(name, true)) { setLastHidden(name); resetPage(); } }}
        onToggleExpanded={(jobId) => setExpandedJobId((current) => current === jobId ? null : jobId)}
      />
      {jobs.length > PAGE_SIZE ? (
        <nav className="pagination" aria-label="Job pages">
          <button disabled={safePage === 0} onClick={() => setPage(safePage - 1)}>Previous</button>
          <span>Page {safePage + 1} of {pageCount}</span>
          <button disabled={safePage + 1 === pageCount} onClick={() => setPage(safePage + 1)}>Next</button>
        </nav>
      ) : null}
      </div>
    </>
  );
}
