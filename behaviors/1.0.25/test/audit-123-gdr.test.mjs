import test from 'node:test';
import assert from 'node:assert/strict';
import * as M from '../src/model.mjs';

// Authored numbered Test resident only. The dated-mark rules are approved app conventions.
const STARTED='2026-01-15',ATTEMPT='gdr-attempt',CONTRA='gdr-contraindicated';
const dates=values=>values.map(date=>({date}));
function scheduledSertraline(through,marks=[]){
 const store=M.createStore({facility:{id:'TEST-AUDIT-123',name:'Lodestone Commons'}}),pccId='TESTRES01',residentKey=M.residentKey(store.facility.id,pccId);
 store.residents[residentKey]={key:residentKey,pccId,name:'Test, Resident 01',unit:'Test Unit',room:'01',longStay:false,orderListingDates:[STARTED,through]};
 const order={residentKey,drugName:'Sertraline',medicationKey:'sertraline',strength:'50 mg',frequency:'daily',orderText:'Sertraline 50 mg daily',psychotropicClass:'antidepressant',prn:false,status:'Active',orderDate:STARTED,revisionDate:STARTED,snapshotDate:through,seenOn:[STARTED,through]};
 order.key=M.orderKey(order);store.orders=[order];store.coverage.orders=[{from:STARTED,to:STARTED},{from:through,to:through}];store.coverage.behaviors=[{from:through,to:through}];
 for(const [type,date] of [['started',STARTED],...marks])M.addMark(store,{residentKey,drugKey:'sertraline',type,date,author:'Test User'},{today:through});
 return store;
}
const medication=store=>M.psychotropics(store).rows.find(row=>row.drugKey==='sertraline');
const gdrFlag=store=>medication(store).flags.find(flag=>flag.type==='gdr');

const cases=[
 ['2026-12-14',[],'GDR 1 of 2 due by Dec 14'],
 ['2026-12-15',[],'GDR 1 of 2 overdue since Dec 15'],
 ['2027-01-20',[],'GDR overdue since Dec 15, 2026'],
 ['2028-02-01',[],'GDR overdue since Dec 15, 2026'],
 ['2027-01-15',[[ATTEMPT,'2026-03-20']],'GDR overdue since Jan 15, 2027'],
 ['2027-01-20',[[ATTEMPT,'2026-12-20']],'GDR overdue since Dec 15, 2026'],
 ['2028-02-01',[[ATTEMPT,'2026-03-20'],[ATTEMPT,'2026-04-25']],'GDR overdue since Jan 15, 2028'],
 ['2026-12-01',[[CONTRA,'2026-02-01']],'GDR 2 of 2 due by Jan 14, 2027'],
 ['2026-12-01',[[CONTRA,'2026-02-01'],[ATTEMPT,'2026-05-01']],null],
 ['2026-12-01',[[ATTEMPT,'2026-02-01'],[CONTRA,'2026-05-01']],null],
 ['2026-12-01',[[CONTRA,'2026-02-01'],[CONTRA,'2026-05-01']],null],
 ['2026-12-01',[[CONTRA,'2026-02-01'],[CONTRA,'2026-02-20']],'GDR 2 of 2 due by Jan 14, 2027'],
 ['2026-12-21',[[CONTRA,'2026-12-20']],'GDR 2 of 2 overdue since Dec 15'],
 ['2028-02-01',[[ATTEMPT,'2026-03-20'],[ATTEMPT,'2026-04-25'],[CONTRA,'2027-03-01']],'GDR due by Jan 14, 2029']
];
for(const [index,[through,marks,label]] of cases.entries())test(`1.0.23 brief GDR ${index+1}: ${through} shows ${label??'no GDR flag'}`,()=>{
 const store=scheduledSertraline(through,marks),before=JSON.stringify(store),row=medication(store),flag=row.flags.find(item=>item.type==='gdr');
 assert.equal(row.resident.name,'Test, Resident 01');assert.equal(row.drugName,'Sertraline');assert.equal(row.prnOnly,false);assert.equal(row.started,STARTED);assert.equal(flag?.label??null,label);assert.equal(row.gdr.met,label===null);
 if(flag){assert.equal(flag.tone,label.includes('overdue since')?'wine':'black');assert.equal(flag.counted,true);}
 assert.equal(JSON.stringify(store),before,'calculating the revised flags does not rewrite marks or other saved data');
});

test('1.0.23 GDR: mixed mark pairs still require both a new quarter and a full calendar month',()=>{
 for(const [attempt,contra,asOf,met] of [
  ['2026-03-31','2026-04-29','2026-12-01',false],
  ['2026-03-31','2026-04-30','2026-12-01',true],
  ['2026-03-01','2026-02-01','2026-12-01',false],
  ['2027-01-01','2026-12-01','2027-01-01',true]
 ]){
  const result=M.gdrWindow(STARTED,asOf,dates([attempt]),dates([contra]));assert.equal(result.met,met);assert.equal(result.firstYearMarkCount,2);assert.equal(result.contraindicated,true);assert.equal(result.overdue,false);assert.equal(result.attempts.length,1);
 }
});

