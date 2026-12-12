import assert from 'node:assert/strict';
import test from 'node:test';
import {spawnSync} from 'node:child_process';
import * as M from '../src/model.mjs';

function building({from='2026-09-01',to='2026-11-14',residents=1}={}){
  const store=M.createStore({facility:{id:'TEST-OUTCOMES',name:'Lodestone Commons'}});
  for(let n=1;n<=residents;n++){
    const pccId=`TESTRES${String(n).padStart(2,'0')}`,key=M.residentKey(store.facility.id,pccId);
    store.residents[key]={key,pccId,name:`Test, Resident ${String(n).padStart(2,'0')}`,unit:'Unit 1',room:String(100+n),longStay:false};
  }
  store.coverage.behaviors=from&&to?[{from,to}]:[];
  return store;
}
const key=(store,n=1)=>M.residentKey(store.facility.id,`TESTRES${String(n).padStart(2,'0')}`);
function review(store,date,n=1,props={}){
  return M.appendReview(store,{residentKey:key(store,n),savedAt:`${date}T12:00:00`,author:'Test User',...props});
}
function entry(store,date,behaviors=['Pacing'],n=1,props={}){
  store.behaviors.push({key:`test-entry-${store.behaviors.length+1}`,residentKey:key(store,n),date,time:'12:00',behaviors,interventions:[{name:'Provide Comfort',outcome:'Better'}],...props});
}

test('outcomes cap equal comparison windows at 30 days and leave later data out',()=>{
  const store=building();review(store,'2026-10-01');
  entry(store,'2026-09-01',['Pacing','Wandering']);
  entry(store,'2026-08-31',['Pacing','Wandering','Hitting Others']);
  entry(store,'2026-10-31');entry(store,'2026-11-01',['Pacing','Wandering']);
  const result=M.reviewOutcomes(store),row=result.rows[0];
  assert.equal(row.days,30);assert.equal(row.before,2);assert.equal(row.after,1);
  assert.deepEqual([result.reviewed,result.counted,result.fewer,result.same,result.more],[1,1,1,0,0]);
});

test('outcomes exclude all behavior on the review day and count behaviors instead of entries',()=>{
  const store=building();review(store,'2026-11-07');
  entry(store,'2026-11-06',['Pacing','Wandering','No Behaviors Observed']);
  entry(store,'2026-11-07',['Pacing','Wandering','Hitting Others']);
  entry(store,'2026-11-08',['Pacing']);entry(store,'2026-11-09',['No Behaviors Observed']);
  const row=M.reviewOutcomes(store).rows[0];
  assert.deepEqual([row.days,row.before,row.after],[7,2,1]);
  assert.equal(M.dailySeries(store,{from:'2026-10-31',to:'2026-11-06',days:M.dateRange('2026-10-31','2026-11-06')}).days.reduce((sum,d)=>sum+(d.value??0),0),row.before);
});

test('outcomes start at seven elapsed calendar days and leave a six-day review pending',()=>{
  const store=building({residents:2});review(store,'2026-11-07',1);review(store,'2026-11-08',2);
  const result=M.reviewOutcomes(store);
  assert.deepEqual(result.rows.map(row=>[row.key,row.days]),[[key(store,1),7]]);
  assert.deepEqual([result.reviewed,result.counted,result.pendingRecent,result.pendingCoverage],[2,1,1,0]);
  assert.equal(result.same,1,'covered quiet days establish a true zero-to-zero comparison');
});

test('a gap on either side excludes the resident even when behavior rows exist on that date',()=>{
  for(const missing of ['2026-11-03','2026-11-11']){
    const store=building();review(store,'2026-11-07');
    store.coverage.behaviors=[{from:'2026-09-01',to:M.addDays(missing,-1)},{from:M.addDays(missing,1),to:'2026-11-14'}];
    entry(store,missing);
    const result=M.reviewOutcomes(store);
    assert.deepEqual([result.counted,result.pendingRecent,result.pendingCoverage],[0,0,1],missing);
  }
});

test('adjacent report ranges cover a window and a gap only on the omitted review day is allowed',()=>{
  const store=building();review(store,'2026-11-07');
  store.coverage.behaviors=[{from:'2026-10-31',to:'2026-11-03'},{from:'2026-11-04',to:'2026-11-06'},{from:'2026-11-08',to:'2026-11-10'},{from:'2026-11-11',to:'2026-11-14'}];
  assert.equal(M.reviewOutcomes(store).counted,1);
});

