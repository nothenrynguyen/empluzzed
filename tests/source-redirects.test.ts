import test from 'node:test';
import assert from 'node:assert/strict';
import {resolveSourceRedirects,applyVerifiedRedirects,originalPostingLink,originalDestination,withDirectApplyLinks,PUBLISHED_DREAMWORK_BUDGET,sourceRedirectBudget,reviewedBoardCompanies,DEFAULT_SOURCE_REDIRECT_BUDGET,MAX_SOURCE_REDIRECT_BUDGET,UNSUPPORTED_RECHECK_DAYS,destinationFamily} from '../lib/ingestion/source-redirects';
import {discoverAtsBoard,type AtsBoardResult} from '../lib/ats-boards';
import {jobIdentity,type CandidateJob} from '../lib/source-normalization';
import {sourceReviewHoldIdentity} from '../lib/ingestion/source-review-holds';
const now=new Date('2026-11-19T07:00:00Z'),source='Licensed Vansh feed',allowed=new Set([source]);
const row={company:'Acme',title:'Software Engineering Intern',applyUrl:'https://go.vansh.nyc/ABC?s=A',source,rawText:'Unverified source text',category:'Internship'} as CandidateJob;
const target='https://job-boards.greenhouse.io/acme/jobs/1234567';
const redirect=(location=target,status=302)=>(async()=>new Response(null,{status,headers:{location}})) as typeof fetch;

test('short-link resolution grants discovery only; exact eligible employer data is required',async()=>{
  const resolved=await resolveSourceRedirects([row],{},allowed,now,redirect());
  assert.equal(resolved.requests,1);assert.equal(resolved.discovered[0].applyUrl,target);
  assert.equal(applyVerifiedRedirects([row],resolved.targets,new Map()).candidates[0].applyUrl,row.applyUrl);
  const board=discoverAtsBoard(target,'Acme','Direct ATS')!;
  const posting={...row,applyUrl:target,title:'Employer Software Engineer Intern',rawText:'Employer qualifications',source:'Direct ATS'};
  const boards=new Map([[board.id,{board,jobs:[posting],liveIdentities:new Set([jobIdentity(target)!])} as AtsBoardResult]]);
  const applied=applyVerifiedRedirects([row],resolved.targets,boards);
  assert.equal(applied.enriched,1);assert.equal(applied.candidates[0].title,posting.title);
  assert.equal(applied.candidates[0].rawText,posting.rawText);assert.equal(applied.candidates[0].source,source);
});

test('redirects never follow Workday, unreviewed services, credentials or private addresses',async()=>{
  for(const destination of ['https://acme.wd1.myworkdayjobs.com/External/job/A/Intern_JR-1','https://jobright.ai/job/1','http://127.0.0.1/',
    'https://user:pass@job-boards.greenhouse.io/acme/jobs/1234567','https://job-boards.greenhouse.io.evil.example/acme/jobs/1234567']){
    const r=await resolveSourceRedirects([row],{},allowed,now,redirect(destination));
    assert.equal(r.requests,1);assert.equal(r.targets.size,0);
  }
});

test('source permission, source closures, published IDs and holds constrain resolution',async()=>{
  for(const [rows,names,holds,published]of [
    [[row],new Set<string>(),new Set<string>(),new Set<string>()],
    [[{...row,sourceActive:false}],allowed,new Set<string>(),new Set<string>()],
    [[row],allowed,new Set([sourceReviewHoldIdentity(row.applyUrl)!]),new Set<string>()],
    [[row],allowed,new Set<string>(),new Set([jobIdentity(row.applyUrl)!])],
  ] as const){const r=await resolveSourceRedirects([...rows],{},names,now,redirect(),holds,published);assert.equal(r.requests,0);}
  const targetHold=await resolveSourceRedirects([row],{},allowed,now,redirect(),new Set([sourceReviewHoldIdentity(target)!]));
  assert.equal(targetHold.targets.size,0);
});

