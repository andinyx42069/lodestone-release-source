import test from 'node:test';
import assert from 'node:assert/strict';
import * as M from '../src/model.mjs';
import {validateFile,parseBuildingFile,createFileSession} from '../src/persistence.mjs';

// All records are authored numbered Test residents, never original reports.
const THROUGH='2026-12-13';
function building(count=1){const store=M.createStore({facility:{id:'TEST-MANUAL-116',name:'Test Building 116'}});for(let n=1;n<=count;n++){const pccId=String(n),key=M.residentKey(store.facility.id,pccId);store.residents[key]={key,pccId,name:`Test, Resident ${String(n).padStart(2,'0')}`,unit:'Test Unit',room:String(n),longStay:false};}return store;}
const resident=(store,n=1)=>M.residentKey(store.facility.id,String(n));
function order(store,options={}){const row={residentKey:resident(store),orderText:'Quetiapine 25 MG daily',drugName:'Quetiapine',medicationKey:'quetiapine',strength:'25 MG',frequency:'daily',psychotropicClass:'antipsychotic',status:'Active',prn:false,revisionDate:'2026-11-01',orderDate:'2025-01-01',snapshotDate:THROUGH,seenOn:[THROUGH],...options};row.key=M.orderKey(row);return row;}
function current(options={}){const store=building(options.count??1);store.orders=[order(store,options)];store.coverage.orders=[{from:THROUGH,to:THROUGH}];store.residents[resident(store)].orderListingDates=[THROUGH];return store;}
const row=store=>M.psychotropics(store).rows.find(item=>item.drugKey==='quetiapine');
const flag=store=>row(store).flags.find(item=>item.type==='gdr');
function mark(store,type,date,options={}){return M.addMark(store,{residentKey:resident(store),drugKey:'quetiapine',type,date,author:'Test Reviewer 01',...options},{today:'2026-12-14'});}
function listing(store,date,orders,residents=[resident(store)]){return M.mergeReports(store,{facility:store.facility,residents:residents.map(key=>store.residents[key]),orders:orders.map(item=>({...item,snapshotDate:date,seenOn:[date]})),coverage:{orders:[{from:date,to:date}]}});}

const cases=[
 ['4a','2026-09-19',[],'GDR 1 of 2 due by Jun 30, 2027','black'],
 ['4b','2025-01-10',[['gdr-attempt','2026-05-01']],null,null],
 ['4c','2025-01-15',[],'GDR overdue since Dec 15, 2025','wine'],
 ['4d','2025-01-15',[['gdr-attempt','2025-04-01'],['started','2026-10-01']],'GDR 1 of 2 due by Jun 30, 2027','black'],
 ['4e','2026-03-01',[['gdr-attempt','2026-06-01'],['gdr-attempt','2026-09-15']],null,null],
 ['4f','2026-03-01',[['gdr-attempt','2026-06-01']],'GDR 2 of 2 due by Feb 28, 2027','black'],
 ['4g','2025-01-10',[['gdr-contraindicated','2026-03-01']],null,null],
 ['4h',null,[['gdr-attempt','2026-06-01']],null,null]
];
for(const [id,started,marks,label,tone]of cases)test(`brief ${id}: manual dates and marks give the exact GDR result`,()=>{
 const store=current();if(started)mark(store,'started',started);for(const [type,date]of marks)mark(store,type,date);
 const medication=row(store),gdr=flag(store);assert.equal(gdr?.label??null,label);assert.equal(gdr?.tone??null,tone);
 assert.equal(medication.started,id==='4d'?'2026-10-01':started);assert.equal(medication.gdr?.attempts.some(item=>item.date==='2025-04-01')??false,false);
 if(id==='4h'){assert.equal(medication.gdr,null);assert.equal(medication.flags.find(item=>item.type==='no-start-date').label,'No start date');assert.equal(M.psychotropics(store).noStartDate,1);assert.equal(M.psychotropics(store).needAction,0);assert.equal(M.psychotropics(store).watch,0);}
 if(gdr)assert.equal(gdr.hover,'CMS Appendix PP: two GDR attempts in the first year, in separate quarters at least one month apart, then once a year. A documented contraindication counts in place of an attempt.');
});

test('Started uses the newest entered date, exposes its author, and removes by the existing mark API',()=>{
 const store=current();mark(store,'started','2025-01-15');mark(store,'gdr-attempt','2026-08-01');mark(store,'gdr-contraindicated','2026-09-01');const latest=mark(store,'started','2026-09-19',{author:'Test Reviewer 02'});
 assert.equal(row(store).started,'2026-09-19');assert.equal(row(store).startedBy,'Test Reviewer 02');assert.equal(row(store).startedMark.id,latest.id);assert.equal(row(store).gdr.attempts.length,0);assert.equal(row(store).gdr.contraindicated,false);
 assert.deepEqual(M.removeMark(store,latest.id),latest);assert.equal(row(store).started,'2025-01-15');assert.equal(row(store).gdr.met,true);assert.equal(store.marks.length,3);
});

