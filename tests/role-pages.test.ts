import { test } from "node:test";
import assert from "node:assert/strict";
import { activityPage, validateActivityEvent } from "../lib/activity-contract";
import type { PublicJob } from "../lib/jobs";
import { getRoleSelection, isRoleTag, type RoleTag } from "../lib/role-areas";
import { buildRolePages, MAX_ROLE_PAGE_ROWS, MAX_ROLE_ROWS_PER_COMPANY, ROLE_PAGE_DEFINITIONS, roleBoardHref, rolePageDescription, rolePageTitle } from "../lib/role-pages";
import { sitemapEntries, SITE_URL } from "../lib/seo";

const job = (id: string, company: string, roleTags: RoleTag[], day = 1): PublicJob => {
  const at = new Date(Date.UTC(2026, 11, day)).toISOString();
  return { id, company, title: `Role ${id}`, term: "Summer 2027", location: "Remote", workMode: "remote", postedAt: at,
    postedAtSource: "exact", applyUrl: `https://boards.example/${id}`, linkedInUrl: null, category: "Internship", roleTags,
    salary: null, sources: ["Direct ATS (Greenhouse)"], verifiedCompany: true, firstPublishedAt: at } as PublicJob;
};

test("role pages count one role per board and list the newest jobs without one employer filling the page", () => {
  const internships = [
    ...Array.from({ length: 5 }, (_, i) => job(`a${i}`, "Acme", ["software-engineering"], 20 + i)),
    { ...job("a9", "Acme", ["software-engineering"], 27), title: "Role a4" },
    job("b1", "Beta", ["software-engineering", "data-science"], 10),
    job("c1", "Gamma", ["finance"], 25),
  ];
  const pages = buildRolePages({ internships, fulltime: [job("f1", "Beta", ["software-engineering"])] }, 1);
  const page = pages.find((entry) => entry.slug === "software-engineering-internships")!;
  assert.equal(page.total, 7);
  assert.equal(page.employers, 2);
  assert.deepEqual(page.newest.map((entry) => entry.id), ["a9", "a3", "a2", "b1"]);
  assert.equal(page.newest.filter((entry) => entry.company === "Acme").length, MAX_ROLE_ROWS_PER_COMPANY);
  assert.deepEqual(page.topCompanies.map(({ slug, count }) => [slug, count]), [["acme", 6], ["beta", 1]]);
  assert.ok(pages.some((entry) => entry.slug === "software-engineering-new-grad-jobs"));
  assert.equal(rolePageTitle(page), "Software Engineering Internships Hiring Now | empluzzed");
  assert.match(rolePageDescription(page), /^Software Engineering Internships: 7 internships at 2 companies,/);
});

test("a role below the floor has no page, and long lists are capped", () => {
  const many = Array.from({ length: 60 }, (_, i) => job(`m${i}`, `Company ${i}`, ["mechanical"]));
  const pages = buildRolePages({ internships: [...many, job("q", "Q", ["quant"])], fulltime: [] });
  assert.deepEqual(pages.map((page) => page.slug), ["mechanical-internships"]);
  assert.equal(pages[0].newest.length, MAX_ROLE_PAGE_ROWS);
});

test("every role page links to a board filter that exists, and slugs are unique", () => {
  const slugs = new Set<string>();
  for (const { tag, boards } of ROLE_PAGE_DEFINITIONS) {
    assert.ok(isRoleTag(tag), tag);
    assert.notEqual(getRoleSelection(tag, null).family, "all", tag);
    for (const board of boards) slugs.add(`${tag}:${board}`);
  }
  assert.equal(slugs.size, ROLE_PAGE_DEFINITIONS.reduce((sum, entry) => sum + entry.boards.length, 0));
  assert.equal(roleBoardHref({ board: "fulltime", tag: "finance" }), "/jobs?role=finance");
});

test("sitemap lists the role index and each role page", () => {
  const urls = sitemapEntries([], null, ["spacex"], ["finance-internships"]).map((entry) => entry.url);
  assert.ok(urls.includes(`${SITE_URL}/roles`));
  assert.ok(urls.includes(`${SITE_URL}/roles/finance-internships`));
  assert.equal(new Set(urls).size, urls.length);
});

test("company and role pages are counted by type, without the company or role", () => {
  assert.equal(activityPage("/companies/spacex"), "/companies");
  assert.equal(activityPage("/roles/finance-internships/"), "/roles");
  assert.equal(activityPage("/"), "/");
  assert.equal(activityPage("/internships"), "/internships");
  const view = { version: 1, eventId: "11111111-1111-4111-8111-111111111111", visitorId: "22222222-2222-4222-8222-222222222222",
    name: "page_view", page: "/roles", board: "none", filter: "none", results: "none", source: "search", device: "mobile" };
  assert.ok(validateActivityEvent(view));
  assert.equal(validateActivityEvent({ ...view, page: "/roles/finance-internships" }), null);
});
