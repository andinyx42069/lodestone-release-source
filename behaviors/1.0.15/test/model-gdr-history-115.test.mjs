import test from 'node:test';
import assert from 'node:assert/strict';
import * as M from '../src/model.mjs';
import {validateFile,parseBuildingFile} from '../src/persistence.mjs';

// Authored numbered Test residents; no original report input or identifying data.
const RUN='2026-12-13';
function base(count=1){const store=M.createStore({facility:{id:'TEST-GDR-115',name:'Test Building 115'}});for(let n=1;n<=count;n++){const pccId=String(n),key=M.residentKey(store.facility.id,pccId);store.residents[key]={key,pccId,name:`Test, Resident ${String(n).padStart(2,'0')}`,unit:'Test Unit',room:String(n),longStay:false};}return store;}
const key=(store,n=1)=>M.residentKey(store.facility.id,String(n));
function order(store,date,strength='25 MG',status='Active',options={}){return {residentKey:key(store),orderText:`Quetiapine ${strength} daily`,drugName:'Quetiapine',medicationKey:'quetiapine',strength,frequency:'daily',psychotropicClass:'antipsychotic',prn:false,revisionDate:date,orderDate:date,status,snapshotDate:RUN,seenOn:[RUN],...options};}
function listing(store,rows,{run=RUN,history,snapshot,residents=[key(store)]}={}){return {facility:store.facility,residents:residents.map(id=>store.residents[id]),orders:rows.map(row=>({...row,snapshotDate:run,seenOn:[run]})),coverage:{orders:[{from:run,to:run}]},...(history===undefined?{}:{orderHistoryIncluded:history}),...(snapshot===undefined?{}:{orderSnapshotIncluded:snapshot})};}
function add(store,rows,options){return validateFile(M.mergeReports(store,listing(store,rows,options)));}
const medication=store=>M.psychotropics(store).rows[0];
const gdrFlag=store=>medication(store)?.flags.find(flag=>flag.type==='gdr');

test('day-one Discontinued50 then Active25 uses earliest OrderDate and first-year reduction date',()=>{
  let store=base();store=add(store,[order(store,'2026-01-05','50 MG','Discontinued',{revisionDate:'2026-11-30'}),order(store,'2026-06-02','25 MG','Active',{revisionDate:'2026-12-01'})]);
  const row=medication(store);assert.equal(row.started,'2026-01-05');assert.equal(row.gdr.attempts.length,1);assert.equal(row.gdr.attempts[0].date,'2026-06-02');assert.equal(row.gdr.attemptNumber,2);assert.equal(gdrFlag(store).label,'GDR 2 of 2 due by Jan 4, 2027');
  assert.deepEqual(store.coverage.orders,[{from:RUN,to:RUN}]);assert.deepEqual(store.orderHistoryCoverage,[{residentKey:key(store),from:'2024-12-13',to:RUN}]);assert.equal(row.activeOrders.length,1);assert.deepEqual(row.history.map(item=>item.status),['Discontinued','Active']);assert.deepEqual(store.orders.find(item=>item.status==='Discontinued').historySeenOn,[RUN]);
  assert.deepEqual(parseBuildingFile(JSON.stringify(store)),store);
});

test('an old closed order before the two-year coverage still supplies Started and reduction history',()=>{
  let store=base();store=add(store,[order(store,'2024-03-03','50 MG','Completed'),order(store,'2026-06-02')]);
  const row=medication(store);assert.equal(row.started,'2024-03-03');assert.equal(row.gdr.met,true);assert.equal(gdrFlag(store),undefined);assert.deepEqual(row.startedHistoryNotes,['First year ended without two GDR attempts.']);assert.equal(row.changes.find(item=>item.historyDerived).date,'2026-06-02');
});

test('explicit history-intent Active-only sertraline is overdue in its current annual window',()=>{
  let store=base();const active=order(store,'2023-06-01','50 MG','Active',{orderText:'Sertraline 50 MG daily',drugName:'Sertraline',medicationKey:'sertraline',psychotropicClass:'antidepressant'});
  store=add(store,[active],{history:true,snapshot:true});assert.equal(medication(store).started,'2023-06-01');assert.equal(gdrFlag(store).label,'GDR overdue since Jun 1, 2026');assert.equal(gdrFlag(store).tone,'wine');
  const ordinary=add(base(),[active],{history:false,snapshot:true});assert.equal(medication(ordinary).started,'2023-06-01');assert.equal(gdrFlag(ordinary).label,'Last GDR not known');assert.equal(ordinary.orderHistoryCoverage,undefined);
});

