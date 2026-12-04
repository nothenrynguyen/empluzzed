# Role classification recovery, December 4, 2026

Owner-approved in chat on December 4, 2026 (steps 1 and 2 of the category plan). Merged in PR #17 (`ca3eda6`) and hosted-verified the same day; see [Hosted result](#hosted-result).

## Problem

Every collected job must match at least one role tag in `lib/role-areas.ts`, or the refresh rejects it with "The role does not confidently match a supported empluzzed category." In `data/quarantine.json` at 16:21 UTC December 4, that reason covered 5,150 rows (4,644 unique apply URLs), second only to employer identity (7,669).

A title-pattern sort with manual sample review (step 1) found about 2,300 correct rejections (store, hourly, food and trades 930; HR 146; creative and media 134; building architecture 66; senior 59; legal, clinical, environmental and teaching about 140; other about 150) and an estimated 2,100 real early-career tech or business roles missed for four reasons:

1. AI and research titles without "engineer" ("ML Research Intern", "Embodied AI (PhD)").
2. Word order and generic phrasing ("Intern, IT", "Cyber Intern", "Intern, Sales GTM", "Technology Intern").
3. Unlisted function nouns (sourcing specialist, buyer, consultant, business development, construction management, surveying, avionics, VLSI).
4. Zero-width characters inside words ("Cybersecur​ity Intern"), 26 titles.

The November 17 [exclusion audit](FILTER_COVERAGE_AUDIT_2026-11-17.md) reached the same conclusion on a smaller sample and set the rule followed here: no blanket keyword rules; require clear title context or description evidence.

## Change

`addRecoveredFunctionTags` in `lib/role-areas.ts`, plus invisible-character stripping at the start of `classifyRoleTags`.

- Runs only when the core patterns produced no tag, so already-tagged jobs keep their tags. The only published-job change is 77 jobs moving from the General Engineering fallback to a specific specialty (for example "Cyber Engineering Intern" to Cybersecurity, "Avionics Engineering Intern" to Electrical / Hardware, "Water/Wastewater Engineering Intern" to Civil). No published job loses its role match.
- Broad subject words (AI, data, technology, IT, robotics, research) count only in explicit intern, co-op or new-grad titles. Other rules need a specific function phrase ("Sourcing Specialist", "Technical Consulting", "Construction Management").
- Technicians, operators, supervisors, recruiting, talent and legal titles are excluded from recovery. Store-floor, HR and senior rules still run first.
- Earlier owner decisions are kept: a bare "AI Intern" or "AI Transformation Intern" stays out; a bare "Security Intern" needs cyber evidence in the description.
- No screening, employer, availability, location or freshness gate changed.

## Result (local replay)

Replaying titles only (no descriptions, so description-based rules under-count) on the 4,644 unique role-rejected jobs:

| Family | Recovered | From direct ATS boards |
|---|---|---|
| IT / Security | 346 | 12 |
| Software (incl. AI/ML) | 323 | 23 |
| Data | 294 | 28 |
| Business | 221 | 155 |
| Engineering | 148 | 97 |
| Finance / Quant | 15 | 8 |
| Design | 6 | 0 |
| Product / Program | 2 | 0 |
| **Total unique jobs** | **1,188** | **308** |

Families overlap when a job has tags in two families. A manual review of about 300 recovered titles found roughly 95% real fits; the misses found during review (technicians, AP clerks, data privacy, laboratory data, safety reporting) were fixed and are covered by tests.

Recovered is not the same as published. Each recovered job still goes through employer identity, availability, location and freshness checks. Direct ATS rows usually already have employer evidence; 880 feed rows will mostly join the existing verification backlog (C4).

Checks: all 308 tests (2 new), typecheck, lint and production build pass.

## Hosted result

First hosted refresh after merge: [run 47406222488](https://github.com/nothenrynguyen/empluzzed/actions/runs/47406222488), completed 19:18 UTC December 4 (11:18 am PST), snapshot `9b0645f`. Compared with the 18:21 UTC refresh before merge (`11ca778`):

| Measure | Before | After | Change |
|---|---|---|---|
| Screening exclusions for role | 4,433 | 3,299 | -1,134 |
| Current jobs | 6,378 | 6,908 | +530 |
| Pending verification | 6,954 | 7,572 | +618 |
| Tracked opportunities | 7,029 | 7,559 | +538 added, -8 removed |

The role drop matches the local replay (about 1,100). 545 job IDs are newly published; the most common tags among them are AI/ML (91), Civil (85), Marketing / Sales (67), Data Science (65), IT (48) and Operations / Supply Chain (45). A 25-title sample of the new listings showed no out-of-scope roles. The other recovered roles wait on employer verification, which C4 is draining.

## Next

1. Done: hosted result recorded above.
2. Done in the same PR: the top-bar change (U1): split Business into Operations / Supply Chain and Marketing / Sales, and remove Graduate Programs (its titles belong in their own categories), using post-recovery counts.
