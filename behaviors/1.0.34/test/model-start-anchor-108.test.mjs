import assert from 'node:assert/strict';
import test from 'node:test';
import * as M from '../src/model.mjs';
import {parseBuildingFile,validateFile} from '../src/persistence.mjs';

function store(){
  const s=M.createStore({facility:{id:'TEST-BUILDING',name:'Lodestone Commons'}});
  for(let n=1;n<=2;n++){
    const pccId=`TESTRES0${n}`,key=M.residentKey(s.facility.id,pccId);
    s.residents[key]={key,pccId,name:`Test, Resident 0${n}`,longStay:false};
  }
  s.coverage.behaviors=[{from:'2026-10-01',to:'2026-11-14'}];
  s.coverage.orders=[{from:'2026-10-02',to:'2026-10-02'},{from:'2026-11-14',to:'2026-11-14'}];
  return s;
}
const key=(s,n=1)=>M.residentKey(s.facility.id,`TESTRES0${n}`);
function behavior(s,date='2026-10-01',n=1){s.behaviors.push({key:`behavior-${s.behaviors.length+1}`,residentKey:key(s,n),date,time:'12:00',behaviors:['Pacing'],interventions:[]});}
function order(s,props={}){
  const row={residentKey:key(s),drugName:'Risperidone',strength:'0.25 mg',frequency:'twice daily',prn:false,revisionDate:'2026-10-20',status:'Active',psychotropicClass:'antipsychotic',snapshotDate:'2026-11-14',seenOn:['2026-11-14'],orderText:'Risperidone 0.25 mg twice daily',...props};
  row.key=M.orderKey(row);s.orders.push(row);return row;
}
const medication=s=>M.psychotropics(s).rows.find(row=>row.drugName==='Risperidone');
const explicitBaseline=s=>{s.residents[key(s)].firstOrderListingDate='2026-10-02';return s;};

test('an explicit resident listing fact proves absence without creating a manual start',()=>{
  const s=explicitBaseline(store());order(s);
  const row=medication(s);assert.equal(row.firstOrderDate,'2026-10-02');assert.equal(row.lastAbsentOrderDate,'2026-10-02');assert.equal(row.firstSeenDate,'2026-11-14');
  assert.equal(row.startedKnown,false);assert.equal(Object.hasOwn(row,'startedFromRevision'),false);assert.equal(row.started,null);
  assert.equal(row.gdr,null);assert.equal(row.gdr,null);
});

test('another resident and older global report dates do not establish an unobserved resident baseline',()=>{
  const s=store();behavior(s,'2026-10-01',2);order(s,{residentKey:key(s,2),drugName:'Test baseline medication',psychotropicClass:null,snapshotDate:'2026-10-02',seenOn:['2026-10-02']});order(s);
  const row=medication(s);assert.equal(row.firstOrderDate,'2026-11-14');assert.equal(row.startedKnown,false);assert.equal(row.started,null);assert.equal(Object.hasOwn(row,'startedFromRevision'),false);assert.equal(row.gdr,null);
});

test('global coverage and even earlier behavior or PRN charting do not establish resident listing inclusion',()=>{
  const s=store();order(s);
  const row=medication(s);assert.equal(row.startedKnown,false);assert.equal(row.firstOrderDate,'2026-11-14');assert.equal(row.lastAbsentOrderDate,null);
  behavior(s,'2026-11-01');assert.equal(medication(s).startedKnown,false,'A resident first observed after Oct2 cannot be silently assigned the Oct2 baseline.');
  behavior(s,'2026-10-01');assert.equal(medication(s).startedKnown,false,'Earlier behavior does not prove inclusion in a selected-resident Order Listing.');
  s.prn.push({key:'dose-1',residentKey:key(s),date:'2026-10-01',time:'12:00',drugName:'Test medication',psychotropicClass:null,outcome:'Unknown'});
  assert.equal(medication(s).startedKnown,false,'Earlier PRN charting does not prove Order Listing inclusion either.');
});

