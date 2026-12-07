import {discoverAtsBoard,type AtsBoardResult} from "../ats-boards";
import {canonicalizeUrl,jobIdentity,type CandidateJob} from "../source-normalization";
import {sourceReviewHoldIdentity} from "./source-review-holds";
import {needsCareerPageEvidence} from "./reviewed-career-pages";
import {inBatches} from "./concurrency";
import {load} from "../html";
import {classifyListingResponse} from "../listing-health";
import {normalizeCompanyName} from "../company-quality";

/** `unsupported` keeps only the hostname of a destination we found but cannot use (not Greenhouse, Lever or Ashby).
 * `original` keeps a Dreamwork page's own "View original posting" link so its Apply button can skip Dreamwork. */
export type RedirectState=Record<string,{checkedAt:string;target:string|null;unsupported?:string;original?:string}>;
/** Already-published Dreamwork pages checked per run for their original posting link (separate from the discovery budget). */
export const PUBLISHED_DREAMWORK_BUDGET=60;
const ORIGINAL_LINK_MAX_AGE_DAYS=30;
const isDreamworkPage=(value:string)=>{try{return new URL(value).hostname==='www.dreamworkhq.com';}catch{return false;}};

/** A safe employer destination for a Dreamwork original-posting link: https, no credentials or port, not Dreamwork itself. */
export function originalDestination(value:string|null,base='https://www.dreamworkhq.com/'):string|null {
  if(!value)return null;
  try {const u=new URL(value,base);const host=u.hostname.toLowerCase();
    if(u.protocol!=='https:'||u.username||u.password||u.port||!host.includes('.')||host==='dreamworkhq.com'||host.endsWith('.dreamworkhq.com'))return null;
    u.hash='';return u.toString();}catch{return null;}
}
const DAY=86400_000;
/** A link that leads to an unsupported hiring system rarely changes; recheck it every two weeks, not daily (ROADMAP C4). */
export const UNSUPPORTED_RECHECK_DAYS=14;
/** Groups hostnames so reports read as hiring systems: every Workday tenant counts as myworkdayjobs.com. */
export function destinationFamily(value:string):string|null {
  try {const u=new URL(value);if(u.protocol!=='https:'&&u.protocol!=='http:')return null;
    const host=u.hostname.toLowerCase();
    for(const family of ['myworkdayjobs.com','icims.com','smartrecruiters.com','taleo.net','successfactors.com','oraclecloud.com','jobvite.com','workable.com','eightfold.ai','avature.net','phenompeople.com'])
      if(host===family||host.endsWith(`.${family}`))return family;
    return host;}catch{return null;}
}

/** Default per-run discovery budget (ROADMAP C4: stepped from 100 to 150). */
export const DEFAULT_SOURCE_REDIRECT_BUDGET=150;
/** Hard ceiling. Raise only after a 48-hour observation shows yield holds and runs stay well under the timeout. */
export const MAX_SOURCE_REDIRECT_BUDGET=200;

export function sourceRedirectBudget(env:Record<string,string|undefined>=process.env) {
  const raw=env.SOURCE_REDIRECT_BUDGET?.trim();
  if(!raw||!/^\d+$/.test(raw))return DEFAULT_SOURCE_REDIRECT_BUDGET;
  return Math.min(MAX_SOURCE_REDIRECT_BUDGET,Math.max(1,Number(raw)));
}

/** Employers that already have a reviewed, recently healthy direct ATS board. */
export function reviewedBoardCompanies(boards:Array<{company?:string;lastHealthyAt?:string|null}>,now=new Date()) {
  return new Set(boards.filter(board=>{
    if(!board.company)return false;
    if(board.lastHealthyAt===undefined)return true;
    const t=Date.parse(board.lastHealthyAt??'');
    return Number.isFinite(t)&&now.getTime()-t<=30*DAY;
  }).map(board=>normalizeCompanyName(board.company!)).filter(Boolean));
}
function key(row:CandidateJob,allowed:Set<string>,dreamwork:Set<string>) {
  if ((!allowed.has(row.source)&&!dreamwork.has(row.source)) || needsCareerPageEvidence(row) || row.sourceActive===false) return null;
  try {const u=new URL(row.applyUrl);return u.protocol==='https:'&&!u.username&&!u.password&&!u.port
    &&((allowed.has(row.source)&&u.hostname==='go.vansh.nyc'&&/^\/[a-z0-9]{1,12}$/i.test(u.pathname))
      ||(dreamwork.has(row.source)&&u.hostname==='www.dreamworkhq.com'&&/^\/job\/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(u.pathname)))?canonicalizeUrl(row.applyUrl):null;}catch{return null;}
}
function direct(value:string,company:string,source:string) {
  try {const u=new URL(value);return u.protocol==='https:'&&!u.username&&!u.password&&!u.port
    &&discoverAtsBoard(value,company,source)?canonicalizeUrl(value):null;}catch{return null;}
}

