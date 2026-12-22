import { test } from "node:test";
import assert from "node:assert/strict";
import type { PublicJob } from "../lib/jobs";
import { existsSync, readFileSync } from "node:fs";
import { boardDescription, INDEXED_PAGES, MERGED_INTO_ABOUT, NOT_INDEXED_PATHS, sharePreview, sitemapEntries, SITE_URL, summarizeBoard } from "../lib/seo";
import { allUpdates, publishedUpdates } from "../app/updates/updates";

const job = (id: string, company: string, firstPublishedAt?: string, postedAt = "2026-12-01T00:00:00Z"): PublicJob => ({
  id, company, title: `Role ${id}`, term: "Summer 2027", location: "Remote", workMode: "remote", postedAt,
  postedAtSource: "exact", applyUrl: `https://boards.example/${id}`, linkedInUrl: null, category: "Internship",
  salary: null, sources: ["Direct ATS (Greenhouse)"], verifiedCompany: true, ...(firstPublishedAt ? { firstPublishedAt } : {}),
});

test("sitemap lists public pages and monthly updates, never owner or personal pages", () => {
  const refreshed = new Date("2026-12-07T16:21:00Z");
  const entries = sitemapEntries(["2026-12", "2026-11"], refreshed);
  const urls = entries.map((entry) => entry.url);
  assert.equal(urls[0], SITE_URL);
  for (const path of ["/internships", "/jobs", "/about", "/updates"]) assert.ok(urls.includes(`${SITE_URL}${path}`), path);
  assert.ok(urls.includes(`${SITE_URL}/updates/2026-12`));
  for (const path of NOT_INDEXED_PATHS) assert.ok(!urls.some((url) => url.startsWith(`${SITE_URL}${path}`)), path);
  assert.equal(new Set(urls).size, urls.length);
  assert.deepEqual(entries.find((entry) => entry.url === `${SITE_URL}/internships`)?.lastModified, refreshed);
  assert.equal(entries.find((entry) => entry.url === `${SITE_URL}/about`)?.lastModified, undefined);
  assert.ok(INDEXED_PAGES.every((page) => page.priority > 0 && page.priority <= 1));
});

test("pages merged into About redirect permanently and leave the sitemap", () => {
  const vercel = JSON.parse(readFileSync(new URL("../vercel.json", import.meta.url), "utf8")) as { redirects?: { source: string; destination: string; permanent?: boolean }[] };
  const urls = sitemapEntries([], null).map((entry) => entry.url);
  for (const { source, destination } of MERGED_INTO_ABOUT) {
    assert.ok(!urls.includes(`${SITE_URL}${source}`), `${source} should not be in the sitemap`);
    assert.ok(destination.startsWith("/about#"), destination);
    assert.deepEqual(vercel.redirects?.find((redirect) => redirect.source === source), { source, destination, permanent: true });
  }
});

test("board summary counts employers once and lists the newest jobs first", () => {
  const summary = summarizeBoard([
    job("a", "Acme", "2026-12-05T00:00:00Z"),
    job("b", "acme ", "2026-12-07T00:00:00Z"),
    job("c", "Globex", undefined, "2026-12-06T00:00:00Z"),
    job("d", "Initech", "not a date"),
  ], "2026-12-07T16:21:00Z", 3);
  assert.equal(summary.total, 4);
  assert.equal(summary.employers, 3);
  assert.deepEqual(summary.newest.map((entry) => entry.id), ["b", "c", "a"]);
});

test("board descriptions use live counts and fall back without a snapshot", () => {
  const summary = summarizeBoard([job("a", "Acme"), job("b", "Globex")], null);
  assert.match(boardDescription("internships", summary), /^Browse 2 current internships from 2 employers/);
  assert.match(boardDescription("fulltime", null), /^Browse early-career jobs checked/);
  assert.ok(!/—/.test(boardDescription("fulltime", summary)), "no em dashes in user-facing copy");
});

test("link previews point at images that ship with the site", () => {
  for (const name of ["internships", "early-career", "default"] as const) {
    const [image] = sharePreview(name).images;
    assert.ok(existsSync(new URL(`../public${image.url}`, import.meta.url)), image.url);
    assert.ok(image.alt.length > 0);
  }
});

test("a monthly update stays hidden until its month starts in Pacific time", () => {
  const months = (now: string) => publishedUpdates(new Date(now)).map((update) => update.date);
  assert.equal(months("2027-01-01T07:59:59Z")[0], "2026-12");
  assert.equal(months("2027-01-01T08:00:00Z")[0], "2027-01");
  assert.deepEqual(allUpdates.map((update) => update.date), allUpdates.map((update) => update.date).sort().reverse());
});
