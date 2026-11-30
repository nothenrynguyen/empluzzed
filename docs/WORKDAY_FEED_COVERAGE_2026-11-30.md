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
