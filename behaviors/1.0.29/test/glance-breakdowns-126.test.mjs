import test from 'node:test';
import assert from 'node:assert/strict';
import * as M from '../src/model.mjs';
import {createSample} from '../src/sample.mjs';

// Authored numbered Test records only; no original reports are fixtures.
function base(){
 const store=M.createStore({facility:{id:'TEST-GLANCE-126',name:'Lodestone Commons'}}),pccId='TESTRES01',key=M.residentKey(store.facility.id,pccId);
 store.residents[key]={key,pccId,name:'Test, Resident 01',unit:'Unit C',room:'01',longStay:false};store.coverage.behaviors=[{from:'2026-12-05',to:'2026-12-18'}];return {store,key};
}
function add(store,key,date,time,behaviors,unit,missing=false){const row={key:'Test-entry-'+(store.behaviors.length+1),residentKey:key,date,time,behaviors,unit,room:'01',interventions:missing?[{name:'No Interventions Attempted',outcome:null}]:[{name:'Provide Comfort',outcome:'Better'}]};store.behaviors.push(row);return row;}
function fixture(){
 const {store,key}=base();
 add(store,key,'2026-12-12','09:00',['Hitting Others','Pacing'],'Unit B',true);
 add(store,key,'2026-12-13','17:00',['Cursing at Others'],'Unit A');
 add(store,key,'2026-12-14','01:00',['Disrobing in Public'],'Unit B',true);
 add(store,key,'2026-12-18','23:00',['Agitated','Wandering'],'');
 add(store,key,'2026-12-05','09:00',['Hitting Others'],'Unit A',true);
 add(store,key,'2026-12-06','17:00',['Cursing at Others','Pacing'],'Unit D',true);
 add(store,key,'2026-12-07','01:00',['Rummaging'],'Unit D');
 return {store,key};
}
const dashboard=store=>M.dashboard(store,M.periodFor(store,'7'));
const total=(items,field='count')=>items.reduce((sum,row)=>sum+row[field],0);

test('glance breakdowns expose exact category, shift and unit counts for both complete seven-day periods',()=>{
 const {store}=fixture(),data=dashboard(store);
 assert.deepEqual(data.categoryBars,[{name:'Physical toward others',count:1,previous:1},{name:'Verbal toward others',count:1,previous:1},{name:'Socially inappropriate',count:1,previous:1},{name:'Other',count:3,previous:1}]);
 assert.deepEqual(data.shiftBars,[{name:'Day',count:2,previous:1},{name:'Evening',count:1,previous:2},{name:'Night',count:3,previous:1}]);
 assert.deepEqual(data.unitBars,[{name:'Unit A',count:1,previous:1},{name:'Unit B',count:3,previous:0},{name:'Unit C',count:2,previous:0},{name:'Unit D',count:0,previous:3}]);
 assert.equal(data.behaviors,6);for(const rows of [data.categoryBars,data.shiftBars,data.unitBars]){assert.equal(total(rows),6);assert.equal(total(rows,'previous'),4);}
});

test('the fifth metric compares missing-intervention entry counts while retaining the legacy count and denominator',()=>{
 const {store}=fixture(),data=dashboard(store);
 assert.deepEqual(data.noIntervention,{count:2,total:4});assert.deepEqual(data.missingIntervention,{value:2,total:4,previous:2,direction:'same',count:2});
 assert.equal(data.previousPeriod.from,'2026-12-05');assert.equal(data.previousPeriod.to,'2026-12-11');assert.equal(data.period.from,'2026-12-12');assert.equal(data.period.to,'2026-12-18');
});

test('prior-only units remain alphabetically ordered with a zero current count while units empty in both periods disappear',()=>{
 const {store,key}=fixture();add(store,key,'2026-12-13','09:00',['No Behaviors Observed'],'Quiet Unit');add(store,key,'2026-12-06','09:00',['Resident Not Available'],'Old Quiet Unit');
 assert.deepEqual(dashboard(store).unitBars.map(row=>row.name),['Unit A','Unit B','Unit C','Unit D']);assert.deepEqual(dashboard(store).unitBars.at(-1),{name:'Unit D',count:0,previous:3});
});

test('incomplete prior coverage makes every comparison null and excludes prior-only units',()=>{
 const {store}=fixture();store.coverage.behaviors=[{from:'2026-12-06',to:'2026-12-18'}];const data=dashboard(store);
 for(const rows of [data.categoryBars,data.shiftBars,data.unitBars])assert.ok(rows.every(row=>row.previous===null));
 assert.deepEqual(data.unitBars.map(row=>row.name),['Unit A','Unit B','Unit C']);assert.equal(data.missingIntervention.previous,null);assert.equal(data.missingIntervention.direction,null);assert.equal(data.missingIntervention.value,2);assert.deepEqual(data.noIntervention,{count:2,total:4});
});

test('All dates has no earlier comparison for breakdowns or the missing-intervention metric',()=>{
 const {store}=fixture(),data=M.dashboard(store,M.periodFor(store,'all'));
 assert.equal(data.behaviors,10);assert.equal(data.missingIntervention.count,4);assert.equal(data.missingIntervention.previous,null);assert.equal(data.missingIntervention.direction,null);for(const rows of [data.categoryBars,data.shiftBars,data.unitBars])assert.ok(rows.every(row=>row.previous===null));
});

