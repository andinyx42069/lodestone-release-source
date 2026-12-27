import assert from 'node:assert/strict';
import test from 'node:test';
import * as M from '../src/model.mjs';
import {parseMedicationDetails} from '../vendor/report-engine/dist/index.js';
import {createSample} from '../src/sample.mjs';
import {fullBuilding} from './helpers/full-building-111.mjs';
function fixture(){const store=M.createStore({facility:{id:'TEST-BUILDING',name:'Test Building 01'}}),key=M.residentKey(store.facility.id,'TESTRES01');store.residents[key]={key,pccId:'TESTRES01',name:'Test, Resident 01',longStay:true};store.coverage.behaviors=[{from:'2026-10-01',to:'2026-12-13'}];return {store,key};}
function behavior(store,key,date,time='15:30',behaviors=['Pacing'],interventions=[{name:'Redirect and Reapproach',outcome:'Same'}]){const row={key:`test-behavior-${store.behaviors.length+1}`,residentKey:key,date,time,behaviors,interventions};store.behaviors.push(row);return row;}
function order(store,key,text,date,revisionDate,extra={}){const details=parseMedicationDetails(text),row={residentKey:key,drugName:details.medicationName,medicationKey:details.medicationKey,psychotropicClass:details.psychotropicClass,strength:details.strength||'',frequency:details.frequency||'',prn:details.isPrn,orderText:text,revisionDate,snapshotDate:date,seenOn:[date],status:'Active',...extra};row.key=M.orderKey(row);store.orders.push(row);store.coverage.orders=[...store.coverage.orders,{from:date,to:date}];return row;}
function dose(store,key,date,time='19:15',drugName='LORazepam'){const row={key:`test-dose-${store.prn.length+1}`,residentKey:key,date,time,drugName,psychotropicClass:'antianxiety',outcome:'Effective'};store.prn.push(row);store.coverage.prn=M.mergeCoverage([...store.coverage.prn,{from:date,to:date}]);return row;}

test('review cutoff stops at imported coverage so later imported pre-save behaviors remain since review',()=>{
  let {store,key}=fixture();store.coverage.behaviors=[{from:'2026-10-01',to:'2026-12-05'}];behavior(store,key,'2026-12-05');
  const now=new Date(2026,11,10,9,0,0),savedAt=now.toISOString(),review=M.appendReview(store,{residentKey:key,savedAt,author:'Test User'});
  assert.equal(review.reviewedThrough,'2026-12-05T23:59:59');assert.equal(review.savedAt,savedAt);
  store=M.mergeReports(store,{behaviors:[{key:'test-later-1',residentKey:key,date:'2026-12-08',time:'15:30',behaviors:['Hitting Others'],interventions:[{name:'Redirect and Reapproach',outcome:'Worsened'}]},{key:'test-later-2',residentKey:key,date:'2026-12-12',time:'12:00',behaviors:['Pacing'],interventions:[{name:'Redirect and Reapproach',outcome:'Same'}]}],coverage:{behaviors:[{from:'2026-12-06',to:'2026-12-13'}]}});
  const summary=M.residentSummary(store,key);assert.equal(summary.sinceReview,2);assert.deepEqual(summary.flags,['Directed at others','New behavior','Worsened after intervention']);assert.equal(M.residentReviewList(store).length,1);
});

test('review cutoff on today uses local save time and preserves later same-day charting',()=>{
  const {store,key}=fixture(),now=new Date(2026,11,10,9,0,0);store.coverage.behaviors=[{from:'2026-10-01',to:'2026-12-10'}];
  assert.equal(M.reviewCutoff(store,now),'2026-12-10T09:00:00');M.appendReview(store,{residentKey:key,savedAt:now.toISOString(),author:'Test User'});behavior(store,key,'2026-12-10','09:01',['Hitting Others']);assert.equal(M.residentSummary(store,key).sinceReview,1);
  store.coverage.behaviors=[{from:'2026-10-01',to:'2026-12-11'}];assert.equal(M.reviewCutoff(store,now),'2026-12-10T09:00:00');
});

test('PRN duration uses only currently listed active orders and retains a repeated old order',()=>{
  const {store,key}=fixture();store.coverage.behaviors=[];
  const old=order(store,key,'LORazepam Tablet 0.5 MG every 6 hours as needed for anxiety','2026-11-10','2026-11-01');
  order(store,key,'LORazepam Tablet 0.5 MG every 8 hours as needed for anxiety','2026-12-10','2026-12-08');
  let row=M.psychotropics(store).rows[0];assert.equal(row.prnStarted,'2026-12-08');assert.equal(row.flags.some(flag=>flag.type==='prn14'),false);
  store.orders=store.orders.filter(row=>row===old);old.seenOn.push('2026-12-10');row=M.psychotropics(store).rows[0];assert.equal(row.prnStarted,'2026-11-01');assert.equal(row.flags.find(flag=>flag.type==='prn14').days,40);
});

