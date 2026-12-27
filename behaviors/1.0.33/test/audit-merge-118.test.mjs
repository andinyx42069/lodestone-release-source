import test from 'node:test';
import assert from 'node:assert/strict';
import * as M from '../src/model.mjs';
import {parseBuildingFile,validateFile,createFileSession} from '../src/persistence.mjs';

// Entirely authored numbered Test residents. No original report material.
const F={id:'TEST-MERGE-118',name:'Test Building 118'},key=n=>M.residentKey(F.id,String(n));
const resident=(n=1,fields={})=>({key:key(n),pccId:String(n),name:`Test, Resident ${String(n).padStart(2,'0')}`,unit:'Unit 1',room:'101',longStay:false,...fields});
const behavior=(n,date,fields={})=>({key:`Test-behavior-${n}-${date}`,residentKey:key(n),date,time:'12:00',behaviors:['Pacing'],interventions:[],unit:'Unit 1',room:'101',documentedBy:'Test User',...fields});
const order=(n,date)=>({residentKey:key(n),orderText:'Sertraline 50 mg daily',drugName:'Sertraline',medicationKey:'sertraline',strength:'50 mg',frequency:'daily',psychotropicClass:'antidepressant',prn:false,status:'Active',revisionDate:date,snapshotDate:date,seenOn:[date]});
const dose=(n,date)=>({key:`Test-dose-${n}-${date}`,residentKey:key(n),date,time:'12:00',medRef:'Test-medication-01',drugName:'Lorazepam',medicationKey:'lorazepam',psychotropicClass:'antianxiety',outcome:'Effective'});
const batch=(family,from,to,people,rows)=>({facility:F,residents:people,[family]:rows,coverage:{[family]:[{from,to}]}});
function behaviorReport(from,to,{n=1,name=`Test, Resident ${String(n).padStart(2,'0')}`,room='101',unit='Unit 1',empty=false}={}){return batch('behaviors',from,to,[resident(n,{name,room,unit})],empty?[]:[behavior(n,to,{room,unit})]);}
function merge(store,input){const before=JSON.stringify(store),source=JSON.stringify(input),next=M.mergeReports(store,input);assert.equal(JSON.stringify(store),before);assert.equal(JSON.stringify(input),source);return validateFile(next);}
const newer=()=>behaviorReport('2026-12-08','2026-12-14',{name:'Test, Resident 11',room:'220',unit:'Unit 2'});
const older=()=>behaviorReport('2026-12-01','2026-12-07',{name:'Test, Resident 01',room:'101',unit:'Unit 1'});

test('item6 latest report dates retain Room220/Unit2 and name in either arrival order',()=>{
 for(const reports of [[newer(),older()],[older(),newer()]]){let store=M.createStore();for(const report of reports)store=merge(store,report);const r=store.residents[key(1)];assert.equal(r.room,'220');assert.equal(r.unit,'Unit 2');assert.equal(r.name,'Test, Resident 11');for(const field of ['name','unit','room'])assert.deepEqual(r.detailSources[field],{date:'2026-12-14',family:'behaviors'});const before=structuredClone(store),again=merge(store,older());assert.deepEqual(again.residents,before.residents);assert.deepEqual(new Map(again.behaviors.map(row=>[row.key,row])),new Map(before.behaviors.map(row=>[row.key,row])));}
});

test('item6 source-date chronology takes precedence across report families',()=>{
 let store=merge(M.createStore(),newer());store=merge(store,batch('orders','2026-12-15','2026-12-15',[resident(1,{name:'Test, Resident 21',unit:'',room:''})],[order(1,'2026-12-15')]));
 store=merge(store,batch('prn','2026-12-16','2026-12-20',[resident(1,{name:'Test, Resident 31',unit:'',room:''})],[dose(1,'2026-12-16')]));
 const r=store.residents[key(1)];assert.equal(r.name,'Test, Resident 31');assert.deepEqual(r.detailSources.name,{date:'2026-12-20',family:'prn'});assert.equal(r.room,'220');assert.equal(r.unit,'Unit 2');assert.deepEqual(r.detailSources.room,{date:'2026-12-14',family:'behaviors'});
 store=merge(store,behaviorReport('2026-12-17','2026-12-18',{name:'Test, Resident 12',unit:'Unit 3',room:'330'}));assert.equal(store.residents[key(1)].name,'Test, Resident 31');assert.equal(store.residents[key(1)].room,'330');assert.deepEqual(store.residents[key(1)].detailSources.room,{date:'2026-12-18',family:'behaviors'});
});

