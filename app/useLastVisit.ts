"use client";
import {useEffect,useState} from "react";
import {advanceLastVisit,lastVisitKey,parseLastVisit} from "@/lib/last-visit";
import type {JobCollection} from "@/lib/job-board";

const TICK_MS=60_000;
// Returns the end of the visitor's previous visit to this board, or null on a
// first visit, when storage is unavailable, or before hydration.
export function useLastVisit(type:JobCollection):string|null {
  const [state,setState]=useState<{type:JobCollection;since:string|null}|null>(null);
  useEffect(()=>{
    const touch=()=>{
      if(document.visibilityState!=='visible')return;
      try{
        const key=lastVisitKey(type);
        const next=advanceLastVisit(parseLastVisit(window.localStorage.getItem(key)),new Date());
        window.localStorage.setItem(key,JSON.stringify(next));
        setState(current=>current?.type===type&&current.since===next.since?current:{type,since:next.since});
      }catch{setState({type,since:null});}
    };
    touch();
    const timer=window.setInterval(touch,TICK_MS);
    document.addEventListener('visibilitychange',touch);
    return()=>{window.clearInterval(timer);document.removeEventListener('visibilitychange',touch);};
  },[type]);
  return state?.type===type?state.since:null;
}
