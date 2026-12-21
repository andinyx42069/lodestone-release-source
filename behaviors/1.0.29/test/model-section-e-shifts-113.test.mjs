import assert from 'node:assert/strict';
import test from 'node:test';
import {spawnSync} from 'node:child_process';
import * as M from '../src/model.mjs';
import {parseBuildingFile} from '../src/persistence.mjs';

// Authored numbered Test residents only; no report files or original records.
function building(){
  const store=M.createStore({facility:{id:'TEST-BUILDING',name:'Test Building 01'}});
  for(let n=1;n<=2;n++){
    const pccId=`TESTRES0${n}`,key=M.residentKey(store.facility.id,pccId);
    store.residents[key]={key,pccId,name:`Test, Resident 0${n}`,longStay:true};
  }
  store.coverage.behaviors=[{from:'2026-11-01',to:'2026-11-14'}];return store;
}
const key=(store,n=1)=>M.residentKey(store.facility.id,`TESTRES0${n}`);
function chart(store,props={}){
  const row={key:`test-entry-${store.behaviors.length+1}`,residentKey:key(store),date:'2026-11-14',time:'16:00',behaviors:['Refusing Care'],interventions:[],...props};
  store.behaviors.push(row);return row;
}
function refusalDays(store){for(const date of ['2026-11-08','2026-11-10','2026-11-11','2026-11-12','2026-11-13'])chart(store,{date});}
function review(store,answer='no',savedAt='2026-11-14T12:00:00',props={}){
  return M.appendReview(store,{residentKey:key(store),savedAt,author:'Test User 01',refusalAgainstGoals:answer,...props});
}
const rejection=store=>M.sectionE(store,key(store),'2026-11-14').rows.find(row=>row.code==='E0800');

test('five refusal days retain their exact grid while a saved No supplies E0800 zero and removes its QM contribution',()=>{
  const store=building();refusalDays(store);
  const original=rejection(store),originalGrid=structuredClone(original.grid),beforeRows=structuredClone(store.behaviors);
  assert.equal(original.support,2);assert.equal(M.qualityMeasure(store).value,1);
  const saved=review(store),snapshot=JSON.stringify(store),row=rejection(store),qm=M.qualityMeasure(store);
  assert.equal(row.support,0);assert.equal(row.supportLabel,'0 · Not against goals');
  assert.equal(row.hover,"Review Nov 14: refusal not against the resident's goals. Not coded at E0800.");
  assert.equal(row.refusalReview,saved);assert.equal(row.days,5);assert.equal(row.observedDays,5);
  assert.deepEqual(row.grid,originalGrid);assert.deepEqual(store.behaviors,beforeRows);
  assert.equal(qm.value,0);assert.equal(qm.total,1);assert.equal(qm.percent,0);
  assert.equal(JSON.stringify(store),snapshot);
});

test('Yes and no answer keep existing frequency support and quality contribution',()=>{
  for(const answer of ['yes',null]){
    const store=building();refusalDays(store);review(store,answer);
    const row=rejection(store);assert.equal(row.support,2);assert.equal(row.days,5);
    assert.equal(Object.hasOwn(row,'supportLabel'),false);assert.equal(Object.hasOwn(row,'refusalReview'),false);
    assert.equal(M.qualityMeasure(store).value,1);
  }
  const store=building();refusalDays(store);assert.equal(rejection(store).support,2);
  M.appendReview(store,{residentKey:key(store),savedAt:'2026-11-14T12:00:00',author:'Test User 01'});
  assert.equal(rejection(store).support,2);assert.equal(M.qualityMeasure(store).value,1);
});

test('latest answered review wins even when a later saved review has no refusal answer',()=>{
  const store=building();refusalDays(store);
  review(store,'yes','2026-11-09T12:00:00');const no=review(store,'no','2026-11-13T12:00:00');
  review(store,null,'2026-11-14T12:00:00');assert.equal(rejection(store).refusalReview,no);
  review(store,'yes','2026-11-15T12:00:00');assert.equal(rejection(store).support,2);
  assert.equal(M.qualityMeasure(store).value,1);
});

