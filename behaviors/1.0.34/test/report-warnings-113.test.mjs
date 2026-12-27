// SPDX-License-Identifier: AGPL-3.0-or-later
import assert from 'node:assert/strict';
import {test} from 'node:test';
import {File} from 'node:buffer';
import {createStore,mergeReports,residentKey} from '../src/model.mjs';
import {importReports,normalizeBehaviorDocument,normalizeOrdersText} from '../src/imports.mjs';
import {reportResidentWarning,reviewResidentWarning} from '../src/report-warnings.mjs';
import {buildGeometryDocument,behaviorPdfBytes} from './helpers/import-fixtures.mjs';

const resident=index=>({key:`Test-${index}`,pccId:String(index),name:`Test, Resident ${String(index).padStart(2,'0')}`});
const behaviorBatch=count=>({residents:Array.from({length:count},(_,i)=>resident(i+1)),behaviors:[],coverage:{behaviors:[{from:'2026-02-01',to:'2026-02-05'}]}});
const charted=(count,date='2026-01-15')=>Array.from({length:count},(_,i)=>({residentKey:resident(i+1).key,date,unit:i%2?'North':'South',behaviors:['No Behaviors Observed']}));
const orderRows=(count,date)=>Array.from({length:count},(_,i)=>({residentKey:resident(i+1).key,snapshotDate:date,seenOn:[date],psychotropicClass:null,status:i%2?'Discontinued':'Active',orderText:i%2?'Test monitoring order':'Test medication'}));
const orderBatch=(count,date)=>({residents:Array.from({length:count},(_,i)=>resident(i+1)),orders:[],coverage:{orders:[{from:date,to:date}]}});

test('resident warning threshold is at least ten earlier and strictly fewer than half incoming',()=>{
  for(const [previous,current,warns] of [[9,1,false],[10,4,true],[10,5,false],[11,5,true],[11,6,false],[20,10,false],[20,9,true]]){
    const actual=reportResidentWarning({behaviors:charted(previous)},behaviorBatch(current),'behaviors');
    assert.equal(!!actual,warns,`${previous} earlier, ${current} incoming`);
    if(actual){assert.equal(actual.previousCount,previous);assert.equal(actual.newCount,current);}
  }
});

test('Behavior comparison counts unique charted residents in all units and exactly the prior 30 calendar days',()=>{
  const behaviors=[...charted(10,'2026-01-02'),...charted(10,'2026-01-31'),
    {residentKey:'Test-too-old',date:'2026-01-01'}, {residentKey:'Test-same-day',date:'2026-02-01'}, {residentKey:'Test-future',date:'2026-02-02'}];
  const batch=behaviorBatch(4);batch.behaviors=charted(4,'2026-02-01');
  const warning=reportResidentWarning({behaviors,residents:{'Test-uncharted':resident(99)}},batch,'behaviors');
  assert.deepEqual({...warning,message:undefined},{family:'behaviors',newCount:4,previousCount:10,firstDate:'2026-02-01',from:'2026-01-02',referenceDate:'2026-01-31',message:undefined});
  assert.equal(warning.message,'This Behavior Monitoring report has 4 residents. Reports from the 30 days before it had 10.');
  const exact=reportResidentWarning({behaviors:charted(118)},behaviorBatch(12),'behaviors');
  assert.equal(exact.message,'This Behavior Monitoring report has 12 residents. Reports from the 30 days before it had 118.');
});

test('explicit resident observations and duplicate rows count once, without medication or behavior filtering',()=>{
  const batch=behaviorBatch(4);batch.behaviors=[...charted(4),...charted(4)];
  assert.equal(reportResidentWarning({behaviors:charted(10)},batch,'behaviors').newCount,4);
  batch.residents.push(resident(5));
  assert.equal(reportResidentWarning({behaviors:charted(10)},batch,'behaviors'),null,'an explicit resident with no behavior row still counts');
  const orders=[...orderRows(10,'2026-01-31'),...orderRows(10,'2026-01-31')];
  const warning=reportResidentWarning({orders},orderBatch(4,'2026-02-01'),'orders');
  assert.equal(warning.previousCount,10,'all statuses, nonmedication rows, and all units count once');
  assert.equal(warning.newCount,4,'explicit residents with no order row still count');
});

test('Orders use the latest observed chronological listing including the same date, and PRN never warns',()=>{
  const orders=[...orderRows(20,'2026-01-01'),...orderRows(12,'2026-01-05'),...orderRows(100,'2026-01-10')];
  assert.equal(reportResidentWarning({orders},orderBatch(4,'2026-01-06'),'orders').previousCount,12);
  assert.equal(reportResidentWarning({orders},orderBatch(4,'2026-01-05'),'orders').referenceDate,'2026-01-05');
  assert.equal(reportResidentWarning({orders},orderBatch(20,'2026-01-01'),'orders'),null,'identical same-date import does not warn');
  assert.equal(reportResidentWarning({orders},orderBatch(4,'2025-12-31'),'orders'),null,'future history is not used for an older report');
  const seen=orderRows(10,'2026-01-01').map(row=>({...row,seenOn:['2026-01-01','2026-01-04']}));
  assert.equal(reportResidentWarning({orders:seen},orderBatch(1,'2026-01-04'),'orders').referenceDate,'2026-01-04');
  assert.match(reportResidentWarning({orders:seen},orderBatch(1,'2026-01-04'),'orders').message,/has 1 resident\./);
  assert.equal(reportResidentWarning({orders,behaviors:charted(100)},orderBatch(1,'2026-01-06'),'prn'),null);
});

