import test from 'node:test';
import assert from 'node:assert/strict';
import * as M from '../src/model.mjs';
import {parseBuildingFile,validateFile} from '../src/persistence.mjs';

// Authored numbered Test residents only; no original reports or resident data.
const TODAY='2026-12-14',RUN='2026-12-13';
function base(count=2){const store=M.createStore({facility:{id:'TEST-AUDIT-118',name:'Test Building 118'}});for(let n=1;n<=count;n++){const pccId=String(n),key=M.residentKey(store.facility.id,pccId);store.residents[key]={key,pccId,name:`Test, Resident ${String(n).padStart(2,'0')}`,unit:'Test Unit',room:String(n),longStay:false};}return store;}
const key=(store,n=1)=>M.residentKey(store.facility.id,String(n));
function order(store,options={}){const row={residentKey:key(store),orderText:'QUEtiapine 25 mg daily',drugName:'QUEtiapine',medicationKey:'quetiapine',strength:'25 mg',frequency:'daily',psychotropicClass:'antipsychotic',prn:false,status:'Active',revisionDate:'2026-03-01',orderDate:'2026-03-01',snapshotDate:RUN,seenOn:[RUN],...options};if(options.orderDate===null)delete row.orderDate;return row;}
function listing(store,date,rows,residents=[key(store)]){return M.mergeReports(store,{facility:store.facility,residents:residents.map(id=>store.residents[id]),orders:rows.map(row=>({...row,snapshotDate:date,seenOn:[date]})),coverage:{orders:[{from:date,to:date}]}});}
function mark(store,type,date,options={}){return M.addMark(store,{residentKey:key(store),drugKey:'quetiapine',type,date,author:'Test Reviewer 01',...options},{today:TODAY});}
const medication=store=>M.psychotropics(store,key(store)).rows.find(row=>row.drugKey==='quetiapine');
const gdrFlag=store=>medication(store).flags.find(flag=>flag.type==='gdr');
function current(start='2026-09-19'){let store=base();store=listing(store,RUN,[order(store)]);if(start)mark(store,'started',start);return store;}
function missing(store,date='2026-12-06',{hospital=false}={}){const residentKey=key(store,hospital?2:1);return listing(store,date,[order(store,{residentKey,orderText:'Vitamin D 1000 IU daily',drugName:'Vitamin D',medicationKey:'vitamin d',strength:'1000 IU',psychotropicClass:null})],[residentKey]);}
function gap({before={},after={},hospital=false}={}){let store=base();store=listing(store,'2026-11-29',[order(store,before)]);mark(store,'started','2026-03-01');store=missing(store,'2026-12-06',{hospital});return listing(store,RUN,[order(store,after)]);}

test('3a: identical text and printed Order Date across a missing week retain Started and Dec31 GDR',()=>{
 const store=gap(),row=medication(store);assert.equal(row.started,'2026-03-01');assert.equal(row.lastAbsentOrderDate,'2026-12-06');assert.equal(row.gdrRestartBoundary,null);assert.equal(gdrFlag(store).label,'GDR 1 of 2 due by Dec 31');assert.equal(gdrFlag(store).tone,'black');assert.doesNotThrow(()=>mark(store,'started','2026-03-01'));
});

test('3b: a new printed Order Date creates a restart and retains the before-absence guard',()=>{
 const store=gap({after:{orderDate:'2026-12-10'}}),row=medication(store);assert.equal(row.started,null);assert.equal(row.gdrRestartBoundary,'2026-12-06');assert.equal(row.noStartDate,true);
 const before=JSON.stringify(store);for(const date of ['2026-03-01','2026-12-06'])assert.throws(()=>mark(store,'started',date),{message:'Off the Order Listing on Dec 6, 2026. Choose a later date.'});assert.equal(JSON.stringify(store),before);assert.equal(mark(store,'started','2026-12-07').date,'2026-12-07');
});

test('changed order text restarts even with the same printed Order Date',()=>{
 const store=gap({after:{orderText:'QUEtiapine 25 mg at bedtime',frequency:'at bedtime'}});assert.equal(medication(store).started,null);assert.equal(medication(store).gdrRestartBoundary,'2026-12-06');
});

test('identity ignores status, revision date and source ID changes when text and Order Date stay the same',()=>{
 for(const after of [{revisionDate:'2026-12-10'},{pccOrderId:'TESTORDER02'},{status:'On hold'}]){const store=gap({before:{pccOrderId:'TESTORDER01'},after});assert.equal(medication(store).started,'2026-03-01');assert.equal(medication(store).gdrRestartBoundary,null);if(after.status){assert.equal(medication(store).onHold,true);assert.equal(gdrFlag(store).counted,false);assert.equal(gdrFlag(store).tone,'grey');}}
});

