import test from 'node:test';
import assert from 'node:assert/strict';
import * as M from '../src/model.mjs';

// Authored numbered Test resident only; these dates exercise the app's GDR convention.
const STARTED='2026-01-15';
const dates=values=>values.map(date=>({date}));
function scheduledSertraline(through,attempts=[]){
 const store=M.createStore({facility:{id:'TEST-AUDIT-122',name:'Lodestone Commons'}}),pccId='TESTRES01',residentKey=M.residentKey(store.facility.id,pccId);
 store.residents[residentKey]={key:residentKey,pccId,name:'Test, Resident 01',unit:'Test Unit',room:'01',longStay:false,orderListingDates:[STARTED,through]};
 const order={residentKey,drugName:'Sertraline',medicationKey:'sertraline',strength:'50 mg',frequency:'daily',orderText:'Sertraline 50 mg daily',psychotropicClass:'antidepressant',prn:false,status:'Active',orderDate:STARTED,revisionDate:STARTED,snapshotDate:through,seenOn:[STARTED,through]};
 order.key=M.orderKey(order);store.orders=[order];store.coverage.orders=[{from:STARTED,to:STARTED},{from:through,to:through}];store.coverage.behaviors=[{from:through,to:through}];
 for(const [type,date] of [['started',STARTED],...attempts.map(date=>['gdr-attempt',date])])M.addMark(store,{residentKey,drugKey:'sertraline',type,date,author:'Test User'},{today:through});
 return store;
}

for(const [through,attempts,label,tone] of [
 ['2026-12-14',[],'GDR 1 of 2 due by Dec 14','black'],
 ['2026-12-15',[],'GDR 1 of 2 overdue since Dec 15','wine'],
 ['2026-12-21',['2026-12-20'],'GDR 2 of 2 overdue since Dec 15','wine'],
 ['2027-01-14',['2026-12-20'],'GDR 2 of 2 overdue since Dec 15, 2026','wine'],
 ['2026-12-21',['2026-12-10'],'GDR 2 of 2 due by Jan 14, 2027','black']
])test(`1.0.22 GDR: ${through} with ${attempts.join(', ')||'no attempts'} shows ${label}`,()=>{
 const store=scheduledSertraline(through,attempts),before=JSON.stringify(store),row=M.psychotropics(store).rows.find(item=>item.drugKey==='sertraline'),flag=row.flags.find(item=>item.type==='gdr');
 assert.equal(row.resident.name,'Test, Resident 01');assert.equal(row.started,STARTED);assert.equal(row.prnOnly,false);assert.equal(row.gdr.met,false);assert.equal(row.gdr.firstDue,'2026-12-14');assert.equal(row.gdr.to,'2027-01-14');
 assert.equal(flag.label,label);assert.equal(flag.tone,tone);assert.equal(flag.counted,true);assert.equal(row.gdr.firstYearClosed,attempts.includes('2026-12-20'));assert.equal(JSON.stringify(store),before);
});

for(const [attempts,asOf,met] of [
 [['2026-03-20','2026-04-25'],'2026-04-25',true],
 [['2026-03-31','2026-04-15'],'2026-04-15',false],
 [['2026-02-01','2026-03-20'],'2026-03-20',false]
])test(`1.0.22 GDR: ${attempts.join(' and ')} preserves quarter and month requirements`,()=>{
 const result=M.gdrWindow(STARTED,asOf,dates(attempts));
 assert.equal(result.met,met);assert.equal(result.firstYearClosed,false);assert.equal(result.overdue,false);assert.equal(result.overdueSince,null);assert.equal(result.attempts.length,2);
});

test('1.0.22 GDR: a second attempt may count exactly on year end, but not the next day',()=>{
 const feasible=M.gdrWindow(STARTED,'2026-12-21',dates(['2026-12-14'])),closed=M.gdrWindow(STARTED,'2026-12-21',dates(['2026-12-15']));
 assert.equal(feasible.to,'2027-01-14');assert.equal(feasible.firstYearClosed,false);assert.equal(feasible.overdue,false);
 assert.equal(closed.to,feasible.to);assert.equal(closed.firstYearClosed,true);assert.equal(closed.overdue,true);assert.equal(closed.overdueSince,'2026-12-15');assert.equal(closed.firstDue,'2026-12-14');
 assert.equal(M.gdrWindow(STARTED,'2027-01-14',dates(['2026-12-14','2027-01-14'])).met,true);
});

