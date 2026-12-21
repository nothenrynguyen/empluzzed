import type {JobCollection} from "./job-board";

// Roadmap G4. The board remembers, in this browser only, when the visitor last
// looked at it, so a return visit can show what joined Empluzzed since then.
// A visit ends after 30 minutes without the board open and visible; the next
// load starts a new visit whose baseline is the end of the previous one.
export type LastVisit={version:1;lastSeenAt:string;since:string|null};
export const VISIT_GAP_MS=30*60*1000;
export const lastVisitKey=(type:JobCollection)=>`app-expo:last-visit:v1:${type}`;
const time=(value:unknown)=>typeof value==='string'&&value.length<=40&&Number.isFinite(Date.parse(value))?value:null;
export function parseLastVisit(raw:string|null):LastVisit|null {
  if(!raw||raw.length>500)return null;
  try{
    const p=JSON.parse(raw);
    const lastSeenAt=time(p?.lastSeenAt);
    if(p?.version!==1||!lastSeenAt)return null;
    const since=time(p.since);
    return {version:1,lastSeenAt,since:since&&Date.parse(since)<=Date.parse(lastSeenAt)?since:null};
  }catch{return null;}
}
export function advanceLastVisit(previous:LastVisit|null,now:Date):LastVisit {
  const at=now.toISOString();
  if(!previous)return {version:1,lastSeenAt:at,since:null};
  const last=Date.parse(previous.lastSeenAt);
  // A clock that moved backwards keeps the current visit rather than inventing a new one.
  if(now.getTime()-last>=VISIT_GAP_MS)return {version:1,lastSeenAt:at,since:previous.lastSeenAt};
  return {version:1,lastSeenAt:last>now.getTime()?previous.lastSeenAt:at,since:previous.since};
}
export function isNewSince(firstPublishedAt:string|undefined,since:string|null):boolean {
  if(!since)return false;
  const added=Date.parse(firstPublishedAt??''),baseline=Date.parse(since);
  return Number.isFinite(added)&&Number.isFinite(baseline)&&added>baseline;
}
