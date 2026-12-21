# Amazon and iCIMS terms review, December 21, 2026

Question: can the refresh read Amazon's careers site and iCIMS boards the way it reads Oracle, SmartRecruiters and Workable (C11)? The owner approved both on condition that each can be read reliably and its terms allow it.

Answer: neither reader was built. The terms fail for both, so reliability was not tested.

## Amazon

- The amazon.jobs footer links "Legal disclosures and notices", which leads to Amazon A to Z.
- The [Amazon A to Z conditions of use](https://atoz.amazon/en-us/conditions-of-use) exclude "any collection or use of any job postings, descriptions, or benefits-related information" and "any use of data mining, robots, or similar data gathering and extraction tools" from the license.
- Limit: the conditions define their scope as atoz.amazon, atoz.amazon.work and related apps. They do not name amazon.jobs, but amazon.jobs points to them and atoz.amazon now hosts Amazon job pages too.
- A [third-party review](https://github.com/jobdeputy/jobdeputy/issues/504) reports that robots.txt disallows only `/internal`. That does not override the conditions.

## iCIMS

- The [iCIMS terms of use](https://www.icims.com/legal/terms-of-use/) cover icims.com and "its related domains and subdomains", and bar using "any robot, spider or other automatic device, process, or means to access the Website for any purpose".
- Limit: they neither name nor exempt employer career portals. Those portals are icims.com subdomains, so this review treats them as covered.
- Employers' own domains that run on iCIMS (for example careers.rivian.com) were not reviewed. Each has its own terms.
- Permitted route: iCIMS offers a [standard XML feed for job boards](https://developer-community.icims.com/platform/services/standard-xml-feed-job-boards). A board requests access by form and gets OAuth credentials if approved. The page mentions no fee. It does not say clearly whether employers are included by default. Cost, terms and republication rights must be confirmed before use (see [cost policy](../COST_POLICY.md)). The owner submitted the access request on December 21, 2026; iCIMS has not replied yet.

## Existing requests to these sites

The refresh does not read either site's job list, but its availability checks do open single posting pages from licensed feeds. `data/listing-health.json` holds 57 Amazon and 643 iCIMS results; 50 and 211 of them were checked in the two days before this review. All 211 recent iCIMS checks got no HTTP response, so they currently verify nothing. Nothing was changed here: stopping them is an owner decision, because 45 of the recent Amazon checks confirm jobs as live.

## How this was checked

The cloud session could not connect to amazon.jobs or icims.com directly. The terms were read through a web fetch tool on December 21, 2026, which returns quoted excerpts, not full pages. Neither site's robots.txt could be read firsthand.
