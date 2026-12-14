import assert from 'node:assert/strict';
import test from 'node:test';
import * as M from '../src/model.mjs';
import {parseBuildingFile,validateFile} from '../src/persistence.mjs';

// All names, identifiers, dates and order text below are authored Test data.
const FACILITY={id:'TEST-STATUS-BUILDING',name:'Test Status Building'};
const RESIDENT_ID='000TEST-01.A';
const RESIDENT_KEY=M.residentKey(FACILITY.id,RESIDENT_ID);
const FIRST='2027-02-10',LATER='2027-03-10';
const clone=value=>JSON.parse(JSON.stringify(value));
const resident=(pccId=RESIDENT_ID)=>({key:M.residentKey(FACILITY.id,pccId),pccId,name:'Test, Status Resident',unit:'Test Unit',room:'Test 01',longStay:true});
function order(status,options={}){
  return {residentKey:RESIDENT_KEY,orderText:'Sertraline 50 mg daily',drugName:'Sertraline',strength:'50 mg',frequency:'daily',psychotropicClass:'antidepressant',prn:false,revisionDate:'2027-01-15',status,snapshotDate:FIRST,seenOn:[FIRST],...options};
}
function batch(rows,snapshot=FIRST){
  return {facility:clone(FACILITY),residents:[resident()],orders:rows.map(row=>({...clone(row),snapshotDate:snapshot,seenOn:[snapshot]})),coverage:{orders:[{from:snapshot,to:snapshot}]}};
}
function imported(rows,snapshot=FIRST){return validateFile(M.mergeReports(M.createStore(),batch(rows,snapshot)));}
function statusBag(store){return store.orders.map(row=>row.status).sort();}
function byStatus(store,status){return store.orders.find(row=>row.status===status);}
function clinicalView(store){
  const view=M.psychotropics(store);
  return {through:view.through,stale:view.stale,needAction:view.needAction,watch:view.watch,rows:view.rows.map(row=>({
    residentKey:row.residentKey,drugKey:row.drugKey,drugName:row.drugName,strength:row.strength,frequency:row.frequency,
    statusUncertain:row.statusUncertain,flagsPaused:row.flagsPaused,onHold:row.onHold,
    sourceStatuses:row.sourceStatus.split(';').map(value=>value.trim()).sort(),
    flags:row.flags.map(flag=>({type:flag.type,tone:flag.tone,counted:flag.counted})),
    historyStatuses:row.history.map(order=>order.status).sort(),
  }))};
}
function assertUncertain(store){
  const view=M.psychotropics(store);
  assert.equal(view.rows.length,1);
  assert.equal(view.rows[0].statusUncertain,true,'conflicting source status is not resolved by selecting Active');
  assert.equal(view.rows[0].flagsPaused,true);
  assert.ok(view.rows[0].flags.length>0,'the uncertainty check cannot pass vacuously without a flag');
  assert.ok(view.rows[0].flags.every(flag=>flag.tone==='grey'&&flag.counted===false));
  assert.equal(view.needAction,0);assert.equal(view.watch,0);
}

test('same-snapshot basic Order Listing preserves Active and Discontinued and reports uncertainty',()=>{
  const source=batch([order('Active'),order('Discontinued')]),before=clone(source),empty=M.createStore();
  assert.equal(source.orders.length,2,'both canonical source rows enter the model');
  const store=validateFile(M.mergeReports(empty,source));
  assert.deepEqual(statusBag(store),['Active','Discontinued']);
  assert.equal(new Set(store.orders.map(row=>row.key)).size,2);
  assert.ok(store.orders.every(row=>row.seenOn.length===1&&row.seenOn[0]===FIRST));
  assert.deepEqual(source,before,'merge leaves the complete source batch unchanged');
  assert.equal(empty.orders.length,0);
  assertUncertain(store);
  const reversed=validateFile(M.mergeReports(M.createStore(),{...source,orders:[...source.orders].reverse()}));
  assert.deepEqual(clinicalView(reversed),clinicalView(store),'source draw order cannot decide clinical certainty');
  assert.deepEqual(M.mergeReports(store,source),store,'same-status reimport is idempotent');
  assert.deepEqual(parseBuildingFile(JSON.stringify(store)),store,'both variants remain a valid V1 file');
});

