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

test('day-one closed50 then Active25 discards closed history and creates no GDR date',()=>{
  let store=base();store=add(store,[order(store,'2026-01-05','50 MG','Discontinued',{revisionDate:'2026-11-30'}),order(store,'2026-06-02','25 MG','Active',{revisionDate:'2026-12-01'})]);
  const row=medication(store);assert.equal(row.started,null);assert.equal(row.gdr,null);assert.equal(gdrFlag(store),undefined);assert.equal(row.lastChange,null);
  assert.deepEqual(store.coverage.orders,[{from:RUN,to:RUN}]);assert.equal(store.orderHistoryCoverage,undefined);assert.equal(row.activeOrders.length,1);assert.deepEqual(row.history.map(item=>item.status),['Active']);assert.equal(store.orders.length,1);
  assert.deepEqual(parseBuildingFile(JSON.stringify(store)),store);
});

test('an old closed order never supplies Started, a reduction or Started history notes',()=>{
  let store=base();store=add(store,[order(store,'2024-03-03','50 MG','Completed'),order(store,'2026-06-02')]);
  const row=medication(store);assert.equal(row.started,null);assert.equal(row.gdr,null);assert.equal(gdrFlag(store),undefined);assert.equal(Object.hasOwn(row,'startedHistoryNotes'),false);assert.equal(row.changes.length,0);assert.equal(store.orders.length,1);
});

test('old history-intent hints and old Active dates do not create a manual start or reminder',()=>{
  let store=base();const active=order(store,'2023-06-01','50 MG','Active',{orderText:'Sertraline 50 MG daily',drugName:'Sertraline',medicationKey:'sertraline',psychotropicClass:'antidepressant'});
  store=add(store,[active],{history:true,snapshot:true});assert.equal(medication(store).started,null);assert.equal(gdrFlag(store),undefined);assert.equal(medication(store).flags[0].label,'No start date');
  const ordinary=add(base(),[active],{history:false,snapshot:true});assert.deepEqual(store,ordinary);assert.equal(ordinary.orderHistoryCoverage,undefined);
});

test('closed orders with missing dates are discarded without manufacturing GDR facts',()=>{
  let store=base();const missing=order(store,'2026-01-05','50 MG','Completed');delete missing.orderDate;
  store=add(store,[missing,order(store,'2026-06-02')],{history:true,snapshot:true});const row=medication(store);
  assert.equal(row.started,null);assert.equal(row.gdr,null);assert.equal(gdrFlag(store),undefined);assert.equal(row.history.length,1);assert.equal(row.changes.length,0);assert.equal(store.orderHistoryCoverage,undefined);
  const uncertain=base();const undated=order(uncertain,'2026-03-01','75 MG','Completed');delete undated.orderDate;
  const mixed=add(uncertain,[order(uncertain,'2026-01-05','50 MG','Discontinued'),undated,order(uncertain,'2026-06-02')],{history:true,snapshot:true});
  assert.equal(medication(mixed).gdr,null);assert.equal(mixed.orders.length,1);
});

