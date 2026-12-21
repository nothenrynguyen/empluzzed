"use client";
import {BOARD_TIME_ZONE,type JobDateWindow} from "@/lib/job-date-window";
const windows:ReadonlyArray<[JobDateWindow,string]>=[['all','All'],['today','New today'],['week','This week']];
const visitFormat=new Intl.DateTimeFormat("en-US",{timeZone:BOARD_TIME_ZONE,month:"short",day:"numeric",hour:"numeric",minute:"2-digit"});
export function BoardFreshnessControls({value,lastVisit,newSinceCount,onChange,onReset,storageError}:{value:JobDateWindow;lastVisit:string|null;newSinceCount:number;onChange:(value:JobDateWindow)=>void;onReset:()=>void;storageError:boolean}){
  const visited=lastVisit?visitFormat.format(new Date(lastVisit)):null;
  return <div className="board-preferences-bar">
    <div className="date-window-controls">
      <div className="date-window-buttons" role="group" aria-label="Date added to Empluzzed" title="Date added to Empluzzed. Today starts at midnight Pacific; this week starts Monday.">
        {windows.map(([key,label])=><button key={key} type="button" aria-pressed={value===key} onClick={()=>onChange(key)}>{label}</button>)}
        {visited?<button type="button" className="since-visit-button" aria-pressed={value==='since'} onClick={()=>onChange(value==='since'?'all':'since')}
          title={`Roles added since your last visit (${visited} Pacific). Remembered in this browser only.`}>
          Since last visit <span className="since-visit-count">{newSinceCount.toLocaleString()}</span><span className="sr-only"> new {newSinceCount===1?'role':'roles'}</span>
        </button>:null}
      </div>
    </div>
    <div className="remembered-filters">{storageError?<span>Filters work, but could not be remembered.</span>:null}<button type="button" onClick={onReset} title="Filters are remembered in this browser. Reset clears them. Hidden companies stay hidden.">Reset filters</button></div>
  </div>;
}