test('old, missing, invalid and post-appearance revisions never create a manual start',()=>{
  for(const revisionDate of ['2024-01-01','2026-10-02','','not-a-date','2026-11-15']){
    const s=explicitBaseline(store());order(s,{revisionDate});const row=medication(s);
    assert.equal(row.startedKnown,false);assert.equal(Object.hasOwn(row,'startedFromRevision'),false);assert.equal(row.started,null);assert.equal(row.gdr,null);
  }
});

test('an actual resident row at an intermediate listing excludes an earlier revision anchor',()=>{
  const s=explicitBaseline(store());s.coverage.orders.splice(1,0,{from:'2026-11-01',to:'2026-11-01'});
  order(s,{drugName:'Test baseline medication',psychotropicClass:null,snapshotDate:'2026-11-01',seenOn:['2026-11-01']});order(s);
  const row=medication(s);assert.equal(row.firstOrderDate,'2026-10-02');assert.equal(row.lastAbsentOrderDate,'2026-11-01');assert.equal(Object.hasOwn(row,'startedFromRevision'),false);assert.equal(row.started,null);
});

test('global listing dates and ranges never manufacture resident baselines or absent-medication observations',()=>{
  const s=store();behavior(s);behavior(s,'2026-11-01');order(s);
  const row=medication(s);assert.equal(row.lastAbsentOrderDate,null);assert.equal(row.startedKnown,false);
  s.coverage.orders.splice(1,0,{from:'2026-11-01',to:'2026-11-01'});assert.equal(medication(s).startedKnown,false);
  s.coverage.orders=[{from:'2026-10-02',to:'2026-11-01'},{from:'2026-11-14',to:'2026-11-14'}];
  assert.equal(medication(s).startedKnown,false,'A non-snapshot range cannot manufacture complete intermediate Order Listings.');
});

test('a new revision preserves the latest absence boundary without supplying Started',()=>{
  const s=store();s.coverage.orders.splice(1,0,{from:'2026-11-01',to:'2026-11-01'});
  order(s,{drugName:'Test baseline medication',psychotropicClass:null,snapshotDate:'2026-11-01',seenOn:['2026-11-01']});order(s,{revisionDate:'2026-11-02'});
  const row=medication(s);assert.equal(row.lastAbsentOrderDate,'2026-11-01');assert.equal(Object.hasOwn(row,'startedFromRevision'),false);assert.equal(row.started,null);
});

test('orders first seen together never establish Started from their revisions',()=>{
  for(const conflicting of ['2024-01-01','']){
    const s=explicitBaseline(store());order(s);order(s,{strength:'0.5 mg',revisionDate:conflicting,orderText:'Risperidone 0.5 mg twice daily'});
    assert.equal(Object.hasOwn(medication(s),'startedFromRevision'),false);assert.equal(medication(s).started,null);
  }
  const s=explicitBaseline(store());order(s,{revisionDate:'2026-10-25'});order(s,{strength:'0.5 mg',revisionDate:'2026-10-20',orderText:'Risperidone 0.5 mg twice daily'});
  assert.equal(medication(s).started,null);
});

test('later repeated sightings never invent a Started mark or mutate source rows',()=>{
  const s=explicitBaseline(store());const row=order(s);const first=medication(s);assert.equal(first.started,null);
  row.seenOn.push('2026-12-14');row.snapshotDate='2026-12-14';s.coverage.orders.push({from:'2026-12-14',to:'2026-12-14'});s.coverage.behaviors[0].to='2026-12-14';
  const later=medication(s);assert.equal(later.firstSeenDate,'2026-11-14');assert.equal(later.lastAbsentOrderDate,'2026-10-02');assert.equal(later.started,null);assert.equal(later.gdr,null);
  const before=JSON.stringify(s);M.psychotropics(s);assert.equal(JSON.stringify(s),before,'Derived start metadata does not alter saved report data.');
});

