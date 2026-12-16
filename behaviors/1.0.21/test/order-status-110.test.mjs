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
function enteredStart(store){M.addMark(store,{residentKey:RESIDENT_KEY,drugKey:'sertraline',type:'started',date:'2027-01-15',author:'Test User'},{today:LATER});return store;}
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

test('same-snapshot basic Order Listing preserves Active and On hold and reports uncertainty',()=>{
  const source=batch([order('Active'),order('On hold')]),before=clone(source),empty=M.createStore();
  assert.equal(source.orders.length,2,'both canonical source rows enter the model');
  const store=validateFile(M.mergeReports(empty,source));
  assert.deepEqual(statusBag(store),['Active','On hold']);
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

test('distinct explicit PCC order IDs retain the independent Active order and discard the closed order',()=>{
  const source=batch([order('Active',{pccOrderId:'00TEST-ORDER.A'}),order('Discontinued',{pccOrderId:'TEST-ORDER-B'})]);
  const store=enteredStart(validateFile(M.mergeReports(M.createStore(),source)));
  assert.equal(store.orders.length,1);assert.deepEqual(statusBag(store),['Active']);
  assert.deepEqual(store.orders.map(row=>row.pccOrderId),['00TEST-ORDER.A']);
  const view=M.psychotropics(store);assert.equal(view.rows.length,1);
  assert.equal(view.rows[0].statusUncertain,false,'the Active order is separately identified in the printed source');
  assert.equal(view.rows[0].flagsPaused,false);
  assert.deepEqual(view.rows[0].activeOrders.map(row=>row.pccOrderId),['00TEST-ORDER.A']);
  assert.ok(view.rows[0].flags.some(flag=>flag.counted===true));
  const reversed=enteredStart(validateFile(M.mergeReports(M.createStore(),{...source,orders:[...source.orders].reverse()})));
  assert.deepEqual(clinicalView(reversed),clinicalView(store));
  assert.deepEqual(M.mergeReports(store,source),store);
});

test('contradictory statuses for the same explicit PCC order ID remain uncertain',()=>{
  const store=imported([order('Active',{pccOrderId:'00TEST-SAME-ORDER'}),order('On hold',{pccOrderId:'00TEST-SAME-ORDER'})]);
  assert.equal(store.orders.length,2);assert.deepEqual(statusBag(store),['Active','On hold']);
  assertUncertain(store);
});

for(const status of ['On hold','Pending Clinical Review'])test(`unidentified Active plus ${status} has no confirmed current disposition`,()=>{
  const store=imported([order('Active'),order(status)]);
  assert.deepEqual(statusBag(store),['Active',status].sort());
  assertUncertain(store);
});

test('source casing is preserved while equivalent Active dispositions stay known',()=>{
  const store=enteredStart(imported([order('Active'),order('active')]));
  assert.deepEqual(statusBag(store),['Active','active']);
  const view=M.psychotropics(store);assert.equal(view.rows.length,1);
  assert.equal(view.rows[0].statusUncertain,false);assert.equal(view.rows[0].flagsPaused,false);
  assert.ok(view.rows[0].flags.some(flag=>flag.counted===true));
});

test('ambiguous PRN order status pauses both PRN limits and the non-drug flag',()=>{
  const medication={orderText:'Lorazepam 0.5 mg every 6 hours PRN',drugName:'Lorazepam',strength:'0.5 mg',frequency:'every 6 hours PRN',psychotropicClass:'antianxiety',prn:true};
  const store=imported([order('Active',medication),order('On hold',medication)]);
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

for(const identity of [{},{pccOrderId:'00TEST-SNAPSHOT-ORDER'}])test(`a later closed-only source is ignored without advancing the current snapshot (${identity.pccOrderId?'explicit ID':'basic'})`,()=>{
  const first=batch([order('Active',identity),order('Discontinued',identity)]);
  const current=batch([order('Discontinued',identity)],LATER);
  let store=validateFile(M.mergeReports(M.createStore(),first));
  const before=clone(store);
  store=validateFile(M.mergeReports(store,current));
  assert.deepEqual(store,before);assert.equal(store.orders.length,1);assert.equal(M.throughDate(store,'orders'),FIRST);
  assert.equal(M.psychotropics(store).rows.length,1,'an ignored closed-only source cannot clear the current Active listing');
  assert.deepEqual(byStatus(store,'Active').seenOn,[FIRST]);
  assert.equal(byStatus(store,'Discontinued'),undefined);
  store=validateFile(M.mergeReports(store,first));
  assert.equal(M.throughDate(store,'orders'),FIRST);
  assert.equal(M.psychotropics(store).rows.length,1);
  assert.deepEqual(byStatus(store,'Active').seenOn,[FIRST]);
  assert.equal(byStatus(store,'Discontinued'),undefined);
  assert.deepEqual(M.mergeReports(store,first),store,'the repeated older snapshot is itself idempotent');
});

test('a later Active-only snapshot clears older ambiguity without erasing its history',()=>{
  const older=batch([order('Active'),order('On hold')]);
  let store=validateFile(M.mergeReports(M.createStore(),older));
  assertUncertain(store);
  store=validateFile(M.mergeReports(store,batch([order('Active')],LATER)));
  assert.deepEqual(byStatus(store,'Active').seenOn,[FIRST,LATER]);
  assert.deepEqual(byStatus(store,'On hold').seenOn,[FIRST]);
  let view=M.psychotropics(store);assert.equal(view.rows.length,1);
  assert.equal(view.rows[0].statusUncertain,false);assert.equal(view.rows[0].flagsPaused,false);
  assert.deepEqual(statusBag(store),['Active','On hold'],'historic current-status evidence remains available');
  store=validateFile(M.mergeReports(store,older));
  view=M.psychotropics(store);assert.equal(view.rows[0].statusUncertain,false);
  assert.equal(view.rows[0].flagsPaused,false,'reimporting old contradictory evidence does not change the current snapshot');
  assert.equal(view.through,LATER);
});

test('exact nonclosed source statuses are retained without choosing one representative row',()=>{
  const statuses=['Active','active','On hold','Discontinued','Completed','Pending Clinical Review','Struck out'];
  const store=imported(statuses.map(status=>order(status)));
  const retained=['Active','active','On hold','Pending Clinical Review'];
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
  M.addMark(store,{id:'test-retained-mark',residentKey:main.key,drugKey:M.drugKey(collapsed),type:'gdr-contraindicated',date:'2027-02-01',author:'Test User'},{today:LATER});
  M.setReviewDraft(store,main.key,{context:'Test pending context.',note:'Test pending note.'});
  return validateFile(store);
}

test('legacy V1 keys open unchanged and closed rows stay untouched in memory until save projection',()=>{
  const legacy=legacyStore(),saved=JSON.stringify(legacy),opened=parseBuildingFile(saved);
  assert.equal(JSON.stringify(opened),saved,'opening an old V1 file performs no bulk migration');
  const unrelated=clone(opened.orders.find(row=>row.drugName==='Test unrelated'));
  const oldMatched=clone(opened.orders.find(row=>row.status==='Discontinued'));
  const repaired=validateFile(M.mergeReports(opened,batch([order('Active'),order('Discontinued')])));
  assert.equal(repaired.orders.length,3,'the Active source is added while unrelated saved records remain in memory');
  assert.deepEqual(repaired.orders.find(row=>row.drugName==='Test unrelated'),unrelated,'unmatched legacy keys and rows remain byte-equivalent');
  assert.deepEqual(repaired.orders.find(row=>row.status==='Discontinued'),oldMatched,'ignored closed source rows cannot rewrite saved legacy records');
  assert.deepEqual(repaired.residents,{...legacy.residents,[RESIDENT_KEY]:{...legacy.residents[RESIDENT_KEY],orderListingDates:[FIRST],detailSources:{name:{date:FIRST,family:'behaviors'},unit:{date:FIRST,family:'orders'},room:{date:FIRST,family:'orders'}}}});assert.deepEqual(repaired.behaviors,legacy.behaviors);
  assert.deepEqual(repaired.reviews,legacy.reviews);assert.deepEqual(repaired.marks,legacy.marks);assert.deepEqual(repaired.reviewDrafts,legacy.reviewDrafts);
  assert.equal(repaired.facility.id,legacy.facility.id);
  assert.equal(JSON.stringify(legacy),saved,'the original file remains unchanged in memory too');
  const projected=M.withoutLegacyOrderHistory(repaired);assert.equal(projected.orders.some(row=>row.status==='Discontinued'),false);assert.deepEqual(projected.marks,repaired.marks);assert.deepEqual(projected.reviews,repaired.reviews);
  assert.deepEqual(M.mergeReports(repaired,batch([order('Active'),order('Discontinued')])),repaired);
});

test('a new explicit order ID does not consume an unproven legacy no-ID row',()=>{
  const legacy=legacyStore(),oldNoId=clone(legacy.orders.find(row=>row.status==='Discontinued'));
  const ignored=validateFile(M.mergeReports(legacy,batch([order('Discontinued',{pccOrderId:'00TEST-NEW-EXPLICIT'})])));assert.deepEqual(ignored,legacy,'a closed-only source adds no explicit-ID row');
  const next=validateFile(M.mergeReports(legacy,batch([order('Active',{pccOrderId:'00TEST-NEW-EXPLICIT'})])));
  assert.equal(next.orders.length,3);
  assert.deepEqual(next.orders.find(row=>row.key===oldNoId.key),oldNoId,'same text/date/status is not proof of the missing legacy order ID');
  assert.equal(next.orders.filter(row=>row.pccOrderId==='00TEST-NEW-EXPLICIT').length,1);
  assert.deepEqual(next.orders.find(row=>row.pccOrderId==='00TEST-NEW-EXPLICIT').orderDates,{[FIRST]:null});
  assert.deepEqual(next.residents,{...legacy.residents,[RESIDENT_KEY]:{...legacy.residents[RESIDENT_KEY],orderListingDates:[FIRST],detailSources:{name:{date:FIRST,family:'behaviors'},unit:{date:FIRST,family:'orders'},room:{date:FIRST,family:'orders'}}}});assert.deepEqual(next.reviews,legacy.reviews);assert.deepEqual(next.marks,legacy.marks);
  assert.deepEqual(M.mergeReports(next,batch([order('Active',{pccOrderId:'00TEST-NEW-EXPLICIT'})])),next);
});