test('distinct explicit PCC order IDs retain independent Active and closed orders',()=>{
  const source=batch([order('Active',{pccOrderId:'00TEST-ORDER.A'}),order('Discontinued',{pccOrderId:'TEST-ORDER-B'})]);
  const store=validateFile(M.mergeReports(M.createStore(),source));
  assert.equal(store.orders.length,2);assert.deepEqual(statusBag(store),['Active','Discontinued']);
  assert.deepEqual(store.orders.map(row=>row.pccOrderId).sort(),['00TEST-ORDER.A','TEST-ORDER-B']);
  const view=M.psychotropics(store);assert.equal(view.rows.length,1);
  assert.equal(view.rows[0].statusUncertain,false,'the Active order is separately identified in the printed source');
  assert.equal(view.rows[0].flagsPaused,false);
  assert.deepEqual(view.rows[0].activeOrders.map(row=>row.pccOrderId),['00TEST-ORDER.A']);
  assert.ok(view.rows[0].flags.some(flag=>flag.counted===true));
  const reversed=validateFile(M.mergeReports(M.createStore(),{...source,orders:[...source.orders].reverse()}));
  assert.deepEqual(clinicalView(reversed),clinicalView(store));
  assert.deepEqual(M.mergeReports(store,source),store);
});

test('contradictory statuses for the same explicit PCC order ID remain uncertain',()=>{
  const store=imported([order('Active',{pccOrderId:'00TEST-SAME-ORDER'}),order('Discontinued',{pccOrderId:'00TEST-SAME-ORDER'})]);
  assert.equal(store.orders.length,2);assert.deepEqual(statusBag(store),['Active','Discontinued']);
  assertUncertain(store);
});

for(const status of ['On hold','Pending Clinical Review'])test(`unidentified Active plus ${status} has no confirmed current disposition`,()=>{
  const store=imported([order('Active'),order(status)]);
  assert.deepEqual(statusBag(store),['Active',status].sort());
  assertUncertain(store);
});

test('source casing is preserved while equivalent Active dispositions stay known',()=>{
  const store=imported([order('Active'),order('active')]);
  assert.deepEqual(statusBag(store),['Active','active']);
  const view=M.psychotropics(store);assert.equal(view.rows.length,1);
  assert.equal(view.rows[0].statusUncertain,false);assert.equal(view.rows[0].flagsPaused,false);
  assert.ok(view.rows[0].flags.some(flag=>flag.counted===true));
});

test('ambiguous PRN order status pauses both PRN limits and the non-drug flag',()=>{
  const medication={orderText:'Lorazepam 0.5 mg every 6 hours PRN',drugName:'Lorazepam',strength:'0.5 mg',frequency:'every 6 hours PRN',psychotropicClass:'antianxiety',prn:true};
  const store=imported([order('Active',medication),order('Discontinued',medication)]);
  store.coverage.behaviors=[{from:FIRST,to:FIRST}];store.coverage.prn=[{from:FIRST,to:FIRST}];
  const dose={key:'test-status-prn-dose',residentKey:RESIDENT_KEY,date:FIRST,time:'12:00',medRef:'test-status-medication-reference',drugName:'Lorazepam',psychotropicClass:'antianxiety',outcome:'Effective'};
  store.prn.push(dose);validateFile(store);
  const flag=M.nonDrugFlag(store,dose);assert.ok(flag);
  assert.equal(flag.tone,'grey');assert.equal(flag.counted,false);
  const view=M.psychotropics(store);assert.equal(view.rows[0].statusUncertain,true);
  for(const type of ['prn14','non-drug']){
    const actual=view.rows[0].flags.find(flag=>flag.type===type);assert.ok(actual,`the ${type} certainty guard is exercised`);
    assert.equal(actual.tone,'grey');assert.equal(actual.counted,false);
  }
  assert.equal(view.needAction,0);assert.equal(view.watch,0);
});

