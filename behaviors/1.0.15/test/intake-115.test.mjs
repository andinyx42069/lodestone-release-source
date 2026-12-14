import test from 'node:test';
import assert from 'node:assert/strict';
import {File} from 'node:buffer';
import {inspectReports,importReportIntake,normalizeOrdersText} from '../src/imports.mjs';
import {createStore,residentKey,mergeReports} from '../src/model.mjs';
import {intakeRows,ORDER_DATE_WARNING} from '../src/report-intake.mjs';
import {reportResidentWarning} from '../src/report-warnings.mjs';
import {intakeFiles,ordersCsv,filteredBehaviorFile} from './helpers/intake-fixtures-115.mjs';

test('one selection recognizes content despite misleading names and sorts all three families in either input order',async()=>{
  const files=intakeFiles();
  for(const selected of [[files.prn,files.orders,files.behavior],[files.behavior,files.orders,files.prn]]){
    const store=createStore(),before=JSON.stringify(store),intake=await inspectReports(store,selected);
    assert.equal(JSON.stringify(store),before);assert(intake.reports.every(report=>!report.problem));
    const rows=intakeRows(intake.reports);assert.deepEqual(rows.map(row=>row.family),['behaviors','orders','prn']);assert.equal(rows[0].summary,'1 PDF · Jan 2 to Jan 4');assert.equal(rows[1].summary,'Jan 5');assert.equal(rows[2].summary,'1 PDF · Jan 2 to Jan 4');
    assert.equal(rows[1].noOrderDate,true);assert.equal(ORDER_DATE_WARNING,'PRN timing uses revision dates. Include Order Date next time.');
    const result=await importReportIntake(store,intake);assert.equal(result.added,3);assert.equal(result.store.behaviors.length,4);assert.equal(result.store.orders.length,1);assert.equal(result.store.prn.length,1);assert.equal(JSON.stringify(store),before);
  }
});

test('a bad Order Listing and unrelated PDF remain actionable while Add imports good Behavior and PRN only',async()=>{
  const files=intakeFiles(),store=createStore(),intake=await inspectReports(store,[files.missingSummary,files.unknown,files.behavior,files.prn]);
  const bad=intake.reports.filter(report=>report.problem);assert.equal(bad.length,2);
  assert.equal(bad.find(report=>report.family==='orders').problem.message,'No Order Summary column. Run it again with Order Summary.');
  const unrelated=bad.find(report=>report.family===null);assert.equal(unrelated.problem.message,'Not one of the three reports.');assert.match(unrelated.problem.detail,/Order Listing\.pdf/);
  const result=await importReportIntake(store,intake);assert.equal(result.added,2);assert.equal(result.store.orders.length,0);assert.equal(result.store.behaviors.length,4);assert.equal(result.store.prn.length,1);
});

test('Behavior filter and layout failures show fixes and keep page/internal details out of row copy',async()=>{
  const files=intakeFiles(),intake=await inspectReports(createStore(),[filteredBehaviorFile(),files.badBehavior]);
  assert.equal(intake.reports[0].problem.message,'Run with a filter. Run it for the whole building and all residents.');assert.match(intake.reports[0].problem.detail,/Page 4|behavior-document\.filtered-report/);
  assert.equal(intake.reports[1].problem.message,'Not the full report layout. Export it again as a PDF with all columns.');assert.match(intake.reports[1].problem.detail,/Page 1|65-column/);
  for(const report of intake.reports)assert.doesNotMatch(report.problem.message,/Page \d|behavior-document|65-column/);
});

test('different-building reports keep current wording and cannot alter a loaded building',async()=>{
  const files=intakeFiles(),initial=await importReportIntake(createStore(),await inspectReports(createStore(),[files.orders])),before=JSON.stringify(initial.store);
  const different=new File([ordersCsv({facility:'Test Building 02'})],'Test different.csv'),intake=await inspectReports(initial.store,[different]);
  assert.equal(intake.reports[0].problem.message,'Test different.csv belongs to a different building. Choose a report for this behaviors file.');
  const result=await importReportIntake(initial.store,intake);assert.equal(result.added,0);assert.equal(JSON.stringify(result.store),before);
});