test('mapping reuse makes no requests; failed rechecks clear mappings and rate limits stop the batch',async()=>{
  const first=await resolveSourceRedirects([row],{},allowed,now,redirect());
  const cached=await resolveSourceRedirects([row],first.state,allowed,new Date(now.getTime()+3600000),redirect());
  assert.equal(cached.requests,0);assert.equal(cached.targets.size,1);
  const failed=await resolveSourceRedirects([row],first.state,allowed,new Date(now.getTime()+8*86400000),redirect(target,503));
  assert.equal(failed.targets.size,0);
  const rows=Array.from({length:10},(_,i)=>({...row,applyUrl:'https://go.vansh.nyc/A'+i}));
  const limited=await resolveSourceRedirects(rows,{},allowed,now,redirect(target,429),new Set(),new Set(),5);
  assert.ok(limited.requests<=2);assert.equal(limited.targets.size,0);
  const capped=await resolveSourceRedirects(rows,{},allowed,now,redirect(),new Set(),new Set(),3);
  assert.equal(capped.requests,3);
});

test('licensed Dreamwork pages expose only an unambiguous visible original-posting link',async()=>{
  const html=`<h1>Software Engineering Intern</h1><a class="job-original-link" href="${target}">View original posting</a>`;
  assert.equal(originalPostingLink(html),target);
  assert.equal(originalPostingLink(`<div hidden>${html}</div>`),null);
  assert.equal(originalPostingLink(html+`<a class="job-original-link" href="https://evil.example">View original posting</a>`),null);
  assert.equal(originalPostingLink(html+'<p>This job is no longer available</p>'),null);
  const dream={...row,source:'Licensed Dreamwork feed',applyUrl:'https://www.dreamworkhq.com/job/e4750740-bbd4-498b-9bef-85a5126fbef8'};
  const f=(async()=>new Response(html)) as typeof fetch;
  const denied=await resolveSourceRedirects([dream],{},allowed,now,f);
  assert.equal(denied.requests,0);
  const result=await resolveSourceRedirects([dream],{},allowed,now,f,new Set(),new Set(),100,new Set([dream.source]));
  assert.equal(result.requests,1);assert.equal(result.targets.size,1);
});

test('the shared discovery budget balances source types without fetching destinations',async()=>{
  const dream={...row,source:'Licensed Dreamwork feed',applyUrl:'https://www.dreamworkhq.com/job/e4750740-bbd4-498b-9bef-85a5126fbef8'};
  const calls:string[]=[];
  const f=(async(value:unknown)=>{const url=String(value);calls.push(url);return url.includes('dreamworkhq.com')
    ?new Response(`<a class="job-original-link" href="${target}">View original posting</a>`):new Response(null,{status:302,headers:{location:target}});}) as typeof fetch;
  const result=await resolveSourceRedirects([row,{...row,applyUrl:'https://go.vansh.nyc/DEF'},dream],{},allowed,now,f,new Set(),new Set(),2,new Set([dream.source]));
  assert.equal(result.requests,2);assert.ok(calls.some(url=>url.includes('dreamworkhq.com')));
  assert.ok(calls.every(url=>!url.includes('greenhouse.io')));
});

test('the redirect budget defaults to 150, honors overrides and never exceeds the reviewed ceiling',()=>{
  assert.equal(DEFAULT_SOURCE_REDIRECT_BUDGET,150);
  assert.equal(sourceRedirectBudget({}),150);
  assert.equal(sourceRedirectBudget({SOURCE_REDIRECT_BUDGET:'120'}),120);
  assert.equal(sourceRedirectBudget({SOURCE_REDIRECT_BUDGET:'500'}),MAX_SOURCE_REDIRECT_BUDGET);
  assert.equal(sourceRedirectBudget({SOURCE_REDIRECT_BUDGET:'0'}),1);
  for(const bad of ['','-5','1e3','abc','150.5'])assert.equal(sourceRedirectBudget({SOURCE_REDIRECT_BUDGET:bad}),150);
});

