import type {PublicJob} from './jobs';
import {BOARD_TIME_ZONE} from './job-date-window';
const format=(timeZone:string)=>new Intl.DateTimeFormat('en-US',{month:'short',day:'numeric',year:'numeric',timeZone});
const postedFormatter=format('UTC');
const addedFormatter=format(BOARD_TIME_ZONE);
export function listingDateDisplay(job:Pick<PublicJob,'postedAt'|'postedAtSource'|'firstPublishedAt'>,added=false){
  const posted=Date.parse(job.postedAt);
  const sourceExplanation=job.postedAtSource==='first_seen'
    ? 'When empluzzed first found this listing. The employer may have posted it earlier.'
    : job.postedAtSource==='relative_derived'
      ? 'Estimated from a relative source date, such as 3 days ago.'
      : 'Date supplied by the listing source. It may reflect publication or creation.';
  const value=added?job.firstPublishedAt:job.postedAt;
  const timestamp=Date.parse(value??'');
  // Date-only sources are stored as midnight UTC, so they stay on their calendar day. Real timestamps are shown
  // in Pacific time, the same day boundary New today and This week use.
  const formatter=added||job.postedAtSource!=='date_only'?addedFormatter:postedFormatter;
  const text=Number.isFinite(timestamp)?formatter.format(timestamp):'Date unavailable';
  const explanation=added
    ? `Added to Empluzzed in Pacific time. Original posting/source date: ${Number.isFinite(posted)?(job.postedAtSource==='date_only'?postedFormatter:addedFormatter).format(posted):'unavailable'}. ${sourceExplanation}`
    : sourceExplanation;
  return {text,dateTime:Number.isFinite(timestamp)?value:undefined,explanation};
}
