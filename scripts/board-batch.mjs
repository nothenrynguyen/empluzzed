// Weekly board batch (ROADMAP C5): pick the next public Greenhouse, Lever,
// Ashby, SmartRecruiters, Workable and Oracle Recruiting Cloud boards that held feed rows already point to, check each one answers
// with open postings, and drop pinned boards that have been down for 14 days.
// Pinning makes the employer trusted, so the result is a branch for the owner
// to review and merge, never a direct change to main.
//
// Dependency-free so it runs and tests without `npm ci`.
// Usage: node scripts/board-batch.mjs [--size=50] [--dry-run]
import { appendFile, readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import { pathToFileURL } from "node:url";

// Raised from 25 on December 21, 2026 (owner-approved): 1,094 of the 1,500
// board slots were in use and held rows still pointed to hundreds more boards.
export const BATCH_SIZE = 50;
export const DOWN_DAYS = 14;
const MAX_PROBES = 150;
const DAY = 86_400_000;

// Rows held for these reasons are not about the employer, so a board behind
// them is no evidence that the board is missing from the refresh.
const UNRELATED_HOLD = /does not confidently match|marks this posting as closed/i;
// Agencies post other employers' roles; earlier batches left them out by hand.
const AGENCY = /staffing|recruit(?:ing|ment|ers)?\b|talent (?:solutions|partners)|placement|workforce solutions/i;
const AGENCY_KEY = /staffing|recruitingportal|recruitment|talentsolutions/i;
const UUID_KEY = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

const ORACLE_HOST = /^[a-z0-9-]+\.fa\.[a-z0-9]+\.oraclecloud\.com$/;

export function boardId(board) {
  if (board.provider === "oracle") {
    const [host, site] = board.key.split("/");
    return `oracle:${host}:${site.toLowerCase()}`;
  }
  return board.provider === "lever" ? `lever:api.lever.co:${board.key.toLowerCase()}` : `${board.provider}:${board.key.toLowerCase()}`;
}

export function boardEndpoint(board) {
  const key = encodeURIComponent(board.key);
  if (board.provider === "greenhouse") return `https://boards-api.greenhouse.io/v1/boards/${key}/jobs`;
  if (board.provider === "lever") return `https://api.lever.co/v0/postings/${key}?mode=json&limit=1000`;
  if (board.provider === "smartrecruiters") return `https://api.smartrecruiters.com/v1/companies/${key}/postings?limit=1`;
  if (board.provider === "workable") return `https://apply.workable.com/api/v1/widget/accounts/${key}`;
  if (board.provider === "oracle") {
    const [host, site] = board.key.split("/");
    return `https://${host}/hcmRestApi/resources/latest/recruitingCEJobRequisitions?onlyData=true&finder=findReqs;siteNumber=${encodeURIComponent(site)},limit=1,offset=0`;
  }
  return `https://api.ashbyhq.com/posting-api/job-board/${key}`;
}

/** Board behind a public application URL, matching discoverAtsBoard in lib/ats-boards.ts. EU Lever is left out: seeds can't express it. */
export function boardFromUrl(value) {
  let url;
  try { url = new URL(value); } catch { return null; }
  if (url.protocol !== "https:" && /smartrecruiters|workable|oraclecloud/i.test(url.hostname)) return null;
  if (url.hostname === "jobs.smartrecruiters.com") {
    const [key, posting, ...rest] = url.pathname.split("/").filter(Boolean);
    return key && !rest.length && /^\d+(?:-|$)/.test(posting ?? "") && /^[A-Za-z0-9][A-Za-z0-9_.-]*$/.test(key) ? { provider: "smartrecruiters", key } : null;
  }
  if (url.hostname === "apply.workable.com") {
    const match = url.pathname.match(/^\/([a-z0-9][a-z0-9-]{0,80})\/j\/[0-9a-z]{6,12}(?:\/(?:apply)?)?\/?$/i);
    return match && !["api", "j"].includes(match[1].toLowerCase()) ? { provider: "workable", key: match[1] } : null;
  }
  if (ORACLE_HOST.test(url.hostname)) {
    const match = url.pathname.match(/^\/hcmUI\/CandidateExperience\/[a-z]{2}(?:-[a-z]{2})?\/sites\/([A-Za-z0-9_-]{1,40})\/job\/[A-Za-z0-9_-]{1,40}\/?$/i);
    return match ? { provider: "oracle", key: `${url.hostname}/${match[1]}` } : null;
  }
  const [encoded] = url.pathname.split("/").filter(Boolean);
  if (!encoded || encoded === "embed") return null;
  let key;
  try { key = decodeURIComponent(encoded).trim(); } catch { return null; }
  if (!key) return null;
  if (/^(?:job-boards\.|boards\.)greenhouse\.io$/i.test(url.hostname)) return { provider: "greenhouse", key };
  if (/^jobs\.lever\.co$/i.test(url.hostname)) return { provider: "lever", key };
  if (url.hostname === "jobs.ashbyhq.com") return { provider: "ashby", key };
  return null;
}

export function findCandidateBoards({ held, redirects, refreshedIds, pinned, retired, unpinned }) {
  const skip = new Set([...refreshedIds, ...pinned.map(boardId), ...retired.map(board => board.id.toLowerCase()), ...unpinned.map(boardId)]);
  const byId = new Map();
  for (const row of held) {
    if (UNRELATED_HOLD.test(row.reason ?? "")) continue;
    const target = redirects[row.applyUrl]?.target ?? row.applyUrl;
    const board = boardFromUrl(target);
    if (!board) continue;
    const id = boardId(board);
    if (skip.has(id) || UUID_KEY.test(board.key) || AGENCY.test(row.company ?? "") || AGENCY_KEY.test(board.key)) continue;
    const entry = byId.get(id) ?? { ...board, id, heldRows: 0, names: new Map() };
    entry.heldRows += 1;
    entry.names.set(row.company, (entry.names.get(row.company) ?? 0) + 1);
    byId.set(id, entry);
  }
  return [...byId.values()].map(({ names, ...entry }) => ({
    ...entry,
    company: [...names].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))[0][0],
  })).sort((a, b) => b.heldRows - a.heldRows || a.id.localeCompare(b.id));
}

