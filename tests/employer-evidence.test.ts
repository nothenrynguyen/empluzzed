import { readFileSync } from "node:fs";
import { reviewedWorkdayDisplayName, reviewedWorkdaySiteMatcher } from "../lib/ingestion/reviewed-workday-sites";
import test from "node:test";
import assert from "node:assert/strict";
import trust from "../data/company-trust.json";
import { evaluateCompanyQuality, normalizeCompanyDisplayName, type CompanyTrustEntry } from "../lib/company-quality";
import { buildVerificationBacklog } from "../lib/ingestion/verification-backlog";
import { createScreeningTracker } from "../lib/ingestion/screening";
import type { CandidateJob } from "../lib/source-normalization";

test("reviewed Allegion identity stays restricted to exact career destinations and live early-career vacancies",()=>{
  const applyUrl="https://allegion.wd5.myworkdayjobs.com/careers/job/Golden-CO/Summer-Intern_JR37472-1";
  const decide=(title:string,url=applyUrl)=>evaluateCompanyQuality({name:"Allegion",title,applyUrl:url},"",[],trust as CompanyTrustEntry[]);
  assert.equal(decide("Software Engineering Intern").status,"approved");
  assert.equal(decide("Software Engineering Intern").requireLiveListing,true);
  assert.equal(decide("Software Engineer").status,"quarantined");
  for(const url of [applyUrl.replace('careers/job/','Other/job/'),applyUrl.replace('allegion.wd5','other.wd5'),applyUrl.replace('https:','http:')])
    assert.equal(decide("Software Engineering Intern",url).status,"quarantined");
});

test("Sony internship board display correction is scoped to the reviewed board and does not change job IDs", () => {
  const url="https://job-boards.greenhouse.io/usinternshipspubliccareerssite/jobs/6221769004";
  const raw="US Internships Public Careers S…";
  assert.equal(normalizeCompanyDisplayName(raw,url),"PlayStation (Sony Interactive Entertainment)");
  for(const bad of ["https://job-boards.greenhouse.io/other/jobs/1","https://evil.example/usinternshipspubliccareerssite/jobs/1",
    "https://user:pass@job-boards.greenhouse.io/usinternshipspubliccareerssite/jobs/1","http://job-boards.greenhouse.io/usinternshipspubliccareerssite/jobs/1"]) assert.equal(normalizeCompanyDisplayName(raw,bad),raw);
  assert.equal(evaluateCompanyQuality({name:raw,title:"Intern",applyUrl:url},"",[],[]).status,"quarantined");
});

test("verification backlog counts opportunities once, with acceptance and terminal exclusions winning", () => {
  const tracker=createScreeningTracker();
  const url="https://example.com/jobs/1", accepted="https://example.com/jobs/2", closed="https://example.com/jobs/3";
  for(const value of [url,accepted,closed]) tracker.record(value,"pendingVerification");
  tracker.record(closed,"closed");
  const candidates=[url,url,accepted,closed].map((applyUrl,i)=>({applyUrl,company:"Acme",source:String(i)}) as CandidateJob);
  const result=buildVerificationBacklog({candidates,acceptedUrls:[accepted],outcomeFor:tracker.opportunityOutcomeFor});
  assert.equal(result.total,1);
  assert.deepEqual(result.byEmployer,[{company:"Acme",opportunities:1}]);
});

test("backlog groups exact boards and reports the actionable pending blocker once per opportunity",()=>{
  const tracker=createScreeningTracker();
  const url="https://acme.wd1.myworkdayjobs.com/External/job/Texas/Engineer_JR-123";
  const other=url.replace('/External/','/University/');
  tracker.record(url,"pendingVerification","Employer identity has not been established.");
  tracker.record(url,"pendingVerification","Current employer listing availability could not be verified.");
  tracker.record(other,"pendingVerification","Employer identity has not been established.");
  const candidates=[url,url,other].map(applyUrl=>({company:"Acme",applyUrl}) as CandidateJob);
  const result=buildVerificationBacklog({candidates,acceptedUrls:[],outcomeFor:tracker.opportunityOutcomeFor,decisionsFor:tracker.decisionsFor});
  assert.equal(result.total,2);
  assert.deepEqual(result.byBlocker,[{key:"availability",opportunities:1},{key:"employer-identity",opportunities:1}]);
  assert.equal(result.byBoard.length,2);assert.ok(result.byBoard.some(x=>x.key.endsWith(':university')));
});