export function originalPostingLink(html:string):string|null {
  if(classifyListingResponse(200,html)==='closed')return null;
  const $=load(html);$('script,style,template,noscript,[hidden],[aria-hidden="true"]').remove();
  const links=new Set($('a.job-original-link').toArray().filter(node=>/^View original posting$/i.test($(node).text().trim()))
    .map(node=>$(node).attr('href')).filter((href):href is string=>!!href));
  return links.size===1?[...links][0]:null;
}

// Resolve only licensed owners' public short URLs/original-posting links. This is discovery,
// not positive listing evidence. Never fetch the resolved destination here,
// follow an unreviewed redirect or access a private/account-gated endpoint.
export async function resolveSourceRedirects(rows:CandidateJob[],saved:RedirectState,allowed:Set<string>,
  now=new Date(),fetcher:typeof fetch=fetch,holds=new Set<string>(),published=new Set<string>(),budget=DEFAULT_SOURCE_REDIRECT_BUDGET,dreamwork=new Set<string>(),
  reviewed=new Set<string>()) {
  const state=structuredClone(saved),unique=new Map<string,CandidateJob>(),publishedPages=new Map<string,CandidateJob>();
  for(const row of rows){const k=key(row,allowed,dreamwork);if(!k||holds.has(sourceReviewHoldIdentity(row.applyUrl)??''))continue;
    if(!published.has(jobIdentity(row.applyUrl)??''))unique.set(k,row);else if(isDreamworkPage(k))publishedPages.set(k,row);}
  const age=(k:string)=>{const t=Date.parse(state[k]?.checkedAt??'');return Number.isFinite(t)&&t<=now.getTime()?now.getTime()-t:Infinity;};
  for(const k of Object.keys(state))if(!unique.has(k)&&!publishedPages.has(k)&&age(k)>90*DAY)delete state[k];
  // Rows for employers with a reviewed direct board go first: a resolved target there can be
  // verified against that board in the same run. Oldest-first order is kept within each group.
  const preferred=(row:CandidateJob)=>reviewed.has(normalizeCompanyName(row.company??''))?0:1;
  const waiting=[...unique].filter(([k])=>age(k)>=(state[k]?.target?7*DAY:state[k]?.unsupported?UNSUPPORTED_RECHECK_DAYS*DAY:DAY))
    .sort(([a,ra],[b,rb])=>preferred(ra)-preferred(rb)||age(b)-age(a)||a.localeCompare(b));
  const short=waiting.filter(([k])=>new URL(k).hostname==='go.vansh.nyc');
  const pages=waiting.filter(([k])=>isDreamworkPage(k));
  const due:typeof waiting=[];
  for(let i=0;due.length<budget&&(i<short.length||i<pages.length);i++)for(const item of [short[i],pages[i]])if(item&&due.length<budget)due.push(item);
  // Published Dreamwork rows keep Dreamwork as their evidence; we only look up the employer link their page names,
  // so the Apply button can go straight there. Rechecked weekly once found.
  const publishedDue=[...publishedPages].filter(([k])=>age(k)>=(state[k]?.original?7*DAY:DAY))
    .sort(([a],[b])=>age(b)-age(a)||a.localeCompare(b)).slice(0,PUBLISHED_DREAMWORK_BUDGET);
  let requests=0,throttled=false,resolved=0;
  await inBatches([...due.map(item=>[...item,false] as const),...publishedDue.map(item=>[...item,true] as const)],2,async([k,row,isPublished])=>{
    if(throttled)return;
    requests++;const previous=state[k];
    state[k]={checkedAt:now.toISOString(),target:isPublished?previous?.target??null:null,...(isPublished&&previous?.unsupported?{unsupported:previous.unsupported}:{})};
    const keepOriginal=()=>{if(previous?.original)state[k].original=previous.original;};
    try {const r=await fetcher(k,{redirect:'manual',signal:AbortSignal.timeout(10000)});
      if(r.status===429){throttled=true;keepOriginal();return;}
      const page=isDreamworkPage(k);
      if(page&&!r.ok){keepOriginal();return;}
      const location=page?originalPostingLink(await r.text()):
        [301,302,303,307,308].includes(r.status)?r.headers.get('location'):null;
      if(!location)return;
      if(page){const original=originalDestination(location,k);if(original)state[k].original=original;}
      if(isPublished)return;
      const target=direct(location,row.company,row.source);
      if(target&&!holds.has(sourceReviewHoldIdentity(target)??'')){state[k].target=target;resolved++;}
      else if(!target){const family=destinationFamily(location);if(family)state[k].unsupported=family;}
    }catch{keepOriginal();/* A failed request is not closure: a Dreamwork original link survives it, other mappings clear. */}
  });
  const targets=new Map<string,string>();
  for(const [k,row]of unique){const target=state[k]?.target;if(target&&age(k)<30*DAY&&direct(target,row.company,row.source)
    &&!holds.has(sourceReviewHoldIdentity(target)??''))targets.set(k,target);}
  const discovered=[...unique].flatMap(([k,row])=>{const target=targets.get(k);return target?[{...row,applyUrl:target}]:[];});
  const checked=new Set(due.map(([k])=>k));
  const prioritized=due.filter(([,row])=>preferred(row)===0).length;
  // Where current feed rows lead when they cannot be used: tells us which hiring systems to support next.
  const unsupportedCounts=new Map<string,number>();
  for(const k of unique.keys()){const family=state[k]?.unsupported;if(family&&!targets.has(k))unsupportedCounts.set(family,(unsupportedCounts.get(family)??0)+1);}
  const unsupported=[...unsupportedCounts].sort((a,b)=>b[1]-a[1]||a[0].localeCompare(b[0])).slice(0,15).map(([host,rows])=>({host,rows}));
  // Employer links named by current Dreamwork pages, keyed by the page URL, for the Apply button.
  const originals=new Map<string,string>();
  for(const k of [...unique.keys(),...publishedPages.keys()]){const original=state[k]?.original;
    if(original&&isDreamworkPage(k)&&age(k)<ORIGINAL_LINK_MAX_AGE_DAYS*DAY)originals.set(k,original);}
  return {state,requests,targets,discovered,originals,publishedChecked:publishedDue.length,reused:[...targets.keys()].filter(k=>!checked.has(k)).length,
    budget,resolved,prioritized,throttled,unsupported,unsupportedRows:[...unsupportedCounts.values()].reduce((a,b)=>a+b,0)};
}