test('a medication present on the first resident listing stays unknown despite a fresh revision',()=>{
  const s=store();behavior(s);order(s,{revisionDate:'2026-10-02',seenOn:['2026-10-02','2026-11-14']});
  const row=medication(s);assert.equal(row.firstOrderDate,'2026-10-02');assert.equal(row.firstSeenDate,'2026-10-02');assert.equal(row.startedKnown,false);assert.equal(row.started,null);assert.equal(row.flags[0].label,'No start date');
});

test('the optional resident listing fact round-trips in V2 while actual V1 files migrate and derive only the medication key',()=>{
  const old=store();order(old);old.version=1;delete old.alerts;delete old.coverage.alerts;delete old.settings.alertRoles;const before=JSON.stringify(old),migrated=validateFile(old);
  assert.equal(migrated.version,2);assert.equal(migrated.orders[0].medicationKey,'risperidone');assert.equal(JSON.stringify(old),before);const withoutDerived=structuredClone(migrated);delete withoutDerived.orders[0].medicationKey;withoutDerived.version=1;delete withoutDerived.alerts;delete withoutDerived.coverage.alerts;delete withoutDerived.settings.alertRoles;assert.equal(JSON.stringify(withoutDerived),before);assert.deepEqual(parseBuildingFile(before),migrated);assert.equal(Object.hasOwn(migrated.residents[key(migrated)],'firstOrderListingDate'),false);
  const s=explicitBaseline(store());order(s);M.validateStore(s);const text=JSON.stringify(s),restored=parseBuildingFile(text);
  assert.deepEqual(restored,s);assert.equal(restored.version,2);assert.equal(medication(restored).started,null);
  const batch={facility:{...s.facility},residents:[{pccId:'TESTRES01',name:'Test, Resident 01'}],orders:[],coverage:{orders:[{from:'2026-11-14',to:'2026-11-14'}]}};
  const merged=M.mergeReports(s,batch);assert.equal(merged.residents[key(s)].firstOrderListingDate,'2026-10-02');
});

test('invalid or unsupported resident listing facts fail closed before generating medication flags',()=>{
  for(const value of [null,'','2026-02-30',true,17,[],{},'2026-10-03']){
    const s=store();order(s);s.residents[key(s)].firstOrderListingDate=value;
    assert.throws(()=>M.validateStore(s),/first Order Listing date/);assert.throws(()=>validateFile(s),/first Order Listing date/);assert.throws(()=>M.psychotropics(s),/first Order Listing date/);
  }
  const s=store();order(s,{seenOn:['2026-10-02','2026-11-14']});s.residents[key(s)].firstOrderListingDate='2026-11-14';
  assert.throws(()=>parseBuildingFile(JSON.stringify(s)),/after an observed order/);
});

test('actual selected-resident Order Listing imports cannot promote an unrelated global snapshot into a baseline',async()=>{
  const {importReports}=await import('../src/imports.mjs');
  const text=(date,rows)=>[`Facility: Lodestone Commons`,`Facility #: TEST-BUILDING`,`Run Date: ${date}`,'Resident Name,Resident Number,Order Summary,Order Category,Order Status,Revision Date',...rows].join('\n');
  const s=store();s.coverage.orders=[];behavior(s,'2026-10-01');
  const first=await importReports(s,{orders:[new File([text('10/02/2026',['"Test, Resident 02",TESTRES02,Lorazepam 0.5 mg daily,Pharmacy,Active,10/01/2026'])],'Test selected subset.csv',{type:'text/csv'})]});
  const latest=await importReports(first,{orders:[new File([text('11/14/2026',['"Test, Resident 01",TESTRES01,Risperidone 0.25 mg twice daily,Pharmacy,Active,10/20/2026'])],'Test new resident orders.csv',{type:'text/csv'})]});
  const row=medication(latest);assert.equal(row.firstOrderDate,'2026-11-14');assert.equal(row.startedKnown,false);assert.equal(row.started,null);assert.equal(row.flags[0].label,'No start date');
  assert.equal(Object.hasOwn(latest.residents[key(latest)],'firstOrderListingDate'),false,'The real importer never creates explicit resident listing evidence from run dates.');
});
