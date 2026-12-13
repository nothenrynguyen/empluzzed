# empluzzed Roadmap

**Goal:** more people use Empluzzed instead of other job boards and GitHub job lists. The main lever is job coverage: more verified internship and early-career listings, kept fresh, without loosening quality gates.

Everything here stays inside the [zero-cost policy](COST_POLICY.md). How work moves from this list to production is in [the workflow](docs/WORKFLOW.md). Full history up to December 7, 2026 is in the [roadmap archive](docs/ROADMAP_ARCHIVE_2026-12-07.md); day-to-day status is in [active tasks](docs/ACTIVE_TASKS.md).

## Scoreboard

Update this table when a milestone lands or at the weekly review. Sources: `data/refresh-report.json` on `main` and the owned analytics database (consent-based, so visitor counts are a floor).

| Measure | December 7, 2026 (8:21 am PST refresh) | November 30, 2026 (8:20 am PST refresh) | Direction |
| --- | --- | --- | --- |
| Current verified jobs | 7,130 | 6,043 | Up |
| Verified additions per day (7-day average) | 327 (November 30 to December 6, [daily file](data/coverage-daily.json)); December 6 alone: 78 | not tracked yet | Up |
| Held waiting on verification | 7,199 (6,487 on employer identity) | 6,756 (6,228 on employer identity) | Down |
| Unique opportunities seen | 19,818 | 18,992 | Up |
| Boards refreshed / cap | 972 / 1,000 (913 healthy, 58 Workday disabled) | 933 / 1,000 | Room to grow |
| Visitors (consenting) | November 30 to December 6: 191 (October 284, November 831) | November 23 to 29: 117 | Up |
| Page views from search engines | 0 in the week to December 6; 4 since November 1 | 0 | Up |

## Now

The one or two items being worked on. Finish these before pulling from Next.