test('a printed Sep1 Order Date is retained but never becomes Started',()=>{
  let store=base();store=add(store,[order(store,'2026-09-01')],{history:true,snapshot:true});assert.equal(store.orders[0].orderDate,'2026-09-01');assert.equal(medication(store).started,null);assert.equal(gdrFlag(store),undefined);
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

test('discarded closed PRN history never affects manual Started or current PRN timing',()=>{
  let store=base();store=add(store,[order(store,'2026-01-05','50 MG','Completed',{prn:true,orderText:'Quetiapine 50 MG daily PRN'}),order(store,'2026-06-02'),order(store,'2026-11-01','10 MG','Active',{prn:true,orderText:'Quetiapine 10 MG daily PRN'})],{history:true,snapshot:true});
  const row=medication(store);assert.equal(row.started,null);assert.equal(row.gdr,null);assert.equal(row.prnStarted,'2026-11-01');assert.equal(row.flags.find(flag=>flag.type==='prn14').days,43);assert.equal(row.activeOrders.length,2);assert.equal(row.history.length,2);
});

test('a closed-only batch leaves current snapshots, observations and manual-start state unchanged',()=>{
  let store=base();store=add(store,[order(store,'2026-06-02')],{history:false});const before=structuredClone(store);
  store=add(store,[order(store,'2026-01-05','50 MG','Discontinued')],{run:'2026-12-14',history:true,snapshot:false});
  assert.deepEqual(store,before);assert.equal(M.throughDate(store,'orders'),RUN);assert.equal(medication(store).activeOrders.length,1);assert.equal(medication(store).started,null);assert.equal(medication(store).lastAbsentOrderDate,null);assert.equal(gdrFlag(store),undefined);
});

test('closed history never creates Started after a proven resident-scoped gap',()=>{
  let store=base();store=add(store,[order(store,'2025-01-01','50 MG')],{run:'2026-01-15',history:false});store=add(store,[],{run:'2026-04-15',history:false,snapshot:true});store=add(store,[order(store,'2026-09-01')],{run:'2026-12-10',history:false});
  M.addMark(store,{residentKey:key(store),drugKey:'quetiapine',type:'gdr-attempt',date:'2026-02-01',author:'Test User'});
  store=add(store,[order(store,'2024-03-03','100 MG','Completed')],{run:RUN,history:true,snapshot:false});const row=medication(store);assert.equal(row.started,null);assert.equal(row.lastAbsentOrderDate,'2026-04-15');assert.equal(row.gdr,null);assert.equal(row.marks.length,1);assert.equal(row.history.length,2);assert.equal(gdrFlag(store),undefined);
});

test('undated old and dated new order rows never supply a GDR start or attempt',()=>{
  let store=base();const undated=order(store,'2025-01-01','50 MG');delete undated.orderDate;
  store=add(store,[undated],{run:'2026-01-15',history:false,snapshot:true});store=add(store,[],{run:'2026-04-15',history:false,snapshot:true});
  store=add(store,[order(store,'2026-09-01','50 MG','Discontinued'),order(store,'2026-11-01')],{history:true,snapshot:true});const row=medication(store);
  assert.equal(row.started,null);assert.equal(row.lastAbsentOrderDate,'2026-04-15');assert.equal(row.gdr,null);assert.equal(gdrFlag(store),undefined);assert.equal(row.history.length,2);
});

test('no history strength or frequency combination fabricates a GDR attempt',()=>{
  for(const options of [{frequency:'twice daily'},{prn:true},{strength:'25 MG/ML',orderText:'Quetiapine 25 MG/ML daily'}]){
    let store=base();store=add(store,[order(store,'2026-01-05','50 MG','Discontinued'),order(store,'2026-06-02','25 MG','Active',options)]);assert.equal(medication(store).gdr,null);assert.equal(store.orders.length,1);
  }
  let store=base();store=add(store,[order(store,'2026-01-05','50 MG','Discontinued'),order(store,'2026-01-05','75 MG','Completed'),order(store,'2026-06-02')]);assert.equal(medication(store).gdr,null);assert.equal(store.orders.length,1);
});

test('a current manual attempt or contraindication clears older windows without history hover notes',()=>{
  const covered=[{from:'2024-12-13',to:RUN}];
  for(const [attempts,contra]of [[[{date:'2026-06-02'}],[]],[[],[{date:'2026-06-02'}]]]){
    const gdr=M.gdrWindow('2024-03-03',RUN,attempts,contra,{coverage:covered});assert.equal(gdr.index,2);assert.equal(gdr.met,true);assert.equal(gdr.overdue,false);assert.equal(Object.hasOwn(gdr,'historicalMisses'),false);
  }
});

test('the earliest consecutive missed manual window carries its first overdue day without coverage requirements',()=>{
  const gdr=M.gdrWindow('2024-03-03',RUN,[],[],{coverage:[{from:'2025-03-01',to:RUN}]});assert.equal(gdr.index,2);assert.equal(gdr.previousWindowMissed,true);assert.equal(gdr.overdueSince,'2025-01-01');assert.equal(gdr.due,'2027-03-02');
  let store=base();store=add(store,[order(store,'2024-03-03')],{history:true,snapshot:true});M.addMark(store,{residentKey:key(store),drugKey:'quetiapine',type:'started',date:'2024-03-03',author:'Test User'});assert.equal(gdrFlag(store).label,'GDR overdue since Jan 1, 2025');
});

test('coverage does not hide a missed manual window; a met previous window uses year-end',()=>{
  for(const [coverage,attempts]of [[[{from:'2026-11-01',to:RUN}],[]],[[{from:'2025-03-03',to:'2025-09-01'},{from:'2025-09-03',to:RUN}],[]],[[{from:'2025-03-01',to:RUN}],[{date:'2025-06-02'}]]]){
    const gdr=M.gdrWindow('2024-03-03',RUN,attempts,[],{coverage});assert.equal(gdr.index,2);assert.equal(gdr.overdue,attempts.length===0);assert.equal(gdr.due,'2027-03-02');
  }
});

test('legacy history coverage is ignored and dropped on save while source-sighting validation remains',()=>{
  let store=base(2);store=add(store,[order(store,'2026-01-05','50 MG','Completed'),order(store,'2026-06-02')]);assert.equal(store.orderHistoryCoverage,undefined);
  const text=JSON.stringify(base());assert.equal(JSON.stringify(parseBuildingFile(text)),text);assert.equal(Object.hasOwn(parseBuildingFile(text),'orderHistoryCoverage'),false);
  for(const unused of [null,{},[{residentKey:'unknown',from:'2024-12-13',to:RUN}],[{residentKey:key(store),from:'2026-02-30',to:RUN}],[{residentKey:key(store),from:RUN,to:'2024-12-13'}]]){const legacy=structuredClone(store);legacy.orderHistoryCoverage=unused;assert.doesNotThrow(()=>validateFile(legacy));assert.equal(medication(legacy).gdr,null);assert.equal(Object.hasOwn(M.withoutLegacyOrderHistory(legacy),'orderHistoryCoverage'),false);}
  const invalid=structuredClone(store);invalid.orders[0].historySeenOn=['2026-12-14'];assert.throws(()=>validateFile(invalid),/history-only sighting/);
});

