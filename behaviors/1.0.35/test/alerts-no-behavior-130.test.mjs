import test from 'node:test';
import assert from 'node:assert/strict';
import {createStore,coverageSummary,followUpForEntries,residentKey} from '../src/model.mjs';
import {createSample} from '../src/sample.mjs';
import {normalizeAlertsSheets,inspectReports,importReportIntake,importReports} from '../src/imports.mjs';
import {intakeRows} from '../src/report-intake.mjs';
import {SAMPLE_ALERT_SHEETS} from '../src/sample-alert-data.mjs';
import {alertSheets,alertFile} from './helpers/alerts-128.mjs';

// Authored Test-only rows, derived in memory without changing the sample reports.
function mealOnlySheets(){
 const sheets=structuredClone(SAMPLE_ALERT_SHEETS);
 sheets.Data=[sheets.Data[0],...sheets.Data.slice(1).filter(row=>!/Task\s+Description\s*:\s*Behavior\s+Monitoring\b/i.test(String(row[9]??'')))];
 assert.equal(sheets.Data.length,2);
 return sheets;
}
function behaviorOnlyStore(){
 const store=createSample();store.alerts=[];store.coverage.alerts=[];store.settings.alertRoles={};
 return store;
}
function flaggedEntries(store){
 const key=residentKey(store.facility.id,'TESTRES02'),base={residentKey:key,date:'2026-11-12',time:'10:00',unit:'Unit 1',room:'102'};
 return [
  {...base,key:'Test .30 directed',behaviors:['Hitting Others'],interventions:[{name:'Redirect',outcome:'Same'}]},
  {...base,key:'Test .30 worsened',behaviors:['Pacing'],interventions:[{name:'Redirect',outcome:'Worsened'}]},
  {...base,key:'Test .30 no intervention',behaviors:['Pacing'],interventions:[{name:'No Interventions Attempted',outcome:null}]}
 ];
}

test('meal-only and header-only Alert Audit reports expose a no-behavior batch without coverage',()=>{
 for(const sheets of [mealOnlySheets(),{...mealOnlySheets(),Data:[mealOnlySheets().Data[0]]}]){
  const batch=normalizeAlertsSheets(sheets);
  assert.equal(batch.noBehaviorAlerts,true);
  assert.deepEqual(batch.alerts,[]);assert.deepEqual(batch.residents,[]);assert.deepEqual(batch.coverage.alerts,[]);
 }
});

test('meal-only intake keeps Alert Audit and its file count while replacing dates with the no-behavior label',async()=>{
 const intake=await inspectReports(createStore(),[alertFile(mealOnlySheets())]);
 assert.equal(intake.reports[0].family,'alerts');assert.equal(intake.reports[0].problem,undefined);
 assert.deepEqual(intakeRows(intake.reports),[{family:'alerts',name:'Alert Audit',summary:'1 file · No behavior alerts',count:1,noOrderDate:false,noBehaviorAlerts:true}]);
});

test('meal-only chooser intake is a complete no-op, including an empty building identity and added count',async()=>{
 const store=createStore(),before=JSON.stringify(store),intake=await inspectReports(store,[alertFile(mealOnlySheets())]);
 assert.equal(JSON.stringify(store),before);
 const result=await importReportIntake(store,intake);
 assert.equal(result.added,0);assert.equal(result.store,store);assert.equal(JSON.stringify(result.store),before);
 assert.equal(coverageSummary(result.store).alerts,null);assert.match(coverageSummary(result.store).text,/Alerts not added$/);
});

test('direct family import ignores a meal-only report without replacing any existing source or manual facts',async()=>{
 for(const store of [createStore(),createSample()]){
  const before=JSON.stringify(store),result=await importReports(store,{alerts:[alertFile(mealOnlySheets())]});
  assert.equal(result,store);assert.equal(JSON.stringify(result),before);
 }
});

test('meal-only intake after behavior alerts preserves all earlier alerts, coverage and store fields exactly',async()=>{
 const store=createSample(),before=JSON.stringify(store),sheets=mealOnlySheets();
 sheets['Report Details'].find(row=>row[0]==='Filters')[1]='Facilities : Lodestone Commons\nDate range : 2026-12-01 to 2026-12-14';
 const result=await importReportIntake(store,await inspectReports(store,[alertFile(sheets)]));
 assert.equal(result.added,0);assert.equal(result.store,store);assert.equal(JSON.stringify(result.store),before);
 assert.deepEqual(result.store.coverage.alerts,[{from:'2026-11-08',to:'2026-11-14'}]);
});

test('positive and meal-only reports in either chooser order import only the positive source and its dates',async()=>{
 const expected=await importReports(createStore(),{alerts:[alertFile()]}),meal=mealOnlySheets();
 meal['Report Details'].find(row=>row[0]==='Filters')[1]='Facilities : Lodestone Commons\nDate range : 2026-12-01 to 2026-12-14';
 for(const files of [[alertFile(),alertFile(meal)],[alertFile(meal),alertFile()]]){
  const initial=createStore(),intake=await inspectReports(initial,files),result=await importReportIntake(initial,intake);
  assert.equal(result.added,1);assert.deepEqual(result.store,expected);
  assert.deepEqual(intakeRows(intake.reports),[{family:'alerts',name:'Alert Audit',summary:'2 files · Nov 1 to Nov 14',count:2,noOrderDate:false}]);
 }
});