const csv=(count,date)=>['Facility: Lodestone Commons','Facility #: COMMONS',`Run Date: ${date}`,
  'Resident Name,Resident Number,Order Summary,Order Category,Order Status,Revision Date',
  ...Array.from({length:count},(_,i)=>`"Test, Resident ${String(i+1).padStart(2,'0')}",${1001+i},Test monitoring order,Monitoring,Active,01/01/2026`)].join('\n');
const file=(count,date)=>new File([csv(count,date)],`Test-orders-${count}.csv`,{type:'text/csv'});

test('a later warning cancels the entire real CSV batch; retry sees each earlier accepted in-memory report',async()=>{
  const initial=mergeReports(createStore(),normalizeOrdersText(csv(30,'01/05/2026'))),before=JSON.stringify(initial),decisions=[];
  const selected={orders:[file(12,'01/06/2026'),file(4,'01/07/2026')]};
  await assert.rejects(importReports(initial,selected,{onResidentWarning:warning=>{decisions.push([warning.previousCount,warning.newCount]);return decisions.length===1;}}),{name:'AbortError'});
  assert.deepEqual(decisions,[[30,12],[12,4]]);assert.equal(JSON.stringify(initial),before);
  const retried=[];
  const next=await importReports(initial,selected,{onResidentWarning:warning=>{retried.push([warning.previousCount,warning.newCount]);return true;}});
  assert.deepEqual(retried,decisions);assert.equal(JSON.stringify(initial),before);
  assert.deepEqual(['2026-01-05','2026-01-06','2026-01-07'].map(date=>new Set(next.orders.filter(row=>row.seenOn.includes(date)).map(row=>row.residentKey)).size),[30,12,4]);
  let identicalWarnings=0;
  assert.deepEqual(await importReports(next,{orders:[file(4,'01/07/2026')]},{onResidentWarning:()=>{identicalWarnings++;return false;}}),next);
  assert.equal(identicalWarnings,0);
  await assert.rejects(importReports(next,{orders:[file(1,'01/05/2026')]},{onResidentWarning:warning=>{assert.equal(warning.previousCount,30);return false;}}),{name:'AbortError'});
});

test('actual authored Behavior PDF warns using all charted residents before its first date, then adds only on acceptance',async()=>{
  const batch=normalizeBehaviorDocument(buildGeometryDocument()),initial=createStore({facility:batch.facility});
  for(let index=0;index<10;index++){
    const pccId=String(3000+index),key=residentKey(initial.facility.id,pccId);
    initial.residents[key]={key,pccId,name:`Test, Resident ${String(index+3).padStart(2,'0')}`,unit:index%2?'North':'South',longStay:false};
    initial.behaviors.push({key:`Test-history-${index}`,residentKey:key,date:index%2?'2026-01-01':'2025-12-03',time:'08:00',behaviors:['No Behaviors Observed'],interventions:[]});
  }
  initial.coverage.behaviors=[{from:'2025-12-03',to:'2026-01-01'}];
  const before=JSON.stringify(initial),selection={behaviors:[new File([behaviorPdfBytes()],'Test-behaviors.pdf',{type:'application/pdf'})]};
  let questions=0;
  await assert.rejects(importReports(initial,selection,{onResidentWarning:warning=>{questions++;assert.equal(warning.previousCount,10);assert.equal(warning.newCount,2);assert.equal(warning.firstDate,'2026-01-02');return false;}}),{name:'AbortError'});
  assert.equal(questions,1);assert.equal(JSON.stringify(initial),before);
  const next=await importReports(initial,selection,{onResidentWarning:()=>true});
  assert.equal(next.behaviors.length,14);assert.equal(JSON.stringify(initial),before);
});

test('Cancel and Abort during a pending warning prevent late acceptance, further report reads, and mutation',async()=>{
  const initial=mergeReports(createStore(),normalizeOrdersText(csv(30,'01/05/2026'))),before=JSON.stringify(initial),controller=new AbortController();
  let finishDecision,announce;const opened=new Promise(resolve=>{announce=resolve;});
  let laterReads=0;const later=file(4,'01/07/2026'),arrayBuffer=later.arrayBuffer.bind(later);later.arrayBuffer=()=>{laterReads++;return arrayBuffer();};
  const pending=importReports(initial,{orders:[file(12,'01/06/2026'),later]},{signal:controller.signal,onResidentWarning:(warning,{signal})=>{assert.equal(signal,controller.signal);announce();return new Promise(resolve=>{finishDecision=resolve;});}});
  await opened;controller.abort();await assert.rejects(pending,{name:'AbortError'});finishDecision(true);
  await Promise.resolve();assert.equal(laterReads,0);assert.equal(JSON.stringify(initial),before);
  for(const answer of [false,null,undefined])await assert.rejects(reviewResidentWarning({family:'orders'},()=>answer),{name:'AbortError'});
  const already=new AbortController();already.abort();let called=false;
  await assert.rejects(reviewResidentWarning({family:'orders'},()=>{called=true;return true;},{signal:already.signal}),{name:'AbortError'});assert.equal(called,false);
});
