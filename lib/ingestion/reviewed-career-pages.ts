import { load } from "../html";
import { classifyListingResponse } from "../listing-health";
import { isEarlyCareerTitle } from "../ats-boards";
import { hasRequiredExperienceConflict } from "../early-career-evidence";
import { canonicalizeUrl, type CandidateJob } from "../source-normalization";
import { sourceReviewHoldIdentity } from "./source-review-holds";
import { inBatches } from "./concurrency";

type Brand = "TikTok" | "ByteDance";
type Posting = { company: Brand; url: string; title: string; location: string; description: string };
export type ParseFailure = "not-official" | "closed" | "title-missing" | "title-mismatch" | "apply-link-missing" | "location-missing" | "fields-missing" | "not-early-career" | "experience-conflict";
// A compact description of a page that returned 200 but did not parse, so a
// silent markup change is visible in the published state instead of only as
// disappearing jobs. Public page text only, capped in length.
export type PageShape = { bytes: number; title: string; h1: string; h2: string; applyLinks: string[]; applyText?: string[]; labels: string[]; nearTitle?: string[]; nextData: boolean };
export type CareerPageState = Record<string, { checkedAt: string; parserVersion?: number; targetUrl?: string; httpStatus?: number | null; closed?: boolean; posting?: Posting; parseFailure?: ParseFailure; pageShape?: PageShape }>;
const PARSER_VERSION = 4;
const evidence = new WeakMap<CandidateJob, string>();
export const careerPageEvidenceAt = (row: CandidateJob) => evidence.get(row);
const brandFor = (name: string): Brand | null => name.trim().toLowerCase() === "tiktok" ? "TikTok" : name.trim().toLowerCase() === "bytedance" ? "ByteDance" : null;

export function officialCareerReference(value: string) {
  try {
    const url = new URL(value);
    if (url.protocol !== "https:" || url.username || url.password || url.port) return null;
    const company = url.hostname === "lifeattiktok.com" ? "TikTok" : url.hostname === "joinbytedance.com" ? "ByteDance" : null;
    const id = url.pathname.match(/^\/search\/(\d{16,22})\/?$/)?.[1];
    return company && id ? { company: company as Brand, id, url: `${url.origin}/search/${id}` } : null;
  } catch { return null; }
}

export function needsCareerPageEvidence(row: CandidateJob) {
  if (!brandFor(row.company)) return false;
  if (officialCareerReference(row.applyUrl)) return true;
  try { const u=new URL(row.applyUrl); return u.protocol === "https:" && !u.username && !u.password && !u.port
    && u.hostname === "go.vansh.nyc" && /^\/[a-z0-9]{1,12}$/i.test(u.pathname); } catch { return false; }
}

export function parseOfficialCareerPage(url: string, html: string): Posting | null {
  const result=diagnoseOfficialCareerPage(url,html);
  return "posting" in result ? result.posting : null;
}