test('meal-only data does not create alert follow-up or No alert for any flagged kind and leaves PRN facts exact',async()=>{
 const store=behaviorOnlyStore(),entries=flaggedEntries(store),dose=store.prn.find(row=>row.psychotropicClass);
 assert.ok(dose);store.prn=[{...dose,key:'Test .30 same-shift dose',residentKey:entries[0].residentKey,date:entries[0].date,time:'10:05'}];
 const before=entries.map(entry=>followUpForEntries(store,entry)),intake=await inspectReports(store,[alertFile(mealOnlySheets())]);
 const result=await importReportIntake(store,intake);
 assert.equal(result.added,0);assert.equal(coverageSummary(result.store).alerts,null);
 for(const [index,entry]of entries.entries()){
  const facts=followUpForEntries(result.store,entry);
  assert.deepEqual(facts,before[index]);assert.equal(facts.prn.length,1);assert.equal(facts.alertsCovered,false);
  assert.equal(facts.nursing,null);assert.equal(facts.socialWork,null);assert.deepEqual(facts.gaps,[]);
 }
});

test('a report containing a behavior row retains No alert on all three flagged kinds elsewhere in its coverage',async()=>{
 const store=behaviorOnlyStore(),entries=flaggedEntries(store),result=await importReports(store,{alerts:[alertFile()]});
 for(const entry of entries){
  const facts=followUpForEntries(result,entry);
  assert.equal(facts.alertsCovered,true);assert.deepEqual(facts.gaps.map(gap=>gap.type),['no-alert']);
 }
});

test('malformed matching behavior rows remain rejected instead of being mislabeled as no behavior alerts',async()=>{
 for(const [column,value,code]of [[0,'Test invalid resident','ALERT_AUDIT_RESIDENT_INVALID'],[4,'Test invalid date','ALERT_AUDIT_DATE_INVALID'],[8,'','ALERT_AUDIT_DESCRIPTION_REQUIRED']]){
  const sheets=alertSheets();sheets.Data[1][column]=value;
  assert.throws(()=>normalizeAlertsSheets(sheets),error=>error.code===code);
  const initial=createStore(),intake=await inspectReports(initial,[alertFile(sheets)]),report=intake.reports[0];
  assert.equal(report.problem.code,code);assert.equal(report.batch,undefined);
  assert.equal(intakeRows(intake.reports)[0].noBehaviorAlerts,undefined);
  const result=await importReportIntake(initial,intake);assert.equal(result.added,0);assert.equal(result.store,initial);
 }
});

test('a meal-only report still requires complete headers, valid coverage and the known building identity',async()=>{
 for(const change of ['headers','coverage','building']){
  const sheets=mealOnlySheets();
  if(change==='headers')sheets.Data[0].pop();
  if(change==='coverage')sheets['Report Details'].find(row=>row[0]==='Filters')[1]='';
  if(change==='building')sheets['Report Details'].find(row=>row[0]==='Facility name')[1]='Test Building 02';
  const initial=createSample(),before=JSON.stringify(initial),intake=await inspectReports(initial,[alertFile(sheets)]);
  assert.ok(intake.reports[0].problem);assert.equal(intakeRows(intake.reports)[0].noBehaviorAlerts,undefined);
  assert.equal((await importReportIntake(initial,intake)).added,0);assert.equal(JSON.stringify(initial),before);
 }
});

test('prepared meal-only source stays a no-op after caller mutation of the visible intake batch',async()=>{
 const store=createSample(),before=JSON.stringify(store),intake=await inspectReports(store,[alertFile(mealOnlySheets())]);
 intake.reports[0].batch.noBehaviorAlerts=false;
 intake.reports[0].batch.coverage.alerts=[{from:'2026-12-01',to:'2026-12-14'}];
 const result=await importReportIntake(store,intake);
 assert.equal(result.added,0);assert.equal(result.store,store);assert.equal(JSON.stringify(result.store),before);
});

test('the authored full Test Alert Audit keeps its 11 alerts, seven notes, exact facts and positive batch shape',()=>{
 const sample=createSample(),batch=normalizeAlertsSheets(SAMPLE_ALERT_SHEETS,sample.facility);
 assert.equal(Object.hasOwn(batch,'noBehaviorAlerts'),false);
 assert.deepEqual(batch.alerts,sample.alerts);assert.deepEqual(batch.coverage.alerts,sample.coverage.alerts);
 assert.equal(batch.alerts.length,11);assert.equal(batch.alerts.flatMap(row=>row.actions).filter(row=>row.code==='PN').length,7);
});
