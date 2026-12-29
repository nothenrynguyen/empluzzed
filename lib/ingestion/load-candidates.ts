import { parseEngineJobs } from "./engine-source";
import { workdayDirectCollectionEnabled, WORKDAY_DISABLED_MESSAGE } from "./workday-direct";
import { parseCyberSource } from "./cyber-source";
import { loadReviewedUsaJobs } from "./usajobs";
import { readFile, writeFile, rename } from "node:fs/promises";
import { enrichReviewedCareerPages, type CareerPageState } from "./reviewed-career-pages";
import { enrichEmployerMirrors, type MirrorState } from "./employer-mirrors";
import { enrichPublicCareerIndex, publicIndexEvidenceAt, publicIndexRecoveryRows, type PublicIndexState } from "./public-career-index";
import { resolveSourceRedirects, applyVerifiedRedirects, reviewedBoardCompanies, sourceRedirectBudget, type RedirectState } from "./source-redirects";
import path from "node:path";
import { createAtsBoard, discoverAtsBoard, fetchAtsBoard, isEarlyCareerTitle, PAGED_ATS_PROVIDERS, type AtsBoardSeed } from "../ats-boards";
import { applyMicrosoftCareersPosting, fetchMicrosoftCareersPosting, parseMicrosoftCareersJobUrl } from "../microsoft-careers";
import { applySmartRecruitersPosting, fetchSmartRecruitersPosting, parseSmartRecruitersJobUrl } from "../smartrecruiters";
import type { JobSource } from "../source-catalog";
import { canonicalizeUrl, inferTerm, inferWorkMode, jobIdentity, opportunityIdentity, type CandidateJob } from "../source-normalization";
import { keryxDataUrl, parseApplyGuySource, parseKeryxSource, parseMarkdownSource, sourceAllowsAtsExpansion } from "../source-parsers";
import { createWorkdayBoard, fetchWorkdayBoard, type WorkdayBoardSeed } from "../workday";
import { inBatches } from "./concurrency";
import { partitionSourceReviewHolds, sourceReviewHoldIdentity } from "./source-review-holds";
import { selectRefreshBoards, MAX_REFRESH_BOARDS, MAX_RETAINED_BOARDS, type BoardHistory } from "./board-history";
import type { PublicJob } from "../jobs";
import type { BoardRefreshDiagnostic, CandidateLoadResult, SourceRefreshDiagnostic } from "./types";
import { assertSourcePermissions } from "./source-permissions";
import { loadEmployerRecovery, type RecoverySeed, type RecoveryState } from "./employer-recovery";
import { recordWorkdayAttempt, runWorkdayCanaryPlan, workdayCooldown, type WorkdaySchedule } from "./workday-schedule";
import type { HealthOutcome } from "./source-health";
import { currentWorkdayEvidence } from "./workday-continuity";
import { createWorkdayRequestGate } from "./workday-request-gate";
import { workdayDailyPolicy, WORKDAY_DAILY_SOURCE, type WorkdayDaily } from "./workday-daily";

type TimedResult<T> =
  | { status: "fulfilled"; value: T; durationMs: number }
  | { status: "rejected"; reason: unknown; durationMs: number };

// Pause between Workday fan-out batches. Tests may shorten it; production keeps the default.
const workdayBatchPauseMs = Number(process.env.WORKDAY_BATCH_PAUSE_MS ?? 3_000);

async function runTimed<T>(task: () => Promise<T>): Promise<TimedResult<T>> {
  const startedAt = Date.now();
  try {
    return { status: "fulfilled", value: await task(), durationMs: Date.now() - startedAt };
  } catch (reason) {
    return { status: "rejected", reason, durationMs: Date.now() - startedAt };
  }
}

function errorMessage(reason: unknown): string {
  return reason instanceof Error ? reason.message : "Unknown provider error";
}

// Pauses before each repeat of a failed feed request. Tests may shorten them; production keeps the default.
const feedRetryPauses = () => (process.env.FEED_RETRY_PAUSES_MS ?? "3000,12000").split(",").map(Number);

/**
 * Feeds are read once an hour from GitHub, which sometimes answers 503 for a
 * few seconds. Without a repeat, that marks the feed failed for the whole hour
 * and moves its jobs to awaiting verification. Timeouts, network errors and 5xx
 * answers are repeated twice; every other answer (404, 403, 429) is final.
 */
