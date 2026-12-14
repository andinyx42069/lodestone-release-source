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

test('an explicit resident listing fact bounds a new drug revision without a fabricated medication row',()=>{
  const s=explicitBaseline(store());order(s);
  const row=medication(s);assert.equal(row.firstOrderDate,'2026-10-02');assert.equal(row.lastAbsentOrderDate,'2026-10-02');assert.equal(row.firstSeenDate,'2026-11-14');
  assert.equal(row.startedKnown,true);assert.equal(row.startedFromRevision,true);assert.equal(row.started,'2026-10-20');
  assert.equal(row.gdr.to,'2027-10-19');assert.equal(row.gdr.due,'2027-09-19');
});

test('another resident and older global report dates do not establish an unobserved resident baseline',()=>{
  const s=store();behavior(s,'2026-10-01',2);order(s,{residentKey:key(s,2),drugName:'Test baseline medication',psychotropicClass:null,snapshotDate:'2026-10-02',seenOn:['2026-10-02']});order(s);
  const row=medication(s);assert.equal(row.firstOrderDate,'2026-11-14');assert.equal(row.startedKnown,false);assert.equal(row.started,null);assert.equal(row.startedFromRevision,false);assert.equal(row.gdr.unknown,true);
});

test('global coverage and even earlier behavior or PRN charting do not establish resident listing inclusion',()=>{
  const s=store();order(s);
  const row=medication(s);assert.equal(row.startedKnown,false);assert.equal(row.startedBefore,'2026-11-14');assert.equal(row.lastAbsentOrderDate,null);
  behavior(s,'2026-11-01');assert.equal(medication(s).startedKnown,false,'A resident first observed after Oct2 cannot be silently assigned the Oct2 baseline.');
  behavior(s,'2026-10-01');assert.equal(medication(s).startedKnown,false,'Earlier behavior does not prove inclusion in a selected-resident Order Listing.');
  s.prn.push({key:'dose-1',residentKey:key(s),date:'2026-10-01',time:'12:00',drugName:'Test medication',psychotropicClass:null,outcome:'Unknown'});
  assert.equal(medication(s).startedKnown,false,'Earlier PRN charting does not prove Order Listing inclusion either.');
});

test('old, missing, invalid and post-appearance revisions use the existing conservative appearance date',()=>{
  for(const revisionDate of ['2024-01-01','2026-10-02','','not-a-date','2026-11-15']){
    const s=explicitBaseline(store());order(s,{revisionDate});const row=medication(s);
    assert.equal(row.startedKnown,true);assert.equal(row.startedFromRevision,false);assert.equal(row.started,'2026-11-14');assert.equal(row.gdr.to,'2027-11-13');
  }
});

test('an actual resident row at an intermediate listing excludes an earlier revision anchor',()=>{
  const s=explicitBaseline(store());s.coverage.orders.splice(1,0,{from:'2026-11-01',to:'2026-11-01'});
  order(s,{drugName:'Test baseline medication',psychotropicClass:null,snapshotDate:'2026-11-01',seenOn:['2026-11-01']});order(s);
  const row=medication(s);assert.equal(row.firstOrderDate,'2026-10-02');assert.equal(row.lastAbsentOrderDate,'2026-11-01');assert.equal(row.startedFromRevision,false);assert.equal(row.started,'2026-11-14');
});

test('global listing dates and ranges never manufacture resident baselines or absent-medication observations',()=>{
  const s=store();behavior(s);behavior(s,'2026-11-01');order(s);
  const row=medication(s);assert.equal(row.lastAbsentOrderDate,null);assert.equal(row.startedKnown,false);
  s.coverage.orders.splice(1,0,{from:'2026-11-01',to:'2026-11-01'});assert.equal(medication(s).startedKnown,false);
  s.coverage.orders=[{from:'2026-10-02',to:'2026-11-01'},{from:'2026-11-14',to:'2026-11-14'}];
  assert.equal(medication(s).startedKnown,false,'A non-snapshot range cannot manufacture complete intermediate Order Listings.');
});

