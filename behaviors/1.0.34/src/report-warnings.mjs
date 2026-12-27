// SPDX-License-Identifier: AGPL-3.0-or-later
import {addDays,validDate} from './model.mjs';

const residentCount=rows=>new Set(rows.map(row=>row.residentKey).filter(Boolean)).size;
const countLabel=count=>`${count} ${count===1?'resident':'residents'}`;
const reportKeys=(batch,family)=>new Set([
  ...(Array.isArray(batch.residents)?batch.residents:Object.values(batch.residents??{})).map(resident=>resident.key),
  ...(batch[family]??[]).map(row=>row.residentKey)
].filter(Boolean));

// Count resident observations, including No Behaviors Observed and every order
// category/status, across all units. No unprinted resident census is inferred.
export function reportResidentWarning(store,batch,family) {
  if(!['behaviors','orders'].includes(family))return null;
  const ranges=batch.coverage?.[family]??[];
  const firstDate=ranges.map(range=>range.from).filter(validDate).sort()[0];
  if(!firstDate)return null;
  const newCount=reportKeys(batch,family).size;
  let previousCount,referenceDate,from;
  if(family==='behaviors'){
    from=addDays(firstDate,-30);referenceDate=addDays(firstDate,-1);
    previousCount=residentCount((store.behaviors??[]).filter(row=>row.date>=from&&row.date<=referenceDate));
  }else{
    // A same-date replacement is compared with its stored listing too. For an
    // older historical import, use its latest stored chronological predecessor;
    // future listings are not a baseline for that older report.
    const snapshots=new Map();
    for(const row of store.orders??[])for(const date of new Set([...(row.seenOn??[]),row.snapshotDate].filter(validDate))){
      if(date>firstDate||(row.historySeenOn??[]).includes(date))continue;
      if(!snapshots.has(date))snapshots.set(date,new Set());
      if(row.residentKey)snapshots.get(date).add(row.residentKey);
    }
    referenceDate=[...snapshots.keys()].sort().at(-1);
    previousCount=snapshots.get(referenceDate)?.size??0;
  }
  if(previousCount<10||newCount*2>=previousCount)return null;
  const message=family==='behaviors'
    ?`This Behavior Monitoring report has ${countLabel(newCount)}. Reports from the 30 days before it had ${previousCount}.`
    :`This Order Listing has ${countLabel(newCount)}. The previous Order Listing had ${previousCount}.`;
  return {family,newCount,previousCount,firstDate,referenceDate,...(from?{from}:{}),message};
}

export async function reviewResidentWarning(warning,onWarning,{signal}={}) {
  if(signal?.aborted)throw new DOMException('Import canceled','AbortError');
  if(!warning||!onWarning)return;
  // User decisions are outside the physical report-read deadline. An abort
  // still ends the import promptly, even if a caller's dialog resolves late.
  await new Promise((resolve,reject)=>{
    let settled=false;
    const finish=(error)=>{if(settled)return;settled=true;signal?.removeEventListener('abort',abort);if(error)reject(error);else resolve();};
    const abort=()=>finish(new DOMException('Import canceled','AbortError'));
    signal?.addEventListener('abort',abort,{once:true});
    Promise.resolve().then(()=>{if(signal?.aborted)throw new DOMException('Import canceled','AbortError');return onWarning(warning,{signal});})
      .then(accepted=>finish(accepted===true?null:new DOMException('Import canceled','AbortError')),error=>finish(error));
  });
}
