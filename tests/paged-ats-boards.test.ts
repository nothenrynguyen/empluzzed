import assert from "node:assert/strict";
import test from "node:test";
import { atsPostingReference, boardListsPosting, createAtsBoard, discoverAtsBoard, fetchAtsBoard, MAX_BOARD_PAGES } from "../lib/ats-boards";
import { selectRefreshBoards } from "../lib/ingestion/board-history";
import { createSourceListingVerifier } from "../lib/ingestion/source-verification";
import { jobIdentity } from "../lib/source-normalization";
// @ts-expect-error The board batch script is dependency-free JavaScript.
import { boardFromUrl, probeBoard } from "../scripts/board-batch.mjs";

process.env.WORKABLE_REQUEST_SPACING_MS = "0";
const now = new Date("2026-12-21T08:00:00Z");
const oracleUrl = "https://edix.fa.us2.oraclecloud.com/hcmUI/CandidateExperience/en/sites/CX_1/job/9027";

async function withFetch<T>(handler: (url: string) => unknown, run: (requests: string[]) => Promise<T>): Promise<T> {
  const original = globalThis.fetch;
  const requests: string[] = [];
  globalThis.fetch = (async (input: RequestInfo | URL) => {
    const url = String(input);
    requests.push(url);
    const body = handler(url);
    return body instanceof Response ? body : Response.json(body);
  }) as typeof fetch;
  try { return await run(requests); } finally { globalThis.fetch = original; }
}

test("exact SmartRecruiters, Workable and Oracle posting URLs map to their employer board", () => {
  const sr = discoverAtsBoard("https://jobs.smartrecruiters.com/BoschGroup/744000164346496-ai-intern?oga=true", "Bosch", "feed")!;
  assert.equal(sr.id, "smartrecruiters:boschgroup");
  assert.equal(sr.endpoint, "https://api.smartrecruiters.com/v1/companies/BoschGroup/postings");
  const workable = discoverAtsBoard("https://apply.workable.com/coldquanta/j/C17B5D6E69/", "Infleqtion", "feed")!;
  assert.equal(workable.id, "workable:coldquanta");
  assert.equal(workable.endpoint, "https://apply.workable.com/api/v1/widget/accounts/coldquanta");
  const oracle = discoverAtsBoard(oracleUrl, "Example", "feed")!;
  assert.equal(oracle.id, "oracle:edix.fa.us2.oraclecloud.com:cx_1");
  assert.equal(oracle.key, "edix.fa.us2.oraclecloud.com/CX_1");
  assert.equal(atsPostingReference(oracleUrl.replace("/en/", "/en-US/"))?.postingId, "9027");
  // Oracle requisition IDs are not always numeric (seen live: req480976, TRCR_1-2).
  assert.equal(atsPostingReference(oracleUrl.replace("/job/9027", "/job/req480976"))?.postingId, "req480976");
  // Landing pages, unsupported routes and unsafe links never get board evidence.
  for (const url of [
    "https://jobs.smartrecruiters.com/BoschGroup",
    "https://jobs.workable.com/view/dSKQcHdS6PLRyAvgVVe7wr/intern",
    "https://apply.workable.com/coldquanta/",
    "https://edix.fa.us2.oraclecloud.com/hcmUI/CandidateExperience/en/sites/CX_1/requisitions",
    "http://edix.fa.us2.oraclecloud.com/hcmUI/CandidateExperience/en/sites/CX_1/job/9027",
    "https://evil.example.com/hcmUI/CandidateExperience/en/sites/CX_1/job/9027",
  ]) assert.equal(discoverAtsBoard(url, "Example", "feed"), null, url);
  assert.throws(() => createAtsBoard({ provider: "oracle", key: "example.com/CX_1", company: "Example" }), /Invalid Oracle board key/);
});