test('snapshot-specific Order Dates distinguish same-key restarts independently of import order',()=>{
 for(const dates of [['2026-11-29','2026-12-06',RUN],[RUN,'2026-12-06','2026-11-29']]){let store=base();for(const date of dates)store=date==='2026-12-06'?missing(store):listing(store,date,[order(store,{orderDate:date===RUN?'2026-12-10':'2026-03-01'})]);store.marks.push({id:'Test-started-01',residentKey:key(store),drugKey:'quetiapine',type:'started',date:'2026-03-01',author:'Test Reviewer 01'});const row=medication(store);assert.equal(row.started,null);assert.equal(row.gdrRestartBoundary,'2026-12-06');assert.equal(store.orders.filter(row=>row.medicationKey==='quetiapine').length,1);const source=store.orders.find(row=>row.medicationKey==='quetiapine');assert.equal(M.orderDateAt(source,'2026-11-29'),'2026-03-01');assert.equal(M.orderDateAt(source,RUN),'2026-12-10');}
});

test('a later nongap change does not invalidate an earlier same-order bridge or change Last change',()=>{
 let store=gap();store=listing(store,'2026-12-20',[order(store,{orderText:'QUEtiapine 50 mg daily',strength:'50 mg',revisionDate:'2026-12-18',orderDate:'2026-12-18'})]);const row=medication(store);assert.equal(row.started,'2026-03-01');assert.equal(row.gdrRestartBoundary,null);assert.equal(row.lastChange.date,'2026-12-18');assert.equal(row.lastChange.label,'25 mg to 50 mg');
});

test('a real restart remains the course boundary when a later gap is bridged by the new order',()=>{
 let store=gap({after:{orderDate:'2026-12-10'}});mark(store,'started','2026-12-10');store=missing(store,'2026-12-20');store=listing(store,'2026-12-27',[order(store,{orderDate:'2026-12-10'})]);assert.equal(medication(store).started,'2026-12-10');assert.equal(medication(store).gdrRestartBoundary,'2026-12-06');
});

test('an unchanged concurrent scheduled order can bridge beside a different new scheduled order',()=>{
 let store=base();store=listing(store,'2026-11-29',[order(store),order(store,{orderText:'QUEtiapine 50 mg at bedtime',strength:'50 mg',frequency:'at bedtime',orderDate:'2026-04-01'})]);mark(store,'started','2026-03-01');store=missing(store);store=listing(store,RUN,[order(store),order(store,{orderText:'QUEtiapine 75 mg at bedtime',strength:'75 mg',frequency:'at bedtime',orderDate:'2026-12-10'})]);assert.equal(medication(store).started,'2026-03-01');assert.equal(medication(store).activeOrders.length,2);
});

test('an unchanged PRN order does not bridge a different new scheduled GDR course',()=>{
 const prn={prn:true,orderText:'QUEtiapine 25 mg every 6 hours PRN',frequency:'every 6 hours PRN'};let store=base();store=listing(store,'2026-11-29',[order(store),order(store,prn)]);mark(store,'started','2026-03-01');store=missing(store);store=listing(store,RUN,[order(store,{orderDate:'2026-12-10'}),order(store,prn)]);const row=medication(store);assert.equal(row.started,null);assert.equal(row.gdrRestartBoundary,'2026-12-06');assert.equal(row.prnStarted,'2026-03-01');assert.equal(row.flags.find(flag=>flag.type==='prn14').days,288);
});

test('missing-date legacy sightings do not invent an identity change, while known different dates do',()=>{
 for(const [before,after,kept]of [[{orderDate:null},{orderDate:null},true],[{},{orderDate:null},true],[{orderDate:null},{},true],[{orderDate:null},{orderDate:'2026-12-10'},false],[{orderDate:'2026-04-01'},{orderDate:'2026-03-01'},false]]){const store=gap({before,after});assert.equal(medication(store).started,kept?'2026-03-01':null);assert.equal(medication(store).gdrRestartBoundary,kept?null:'2026-12-06');}
});