- [x] **C1. Daily coverage scoreboard.** Completed December 7, 2026: hosted [run 47770655862](https://github.com/nothenrynguyen/empluzzed/actions/runs/47770655862) (11:17 pm PST December 6) appended its deltas to `data/coverage-daily.json` in commit `f24d91b`. Add a per-Pacific-day rollup (verified additions, removals by category, net change, verification requests used, by source family) to the committed refresh output, bounded like the existing history, and checked each refresh. *Why:* without it we cannot tell which work adds jobs. *Done when:* one file answers "how many verified jobs did we add yesterday, and from where."
  - Status (December 7, 2026): built and backfilled from git history, not yet hosted. `data/coverage-daily.json` holds one row per Pacific day (verified additions, restorations from held, additions by source family, jobs that left current, removal categories, verification requests, net change), kept for 120 days and updated by every refresh; `data/refresh-report.json` carries yesterday plus the 7-day average under `dailyCoverage`. Backfill for November 30 to December 6 averages 327 verified additions a day. Merged in PR #21.
- [ ] **G1. Get found through search.** Almost no visitors arrive from search engines. Audit what Google can index today (static export, titles, descriptions, sitemap, structured data for job postings) and fix the gaps that cost nothing. *Done when:* the site has a valid sitemap and job-posting markup, and search visits are measured monthly on the scoreboard.
  - Promoted to Now at the December 7 weekly review: coverage growth stalled (net +10 on December 6) and search brings in no visitors.
  - Step 1 (December 7, 2026, branch `claude/project-thread-t8730j`, not yet hosted): static `sitemap.xml` and `robots.txt`, canonical links and live-count descriptions, and the internship and early-career pages now ship the 60 newest jobs in their HTML instead of only "Loading jobs...". Next: owner verifies the domain in Google Search Console and submits the sitemap; then measure build time for per-job pages with job-posting markup.
- [ ] **C4. Drain the employer-identity backlog.** Step 1 (150 lookups per run, reviewed employers first) merged December 4 in PR #16. Hosted result: each run spends all 150 lookups but finds only about 2 new employer targets, and identity holds rose from 5,920 to 6,476 (partly from the roles recovered in C10). *Next:* measure why Dreamwork and Vansh rows rarely resolve, and test matching them to already reviewed employer boards by company and title instead of raising the budget to 200. *Done when:* identity holds fall by 1,000 with no rise in quarantine or rejected-on-review rates.
  - Finding (December 7, 2026, from `data/source-redirects.json` and `data/quarantine.json`): 3,635 Dreamwork and Vansh rows are held on employer identity across 1,583 employers. 3,359 of them (92%) were already looked up and lead to a hiring system the resolver cannot use (only Greenhouse, Lever and Ashby count), so they were re-fetched every day and used up the budget for nothing. Top employers are Workday or custom-site companies (Tesla 81, Qualcomm 58, General Dynamics Mission Systems 56, Rivian 33, Leidos 28). Raising the budget would not help.
  - Step 2 (December 7, 2026, branch `claude/project-thread-s0kpiu`, not yet hosted): links that lead to an unsupported system are now rechecked every 14 days instead of daily, and each refresh report lists which systems they lead to (`source_redirects.redirects.unsupported`). Next: once a few days of reports show the split, propose support for the largest system. If it is Workday, the reviewed Workday site rule from C9 is the candidate, which needs owner approval because it changes an evidence rule.
  - Weekly review (December 7, 2026): the latest report shows 562 of 1,311 unsupported rows lead to Workday, but only 113 of 581 Workday-bound rows name a reviewed Workday site and 271 record no site at all. A Workday identity rule would reach about 100 to 200 rows, well short of the 1,000 target, so G1 goes first.
- [x] **U2. Send Dreamwork listings straight to the employer.** Completed December 7, 2026: merged in [PR 25](https://github.com/nothenrynguyen/empluzzed/pull/25); the hosted refresh at 4:20 am PST ([commit 2a3f421](https://github.com/nothenrynguyen/empluzzed/commit/2a3f421)) gives 98 of 103 current Dreamwork jobs (95%) a direct employer Apply link (`directApplyUrl`). The Dreamwork page stays the job's identity and evidence.

## Next

In priority order. Pull the top one when Now has room.

- [ ] **C5. Add reviewed direct job boards and lift the board cap.** 972 of the 1,000 board slots (`MAX_REFRESH_BOARDS`) are used, with 531 boards discovered and 383 retained. Measure per-board request time, raise the cap only with evidence that runs stay well under the 15-minute timeout, then add boards in reviewed batches of up to 25. *Done when:* 50 new reviewed boards are live and each batch records its net verified additions.
  - Step 1 (December 7, 2026): the old limits were close to failing every refresh. Retained boards (seen in the last 90 days but not in today's feeds) grew from 340 on November 29 to 383 on December 7, about 5 a day, against a hard limit of 400 that throws and blocks publication. Board fetches took about 54 seconds of wall time (651 seconds summed, 12 at a time, median 138 ms per board) in a 159-second run. Limits raised to 700 retained and 1,500 total, which adds well under a minute against the 15-minute timeout. Each refresh now warns at 90% of either limit, and the report records the limits under `coverage.boards.limits`. Merged in PR #29.
  - Batch 1 (December 7, 2026, owner-approved): 25 public Greenhouse, Lever and Ashby boards added to `data/pinned-boards.json`. Each one is a board that held Dreamwork or Vansh rows already resolve to but that no feed kept in the refresh (142 such boards in total; two staffing agencies, one unnamed board and one EU Lever board left out). Merged in PR #30. Result (December 8, 2026, `main` after the 9:20 am PST refresh): 24 of 25 boards healthy with 1,008 open roles before screening; 53 current verified jobs come from them, 49 first published since the batch went live. Direct-board additions on December 7 were 158 against 8 the day before. xAI's board returned 404 and is unpinned.
  - Batch 2 (December 8, 2026, owner-approved): 25 more boards pinned (Kalshi, ClickHouse, Smartsheet, Bridgewater, OKX, SpecterOps and others), each with one held feed row resolving to it, so expect a smaller yield than batch 1. Merged in PR #37. Result (December 9, 2026, 1:20 pm PST refresh): all 25 boards healthy with 1,384 open roles before screening, 21 current verified jobs, all first published after the batch went live (batch 1 gave 53). The remaining 89 candidate boards have one held row each, so further batches are paused in favour of C6: about 100 jobs a day leave as `unresolved` (98 on December 8, 62 so far on December 9), more than batches add.
  - Automation (December 13, 2026, owner-requested, PR #46): a Weekly board batch workflow runs Mondays at 8:00 am Pacific, picks up to 25 boards that held rows point to (agencies, role-mismatch holds, UUID keys and EU Lever left out), keeps only boards that answer with open postings, and unpins pinned boards with no healthy fetch for 14 days (recorded in `data/unpinned-boards.json`). It opens the batch as a pull request for the owner to skim and merge, since pinning trusts the employer. 204 candidate boards on December 13.
- [ ] **C6. Keep healthy additions publishing.** Make every removal carry a category (closed, scope, pending, source unavailable) so an outage at one source cannot block verified additions from healthy ones. *Done when:* a week passes with no publication blocked by removals that later prove to be source-unavailable.
  - Investigation (December 13, 2026, owner-approved): of about 920 unexplained removals December 6 to 12, only 4% came back within the week. TikTok is the one real loss: all 186 live TikTok jobs left December 8 to 9 as `verification-pending` because TikTok's job pages still answer but no longer match the page reader (0 of 192 parse since). That accounts for most of the December 8 spike. The rest are mostly genuine closures that are only mislabeled: 322 jobs absent from a healthy employer board and 181 that their feed stopped listing. Step 1 (this PR): failed TikTok and ByteDance pages now record which check failed and the page's shape, so the next hourly run shows what changed. Step 2 (December 13, 8:45 pm PST): the first hosted run recorded 12 of 12 TikTok pages failing on the title check. The new layout puts the job title in an h1 under a generic "Explore Jobs at TikTok" h2, leaves `<title>` empty, links the application at `lifeattiktok.com/resume/<id>/apply` and calls qualifications "Requirements". The reader now accepts that layout with the same exact-ID, location and early-career checks, and records text beside the title in case location also moved. Step 3 (9:45 pm PST): the next run passed the title and apply checks but found no location label; TikTok now shows team, location and employment type as unlabeled text under the title (for example R&D, San Jose, Regular). The reader takes the text just before a known employment type, only if it reads as a place name. Next: confirm TikTok jobs return over the next few runs; then confirm board closures appear in `data/coverage-daily.json`.
  - Step 4 (December 13, owner decision): a job missing from its employer's working board counts as closed once a second refresh confirms it. The first refresh still removes it as `unresolved`; the next one re-checks the same board and, if the board is healthy and the job still absent, moves it to `confirmed-closed` on the day it left (`confirmedOnRecheck`). Publication rules are unchanged. About 50 a day were in this group.
  - Result (December 13, 8:21 am PST refresh `534821a`): 150 TikTok jobs live again (0 before the fix), 150 of 152 rechecked TikTok pages verify (2 correctly rejected as not early-career), current jobs 6,984 to 7,153. December 13 so far: 136 added, 8 left, no unresolved removals yet, so no board closures have needed confirming. Leave C6 open until a full week of daily rows shows the new split.
- [ ] **U1 recheck (around December 18).** The Operations / Supply Chain and Marketing / Sales tabs shipped December 4 (PR #17). Recheck that each still has at least 100 current jobs and 20 new in 7 days, then mark U1 done.
- [ ] **C3. Revalidate the trusted Workday feed.** 3,159 trusted-feed rows are expired and 298 are admitted. Re-check expired rows within existing caps and let stale ones age out. *Done when:* expired rows stop accumulating and admissions are recorded with evidence.

## Later

Ideas worth doing once Now and Next are moving. Promote one to Next with a done-when line before starting it.

- **G2. Coverage gap check against community lists.** Measure which current postings popular GitHub internship and new-grad lists show that Empluzzed does not, and close the gap through permitted sources and employer boards.
- **G3. Shareable pages.** Per-category or per-company pages that are useful to link from Reddit, Discord and school groups.
- **G4. Return visits.** Lightweight ways to come back for new jobs (for example a "new since your last visit" marker) without accounts.
- Curated Workable boards and broader SmartRecruiters coverage.
- Better company information (employee-count ranges, LinkedIn links) and review of quarantined companies.
- Optional accounts and cross-device sync, only after a usage, privacy and cost review. Account-free browsing stays.
- NLx job feed, only once access and publication rights are established ([shortlist](docs/NON_SOFTWARE_SOURCE_SHORTLIST.md)).

## Recently done

- [x] **C10. Recover roles lost to classification gaps.** December 4, 2026, PR #17, [evidence](docs/ROLE_CLASSIFICATION_RECOVERY_2026-12-04.md#hosted-result): current jobs 6,378 to 6,908.
- [x] **C9. Keep Workday jobs from feeds while direct Workday is blocked.** December 1, 2026, PRs #12 and #14, [evidence](docs/WORKDAY_FEED_COVERAGE_2026-11-30.md): Workday-hosted live jobs 969 to 1,455.
- [x] **C2. Workday collection.** Closed December 1, 2026 as provider-blocked; direct Workday is off by default (`WORKDAY_DIRECT_COLLECTION=on` resumes it).
- [x] **C7. Update deprecated workflow actions.** November 30, 2026, [run 46409908159](https://github.com/nothenrynguyen/empluzzed/actions/runs/46409908159).
- **C8 (weekly coverage review)** is now a standing step in [the workflow](docs/WORKFLOW.md) rather than a milestone (December 7, 2026).

## Operating commitments

- Follow the [zero-cost policy](COST_POLICY.md) and review service limits before adding resources.
- Preserve direct employer application links and conservative, evidence-based listing decisions. Never loosen screening or evidence rules to raise counts.
- Keep application records out of analytics and keep the consent and privacy controls. See [owned analytics](docs/OWNED_ANALYTICS.md).
- Keep detailed measurements and receipts in linked notes, not in this file.