test("a SmartRecruiters board pages through US and Canada postings and confirms slugged feed URLs", async () => {
  const slugged = "https://jobs.smartrecruiters.com/AECOM2/744000163324070-highway-design-engineering-intern?oga=true";
  // SmartRecruiters re-posts live jobs under new IDs and still answers the old ID as active.
  const reposted = "https://jobs.smartrecruiters.com/AECOM2/744000164350259";
  const board = { ...createAtsBoard({ provider: "smartrecruiters", key: "AECOM2", company: "AECOM" }), aliasUrls: [slugged, reposted] };
  const row = (id: string, name: string, country = "us") => ({ id, name, releasedDate: "2026-12-01T10:00:00.000Z", location: { city: "Austin", region: "TX", country, remote: false } });
  const result = await withFetch(url => {
    const params = new URL(url).searchParams;
    if (params.get("country") === "ca") return { offset: 0, limit: 100, totalFound: 1, content: [row("744000000000003", "Civil Engineering Co-op", "ca")] };
    return params.get("offset") === "0"
      ? { offset: 0, limit: 100, totalFound: 3, content: [row("744000163324070", "Highway Design Engineering Intern"), row("744000000000001", "Senior Project Manager")] }
      : { offset: 2, limit: 100, totalFound: 3, content: [row("744000000000002", "Structural Engineer I")] };
  }, async requests => {
    const value = await fetchAtsBoard(board, now);
    assert.equal(requests.length, 3);
    assert.ok(requests.every(url => url.includes("limit=100")));
    return value;
  });
  assert.equal(result.liveIdentities.has(jobIdentity(slugged)!), true);
  assert.equal(boardListsPosting(result, "https://jobs.smartrecruiters.com/aecom2/744000163324070"), true);
  assert.equal(boardListsPosting(result, "https://jobs.smartrecruiters.com/AECOM2/744000999999999"), false);
  // An omitted feed URL is unverified, never confirmed closed by the list.
  assert.equal(result.liveIdentities.has(jobIdentity(reposted)!), false);
  assert.equal(result.unverifiedIdentities?.has(jobIdentity(reposted)!), true);
  assert.equal(result.unlistedAliases, 1);
  const intern = result.jobs.find(job => job.title.includes("Highway"))!;
  assert.equal(intern.applyUrl, slugged);
  assert.equal(intern.source, "Direct ATS (SmartRecruiters)");
  assert.equal(intern.category, "Internship");
  assert.equal(intern.location, "Austin, TX, United States");
  assert.equal(intern.postedAtSource, "exact");
  assert.deepEqual(result.jobs.map(job => job.title).sort(), ["Civil Engineering Co-op", "Highway Design Engineering Intern", "Structural Engineer I"]);
});

test("a partial paged list keeps what it read and never turns unlisted feed URLs into closures", async () => {
  const feedUrl = "https://jobs.smartrecruiters.com/Big/744999999999999";
  const sr = { ...createAtsBoard({ provider: "smartrecruiters", key: "Big", company: "Big" }), aliasUrls: [feedUrl] };
  let page = 0;
  await withFetch(() => ({ totalFound: 1_000_000, content: Array.from({ length: 100 }, (_, index) => ({ id: String(744000000000000 + page++ * 100 + index), name: "Analyst" })) }), async requests => {
    const result = await fetchAtsBoard(sr, now);
    assert.equal(requests.length, MAX_BOARD_PAGES);
    assert.match(result.incomplete ?? "", new RegExp(`Stopped after ${MAX_BOARD_PAGES} pages`));
    assert.equal(result.liveIdentities.size, MAX_BOARD_PAGES * 100);
    assert.equal(result.unverifiedIdentities?.has(jobIdentity(feedUrl)!), true);
  });
  // Seen live on large Oracle sites: the list stops before its stated total.
  const oracle = createAtsBoard({ provider: "oracle", key: "edix.fa.us2.oraclecloud.com/CX_1", company: "Example" });
  await withFetch(url => ({ items: [{ TotalJobsCount: 5, requisitionList: url.includes("offset=0") ? [{ Id: "1", Title: "Finance Intern", PrimaryLocation: "Chicago, IL, United States" }] : [] }] }), async () => {
    const result = await fetchAtsBoard(oracle, now);
    assert.equal(result.jobs.length, 1);
    assert.equal(result.incomplete, "The list ended at 1 of 5 stated postings.");
  });
  for (const [provider, key] of [["smartrecruiters", "Example"], ["workable", "example"], ["oracle", "edix.fa.us2.oraclecloud.com/CX_1"]] as const) {
    const board = createAtsBoard({ provider, key, company: "Example" });
    await withFetch(() => ({ error: "unexpected" }), async () => assert.rejects(fetchAtsBoard(board, now), /Invalid.*payload/));
    const malformed = provider === "smartrecruiters" ? { totalFound: 1, content: [{ name: "Intern" }] }
      : provider === "workable" ? { jobs: [{ title: "Intern" }] } : { items: [{ TotalJobsCount: 1, requisitionList: [{ Title: "Intern" }] }] };
    await withFetch(() => malformed, async () => assert.rejects(fetchAtsBoard(board, now), /missing job title or URL/));
  }
  const plain = createAtsBoard({ provider: "smartrecruiters", key: "Big", company: "Big" });
  await withFetch(() => new Response("busy", { status: 503, statusText: "Service Unavailable" }), async () => {
    await assert.rejects(fetchAtsBoard(plain, now), /^Error: 503/);
  });
});