test('both complete local calendar boundary days are included in the review window',()=>{
  for(const savedAt of ['2026-11-08T00:00:00','2026-11-28T23:59:59.999']){
    const store=building();refusalDays(store);const saved=review(store,'no',savedAt);
    assert.equal(rejection(store).refusalReview,saved);assert.equal(rejection(store).support,0);
  }
});

test('reviews before lookback or after ARD plus fourteen cannot override an in-window answer',()=>{
  for(const savedAt of ['2026-11-07T23:59:59.999','2026-11-29T00:00:00']){
    const store=building();refusalDays(store);review(store,'no',savedAt);
    assert.equal(rejection(store).support,2);assert.equal(M.qualityMeasure(store).value,1);
  }
  const store=building();refusalDays(store);review(store,'yes','2026-11-14T12:00:00');
  review(store,'no','2026-11-29T12:00:00');assert.equal(rejection(store).support,2);
});

test('other residents and review cutoffs do not substitute for the saved review date',()=>{
  const store=building();refusalDays(store);
  review(store,'no','2026-11-14T12:00:00',{residentKey:key(store,2)});
  review(store,'no','2026-11-29T12:00:00',{reviewedThrough:'2026-11-14T23:59:59'});
  assert.equal(rejection(store).support,2);
  const saved=review(store,'no','2026-11-15T12:00:00',{reviewedThrough:'2026-10-01T23:59:59'});
  assert.equal(rejection(store).refusalReview,saved);
});

test('excluding E0800 leaves all other qualifying quality items effective',()=>{
  for(const behavior of ['Hitting Others','Cursing at Others','Pacing','Wandering']){
    const store=building();refusalDays(store);review(store);chart(store,{behaviors:[behavior]});
    const qm=M.qualityMeasure(store);assert.equal(rejection(store).support,0);
    assert.equal(qm.value,1);assert.equal(qm.residents[0].key,key(store));
  }
  const store=building();refusalDays(store);review(store);chart(store,{behaviors:['Hallucinations']});
  assert.equal(M.qualityMeasure(store).value,0);
});

test('No preserves missing grid dates, unknown raw day total, global coverage and raw prior comparison',()=>{
  const store=building();refusalDays(store);review(store);
  const prior=M.sectionE(store,key(store),'2026-11-14','2026-11-07');
  assert.equal(prior.rows.find(row=>row.code==='E0800').prior,0);
  assert.equal(prior.change.value,'Worse');assert.deepEqual(prior.change.up,['E0800']);
  store.coverage.behaviors=[{from:'2026-11-09',to:'2026-11-14'}];
  const e=M.sectionE(store,key(store),'2026-11-14'),row=e.rows.find(item=>item.code==='E0800');
  assert.equal(e.complete,false);assert.deepEqual(e.missing,['2026-11-08']);
  assert.equal(row.support,0);assert.equal(row.days,null);assert.equal(row.observedDays,4);
  assert.equal(row.grid[0].value,null);assert.equal(e.rows[0].support,null);
  assert.equal(M.qualityMeasure(store).value,null);assert.equal(M.qualityMeasure(store).complete,false);
  assert.ok(M.sectionE(store,key(store),'').rows.every(item=>item.support===null));
});