test('fully covered quiet prior dates provide actual zero comparisons rather than null',()=>{
 const {store}=fixture();store.behaviors=store.behaviors.filter(row=>row.date>='2026-12-12');const data=dashboard(store);
 for(const rows of [data.categoryBars,data.shiftBars,data.unitBars])assert.ok(rows.every(row=>row.previous===0));assert.equal(data.missingIntervention.previous,0);assert.equal(data.missingIntervention.direction,'up');assert.deepEqual(data.unitBars.map(row=>row.name),['Unit A','Unit B','Unit C']);
});

test('a quiet current period keeps covered prior counts and a downward missing-intervention comparison',()=>{
 const {store}=fixture();store.behaviors=store.behaviors.filter(row=>row.date<'2026-12-12');const data=dashboard(store);
 assert.equal(data.behaviors,0);assert.deepEqual(data.noIntervention,{count:0,total:0});assert.equal(data.missingIntervention.previous,2);assert.equal(data.missingIntervention.direction,'down');assert.deepEqual(data.unitBars,[{name:'Unit A',count:0,previous:1},{name:'Unit D',count:0,previous:3}]);for(const rows of [data.categoryBars,data.shiftBars,data.unitBars]){assert.equal(total(rows),0);assert.equal(total(rows,'previous'),4);}
});

test('weighted condensed no-behavior entries remain in entry totals and outside missing-intervention counts',()=>{
 const {store,key}=fixture();store.behaviors.push({key:'Test-condensed-current',residentKey:key,date:'2026-12-13',unit:'Quiet Unit',room:'01',count:7,condensed:true,excludedInterventions:{'No Interventions Attempted':7},locationCounts:[{unit:'Quiet Unit',room:'01',count:3},{unit:'Unit B',room:'01',count:4}]},{key:'Test-condensed-prior',residentKey:key,date:'2026-12-08',unit:'Old Quiet Unit',room:'01',count:11,condensed:true,excludedInterventions:{'No Interventions Attempted':11}});
 const data=dashboard(store),old=M.dashboard(store,data.previousPeriod);assert.equal(data.entries,11);assert.equal(old.entries,14);assert.deepEqual(data.noIntervention,{count:2,total:4});assert.equal(data.missingIntervention.previous,2);assert.equal(data.behaviors,6);assert.deepEqual(data.unitBars.map(row=>row.name),['Unit A','Unit B','Unit C','Unit D']);
});

test('a shared custom period consistently changes every breakdown and the fifth metric',()=>{
 const {store,key}=fixture();store.coverage.behaviors=[{from:'2026-11-13',to:'2026-12-18'}];add(store,key,'2026-11-14','09:00',['Pacing'],'Unit Z',true);const period=M.periodFor(store,{from:'2026-12-01',to:'2026-12-18'}),data=M.dashboard(store,period);
 assert.equal(data.previousPeriod.from,'2026-11-13');assert.equal(data.previousPeriod.to,'2026-11-30');assert.equal(data.behaviors,10);assert.equal(data.missingIntervention.count,4);assert.equal(data.missingIntervention.total,7);assert.equal(data.missingIntervention.previous,1);assert.equal(data.missingIntervention.direction,'up');for(const rows of [data.categoryBars,data.shiftBars,data.unitBars]){assert.equal(total(rows),10);assert.equal(total(rows,'previous'),1);}assert.deepEqual(data.unitBars.at(-1),{name:'Unit Z',count:0,previous:1});
});

test('two-shift comparisons use saved shift-array order and existing clock boundaries',()=>{
 const {store}=fixture();store.settings.shifts=[{name:'Night',start:'19:00'},{name:'Day',start:'07:00'}];assert.deepEqual(dashboard(store).shiftBars,[{name:'Night',count:3,previous:1},{name:'Day',count:3,previous:3}]);
});

test('comparison queries preserve source records and retain existing missing-time shift uncertainty',()=>{
 const {store,key}=fixture();add(store,key,'2026-12-15','',['Pacing'],'Unit A');const before=JSON.stringify(store),data=dashboard(store);assert.equal(data.behaviors,7);assert.equal(total(data.shiftBars),6);assert.equal(total(data.categoryBars),7);assert.equal(total(data.unitBars),7);M.dashboard(store,M.periodFor(store,'all'));assert.equal(JSON.stringify(store),before);
});

test('the unchanged authored sample keeps its accepted counts and supplies complete earlier breakdowns',()=>{
 const store=createSample(),before=JSON.stringify(store),data=M.dashboard(store),prior=M.filterRows(store,data.previousPeriod).reduce((sum,row)=>sum+M.realBehaviors(row).length,0);
 assert.deepEqual(data.noIntervention,{count:3,total:115});assert.equal(data.missingIntervention.value,3);assert.equal(data.missingIntervention.total,115);assert.equal(data.missingIntervention.previous,0);assert.equal(data.missingIntervention.direction,'up');assert.equal(data.behaviors,116);
 assert.deepEqual(data.categoryBars.map(row=>row.count),[13,13,12,78]);assert.deepEqual(data.shiftBars.map(row=>row.count),[38,38,40]);assert.deepEqual(data.unitBars.map(row=>row.count),[54,50,12]);for(const rows of [data.categoryBars,data.shiftBars,data.unitBars]){assert.ok(rows.every(row=>row.previous!==null));assert.equal(total(rows),116);assert.equal(total(rows,'previous'),prior);}assert.equal(JSON.stringify(store),before);
});