test('brand and generic orders and PRN doses share one medication and legacy marks remain visible',()=>{
  const {store,key}=fixture();store.coverage.behaviors=[{from:'2026-10-01',to:'2026-12-10'}];
  const first=order(store,key,'Ativan Tablet 0.5 MG Give 1 tablet as needed for anxiety','2026-12-10','2026-12-08');delete first.medicationKey;dose(store,key,'2026-12-10');
  store.marks.push({id:'test-legacy-mark',residentKey:key,drugKey:'ativan',type:'extension',date:'2026-12-10',untilDate:'2026-12-31',author:'Test User'});
  M.validateStore(store);assert.equal(first.medicationKey,'lorazepam');const result=M.psychotropics(store);assert.equal(result.rows.length,1);assert.equal(result.rows[0].drugKey,'lorazepam');assert.equal(result.rows[0].marks[0].id,'test-legacy-mark');assert.equal(result.rows[0].flags.find(flag=>flag.type==='non-drug').count,1);
});

test('brand-first strengths retain Last change without creating an automatic GDR',()=>{
  const {store,key}=fixture();store.coverage.behaviors=[];
  const old=order(store,key,'Seroquel Tablet 50 MG (QUEtiapine Fumarate) Give 1 tablet by mouth at bedtime for psychosis','2026-02-01','2026-01-05');
  const recent=order(store,key,'Seroquel Tablet 25 MG (QUEtiapine Fumarate) Give 1 tablet by mouth at bedtime for psychosis','2026-12-10','2026-11-01');
  assert.equal(old.strength,'50 MG');assert.equal(recent.strength,'25 MG');const medication=M.psychotropics(store).rows[0];assert.equal(medication.lastChange.label,'50 MG to 25 MG');assert.equal(medication.lastChange.reduction,true);assert.equal(medication.gdr,null);assert.equal(medication.started,null);
});

function rising(current,previous,reviewDate=null){const {store,key}=fixture();store.coverage.behaviors=[{from:'2026-11-30',to:'2026-12-13'}];for(let n=0;n<previous;n++)behavior(store,key,'2026-12-01');for(let n=0;n<current;n++)behavior(store,key,'2026-12-08');if(reviewDate)M.appendReview(store,{residentKey:key,savedAt:new Date(`${reviewDate}T09:00:00`).toISOString(),author:'Test User'});return {store,key};}
test('Rising needs both full weeks, doubled count and three additional behaviors; current-week review clears it',()=>{
  for(const [current,previous,expected]of [[29,7,true],[6,3,true],[4,2,false],[7,4,false]]){const {store,key}=rising(current,previous);assert.equal(!!M.risingFlag(store,key),expected);assert.equal(M.reviewFlags(store,key).includes('Rising'),expected);if(expected){const list=M.residentReviewList(store);assert.equal(list.length,1);assert.equal(list[0].rising.hover,`This week ${current} · last week ${previous}`);}}
  const a=rising(29,7,'2026-12-08');assert.equal(M.risingFlag(a.store,a.key),null);const b=rising(29,7,'2026-12-06');assert.ok(M.risingFlag(b.store,b.key));b.store.coverage.behaviors=[{from:'2026-12-01',to:'2026-12-13'}];assert.equal(M.risingFlag(b.store,b.key),null);
});

test('same-shift real interventions must precede the PRN, including a midnight-spanning shift',()=>{
  const {store,key}=fixture(),p=dose(store,key,'2026-12-10');assert.ok(M.nonDrugFlag(store,p));behavior(store,key,'2026-12-10','22:40');assert.equal(M.nonDrugFlag(store,p).timing,'later');
  store.behaviors=[];behavior(store,key,'2026-12-10','14:40');assert.ok(M.nonDrugFlag(store,p));
  store.behaviors=[];const night=dose(store,key,'2026-12-10','23:15');dose(store,key,'2026-12-11','02:00');behavior(store,key,'2026-12-11','06:40');assert.equal(M.nonDrugFlag(store,night).timing,'later');
});