/** Pinned boards with no healthy fetch for DOWN_DAYS. A board never seen healthy counts from when it was pinned, or, for older seeds, needs the latest refresh to show it failing. */
export function downPinnedBoards({ pinned, boardHistory, boardRecords, now }) {
  const history = new Map((boardHistory?.boards ?? []).map(board => [boardId(board), board]));
  const failedNow = new Set((boardRecords ?? []).filter(record => record.status === "failed").map(record => record.id));
  return pinned.filter(seed => {
    const id = boardId(seed);
    if (!failedNow.has(id)) return false;
    const lastHealthyAt = history.get(id)?.lastHealthyAt;
    const since = lastHealthyAt ?? seed.pinnedAt ?? null;
    if (!since) return true;
    return now - new Date(since) >= DOWN_DAYS * DAY;
  }).map(seed => ({ ...seed, lastHealthyAt: history.get(boardId(seed))?.lastHealthyAt ?? null }));
}

function postingCount(provider, body) {
  if (provider === "lever") return Array.isArray(body) ? body.length : null;
  if (provider === "smartrecruiters") return typeof body?.totalFound === "number" ? body.totalFound : null;
  if (provider === "oracle") return typeof body?.items?.[0]?.TotalJobsCount === "number" ? body.items[0].TotalJobsCount : null;
  return Array.isArray(body?.jobs) ? body.jobs.length : null;
}

export async function probeBoard(board, fetchImpl = fetch) {
  try {
    const response = await fetchImpl(boardEndpoint(board), { headers: { accept: "application/json", "user-agent": "empluzzed-board-batch/0.1" }, signal: AbortSignal.timeout(12_000) });
    if (!response.ok) return { ok: false, reason: `HTTP ${response.status}` };
    const count = postingCount(board.provider, await response.json());
    if (count === null) return { ok: false, reason: "unexpected response" };
    if (count === 0) return { ok: false, reason: "no open postings" };
    return { ok: true, openRoles: count };
  } catch (error) {
    return { ok: false, reason: error instanceof Error ? error.message : String(error) };
  }
}

export async function selectBatch(candidates, { size = BATCH_SIZE, fetchImpl = fetch, concurrency = 6 } = {}) {
  const accepted = [], rejected = [];
  const queue = candidates.slice(0, MAX_PROBES);
  for (let index = 0; index < queue.length && accepted.length < size; index += concurrency) {
    const slice = queue.slice(index, index + concurrency);
    const results = await Promise.all(slice.map(board => probeBoard(board, fetchImpl)));
    slice.forEach((board, offset) => {
      const result = results[offset];
      if (result.ok && accepted.length < size) accepted.push({ ...board, openRoles: result.openRoles });
      else if (!result.ok) rejected.push({ id: board.id, company: board.company, reason: result.reason });
    });
  }
  return { accepted, rejected, remaining: Math.max(0, candidates.length - accepted.length - rejected.length) };
}