test('reviewed board companies include pinned seeds and recently healthy history only',()=>{
  const companies=reviewedBoardCompanies([
    {company:'Acme, Inc.'},
    {company:'Fresh Co',lastHealthyAt:'2026-11-18T00:00:00Z'},
    {company:'Stale Corp',lastHealthyAt:'2026-09-01T00:00:00Z'},
    {company:'Never Healthy',lastHealthyAt:null},
  ],now);
  assert.deepEqual([...companies].sort(),['acme','fresh']);
});

test('employers with reviewed boards are checked first, oldest first within each group',async()=>{
  const rows=['Zeta','Acme','Beta','Acme'].map((company,i)=>({...row,company,applyUrl:`https://go.vansh.nyc/P${i}`}));
  const saved={'https://go.vansh.nyc/P0':{checkedAt:'2026-11-10T00:00:00Z',target:null}};
  const calls:string[]=[];
  const f=(async(value:unknown)=>{calls.push(String(value));return new Response(null,{status:302,headers:{location:target}});}) as typeof fetch;
  const result=await resolveSourceRedirects(rows,saved,allowed,now,f,new Set(),new Set(),2,new Set(),new Set(['acme']));
  assert.deepEqual(calls.sort(),['https://go.vansh.nyc/P1','https://go.vansh.nyc/P3']);
  assert.equal(result.prioritized,2);assert.equal(result.resolved,2);assert.equal(result.budget,2);assert.equal(result.throttled,false);
  const plain=await resolveSourceRedirects(rows,saved,allowed,now,f,new Set(),new Set(),1);
  assert.equal(plain.prioritized,0);
});

test('rate limits are reported as throttled with no resolved targets',async()=>{
  const rows=Array.from({length:4},(_,i)=>({...row,applyUrl:'https://go.vansh.nyc/T'+i}));
  const limited=await resolveSourceRedirects(rows,{},allowed,now,redirect(target,429),new Set(),new Set(),4);
  assert.equal(limited.throttled,true);assert.equal(limited.resolved,0);
});

test('links to unsupported hiring systems are recorded by system and rechecked every two weeks, not daily',async()=>{
  const workday='https://acme.wd1.myworkdayjobs.com/External/job/A/Intern_JR-1';
  const first=await resolveSourceRedirects([row],{},allowed,now,redirect(workday));
  assert.equal(first.targets.size,0);
  assert.equal(Object.values(first.state)[0].unsupported,'myworkdayjobs.com');
  assert.deepEqual(first.unsupported,[{host:'myworkdayjobs.com',rows:1}]);
  assert.equal(first.unsupportedRows,1);
  const later=(days:number)=>new Date(now.getTime()+days*86400_000);
  assert.equal((await resolveSourceRedirects([row],first.state,allowed,later(2),redirect(workday))).requests,0);
  assert.equal((await resolveSourceRedirects([row],first.state,allowed,later(UNSUPPORTED_RECHECK_DAYS),redirect(workday))).requests,1);
  const failed=await resolveSourceRedirects([row],{},allowed,now,(async()=>{throw new Error('network');}) as typeof fetch);
  assert.equal(Object.values(failed.state)[0].unsupported,undefined);
  assert.equal((await resolveSourceRedirects([row],failed.state,allowed,later(1),redirect())).requests,1);
  const moved=await resolveSourceRedirects([row],first.state,allowed,later(UNSUPPORTED_RECHECK_DAYS),redirect());
  assert.equal(moved.targets.size,1);assert.equal(moved.unsupportedRows,0);
});

test('destination families group hiring systems and ignore non-web links',()=>{
  assert.equal(destinationFamily('https://acme.wd5.myworkdayjobs.com/x'),'myworkdayjobs.com');
  assert.equal(destinationFamily('https://careers-acme.icims.com/jobs/1/job'),'icims.com');
  assert.equal(destinationFamily('https://www.tesla.com/careers/search/job/1'),'www.tesla.com');
  assert.equal(destinationFamily('mailto:jobs@acme.example'),null);
});