test('item6 equal-date Behavior then Orders then PRN priority is deterministic',()=>{
 const date='2026-12-14',reports={behaviors:behaviorReport(date,date,{name:'Test, Resident 11',room:'220',unit:'Unit 2'}),orders:batch('orders',date,date,[resident(1,{name:'Test, Resident 21'})],[order(1,date)]),prn:batch('prn',date,date,[resident(1,{name:'Test, Resident 31'})],[dose(1,date)])};
 for(const names of [['behaviors','orders','prn'],['behaviors','prn','orders'],['orders','behaviors','prn'],['orders','prn','behaviors'],['prn','behaviors','orders'],['prn','orders','behaviors']]){let store=M.createStore();for(const name of names)store=merge(store,reports[name]);assert.equal(store.residents[key(1)].name,'Test, Resident 11');assert.equal(store.residents[key(1)].room,'220');assert.deepEqual(store.residents[key(1)].detailSources.name,{date,family:'behaviors'});}
});

test('item6 another resident date and another report family never lend authority',()=>{
 let store=merge(M.createStore(),older());store=merge(store,behaviorReport('2026-12-15','2026-12-21',{n:2,name:'Test, Resident 22',room:'999',unit:'Unit 9'}));store=merge(store,behaviorReport('2026-12-08','2026-12-10',{name:'Test, Resident 12',room:'220',unit:'Unit 2'}));assert.equal(store.residents[key(1)].room,'220');assert.equal(store.residents[key(1)].detailSources.room.date,'2026-12-10');
 store=merge(store,batch('orders','2026-12-14','2026-12-14',[resident(1,{name:'Test, Resident 21',unit:'',room:''})],[order(1,'2026-12-14')]));
 const mixed={facility:F,residents:[resident(1,{name:'Test, Resident 31',unit:'',room:''}),resident(2,{name:'Test, Resident 23'})],behaviors:[behavior(2,'2026-12-21')],prn:[dose(1,'2026-12-14')],coverage:{behaviors:[{from:'2026-12-21',to:'2026-12-21'}],prn:[{from:'2026-12-14',to:'2026-12-14'}]}};
 store=merge(store,mixed);assert.equal(store.residents[key(1)].name,'Test, Resident 21');assert.equal(store.residents[key(1)].room,'220');assert.equal(store.residents[key(2)].name,'Test, Resident 23');
});

test('item6 validated resident-bearing empty Behavior report retains its dated detail authority',()=>{
 let store=merge(M.createStore(),behaviorReport('2026-12-08','2026-12-14',{name:'Test, Resident 11',room:'220',unit:'Unit 2',empty:true}));assert.equal(store.behaviors.length,0);store=merge(store,older());assert.equal(store.residents[key(1)].room,'220');assert.equal(store.residents[key(1)].name,'Test, Resident 11');assert.equal(store.residents[key(1)].detailSources.room.date,'2026-12-14');
});

test('item6 unproven resident-only metadata and blanks cannot overwrite existing details',()=>{
 let store=merge(M.createStore(),newer());const before=JSON.stringify(store);store=merge(store,{facility:F,residents:[resident(1,{name:'Test, Resident 91',room:'901',unit:'Unit 9'})]});assert.equal(JSON.stringify(store),before);
 store=merge(store,behaviorReport('2026-12-15','2026-12-21',{name:'',room:'',unit:''}));assert.equal(store.residents[key(1)].name,'Test, Resident 11');assert.equal(store.residents[key(1)].room,'220');assert.equal(store.residents[key(1)].detailSources.room.date,'2026-12-14');
});

test('item6 legacy files without provenance use only their own retained row dates',()=>{
 let store=merge(M.createStore(),newer());delete store.residents[key(1)].detailSources;store=merge(store,older());assert.equal(store.residents[key(1)].room,'220');assert.equal(store.residents[key(1)].name,'Test, Resident 11');assert.equal(store.residents[key(1)].detailSources.room.date,'2026-12-14');
});

test('item6 invalid optional per-field provenance rejects while legacy absence remains valid',()=>{
 const store=merge(M.createStore(),newer());const legacy=structuredClone(store);delete legacy.residents[key(1)].detailSources;assert.doesNotThrow(()=>parseBuildingFile(JSON.stringify(legacy)));
 for(const detailSources of [[],{other:{date:'2026-12-14',family:'behaviors'}},{name:{date:'not-a-date',family:'behaviors'}},{name:{date:'2026-12-14',family:'unknown'}},{name:{date:'2026-12-14',family:'behaviors',extra:true}}]){const bad=structuredClone(store);bad.residents[key(1)].detailSources=detailSources;assert.throws(()=>parseBuildingFile(JSON.stringify(bad)),/resident detail source/i);}
});

test('item6 resident keys and opaque PCC identifiers cannot lend mismatched detail authority',()=>{
 const store=merge(M.createStore(),newer()),before=JSON.stringify(store),wrong=older();wrong.residents[0].key=key(2);assert.throws(()=>M.mergeReports(store,wrong),/Resident identity/);assert.equal(JSON.stringify(store),before);
 const id='00Test-01.A',opaqueKey=M.residentKey(F.id,id),person={key:opaqueKey,pccId:id,name:'Test, Resident 03',unit:'Unit 3',room:'330'};const input=batch('behaviors','2026-12-15','2026-12-15',[person],[{...behavior(3,'2026-12-15'),residentKey:opaqueKey}]);const next=merge(store,input);assert.equal(next.residents[opaqueKey].pccId,id);assert.equal(next.residents[key(1)].room,'220');assert.notEqual(opaqueKey,M.residentKey(F.id,id.toLowerCase()));
});

