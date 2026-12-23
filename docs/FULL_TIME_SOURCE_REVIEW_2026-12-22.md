# New source for full-time jobs, December 22, 2026

Question: which new source can close the full-time gap (4,040 of the 5,000 target)? The research came first (owner-approved, nothing bought, no account opened). The owner then chose "Add jobs and clear closed ones" on December 22, so the Stapply Workday file is now built in. See [Build](#build).

## Comparison

| Source | Cost | Terms for a public board | Workday coverage | Result |
|---|---|---|---|---|
| [Stapply daily dataset](https://data.stapply.ai/sources/workday) | Free download, no account | [CC0 1.0](https://www.stapply.ai/terms), any use without asking. CC0 covers Stapply's own rights only; postings belong to employers | 1,113,755 jobs, 5,418 employers, rebuilt daily | Best candidate, measured below |
| [Headcount Labs](https://headcountlabs.com/terms/) | 100,000 records a month free, no card, account needed; paid use is off by default | [ODbL](https://headcountlabs.com/license/): public credit required, and a published database made from it must also be ODbL | Yes, not measured | Backup. The share-alike rule would reach our public job files |
| [TheirStack](https://theirstack.com/en/docs/legal/terms-and-conditions) | From $19 a month, about $12.67 per 1,000 jobs | Clearest permission for job boards, but free-plan data is for evaluation only | Not measured | Fails the zero-cost policy |
| [JobPostings API](https://jobpostingsapi.com/terms) | Paid after 150 free credits; its page lists conflicting prices | Terms do not expressly grant redistribution | About 1.13M claimed | Fails the zero-cost policy |
| [Fantastic.jobs](https://apify.com/fantastic-jobs/workday-jobs-api) | From $1.20 per 1,000 jobs | Not confirmed | Yes, count not stated | Fails the zero-cost policy |
| GitHub lists: OpenJobLists, ambicuity | Free | OpenJobLists is MIT. ambicuity's MIT license excludes the postings | OpenJobLists new-grad file: 65 jobs, none on Workday | Too small, or not licensed |

## Stapply measurement

One download of the Workday Parquet file (727 MB, 13 seconds), compared with the 8:24 am PST snapshot (10,683 jobs). All but 1,156 rows were fetched December 22. The project's own title, role, location, experience and duplicate checks were applied.

- Of 816 new-grad Workday postings that GitHub lists show and we lack, 754 (92%) are in the file; 388 have a posting date in the last 30 days.
- New full-time jobs with a clear entry-level title, by posting age:

| Employers | 30 days or less | 31 to 60 | 61 to 120 | No date |
|---|---|---|---|---|
| Already accepted (reviewed Workday site or approved employer) | 482 | 114 | 194 | 68 |
| All, after new employer reviews | 966 | 240 | 399 | 174 |

These are ceilings from a local comparison, not a hosted result. Another roughly 1,900 pass only on description wording. Many are store or sales jobs, so they are not counted.

## Likely closed jobs on the board now

Of 2,458 live Workday jobs on the board, 1,074 (853 internships, 221 full-time) are absent from the file even though it covers their employer; 496 of them are RTX. Another 89 are absent by job number, but the same title is listed. Absence rises with age: 89 of 562 jobs posted in the last 7 days, against 699 of 1,070 posted over 30 days ago.

Checked 24 CACI postings against CACI's own Workday site: 8 of 9 jobs in the file were open, and all 15 sampled jobs missing from it returned Workday's "permission denied" (S22) answer instead of a posting. That fits closed postings but is one employer, so check a few more, RTX first, before removing jobs in bulk.

## Risks and design notes

- Stapply collects from employers' Workday sites. We would read only its file and would not contact Workday.
- One small provider with no uptime promise. Keep current feeds, and treat a missing or shrunken file as an outage, never as mass closures.
- The file is too large for the hourly refresh. Read it once a day in a separate free Actions job and commit only matching rows.
- Do not use Stapply's iCIMS or Amazon files; the December 21 terms review (PR #62) ruled out reading those sites.
- Keeping a job past 30 days because the file still lists it changes the evidence rule, so it needs owner approval.

## Build

Built December 22, 2026 (PR #68) and live since that day. The numbers below are local trials unless marked hosted.

How it works:

- `.github/workflows/workday-daily.yml` runs once a day at 8:40 am Pacific, reads the file and commits only `data/workday-daily.json`. The hourly refresh reads that small file and makes no request to Stapply or Workday for it.
- New jobs need an early-career title, a US, Canada or UK location, a posting date in the last 120 days, and an approved employer or reviewed Workday site. The description is used for screening only and is never stored. A published job stays while the file lists it, past the 30-day feed limit.
- A job closes only after two different daily files, at least 12 hours apart, both lack it. An absence counts only if the file covers that career site, still lists another job we follow at the employer, and kept at least half of that employer's rows.
- The reader refuses a file that is over 36 hours old, under 500,000 rows, or under 70% of the previous size. A result older than 72 hours adds, confirms and closes nothing.
- 553 employer career sites and 31 name aliases were added to `data/workday-boards.json`. Employer names were read by eye. The sites were not opened one by one.
- The coverage guard no longer counts confirmed closures toward a policy-driven drop. Unexplained losses block a refresh as before.

More employers checked: Simplify's public open and closed flags were used as a measurement only. Of 2,233 Workday jobs it marks open, the file lists 97.9%. Of 12,488 it marks closed, the file lists 3.7%. For RTX, all 40 open jobs are listed and 11 of 845 closed jobs are. RTX's own site was not checked. The file misses a few employers completely (Expedia, DraftKings, Equifax, Arrowstreet), which the absence rules cover.

| Local trial refresh | Internships | Full-time | Total |
|---|---|---|---|
| Before | 6,451 | 4,025 | 10,476 |
| First day, jobs added | 10,241 | 5,717 | 15,958 |
| Second daily file, closed jobs cleared (simulated) | 9,512 | 5,687 | 15,199 |

Clearing removed 749 jobs that are on the board today, 354 of them at RTX.

Failure trials: with 5% of the added jobs missing from one file, the refresh published and held them for verification. With a file four days old, the refresh also published: 10,508 jobs stayed current and 5,580 moved to awaiting verification. None were closed.

Deployment size: the larger board would grow each stored deployment from 49.7 MB to 72.4 MB, about 12 GB a week against the 10 GB free allowance. The export now leaves out `jobs.json` (a duplicate of the two board files that no page loads), and company pages list the 10 newest jobs per board instead of 20. That brings it to 50.6 MB.

## Hosted result

The first refresh after merge (12:24 pm PST December 22, `b7812294`) went from 10,747 to 16,235 current jobs (internships 6,651 to 10,437, full-time 4,096 to 5,798). After the second daily file, the 10:25 am PST December 23 refresh (`3bd665aa`) cleared closed jobs and left 15,371 (9,610 internships, 5,761 full-time). Before the clearing the board had 16,244 jobs. That refresh recorded 1,498 closed postings, counting jobs that were held for verification as well as current ones. RTX had the most removals (413).

The scheduled read on December 23 had not started 50 minutes after its 8:40 am PST slot, so it was started by hand. GitHub starts this repository's other scheduled workflows hours late too. A late read is harmless: a result counts for 72 hours, and a repeat read of the same file closes nothing new.