test("Workable and Oracle boards build exact posting URLs with employer dates", async () => {
  const workable = createAtsBoard({ provider: "workable", key: "coldquanta", company: "Infleqtion" });
  const wk = await withFetch(() => ({ name: "Infleqtion", jobs: [
    { title: "Quantum Software Intern", shortcode: "C17B5D6E69", city: "Boulder", state: "Colorado", country: "United States", published_on: "2026-12-10", telecommuting: false },
    { title: "Director of Sales", shortcode: "AAAAAAAAAA", city: "Chicago", state: "Illinois", country: "United States" },
  ] }), () => fetchAtsBoard(workable, now));
  assert.equal(wk.jobs.length, 1);
  assert.equal(wk.jobs[0].applyUrl, "https://apply.workable.com/coldquanta/j/C17B5D6E69");
  assert.equal(wk.jobs[0].location, "Boulder, Colorado, United States");
  assert.equal(wk.jobs[0].postedAt, "2026-12-10T00:00:00.000Z");
  assert.equal(wk.jobs[0].source, "Direct ATS (Workable)");
  assert.equal(boardListsPosting(wk, "https://apply.workable.com/coldquanta/j/c17b5d6e69/"), true);
  assert.equal(wk.liveIdentities.size, 2);

  const oracle = { ...createAtsBoard({ provider: "oracle", key: "edix.fa.us2.oraclecloud.com/CX_1", company: "Example" }), aliasUrls: [oracleUrl.replace("/en/", "/en-US/")] };
  const requisition = (Id: string, Title: string) => ({ Id, Title, PrimaryLocation: "Chicago, IL, United States", PostedDate: "2026-12-05" });
  const result = await withFetch(url => url.includes("offset=0")
    ? { items: [{ TotalJobsCount: 3, requisitionList: [requisition("9027", "Finance Intern"), requisition("9028", "Data Analyst I")] }] }
    : { items: [{ TotalJobsCount: 3, requisitionList: [requisition("9029", "Plant Manager")] }] }, async requests => {
    const value = await fetchAtsBoard(oracle, now);
    assert.equal(requests.length, 2);
    assert.match(requests[1], /finder=findReqs;siteNumber=CX_1,limit=100,offset=2,/);
    return value;
  });
  assert.deepEqual(result.jobs.map(job => job.title), ["Finance Intern", "Data Analyst I"]);
  assert.equal(result.jobs[0].applyUrl, oracleUrl.replace("/en/", "/en-US/"));
  assert.equal(result.jobs[0].source, "Direct ATS (Oracle)");
  assert.equal(result.liveIdentities.has(jobIdentity(oracleUrl)!), true);
  assert.equal(boardListsPosting(result, oracleUrl.replace("/job/9027", "/job/9029")), true);
});

test("board history keeps the new providers and source checks confirm exact postings", async () => {
  const boards = [discoverAtsBoard(oracleUrl, "Example", "feed")!, discoverAtsBoard("https://apply.workable.com/coldquanta/j/C17B5D6E69", "Infleqtion", "feed")!];
  const first = selectRefreshBoards(boards, { version: 1, boards: [] }, [], now);
  const later = selectRefreshBoards([], first.history, [], new Date(now.getTime() + 86_400_000));
  assert.deepEqual(later.boards.map(board => board.id).sort(), boards.map(board => board.id).sort());
  assert.equal(later.boards.find(board => board.provider === "oracle")!.endpoint, boards[0].endpoint);

  // SmartRecruiters keeps its one-request posting check when no board result exists.
  const requests: string[] = [];
  const verify = createSourceListingVerifier({ fetchImpl: (async (input: RequestInfo | URL) => {
    requests.push(String(input));
    return Response.json({ id: "744000164346496", active: true, name: "AI Intern" });
  }) as typeof fetch, fetchBoard: async () => { throw new Error("whole board not expected"); } });
  assert.equal(await verify("https://jobs.smartrecruiters.com/BoschGroup/744000164346496"), true);
  assert.deepEqual(requests, ["https://api.smartrecruiters.com/v1/companies/BoschGroup/postings/744000164346496"]);
  // Oracle has no single-posting endpoint here, so the whole board decides.
  const oracleVerify = createSourceListingVerifier({ fetchBoard: async () => ({ liveIdentities: new Set(), livePostingKeys: new Set(["oracle:edix.fa.us2.oraclecloud.com/cx_1:9027"]) }) });
  assert.equal(await oracleVerify(oracleUrl.replace("/en/", "/en-GB/")), true);
  assert.equal(await oracleVerify(oracleUrl.replace("/job/9027", "/job/1")), false);
});

test("the weekly board batch recognizes and probes the new providers", async () => {
  assert.deepEqual(boardFromUrl("https://jobs.smartrecruiters.com/AbbVie/3743990017463056"), { provider: "smartrecruiters", key: "AbbVie" });
  assert.deepEqual(boardFromUrl("https://apply.workable.com/bask-health-1/j/71AEBBCADE"), { provider: "workable", key: "bask-health-1" });
  assert.deepEqual(boardFromUrl(oracleUrl), { provider: "oracle", key: "edix.fa.us2.oraclecloud.com/CX_1" });
  assert.equal(boardFromUrl("https://jobs.smartrecruiters.com/AbbVie"), null);
  const ok = (body: unknown) => async () => ({ ok: true, status: 200, json: async () => body });
  assert.deepEqual(await probeBoard({ provider: "smartrecruiters", key: "AbbVie" }, ok({ totalFound: 12, content: [{}] })), { ok: true, openRoles: 12 });
  assert.deepEqual(await probeBoard({ provider: "oracle", key: "edix.fa.us2.oraclecloud.com/CX_1" }, ok({ items: [{ TotalJobsCount: 0, requisitionList: [] }] })), { ok: false, reason: "no open postings" });
  assert.deepEqual(await probeBoard({ provider: "workable", key: "x" }, ok({ jobs: [{}, {}] })), { ok: true, openRoles: 2 });
});
