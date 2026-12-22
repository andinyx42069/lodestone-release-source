import assert from 'node:assert/strict';
import {test} from 'node:test';
import {File} from 'node:buffer';
import {createHash} from 'node:crypto';
import {readFileSync} from 'node:fs';
import * as Model from '../src/model.mjs';
import {createSample} from '../src/sample.mjs';
import {inspectReports,importReportIntake} from '../src/imports.mjs';
import {SAMPLE_REPORT_ASSETS,SAMPLE_REPORT_DIFFERENCES,SAMPLE_REPORT_EXPECTED_SUMMARY as EXPECTED} from '../src/sample-assets.mjs';
import {sampleAssetsModule} from '../scripts/generate-sample-assets.mjs';
import {sampleReportCoreFacts} from '../scripts/sample-report-core.mjs';

const hash=value=>createHash('sha256').update(typeof value==='string'?value:JSON.stringify(value)).digest('hex');
const assetBytes=asset=>Buffer.from(asset.base64,'base64');
const key=(store,id)=>Model.residentKey(store.facility.id,id);
const realCount=row=>row.behaviors.filter(name=>!['No Behaviors Observed','Resident Not Available','Resident Refused','Not Applicable'].includes(name)).length;
let importedPromise;
function imported(){
 return importedPromise??=(async()=>{
  const initial=Model.createStore(),before=JSON.stringify(initial),warnings=[];
  const files=SAMPLE_REPORT_ASSETS.map(asset=>new File([assetBytes(asset)],asset.name,{type:asset.mime}));
  const intake=await inspectReports(initial,files);
  assert.deepEqual(intake.reports.map(row=>[row.family,row.problem??null,row.noOrderDate]),[
   ['behaviors',null,false],['orders',null,false],['prn',null,false],['alerts',null,false]]);
  const result=await importReportIntake(initial,intake,{onResidentWarning:warning=>{warnings.push(warning);throw new Error('Unexpected authored report warning');}});
  assert.equal(result.added,4);assert.deepEqual(warnings,[]);assert(result.reports.every(row=>!row.problem));
  assert.equal(JSON.stringify(initial),before,'Ordinary intake must remain atomic for the original empty file');
  return result.store;
 })();
}

test('embedded authored files reproduce exactly and retain the declared byte pins',()=>{
 assert.deepEqual(SAMPLE_REPORT_ASSETS.map(({id,name,mime})=>({id,name,mime})),[
  {id:'behaviors',name:'Test Behavior Monitoring and Interventions.pdf',mime:'application/pdf'},
  {id:'orders',name:'Test Order Listing.csv',mime:'text/csv'},
  {id:'prn',name:'Test PRN Medication Audit.pdf',mime:'application/pdf'},
  {id:'alerts',name:'Test Alert Audit.xlsx',mime:'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'}]);
 assert.deepEqual(SAMPLE_REPORT_ASSETS.slice(0,3).map(({id,bytes,sha256})=>({id,bytes,sha256})),[
  {id:'behaviors',bytes:760365,sha256:'39f049210a0ddde1d93325cdb6b021c17c6ea144619d7331dfee4d9666d86e37'},
  {id:'orders',bytes:1289,sha256:'45d825b3b0717728e001a9637c6d2eae566ee06850ae5cf4061159872fc9fb2e'},
  {id:'prn',bytes:8343,sha256:'54118bdd1da9236873178e749989c442b41f5f26004418db82b44b5f74a27471'}]);
 for(const asset of SAMPLE_REPORT_ASSETS){const bytes=assetBytes(asset);assert.equal(bytes.length,asset.bytes);assert.equal(createHash('sha256').update(bytes).digest('hex'),asset.sha256);}
 assert.equal(readFileSync(new URL('../src/sample-assets.mjs',import.meta.url),'utf8'),sampleAssetsModule());
 assert.deepEqual(EXPECTED,JSON.parse(readFileSync(new URL('./fixtures/sample-reports-127.json',import.meta.url),'utf8')));
 assert.equal(JSON.parse(readFileSync(new URL('../vendor/report-engine/package.json',import.meta.url),'utf8')).version,'0.1.22');
});

test('all four authored report files pass ordinary Add reports with no warnings',async()=>{
 const store=await imported(),facts=sampleReportCoreFacts(store);
 assert.equal(facts.facilityName,'Lodestone Commons');assert.equal(facts.residents.length,12);
 assert.equal(facts.behaviors.length,348);assert.equal(facts.currentOrders.length,9);assert.equal(facts.prn.length,14);
 assert.deepEqual(facts.coverage,EXPECTED.coverage);
 assert.deepEqual(facts.residents,EXPECTED.residents);assert.deepEqual(facts.currentOrders,EXPECTED.currentOrders);assert.deepEqual(facts.prn,EXPECTED.prn);
});

test('actual PDF/CSV/Excel parsing preserves every report-expressible sample source fact',async()=>{
 const source=sampleReportCoreFacts(createSample()),actual=sampleReportCoreFacts(await imported());
 assert.deepEqual(actual,source,'Resident identifiers, every observation/intervention/outcome, current order and individual dose must match');
 assert.equal(hash(actual),EXPECTED.coreSha256);
 assert.equal(hash(actual.behaviors),EXPECTED.behaviorFactsSha256);
 assert.equal(hash(actual.currentOrders),EXPECTED.currentOrderFactsSha256);assert.equal(hash(actual.prn),EXPECTED.prnFactsSha256);
 const alertFacts=store=>store.alerts.map(({key,residentKey,...row})=>({...row,pccId:store.residents[residentKey].pccId})),sample=createSample(),loaded=await imported();
 assert.equal(loaded.alerts.length,11);assert.equal(loaded.alerts.filter(row=>row.actions.some(action=>action.code==='PN')).length,7);assert.deepEqual(alertFacts(loaded),alertFacts(sample));assert.deepEqual(loaded.coverage.alerts,sample.coverage.alerts);
});

