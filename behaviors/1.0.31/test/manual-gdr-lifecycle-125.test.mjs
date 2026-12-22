import test from 'node:test';
import assert from 'node:assert/strict';
import * as M from '../src/model.mjs';
import {parseBuildingFile,validateFile} from '../src/persistence.mjs';

// Authored Test records only. No source clinical reports are fixtures.
const TODAY='2026-12-18',THROUGH='2026-12-13';
function fixture({started='2026-01-15',prn=false,mixed=false}={}){
 const store=M.createStore({facility:{id:'TEST-MANUAL-125',name:'Lodestone Commons'}}),pccId='TESTRES01',residentKey=M.residentKey(store.facility.id,pccId);
 store.residents[residentKey]={key:residentKey,pccId,name:'Test, Resident 01',unit:'Test Unit',room:'01',longStay:false,orderListingDates:[THROUGH]};
 const make=asNeeded=>{const order={residentKey,drugName:'Sertraline',medicationKey:'sertraline',strength:'50 mg',frequency:asNeeded?'every 6 hours PRN':'daily',orderText:asNeeded?'Sertraline 50 mg every 6 hours PRN':'Sertraline 50 mg daily',psychotropicClass:'antidepressant',prn:asNeeded,status:'Active',orderDate:'2026-01-01',revisionDate:'2026-01-01',snapshotDate:THROUGH,seenOn:[THROUGH]};order.key=M.orderKey(order);return order;};
 store.orders=[make(prn),...(mixed?[make(true)]:[])];store.coverage.orders=[{from:THROUGH,to:THROUGH}];store.coverage.behaviors=[{from:THROUGH,to:THROUGH}];
 if(started)mark(store,'started',started);
 return store;
}
const resident=store=>Object.keys(store.residents)[0];
const medication=store=>M.psychotropics(store,resident(store)).rows.find(row=>row.drugKey==='sertraline');
const mark=(store,type,date,extra={})=>M.addMark(store,{residentKey:resident(store),drugKey:'sertraline',type,date,author:'Test User',...extra},{today:TODAY});
function atomicFailure(store,input,pattern){const before=JSON.stringify(store),original=JSON.stringify(input);assert.throws(()=>M.addMark(store,input,{today:TODAY}),pattern);assert.equal(JSON.stringify(store),before);assert.equal(JSON.stringify(input),original);}
function correctionFailure(store,id,input,pattern){const before=JSON.stringify(store),original=JSON.stringify(input);assert.throws(()=>M.updateMark(store,id,input,{today:TODAY}),pattern);assert.equal(JSON.stringify(store),before);assert.equal(JSON.stringify(input),original);}

test('manual GDR stop immediately ends reminders without changing an older current Orders snapshot',()=>{
 const store=fixture(),source=JSON.stringify({orders:store.orders,coverage:store.coverage}),before=medication(store);assert.ok(before.gdr);assert.ok(before.flags.some(flag=>flag.type==='gdr'));
 const stopped=mark(store,'stopped',TODAY),row=medication(store);
 assert.equal(row.started,'2026-01-15');assert.equal(row.stopped,TODAY);assert.equal(row.stoppedMark,stopped);assert.equal(row.stoppedBy,'Test User');assert.equal(stopped.enteredOn,TODAY);assert.equal(row.gdrStopped,true);assert.equal(row.gdr,null);assert.equal(row.noStartDate,false);assert.equal(row.flags.some(flag=>['gdr','no-start-date'].includes(flag.type)),false);assert.equal(JSON.stringify({orders:store.orders,coverage:store.coverage}),source);
});

test('future, pre-start and no-start Stopped dates reject atomically',()=>{
 for(const [started,date,pattern] of [[null,'2026-06-01',/Started date/],['2026-01-15','2026-01-14',/Before the start date/],['2026-01-15','2026-12-19',/on or before today/]]){
  const store=fixture({started}),input={residentKey:resident(store),drugKey:'sertraline',type:'stopped',date,author:'Test User'};atomicFailure(store,input,pattern);
 }
});