test("reviewed Martin Marietta employer approval requires early career and the exact official application site", () => {
  const registry=trust as CompanyTrustEntry[];
  const url="https://martinmarietta.wd5.myworkdayjobs.com/Martin_Marietta_Careers/job/Raleigh-NC/Intern_JR024144";
  const evaluate=(applyUrl=url,title="Data Scientist Intern",text="")=>evaluateCompanyQuality({name:"Martin Marietta",applyUrl,title},text,[],registry);
  assert.equal(evaluate().status,"approved");
  assert.equal(evaluate().requireLiveListing,true);
  for(const bad of [url.replace('Martin_Marietta_Careers','OtherSite'),url.replace('martinmarietta.wd5','fake.wd5'),
    url.replace('https:','http:'),'https://aggregator.example/job/1']) assert.equal(evaluate(bad).status,"quarantined");
  assert.equal(evaluate(url,"Senior Data Scientist").status,"quarantined");
  assert.equal(evaluate(url,"Data Scientist Intern","This position is unpaid.").status,"rejected");
});

test("reviewed Workday career sites establish employer identity only for the matching site and employer", () => {
  const matches = reviewedWorkdaySiteMatcher([
    {host: "snc.wd1.myworkdayjobs.com", site: "SNC_External_Career_Site", company: "Sierra Nevada Corporation"},
    {host: "motorolasolutions.wd5.myworkdayjobs.com", site: "Careers", company: "Motorola Solutions"},
  ]);
  const snc = "https://snc.wd1.myworkdayjobs.com/SNC_External_Career_Site/job/Plano-TX/Engineering-Intern_R0012345";
  assert.equal(matches({company: "Sierra Nevada Corporation", applyUrl: snc}), true);
  assert.equal(matches({company: "Sierra Nevada Corp", applyUrl: snc}), true);
  assert.equal(matches({company: "Motorola", applyUrl: "https://motorolasolutions.wd5.myworkdayjobs.com/en-US/Careers/job/Chicago-IL/Intern_R1"}), true);
  // A different brand on the same tenant, another site, an unreviewed tenant or a non-job page stays held.
  assert.equal(matches({company: "Juniper Networks", applyUrl: snc}), false);
  assert.equal(matches({company: "Sierra Nevada Corporation", applyUrl: snc.replace("SNC_External_Career_Site", "Other_Site")}), false);
  assert.equal(matches({company: "Sierra Nevada Corporation", applyUrl: snc.replace("snc.wd1", "other.wd1")}), false);
  assert.equal(matches({company: "Sierra Nevada Corporation", applyUrl: "https://snc.wd1.myworkdayjobs.com/SNC_External_Career_Site"}), false);
  assert.equal(matches({company: "Sierra Nevada Corporation", applyUrl: snc.replace("https:", "http:")}), false);
  assert.equal(matches({company: "Sierra Nevada Corporation", applyUrl: "not a url"}), false);
});

test("reviewed Workday aliases cover one exact spelling on one site and show the reviewed name", () => {
  const boards = [{host: "globalhr.wd5.myworkdayjobs.com", site: "REC_RTX_Ext_Gateway", company: "RTX", aliases: ["Raytheon"]},
    {host: "gaig.wd1.myworkdayjobs.com", site: "gaig_external", company: "Great American Insurance Group", aliases: ["Gaig"]}];
  const matches = reviewedWorkdaySiteMatcher(boards), display = reviewedWorkdayDisplayName(boards);
  const rtx = "https://globalhr.wd5.myworkdayjobs.com/rec_rtx_ext_gateway/job/US-CO-AURORA/Software-Engineer_01812345";
  for (const company of ["RTX", "RTX (Raytheon)", "Raytheon"]) assert.equal(matches({company, applyUrl: rtx}), true, company);
  assert.equal(display({company: "Raytheon", applyUrl: rtx}), "RTX");
  assert.equal(display({company: "RTX (Raytheon)", applyUrl: rtx}), undefined);
  assert.equal(display({company: "Gaig", applyUrl: "https://gaig.wd1.myworkdayjobs.com/gaig_external/job/Cincinnati-OH/Data-Intern_R1234"}), "Great American Insurance Group");
  // Aliases never extend by prefix, and never apply to another site.
  assert.equal(matches({company: "Raytheon Staffing", applyUrl: rtx}), false);
  assert.equal(matches({company: "Gaig", applyUrl: rtx}), false);
});

test("reviewed Workday sites are unique, complete and carry no emoji names", () => {
  const boards = JSON.parse(readFileSync("data/workday-boards.json", "utf8")) as Array<{host: string; tenant: string; site: string; company: string; aliases?: string[]}>;
  assert.equal(new Set(boards.map(board => `${board.host}/${board.site}`.toLowerCase())).size, boards.length);
  for (const board of boards) {
    assert.equal(board.host.split(".")[0], board.tenant, board.host);
    assert.doesNotMatch(board.company, /\p{Extended_Pictographic}|\p{Regional_Indicator}/u);
    assert.ok(!board.aliases?.includes(board.company), board.company);
  }
});