// December 2026 TikTok header: the h1 is followed by unlabeled short texts,
// [team, location, employment type], e.g. "R&D", "San Jose", "Regular". Take
// the text directly before a known employment type, and only if it reads as
// a place name, so a layout change fails closed instead of guessing.
const EMPLOYMENT_TYPE=/^(?:regular|intern|internship|full[- ]time|part[- ]time|contract|temporary)$/i;
function headerLocation($: ReturnType<typeof load>, h1: ReturnType<ReturnType<typeof load>>) {
  const texts=h1.parent().find("*").toArray().filter(e=>!$(e).children().length && !$(e).is("a,button")).map(e=>$(e).text().trim()).filter(Boolean);
  const start=texts.indexOf(h1.text().trim());
  if (start<0) return "";
  const after=texts.slice(start+1,start+5);
  const type=after.findIndex(text=>EMPLOYMENT_TYPE.test(text));
  const location=type>0 ? after[type-1] : "";
  return /^[\p{L}][\p{L} .,'()-]{1,58}$/u.test(location) && !EMPLOYMENT_TYPE.test(location) ? location : "";
}

export function diagnoseOfficialCareerPage(url: string, html: string): { posting: Posting } | { failure: ParseFailure; shape: PageShape } {
  const ref = officialCareerReference(url);
  const $=load(html);
  const clip=(value: string, max=120)=>value.replace(/\s+/g," ").trim().slice(0,max);
  const shape=(): PageShape=>({ bytes: html.length, title: clip($("title").first().text()), h1: clip($("h1").first().text()), h2: clip($("h2").first().text()),
    applyLinks: [...new Set($("a").toArray().map(e=>$(e).attr("href")??"").filter(href=>/apply|resume/i.test(href)))].slice(0,3).map(href=>clip(href,200)),
    applyText: [...new Set($("a,button").toArray().filter(e=>/apply|resume/i.test(($(e).attr("href")??"")+" "+$(e).text())).map(e=>clip($(e).text(),40)))].slice(0,3),
    labels: [...new Set($("p,h1,h2,h3,h4,dt,span").toArray().map(e=>clip($(e).text(),40)).filter(text=>/^(?:location|responsibilities|qualifications|job description|requirements)\b/i.test(text)))].slice(0,8),
    // Short texts right after the job heading, where the 2026-12 layout shows
    // location and job type without a "Location:" label.
    nearTitle: $("h1").first().parent().find("*").toArray().filter(e=>!$(e).children().length).map(e=>clip($(e).text(),60)).filter(Boolean).slice(0,8),
    nextData: html.includes("__NEXT_DATA__") });
  const fail=(failure: ParseFailure)=>({ failure, shape: shape() });
  if (!ref) return fail("not-official");
  // React streams completed career content in hidden S:n containers, then
  // moves it into visible template slots. Resolve only literal completed
  // segment moves emitted by this page, in order. Never execute page scripts
  // or reveal arbitrary/unreferenced hidden content.
  const scripts=$("script").toArray().map(node=>$(node).text());
  if (scripts.some(script=>/\$RC\s*=\s*function/.test(script)) && scripts.some(script=>/\$RC\("B:\d+","S:\d+"\)/.test(script))) {
    for(const script of scripts) for(const match of script.matchAll(/\$(RS|RC)\("([BPS]:\d+)","([BPS]:\d+)"\)/g)) {
      const source=match[1]==="RS"?match[2]:match[3], target=match[1]==="RS"?match[3]:match[2];
      if(!/^S:\d+$/.test(source) || !(match[1]==="RS"?/^P:\d+$/:/^B:\d+$/).test(target))continue;
      const segment=$(`div[hidden][id="${source}"]`), slot=$(`template[id="${target}"]`);
      if(segment.length!==1 || slot.length!==1 || segment.find(`template[id="${target}"]`).length)continue;
      slot.replaceWith(segment.contents());segment.remove();
    }
  }
  $("script,style,template,noscript,[hidden],[aria-hidden='true']").remove();
  if(classifyListingResponse(200,$.html())==="closed")return fail("closed");
  // Two layouts. Original: the job title is the first h2 and equals <title>.
  // December 2026 TikTok: the job title is the first h1, the first h2 is a
  // generic "Explore Jobs" heading and <title> is empty in the served HTML.
  // Either way the page must link to the application for this exact job ID.
  const pageTitle=$("title").text().trim(), h1=$("h1").first().text().trim(), h2=$("h2").first().text().trim();
  const title=h2 && pageTitle===h2 ? h2 : h1 && (!pageTitle || pageTitle===h1) ? h1 : "";
  if (!h1 && !h2) return fail("title-missing");
  if (!title) return fail("title-mismatch");
  const applyUrls=ref.company === "TikTok" ? [`https://careers.tiktok.com/resume/${ref.id}/apply`, `https://lifeattiktok.com/resume/${ref.id}/apply`]
    : [`https://jobs.bytedance.com/en/resume/${ref.id}/apply`];
  if (!$("a").toArray().some(e=>applyUrls.includes($(e).attr("href") ?? "") && /\bapply\b/i.test($(e).text()))) return fail("apply-link-missing");
  const value=(...labels:string[])=>$("p,h1,h2,h3,h4").filter((_,e)=>labels.includes($(e).text().trim())).first().next().text().trim();
  const location=value("Location:","Location") || (title===h1 ? headerLocation($, $("h1").first()) : "");
  const responsibilities=value("Responsibilities"), qualifications=value("Qualifications","Requirements");
  if (!location) return fail("location-missing");
  if (responsibilities.length<80 || qualifications.length<40) return fail("fields-missing");
  if (!isEarlyCareerTitle(title.replace(/\bgraduates\b/gi,"Graduate"),qualifications)) return fail("not-early-career");
  if (hasRequiredExperienceConflict(qualifications)) return fail("experience-conflict");
  return {posting:{company:ref.company,url:ref.url,title,location,description:`Responsibilities\n${responsibilities}\nQualifications\n${qualifications}`}};
}

export async function enrichReviewedCareerPages(candidates: CandidateJob[], state: CareerPageState, now: Date,
  fetcher: typeof fetch=fetch, holds=new Set<string>(), limit=25) {
  const nowMs=now.getTime();
  if (!state || typeof state!=="object" || Array.isArray(state) || Object.values(state).some(x=>!x || !Number.isFinite(Date.parse(x.checkedAt)) || Date.parse(x.checkedAt)>nowMs)) throw new Error("Invalid reviewed-career observation state");
  const eligible=[...new Map(candidates.filter(row=>row.sourceActive!==false && needsCareerPageEvidence(row) && !holds.has(sourceReviewHoldIdentity(row.applyUrl)??""))
    .map(row=>[canonicalizeUrl(row.applyUrl)!,row])).entries()];
  const next=structuredClone(state);
  const parserRetry=(key:string)=>state[key]?.httpStatus===200 && !state[key]?.posting && !state[key]?.closed && state[key]?.parserVersion!==PARSER_VERSION;
  const recentParserRetry=(key:string)=>parserRetry(key) && nowMs-Date.parse(state[key].checkedAt)<3600_000;
  const waiting=eligible.filter(([key])=>parserRetry(key) || !state[key] || nowMs-Date.parse(state[key].checkedAt)>=(state[key].posting?12:1)*3600_000)
    .sort(([a],[b])=>Number(recentParserRetry(b))-Number(recentParserRetry(a)) || Number(!!state[b]?.posting)-Number(!!state[a]?.posting)
      || Number(parserRetry(b))-Number(parserRetry(a))
      || (parserRetry(a)&&parserRetry(b)?-1:1)*(Date.parse(state[a]?.checkedAt??"1970-01-01")-Date.parse(state[b]?.checkedAt??"1970-01-01")) || a.localeCompare(b));
  const queues=[...Map.groupBy(waiting,([,row])=>brandFor(row.company)).values()];
  const due: typeof waiting=[];
  while(due.length<limit && queues.some(queue=>queue.length)) for(const queue of queues) {
    if(due.length>=limit)break;
    const row=queue.shift();if(row)due.push(row);
  }
  const selectedKeys = new Set(due.map(([key]) => key));
  const queue = {
    eligible: eligible.length, renewalDue: waiting.filter(([key]) => !!state[key]?.posting).length,
    otherDue: waiting.filter(([key]) => !state[key]?.posting).length,
    selectedRenewals: due.filter(([key]) => !!state[key]?.posting).length,
    selectedOther: due.filter(([key]) => !state[key]?.posting).length,
    parseFailures: [] as { employer: string; failure: ParseFailure; pages: number }[],
    byEmployer: [...Map.groupBy(waiting, ([, row]) => brandFor(row.company) ?? "unknown")].map(([employer, rows]) => ({
      employer, due: rows.length, renewalDue: rows.filter(([key]) => !!state[key]?.posting).length,
      selected: rows.filter(([key]) => selectedKeys.has(key)).length,
      selectedRenewals: rows.filter(([key]) => selectedKeys.has(key) && !!state[key]?.posting).length,
    })),
  };
  let requests=0;
  await inBatches(due,4,async([key,row])=>{
    next[key]={checkedAt:now.toISOString(),parserVersion:PARSER_VERSION,httpStatus:null};
    try {
      let ref=officialCareerReference(row.applyUrl);
      if (!ref) {
        requests++;
        const response=await fetcher(row.applyUrl,{redirect:"manual",signal:AbortSignal.timeout(10_000)});
        if (![301,302,303,307,308].includes(response.status)) return;
        const location=response.headers.get("location");
        ref=location?officialCareerReference(location):null;
      }
      if (!ref || ref.company!==brandFor(row.company) || holds.has(sourceReviewHoldIdentity(ref.url)??"")) return;
      next[key].targetUrl=ref.url;
      requests++;
      const response=await fetcher(ref.url,{redirect:"error",signal:AbortSignal.timeout(10_000)});
      next[key].httpStatus=response.status;
      if (!response.ok) return;
      const body=await response.text();
      if(classifyListingResponse(response.status,body)==="closed"){next[key].closed=true;return;}
      const parsed=diagnoseOfficialCareerPage(ref.url,body);
      if ("posting" in parsed) next[key].posting=parsed.posting;
      else { next[key].parseFailure=parsed.failure; next[key].pageShape=parsed.shape; }
    } catch { /* Inconclusive results stay pending, never successful by HTTP alone. */ }
  });
  // Pages fetched this run that answered 200 but did not parse, by stage and
  // employer. A non-zero count across a whole employer means its markup moved.
  queue.parseFailures=
    [...Map.groupBy(due.filter(([key])=>next[key]?.parseFailure),([key,row])=>`${brandFor(row.company)}|${next[key].parseFailure}`)]
      .map(([group,rows])=>{const [employer,failure]=group.split("|");return {employer,failure:failure as ParseFailure,pages:rows.length};})
      .sort((a,b)=>b.pages-a.pages);
  const dueKeys=new Set(due.map(([key])=>key)), verified=new Set<string>(), reused=new Set<string>();
  const rows=candidates.map(row=>{
    const key=canonicalizeUrl(row.applyUrl),record=key?next[key]:null,posting=record?.posting;
    const target=record?.targetUrl?officialCareerReference(record.targetUrl):null;
    const pending=row.sourceActive!==false && target && target.company===brandFor(row.company) && record && nowMs-Date.parse(record.checkedAt)<24*3600_000
      && !holds.has(sourceReviewHoldIdentity(row.applyUrl)??"") && !holds.has(sourceReviewHoldIdentity(target.url)??"")?{...row,applyUrl:target.url}:row;
    if (row.sourceActive===false || !needsCareerPageEvidence(row) || !record || !posting || posting.company!==brandFor(row.company)
      || officialCareerReference(posting.url)?.company!==posting.company || !posting.title || !posting.location || !posting.description
      || typeof posting.title!=="string" || typeof posting.location!=="string" || typeof posting.description!=="string"
      || !isEarlyCareerTitle(posting.title.replace(/\bgraduates\b/gi,"Graduate"),posting.description) || hasRequiredExperienceConflict(posting.description)
      || nowMs-Date.parse(record.checkedAt)>=24*3600_000 || holds.has(sourceReviewHoldIdentity(row.applyUrl)??"") || holds.has(sourceReviewHoldIdentity(posting.url)??"")) return pending;
    const result={...row,company:posting.company,title:posting.title,location:posting.location,applyUrl:posting.url,
      // A feed's table label cannot override the verified employer's explicit
      // employment type. Keep graduate jobs out of the internship collection.
      category:/\bintern(?:ship)?\b|\bco-?op\b/i.test(posting.title)?"Internship"
        :/\bgraduates?\b|\bnew (?:college )?grad\b/i.test(posting.title)?"New grad":row.category,
      rawText:posting.description,sourceActive:true};
    evidence.set(result,record.checkedAt); (dueKeys.has(key!)?verified:reused).add(posting.url); return result;
  });
  const observations=Object.values(next).flatMap(record=>{
    const url=record.targetUrl??record.posting?.url;
    return url && officialCareerReference(url)?[{url,checkedAt:record.checkedAt,httpStatus:record.httpStatus??null,
      status:record.posting?"live" as const:record.closed || [404,410].includes(record.httpStatus??0)?"closed" as const:"unknown" as const}]:[];
  });
  return {candidates:rows,state:next,requests,attempted:due.length,verified:verified.size,reused:reused.size,observations,queue};
}