test('a same-day Started and Stopped closes the course while a same-day restart rejects',()=>{
 const store=fixture();mark(store,'stopped','2026-01-15');assert.equal(medication(store).gdrStopped,true);
 atomicFailure(store,{residentKey:resident(store),drugKey:'sertraline',type:'started',date:'2026-01-15',author:'Test User'},/later start date/);
 mark(store,'started','2026-01-16');const row=medication(store);assert.equal(row.started,'2026-01-16');assert.equal(row.stopped,null);assert.equal(row.gdrStopped,false);assert.equal(row.gdr.from,'2026-01-16');
});

test('attempted and contraindicated dates may equal either course endpoint but cannot fall outside it',()=>{
 const store=fixture();mark(store,'stopped','2026-06-01');
 for(const type of ['gdr-attempt','gdr-contraindicated']){
  assert.equal(mark(store,type,'2026-01-15').date,'2026-01-15');assert.equal(mark(store,type,'2026-06-01').date,'2026-06-01');
  atomicFailure(store,{residentKey:resident(store),drugKey:'sertraline',type,date:'2026-01-14',author:'Test User'},/Before the start date/);
  atomicFailure(store,{residentKey:resident(store),drugKey:'sertraline',type,date:'2026-06-02',author:'Test User'},/After the stop date/);
 }
 assert.equal(medication(store).gdr,null);
});

test('a new stop cannot truncate an existing valid GDR event and duplicate stop creation rejects',()=>{
 const store=fixture();mark(store,'gdr-attempt','2026-05-01');
 atomicFailure(store,{residentKey:resident(store),drugKey:'sertraline',type:'stopped',date:'2026-04-30',author:'Test User'},/GDR mark is after/);
 mark(store,'stopped','2026-05-01');atomicFailure(store,{residentKey:resident(store),drugKey:'sertraline',type:'stopped',date:'2026-05-02',author:'Test User'},/already has a Stopped date/);
});

test('a later start opens a new course without counting prior-course marks or deleting them',()=>{
 const store=fixture();mark(store,'gdr-attempt','2026-03-20');mark(store,'gdr-contraindicated','2026-04-25');mark(store,'stopped','2026-06-01');const old=JSON.stringify(store.marks);
 const started=mark(store,'started','2026-06-02'),row=medication(store);assert.equal(row.startedMark,started);assert.equal(row.stopped,null);assert.equal(row.gdr.attempts.length,0);assert.equal(row.gdr.firstYearMarkCount,0);assert.equal(JSON.stringify(store.marks.slice(0,-1)),old);
});

test('removing a restart exposes the prior stopped course and removing its stop reopens that course',()=>{
 const store=fixture(),old=store.marks[0];mark(store,'gdr-attempt','2026-03-20');const stopped=mark(store,'stopped','2026-06-01'),restart=mark(store,'started','2026-06-02');
 M.removeMark(store,restart.id);assert.equal(medication(store).startedMark,old);assert.equal(medication(store).stoppedMark,stopped);assert.equal(medication(store).gdr,null);
 M.removeMark(store,stopped.id);assert.equal(medication(store).stopped,null);assert.equal(medication(store).gdr.attempts.length,1);assert.equal(store.marks.length,2);
});

test('correcting an exact Started mark moves its visible date earlier while preserving identity and unrelated fields',()=>{
 const store=fixture({started:'2026-09-19'}),original=store.marks[0];original.legacyExtra={note:'Test fact'};const input={date:'2026-09-01',author:'Test User'},before=JSON.stringify(input),index=store.marks.indexOf(original);
 const corrected=M.updateMark(store,original.id,input,{today:TODAY});assert.equal(store.marks.length,1);assert.equal(store.marks[index],corrected);assert.equal(corrected.id,original.id);assert.equal(corrected.enteredOn,original.enteredOn);assert.deepEqual(corrected.legacyExtra,original.legacyExtra);assert.equal(medication(store).started,'2026-09-01');assert.equal(JSON.stringify(input),before);
});

test('date corrections reject truncating previously valid GDR events without mutating any mark',()=>{
 const store=fixture(),started=store.marks[0];mark(store,'gdr-attempt','2026-03-20');const stopped=mark(store,'stopped','2026-06-01');
 correctionFailure(store,started.id,{date:'2026-03-21'},/GDR mark is before/);correctionFailure(store,stopped.id,{date:'2026-03-19'},/GDR mark is after/);correctionFailure(store,started.id,{date:'2026-06-02'},/After the stop date/);
});

