# Workday jobs through other sources (November 30, 2026)

Question from the owner: if Workday blocks direct collection, is Workday coverage over? Short answer: no. Workday-hosted jobs still arrive through licensed and reviewed feeds, but most are held because the employer identity check depends on direct Workday collection.

Measured with `npx tsx scripts/measure-workday-feed-coverage.ts 8245b6eb` against `main` data from 11:32 UTC (snapshot after run 46409908159). It reads committed files only and makes no network requests. Baseline `8245b6eb` is the November 10 snapshot, when 49 of 58 direct Workday sources were healthy.

## Results

| Measure | Workday-hosted jobs |
|---|---|
| Live on November 10 | 2,366 |
| Live now | 958 |
| Lost since November 10 | 1,590 |
| of which gone from every source (likely closed) | 944 |
| of which still listed by feeds, held on employer identity | 556 |
| of which still listed by feeds, held on availability | 88 |

Every Workday-hosted job currently held (2,864 unique):

| Hold reason | Jobs |
|---|---|
| Employer identity not established | 1,927 |
| Role outside supported categories (correct exclusion) | 654 |
| Availability not verified, identity fine | 272 |

Of the 1,927 identity holds, 587 are on the 58 Workday sites that are already reviewed in `data/workday-boards.json`. For 545 of those, the company name matches the reviewed board; 498 are on the same career site path.

## Why they are held

`evaluateCompanyQuality` (`lib/company-quality.ts`) approves an employer from the trust registry, the verified-company registry, or H-1B evidence. Otherwise it quarantines with a coverage exception that `scripts/sync-jobs.ts` accepts only with current evidence from the employer's own board, continuity records, or reviewed coverage on the same board. For Workday employers without a registry record, that current evidence came from direct Workday collection, which has been denied since about November 14. Availability gates are separate and also lean on Workday checks; the trusted-feed fallback allows at most 7 days from first sighting, so it expired during the block.

## Options (owner decision)

1. **Reviewed Workday site identity (recommended first).** Treat a job as employer-identified when its application URL is on a reviewed Workday host and career site from `data/workday-boards.json` and the company name matches that board. The URL itself is on the employer's own Workday tenant. All role, location, freshness and availability gates stay unchanged. Upper bound: about 500 jobs move past the identity hold. How many then publish depends on the availability gates, which cannot be simulated without a hosted run.
2. **Longer feed trust during a provider outage.** Extend the trusted-feed window (currently 7 days from first sighting, 14 from the posting date) while Workday is provider-blocked, for example up to 30 days from the posting date, or require two independent feeds. This trades some risk of showing closed jobs for coverage, and is the main lever for the 272 availability holds.
3. **Review more Workday tenants.** 1,340 identity holds sit on 346 Workday tenants that are not reviewed. Reviewing the largest (for example T-Mobile, CIBC, Nissan, AtkinsRéalis, Cox, Barclays) extends option 1 site by site.

The 944 jobs gone from every source are not recoverable and need no action.

## Result after option 1 (December 1)

Option 1 merged as `cb668f8d` (PR #8). Comparing the refresh before it (`d742e62e`, 00:21 UTC) with the first refresh after it (`d0af48f2`, 01:20 UTC):

| Measure | Before | After |
|---|---|---|
| Current jobs | 6,062 | 6,201 |
| Additions in the refresh | 8 | 169 |
| Workday-hosted jobs live | 969 | 1,101 |
| Workday jobs held on employer identity | 1,921 | 1,448 |
| Identity holds on reviewed Workday sites | 587 | 114 |
| Workday jobs held only on availability | 271 | 518 |

72 Workday jobs were published for the first time, led by CACI (19), Sierra Nevada Corporation (15), ASML (7) and Johnson & Johnson (5); the rest returned with their earlier first-published dates. About 247 jobs moved from the identity hold to the availability hold: their employer is now confirmed, but no current evidence shows they are still open. Option 2 would address them and remains an owner decision.

## Option 2 chosen (December 1)

The owner approved the conservative form of option 2, and direct Workday collection was retired the same day (roadmap C2, provider-blocked). A Workday job on a site in outage keeps trusted-feed availability evidence while an opted-in, healthy feed lists it:

- Dated listing: until 30 days after the earliest posting date ever seen for it (was the earlier of 7 days from first sighting and 14 days from posting).
- Undated listing: 3 days from first sighting, or 30 days from first sighting while feeds from at least two different repository owners list it in the same refresh.

Deadlines derive only from the first sighting and the earliest date, so refetches, reposted dates, renamed titles and several lists from one owner never extend them. All other gates (employer identity, role, location, permissions, closures) are unchanged. ### Hosted result (December 1, 17:25 UTC, run 46702342014, snapshot `a62eb93`)

The refresh succeeded with zero Workday requests (58 sources and 58 boards reported as disabled). The new rule made 175 feed rows eligible but admitted only 4 jobs: Workday-hosted live jobs stayed at 1,160 and availability holds went from 864 to 859 rows. Of the 568 unique Workday jobs still held on availability:

| Why the feed rule does not apply | Jobs |
|---|---|
| Listed only by feeds not opted into the fallback (Aprameya 300, which is deliberately `requireLiveListing`; Keryx 54) | 325 |
| Dated, but posted more than 30 days ago | 140 |
| Undated, listed by only one repository owner | 61 |
| Dated within 30 days (blocked by another gate) | 42 |

So the conservative option 2 is in place but is not the main lever. The remaining levers are owner decisions: opt Aprameya and Keryx into the fallback (Aprameya was made strict on purpose), or lengthen the dated window.

## Aprameya and Keryx opted in (December 1)

On job sites the collector can still verify, 98 of 852 checked Aprameya listings (about 11%) and 47 of 659 Keryx listings (about 7%) were already closed. With direct Workday retired, their strict live-listing requirement could never pass for Workday jobs, so the owner approved opting all active Aprameya and Keryx feeds into the Workday feed fallback, under the same 30-day posting limit. Their non-Workday listings still need positive employer checks.

Hosted result (run 46720558118, snapshot `0822c8a`, 18:58 UTC): the feed fallback admitted 298 jobs (was 4). Current jobs rose from 6,178 to 6,458, Workday-hosted live jobs from 1,160 to 1,455, and held jobs fell from 681 to 614.