test('manufactured or modified display rows cannot bypass the parsed report checks',async()=>{
  const files=intakeFiles(),store=createStore();await assert.rejects(importReportIntake(store,{reports:[{family:'orders',batch:{orders:[]}}]}),/Choose the reports again/);
  const intake=await inspectReports(store,[files.orders]);intake.reports[0].batch.orders[0].orderText='Test forged replacement';
  const result=await importReportIntake(store,intake);assert.equal(result.store.orders[0].orderText,'Lorazepam 0.5 mg every 6 hours PRN');
});

test('an input over 50 MB has the existing actionable size fix without reading or allocating the input',async()=>{
  let reads=0;const file={name:'Test oversized.pdf',size:50*1024*1024+1,arrayBuffer(){reads++;throw Error('The size guard must run first.');}};
  const intake=await inspectReports(createStore(),[file]);assert.equal(reads,0);assert.equal(intake.reports[0].problem.message,'This report exceeds 50 MB. Choose a smaller report.');
});

test('a normalized Struck-out-only report changes nothing and retains the missing Order Date warning',async()=>{
  const file=new File([ordersCsv({status:'Struck out'})],'Test struck out.csv'),store=createStore(),before=JSON.stringify(store),intake=await inspectReports(store,[file]);
  assert.equal(intake.reports[0].problem,undefined);assert.equal(intake.reports[0].noOrderDate,true);assert.equal(intake.reports[0].batch.orderIgnoredOnly,true);
  assert.equal(JSON.stringify(mergeReports(store,intake.reports[0].batch)),before);const result=await importReportIntake(store,intake);assert.equal(result.added,0);assert.equal(JSON.stringify(result.store),before);
});

test('Cancel at a fewer-residents warning rejects the whole staged batch, including an earlier Orders bridge',async()=>{
  const files=intakeFiles(),store=createStore({facility:{id:'LEGACY-COMMONS',name:'Lodestone Commons',sourceId:'COMMONS'}});store.coverage.behaviors=[{from:'2025-12-03',to:'2026-01-01'}];
  for(let n=1;n<=10;n++){const pccId=String(1000+n),key=residentKey(store.facility.id,pccId);store.residents[key]={key,pccId,name:'Test, Resident '+n,longStay:false,unit:'North',room:String(n)};store.behaviors.push({key:'Test prior '+n,residentKey:key,date:'2025-12-31',time:'08:00',behaviors:['No Behaviors Observed'],interventions:[]});}
  const before=JSON.stringify(store),intake=await inspectReports(store,[files.behavior,files.orders]);assert(intake.reports.every(report=>!report.problem));let warnings=0;
  await assert.rejects(importReportIntake(store,intake,{onResidentWarning:async warning=>{warnings++;assert.equal(warning.previousCount,10);assert.equal(warning.newCount,2);return false;}}),error=>error.name==='AbortError');assert.equal(warnings,1);assert.equal(JSON.stringify(store),before);
});

test('a report deadline becomes a skippable problem; user Abort still rejects inspection immediately',async t=>{
  t.mock.timers.enable({apis:['setTimeout']});t.after(()=>t.mock.timers.reset());
  const stalled={name:'Test stalled.pdf',size:20,arrayBuffer:()=>new Promise(()=>{})},files=intakeFiles(),pending=inspectReports(createStore(),[stalled,files.orders]);pending.catch(()=>{});
  await Promise.resolve();await Promise.resolve();t.mock.timers.tick(30000);const intake=await pending;assert.match(intake.reports[0].problem.message,/could not be read/);assert.equal(intake.reports[1].problem,undefined);assert.equal((await importReportIntake(createStore(),intake)).added,1);
  const controller=new AbortController(),canceled=inspectReports(createStore(),[stalled],{signal:controller.signal});canceled.catch(()=>{});controller.abort();await assert.rejects(canceled,error=>error.name==='AbortError');
});

