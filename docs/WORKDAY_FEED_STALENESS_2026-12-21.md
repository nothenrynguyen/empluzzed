# Stale rate of Workday jobs past the 30-day feed limit (December 21, 2026)

Read-only measurement for the owner's decision on whether to keep counting Workday jobs that feeds still list after the 30-day trusted-feed limit. No code, rules or published data changed.

## Question

Direct Workday checks are retired (provider-blocked), so a current feed listing is the only availability signal for Workday jobs. The refresh at 11:21 pm PST December 20 reported 4,679 feed rows (4,061 unique Workday jobs when re-collected at 12:30 am PST December 21) that feeds still list but that are past the 30-day limit in `lib/ingestion/trusted-workday-feed.ts`. How many of them are actually closed?

## Signal

Workday itself is unreachable from cloud sessions. The only independent signal found was SimplifyJobs' public `listings.json` files (Summer 2027 internships and New Grad positions), which carry an `active` flag that Simplify clears when a posting closes. Simplify is not a fallback feed owner, so its flag is independent of the feeds that list these jobs.

Simplify has no detected license (`data/source-licenses.json`), so it stays inactive as a source. It was read once here for an internal count only; nothing from it is published or stored in the repository.

### How reliable the signal is

| Check | Matched in Simplify | Simplify says closed |
| --- | --- | --- |
| Published non-Workday jobs our employer-board check verified live in the last 3 days | 1,421 | 5.2% (false closures) |
| Jobs our employer-board check confirmed closed, December 12 to 21 | 40 | 97.5% (catches closures) |

So the flag rarely calls an open job closed and almost always catches a closure.

## Result

Jobs past the 30-day limit that feeds still list (4,061 unique):

| Group | Jobs | Matched in Simplify | Closed per Simplify |
| --- | --- | --- | --- |
| All | 4,061 | 1,902 | 64.5% |
| Internships, dated | 2,476 | 1,505 | 71.2% |
| Full-time (new grad), dated | 501 | 296 | 42.6% |
| Internships, undated (past 3-day undated limit) | 1,044 | 97 | 24.7% (small sample) |
| Full-time, undated | 40 | 4 | too few |

By age (dated only): 30 to 45 days 63%, 45 to 60 days 71%, 60 to 90 days 61%, over 90 days 68%. Staleness does not fall off with a slightly longer limit.

Correcting for the false-closure and miss rates gives about 72% closed for dated internships and about 37% for dated full-time jobs. Overall, roughly 1,800 of the 4,061 are likely open and 2,200 or more are closed. Counting all of them would add about 4,000 rows to a 6,796-job board, with more than half dead.

For comparison, Workday feed jobs still inside the 30-day limit: 26.6% closed per Simplify (733 matched). By age: 0 to 10 days 14%, 10 to 20 days 31%, 20 to 30 days 33%. Of the 180 jobs published right now on trusted-feed evidence, 18 of 58 matched (31%) are closed per Simplify, mostly Northrop Grumman internships.

## Limits

- Only 47% of the expired jobs appear in Simplify; matched jobs lean toward tech internships. Undated jobs are rarely matched.
- Simplify can lag a closure, which would make these rates an undercount.
- The Internship Engine feed (github.io) is unreachable from cloud sessions and is not included.

## Recommendation

Not safe to count them. Keep the 30-day limit. A closure signal like Simplify's would be the way to recover the open ones, but it needs reuse permission first.

## Method

Re-collected every active `workdayFeedFallback` feed with the project's own parsers, applied the trusted-feed deadline rules with the committed `data/trusted-feed-observations.json`, and matched jobs to Simplify by `workdayOpportunityIdentity` (Workday) or `jobIdentity` (other boards). Closure validation used `confirmedBoardClosures` from `data/listing-changes.json` history on `main`.