test('non-drug flags group doses once per medication in the 30 days ending on PRN through',()=>{
  const {store,key}=fixture();order(store,key,'LORazepam Tablet 0.5 MG as needed for anxiety','2026-12-13','2026-12-10');store.coverage.prn=[{from:'2026-10-01',to:'2026-12-13'}];
  for(const date of ['2026-11-13','2026-11-14','2026-12-12','2026-12-13'])dose(store,key,date);
  const result=M.psychotropics(store),flag=result.rows[0].flags.find(flag=>flag.type==='non-drug');assert.equal(flag.count,3);assert.deepEqual(flag.dates,['2026-11-14','2026-12-12','2026-12-13']);assert.equal(flag.label,'3 doses, check for an earlier intervention');assert.match(flag.hover,/^Last 30 days: Nov 14, Dec 12, Dec 13\. CMS/);assert.equal(result.watch,1);assert.equal(M.dailySeries(store,M.periodFor(store,'all')).prn.length,4);
});

test('removing a medication mark restores its flag and adding after removal keeps IDs unique',()=>{
  const {store,key}=fixture();store.coverage.behaviors=[];order(store,key,'Sertraline Tablet 50 MG daily for depression','2026-12-10','2025-01-01');M.addMark(store,{residentKey:key,drugKey:'sertraline',type:'started',date:'2025-01-01',author:'Test User'});const mark=M.addMark(store,{residentKey:key,drugKey:'sertraline',type:'gdr-contraindicated',date:'2026-11-14',author:'Test User'});
  assert.equal(M.psychotropics(store).rows[0].gdr.met,true);assert.equal(M.psychotropics(store).rows[0].marks.length,2);assert.equal(M.removeMark(store,mark.id).id,mark.id);assert.equal(M.psychotropics(store).rows[0].flags.find(flag=>flag.type==='gdr').label,'GDR overdue since Oct 1, 2025');assert.throws(()=>M.removeMark(store,mark.id));
  const a=M.addMark(store,{residentKey:key,drugKey:'sertraline',type:'gdr-attempt',date:'2026-11-14',author:'Test User'}),b=M.addMark(store,{residentKey:key,drugKey:'sertraline',type:'gdr-attempt',date:'2026-11-14',author:'Test User'});M.removeMark(store,a.id);const c=M.addMark(store,{residentKey:key,drugKey:'sertraline',type:'gdr-attempt',date:'2026-11-14',author:'Test User'});assert.notEqual(c.id,b.id);
});

test('index reuse keeps filtering exact after import, append, array replacement and explicit in-place invalidation',()=>{
  let {store,key}=fixture();const first=behavior(store,key,'2026-12-10');assert.equal(M.filterRows(store).length,1);behavior(store,key,'2026-12-11');assert.equal(M.filterRows(store).length,2);
  store.behaviors=[first];assert.equal(M.filterRows(store).length,1);store=M.mergeReports(store,{behaviors:[{...first,key:'test-imported',date:'2026-12-12'}]});assert.equal(M.filterRows(store)[0].date,'2026-12-12');store.behaviors[0].date='2026-12-13';M.invalidateBehaviorIndex(store);assert.equal(M.filterRows(store)[0].date,'2026-12-13');
});

test('full-size fixture indexes 21600 rows and matches a direct reference for every resident/filter',()=>{
  const store=fullBuilding(),period=M.periodFor(store),reference=(filters={})=>store.behaviors.filter(row=>M.inPeriod(row,period)&&(!filters.residentKey||row.residentKey===filters.residentKey)&&(!filters.behavior||M.realBehaviors(row).some(b=>M.behaviorName(b)===filters.behavior))&&(!filters.unit||(row.unit||store.residents[row.residentKey]?.unit)===filters.unit)).sort((a,b)=>M.rowTimestamp(b).localeCompare(M.rowTimestamp(a)));
  assert.equal(store.behaviors.length,21600);for(const key of Object.keys(store.residents))assert.deepEqual(M.filterRows(store,period,{residentKey:key}),reference({residentKey:key}));for(const behavior of ['Pacing','Refusing Care','Hitting Others'])assert.deepEqual(M.filterRows(store,period,{behavior}),reference({behavior}));for(const unit of ['Test Unit 1','Test Unit 2','Test Unit 3','Test Unit 4'])assert.deepEqual(M.filterRows(store,period,{unit}),reference({unit}));assert.deepEqual(M.filterRows(store),reference());
});

test('sample requested Rising flags and grouped Psychotropics counts follow the new rules',()=>{
  const store=createSample(),list=M.residentReviewList(store);assert.equal(list.length,8);const rising=list.filter(row=>row.flags.includes('Rising')).map(row=>row.resident.pccId).sort();assert.deepEqual(rising,['TESTRES01','TESTRES02','TESTRES03','TESTRES04','TESTRES05','TESTRES06']);const medications=M.psychotropics(store);assert.equal(medications.needAction,6);assert.equal(medications.watch,5);assert.equal(medications.noStartDate,1);const zolpidem=medications.rows.find(row=>row.drugName==='Zolpidem');assert.equal(zolpidem.flags.some(flag=>flag.type==='non-drug'),false);
});