test('missing printed dates on retained closed orders keep baseline GDR history unknown',()=>{
  let store=base();const missing=order(store,'2026-01-05','50 MG','Completed');delete missing.orderDate;
  store=add(store,[missing,order(store,'2026-06-02')],{history:true,snapshot:true});const row=medication(store);
  assert.equal(row.started,'2026-06-02','Earliest known printed date remains a source fact.');assert.equal(row.gdrHistoryKnown,false);assert.equal(gdrFlag(store).label,'Last GDR not known');assert.equal(row.history.length,2);assert.equal(row.changes.some(change=>change.historyDerived&&change.reduction),false);assert.equal(row.gdr.attempts.length,0);
  assert.deepEqual(store.orderHistoryCoverage,[{residentKey:key(store),from:'2024-12-13',to:RUN}]);
  const uncertain=base();const undated=order(uncertain,'2026-03-01','75 MG','Completed');delete undated.orderDate;
  const mixed=add(uncertain,[order(uncertain,'2026-01-05','50 MG','Discontinued'),undated,order(uncertain,'2026-06-02')],{history:true,snapshot:true});
  assert.equal(gdrFlag(mixed).label,'Last GDR not known');assert.equal(medication(mixed).gdr.attempts.length,0,'An undated intervening closed order prevents an invented chronological predecessor.');
});

test('a known Sep1 first-year history start retains the existing first-year deadline',()=>{
  let store=base();store=add(store,[order(store,'2026-09-01')],{history:true,snapshot:true});assert.equal(medication(store).started,'2026-09-01');assert.equal(gdrFlag(store).label,'GDR 1 of 2 due by Jun 30, 2027');
});

test('Struckout orders alter neither current state nor history starts, reductions or coverage',()=>{
  let store=base();store=add(store,[order(store,'2026-09-01')],{history:true,snapshot:true});const view=structuredClone(M.psychotropics(store)),before=JSON.stringify(store);
  const struck=order(store,'2020-01-01','100 MG','Struck out');const next=add(store,[struck],{run:'2026-12-14',history:true,snapshot:false});assert.equal(JSON.stringify(next),before);assert.deepEqual(M.psychotropics(next),view);
  for(const status of ['Struck out','Struck-out','Struckout']){const mixed=add(store,[order(store,'2026-09-01'),{...struck,status}],{history:true,snapshot:true});assert.deepEqual(mixed,store);}
  const legacy=structuredClone(store);const stored={...struck,key:'test-legacy-struck'};legacy.orders.push(stored);const legacyText=JSON.stringify(legacy);assert.deepEqual(M.psychotropics(validateFile(legacy)),view);assert.equal(JSON.stringify(legacy),legacyText,'Stored legacy source rows remain raw on open while deriving no facts.');
});

test('a normalized entirely Struck-out report changes no building or coverage metadata',()=>{
  const store=M.createStore(),before=JSON.stringify(store),batch={orderIgnoredOnly:true,facility:{id:'TEST-IGNORED',name:'Test Building 02'},residents:[],orders:[],coverage:{orders:[{from:RUN,to:RUN}]},orderHistoryIncluded:true,orderSnapshotIncluded:false};
  assert.equal(JSON.stringify(M.mergeReports(store,batch)),before);assert.equal(JSON.stringify(store),before);
});

test('history Started includes earlier same-drug PRN orders without cross-status GDR or clock changes',()=>{
  let store=base();store=add(store,[order(store,'2026-01-05','50 MG','Completed',{prn:true,orderText:'Quetiapine 50 MG daily PRN'}),order(store,'2026-06-02'),order(store,'2026-11-01','10 MG','Active',{prn:true,orderText:'Quetiapine 10 MG daily PRN'})],{history:true,snapshot:true});
  const row=medication(store);assert.equal(row.started,'2026-01-05');assert.equal(row.gdr.attempts.length,0);assert.equal(row.prnStarted,'2026-11-01');assert.equal(row.flags.find(flag=>flag.type==='prn14').days,43);assert.equal(row.activeOrders.length,2);
});

test('closed-only retrospective export does not advance the current snapshot or manufacture an absence',()=>{
  let store=base();store=add(store,[order(store,'2026-06-02')],{history:false});const currentDates=structuredClone(store.residents[key(store)].orderListingDates),coverage=structuredClone(store.coverage.orders);
  store=add(store,[order(store,'2026-01-05','50 MG','Discontinued')],{run:'2026-12-14',history:true,snapshot:false});
  assert.deepEqual(store.coverage.orders,coverage);assert.deepEqual(store.residents[key(store)].orderListingDates,currentDates);assert.equal(M.throughDate(store,'orders'),RUN);assert.equal(medication(store).activeOrders.length,1);assert.equal(medication(store).started,'2026-01-05');assert.equal(medication(store).lastAbsentOrderDate,null);assert.equal(gdrFlag(store).label,'GDR 2 of 2 due by Jan 4, 2027');
});

test('a historical order never moves a proven restarted course back before its gap',()=>{
  let store=base();store=add(store,[order(store,'2025-01-01','50 MG')],{run:'2026-01-15',history:false});store=add(store,[],{run:'2026-04-15',history:false,snapshot:true});store=add(store,[order(store,'2026-09-01')],{run:'2026-12-10',history:false});
  M.addMark(store,{residentKey:key(store),drugKey:'quetiapine',type:'gdr-attempt',date:'2026-02-01',author:'Test User'});
  store=add(store,[order(store,'2024-03-03','100 MG','Completed')],{run:RUN,history:true,snapshot:false});const row=medication(store);assert.equal(row.started,'2026-09-01');assert.equal(row.lastAbsentOrderDate,'2026-04-15');assert.equal(row.gdr.attempts.length,0);assert.equal(row.marks.length,1);assert.equal(row.history.length,3);assert.equal(row.gdr.due,'2027-06-30');
});

