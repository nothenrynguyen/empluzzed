import assert from "node:assert/strict";
import test from "node:test";
import {advanceLastVisit,isNewSince,lastVisitKey,parseLastVisit,VISIT_GAP_MS} from "../lib/last-visit";
import {matchesJobDateWindow} from "../lib/job-date-window";
import {filterJobs} from "../lib/job-board";
import {parseBoardPreferences,serializeBoardPreferences,defaultBoardPreferences} from "../lib/board-preferences";
import type {PublicJob} from "../lib/jobs";

const at=(iso:string)=>new Date(iso);
test('A first visit records the time without a baseline',()=>{
  assert.deepEqual(advanceLastVisit(null,at('2026-12-21T08:00:00Z')),{version:1,lastSeenAt:'2026-12-21T08:00:00.000Z',since:null});
  assert.equal(lastVisitKey('internships'),'app-expo:last-visit:v1:internships');
});
test('Activity within 30 minutes continues the visit and keeps its baseline',()=>{
  const visit={version:1 as const,lastSeenAt:'2026-12-21T08:00:00.000Z',since:'2026-12-18T17:00:00.000Z'};
  const next=advanceLastVisit(visit,new Date(Date.parse(visit.lastSeenAt)+VISIT_GAP_MS-1));
  assert.equal(next.since,visit.since);
  assert.equal(next.lastSeenAt,'2026-12-21T08:29:59.999Z');
});
test('A return after 30 minutes starts a new visit from the end of the previous one',()=>{
  const visit={version:1 as const,lastSeenAt:'2026-12-21T08:00:00.000Z',since:'2026-12-18T17:00:00.000Z'};
  assert.deepEqual(advanceLastVisit(visit,at('2026-12-23T16:00:00Z')),{version:1,lastSeenAt:'2026-12-23T16:00:00.000Z',since:'2026-12-21T08:00:00.000Z'});
});
test('A clock that moved backwards does not start a visit or move the last-seen time back',()=>{
  const visit={version:1 as const,lastSeenAt:'2026-12-21T08:00:00.000Z',since:null};
  assert.deepEqual(advanceLastVisit(visit,at('2026-12-21T07:00:00Z')),visit);
});
test('Stored visits are validated',()=>{
  assert.equal(parseLastVisit(null),null);
  assert.equal(parseLastVisit('not json'),null);
  assert.equal(parseLastVisit('{"version":2,"lastSeenAt":"2026-12-21T08:00:00Z"}'),null);
  assert.equal(parseLastVisit('{"version":1,"lastSeenAt":"soon"}'),null);
  assert.deepEqual(parseLastVisit('{"version":1,"lastSeenAt":"2026-12-21T08:00:00Z","since":"2026-12-22T08:00:00Z"}'),{version:1,lastSeenAt:'2026-12-21T08:00:00Z',since:null});
  assert.deepEqual(parseLastVisit('{"version":1,"lastSeenAt":"2026-12-21T08:00:00Z","since":"2026-12-20T08:00:00Z"}'),{version:1,lastSeenAt:'2026-12-21T08:00:00Z',since:'2026-12-20T08:00:00Z'});
});
test('Only roles first published after the baseline count as new',()=>{
  const since='2026-12-20T08:00:00.000Z';
  assert.equal(isNewSince('2026-12-20T08:00:00.001Z',since),true);
  assert.equal(isNewSince('2026-12-20T08:00:00.000Z',since),false);
  assert.equal(isNewSince(undefined,since),false);
  assert.equal(isNewSince('2026-12-21T08:00:00Z',null),false);
  assert.equal(matchesJobDateWindow('2026-12-19T08:00:00Z','since',at('2026-12-21T08:00:00Z'),since),false);
  assert.equal(matchesJobDateWindow('2026-12-19T08:00:00Z','since',at('2026-12-21T08:00:00Z'),null),true);
});
test('The since-last-visit view filters the board and is not remembered across reloads',()=>{
  const job=(id:string,firstPublishedAt:string):PublicJob=>({id,company:'Example',title:'Software Engineering Intern',term:'Summer 2027',location:'New York, NY',workMode:'in_person',postedAt:'2026-11-20T12:00:00Z',postedAtSource:'exact',firstPublishedAt,applyUrl:`https://example.com/jobs/${id}`,linkedInUrl:null,category:'Software',salary:null,sources:['example'],verifiedCompany:true});
  const jobs=[job('old','2026-12-19T08:00:00Z'),job('new','2026-12-21T07:00:00Z')];
  const base={...defaultBoardPreferences(),type:'internships' as const,roleSelection:defaultBoardPreferences().role,query:'',now:at('2026-12-21T08:00:00Z')};
  assert.deepEqual(filterJobs(jobs,{...base,dateWindow:'since',since:'2026-12-20T08:00:00Z'}).map(j=>j.id),['new']);
  assert.deepEqual(filterJobs(jobs,{...base,dateWindow:'since',since:null}).map(j=>j.id).sort(),['new','old']);
  assert.equal(parseBoardPreferences(serializeBoardPreferences({...defaultBoardPreferences(),dateWindow:'since'})).dateWindow,'all');
});