for(const identity of [{},{pccOrderId:'00TEST-SNAPSHOT-ORDER'}])test(`a later closed-only snapshot stays closed after older reimport (${identity.pccOrderId?'explicit ID':'basic'})`,()=>{
  const first=batch([order('Active',identity),order('Discontinued',identity)]);
  const current=batch([order('Discontinued',identity)],LATER);
  let store=validateFile(M.mergeReports(M.createStore(),first));
  store=validateFile(M.mergeReports(store,current));
  assert.equal(store.orders.length,2);assert.equal(M.throughDate(store,'orders'),LATER);
  assert.deepEqual(M.psychotropics(store).rows,[],'an earlier Active observation is not current at a closed-only snapshot');
  assert.deepEqual(byStatus(store,'Active').seenOn,[FIRST]);
  assert.deepEqual(byStatus(store,'Discontinued').seenOn,[FIRST,LATER]);
  store=validateFile(M.mergeReports(store,first));
  assert.equal(M.throughDate(store,'orders'),LATER);
  assert.deepEqual(M.psychotropics(store).rows,[],'older source rows cannot reactivate an absent current Active order');
  assert.deepEqual(byStatus(store,'Active').seenOn,[FIRST]);
  assert.deepEqual(byStatus(store,'Discontinued').seenOn,[FIRST,LATER]);
  assert.deepEqual(M.mergeReports(store,first),store,'the repeated older snapshot is itself idempotent');
});

test('a later Active-only snapshot clears older ambiguity without erasing its history',()=>{
  const older=batch([order('Active'),order('Discontinued')]);
  let store=validateFile(M.mergeReports(M.createStore(),older));
  assertUncertain(store);
  store=validateFile(M.mergeReports(store,batch([order('Active')],LATER)));
  assert.deepEqual(byStatus(store,'Active').seenOn,[FIRST,LATER]);
  assert.deepEqual(byStatus(store,'Discontinued').seenOn,[FIRST]);
  let view=M.psychotropics(store);assert.equal(view.rows.length,1);
  assert.equal(view.rows[0].statusUncertain,false);assert.equal(view.rows[0].flagsPaused,false);
  assert.deepEqual(statusBag(store),['Active','Discontinued'],'historic status evidence remains available');
  store=validateFile(M.mergeReports(store,older));
  view=M.psychotropics(store);assert.equal(view.rows[0].statusUncertain,false);
  assert.equal(view.rows[0].flagsPaused,false,'reimporting old contradictory evidence does not change the current snapshot');
  assert.equal(view.through,LATER);
});

test('exact source statuses are retained without choosing one representative row',()=>{
  const statuses=['Active','active','On hold','Discontinued','Completed','Pending Clinical Review','Struck out'];
  const store=imported(statuses.map(status=>order(status)));
  const retained=['Active','active','On hold','Discontinued','Completed','Pending Clinical Review'];
  assert.deepEqual(statusBag(store),[...retained].sort());
  assert.equal(new Set(store.orders.map(row=>row.key)).size,retained.length);
  assert.equal(store.orders.some(row=>row.status==='Struck out'),false,'An entered-in-error order contributes no imported row.');
  assert.ok(store.orders.every(row=>row.orderText==='Sertraline 50 mg daily'&&row.revisionDate==='2027-01-15'));
  assert.deepEqual(parseBuildingFile(JSON.stringify(store)),store);
  assert.deepEqual(M.mergeReports(store,batch(statuses.map(status=>order(status)))),store);
});