test('published Dreamwork listings learn the employer link their page names, for the Apply button only',async()=>{
  const workday='https://acme.wd1.myworkdayjobs.com/External/job/Remote/Intern_JR-1';
  const page='https://www.dreamworkhq.com/job/e4750740-bbd4-498b-9bef-85a5126fbef8';
  const dream={...row,source:'Licensed Dreamwork feed',applyUrl:page};
  const dw=new Set([dream.source]),published=new Set([jobIdentity(page)!]);
  const calls:string[]=[];
  const f=(async(value:unknown)=>{calls.push(String(value));return new Response(`<a class="job-original-link" href="${workday}">View original posting</a>`);}) as typeof fetch;
  const first=await resolveSourceRedirects([dream],{},allowed,now,f,new Set(),published,100,dw);
  assert.equal(first.requests,1);assert.equal(first.publishedChecked,1);
  assert.equal(first.discovered.length,0);assert.equal(first.targets.size,0);
  assert.equal(first.originals.get(page),workday);
  assert.ok(calls.every(url=>url===page),'the employer destination itself is never fetched');
  // Cached for a week; a failed recheck keeps the known link; a closed page clears it.
  const cached=await resolveSourceRedirects([dream],first.state,allowed,new Date(now.getTime()+3*86400000),f,new Set(),published,100,dw);
  assert.equal(cached.requests,0);assert.equal(cached.originals.get(page),workday);
  const later=new Date(now.getTime()+8*86400000);
  const failed=await resolveSourceRedirects([dream],first.state,allowed,later,(async()=>new Response('',{status:503})) as typeof fetch,new Set(),published,100,dw);
  assert.equal(failed.requests,1);assert.equal(failed.originals.get(page),workday);
  const closed=await resolveSourceRedirects([dream],first.state,allowed,later,(async()=>new Response('<p>This job is no longer available</p>')) as typeof fetch,new Set(),published,100,dw);
  assert.equal(closed.originals.size,0);
  // Held sources and the separate published budget still apply.
  const held=await resolveSourceRedirects([dream],{},allowed,now,f,new Set([sourceReviewHoldIdentity(page)!]),published,100,dw);
  assert.equal(held.requests,0);
  const many=Array.from({length:PUBLISHED_DREAMWORK_BUDGET+5},(_,i)=>({...dream,applyUrl:`https://www.dreamworkhq.com/job/e4750740-bbd4-498b-9bef-${String(i).padStart(12,'0')}`}));
  const capped=await resolveSourceRedirects(many,{},allowed,now,f,new Set(),new Set(many.map(r=>jobIdentity(r.applyUrl)!)),1,dw);
  assert.equal(capped.requests,PUBLISHED_DREAMWORK_BUDGET);
});

test('original links must be safe employer destinations and only replace the Apply target',()=>{
  assert.equal(originalDestination('https://jobs.example.com/apply/1#top'),'https://jobs.example.com/apply/1');
  for(const bad of [null,'javascript:alert(1)','http://jobs.example.com/1','https://u:p@jobs.example.com/1','https://jobs.example.com:8443/1',
    'https://www.dreamworkhq.com/job/x','/job/other','https://localhost/'])assert.equal(originalDestination(bad),null,String(bad));
  const page='https://www.dreamworkhq.com/job/e4750740-bbd4-498b-9bef-85a5126fbef8';
  const jobs=[{applyUrl:page,directApplyUrl:'https://stale.example.com/1'},{applyUrl:target,directApplyUrl:'https://stale.example.com/2'},{applyUrl:page.replace('85a5','95a5')}];
  const out=withDirectApplyLinks(jobs,new Map([[page,'https://jobs.example.com/apply/1'],[target,'https://jobs.example.com/apply/2']]));
  assert.deepEqual(out,[{applyUrl:page,directApplyUrl:'https://jobs.example.com/apply/1'},{applyUrl:target},{applyUrl:page.replace('85a5','95a5')}]);
});