test('stop corrections reject future and pre-start dates and cannot alter mark identity or type',()=>{
 const store=fixture(),stopped=mark(store,'stopped','2026-06-01');
 correctionFailure(store,stopped.id,{date:'2026-12-19'},/on or before today/);correctionFailure(store,stopped.id,{date:'2026-01-14'},/Before the start date/);correctionFailure(store,stopped.id,{date:'2026-06-02',type:'started'},/correction is incomplete/);correctionFailure(store,'Test-missing-mark',{date:'2026-06-02'},/no longer available/);
 const corrected=M.updateMark(store,stopped.id,{date:'2026-06-02'},{today:TODAY});assert.equal(corrected.id,stopped.id);assert.equal(medication(store).stopped,'2026-06-02');
});

test('correcting historical dates cannot overlap a previous stop or the next start',()=>{
 const store=fixture(),first=store.marks[0],stopped=mark(store,'stopped','2026-06-01'),second=mark(store,'started','2026-06-02');
 correctionFailure(store,second.id,{date:'2026-06-01'},/later start date/);correctionFailure(store,first.id,{date:'2026-06-02'},/before the next Started date/);correctionFailure(store,stopped.id,{date:'2026-06-02'},/before the next Started date/);
});

test('Stopped marks round-trip in V2 while actual V1 files migrate without altering legacy marks',()=>{
 const store=fixture(),stopped=mark(store,'stopped','2026-06-01');store.marks.push({id:'Test-legacy-future',residentKey:resident(store),drugKey:'sertraline',type:'gdr-attempt',date:'2027-06-01',author:'Test User',legacyExtra:'Test fact'});
 const text=JSON.stringify(store),opened=parseBuildingFile(text);assert.equal(JSON.stringify(opened),text);assert.equal(opened.version,2);assert.equal(medication(opened).stoppedMark.id,stopped.id);
 const older=fixture();older.version=1;delete older.alerts;delete older.coverage.alerts;delete older.settings.alertRoles;const oldText=JSON.stringify(older),migrated=parseBuildingFile(oldText);
 assert.equal(migrated.version,2);assert.deepEqual(migrated.alerts,[]);assert.deepEqual(migrated.coverage.alerts,[]);assert.deepEqual(migrated.settings.alertRoles,{});assert.equal(JSON.stringify(older),oldText);
 const legacyInverse=structuredClone(migrated);legacyInverse.version=1;delete legacyInverse.alerts;delete legacyInverse.coverage.alerts;delete legacyInverse.settings.alertRoles;assert.equal(JSON.stringify(legacyInverse),oldText);
 const invalid=structuredClone(store);invalid.marks.find(mark=>mark.type==='stopped').date='2099-01-01';assert.throws(()=>validateFile(invalid),/medication mark/);
});

function missingCurrent({dose=false}={}){
 const store=fixture();store.orders[0].snapshotDate='2026-06-01';store.orders[0].seenOn=['2026-06-01'];store.coverage.orders.unshift({from:'2026-06-01',to:'2026-06-01'});store.residents[resident(store)].orderListingDates=['2026-06-01',THROUGH];
 const order={...store.orders[0],drugName:'Vitamin D',medicationKey:'vitamin d',strength:'1000 IU',orderText:'Vitamin D 1000 IU daily',psychotropicClass:null,snapshotDate:THROUGH,seenOn:[THROUGH]};order.key=M.orderKey(order);store.orders.push(order);
 if(dose){store.prn.push({key:'Test-dose-01',residentKey:resident(store),date:THROUGH,time:'12:00',drugName:'Sertraline',medicationKey:'sertraline',psychotropicClass:'antidepressant',outcome:'Effective'});store.coverage.prn=[{from:THROUGH,to:THROUGH}];}
 return store;
}

