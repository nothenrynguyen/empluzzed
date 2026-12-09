"use client";

import { useRouter, useSearchParams } from "next/navigation";
import { useCallback, useEffect, useMemo, useState, useSyncExternalStore, type ReactNode } from "react";
import { countSavedJobs, filterJobs, getAvailableMetroOptions, getJobTerms } from "@/lib/job-board";
import { formatSnapshotAge } from "@/lib/job-locations";
import type { JobsSnapshot } from "@/lib/jobs";
import { getJobRoleTags, getRoleSelection, getRoleTagsForFamily } from "@/lib/role-areas";
import { JobFilters, RoleTabs } from "./job-board/JobFilters";
import { JobResults } from "./job-board/JobResults";
import { getPaginationState, LAYOUT_TRANSITION_MS, PAGE_SIZE, type ViewMode } from "./job-board/job-board-utils";
import { useSavedJobs } from "./useSavedJobs";
import { useHiddenCompanies } from "./useHiddenCompanies";
import { companyPreferenceKey } from "@/lib/hidden-companies";
import { HiddenCompanies } from "./job-board/HiddenCompanies";
import { useSavedJobDetails } from "./useSavedJobDetails";
import { missingSavedDetails } from "@/lib/saved-job-details";
import { UnavailableSavedJobs } from "./job-board/UnavailableSavedJobs";
import { useApplicationStatuses } from "./useApplicationStatuses";
import { APPLICATION_STATUSES, isApplicationStatus, matchesApplicationStatus, type ApplicationStatus } from "@/lib/application-status";
import { useBoardActivity } from "./ActivityTracking";
import { createSnapshotPoller, SNAPSHOT_POLL_MS } from "@/lib/snapshot-polling";
import { cachedSnapshot, pendingSnapshot, prefetchWhenIdle, rememberSnapshot } from "@/lib/snapshot-cache";
import {useBoardPreferences} from "./useBoardPreferences";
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
  const {regions,metros,modes,terms:selectedTerms,companyTiers,dateWindow}=preferences;
  const [savedOnly, setSavedOnly] = useState(false);
  const [statusFilter, setStatusFilter] = useState<ApplicationStatus | "All">("All");
  const { statuses } = useApplicationStatuses();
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
  const { ids: savedJobIds, toggle: toggleSavedJob, storageError } = useSavedJobs();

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

  const currentJobs = snapshot?.jobs ?? EMPTY_JOBS;
  const awaitingJobs = snapshot?.awaitingVerification ?? EMPTY_JOBS;
  const allJobs = useMemo(() => [...currentJobs, ...awaitingJobs], [currentJobs, awaitingJobs]);
  const sourceJobs = savedOnly ? allJobs : currentJobs;
  const { details: savedDetails, storageError: detailsError } = useSavedJobDetails(savedJobIds, allJobs, type, snapshot !== null);
  const unavailableSaved = missingSavedDetails(savedDetails, savedJobIds, allJobs, type);
  const roleSpecialties = useMemo(() => {
    const availableTags = new Set(sourceJobs.flatMap((job) => getJobRoleTags(job)));
    return getRoleTagsForFamily(roleSelection.family).filter((specialty) => roleSelection.family === "product" || roleSelection.family === "design" || availableTags.has(specialty.value));
  }, [sourceJobs, roleSelection.family]);
  const terms = useMemo(() => getJobTerms(sourceJobs), [sourceJobs]);
  const metroOptions = useMemo(
    () => getAvailableMetroOptions(sourceJobs, type, regions),
    [sourceJobs, type, regions],
  );
  const jobs = useMemo(
    () => filterJobs(sourceJobs, {
      type,
      roleSelection,
      query,
      regions,
      metros,
      modes,
      terms: selectedTerms,
      companyTiers: roleSelection.family === "engineering" ? [] : companyTiers,
      savedOnly,
      savedJobIds,
      dateWindow,
      now,
    }).filter((job) => savedOnly ? matchesApplicationStatus(job.id, statuses, statusFilter) : !hiddenKeys.has(companyPreferenceKey(job.company))),
    [sourceJobs, type, roleSelection, query, regions, metros, modes, selectedTerms, companyTiers, savedOnly, savedJobIds, statuses, statusFilter, hiddenKeys,dateWindow,now],
  );

  useBoardActivity(snapshot !== null, jobs.length, {
    search: query, region: regions.join(","), metro: metros.join(","), workplace: modes.join(","),
    term: selectedTerms.join(","), company_tier: companyTiers.join(","), role: `${roleSelection.family}:${roleSelection.specialty ?? ""}`,
    saved: String(savedOnly), status: statusFilter,
  });

  if (error) return <><BoardStatus error message="The latest job snapshot could not be loaded. Please try again shortly." /><p className="state-card">The latest job snapshot could not be loaded. Please try again shortly.</p></>;
  if (!snapshot) return <><BoardStatus message="Loading jobs..." />{loading ?? <p className="state-card">Loading jobs...</p>}</>;

  const { pageCount, safePage, startIndex, endIndex } = getPaginationState(jobs.length, page);
  const visibleJobs = jobs.slice(startIndex, endIndex);
  const savedInCollectionCount = countSavedJobs(allJobs, type, savedJobIds);
  const emptyMessage = savedOnly
    ? "No saved jobs match these filters."
    : query.trim().toLowerCase() === "henwoo"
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
      <BoardFreshnessControls value={dateWindow} onChange={value=>{remember({dateWindow:value});resetPage();}}
        storageError={preferenceError} onReset={()=>{resetPreferences();setQuery('');setStatusFilter('All');resetPage();router.replace(`${type==='internships'?'/internships':'/jobs'}?role=all`,{scroll:false});}} />
      <div className="role-toolbar">
        <RoleTabs selection={roleSelection} type={type} onNavigate={resetPage} />
        <button
          className={`saved-filter category-saved ${savedOnly ? "active" : ""}`}
          type="button"
          onClick={() => { setSavedOnly((current) => !current); resetPage(); }}
          aria-pressed={savedOnly}
          title="Saved in this browser"
        >
          <span aria-hidden="true">★</span> Saved {savedInCollectionCount + unavailableSaved.length}
        </button>
      </div>
      {hiddenCompanies.length || hiddenCompaniesOpen ? <div className="hidden-companies-toolbar"><button className="hidden-companies-toggle" type="button" aria-expanded={hiddenCompaniesOpen} aria-controls="hidden-companies-panel" title="Companies hidden in this browser" onClick={() => setHiddenCompaniesOpen((open) => !open)}>{hiddenCompaniesOpen ? "Hide company list" : "Show hidden companies"} ({hiddenCompanies.length})</button></div> : null}
      {hiddenCompaniesOpen ? <HiddenCompanies companies={hiddenCompanies} onRestore={(name) => { if (updateHiddenCompany(name, false)) { setLastHidden(null); resetPage(); } }} /> : null}
      {lastHidden && hiddenKeys.has(companyPreferenceKey(lastHidden)) ? <div className="hidden-company-notice" role="status">{lastHidden} hidden from your feed. <button type="button" onClick={() => { if (updateHiddenCompany(lastHidden, false)) { setLastHidden(null); resetPage(); } }}>Undo</button></div> : null}
      {hiddenError ? <p role="alert" className="state-card">Could not save your hidden-company preference. Check that browser storage is available and try again.</p> : null}
      {storageError ? <p role="alert" className="state-card">Could not save your change. Check that browser storage is available.</p> : null}
      {detailsError ? <p role="alert" className="state-card">Your saved IDs are retained, but listing details could not be stored. Missing listings may not remain readable after a refresh.</p> : null}
      {savedOnly ? <p className="saved-jobs-notice">Saved jobs and application statuses stay in this browser. Set statuses yourself after applying. Opening Apply does not mark a job as applied. Removing a saved job keeps its status if you save it again. Clearing site storage removes both.</p> : null}
      {savedOnly ? <label className="saved-status-filter">Application status <select value={statusFilter} onChange={(event) => {
        const value = event.target.value;
        if (value === "All" || isApplicationStatus(value)) { setStatusFilter(value); resetPage(); }
      }}><option value="All">All statuses</option>{APPLICATION_STATUSES.map((status) => <option key={status}>{status}</option>)}</select></label> : null}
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
        activeView={activeView}
        exitingView={reducedMotion ? null : exitingView}
        jobs={visibleJobs}
        totalJobCount={jobs.length}
        emptyMessage={!savedOnly && hiddenCompanies.length ? `${emptyMessage} Some companies are hidden. Open Show hidden companies above to restore them.` : emptyMessage}
        savedJobIds={savedJobIds}
        expandedJobId={expandedJobId}
        onToggleSaved={toggleSavedJob}
        onHideCompany={savedOnly ? undefined : (name) => { if (updateHiddenCompany(name, true)) { setLastHidden(name); resetPage(); } }}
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
      {savedOnly ? <UnavailableSavedJobs jobs={unavailableSaved} onRemove={toggleSavedJob} /> : null}
    </>
  );
}
