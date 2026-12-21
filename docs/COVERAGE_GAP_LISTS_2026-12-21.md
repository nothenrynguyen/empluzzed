# G2 coverage gap check, December 21, 2026

Repeatable with `npm run measure:list-gap` (add `-- --offline` to reuse the last capture). The script reads the two SimplifyJobs lists (Summer 2027 internships, New Grad Positions) and the four SpeedyApply 2027 SWE and AI lists, keeps postings marked open and posted in the last 120 days, and compares each with the current snapshot by apply link, Workday requisition and same title and place. It then drops postings the board would not publish anyway (location, role, ended season) and ranks the rest by employer.

These lists are used only as leads for employer names and hiring systems. Simplify and SpeedyApply have no license, so none of their rows are ingested or republished; closing a gap means reading the employer's own board.

Full employer list (1,708 rows) is written to `.cache/list-gap/list-gap-report.json` on each run. Results below are local, not a hosted measurement.

## What it means for the 5k goals

Board now: 3,440 internships and 2,828 new grad. To reach 5k each needs about +1,560 internships and +2,170 new grad.

Missing, grouped by each employer's main hiring system (per-posting counts in the summary below differ slightly because some employers use more than one):

| Can we read it | Missing postings | Employers | Next step |
|---|---|---|---|
| Workday, site not added | 1,777 | 529 | Add reviewed Workday sites (HPE, KLA, RBC, Analog Devices, Leonardo, State Street, HP, Marvell, Thales, Adobe). Top 25 alone cover about 580. |
| Board added, postings still missed | 607 | 161 | Widen search terms or early-career prefilters on existing boards (NVIDIA 41, ASML 29, CACI 27, RTX 27, GM 22). |
| Greenhouse, Lever or Ashby board not added | 227 | 165 | Cheapest wins: add to the weekly board batch (Cambridge Consultants, Coinbase, Databricks). |
| SmartRecruiters or Microsoft, single-posting checks only | 145 | 52 | A SmartRecruiters board reader (already on the Later list). |
| No reader (Amazon, Meta, Apple, Tesla, iCIMS, Oracle, Eightfold, custom sites) | 2,496 | 799 | Largest bucket but each system needs a new reader. iCIMS (364) and Oracle (335) are the biggest shared systems. |

## Ranked missing employers

Measured 2026-12-21 at 12:22 am PST (08:22 UTC) against the 11:21 pm PST December 20 snapshot. List rows posted in the last 120 days and marked open.

- Unique list postings compared: 8407
- Already on Empluzzed: 1541
- Outside board rules (location, role or ended season): 1610
- Missing and eligible: 5256 (2901 internships, 2355 new grad) across 1708 employers

Missing by hiring system: Workday 2213, Custom site 928, iCIMS 364, Oracle 335, Greenhouse 204, Amazon (own site) 194, Workable 162, Ashby 131, JazzHR 108, SmartRecruiters 89.

Missing by readability: no reader 2514, yes, Workday site not added 1707, yes, board added 661, yes, board not added 225, partly, single-posting checks only 145, likely, needs the Greenhouse board key 3, yes, board added but failing 1.