test('an absent current drug exposes resident-only manual dates without inventing current flags or a stop',()=>{
 const store=missingCurrent(),raw=JSON.stringify(store),row=medication(store);
 assert.equal(M.psychotropics(store).rows.some(row=>row.drugKey==='sertraline'),false);assert.equal(row.manualGdrOnly,true);assert.equal(row.started,'2026-01-15');assert.equal(row.stopped,null);assert.equal(row.order,null);assert.deepEqual(row.activeOrders,[]);assert.deepEqual(row.flags,[]);assert.equal(row.gdr,null);assert.equal(row.noStartDate,false);assert.equal(JSON.stringify(store),raw);
 mark(store,'stopped','2026-12-01');assert.equal(medication(store).stopped,'2026-12-01');assert.equal(M.updateMark(store,store.marks[0].id,{date:'2026-01-01'},{today:TODAY}).date,'2026-01-01');
 atomicFailure(store,{residentKey:resident(store),drugKey:'sertraline',type:'started',date:'2026-12-02',author:'Test User'},/only available for scheduled psychotropics/);
});

test('historical manual dates enrich an actual PRN-dose row without suppressing its existing check',()=>{
 const store=missingCurrent({dose:true}),dashboard=M.psychotropics(store).rows.find(row=>row.drugKey==='sertraline'),before=JSON.stringify(dashboard.flags),detail=medication(store);
 assert.equal(detail.manualGdrOnly,true);assert.equal(detail.prnOnly,true);assert.equal(detail.started,'2026-01-15');assert.equal(detail.order,null);assert.equal(detail.gdr,null);assert.equal(detail.flags.length,1);assert.equal(detail.flags[0].type,'non-drug');assert.equal(JSON.stringify(detail.flags),before);
 mark(store,'stopped','2026-12-01');assert.equal(JSON.stringify(medication(store).flags),before);
});

test('new Started and Stopped do not turn PRN-only records into scheduled courses',()=>{
 const store=fixture({started:null,prn:true});atomicFailure(store,{residentKey:resident(store),drugKey:'sertraline',type:'started',date:'2026-01-15',author:'Test User'},/only available for scheduled psychotropics/);atomicFailure(store,{residentKey:resident(store),drugKey:'sertraline',type:'stopped',date:'2026-06-01',author:'Test User'},/Started date/);assert.equal(medication(store).gdr,null);
});

test('manual stopping leaves mixed scheduled and PRN duration facts and extensions intact',()=>{
 const store=fixture({mixed:true}),source=JSON.stringify(store.orders),before=medication(store).flags.find(flag=>flag.type==='prn14');assert.ok(before);
 mark(store,'stopped','2026-06-01');assert.deepEqual(medication(store).flags.find(flag=>flag.type==='prn14'),before);assert.equal(JSON.stringify(store.orders),source);
 mark(store,'extension','2026-11-01',{untilDate:'2026-12-31'});assert.equal(medication(store).flags.some(flag=>flag.type==='prn14'),false);assert.equal(medication(store).gdr,null);
});

test('editing one course preserves unrelated and already invalid legacy events rather than requiring cleanup',()=>{
 const store=fixture({started:'2026-03-01'}),started=store.marks[0],stopped=mark(store,'stopped','2026-04-01');
 const legacy=[{id:'Test-prestart',type:'gdr-attempt',date:'2026-01-01'},{id:'Test-afterstop',type:'gdr-attempt',date:'2026-05-01'},{id:'Test-future',type:'gdr-contraindicated',date:'2027-01-01'}].map(mark=>({...mark,residentKey:resident(store),drugKey:'sertraline',author:'Test User'}));store.marks.push(...legacy);const prior=JSON.stringify(legacy);
 M.updateMark(store,started.id,{date:'2026-03-02'},{today:TODAY});M.updateMark(store,stopped.id,{date:'2026-04-02'},{today:TODAY});assert.equal(JSON.stringify(store.marks.slice(2)),prior);assert.equal(medication(store).stopped,'2026-04-02');
});

test('the accepted no-Started attempt contract and other-drug history stay available',()=>{
 const store=fixture({started:null});assert.doesNotThrow(()=>mark(store,'gdr-attempt','2026-01-01'));assert.doesNotThrow(()=>mark(store,'gdr-contraindicated','2026-01-01',{drugKey:'lorazepam'}));assert.equal(medication(store).started,null);assert.equal(medication(store).gdr,null);
});