test('item6 native save/reopen keeps per-field authority before an older report arrives',async()=>{
 let memory=merge(M.createStore(),newer());const state={text:JSON.stringify(memory)+'\n',writes:0};const handle={name:'Test Building 118.json',async getFile(){return{size:new TextEncoder().encode(state.text).length,text:async()=>state.text};},async createWritable(){state.writes++;let text;return{async write(value){text=value;},async close(){state.text=text;}};}};
 const names=['window','navigator','indexedDB'],globals=Object.fromEntries(names.map(name=>[name,Object.getOwnPropertyDescriptor(globalThis,name)]));Object.defineProperty(globalThis,'window',{configurable:true,value:{showOpenFilePicker:async()=>[handle]}});Object.defineProperty(globalThis,'navigator',{configurable:true,value:{locks:{request(name,options,fn){return Promise.resolve(fn({name}));}}}});Object.defineProperty(globalThis,'indexedDB',{configurable:true,value:undefined});const session=createFileSession({getStore:()=>memory});
 try{memory=await session.open();await session.save();assert.equal(state.writes,1);memory=parseBuildingFile(state.text);memory=merge(memory,older());assert.equal(memory.residents[key(1)].room,'220');assert.equal(memory.residents[key(1)].detailSources.room.date,'2026-12-14');}finally{await session.close();for(const name of names){const descriptor=globals[name];if(descriptor)Object.defineProperty(globalThis,name,descriptor);else delete globalThis[name];}}
});

test('item8 whole-building Behavior rerun removes the absent resident Spitting entry and preserves outside dates',()=>{
 const people=[resident(1),resident(2)],rows=[behavior(2,'2026-11-30'),behavior(2,'2026-12-01'),behavior(2,'2026-12-10',{behaviors:['Spitting']}),behavior(2,'2026-12-14'),behavior(2,'2026-12-15')];let store=merge(M.createStore(),batch('behaviors','2026-11-30','2026-12-15',people,rows));store=merge(store,batch('orders','2026-12-15','2026-12-15',people,[order(1,'2026-12-15'),order(2,'2026-12-15')]));store=merge(store,batch('prn','2026-12-01','2026-12-14',people,[dose(1,'2026-12-10'),dose(2,'2026-12-10')]));const before=structuredClone(store);
 store=merge(store,behaviorReport('2026-12-01','2026-12-14'));assert.deepEqual(store.behaviors.filter(row=>row.residentKey===key(2)).map(row=>row.date),['2026-11-30','2026-12-15']);assert.equal(store.behaviors.some(row=>(row.behaviors??[]).includes('Spitting')),false);assert.deepEqual(store.orders,before.orders);assert.deepEqual(store.prn,before.prn);assert.deepEqual(store.residents[key(2)],before.residents[key(2)]);
});

test('item8 whole-building rerun also removes an absent resident condensed day inside its range',()=>{
 let store=merge(M.createStore(),batch('behaviors','2026-06-01','2026-12-14',[resident(1),resident(2)],[behavior(2,'2026-06-10',{behaviors:['No Behaviors Observed']}),behavior(2,'2026-06-15',{behaviors:['No Behaviors Observed']}),behavior(1,'2026-12-14')]));assert(store.behaviors.find(row=>row.date==='2026-06-10').condensed);store=merge(store,behaviorReport('2026-06-01','2026-06-14',{empty:true}));assert.equal(store.behaviors.some(row=>row.date==='2026-06-10'),false);assert(store.behaviors.some(row=>row.date==='2026-06-15'));assert(store.behaviors.some(row=>row.date==='2026-12-14'));
});

test('item8 PRN replacement remains resident-scoped and invalid Behavior merge rolls back atomically',()=>{
 let store=merge(M.createStore(),batch('behaviors','2026-12-01','2026-12-14',[resident(1),resident(2)],[behavior(1,'2026-12-10'),behavior(2,'2026-12-10',{behaviors:['Spitting']})]));store=merge(store,batch('prn','2026-12-01','2026-12-14',[resident(1),resident(2)],[dose(1,'2026-12-10'),dose(2,'2026-12-10')]));store=merge(store,batch('prn','2026-12-01','2026-12-14',[resident(1)],[]));assert.deepEqual(store.prn.map(row=>row.residentKey),[key(2)]);const before=JSON.stringify(store),bad=behaviorReport('2026-12-01','2026-12-14');delete bad.behaviors[0].key;assert.throws(()=>M.mergeReports(store,bad),/observation key/);assert.equal(JSON.stringify(store),before);
});