| # | Employer | Missing | Interns | New grad | On board now | Hiring system | Can we read it | Board |
|---|---|---|---|---|---|---|---|---|
| 1 | Amazon | 194 | 43 | 151 | 167 | Amazon (own site) | no reader | amazon.jobs |
| 2 | Meta | 82 | 77 | 5 | 16 | Custom site | no reader | metacareers.com |
| 3 | Hewlett Packard Enterprise | 80 | 42 | 38 | 2 | Workday | yes, Workday site not added | hpe.wd5.myworkdayjobs.com/jobsathpe, hpe.wd5.myworkdayjobs.com/acjobsite, hpe.wd5.myworkdayjobs.com/wfmathpe |
| 4 | KLA | 73 | 57 | 16 | 6 | Workday | yes, Workday site not added | kla.wd1.myworkdayjobs.com/ur, kla.wd1.myworkdayjobs.com/search, kla.wd1.myworkdayjobs.com/annarbor |
| 5 | TikTok | 62 | 41 | 21 | 185 | Custom site | no reader | lifeattiktok.com |
| 6 | Qualcomm | 60 | 29 | 31 | 0 | Eightfold | no reader | qualcomm.eightfold.ai, careers.qualcomm.com |
| 7 | Apple | 56 | 12 | 44 | 28 | Custom site | no reader | jobs.apple.com |
| 8 | Microsoft | 56 | 43 | 13 | 11 | Microsoft (own site) | partly, single-posting checks only | careers |
| 9 | Tesla | 56 | 51 | 5 | 0 | Custom site | no reader | tesla.com |
| 10 | General Dynamics Mission Systems | 52 | 32 | 20 | 1 | iCIMS | no reader | careers-gdms.icims.com |
| 11 | Keysight Technologies | 52 | 42 | 10 | 0 | Custom site | no reader | jobs.keysight.com, careers-keysight.icims.com |
| 12 | Royal Bank of Canada | 47 | 46 | 1 | 0 | Workday | yes, Workday site not added | rbc.wd3.myworkdayjobs.com/externalprivatepostingstudents, rbc.wd3.myworkdayjobs.com/rbcglobal1, rbc.wd3.myworkdayjobs.com/rbcearlytalent1 |
| 13 | Analog Devices | 44 | 30 | 14 | 2 | Workday | yes, Workday site not added | analogdevices.wd1.myworkdayjobs.com/external |
| 14 | NVIDIA | 41 | 25 | 16 | 90 | Workday | yes, board added | nvidia.wd5.myworkdayjobs.com/nvidiaexternalcareersite |
| 15 | Johns Hopkins Applied Physics Laboratory | 39 | 9 | 30 | 0 | Custom site | no reader | careers.jhuapl.edu |
| 16 | ASML | 29 | 24 | 5 | 6 | Workday | yes, board added | asml.wd3.myworkdayjobs.com/asmlext1 |
| 17 | Leonardo | 29 | 17 | 12 | 0 | Workday | yes, Workday site not added | leonardocompany.wd3.myworkdayjobs.com/leonardocareersite |
| 18 | Skyworks | 28 | 28 | 0 | 0 | Custom site | no reader | careers.skyworksinc.com |
| 19 | CACI | 27 | 12 | 15 | 51 | Workday | yes, board added | caci.wd1.myworkdayjobs.com/external |
| 20 | Rivian | 27 | 26 | 1 | 2 | iCIMS | no reader | careers.rivian.com, us-careers-rivian.icims.com |
| 21 | RTX | 27 | 3 | 24 | 601 | Workday | yes, board added | globalhr.wd5.myworkdayjobs.com/rec_rtx_ext_gateway |
| 22 | Honeywell | 26 | 26 | 0 | 1 | Oracle | no reader | ibqbjb.fa.ocs.oraclecloud.com |
| 23 | Peraton | 26 | 12 | 14 | 0 | iCIMS | no reader | careers-peraton.icims.com, peraton.jibeapply.com |
| 24 | State Street | 26 | 25 | 1 | 0 | Workday | yes, Workday site not added | statestreet.wd1.myworkdayjobs.com/global |
| 25 | BNY | 23 | 15 | 8 | 0 | Oracle | no reader | eofe.fa.us2.oraclecloud.com |
| 26 | Bask Health | 22 | 11 | 11 | 0 | Workable | no reader | apply.workable.com |
| 27 | General Motors | 22 | 20 | 2 | 9 | Workday | yes, board added | generalmotors.wd5.myworkdayjobs.com/careers_gm |
| 28 | Booz Allen | 21 | 1 | 20 | 1 | Workday | yes, board added | bah.wd1.myworkdayjobs.com/bah_jobs, bah.wd1.myworkdayjobs.com/confidential |
| 29 | HP Inc. | 21 | 13 | 8 | 7 | Workday | yes, Workday site not added | hp.wd5.myworkdayjobs.com/externalcareersite, hp.wd5.myworkdayjobs.com/exteu-ac-careersite, hp |
| 30 | Marvell | 21 | 19 | 2 | 2 | Workday | yes, Workday site not added | marvell.wd1.myworkdayjobs.com/marvellcareers, marvell.wd1.myworkdayjobs.com/marvellcareers2 |
| 31 | Micron Technology | 21 | 9 | 12 | 8 | Workday | yes, board added | micron.wd1.myworkdayjobs.com/external |
| 32 | Thales | 21 | 7 | 14 | 0 | Workday | yes, Workday site not added | thales.wd3.myworkdayjobs.com/careers, thales.wd3.myworkdayjobs.com/equest |
| 33 | Accenture | 20 | 4 | 16 | 6 | Workday | yes, Workday site not added | accenture.pinpointhq.com, accenture.wd103.myworkdayjobs.com/accenturecareers, accenturefederalservices |
| 34 | Garmin | 20 | 8 | 12 | 0 | iCIMS | no reader | careers.garmin.com, careers-garmin.icims.com |
| 35 | Honeywell Aerospace | 20 | 14 | 6 | 0 | Oracle | no reader | icfcjb.fa.ocs.oraclecloud.com |
| 36 | Adobe | 18 | 6 | 12 | 13 | Workday | yes, Workday site not added | adobe.wd5.myworkdayjobs.com/external_experienced |
| 37 | Bank of Montreal | 18 | 14 | 4 | 2 | Workday | yes, Workday site not added | bmo.wd3.myworkdayjobs.com/privileged, bmo.wd3.myworkdayjobs.com/external, bmo.wd3.myworkdayjobs.com/campus |
| 38 | Intel | 18 | 6 | 12 | 2 | Workday | yes, board added | intel.wd1.myworkdayjobs.com/external |
| 39 | Lockheed Martin | 18 | 8 | 10 | 0 | Eightfold | no reader | lockheedmartin.eightfold.ai |
| 40 | Cambridge Consultants | 17 | 8 | 9 | 0 | Greenhouse | yes, board not added | cambridgeconsultantslimited |
| 41 | Motorola Solutions | 17 | 6 | 11 | 14 | Workday | yes, board added | motorolasolutions.wd5.myworkdayjobs.com/careers |
| 42 | Noblis | 17 | 2 | 15 | 0 | iCIMS | no reader | careers.noblis.org, jobs-noblis.icims.com |
| 43 | Ralliant | 17 | 17 | 0 | 0 | Oracle | no reader | ibwujb.fa.ocs.oraclecloud.com |
| 44 | Texas Instruments | 17 | 9 | 8 | 6 | Oracle | no reader | edbz.fa.us2.oraclecloud.com |
| 45 | ByteDance | 16 | 9 | 7 | 99 | Custom site | no reader | jobs.bytedance.com |
| 46 | DocuSign | 16 | 16 | 0 | 0 | Custom site | no reader | careers.docusign.com, uscareers-docusign.icims.com |
| 47 | L3Harris Technologies | 16 | 8 | 8 | 0 | Custom site | no reader | jobs.l3harris.com |
| 48 | Medpace | 16 | 9 | 7 | 0 | iCIMS | no reader | careers.medpace.com, uscareers-medpace.icims.com |
| 49 | Snap | 16 | 5 | 11 | 0 | Workday | yes, Workday site not added | wd1.myworkdaysite.com/snap, snapchat.wd1.myworkdayjobs.com/sourced, snapchat.wd1.myworkdayjobs.com/snap |
| 50 | AeroVironment | 15 | 10 | 5 | 5 | Workday | yes, board added | avav.wd1.myworkdayjobs.com/avav |
| 51 | Aptiv | 15 | 13 | 2 | 4 | Workday | yes, board added | aptiv.wd5.myworkdayjobs.com/aptiv_careers |
| 52 | Ernst & Young | 15 | 9 | 6 | 0 | Custom site | no reader | eyglobal.yello.co, careers.ey.com |
| 53 | PayPal | 15 | 3 | 12 | 2 | Workday | yes, Workday site not added | paypal.eightfold.ai, paypal.wd1.myworkdayjobs.com/jobs |
| 54 | Intercontinental Exchange | 14 | 14 | 0 | 0 | Custom site | no reader | ice.jibeapply.com, careers-ice.icims.com |
| 55 | JP Morgan Chase | 14 | 10 | 4 | 0 | Oracle | no reader | jpmc.fa.oraclecloud.com |
| 56 | Oracle | 14 | 0 | 14 | 1 | Oracle | no reader | eeho.fa.us2.oraclecloud.com, careers.oracle.com |
| 57 | Q2 | 14 | 13 | 1 | 0 | Workday | yes, Workday site not added | q2ebanking.wd5.myworkdayjobs.com/q2 |
| 58 | Blue Origin | 13 | 8 | 5 | 6 | Workday | yes, board added | blueorigin.wd5.myworkdayjobs.com/blueorigin |
| 59 | Huawei | 13 | 13 | 0 | 0 | Custom site | no reader | huaweicanada.recruitee.com |
| 60 | M&T Bank | 13 | 1 | 12 | 0 | Workday | yes, Workday site not added | mtb.wd5.myworkdayjobs.com/campus, mtb.wd5.myworkdayjobs.com/mtb |
