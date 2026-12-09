"use client";
import type {JobDateWindow} from "@/lib/job-date-window";
const windows:ReadonlyArray<[JobDateWindow,string]>=[['all','All'],['today','New today'],['week','This week']];
export function BoardFreshnessControls({value,onChange,onReset,storageError}:{value:JobDateWindow;onChange:(value:JobDateWindow)=>void;onReset:()=>void;storageError:boolean}){
  return <div className="board-preferences-bar">
    <div className="date-window-controls">
      <div className="date-window-buttons" role="group" aria-label="Date added to Empluzzed" title="Date added to Empluzzed. Today starts at midnight Pacific; this week starts Monday.">
        {windows.map(([key,label])=><button key={key} type="button" aria-pressed={value===key} onClick={()=>onChange(key)}>{label}</button>)}
      </div>
    </div>
    <div className="remembered-filters">{storageError?<span>Filters work, but could not be remembered.</span>:null}<button type="button" onClick={onReset} title="Filters are remembered in this browser. Reset clears them. Saved jobs, application statuses and hidden companies stay unchanged.">Reset filters</button></div>
  </div>;
}