test('history filters reach the model as source evidence and closed-only/Struck-out rows do not create current snapshots',()=>{
  const closed=normalizeOrdersText(ordersCsv({statusFilter:'Discontinued, Completed',status:'Discontinued'}));assert.equal(closed.orderHistoryIncluded,true);assert.equal(closed.orderSnapshotIncluded,false);assert.equal(closed.coverage.orders[0].to,'2026-01-05');
  const active=normalizeOrdersText(ordersCsv({statusFilter:'Active, Discontinued, Completed',orderDate:true}));assert.equal(active.orderHistoryIncluded,true);assert.notEqual(active.orderSnapshotIncluded,false);
  const contraryFilter=normalizeOrdersText(ordersCsv({statusFilter:'Discontinued, Completed',status:'Active',orderDate:true}));assert.equal(contraryFilter.orderHistoryIncluded,true);assert.notEqual(contraryFilter.orderSnapshotIncluded,false,'An actual Active source row still belongs to the current snapshot.');
  const struck=normalizeOrdersText(ordersCsv({statusFilter:'Active',status:'Struck out'}));assert.equal(struck.orders.length,0);assert.equal(struck.residents.length,0);assert.equal(struck.orderHistoryIncluded,undefined);assert.equal(struck.orderSnapshotIncluded,false);
});

test('history-only Orders source sightings never become the fewer-residents comparison snapshot',()=>{
  const facility={id:'TEST-WARNING-115',name:'Test Building 115'};
  const batch=(count,date,{history=false,snapshot=true}={})=>{
    const residents=[],orders=[];
    for(let n=1;n<=count;n++){
      const pccId='TEST-'+String(n).padStart(3,'0'),key=residentKey(facility.id,pccId);
      residents.push({key,pccId,name:'Test, Resident '+String(n).padStart(3,'0')});
      orders.push({residentKey:key,orderText:'Sertraline 50 MG daily',drugName:'Sertraline',medicationKey:'sertraline',strength:'50 MG',frequency:'daily',psychotropicClass:'antidepressant',prn:false,revisionDate:'2026-01-01',orderDate:'2026-01-01',status:history?'Completed':'Active',snapshotDate:date,seenOn:[date]});
    }
    return {facility,residents,orders,coverage:{orders:[{from:date,to:date}]},orderHistoryIncluded:history,orderSnapshotIncluded:snapshot};
  };
  const current=mergeReports(createStore({facility}),batch(100,'2026-12-01'));
  const withHistory=mergeReports(current,batch(300,'2026-12-13',{history:true,snapshot:false}));
  assert.deepEqual(withHistory.coverage.orders,current.coverage.orders);
  assert.equal(reportResidentWarning(withHistory,batch(100,'2026-12-20'),'orders'),null);
  const expected=reportResidentWarning(current,batch(40,'2026-12-20'),'orders');
  assert.equal(expected.previousCount,100);assert.equal(expected.referenceDate,'2026-12-01');
  assert.deepEqual(reportResidentWarning(withHistory,batch(40,'2026-12-20'),'orders'),expected,'A genuine reduction still warns against the previous current listing.');
  const mixed=structuredClone(current);
  for(const row of mixed.orders){row.seenOn.push('2026-12-13');row.snapshotDate='2026-12-13';row.historySeenOn=['2026-12-13'];}
  assert.deepEqual(reportResidentWarning(mixed,batch(40,'2026-12-20'),'orders'),expected,'Only the historical date is excluded, not the entire row.');
  const legacy=structuredClone(current);
  for(const row of legacy.orders){row.status='Completed';delete row.historySeenOn;}
  assert.deepEqual(reportResidentWarning(legacy,batch(40,'2026-12-20'),'orders'),expected,'Older V1 rows without history-only metadata retain the existing status/count rule.');
});