test('resident absence and an explicitly held listing keep the course without inventing a missing drug',()=>{
 const hospital=gap({hospital:true,after:{orderDate:'2026-12-10'}});assert.equal(medication(hospital).started,'2026-03-01');assert.equal(medication(hospital).gdrRestartBoundary,null);
 let held=base();held=listing(held,'2026-11-29',[order(held)]);mark(held,'started','2026-03-01');held=listing(held,'2026-12-06',[order(held,{status:'On hold'})]);held=listing(held,RUN,[order(held)]);assert.equal(medication(held).started,'2026-03-01');assert.equal(medication(held).gdrRestartBoundary,null);
});

test('legacy scalar Order Date later than the pre-gap sighting cannot fabricate a matching earlier order',()=>{
 const store=gap();const source=store.orders.find(row=>row.medicationKey==='quetiapine');delete source.orderDates;source.orderDate='2026-12-10';assert.equal(medication(store).started,null);assert.equal(medication(store).gdrRestartBoundary,'2026-12-06');assert.doesNotThrow(()=>validateFile(store));
});

for(const type of ['gdr-attempt','gdr-contraindicated']){
 test(`${type}: future dates reject with exact copy and no input/store mutation`,()=>{const store=current(),before=JSON.stringify(store),input={residentKey:key(store),drugKey:'quetiapine',type,date:'2027-06-01',author:'Test Reviewer 01'},entry=JSON.stringify(input);assert.throws(()=>M.addMark(store,input,{today:TODAY}),{message:'Choose a date on or before today.'});assert.equal(JSON.stringify(store),before);assert.equal(JSON.stringify(input),entry);});
 test(`${type}: dates before the latest applicable Started reject; equality and today remain valid`,()=>{const store=current(),before=JSON.stringify(store);assert.throws(()=>mark(store,type,'2026-09-18'),{message:'Before the start date (Sep 19, 2026). Choose a later date.'});assert.equal(JSON.stringify(store),before);assert.equal(mark(store,type,'2026-09-19').date,'2026-09-19');assert.equal(mark(store,type,TODAY).date,TODAY);});
}

test('GDR validation follows the newest applicable Started date, independent of mark entry order or brand alias',()=>{
 const store=current();mark(store,'started','2026-10-01');mark(store,'started','2026-03-01');assert.throws(()=>mark(store,'gdr-attempt','2026-09-30',{drugKey:'Seroquel'}),{message:'Before the start date (Oct 1, 2026). Choose a later date.'});assert.equal(medication(store).started,'2026-10-01');
});

test('another resident, a different drug and ignored old-course Started do not supply a GDR lower bound',()=>{
 const store=current();assert.doesNotThrow(()=>mark(store,'gdr-attempt','2026-01-01',{residentKey:key(store,2)}));assert.doesNotThrow(()=>mark(store,'gdr-contraindicated','2026-01-01',{drugKey:'lorazepam'}));const restart=gap({after:{orderDate:'2026-12-10'}});assert.doesNotThrow(()=>mark(restart,'gdr-attempt','2026-01-01'));assert.equal(medication(restart).started,null);
});

test('new Started records the actual local enteredOn date and overrides caller data; other types gain no timestamp',()=>{
 const store=current(null),input={residentKey:key(store),drugKey:'quetiapine',type:'started',date:'2026-03-01',author:'Test Reviewer 01',enteredOn:'2020-01-01'},entry=JSON.stringify(input);const added=M.addMark(store,input,{today:TODAY});assert.equal(added.enteredOn,TODAY);assert.equal(added.date,'2026-03-01');assert.equal(JSON.stringify(input),entry);const attempted=mark(store,'gdr-attempt','2026-06-01');assert.equal(Object.hasOwn(attempted,'enteredOn'),false);const contra=mark(store,'gdr-contraindicated','2026-06-02');assert.equal(Object.hasOwn(contra,'enteredOn'),false);assert.deepEqual(M.withoutLegacyOrderHistory(store).marks,store.marks);assert.deepEqual(parseBuildingFile(JSON.stringify(store)).marks,store.marks);
});

test('failed Started validation creates no enteredOn; legacy missing entry dates and unrelated fields remain raw',()=>{
 const store=current(null),before=JSON.stringify(store),input={residentKey:key(store),drugKey:'quetiapine',type:'started',date:'2027-01-01',author:'Test Reviewer 01',enteredOn:'2020-01-01'},entry=JSON.stringify(input);assert.throws(()=>M.addMark(store,input,{today:TODAY}),/Choose a date on or before today/);assert.equal(JSON.stringify(store),before);assert.equal(JSON.stringify(input),entry);
 store.marks.push({id:'Test-legacy-started',residentKey:key(store),drugKey:'quetiapine',type:'started',date:'2026-03-01',author:'Test Reviewer 01',legacyExtra:'Test fact'},{id:'Test-legacy-future-gdr',residentKey:key(store),drugKey:'quetiapine',type:'gdr-attempt',date:'2027-06-01',author:'Test Reviewer 01',enteredOn:'2026-12-01'});const opened=parseBuildingFile(JSON.stringify(store));assert.deepEqual(opened.marks,store.marks);assert.equal(Object.hasOwn(opened.marks[0],'enteredOn'),false);const invalid=structuredClone(opened);invalid.marks[0].enteredOn='2026-02-30';assert.throws(()=>validateFile(invalid),/medication mark/);
});