test('extended sample and imported reports preserve the accepted 30-day behavior pattern',async()=>{
 for(const store of[createSample(),await imported()]){
  const data=Model.dashboard(store),series=Model.dailySeries(store,Model.periodFor(store));
  assert.equal(data.behaviors,116);assert.deepEqual(series.days.map(row=>row.value),EXPECTED.current30DailyCounts);
  assert.equal(Math.min(...series.days.map(row=>row.value)),0);assert.equal(Math.max(...series.days.map(row=>row.value)),8);
  assert.equal(store.behaviors.reduce((sum,row)=>sum+realCount(row),0),215);
 }
});

test('both inputs show two psychotropics, a quiet start case and the two sleep-PRN controls',async()=>{
 for(const store of[createSample(),await imported()]){
  const medications=Model.psychotropics(store);
  assert.deepEqual(medications.rows.filter(row=>row.residentKey===key(store,'TESTRES01')).map(row=>row.drugName).sort(),['Quetiapine','Trazodone']);
  const quiet=medications.rows.find(row=>row.residentKey===key(store,'TESTRES07')&&row.drugName==='Risperidone');
  assert(quiet.flags.length&&quiet.flags.every(flag=>flag.type==='no-start-date'&&!flag.counted));
  for(const [id,drug]of[['TESTRES01','Trazodone'],['TESTRES05','Zolpidem']]){
   const row=medications.rows.find(row=>row.residentKey===key(store,id)&&row.drugName===drug);
   assert(row.flags.some(flag=>flag.type==='prn14'));assert(!row.flags.some(flag=>flag.type==='non-drug'));
  }
 }
});

test('meds-only same-day doses and uncheckable weeks remain visible in All dates',async()=>{
 for(const store of[createSample(),await imported()]){
  const resident=key(store,'TESTRES11');assert.equal(store.behaviors.filter(row=>row.residentKey===resident).reduce((sum,row)=>sum+realCount(row),0),0);
  const period=Model.periodFor(store,'all');assert.equal(period.from,'2026-08-29');assert.equal(period.to,'2026-11-14');
  const table=Model.prnWeeklyTable(store,period,{residentKey:resident});assert.equal(table.total,6);assert.equal(table.rows.length,1);
  const drug=table.rows[0];assert.equal(drug.name,'Lorazepam');
  const unchecked=drug.weeks.filter(row=>row.count&&row.nonDrug?.value===null);
  assert.deepEqual(unchecked.map(row=>[row.week,row.count,row.nonDrug.checked,row.nonDrug.uncheckable]),[['2026-08-23',1,0,1],['2026-08-30',2,0,2]]);
  assert(unchecked.every(row=>row.nonDrug.hover==='Not checked. No Behavior report covers these days.'));
  const sameDay=drug.weeks.find(row=>row.week==='2026-11-01');assert.equal(sameDay.count,2);assert.equal(sameDay.nonDrug.value,2);
  assert.deepEqual(sameDay.doses.map(row=>[row.date,row.time]),[['2026-11-05','08:15'],['2026-11-05','12:45']]);
  assert.deepEqual([drug.nonDrugTotal.count,drug.nonDrugTotal.checked,drug.nonDrugTotal.uncheckable],[3,3,3]);
 }
});

test('E0800 and E0900 facts are present while long-stay remains an explicit manual mark',async()=>{
 const sample=createSample(),actual=await imported();
 assert(Object.values(actual.residents).every(row=>row.longStay===false));
 for(const {pccId,code,days,support}of EXPECTED.cases.quality){
  assert.equal(sample.residents[key(sample,pccId)].longStay,true);
  for(const store of[sample,actual]){
   const row=Model.sectionE(store,key(store,pccId),'2026-11-14').rows.find(row=>row.code===code);
   assert.equal(row.days,days);assert.equal(row.support,support);
  }
 }
});

test('report-format omissions stay explicit instead of inventing reviews, marks or older listings',async()=>{
 const sample=createSample(),actual=await imported();
 assert.equal(actual.reviews.length,0);assert.equal(actual.marks.length,0);assert.equal(Object.keys(actual.reviewDrafts??{}).length,0);
 assert.equal(sample.reviews.length,8);assert.equal(sample.marks.length,5);
 assert.equal(sample.orders.length,10);assert.equal(actual.orders.length,9);
 assert(sample.orders.some(row=>row.drugName==='Sertraline'&&row.strength==='50 mg'));
 assert(!actual.orders.some(row=>row.drugName==='Sertraline'&&row.strength==='50 mg'));
 assert(SAMPLE_REPORT_DIFFERENCES.some(value=>value.includes('long-stay')));
 assert(SAMPLE_REPORT_DIFFERENCES.some(value=>value.includes('October 2')));
 assert(SAMPLE_REPORT_DIFFERENCES.some(value=>value.includes('twice per day')));
});
