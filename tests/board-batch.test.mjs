import { test } from "node:test";
import assert from "node:assert/strict";
import { applyBatch, batchSummary, boardFromUrl, downPinnedBoards, findCandidateBoards, selectBatch } from "../scripts/board-batch.mjs";
import { openBoardBatch } from "../scripts/board-batch-pr.mjs";

const now = new Date("2026-12-14T16:00:00Z");
const hold = "Employer identity has not been established through reviewed company evidence or a current official listing.";

test("application URLs map to the same board ids the refresh uses", () => {
  assert.deepEqual(boardFromUrl("https://job-boards.greenhouse.io/Acme/jobs/1"), { provider: "greenhouse", key: "Acme" });
  assert.deepEqual(boardFromUrl("https://jobs.lever.co/tkda/abc"), { provider: "lever", key: "tkda" });
  assert.deepEqual(boardFromUrl("https://jobs.ashbyhq.com/superhuman%20platform%20inc/x"), { provider: "ashby", key: "superhuman platform inc" });
  assert.equal(boardFromUrl("https://jobs.eu.lever.co/cirrus/abc"), null);
  assert.equal(boardFromUrl("https://jobs.ashbyhq.com/embed?x=1"), null);
  assert.equal(boardFromUrl("not a url"), null);
});

test("candidates come from held rows and skip refreshed, pinned, retired, unpinned, agency and role holds", () => {
  const held = [
    { company: "Acme", applyUrl: "https://go.vansh.nyc/1", reason: hold },
    { company: "Acme Inc", applyUrl: "https://go.vansh.nyc/2", reason: hold },
    { company: "Acme", applyUrl: "https://job-boards.greenhouse.io/acme/jobs/3", reason: hold },
    { company: "Beta", applyUrl: "https://jobs.lever.co/beta/1", reason: hold },
    { company: "Refreshed", applyUrl: "https://jobs.ashbyhq.com/refreshed/1", reason: hold },
    { company: "Pinned", applyUrl: "https://jobs.ashbyhq.com/Pinned/1", reason: hold },
    { company: "Old", applyUrl: "https://job-boards.greenhouse.io/old/jobs/1", reason: hold },
    { company: "Gone", applyUrl: "https://job-boards.greenhouse.io/gone/jobs/1", reason: hold },
    { company: "Acme Staffing", applyUrl: "https://job-boards.greenhouse.io/acmestaffing/jobs/1", reason: hold },
    { company: "mthree", applyUrl: "https://job-boards.greenhouse.io/mthreerecruitingportal/jobs/1", reason: hold },
    { company: "Role", applyUrl: "https://job-boards.greenhouse.io/role/jobs/1", reason: "The role does not confidently match a supported empluzzed category." },
    { company: "Uuid", applyUrl: "https://jobs.ashbyhq.com/0f8fad5b-d9cb-469f-a165-70867728950e/1", reason: hold },
  ];
  const redirects = { "https://go.vansh.nyc/1": { target: "https://job-boards.greenhouse.io/acme/jobs/1" }, "https://go.vansh.nyc/2": { target: "https://job-boards.greenhouse.io/acme/jobs/2" } };
  const candidates = findCandidateBoards({ held, redirects, refreshedIds: ["ashby:refreshed"], pinned: [{ provider: "ashby", key: "pinned", company: "Pinned" }],
    retired: [{ id: "greenhouse:old" }], unpinned: [{ provider: "greenhouse", key: "gone", company: "Gone" }] });
  assert.deepEqual(candidates.map(board => [board.id, board.company, board.heldRows]), [["greenhouse:acme", "Acme", 3], ["lever:api.lever.co:beta", "Beta", 1]]);
});

test("pinned boards down 14+ days are unpinned; recent or healthy ones stay", () => {
  const pinned = [
    { provider: "greenhouse", key: "dead", company: "Dead" },
    { provider: "greenhouse", key: "blip", company: "Blip" },
    { provider: "ashby", key: "new", company: "New", pinnedAt: "2026-12-10" },
    { provider: "ashby", key: "never", company: "Never" },
    { provider: "lever", key: "fine", company: "Fine" },
  ];
  const boardHistory = { boards: [
    { provider: "greenhouse", key: "dead", lastHealthyAt: "2026-11-20T00:00:00Z" },
    { provider: "greenhouse", key: "blip", lastHealthyAt: "2026-12-12T00:00:00Z" },
    { provider: "lever", key: "fine", lastHealthyAt: "2026-11-01T00:00:00Z" },
  ] };
  const boardRecords = ["greenhouse:dead", "greenhouse:blip", "ashby:new", "ashby:never"].map(id => ({ id, status: "failed" })).concat({ id: "lever:api.lever.co:fine", status: "ok" });
  assert.deepEqual(downPinnedBoards({ pinned, boardHistory, boardRecords, now }).map(seed => seed.key), ["dead", "never"]);
});