test('a GDR bridge preserves the existing raw-gap PRN extension and Order Date duration facts',()=>{
 let store=base();const rows=()=>[order(store,{drugName:'Lorazepam',medicationKey:'lorazepam',psychotropicClass:'antianxiety',orderText:'Lorazepam 0.5 mg daily',strength:'0.5 mg'}),order(store,{drugName:'Lorazepam',medicationKey:'lorazepam',psychotropicClass:'antianxiety',orderText:'Lorazepam 0.5 mg every 6 hours PRN',strength:'0.5 mg',frequency:'every 6 hours PRN',prn:true})];
 store=listing(store,'2026-11-29',rows());mark(store,'started','2026-03-01',{drugKey:'lorazepam'});const extension=mark(store,'extension','2026-11-01',{drugKey:'lorazepam',untilDate:'2026-12-31'});assert.equal(Object.hasOwn(extension,'enteredOn'),false);store=missing(store);store=listing(store,RUN,rows());const raw=JSON.stringify(store),row=M.psychotropics(store,key(store)).rows.find(row=>row.drugKey==='lorazepam');assert.equal(row.started,'2026-03-01');assert.equal(row.prnStarted,'2026-03-01');assert.equal(row.flags.find(flag=>flag.type==='prn14').days,288);assert.equal(row.flags.find(flag=>flag.type==='prn14').counted,true);assert.equal(JSON.stringify(store),raw);
});

test('a GDR bridge does not rewrite normal source changes or baseline raw-gap Last change selection',()=>{
 let store=base();store=listing(store,'2026-10-01',[order(store,{orderText:'QUEtiapine 50 mg daily',strength:'50 mg'})]);mark(store,'started','2026-03-01');store=listing(store,'2026-11-29',[order(store,{orderDate:'2026-11-01',revisionDate:'2026-11-01'})]);store=missing(store);store=listing(store,RUN,[order(store,{orderDate:'2026-11-01',revisionDate:'2026-11-01'})]);const raw=JSON.stringify(store),row=medication(store);assert.equal(row.started,'2026-03-01');assert.equal(row.lastChange,null);assert.equal(row.firstSeenDate,RUN);assert.equal(row.changes.length,1);assert.equal(row.changes[0].label,'50 mg to 25 mg');assert.equal(row.changes[0].date,'2026-11-01');assert.equal(row.gdr.attempts.length,0);assert.equal(JSON.stringify(store),raw);
});

test('a first scheduled sighting after an absence needs a proven new printed date before invalidating Started',()=>{
 for(const [printed,kept]of [['2026-03-01',true],[null,true],['2026-12-10',false]]){let store=base();store=missing(store);store=listing(store,RUN,[order(store,{orderDate:printed})]);store.marks.push({id:'Test-prior-started-01',residentKey:key(store),drugKey:'quetiapine',type:'started',date:'2026-03-01',author:'Test Reviewer 01'});const row=medication(store);assert.equal(row.started,kept?'2026-03-01':null);assert.equal(row.gdrRestartBoundary,kept?null:'2026-12-06');if(kept)assert.doesNotThrow(()=>mark(store,'started','2026-03-01'));else assert.throws(()=>mark(store,'started','2026-03-01'),{message:'Off the Order Listing on Dec 6, 2026. Choose a later date.'});}
});

test('a first concurrent old or unknown scheduled order prevents an unsupported initial restart',()=>{
 for(const printed of ['2026-03-01',null]){let store=base();store=missing(store);store=listing(store,RUN,[order(store,{orderDate:'2026-12-10'}),order(store,{orderText:'QUEtiapine 50 mg at bedtime',strength:'50 mg',frequency:'at bedtime',orderDate:printed})]);store.marks.push({id:'Test-prior-started-02',residentKey:key(store),drugKey:'quetiapine',type:'started',date:'2026-03-01',author:'Test Reviewer 01'});assert.equal(medication(store).started,'2026-03-01');assert.equal(medication(store).gdrRestartBoundary,null);}
});
