// SPDX-License-Identifier: AGPL-3.0-or-later
// Printed coverage applies to the other residents. An ID withheld at intake
// cannot gain evidence of a quiet day or of zero doses from that same report.
const day=(date,n)=>new Date(Date.parse(date)+n*86400000).toISOString().slice(0,10);

function subtract(ranges,remove){
 const result=[];
 for(const range of ranges){
  let {from,to}=range;
  for(const skip of remove){
   if(skip.to<from)continue;
   if(skip.from>to)break;
   if(skip.from>from)result.push({...range,from,to:day(skip.from,-1)});
   if(skip.to>=to){from=null;break}
   from=day(skip.to,1);
  }
  if(from)result.push({...range,from,to});
 }
 return result;
}

export function residentCoverage(store,family,id){
 const ranges=store?.coverage?.[family]||[];
 if(!id||!store?.coverageGaps?.length)return ranges;
 const held=store.coverageGaps.filter(r=>r.family===family&&r.pcc===id);
 return held.length?subtract(ranges,held):ranges;
}

export function validateCoverageGaps(store,validDate){
 const rows=store.coverageGaps;
 if(rows===undefined)return;
 if(!Array.isArray(rows)||rows.length>100000||rows.some((r,i)=>
  !r||Object.keys(r).length!==4||!['behaviors','prn','alerts','orders'].includes(r.family)||
  typeof r.pcc!=='string'||!r.pcc||r.pcc!==r.pcc.trim()||r.pcc.length>1000||
  !validDate(r.from)||!validDate(r.to)||r.from>r.to||i&&r.from<rows[i-1].from))
  throw Error('A resident report coverage gap is invalid.');
}

export function updateCoverageGaps(store,before,batch,family,held){
 if(!['behaviors','prn','alerts','orders'].includes(family)||!held.size&&!before.coverageGaps?.length)return;
 const ranges=batch.coverage[family];
 const accepted=new Set(batch.residents.map(r=>r.pccId.trim()));
 const gaps=[];
 // Repair a gap only with matching rows, never by importing another person's
 // report. Retain prior coverage on overlapping dates, like the saved facts.
 for(const gap of before.coverageGaps||[]){
  if(gap.family===family&&accepted.has(gap.pcc))gaps.push(...subtract([gap],ranges));
  else gaps.push(gap);
 }
 const added=subtract(ranges,[...before.coverage[family]].sort((a,b)=>a.from.localeCompare(b.from)));
 for(const pcc of held)for(const span of added)gaps.push({family,pcc,...span});
 if(gaps.length)store.coverageGaps=gaps.sort((a,b)=>a.from.localeCompare(b.from));
 else delete store.coverageGaps;
}