test('1.0.22 GDR: every applicable attempt can keep a later valid pair possible regardless of input order',()=>{
 for(const attempts of [['2026-12-20','2026-12-10'],['2026-12-10','2026-12-20'],['2026-12-20','2026-12-10','2026-12-20']]){
  const result=M.gdrWindow(STARTED,'2026-12-21',dates(attempts));
  assert.equal(result.met,false);assert.equal(result.attemptNumber,2);assert.equal(result.firstYearClosed,false);assert.equal(result.overdue,false);assert.equal(result.due,'2027-01-14');assert.deepEqual(result.attempts.map(item=>item.date),attempts);
 }
});

test('1.0.22 GDR: next quarter and calendar month end both constrain whether the first year is closed',()=>{
 for(const [started,asOf,attempt,firstYearClosed] of [
  ['2026-03-01','2027-01-02','2027-01-01',true],
  ['2026-05-01','2027-04-01','2027-03-31',false],
  ['2026-04-30','2027-04-01','2027-03-31',true]
 ]){
  const result=M.gdrWindow(started,asOf,dates([attempt]));assert.equal(result.met,false);assert.equal(result.firstYearClosed,firstYearClosed);assert.equal(result.overdue,firstYearClosed);
 }
 assert.equal(M.gdrWindow('2026-05-01','2027-04-30',dates(['2027-03-31','2027-04-30'])).met,true,'March 31 plus one calendar month is April 30');
});

test('1.0.22 GDR: invalid, pre-start and future marks cannot reopen a closed first year or mutate input',()=>{
 const attempts=Object.freeze(dates(['2026-12-20','2026-01-14','2027-01-10','2026-02-30']).map(Object.freeze)),contraindications=Object.freeze(dates(['2027-01-01']).map(Object.freeze)),before=JSON.stringify({attempts,contraindications});
 const result=M.gdrWindow(STARTED,'2026-12-21',attempts,contraindications);
 assert.deepEqual(result.attempts,dates(['2026-12-20']));assert.equal(result.contraindicated,false);assert.equal(result.met,false);assert.equal(result.firstYearClosed,true);assert.equal(result.overdue,true);assert.equal(result.overdueSince,'2026-12-15');assert.equal(JSON.stringify({attempts,contraindications}),before);
});

test('1.0.22 GDR: an attempt and contraindication in the same late quarter do not meet the first year',()=>{
 const result=M.gdrWindow(STARTED,'2026-12-21',dates(['2026-12-20']),dates(['2026-12-21']));
 assert.equal(result.contraindicated,true);assert.equal(result.met,false);assert.equal(result.firstYearMarkCount,2);assert.equal(result.firstYearClosed,true);assert.equal(result.overdue,true);assert.equal(result.overdueSince,'2026-12-15');assert.equal(result.attempts.length,1);
});

test('1.0.22 GDR: anniversary carryover preserves the first overdue day while an annual window still needs one attempt',()=>{
 const missed=M.gdrWindow(STARTED,'2027-01-15',dates(['2026-12-20']));
 assert.equal(missed.index,1);assert.equal(missed.needed,1);assert.equal(missed.previous.firstYearClosed,true);assert.equal(missed.firstYearClosed,false);assert.equal(missed.previousWindowMissed,true);assert.equal(missed.overdue,true);assert.equal(missed.overdueSince,'2026-12-15');
 const met=M.gdrWindow(STARTED,'2027-01-15',dates(['2026-12-20','2027-01-15']));
 assert.equal(met.index,1);assert.equal(met.needed,1);assert.equal(met.met,true);assert.equal(met.firstYearClosed,false);assert.equal(met.previousWindowMissed,false);assert.equal(met.overdue,false);assert.equal(met.overdueSince,null);assert.equal(met.due,'2028-01-14');
});