async function fetchText(url: string): Promise<string> {
  const pauses = feedRetryPauses();
  for (let attempt = 0; ; attempt++) {
    try {
      const response = await fetch(url, {
        headers: { "user-agent": "empluzzed/0.5" },
        signal: AbortSignal.timeout(15_000),
      });
      if (!response.ok) throw new Error(`${response.status} ${response.statusText}`);
      return await response.text();
    } catch (error) {
      if (attempt >= pauses.length || !/timeout|aborted|fetch failed|terminated|^5\d\d\b/i.test(errorMessage(error))) throw error;
      await new Promise(resolve => setTimeout(resolve, pauses[attempt]));
    }
  }
}

function engineCandidate(job: ReturnType<typeof parseEngineJobs>[number], source: JobSource): CandidateJob | null {
  const url = canonicalizeUrl(job.url);
  if (!url || !job.posted_at) return null;
  return {
    company: job.company,
    title: job.title,
    term: job.season || inferTerm(job.title),
    location: job.location || "Location not stated",
    workMode: job.remote ? "remote" : inferWorkMode(`${job.title} ${job.location}`),
    postedAt: new Date(job.posted_at).toISOString(),
    postedAtSource: job.posted_at_source,
    applyUrl: url,
    category: job.category || "Internship",
    salary: job.salary ?? null,
    source: source.name,
    h1bApprovals: job.h1b_approvals ?? null,
    rawText: `${job.title} ${job.location} ${job.sponsorship ?? ""} ${(job.skills ?? []).join(" ")}`,
  };
}