test('Started accepts today and rejects future dates atomically with the exact message',()=>{
 const store=current();mark(store,'started','2026-12-14');const before=JSON.stringify(store);
 assert.throws(()=>mark(store,'started','2026-12-15'),{message:'Choose a date on or before today.'});assert.equal(JSON.stringify(store),before);
 const malformed=structuredClone(store);malformed.marks[0].date='9999-12-31';assert.throws(()=>validateFile(malformed),/medication mark/);
});

test('only scheduled psychotropics allow Started; PRN timing keeps its printed Order Date',()=>{
 const store=current({prn:true,orderText:'Quetiapine 25 MG PRN',orderDate:'2026-11-01'});assert.equal(row(store).prnOnly,true);assert.equal(row(store).started,null);assert.equal(row(store).gdr,null);assert.equal(row(store).noStartDate,false);assert.equal(row(store).prnStarted,'2026-11-01');assert.equal(row(store).flags.find(item=>item.type==='prn14').days,43);
 assert.throws(()=>mark(store,'started','2026-09-19'),/only available for scheduled psychotropics/);
 store.orders.push(order(store));mark(store,'started','2026-09-19');assert.equal(row(store).prnOnly,false);assert.equal(row(store).started,'2026-09-19');assert.equal(row(store).prnStarted,'2026-11-01');
 const ordinary=current({psychotropicClass:null});assert.throws(()=>mark(ordinary,'started','2026-09-19'),/only available for scheduled psychotropics/);
});

test('brief 5a: a resident-included drug absence resets the manual start and old GDR marks',()=>{
 let store=building();store=listing(store,'2026-11-29',[order(store)]);mark(store,'started','2026-03-01');mark(store,'gdr-attempt','2026-06-01');mark(store,'gdr-contraindicated','2026-11-30');
 store=listing(store,'2026-12-06',[order(store,{orderText:'Acetaminophen 325 MG daily',drugName:'Acetaminophen',medicationKey:'acetaminophen',strength:'325 MG',psychotropicClass:null})]);store=listing(store,THROUGH,[order(store,{orderDate:'2026-12-10'})]);
 assert.equal(row(store).lastAbsentOrderDate,'2026-12-06');assert.equal(row(store).started,null);assert.equal(row(store).gdr,null);assert.equal(row(store).noStartDate,true);assert.equal(store.marks.length,3);
 mark(store,'started','2026-12-07');assert.equal(row(store).gdr.attempts.length,0);assert.equal(row(store).gdr.contraindicated,false);assert.equal(flag(store).label,'GDR 1 of 2 due by Sep 30, 2027');
});

test('brief 5b: resident absent from the whole listing keeps the entered start and GDR marks',()=>{
 let store=building(2);store=listing(store,'2026-11-29',[order(store)]);mark(store,'started','2026-03-01');mark(store,'gdr-attempt','2026-06-01');
 store=listing(store,'2026-12-06',[order(store,{residentKey:resident(store,2)})],[resident(store,2)]);store=listing(store,THROUGH,[order(store)]);
 assert.equal(row(store).lastAbsentOrderDate,null);assert.equal(row(store).started,'2026-03-01');assert.equal(row(store).gdr.attempts.length,1);assert.equal(flag(store).label,'GDR 2 of 2 due by Feb 28, 2027');
});

test('old or global listing ranges and Behavior/PRN activity never fabricate a resident gap',()=>{
 const store=current();mark(store,'started','2026-03-01');store.coverage.orders.unshift({from:'2026-12-01',to:'2026-12-06'});store.coverage.behaviors=[{from:'2026-12-01',to:THROUGH}];store.coverage.prn=[{from:'2026-12-01',to:THROUGH}];
 assert.equal(row(store).lastAbsentOrderDate,null);assert.equal(row(store).started,'2026-03-01');
});

test('weekly dose reductions keep Last change but never supply a GDR start or attempt',()=>{
 let store=building();store=listing(store,'2026-11-29',[order(store,{strength:'50 MG',orderText:'Quetiapine 50 MG daily',revisionDate:'2026-01-01'})]);store=listing(store,THROUGH,[order(store,{revisionDate:'2026-12-01'})]);
 assert.equal(row(store).lastChange.label,'50 MG to 25 MG');assert.equal(row(store).lastChange.date,'2026-12-01');assert.equal(row(store).lastChange.reduction,true);assert.equal(row(store).started,null);assert.equal(row(store).gdr,null);
 mark(store,'started','2026-03-01');assert.equal(row(store).gdr.attempts.length,0);assert.equal(flag(store).label,'GDR 1 of 2 due by Dec 31');
});

