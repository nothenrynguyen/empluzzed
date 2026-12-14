import { test } from "node:test";
import assert from "node:assert/strict";
import type { PublicJob } from "../lib/jobs";
import { buildCompanyPages, cleanCompanyName, companyJobSummary, companyPageTitle, companySlug } from "../lib/company-pages";
import { sitemapEntries, SITE_URL } from "../lib/seo";

const job = (id: string, company: string, firstPublishedAt = "2026-12-01T00:00:00Z"): PublicJob => ({
  id, company, title: `Role ${id}`, term: "Summer 2027", location: "Remote", workMode: "remote", postedAt: firstPublishedAt,
  postedAtSource: "exact", applyUrl: `https://boards.example/${id}`, linkedInUrl: null, category: "Internship",
  salary: null, sources: ["Direct ATS (Greenhouse)"], verifiedCompany: true, firstPublishedAt,
});

test("company slugs are plain, stable and drop feed markers", () => {
  assert.equal(companySlug("SpaceX"), "spacex");
  assert.equal(companySlug("Nestlé"), "nestle");
  assert.equal(companySlug("AT&T"), "at-and-t");
  assert.equal(companySlug("Langan Engineering & Environmental Services"), "langan-engineering-and-environmental-services");
  assert.equal(companySlug("Hypercubic 🛂"), "hypercubic");
  assert.equal(companySlug("Atalanta 🇺🇸"), "atalanta");
  assert.equal(companySlug("North Carolina's Electric Coope…"), "north-carolinas-electric-coope");
  assert.equal(companySlug("🛂"), "");
  assert.equal(cleanCompanyName("ISO New England 🛂"), "ISO New England");
  assert.ok(companySlug("x".repeat(200)).length <= 80);
});

test("company pages group both boards, skip small employers and list newest first", () => {
  const internships = [job("a1", "Acme"), job("a2", "Acme 🛂", "2026-12-05T00:00:00Z"), job("b1", "Beta")];
  const fulltime = [job("a3", "ACME"), job("b2", "Beta")];
  const pages = buildCompanyPages({ internships, fulltime }, 3);
  assert.equal(pages.length, 1);
  const [acme] = pages;
  assert.equal(acme.slug, "acme");
  assert.equal(acme.name, "Acme");
  assert.equal(acme.total, 3);
  assert.deepEqual(acme.internships.map((entry) => entry.id), ["a2", "a1"]);
  assert.deepEqual(acme.fulltime.map((entry) => entry.board), ["fulltime"]);
  assert.equal(companyJobSummary(acme), "2 internships and 1 early-career job");
  assert.equal(companyPageTitle(acme), "Acme Internships and New Grad Jobs | empluzzed");
  assert.equal(companyPageTitle({ ...acme, fulltime: [] }), "Acme Internships | empluzzed");
});

test("larger companies come first and every page has a unique slug", () => {
  const internships = [...Array.from({ length: 4 }, (_, i) => job(`s${i}`, "Small")), ...Array.from({ length: 6 }, (_, i) => job(`l${i}`, "Large"))];
  const pages = buildCompanyPages({ internships, fulltime: [] }, 3);
  assert.deepEqual(pages.map((page) => page.slug), ["large", "small"]);
});

test("sitemap lists the company index and each company page", () => {
  const refreshed = new Date("2026-12-14T16:20:00Z");
  const entries = sitemapEntries([], refreshed, ["spacex", "nvidia"]);
  const urls = entries.map((entry) => entry.url);
  assert.ok(urls.includes(`${SITE_URL}/companies`));
  assert.ok(urls.includes(`${SITE_URL}/companies/spacex`));
  assert.deepEqual(entries.find((entry) => entry.url === `${SITE_URL}/companies/nvidia`)?.lastModified, refreshed);
  assert.equal(new Set(urls).size, urls.length);
});
