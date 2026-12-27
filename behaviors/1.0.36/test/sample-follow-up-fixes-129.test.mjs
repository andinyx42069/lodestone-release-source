import test from 'node:test';
import assert from 'node:assert/strict';
import {File} from 'node:buffer';
import {createHash} from 'node:crypto';
import {createStore,followUpForEntries} from '../src/model.mjs';
import {createSample} from '../src/sample.mjs';
import {inspectReports,importReportIntake,spreadsheetAlerts} from '../src/imports.mjs';
import {followUpHtml,followUpWhen} from '../src/follow-up-view.mjs';
import {SAMPLE_REPORT_ASSETS} from '../src/sample-assets.mjs';
import {SAMPLE_ALERT_SHEETS} from '../src/sample-alert-data.mjs';

const hash=value=>createHash('sha256').update(JSON.stringify(value)).digest('hex');
const selectedRows=(store,date)=>{
 const resident=Object.values(store.residents).find(row=>row.pccId==='TESTRES02');
 assert.ok(resident,'The authored Resident 02 must be present');
 const rows=store.behaviors.filter(row=>row.residentKey===resident.key&&row.date===date);
 assert.ok(rows.length,`The authored behavior for ${date} must be present`);
 return rows;
};
let importedPromise;
function imported(){
 return importedPromise??=(async()=>{
  const initial=createStore(),unchanged=JSON.stringify(initial);
  const assets=SAMPLE_REPORT_ASSETS.filter(asset=>['behaviors','alerts'].includes(asset.id));
  assert.equal(assets.length,2);
  const files=assets.map(asset=>new File([Buffer.from(asset.base64,'base64')],asset.name,{type:asset.mime}));
  const intake=await inspectReports(initial,files);
  assert.deepEqual(intake.reports.map(row=>[row.family,row.problem??null]),[['behaviors',null],['alerts',null]]);
  const result=await importReportIntake(initial,intake);
  assert.equal(result.added,2);assert.equal(JSON.stringify(initial),unchanged);
  assert.deepEqual(result.store.settings.alertRoles,{},'Fresh imports must use the role defaults without inventing saved settings');
  return result.store;
 })();
}
function roles(facts){
 const project=role=>role?{status:role.status,
  alerts:role.alerts.map(({key,residentKey,...row})=>row),
  notes:role.notes.map(({alertKey,...note})=>note),
  otherActions:role.otherActions.map(({alertKey,...action})=>action)}:null;
 return {nursing:project(facts.nursing),socialWork:project(facts.socialWork),
  gaps:facts.gaps.map(({type,role,label})=>({type,role,label})),alertsCovered:facts.alertsCovered};
}
function lines(facts,date){
 const value=[];
 for(const role of [facts.nursing,facts.socialWork])if(role?.notes.length)
  value.push(`${role.role==='social-work'?'Social work':'Nursing'} ${followUpWhen(role.notes[0].at,date)}`);
 return [...value,...facts.gaps.map(gap=>(gap.role==='social-work'?'Social work · ':'Nursing · ')+gap.label)];
}

test('authored Alert Audit coverage changes only its Filters date and preserves every alert and PN source fact',()=>{
 const asset=SAMPLE_REPORT_ASSETS.find(row=>row.id==='alerts');
 const sheets=spreadsheetAlerts(Buffer.from(asset.base64,'base64'));
 assert.deepEqual(sheets,SAMPLE_ALERT_SHEETS);
 assert.equal(sheets['Report Details'].find(row=>row[0]==='Filters')[1],
  'Facilities : Lodestone Commons\nDate range : 2026-11-08 to 2026-11-14');
 const immutable={...SAMPLE_ALERT_SHEETS,'Report Details':SAMPLE_ALERT_SHEETS['Report Details'].filter(row=>row[0]!=='Filters')};
 assert.equal(hash(immutable),'8bea9623b0ed2434d85c73dd5ef3a62d568e5d3990b661a23a467cd001ff6032');
 const sample=createSample();
 assert.deepEqual(sample.coverage.alerts,[{from:'2026-11-08',to:'2026-11-14'}]);
 assert.equal(hash(sample.alerts),'3a1a90f5bac3cf5a765c59c0acbc605bad4b6d3f84f9a45ed4a825bde71bc8d2');
 assert.equal(sample.alerts.length,11);
 assert.equal(sample.alerts.flatMap(row=>row.actions).filter(action=>action.code==='PN').length,7);
});

test('fresh Test Behaviors and Alert Audit imports match all five Try sample follow-up role lines and complete notes',async()=>{
 const sample=createSample(),loaded=await imported();
 const expected=[
  ['2026-11-14',['Nursing 9:40 AM','Social work 1:15 PM','Nursing · No note']],
  ['2026-11-13',['Nursing 5:55 PM','Social work Nov 14']],
  ['2026-11-11',['Nursing 9:30 AM','Social work · No note']],
  ['2026-11-09',['Nursing 5:20 PM','Social work Nov 10']],
  ['2026-11-08',['Nursing · No note','Social work · Not cleared']],
 ];
 for(const [date,labels]of expected){
  const sampleFacts=followUpForEntries(sample,selectedRows(sample,date));
  const importFacts=followUpForEntries(loaded,selectedRows(loaded,date));
  assert.deepEqual(roles(importFacts),roles(sampleFacts),`Full role/alert/note facts must agree on ${date}`);
  assert.deepEqual(lines(sampleFacts,date),labels,`Try sample lines on ${date}`);
  assert.deepEqual(lines(importFacts,date),labels,`Fresh imported lines on ${date}`);
 }
});

test('Resident 02 November 2, 4 and 6 show an uncheckable dash for both Try sample and ordinary report imports',async()=>{
 for(const store of [createSample(),await imported()])for(const date of ['2026-11-02','2026-11-04','2026-11-06']){
  const rows=selectedRows(store,date),facts=followUpForEntries(store,rows);
  assert.ok(rows.some(row=>row.behaviors.includes('Hitting Others')));
  assert.equal(facts.alertsCovered,false);assert.equal(facts.nursing,null);assert.equal(facts.socialWork,null);
  assert.deepEqual(facts.gaps,[]);assert.equal(facts.hasGap,false);
  assert.equal(followUpHtml({...facts,prn:[]},rows[0]),'<span class="quiet">-</span>');
 }
});

test('narrowing the authored coverage leaves every November 8 onward follow-up source result unchanged',()=>{
 const sample=createSample(),oldCoverage=structuredClone(sample);
 oldCoverage.coverage.alerts=[{from:'2026-11-01',to:'2026-11-14'}];
 const rows=sample.behaviors.filter(row=>row.date>='2026-11-08');
 assert.ok(rows.length>0);
 for(const row of rows)assert.deepEqual(followUpForEntries(sample,row),followUpForEntries(oldCoverage,row));
});