test('legacy retrospective starts, reductions, coverage and unknown reminders are ignored without mutation',()=>{
 const store=current(),closed=order(store,{orderText:'Quetiapine 50 MG daily',strength:'50 MG',status:'Completed',orderDate:'2020-01-01',historySeenOn:[THROUGH]});store.orders.push(closed);store.orderHistoryCoverage=[{residentKey:resident(store),from:'2024-12-13',to:THROUGH}];
 mark(store,'gdr-attempt','2026-06-01');const before=JSON.stringify(store),medication=row(store);assert.equal(medication.started,null);assert.equal(medication.gdr,null);assert.equal(medication.lastChange,null);assert.equal(medication.history.length,1);assert.equal(Object.hasOwn(medication,'startedHistoryNotes'),false);assert.equal(JSON.stringify(store),before);
 const saved=M.withoutLegacyOrderHistory(store);assert.equal(saved.orders.length,1);assert.equal(Object.hasOwn(saved,'orderHistoryCoverage'),false);assert.deepEqual(saved.marks,store.marks);assert.equal(saved.orders[0].orderDate,'2025-01-01');assert.equal(JSON.stringify(store),before);
});

test('no-start scheduled rows sort last and remain outside action/watch totals',()=>{
 const store=current({count:2});store.orders.push(order(store,{residentKey:resident(store,2)}));M.addMark(store,{residentKey:resident(store,2),drugKey:'quetiapine',type:'started',date:'2026-09-19',author:'Test Reviewer 01'},{today:'2026-12-14'});
 const view=M.psychotropics(store);assert.deepEqual(view.rows.map(item=>item.residentKey),[resident(store,2),resident(store)]);assert.equal(view.noStartDate,1);assert.equal(view.watch,1);assert.equal(view.needAction,0);assert.equal(view.rows[1].flags[0].hover,'Admission date if they came in on it. Otherwise the date it was started. Check the pharmacy GDR log or PCC order history.');
});

test('legacy open performs no write; next native save drops history only and preserves marks/current observations',async()=>{
 const store=current();store.orders[0].seenOn=['2026-11-29',THROUGH,'2026-12-14'];store.orders[0].snapshotDate='2026-12-14';store.orders[0].historySeenOn=['2026-12-14'];store.orders[0].orderDates={'2026-11-29':'2025-01-01',[THROUGH]:'2026-11-01','2026-12-14':'2026-12-01'};store.orders[0].orderDate='2026-12-01';
 store.orders.push(order(store,{status:'Discontinued',strength:'50 MG',orderText:'Quetiapine 50 MG daily',orderDate:'2020-01-01',historySeenOn:[THROUGH]}));store.orderHistoryCoverage=[{residentKey:resident(store),from:'2024-12-13',to:THROUGH}];
 for(const [type,date]of [['gdr-attempt','2026-06-01'],['gdr-contraindicated','2026-08-01']])mark(store,type,date);
 const extension={id:'legacy-extension',residentKey:resident(store),drugKey:'lorazepam',type:'extension',date:'2026-11-01',untilDate:'2026-12-31',author:'Test Reviewer 01'};store.marks.push(extension);
 const original=JSON.stringify(validateFile(store))+'\n',state={text:original,writes:0};let memory=store;
 const handle={name:'Test Building 116.json',async getFile(){return {size:new TextEncoder().encode(state.text).byteLength,text:async()=>state.text};},async createWritable(){state.writes++;let pending;return {async write(text){pending=text;},async close(){state.text=pending;}};}};
 const names=['window','navigator','indexedDB'],descriptors=Object.fromEntries(names.map(name=>[name,Object.getOwnPropertyDescriptor(globalThis,name)]));
 Object.defineProperty(globalThis,'window',{configurable:true,value:{showOpenFilePicker:async()=>[handle]}});Object.defineProperty(globalThis,'navigator',{configurable:true,value:{locks:{request(name,options,callback){return Promise.resolve(callback({name}));}}}});Object.defineProperty(globalThis,'indexedDB',{configurable:true,value:undefined});
 const session=createFileSession({getStore:()=>memory});
 try{memory=await session.open();assert.equal(state.writes,0);assert.equal(state.text,original);assert.equal(Object.hasOwn(memory,'orderHistoryCoverage'),true);assert.equal(session.state.dirty,false);await session.save();assert.equal(state.writes,1);assert.equal(session.state.dirty,false);
 const saved=parseBuildingFile(state.text);assert.equal(Object.hasOwn(saved,'orderHistoryCoverage'),false);assert.equal(saved.orders.length,1);assert.deepEqual(saved.orders[0].seenOn,['2026-11-29',THROUGH]);assert.equal(saved.orders[0].snapshotDate,THROUGH);assert.deepEqual(saved.orders[0].orderDates,{'2026-11-29':'2025-01-01',[THROUGH]:'2026-11-01'});assert.equal(saved.orders[0].orderDate,'2026-11-01');assert.equal(Object.hasOwn(saved.orders[0],'historySeenOn'),false);assert.deepEqual(saved.marks,store.marks);assert.deepEqual(saved.coverage,store.coverage);assert.deepEqual(saved.residents,store.residents);for(const field of ['started','startedKnown','gdr','noStartDate','firstOrderDate','firstSeenDate','lastAbsentOrderDate','lastChange','changes','flags','prnStarted'])assert.deepEqual(row(saved)[field],row(memory)[field]);assert.equal(state.text,JSON.stringify(M.withoutLegacyOrderHistory(memory))+'\n');
 }finally{await session.close();for(const name of names){const descriptor=descriptors[name];if(descriptor)Object.defineProperty(globalThis,name,descriptor);else delete globalThis[name];}}
});