export async function loadCandidates(root: string, sources: JobSource[], previousJobs: PublicJob[] = []): Promise<CandidateLoadResult> {
  sources = sources.filter(source => source.active);
  // Real refreshes enforce the recorded permissions before any source requests.
  const licenses = await readFile(path.join(root, "data/source-licenses.json"), "utf8")
    .then(value => JSON.parse(value) as { repositories: import("./source-permissions").PermissionReview[] });
  assertSourcePermissions(sources, licenses.repositories);
  const health: CandidateLoadResult["health"] = [];
  const sourceDiagnostics: SourceRefreshDiagnostic[] = [];
  const candidates: CandidateJob[] = [];
  const preScreened: NonNullable<CandidateLoadResult["preScreened"]> = [];
  const previousIdentities = new Set(previousJobs.map(job => jobIdentity(job.applyUrl)));

  for (const source of sources.filter((candidate) => candidate.kind === "engine_json")) {
    const result = await runTimed(async () => {
      const jobs = parseEngineJobs(await fetchText(source.url));
      return { rows: jobs.length, candidates: jobs.map(job => engineCandidate(job, source)).filter((job): job is CandidateJob => Boolean(job)) };
    });
    if (result.status === "fulfilled") {
      candidates.push(...result.value.candidates);
      health.push({ name: source.name, status: "ok", rows: result.value.rows });
      sourceDiagnostics.push({ name: source.name, kind: source.kind, status: "ok", rows: result.value.rows, durationMs: result.durationMs, requestCount: 1 });
    } else {
      health.push({ name: source.name, status: "failed", rows: 0 });
      sourceDiagnostics.push({ name: source.name, kind: source.kind, status: "failed", rows: 0, durationMs: result.durationMs, requestCount: 1, message: errorMessage(result.reason) });
    }
  }

  for (const source of sources.filter((candidate) => candidate.kind === "applyguy_json" || candidate.kind === "cyber_json")) {
    const result = await runTimed(async () => {
      const text = await fetchText(source.url);
      return source.kind === "cyber_json" ? parseCyberSource(text, source.name) : parseApplyGuySource(text, source.name, source.categories);
    });
    if (result.status === "fulfilled") {
      candidates.push(...result.value);
      health.push({ name: source.name, status: "ok", rows: result.value.length });
      sourceDiagnostics.push({ name: source.name, kind: source.kind, status: "ok", rows: result.value.length, durationMs: result.durationMs, requestCount: 1 });
    } else {
      health.push({ name: source.name, status: "failed", rows: 0 });
      sourceDiagnostics.push({ name: source.name, kind: source.kind, status: "failed", rows: 0, durationMs: result.durationMs, requestCount: 1, message: errorMessage(result.reason) });
    }
  }

  const markdownSources = sources.filter((source) => source.kind === "markdown" || source.kind === "keryx_markdown");
  // Every Keryx collection comes from the same data file, so request it once.
  const keryxFiles = new Map<string, Promise<string>>();
  const keryxFile = (url: string) => {
    const dataUrl = keryxDataUrl(url);
    if (!keryxFiles.has(dataUrl)) keryxFiles.set(dataUrl, fetchText(dataUrl));
    return keryxFiles.get(dataUrl)!;
  };
  const markdownResults = await Promise.all(markdownSources.map((source) => runTimed(async () => {
    const rows = source.kind === "keryx_markdown" ? parseKeryxSource(await keryxFile(source.url), source.name)
      : parseMarkdownSource(await fetchText(source.url), source.name);
    return source.directEarlyCareerOnly ? rows.filter(candidate => {
      const url = new URL(candidate.applyUrl);
      const direct = discoverAtsBoard(candidate.applyUrl, candidate.company, source.name)
        || /^[a-z0-9-]+\.wd\d+\.myworkdayjobs\.com$/i.test(url.hostname)
        || parseSmartRecruitersJobUrl(candidate.applyUrl);
      return url.protocol === "https:" && !url.username && !url.password && direct && isEarlyCareerTitle(candidate.title);
    }).map(candidate => ({...candidate,
      // A discovery table's season is not employment-type evidence. Some summer
      // tables include junior full-time roles alongside actual internships.
      category: /\bintern(?:ship)?\b|\bco-?op\b/i.test(candidate.title) ? "Internship" : "New grad",
      term: inferTerm(candidate.title),
    })) : rows;
  })));
  markdownResults.forEach((result, index) => {
    const source = markdownSources[index];
    if (result.status === "fulfilled") {
      candidates.push(...result.value);
      health.push({ name: source.name, status: "ok", rows: result.value.length });
      sourceDiagnostics.push({ name: source.name, kind: source.kind, status: "ok", rows: result.value.length, durationMs: result.durationMs, requestCount: 1 });
    } else {
      health.push({ name: source.name, status: "failed", rows: 0 });
      sourceDiagnostics.push({ name: source.name, kind: source.kind, status: "failed", rows: 0, durationMs: result.durationMs, requestCount: 1, message: errorMessage(result.reason) });
    }
  });

  // With every feed down there is nothing to compare the board against. Keep
  // the published snapshot and let the next slot retry, instead of moving
  // hundreds of live jobs to awaiting verification.
  if (sourceDiagnostics.length > 1 && sourceDiagnostics.every(row => row.status === "failed"))
    throw new Error(`All ${sourceDiagnostics.length} job feeds failed (${[...new Set(sourceDiagnostics.map(row => row.message))].join("; ")}). Keeping the published snapshot.`);

  const federal = await loadReviewedUsaJobs();
  if (federal) {
    candidates.push(...federal.candidates);
    for (const held of federal.holds) {
      if (!held.url) continue;
      const outcome = held.reason === "unpaid" ? "employer" : ["seniority", "unverified-role-category"].includes(held.reason) ? "role" : ["not-accepting-applications", "closed-or-closing-today"].includes(held.reason) ? "closed" : "pendingVerification";
      preScreened.push({ url: held.url, outcome });
    }
    health.push({ name: "USAJOBS selective review", status: federal.failed ? "failed" : "ok", rows: federal.discovered });
    sourceDiagnostics.push({ name: "USAJOBS selective review", kind: "usajobs", status: federal.failed ? "failed" : "ok", rows: federal.candidates.length, durationMs: federal.durationMs, requestCount: federal.requests, message: JSON.stringify({ accepted: federal.candidates.length, holds: federal.holds, discovered: federal.discovered, searchRequests: federal.searchRequests, detailRequests: federal.detailRequests, truncated: federal.truncated, searches: federal.searches }) });
  }

  // Committed once a day by the Workday daily file workflow; read from disk, no request.
  const daily = await readFile(path.join(root, "data/workday-daily.json"), "utf8").then(value => JSON.parse(value) as WorkdayDaily)
    .catch((error: NodeJS.ErrnoException) => { if (error.code === "ENOENT") return null; throw error; });
  const workdayDaily = workdayDailyPolicy(daily, new Date());
  if (daily) {
    candidates.push(...workdayDaily.candidates);
    const status = workdayDaily.fresh ? "ok" as const : "failed" as const;
    health.push({ name: WORKDAY_DAILY_SOURCE, status, rows: workdayDaily.candidates.length });
    sourceDiagnostics.push({ name: WORKDAY_DAILY_SOURCE, kind: "workday_daily", status, rows: workdayDaily.candidates.length, durationMs: 0, requestCount: 0,
      message: workdayDaily.fresh ? `Daily file from ${daily.datasetAt}.` : `Daily file from ${daily.datasetAt} is too old to use.` });
  }

  const boards = new Map<string, NonNullable<ReturnType<typeof discoverAtsBoard>>>();
  const careerStatePath=path.join(root,"data/reviewed-career-pages.json");
  const careerState: CareerPageState=await readFile(careerStatePath,"utf8").then(value=>JSON.parse(value))
    .catch((error:NodeJS.ErrnoException)=>{if(error.code==="ENOENT")return {};throw error;});
  const careerHolds=new Set(sources.flatMap(source=>source.reviewHolds??[]).map(hold=>sourceReviewHoldIdentity(hold.url)).filter((id):id is string=>!!id));
  const reviewedCareers=await enrichReviewedCareerPages(candidates,careerState,new Date(),fetch,careerHolds);
  console.log("Career-page queue:", JSON.stringify(reviewedCareers.queue));
  candidates.splice(0,candidates.length,...reviewedCareers.candidates);
  await writeFile(`${careerStatePath}.tmp`,`${JSON.stringify(reviewedCareers.state,null,2)}\n`);
  await rename(`${careerStatePath}.tmp`,careerStatePath);
  const mirrorPath = path.join(root, "data/employer-mirror-observations.json");
  const mirrorState: MirrorState = await readFile(mirrorPath, "utf8").then(value => JSON.parse(value))
    .catch((error: NodeJS.ErrnoException) => { if (error.code === "ENOENT") return {}; throw error; });
  const mirrors = await enrichEmployerMirrors(candidates, mirrorState, new Date(), fetch, careerHolds);
  candidates.splice(0, candidates.length, ...mirrors.candidates);
  await writeFile(`${mirrorPath}.tmp`, `${JSON.stringify(mirrors.state, null, 2)}\n`);
  await rename(`${mirrorPath}.tmp`, mirrorPath);
  const indexPath = path.join(root,"data/public-career-index.json");
  const indexState: PublicIndexState = await readFile(indexPath,"utf8").then(value=>JSON.parse(value))
    .catch((error:NodeJS.ErrnoException)=>{if(error.code==="ENOENT")return {postings:{}};throw error;});
  const recoverySeeds = await readFile(path.join(root, "data/employer-recovery-targets.json"), "utf8").then(value => JSON.parse(value) as RecoverySeed[]).catch((error: NodeJS.ErrnoException) => {if (error.code === "ENOENT") return []; throw error;});
  const recoveryRows=publicIndexRecoveryRows(previousJobs,candidates,new Set(sources.map(source=>source.name)),recoverySeeds);
  const originalCandidateCount=candidates.length;
  const publicIndex = await enrichPublicCareerIndex([...candidates,...recoveryRows],indexState,new Date(),fetch,careerHolds);
  const recoveredIndexRows=publicIndex.candidates.slice(originalCandidateCount).filter(row=>!!publicIndexEvidenceAt(row));
  candidates.splice(0,candidates.length,...publicIndex.candidates.slice(0,originalCandidateCount),...recoveredIndexRows);
  await writeFile(`${indexPath}.tmp`,`${JSON.stringify(publicIndex.state,null,2)}\n`);
  await rename(`${indexPath}.tmp`,indexPath);
  const redirectsPath=path.join(root,"data/source-redirects.json");
  const redirectState: RedirectState=await readFile(redirectsPath,"utf8").then(value=>JSON.parse(value))
    .catch((error:NodeJS.ErrnoException)=>{if(error.code==="ENOENT")return {};throw error;});
  const allowedRedirectSources=new Set(sources.filter(source=>source.repository.startsWith("vanshb03/")
    &&sourceAllowsAtsExpansion(source.name,sources)).map(source=>source.name));
  const dreamworkRedirectSources=new Set(sources.filter(source=>source.repository.startsWith("dreamworkhq/")).map(source=>source.name));
  const reviewedBoardHistory=await readFile(path.join(root,"data/board-history.json"),"utf8")
    .then(value=>(JSON.parse(value) as BoardHistory).boards.map(board=>({company:board.company,lastHealthyAt:board.lastHealthyAt??null})))
    .catch((error:NodeJS.ErrnoException)=>{if(error.code==="ENOENT")return [];throw error;});
  const reviewedPinned=await readFile(path.join(root,"data/pinned-boards.json"),"utf8")
    .then(value=>JSON.parse(value) as AtsBoardSeed[]).catch(()=>[] as AtsBoardSeed[]);
  const redirects=await resolveSourceRedirects(candidates,redirectState,allowedRedirectSources,new Date(),fetch,careerHolds,
    new Set(previousJobs.map(job=>jobIdentity(job.applyUrl)).filter((id):id is string=>!!id)),sourceRedirectBudget(),dreamworkRedirectSources,
    reviewedBoardCompanies([...reviewedBoardHistory,...reviewedPinned]));
  console.log("Source redirects:",JSON.stringify({budget:redirects.budget,requests:redirects.requests,resolved:redirects.resolved,prioritized:redirects.prioritized,throttled:redirects.throttled,unsupportedRows:redirects.unsupportedRows,publishedChecked:redirects.publishedChecked,directLinks:redirects.originals.size}));
  await writeFile(`${redirectsPath}.tmp`,`${JSON.stringify(redirects.state,null,2)}\n`);
  await rename(`${redirectsPath}.tmp`,redirectsPath);
  for (const candidate of [...candidates,...redirects.discovered]) {
    if (!sourceAllowsAtsExpansion(candidate.source, sources)) continue;
    const board = discoverAtsBoard(candidate.applyUrl, candidate.company, candidate.source);
    if (board && !boards.has(board.id)) boards.set(board.id, board);
  }
  const pinnedSeeds = await readFile(path.join(root, "data/pinned-boards.json"), "utf8")
    .then((value) => JSON.parse(value) as AtsBoardSeed[])
    .catch(() => []);
  for (const seed of pinnedSeeds) {
    const board = createAtsBoard(seed);
    boards.set(board.id, board);
  }

  const history = await readFile(path.join(root, "data/board-history.json"), "utf8")
    .then(value => JSON.parse(value) as BoardHistory)
    .catch((error: NodeJS.ErrnoException) => { if (error.code === "ENOENT") return { version: 1 as const, boards: [] }; throw error; });
  const retired = await readFile(path.join(root, "data/retired-boards.json"), "utf8")
    .then(value => JSON.parse(value) as Array<{id: string}>).catch((error: NodeJS.ErrnoException) => {if (error.code === "ENOENT") return []; throw error;});
  const retiredBoardIds = new Set(retired.map(board => board.id));
  const selection = selectRefreshBoards(boards.values(), history, previousJobs, new Date(), retiredBoardIds);
  const boardList = selection.boards;
  // Paged providers (SmartRecruiters, Workable, Oracle) match feed URLs by
  // native posting ID, so give each board the exact URLs that point to it.
  const aliasUrls = new Map<string, Set<string>>();
  for (const row of [...candidates, ...redirects.discovered, ...previousJobs]) {
    const board = discoverAtsBoard(row.applyUrl, row.company, "Alias");
    if (board && PAGED_ATS_PROVIDERS.has(board.provider)) aliasUrls.set(board.id, (aliasUrls.get(board.id) ?? new Set()).add(row.applyUrl));
  }
  for (const board of boardList) if (aliasUrls.has(board.id)) board.aliasUrls = [...aliasUrls.get(board.id)!];
  const settledBoardFetches = await inBatches(boardList, 12, (board) => runTimed(() => fetchAtsBoard(board)));
  const boardFetches = settledBoardFetches.map((result) => result.status === "fulfilled" ? result.value : ({ status: "rejected", reason: result.reason, durationMs: 0 } as const));
  // Retry transient failures once, after the main pass, with lower concurrency.
  // Missing boards and rate limits remain visible without repeated requests.
  const retryIndexes = boardFetches.flatMap((result, index) => result.status === "rejected" && /timeout|aborted|fetch failed|^5\d\d\b/i.test(errorMessage(result.reason)) ? [index] : []);
  const retried = await inBatches(retryIndexes, 4, async index => ({ index, result: await runTimed(() => fetchAtsBoard(boardList[index])) }));
  const retryCounts = new Set<number>();
  for (const retry of retried) {
    if (retry.status !== "fulfilled") continue;
    const { index, result } = retry.value;
    retryCounts.add(index);
    boardFetches[index] = { ...result, durationMs: result.durationMs + boardFetches[index].durationMs };
  }
  const boardResults = new Map<string, Awaited<ReturnType<typeof fetchAtsBoard>>>();
  const boardRegistry: BoardRefreshDiagnostic[] = boardFetches.map((result, index) => {
    const board = boardList[index];
    if (result.status === "fulfilled") {
      boardResults.set(board.id, result.value);
      candidates.push(...result.value.jobs);
      for (const url of result.value.ineligibleUrls ?? []) {
        if (previousIdentities.has(jobIdentity(url))) preScreened.push({ url, outcome: "role" });
      }
      const incomplete = (result.value.unverifiedIdentities?.size ?? 0) - (result.value.unlistedAliases ?? 0);
      return { id: board.id, provider: board.provider, key: board.key, company: board.company, status: "ok", rows: result.value.liveIdentities.size, retryRequests: retryCounts.has(index) ? 1 : 0, durationMs: result.durationMs,
        ...(incomplete || result.value.incomplete ? {outcome: "partial" as const, message: [incomplete ? `${incomplete} posting(s) have incomplete titles and remain unverified.` : "", result.value.incomplete ?? ""].filter(Boolean).join(" ")} : {}) };
    }
    return { id: board.id, provider: board.provider, key: board.key, company: board.company, status: "failed", rows: 0, retryRequests: retryCounts.has(index) ? 1 : 0, durationMs: result.durationMs, message: errorMessage(result.reason) };
  });

  const verifiedRedirects=applyVerifiedRedirects(candidates,redirects.targets,boardResults);
  candidates.splice(0,candidates.length,...verifiedRedirects.candidates);
  const workdaySeeds = await readFile(path.join(root, "data/workday-boards.json"), "utf8")
    .then((value) => JSON.parse(value) as WorkdayBoardSeed[])
    .catch(() => []);
  const workdayBoards = workdaySeeds.map(createWorkdayBoard);
  const workdaySchedule: WorkdaySchedule = await readFile(path.join(root, "data/workday-schedule.json"), "utf8")
    .then(value => JSON.parse(value)).catch((error: NodeJS.ErrnoException) => { if (error.code === "ENOENT") return {}; throw error; });
  const cooldowns = new Map(workdayBoards.flatMap(board => {
    const entry = workdayCooldown(workdaySchedule, board.host, new Date());
    return entry ? [[board.id, entry] as const] : [];
  }));
  // Canary-first: probe one due host, fan out in small spaced batches only if
  // Workday accepts it, and stop every remaining request on 401, 403 or 429.
  const workdayEnabled = workdayDirectCollectionEnabled();
  const dueWorkdayBoards = workdayEnabled ? workdayBoards.filter(board => !cooldowns.has(board.id)) : [];
  const workdayPlan = await runWorkdayCanaryPlan(dueWorkdayBoards, {
    hostOf: board => board.host,
    state: workdaySchedule,
    task: board => runTimed(() => fetchWorkdayBoard(board)),
    paused: attempt => attempt.status === "fulfilled" && (attempt.value.status === "fulfilled"
      ? !!attempt.value.value.diagnostics.accessDenied
      : /^(401|403|429)\b/.test(errorMessage(attempt.value.reason))),
    pauseMs: workdayBatchPauseMs,
  });
  // Disabled also pauses every other Workday request in this run (posting
  // checks and employer link recovery) through the shared request gate.
  const workdayPaused = !workdayEnabled || workdayPlan.stopped !== null;
  const deferredWorkday = new Set<string>();
  const plannedWorkday = new Map(dueWorkdayBoards.map((board, index) => [board.id, workdayPlan.results[index]] as const));
  const workdayChecks: import("./workday-continuity").WorkdayCheck[] = [];
  const workdayPostings: CandidateJob[] = [];
  const workdayFetches = workdayBoards.map(board => {
    if (!workdayEnabled) return { status: "rejected", reason: new Error(WORKDAY_DISABLED_MESSAGE), durationMs: 0 } as const;
    const cooldown = cooldowns.get(board.id);
    if (cooldown) return { status: "rejected", reason: new Error(`Cooldown until ${cooldown.nextAttemptAt}: ${cooldown.reason}`), durationMs: 0 } as const;
    const planned = plannedWorkday.get(board.id)!;
    if (planned.status === "fulfilled") return planned.value;
    if (planned.status === "deferred") deferredWorkday.add(board.id);
    return { status: "rejected", reason: new Error(planned.status === "deferred" ? planned.reason : errorMessage(planned.reason)), durationMs: 0 } as const;
  });
  workdayFetches.forEach((result, index) => {
    const board = workdayBoards[index];
    if (result.status === "fulfilled") {
      const status = result.value.diagnostics.detailRequests > 0 && result.value.diagnostics.detailFailures === result.value.diagnostics.detailRequests ? "failed" as const : "ok" as const;
      const sourceStatus = result.value.diagnostics.detailFailures > 0 || result.value.checks.some(check => check.status === "unknown") ? "failed" as const : "ok" as const;
      const outcome: HealthOutcome = result.value.diagnostics.accessDenied === 429 ? "rate_limited"
        : result.value.diagnostics.accessDenied || status === "failed" ? "unavailable" : sourceStatus === "failed" ? "partial" : "healthy";
      const message = JSON.stringify({ failureReasons: result.value.diagnostics.failureReasons, unknownChecks: result.value.checks.filter(check => check.status === "unknown").length });
      recordWorkdayAttempt(workdaySchedule, board.host, outcome, new Date(), result.value.diagnostics.accessDenied ? `${result.value.diagnostics.accessDenied} Workday access paused` : message, result.value.diagnostics.retryAfterMs);
      candidates.push(...result.value.jobs);
      workdayChecks.push(...result.value.checks);
      workdayPostings.push(...result.value.jobs);
      health.push({ name: `Workday: ${board.company}`, status: sourceStatus, outcome, rows: result.value.searchedPostings });
      sourceDiagnostics.push({
        name: `Workday: ${board.company}`,
        kind: "workday",
        status: sourceStatus,
        rows: result.value.searchedPostings,
        durationMs: result.value.diagnostics.durationMs,
        requestCount: result.value.diagnostics.requestCount,
        outcome, message, detailFailures: result.value.diagnostics.detailFailures, detailRequests: result.value.diagnostics.detailRequests,
      });
      boardRegistry.push({
        id: `workday:${board.host}:${board.site.toLowerCase()}`,
        provider: "workday",
        key: `${board.tenant}/${board.site}`,
        company: board.company,
        status,
        rows: result.value.liveIdentities.size,
        searchedRows: result.value.searchedPostings,
        listRequests: result.value.diagnostics.listRequests,
        detailRequests: result.value.diagnostics.detailRequests,
        detailFailures: result.value.diagnostics.detailFailures,
        retryRequests: result.value.diagnostics.retryRequests,
        durationMs: result.value.diagnostics.durationMs,
        requestCount: result.value.diagnostics.requestCount,
        outcome, message,
      });
    } else {
      const message = errorMessage(result.reason);
      const outcome: HealthOutcome = !workdayEnabled ? "disabled" : cooldowns.has(board.id) || deferredWorkday.has(board.id) ? "cooldown" : /^429\b/.test(message) ? "rate_limited" : "unavailable";
      if (workdayEnabled) recordWorkdayAttempt(workdaySchedule, board.host, outcome, new Date(), message,
        (result.reason as { retryAfterMs?: number })?.retryAfterMs);
      health.push({ name: `Workday: ${board.company}`, status: "failed", outcome, rows: 0 });
      const requestCount = (result.reason as { requestCount?: number })?.requestCount ?? 0;
      sourceDiagnostics.push({ name: `Workday: ${board.company}`, kind: "workday", status: "failed", outcome, rows: 0, durationMs: result.durationMs, requestCount, message });
      boardRegistry.push({ id: `workday:${board.host}:${board.site.toLowerCase()}`, provider: "workday", key: `${board.tenant}/${board.site}`, company: board.company, status: "failed", outcome, rows: 0, durationMs: result.durationMs, requestCount, message });
    }
  });

  // Jobs that left the daily file twice in a row are closed, whichever feed still lists them.
  for (const url of new Set([...candidates, ...previousJobs].filter(job => workdayDaily.isClosed(job)).map(job => job.applyUrl))) {
    workdayChecks.push({ url, status: "closed" });
  }

  const savedRecovery = await readFile(path.join(root, "data/employer-recovery-state.json"), "utf8").then(value => JSON.parse(value) as RecoveryState).catch((error: NodeJS.ErrnoException) => {if (error.code === "ENOENT") return {}; throw error;});
  const workdayEvidence = currentWorkdayEvidence(workdayPostings, workdayChecks);
  const recoveryGate = createWorkdayRequestGate(workdaySchedule, fetch, () => new Date(), 150, { paused: workdayPaused });
  const recovery = await loadEmployerRecovery(recoverySeeds, savedRecovery, new Date(), recoveryGate.fetch, 500, {
    canRequest: recoveryGate.canRequest,
    previousJobs, seenUrls: candidates.map(job => job.applyUrl), workdayPostings, workdayChecks,
  });
  if (recoverySeeds.length) {
    candidates.push(...recovery.candidates);
    const outcome = recovery.candidates.length < recovery.targets ? "partial" as const : "healthy" as const;
    health.push({name: "Original employer link recovery", status: "ok", outcome, rows: recovery.candidates.length});
    sourceDiagnostics.push({name: "Original employer link recovery", kind: "employer_recovery", status: "ok", outcome, rows: recovery.candidates.length, requestCount: recovery.requests, durationMs: recovery.durationMs, message: JSON.stringify({targets: recovery.targets, live: recovery.candidates.length, unknown: recovery.unknown, unchecked: recovery.remaining, pausedHosts: recovery.pausedHosts, reusedCurrentPostings: recovery.reusedCurrentPostings})});
  }
  const smartRecruitersUrls = new Map<string, string>();
  for (const candidate of candidates) {
    const identity = opportunityIdentity(candidate.applyUrl);
    if (candidate.source !== "Employer recovery" && identity && parseSmartRecruitersJobUrl(candidate.applyUrl)) smartRecruitersUrls.set(identity, candidate.applyUrl);
  }
  const smartRecruitersEntries = [...smartRecruitersUrls];
  const smartRecruitersFetches = await inBatches(smartRecruitersEntries, 12, async ([identity, url]) => ({ identity, posting: await fetchSmartRecruitersPosting(url) }));
  const smartRecruitersPostings = new Map(smartRecruitersFetches.flatMap((result) => result.status === "fulfilled" && result.value.posting ? [[result.value.identity, result.value.posting] as const] : []));
  for (let index = 0; index < candidates.length; index += 1) {
    const identity = opportunityIdentity(candidates[index].applyUrl);
    const posting = identity ? smartRecruitersPostings.get(identity) : null;
    if (posting) candidates[index] = applySmartRecruitersPosting(candidates[index], posting);
  }

  const microsoftUrls = new Map<string, string>();
  for (const candidate of candidates) {
    const microsoftJob = parseMicrosoftCareersJobUrl(candidate.applyUrl);
    if (microsoftJob) microsoftUrls.set(microsoftJob.jobId, candidate.applyUrl);
  }
  const microsoftEntries = [...microsoftUrls];
  const microsoftFetches = await inBatches(microsoftEntries, 12, async ([jobId, url]) => ({ jobId, posting: await fetchMicrosoftCareersPosting(url) }));
  const microsoftPostings = new Map(microsoftFetches.flatMap((result) => result.status === "fulfilled" && result.value.posting ? [[result.value.jobId, result.value.posting] as const] : []));
  for (let index = 0; index < candidates.length; index += 1) {
    const microsoftJob = parseMicrosoftCareersJobUrl(candidates[index].applyUrl);
    const posting = microsoftJob ? microsoftPostings.get(microsoftJob.jobId) : null;
    if (posting) candidates[index] = applyMicrosoftCareersPosting(candidates[index], posting);
  }

  const reviewed = partitionSourceReviewHolds(candidates, sources.flatMap(source => source.reviewHolds ?? []));
  const eligibleCandidates = reviewed.accepted.filter(candidate => {
    const board = discoverAtsBoard(candidate.applyUrl, candidate.company, candidate.source);
    if (!board || !retiredBoardIds.has(board.id)) return true;
    preScreened.push({url: candidate.applyUrl, outcome: "closed"});
    return false;
  });
  preScreened.push(...reviewed.held.map(({ candidate }) => ({ url: candidate.applyUrl, outcome: "pendingVerification" as const })));
  for (const source of sources.filter(source => source.reviewHolds?.length)) {
    const diagnostic = sourceDiagnostics.find(record => record.name === source.name);
    if (diagnostic) diagnostic.message = JSON.stringify({ reviewHoldsConfigured: source.reviewHolds!.length, heldCandidateRowsAcrossSources: reviewed.held.length });
  }
  return {
    directApplyLinks: redirects.originals,
    reviewedCareerRequests: reviewedCareers.requests + mirrors.requests + publicIndex.requests + redirects.requests,
    reviewedCareerObservations: [...reviewedCareers.observations, ...mirrors.observations, ...publicIndex.observations],
    retiredBoardIds: [...retiredBoardIds],
    workdaySchedule,
    workdayPaused,
    workdayChecks,
    workdayEvidence,
    workdayDaily,
    recoveryState: recovery.state,
    boardHistory: selection.history,
    boardCoverage: { discovered: selection.discovered, retained: selection.retained,
      limits: { retained: MAX_RETAINED_BOARDS, total: MAX_REFRESH_BOARDS } },
    preScreened,
    candidates: eligibleCandidates,
    health,
    sourceDiagnostics,
    boardResults,
    boardRegistry,
    verificationDiagnostics: [
      {provider:"source_redirects",attempted:redirects.requests,verified:verifiedRedirects.enriched,requests:redirects.requests,reused:redirects.reused,
        redirects:{budget:redirects.budget,resolved:redirects.resolved,prioritized:redirects.prioritized,throttled:redirects.throttled,
          unsupportedRows:redirects.unsupportedRows,unsupported:redirects.unsupported}},
      {provider:"public_career_index",attempted:publicIndex.attempted,verified:publicIndex.verified,requests:publicIndex.requests,reused:publicIndex.reused,
        indexStatus:publicIndex.state.index?.status??"unused",indexed:publicIndex.state.index?.positions.length??0},
      {provider:"reviewed_career_pages",attempted:reviewedCareers.attempted,verified:reviewedCareers.verified,requests:reviewedCareers.requests,reused:reviewedCareers.reused,queue:reviewedCareers.queue},
      {provider:"employer_mirrors",attempted:mirrors.attempted,verified:mirrors.verified,requests:mirrors.requests,reused:mirrors.reused},
      { provider: "smartrecruiters", attempted: smartRecruitersEntries.length, verified: smartRecruitersPostings.size },
      { provider: "microsoft", attempted: microsoftEntries.length, verified: microsoftPostings.size },
    ],
    pinnedCompanies: [...pinnedSeeds.map((seed) => seed.company), ...workdaySeeds.map((seed) => seed.company)],
  };
}
