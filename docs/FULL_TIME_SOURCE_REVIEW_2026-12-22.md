# New source for full-time jobs, December 22, 2026

Research only (owner-approved). No source was added, no account was opened and nothing was bought. Question: which new source can close the full-time gap (4,040 of the 5,000 target)?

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
- Do not use Stapply's iCIMS or Amazon files; those sites are excluded by [the December 21 terms review](AMAZON_ICIMS_TERMS_REVIEW_2026-12-21.md).
- Keeping a job past 30 days because the file still lists it changes the evidence rule, so it needs owner approval.