function legacyStore(){
  const store=M.createStore({facility:clone(FACILITY)}),main=resident(),other=resident('00TEST-OTHER');
  other.name='Test, Other Resident';store.residents[main.key]=main;store.residents[other.key]=other;
  const oldKey=row=>`${row.residentKey}|${row.orderText.trim()}|${row.revisionDate??''}`;
  const collapsed=order('Discontinued'),unrelated=order('Active',{residentKey:other.key,orderText:'Test unrelated order',drugName:'Test unrelated',psychotropicClass:null});
  collapsed.key=oldKey(collapsed);unrelated.key=oldKey(unrelated);store.orders=[collapsed,unrelated];
  store.coverage.orders=[{from:FIRST,to:FIRST}];store.coverage.behaviors=[{from:FIRST,to:FIRST}];
  store.behaviors=[{key:'test-retained-behavior',residentKey:main.key,date:FIRST,time:'09:00',behaviors:['Pacing'],interventions:[{name:'Redirect',outcome:'Better'}]}];
  M.appendReview(store,{id:'test-retained-review',residentKey:main.key,savedAt:'2027-02-10T10:00:00',author:'Test User',context:'Test saved context.',note:'Test saved review.',investigated:{},carePlanKardex:true});
  M.addMark(store,{id:'test-retained-mark',residentKey:main.key,drugKey:M.drugKey(collapsed),type:'gdr-contraindicated',date:'2027-02-01',author:'Test User'});
  M.setReviewDraft(store,main.key,{context:'Test pending context.',note:'Test pending note.'});
  return validateFile(store);
}

test('legacy V1 keys open unchanged and only a matched reimport row migrates',()=>{
  const legacy=legacyStore(),saved=JSON.stringify(legacy),opened=parseBuildingFile(saved);
  assert.equal(JSON.stringify(opened),saved,'opening an old V1 file performs no bulk migration');
  const unrelated=clone(opened.orders.find(row=>row.drugName==='Test unrelated'));
  const oldMatched=clone(opened.orders.find(row=>row.status==='Discontinued'));
  const repaired=validateFile(M.mergeReports(opened,batch([order('Active'),order('Discontinued')])));
  assert.equal(repaired.orders.length,3,'a missing source status variant is restored without dropping another order');
  assert.deepEqual(repaired.orders.find(row=>row.drugName==='Test unrelated'),unrelated,'unmatched legacy keys and rows remain byte-equivalent');
  const migrated=repaired.orders.find(row=>row.status==='Discontinued');
  assert.notEqual(migrated.key,oldMatched.key,'the matched row adopts the status-sensitive key only on reimport');
  assert.deepEqual({...migrated,key:oldMatched.key},{...oldMatched,orderDates:{[FIRST]:null}});
  assert.deepEqual(repaired.residents,{...legacy.residents,[RESIDENT_KEY]:{...legacy.residents[RESIDENT_KEY],orderListingDates:[FIRST]}});assert.deepEqual(repaired.behaviors,legacy.behaviors);
  assert.deepEqual(repaired.reviews,legacy.reviews);assert.deepEqual(repaired.marks,legacy.marks);assert.deepEqual(repaired.reviewDrafts,legacy.reviewDrafts);
  assert.equal(repaired.facility.id,legacy.facility.id);
  assert.equal(JSON.stringify(legacy),saved,'the original file remains unchanged in memory too');
  assert.deepEqual(M.mergeReports(repaired,batch([order('Active'),order('Discontinued')])),repaired);
});

test('a new explicit order ID does not consume an unproven legacy no-ID row',()=>{
  const legacy=legacyStore(),oldNoId=clone(legacy.orders.find(row=>row.status==='Discontinued'));
  const next=validateFile(M.mergeReports(legacy,batch([order('Discontinued',{pccOrderId:'00TEST-NEW-EXPLICIT'})])));
  assert.equal(next.orders.length,3);
  assert.deepEqual(next.orders.find(row=>row.key===oldNoId.key),oldNoId,'same text/date/status is not proof of the missing legacy order ID');
  assert.equal(next.orders.filter(row=>row.pccOrderId==='00TEST-NEW-EXPLICIT').length,1);
  assert.deepEqual(next.orders.find(row=>row.pccOrderId==='00TEST-NEW-EXPLICIT').orderDates,{[FIRST]:null});
  assert.deepEqual(next.residents,{...legacy.residents,[RESIDENT_KEY]:{...legacy.residents[RESIDENT_KEY],orderListingDates:[FIRST]}});assert.deepEqual(next.reviews,legacy.reviews);assert.deepEqual(next.marks,legacy.marks);
  assert.deepEqual(M.mergeReports(next,batch([order('Discontinued',{pccOrderId:'00TEST-NEW-EXPLICIT'})])),next);
});