test('outcomes use only each resident’s latest saved review and do not mutate the building',()=>{
  const store=building({residents:2});
  review(store,'2026-10-01');review(store,'2026-11-07');
  review(store,'2026-11-10',2);review(store,'2026-10-01',2);
  entry(store,'2026-10-02',['Pacing','Wandering']);entry(store,'2026-11-06');
  const before=JSON.stringify(store),result=M.reviewOutcomes(store);
  assert.deepEqual([result.reviewed,result.counted,result.pendingRecent],[2,1,1]);
  assert.equal(result.rows[0].reviewDate,'2026-11-07');assert.equal(result.rows[0].before,1);
  assert.equal(JSON.stringify(store),before);
});

test('more behaviors after sort first, then each group uses oldest review date and stable identity',()=>{
  const store=building({residents:5});
  for(const [n,date]of [[1,'2026-11-04'],[2,'2026-10-30'],[3,'2026-11-05'],[4,'2026-11-01'],[5,'2026-11-01']])review(store,date,n);
  entry(store,'2026-11-10',['Pacing'],1);entry(store,'2026-11-10',['Pacing'],3);
  entry(store,'2026-10-29',['Pacing'],2);entry(store,'2026-10-31',['Pacing'],4);
  const result=M.reviewOutcomes(store);
  assert.deepEqual(result.rows.map(row=>row.key),[1,3,2,4,5].map(n=>key(store,n)));
  assert.deepEqual([result.fewer,result.same,result.more],[2,1,2]);
});

test('outcomes stay pending without behavior coverage and ignore residents without saved reviews',()=>{
  const store=building({from:null,to:null,residents:2});review(store,'2026-11-07');
  entry(store,'2026-11-14');store.coverage.orders=[{from:'2026-11-14',to:'2026-11-14'}];
  const result=M.reviewOutcomes(store);
  assert.deepEqual([result.reviewed,result.counted,result.pendingCoverage,result.pendingRecent],[1,0,1,0]);
  store.reviews=[];
  assert.deepEqual(M.reviewOutcomes(store),{reviewed:0,counted:0,rows:[],fewer:0,same:0,more:0,pendingRecent:0,pendingCoverage:0});
});

test('review windows span a year boundary with correct inclusive endpoints',()=>{
  const store=building({from:'2026-12-20',to:'2027-01-07'});review(store,'2026-12-31');
  entry(store,'2026-12-24');entry(store,'2026-12-23',['Pacing','Wandering']);entry(store,'2027-01-07',['Pacing','Wandering']);
  const row=M.reviewOutcomes(store).rows[0];
  assert.deepEqual([row.days,row.before,row.after],[7,1,2]);
});

test('outcomes use local review dates and calendar days across daylight-saving time',()=>{
  const model=new URL('../src/model.mjs',import.meta.url).href;
  const script=`
    import assert from 'node:assert/strict';
    import * as M from ${JSON.stringify(model)};
    const store=M.createStore({facility:{id:'TEST-OUTCOMES',name:'Lodestone Commons'}}),key=M.residentKey('TEST-OUTCOMES','TESTRES01');
    store.residents[key]={key,pccId:'TESTRES01',name:'Test, Resident 01'};
    store.coverage.behaviors=[{from:'2026-10-20',to:'2026-11-07'}];
    M.appendReview(store,{residentKey:key,savedAt:'2026-11-01T00:30:00.000Z',author:'Test User'});
    const row=M.reviewOutcomes(store).rows[0];
    assert.equal(row.reviewDate,'2026-10-31');assert.equal(row.days,7);
    store.reviews=[];store.coverage.behaviors=[{from:'2026-12-20',to:'2027-01-06'}];
    M.appendReview(store,{residentKey:key,savedAt:'2026-12-31T02:30:00+02:00',author:'Test User'});
    assert.equal(M.reviewOutcomes(store).rows[0].reviewDate,'2026-12-30');
  `;
  const result=spawnSync(process.execPath,['--input-type=module','-e',script],{env:{...process.env,TZ:'America/New_York'},encoding:'utf8'});
  assert.equal(result.status,0,result.stderr||result.stdout);
});

test('no-intervention denominator counts behavior entries once while excluding quiet and empty entries',()=>{
  const store=building();
  entry(store,'2026-11-14',['Pacing','Wandering'],1,{interventions:[{name:'No Interventions Attempted'},{name:'No Interventions Attempted'}]});
  entry(store,'2026-11-14',['No Behaviors Observed'],1,{interventions:[{name:'No Interventions Attempted'}]});
  entry(store,'2026-11-14',[]);entry(store,'2026-11-14',['Hitting Others']);
  entry(store,'2026-10-01',['Pacing'],1,{interventions:[{name:'No Interventions Attempted'}]});
  const result=M.dashboard(store,M.periodFor(store,'7'));
  assert.deepEqual(result.noIntervention,{count:1,total:2});assert.equal(result.entries,4);assert.equal(result.behaviors,3);
  store.behaviors=[];entry(store,'2026-11-14',['No Behaviors Observed']);
  assert.deepEqual(M.dashboard(store).noIntervention,{count:0,total:0});
});