test('review windows use device-local dates across UTC midnight, DST and calendar year boundaries',()=>{
  const model=new URL('../src/model.mjs',import.meta.url).href;
  const script=`
    import assert from 'node:assert/strict';import * as M from ${JSON.stringify(model)};
    const store=M.createStore({facility:{id:'TEST-BUILDING',name:'Test Building 01'}}),key=M.residentKey(store.facility.id,'TESTRES01');
    store.residents[key]={key,pccId:'TESTRES01',name:'Test, Resident 01',longStay:true};
    function support(ard,savedAt){store.coverage.behaviors=[{from:M.addDays(ard,-6),to:ard}];store.reviews=[];
      M.appendReview(store,{residentKey:key,author:'Test User 01',savedAt,refusalAgainstGoals:'no'});
      return M.sectionE(store,key,ard).rows.find(row=>row.code==='E0800');}
    assert.equal(support('2026-11-14','2026-11-08T04:59:59.999Z').supportLabel,undefined);
    assert.equal(support('2026-11-14','2026-11-08T05:00:00.000Z').supportLabel,'0 · Not against goals');
    assert.equal(support('2026-11-14','2026-11-29T04:59:59.999Z').supportLabel,'0 · Not against goals');
    assert.equal(support('2026-11-14','2026-11-29T05:00:00.000Z').supportLabel,undefined);
    assert.equal(support('2026-12-25','2027-01-09T04:59:59.999Z').supportLabel,'0 · Not against goals');
    assert.equal(support('2026-10-26','2026-11-10T04:59:59.999Z').supportLabel,'0 · Not against goals');
    assert.equal(support('2026-10-26','2026-11-10T05:00:00.000Z').supportLabel,undefined);
    store.coverage.behaviors=[{from:'2026-11-08',to:'2026-11-14'}];store.reviews=[];
    M.appendReview(store,{residentKey:key,author:'Test User 01',savedAt:'2026-11-14T12:00:00-05:00',refusalAgainstGoals:'no'});
    M.appendReview(store,{residentKey:key,author:'Test User 01',savedAt:'2026-11-14T16:30:00Z',refusalAgainstGoals:'yes'});
    assert.equal(M.sectionE(store,key,'2026-11-14').rows.find(row=>row.code==='E0800').supportLabel,'0 · Not against goals');
  `;
  const result=spawnSync(process.execPath,['--input-type=module','-e',script],{env:{...process.env,TZ:'America/New_York'},encoding:'utf8'});
  assert.equal(result.status,0,result.stderr||result.stdout);
});

test('two shifts preserve Day start and switching back restores the approved Evening and Night defaults',()=>{
  const store=building();store.settings.shifts[0].start='06:30';
  assert.equal(M.setShiftCount(store,2),store);
  assert.deepEqual(store.settings.shifts,[{name:'Day',start:'06:30'},{name:'Night',start:'19:00'}]);
  store.settings.shifts[1].start='20:00';M.setShiftCount(store,3);
  assert.deepEqual(store.settings.shifts,[{name:'Day',start:'06:30'},{name:'Evening',start:'15:00'},{name:'Night',start:'23:00'}]);
  const old=store.settings.shifts;store.settings.shifts[1].start='16:00';M.setShiftCount(store,3);
  assert.equal(store.settings.shifts,old);assert.equal(store.settings.shifts[1].start,'16:00');
});

test('two-shift clock boundaries and dashboard bars follow the saved array after cached three-shift reads',()=>{
  const store=building();
  for(const time of ['06:59','07:00','18:59','19:00','23:00'])chart(store,{time});
  assert.equal(M.shiftFor(store,'2026-11-14','19:00').name,'Evening');M.dashboard(store);
  M.setShiftCount(store,2);
  assert.deepEqual(M.shiftFor(store,'2026-11-14','06:59'),{name:'Night',start:'19:00',date:'2026-11-13',key:'2026-11-13|Night'});
  assert.equal(M.shiftFor(store,'2026-11-14','07:00').name,'Day');
  assert.equal(M.shiftFor(store,'2026-11-14','18:59').name,'Day');
  assert.equal(M.shiftFor(store,'2026-11-14','19:00').name,'Night');
  assert.deepEqual(M.dashboard(store).shiftBars,[{name:'Day',count:2,previous:null},{name:'Night',count:3,previous:null}]);
  M.setShiftCount(store,3);assert.equal(M.shiftFor(store,'2026-11-14','19:00').name,'Evening');
  assert.deepEqual(M.dashboard(store).shiftBars,[{name:'Day',count:1,previous:null},{name:'Evening',count:2,previous:null},{name:'Night',count:2,previous:null}]);
});