export function applyBatch({ pinned, unpinned, accepted, down, now }) {
  const date = now.toISOString().slice(0, 10);
  const downIds = new Set(down.map(boardId));
  const nextPinned = [
    ...pinned.filter(seed => !downIds.has(boardId(seed))),
    ...accepted.map(board => ({ provider: board.provider, key: board.key, company: board.company, pinnedAt: date })),
  ];
  const nextUnpinned = [...unpinned, ...down.map(seed => ({ provider: seed.provider, key: seed.key, company: seed.company, unpinnedAt: date,
    lastHealthyAt: seed.lastHealthyAt, reason: `No healthy fetch for ${DOWN_DAYS}+ days; unpinned by the weekly board batch.` }))];
  return { pinned: nextPinned, unpinned: nextUnpinned };
}

export function batchSummary({ accepted, rejected, down, remaining }) {
  const lines = [];
  lines.push(`Weekly board batch (ROADMAP C5). Merge to pin ${accepted.length} board${accepted.length === 1 ? "" : "s"}${down.length ? ` and unpin ${down.length} that stayed down for ${DOWN_DAYS}+ days` : ""}. Pinning is discovery plus employer trust, so skim the names: close this PR if one is an agency or not a real employer, or delete its line from \`data/pinned-boards.json\`.`);
  lines.push("");
  if (accepted.length) {
    lines.push("## New boards");
    lines.push("");
    lines.push("Each is a Greenhouse, Lever, Ashby, SmartRecruiters, Workable or Oracle Recruiting Cloud board that held feed rows already point to but the refresh does not read, and each answered with open postings when this batch ran.");
    lines.push("");
    for (const board of accepted) lines.push(`- ${board.company} (\`${board.id}\`): ${board.heldRows} held row${board.heldRows === 1 ? "" : "s"}, ${board.openRoles} open roles before screening`);
    lines.push("");
  }
  if (down.length) {
    lines.push("## Unpinned");
    lines.push("");
    for (const seed of down) lines.push(`- ${seed.company} (\`${boardId(seed)}\`): last healthy ${seed.lastHealthyAt ?? "never"}`);
    lines.push("");
  }
  if (rejected.length) lines.push(`Skipped ${rejected.length} board${rejected.length === 1 ? "" : "s"} that did not answer with open postings. ${remaining} candidates remain for later weeks.`);
  else lines.push(`${remaining} candidates remain for later weeks.`);
  lines.push("");
  lines.push("Every job still passes the same screening and evidence gates. Check the next refresh report for boards that fail.");
  return `${lines.join("\n")}\n`;
}

function argument(name) {
  const prefix = `--${name}=`;
  return process.argv.find(value => value.startsWith(prefix))?.slice(prefix.length);
}

async function readJson(file, fallback) {
  try { return JSON.parse(await readFile(file, "utf8")); }
  catch (error) { if (error.code === "ENOENT" && fallback !== undefined) return fallback; throw error; }
}

async function main() {
  const root = path.resolve(import.meta.dirname, "..");
  const data = name => path.join(root, "data", name);
  const now = new Date();
  const pinned = await readJson(data("pinned-boards.json"), []);
  const unpinned = await readJson(data("unpinned-boards.json"), []);
  const report = await readJson(data("refresh-report.json"), null);
  const down = downPinnedBoards({ pinned, boardHistory: await readJson(data("board-history.json"), { boards: [] }), boardRecords: report?.boards?.records, now });
  const candidates = findCandidateBoards({
    held: (await readJson(data("quarantine.json"), { jobs: [] })).jobs,
    redirects: await readJson(data("source-redirects.json"), {}),
    refreshedIds: (await readJson(data("company-boards.json"), [])).map(board => board.id.toLowerCase()),
    pinned, retired: await readJson(data("retired-boards.json"), []), unpinned,
  });
  const size = Number(argument("size") ?? BATCH_SIZE) || BATCH_SIZE;
  const batch = await selectBatch(candidates, { size });
  const summary = batchSummary({ ...batch, down });
  const changed = batch.accepted.length > 0 || down.length > 0;
  if (changed && !process.argv.includes("--dry-run")) {
    const next = applyBatch({ pinned, unpinned, accepted: batch.accepted, down, now });
    await writeFile(data("pinned-boards.json"), `${JSON.stringify(next.pinned, null, 2)}\n`);
    await writeFile(data("unpinned-boards.json"), `${JSON.stringify(next.unpinned, null, 2)}\n`);
  }
  await writeFile(argument("out") ?? path.join(root, ".cache/board-batch.md"), summary);
  if (process.env.GITHUB_OUTPUT) await appendFile(process.env.GITHUB_OUTPUT, `changed=${changed}\nadded=${batch.accepted.length}\nunpinned=${down.length}\n`);
  console.log(summary);
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) await main();