test('legacy contraindication windowStart cannot override the entered mark date',()=>{
 const store=current();mark(store,'started','2025-01-10');const contra=mark(store,'gdr-contraindicated','2026-03-01',{windowStart:'2025-06-01'}),before=JSON.stringify(contra);
 assert.equal(row(store).gdr.met,true);assert.equal(flag(store),undefined);assert.equal(JSON.stringify(store.marks.find(item=>item.id===contra.id)),before);assert.deepEqual(parseBuildingFile(JSON.stringify(store)).marks,store.marks);
});


test('save projection preserves every unrelated current order field and existing extension timing',()=>{
 const store=current({drugName:'Lorazepam',medicationKey:'lorazepam',orderText:'Lorazepam 0.5 MG daily',strength:'0.5 MG',psychotropicClass:'antianxiety'});store.orders[0].seenOn=[];
 assert.deepEqual(M.withoutLegacyOrderHistory(store),store,'A current-only V1 record needs no source normalization during the history removal.');
 const prn=order(store,{drugName:'Lorazepam',medicationKey:'lorazepam',orderText:'Lorazepam 0.5 MG PRN',strength:'0.5 MG',psychotropicClass:'antianxiety',prn:true,orderDate:'2026-11-01'});store.orders.push(prn);
 M.addMark(store,{residentKey:resident(store),drugKey:'lorazepam',type:'extension',date:'2026-11-01',untilDate:'2026-12-31',author:'Test Reviewer 01'});
 M.addMark(store,{residentKey:resident(store),drugKey:'lorazepam',type:'started',date:'2026-12-01',author:'Test Reviewer 01'},{today:'2026-12-14'});
 const medication=M.psychotropics(store).rows[0];assert.equal(medication.started,'2026-12-01');assert.equal(medication.prnStarted,'2026-11-01');assert.equal(medication.flags.some(item=>item.type==='prn14'),false);assert.deepEqual(M.withoutLegacyOrderHistory(store).marks,store.marks);
});


test('no-start-last is dashboard-only; a resident keeps alphabetical medication order',()=>{
 const store=current({drugName:'Alprazolam',medicationKey:'alprazolam',orderText:'Alprazolam 0.5 MG daily',strength:'0.5 MG',psychotropicClass:'antianxiety'});
 store.orders.push(order(store,{drugName:'Sertraline',medicationKey:'sertraline',orderText:'Sertraline 50 MG daily',strength:'50 MG',psychotropicClass:'antidepressant'}));
 M.addMark(store,{residentKey:resident(store),drugKey:'sertraline',type:'started',date:'2026-09-19',author:'Test Reviewer 01'},{today:'2026-12-14'});
 const compact=M.psychotropics(store,resident(store)),dashboard=M.psychotropics(store);
 assert.deepEqual(compact.rows.map(item=>item.drugName),['Alprazolam','Sertraline']);assert.deepEqual(dashboard.rows.map(item=>item.drugName),['Sertraline','Alprazolam']);
 assert.deepEqual(compact.rows.map(item=>item.noStartDate),[true,false]);assert.equal(dashboard.noStartDate,1);assert.equal(dashboard.watch,1);assert.equal(dashboard.needAction,0);
});