test('same-shift non-drug evidence follows two shifts including the previous-night date and coverage',()=>{
  const store=building();store.coverage.prn=[{from:'2026-11-01',to:'2026-11-14'}];
  const dose={key:'test-dose-1',residentKey:key(store),date:'2026-11-14',time:'20:00',drugName:'Lorazepam',psychotropicClass:'antianxiety',outcome:'Effective'};
  chart(store,{time:'16:00',interventions:[{name:'Toilet',outcome:'Better'}]});
  assert.equal(M.nonDrugFlag(store,dose),null);M.setShiftCount(store,2);assert.ok(M.nonDrugFlag(store,dose));
  store.behaviors=[];chart(store,{date:'2026-11-13',time:'20:00',interventions:[{name:'Toilet',outcome:'Better'}]});
  dose.time='01:00';assert.equal(M.nonDrugFlag(store,dose),null);
  M.setShiftCount(store,3);assert.ok(M.nonDrugFlag(store,dose));
  M.setShiftCount(store,2);store.behaviors=[];store.coverage.behaviors=[{from:'2026-11-14',to:'2026-11-14'}];
  assert.equal(M.nonDrugFlag(store,dose),null);
});

test('shift switches reject duplicate boundaries and invalid counts atomically',()=>{
  for(const start of ['15:00','23:00']){
    const store=building();M.setShiftCount(store,2);store.settings.shifts[0].start=start;
    const before=JSON.stringify(store),array=store.settings.shifts;
    assert.throws(()=>M.setShiftCount(store,3),/different start times/);
    assert.equal(JSON.stringify(store),before);assert.equal(store.settings.shifts,array);
  }
  const store=building();store.settings.shifts[0].start='19:00';const before=JSON.stringify(store);
  assert.throws(()=>M.setShiftCount(store,2),/different start times/);assert.equal(JSON.stringify(store),before);
  for(const count of [0,1,4,2.5,'2',null])assert.throws(()=>M.setShiftCount(store,count),/two or three shifts/);
  assert.equal(JSON.stringify(store),before);
});

test('shift count persists in the current array while actual V1 custom shifts migrate without changing their facts',()=>{
  const store=building();refusalDays(store);review(store);M.setShiftCount(store,2);
  let opened=parseBuildingFile(JSON.stringify(store));assert.deepEqual(opened,store);assert.equal(opened.version,2);
  assert.equal(Object.hasOwn(opened.settings,'shiftCount'),false);
  M.setShiftCount(opened,3);assert.deepEqual(parseBuildingFile(JSON.stringify(opened)),opened);
  for(const shifts of [[{name:'Test shift 01',start:'06:00'}],[{name:'Test shift 01',start:'00:00'},{name:'Test shift 02',start:'06:00'},{name:'Test shift 03',start:'12:00'},{name:'Test shift 04',start:'18:00'}]]){
    const legacy=building();legacy.version=1;delete legacy.alerts;delete legacy.coverage.alerts;delete legacy.settings.alertRoles;legacy.settings.shifts=shifts;const before=JSON.stringify(legacy),migrated=parseBuildingFile(before);
    assert.equal(migrated.version,2);assert.deepEqual(migrated.settings.shifts,shifts);assert.deepEqual(migrated.alerts,[]);assert.equal(JSON.stringify(legacy),before);
    const inverse=structuredClone(migrated);inverse.version=1;delete inverse.alerts;delete inverse.coverage.alerts;delete inverse.settings.alertRoles;assert.equal(JSON.stringify(inverse),before);
  }
});