test("a batch keeps boards that answer with open postings, up to the size", async () => {
  const candidates = ["a", "b", "c", "d"].map(key => ({ provider: "greenhouse", key, id: `greenhouse:${key}`, company: key.toUpperCase(), heldRows: 1 }));
  const fetchImpl = async url => url.includes("/b/") ? { ok: false, status: 404 } : url.includes("/c/") ? { ok: true, status: 200, json: async () => ({ jobs: [] }) } : { ok: true, status: 200, json: async () => ({ jobs: [{}, {}] }) };
  const batch = await selectBatch(candidates, { size: 2, fetchImpl, concurrency: 1 });
  assert.deepEqual(batch.accepted.map(board => [board.key, board.openRoles]), [["a", 2], ["d", 2]]);
  assert.deepEqual(batch.rejected.map(board => [board.id, board.reason]), [["greenhouse:b", "HTTP 404"], ["greenhouse:c", "no open postings"]]);
  const lever = await selectBatch([{ provider: "lever", key: "l", id: "lever:api.lever.co:l", company: "L", heldRows: 1 }], { fetchImpl: async () => ({ ok: true, status: 200, json: async () => [{}] }) });
  assert.equal(lever.accepted[0].openRoles, 1);
});

test("applying a batch appends dated seeds and records unpinned boards", () => {
  const pinned = [{ provider: "greenhouse", key: "dead", company: "Dead" }, { provider: "lever", key: "keep", company: "Keep" }];
  const result = applyBatch({ pinned, unpinned: [], accepted: [{ provider: "ashby", key: "New", company: "New", id: "ashby:new", heldRows: 2, openRoles: 5 }],
    down: [{ ...pinned[0], lastHealthyAt: "2026-11-20T00:00:00Z" }], now });
  assert.deepEqual(result.pinned, [{ provider: "lever", key: "keep", company: "Keep" }, { provider: "ashby", key: "New", company: "New", pinnedAt: "2026-12-14" }]);
  assert.equal(result.unpinned[0].key, "dead");
  assert.equal(result.unpinned[0].unpinnedAt, "2026-12-14");
  const summary = batchSummary({ accepted: [{ id: "ashby:new", company: "New", heldRows: 2, openRoles: 5 }], rejected: [], down: [{ provider: "greenhouse", key: "dead", company: "Dead", lastHealthyAt: null }], remaining: 7 });
  assert.match(summary, /pin 1 board and unpin 1/);
  assert.match(summary, /New \(`ashby:new`\): 2 held rows, 5 open roles/);
  assert.match(summary, /7 candidates remain/);
});

function fakeGithub({ pulls = [], createError = null } = {}) {
  const calls = [], issues = [];
  const github = {
    paginate: async (method) => method === "pulls" ? pulls : issues,
    rest: {
      pulls: { list: "pulls", create: async data => { calls.push(["pr", data]); if (createError) throw createError; return { data: { number: 90 } }; },
        update: async data => calls.push(["close", data]) },
      issues: { listForRepo: "issues", create: async data => { calls.push(["issue", data]); issues.push({ number: 5, ...data }); }, update: async data => calls.push(["issue-update", data]) },
    },
  };
  return { github, calls };
}
const context = { repo: { owner: "o", repo: "r" }, serverUrl: "https://github.com", runId: 1 };

test("a new batch opens a pull request and closes last week's unmerged one", async () => {
  const { github, calls } = fakeGithub({ pulls: [{ number: 80, head: { ref: "board-batch/2026-12-07" } }, { number: 81, head: { ref: "claude/x" } }] });
  const result = await openBoardBatch({ github, context, branch: "board-batch/2026-12-14", title: "t", body: "b" });
  assert.deepEqual(result, { pull: 90, fallback: null, closed: [80] });
  assert.deepEqual(calls.map(([kind]) => kind), ["pr", "close"]);
});

test("without permission to open pull requests, one issue links to the ready branch", async () => {
  const { github, calls } = fakeGithub({ createError: Object.assign(new Error("not permitted"), { status: 403 }) });
  const result = await openBoardBatch({ github, context, branch: "board-batch/2026-12-14", title: "Weekly board batch: pin 2", body: "list" });
  assert.equal(result.fallback, "issue");
  const issue = calls.find(([kind]) => kind === "issue")[1];
  assert.match(issue.body, /compare\/main\.\.\.board-batch\/2026-12-14\?expand=1/);
  assert.match(issue.body, /list/);
});