export function applyVerifiedRedirects(rows:CandidateJob[],targets:Map<string,string>,boards:Map<string,AtsBoardResult>) {
  const enriched=new Set<string>();
  const candidates=rows.map(row=>{
    const target=targets.get(canonicalizeUrl(row.applyUrl)??'');if(!target)return row;
    const board=discoverAtsBoard(target,row.company,row.source),result=board&&boards.get(board.id);
    const posting=result?.jobs.find(job=>jobIdentity(job.applyUrl)===jobIdentity(target));
    if(!posting)return row;
    enriched.add(jobIdentity(posting.applyUrl)!);return {...row,...posting,source:row.source};
  });
  return {candidates,enriched:enriched.size};
}

/** Point Apply at the employer link a Dreamwork page names. `applyUrl` stays the Dreamwork page: it is the listing's identity and evidence. */
export function withDirectApplyLinks<T extends {applyUrl:string;directApplyUrl?:string}>(jobs:T[],originals:Map<string,string>):T[] {
  return jobs.map(job=>{const {directApplyUrl:_old,...rest}=job;void _old;
    const original=isDreamworkPage(job.applyUrl)?originals.get(canonicalizeUrl(job.applyUrl)??''):undefined;
    return (original?{...rest,directApplyUrl:original}:rest) as T;});
}