test('an undated row proven before a gap does not block the new course dated reduction',()=>{
  let store=base();const undated=order(store,'2025-01-01','50 MG');delete undated.orderDate;
  store=add(store,[undated],{run:'2026-01-15',history:false,snapshot:true});store=add(store,[],{run:'2026-04-15',history:false,snapshot:true});
  store=add(store,[order(store,'2026-09-01','50 MG','Discontinued'),order(store,'2026-11-01')],{history:true,snapshot:true});const row=medication(store);
  assert.equal(row.started,'2026-09-01');assert.equal(row.lastAbsentOrderDate,'2026-04-15');assert.equal(row.gdrHistoryKnown,true);assert.equal(row.gdr.attempts.length,1);assert.equal(row.gdr.attempts[0].date,'2026-11-01');assert.equal(gdrFlag(store).label,'GDR 2 of 2 due by Aug 31, 2027');assert.equal(row.history.length,3);
});

test('history reductions require equal frequency and PRN status and unambiguous comparable strengths',()=>{
  for(const options of [{frequency:'twice daily'},{prn:true},{strength:'25 MG/ML',orderText:'Quetiapine 25 MG/ML daily'}]){
    let store=base();store=add(store,[order(store,'2026-01-05','50 MG','Discontinued'),order(store,'2026-06-02','25 MG','Active',options)]);const row=medication(store);assert.equal((row.gdr?.attempts??[]).length,0);
  }
  let store=base();store=add(store,[order(store,'2026-01-05','50 MG','Discontinued'),order(store,'2026-01-05','75 MG','Completed'),order(store,'2026-06-02')]);assert.equal(medication(store).gdr.attempts.length,0,'Concurrent source strengths do not establish a fabricated predecessor.');
});

test('later current attempt or contraindication clears older unmet windows; old misses stay Started-only',()=>{
  const covered=[{from:'2024-12-13',to:RUN}];
  for(const [attempts,contra]of [[[{date:'2026-06-02'}],[]],[[],[{date:'2026-06-02'}]]]){
    const gdr=M.gdrWindow('2024-03-03',RUN,attempts,contra,{coverage:covered});assert.equal(gdr.index,2);assert.equal(gdr.met,true);assert.equal(gdr.overdue,false);assert.deepEqual(gdr.historicalMisses,['First year ended without two GDR attempts.']);
  }
});

test('fully covered unmet previous year carries overdue from the current anniversary only',()=>{
  const gdr=M.gdrWindow('2024-03-03',RUN,[],[],{coverage:[{from:'2025-03-01',to:RUN}]});assert.equal(gdr.index,2);assert.equal(gdr.previousWindowMissed,true);assert.equal(gdr.overdueSince,'2026-03-03');assert.equal(gdr.due,'2027-03-02');
  let store=base();store=add(store,[order(store,'2024-03-03')],{history:true,snapshot:true});assert.equal(gdrFlag(store).label,'GDR overdue since Mar 3, 2026');
});

test('incomplete or met previous year uses the current year-end deadline',()=>{
  for(const [coverage,attempts]of [[[{from:'2026-11-01',to:RUN}],[]],[[{from:'2025-03-03',to:'2025-09-01'},{from:'2025-09-03',to:RUN}],[]],[[{from:'2025-03-01',to:RUN}],[{date:'2025-06-02'}]]]){
    const gdr=M.gdrWindow('2024-03-03',RUN,attempts,[],{coverage});assert.equal(gdr.index,2);assert.equal(gdr.overdue,false);assert.equal(gdr.due,'2027-03-02');
  }
});

test('retrospective coverage is resident scoped and optional V1 fields validate without migration',()=>{
  let store=base(2);store=add(store,[order(store,'2026-01-05','50 MG','Completed'),order(store,'2026-06-02')]);assert.deepEqual(store.orderHistoryCoverage.map(range=>range.residentKey),[key(store)]);assert.deepEqual(M.gdrCoverage(store,key(store,2)),[]);
  const text=JSON.stringify(base());assert.equal(JSON.stringify(parseBuildingFile(text)),text);assert.equal(Object.hasOwn(parseBuildingFile(text),'orderHistoryCoverage'),false);
  for(const bad of [null,{},[{residentKey:'unknown',from:'2024-12-13',to:RUN}],[{residentKey:key(store),from:'2026-02-30',to:RUN}],[{residentKey:key(store),from:RUN,to:'2024-12-13'}]]){const invalid=structuredClone(store);invalid.orderHistoryCoverage=bad;assert.throws(()=>validateFile(invalid),/history coverage/);}
  const invalid=structuredClone(store);invalid.orders[0].historySeenOn=['2026-12-14'];assert.throws(()=>validateFile(invalid),/history-only sighting/);
});