test('a new revision after the latest complete absence uses that later valid boundary',()=>{
  const s=store();s.coverage.orders.splice(1,0,{from:'2026-11-01',to:'2026-11-01'});
  order(s,{drugName:'Test baseline medication',psychotropicClass:null,snapshotDate:'2026-11-01',seenOn:['2026-11-01']});order(s,{revisionDate:'2026-11-02'});
  const row=medication(s);assert.equal(row.lastAbsentOrderDate,'2026-11-01');assert.equal(row.startedFromRevision,true);assert.equal(row.started,'2026-11-02');
});

test('all orders first seen together must support the bounded revision anchor',()=>{
  for(const conflicting of ['2024-01-01','']){
    const s=explicitBaseline(store());order(s);order(s,{strength:'0.5 mg',revisionDate:conflicting,orderText:'Risperidone 0.5 mg twice daily'});
    assert.equal(medication(s).startedFromRevision,false);assert.equal(medication(s).started,'2026-11-14');
  }
  const s=explicitBaseline(store());order(s,{revisionDate:'2026-10-25'});order(s,{strength:'0.5 mg',revisionDate:'2026-10-20',orderText:'Risperidone 0.5 mg twice daily'});
  assert.equal(medication(s).started,'2026-10-20');
});

test('later repeated sightings and order ingestion order do not shift the established bounded start',()=>{
  const s=explicitBaseline(store());const row=order(s);const first=medication(s);assert.equal(first.started,'2026-10-20');
  row.seenOn.push('2026-12-14');row.snapshotDate='2026-12-14';s.coverage.orders.push({from:'2026-12-14',to:'2026-12-14'});s.coverage.behaviors[0].to='2026-12-14';
  const later=medication(s);assert.equal(later.firstSeenDate,'2026-11-14');assert.equal(later.lastAbsentOrderDate,'2026-10-02');assert.equal(later.started,'2026-10-20');assert.equal(later.gdr.due,'2027-09-19');
  const before=JSON.stringify(s);M.psychotropics(s);assert.equal(JSON.stringify(s),before,'Derived start metadata does not alter saved report data.');
});

test('a medication present on the first resident listing stays unknown despite a fresh revision',()=>{
  const s=store();behavior(s);order(s,{revisionDate:'2026-10-02',seenOn:['2026-10-02','2026-11-14']});
  const row=medication(s);assert.equal(row.firstOrderDate,'2026-10-02');assert.equal(row.firstSeenDate,'2026-10-02');assert.equal(row.startedKnown,false);assert.equal(row.started,null);assert.equal(row.flags[0].label,'Last GDR not known');
});

test('the optional resident listing fact round-trips in V1 while old files derive only the medication key',()=>{
  const old=store();order(old);const before=JSON.stringify(old);validateFile(old);
  assert.equal(old.orders[0].medicationKey,'risperidone');const withoutDerived=structuredClone(old);delete withoutDerived.orders[0].medicationKey;assert.equal(JSON.stringify(withoutDerived),before);assert.deepEqual(parseBuildingFile(before),old);assert.equal(Object.hasOwn(old.residents[key(old)],'firstOrderListingDate'),false);
  const s=explicitBaseline(store());order(s);M.validateStore(s);const text=JSON.stringify(s),restored=parseBuildingFile(text);
  assert.deepEqual(restored,s);assert.equal(restored.version,1);assert.equal(medication(restored).started,'2026-10-20');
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
  const row=medication(latest);assert.equal(row.firstOrderDate,'2026-11-14');assert.equal(row.startedKnown,false);assert.equal(row.started,null);assert.equal(row.flags[0].label,'Last GDR not known');
  assert.equal(Object.hasOwn(latest.residents[key(latest)],'firstOrderListingDate'),false,'The real importer never creates explicit resident listing evidence from run dates.');
});
