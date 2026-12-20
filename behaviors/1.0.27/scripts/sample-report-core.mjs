// SPDX-License-Identifier: AGPL-3.0-or-later
// Source-fact projection for authored report/sample parity. This is tooling,
// not an additional import or clinical interpretation path.
export function sampleReportCoreFacts(store){
 const order=rows=>rows.sort((a,b)=>{a=JSON.stringify(a);b=JSON.stringify(b);return a<b?-1:a>b?1:0;});
 const pcc=key=>store.residents[key].pccId;
 const through=store.coverage.orders.map(range=>range.to).sort().at(-1);
 return{
  facilityName:store.facility.name,
  coverage:{behaviors:store.coverage.behaviors.map(({from,to})=>({from,to})),
   orders:through?[{from:through,to:through}]:[],prn:store.coverage.prn.map(({from,to})=>({from,to}))},
  residents:order(Object.values(store.residents).map(row=>[row.pccId,row.name,row.unit??'',row.room??''])),
  behaviors:order(store.behaviors.map(row=>[pcc(row.residentKey),row.date,row.time??'',row.behaviors.slice().sort(),
   order(row.interventions.map(attempt=>[attempt.name,attempt.outcome??null])),(row.documentedAt??'').slice(0,16),row.documentedBy??'',row.unit??'',row.room??''])),
  currentOrders:order(store.orders.filter(row=>(row.seenOn??[row.snapshotDate]).includes(through)).map(row=>
   [pcc(row.residentKey),row.drugName,row.strength,row.frequency,row.prn,row.psychotropicClass??null,row.orderText,row.status,row.revisionDate,
    row.orderDates?.[through]??row.orderDate??null])),
  prn:order(store.prn.map(row=>[pcc(row.residentKey),row.date,row.time??'',row.drugName,row.psychotropicClass??null,row.outcome??null])),
 };
}