test('1.0.23 GDR: duplicate dates and mixed mark types cannot stand in for separate attempts',()=>{
 const result=M.gdrWindow(STARTED,'2026-12-01',dates(['2026-02-01','2026-02-01']),dates(['2026-02-01','2026-02-01']));
 assert.equal(result.firstYearMarkCount,4);assert.equal(result.attempts.length,2);assert.equal(result.attemptNumber,2);assert.equal(result.met,false);assert.equal(result.firstYearClosed,false);assert.equal(result.overdue,false);
});

test('1.0.23 GDR: mixed-mark input order is irrelevant and queries preserve both frozen input arrays',()=>{
 for(const reverse of [false,true]){
  const freeze=values=>Object.freeze(dates(reverse?[...values].reverse():values).map(Object.freeze)),attempts=freeze(['2026-12-20','2026-02-01']),contraindications=freeze(['2026-12-21','2026-05-01']),before=JSON.stringify({attempts,contraindications});
  const result=M.gdrWindow(STARTED,'2026-12-21',attempts,contraindications);
  assert.equal(result.met,true);assert.equal(result.contraindicated,true);assert.equal(result.firstYearMarkCount,4);assert.equal(result.firstYearClosed,false);assert.equal(result.overdue,false);assert.deepEqual(result.attempts,attempts);assert.equal(JSON.stringify({attempts,contraindications}),before);
 }
});

test('1.0.23 GDR: invalid, future and pre-start contraindications cannot supply a missing first-year mark',()=>{
 const result=M.gdrWindow(STARTED,'2026-12-21',dates(['2026-12-20']),dates(['2026-12-21','2026-01-14','2027-01-10','2026-02-30']));
 assert.equal(result.firstYearMarkCount,2);assert.equal(result.attempts.length,1);assert.equal(result.contraindicated,true);assert.equal(result.met,false);assert.equal(result.firstYearClosed,true);assert.equal(result.overdue,true);assert.equal(result.overdueSince,'2026-12-15');
});

test('1.0.23 GDR: a met intervening window stops the consecutive missed run',()=>{
 const result=M.gdrWindow('2024-01-15','2027-02-01',[],dates(['2025-07-01']));
 assert.equal(result.index,3);assert.equal(result.windows[0].met,false);assert.equal(result.windows[1].met,true);assert.equal(result.windows[2].met,false);assert.equal(result.previousWindowMissed,true);assert.equal(result.overdue,true);assert.equal(result.overdueSince,'2027-01-15');
 const met=M.gdrWindow('2024-01-15','2027-02-01',[],dates(['2025-07-01','2027-02-01']));assert.equal(met.met,true);assert.equal(met.overdue,false);assert.equal(met.overdueSince,null);
});

test('1.0.23 GDR: contraindication dates belong to inclusive anniversary windows without resetting old misses',()=>{
 const firstEnd=M.gdrWindow(STARTED,'2027-01-14',[],dates(['2026-02-01']));assert.equal(firstEnd.index,0);assert.equal(firstEnd.met,false);assert.equal(firstEnd.firstYearMarkCount,1);assert.equal(firstEnd.firstYearClosed,false);assert.equal(firstEnd.overdue,false);assert.equal(firstEnd.due,'2027-01-14');
 const next=M.gdrWindow(STARTED,'2027-01-15',[],dates(['2026-02-01']));assert.equal(next.index,1);assert.equal(next.met,false);assert.equal(next.overdue,true);assert.equal(next.overdueSince,'2027-01-15');
 const annualEnd=M.gdrWindow(STARTED,'2028-01-15',[],dates(['2026-02-01','2026-05-01','2028-01-14']));assert.equal(annualEnd.index,2);assert.equal(annualEnd.previous.met,true);assert.equal(annualEnd.met,false);assert.equal(annualEnd.overdue,false);assert.equal(annualEnd.due,'2029-01-14');
 const annualStart=M.gdrWindow(STARTED,'2028-01-15',[],dates(['2028-01-15']));assert.equal(annualStart.index,2);assert.equal(annualStart.met,true);assert.equal(annualStart.firstYearMarkCount,0);assert.equal(annualStart.overdue,false);
});

test('1.0.23 GDR: removing a current annual mark restores the original missed-run date',()=>{
 const through='2028-02-01',store=scheduledSertraline(through),residentKey=Object.keys(store.residents)[0],original=gdrFlag(store).label;
 assert.equal(original,'GDR overdue since Dec 15, 2026');
 const mark=M.addMark(store,{residentKey,drugKey:'sertraline',type:CONTRA,date:'2028-01-20',author:'Test User'},{today:through});assert.equal(medication(store).gdr.met,true);assert.equal(gdrFlag(store),undefined);
 M.removeMark(store,mark.id);const before=JSON.stringify(store);assert.equal(gdrFlag(store).label,original);assert.equal(medication(store).gdr.overdueSince,'2026-12-15');assert.equal(JSON.stringify(store),before);
});
