import test from 'node:test';
import assert from 'node:assert/strict';
import * as M from '../src/model.mjs';
import {parseBuildingFile} from '../src/persistence.mjs';

// All fixtures are authored numbered Test residents, never original reports.
const THROUGH='2026-12-13',TODAY='2026-12-14';
function building(count=3){const store=M.createStore({facility:{id:'TEST-FOLLOWUPS-117',name:'Test Building 117'}});for(let n=1;n<=count;n++){const pccId=String(n),key=M.residentKey(store.facility.id,pccId);store.residents[key]={key,pccId,name:`Test, Resident ${String(n).padStart(2,'0')}`,unit:'Test Unit',room:String(n),longStay:false};}return store;}
const key=(store,n=1)=>M.residentKey(store.facility.id,String(n));
function order(store,options={}){const row={residentKey:key(store),orderText:'LORazepam 0.5 mg at bedtime',drugName:'LORazepam',medicationKey:'lorazepam',strength:'0.5 mg',frequency:'at bedtime',psychotropicClass:'antianxiety',status:'Active',prn:false,revisionDate:'2026-11-01',orderDate:'2026-11-01',snapshotDate:THROUGH,seenOn:[THROUGH],...options};row.key=M.orderKey(row);return row;}
function mark(store,date,options={}){return M.addMark(store,{residentKey:key(store),drugKey:'lorazepam',type:'started',date,author:'Test Reviewer 01',...options},{today:TODAY});}
function mixed({nonDrug=false,prnDate='2026-11-01'}={}){
 const store=building();store.coverage.orders=[{from:THROUGH,to:THROUGH}];for(const resident of Object.values(store.residents))resident.orderListingDates=[THROUGH];
 store.orders=[order(store),order(store,{prn:true,orderText:'LORazepam 0.5 mg every 6 hours PRN',frequency:'every 6 hours PRN',orderDate:prnDate}),order(store,{residentKey:key(store,2),drugName:'Sertraline',medicationKey:'sertraline',strength:'50 mg',orderText:'Sertraline 50 mg daily',frequency:'daily',psychotropicClass:'antidepressant'}),order(store,{residentKey:key(store,3),drugName:'Mirtazapine',medicationKey:'mirtazapine',strength:'7.5 mg',orderText:'Mirtazapine 7.5 mg daily',frequency:'daily',psychotropicClass:'antidepressant'})];
 M.addMark(store,{residentKey:key(store,2),drugKey:'sertraline',type:'started',date:'2026-09-19',author:'Test Reviewer 02'},{today:TODAY});
 if(nonDrug){store.coverage.behaviors=[{from:THROUGH,to:THROUGH}];store.coverage.prn=[{from:THROUGH,to:THROUGH}];store.behaviors.push({key:'Test-observation-01',residentKey:key(store),date:THROUGH,time:'09:00',behaviors:['No Behaviors Observed'],interventions:[],documentedBy:'Test Reviewer 01'});store.prn.push({key:'Test-dose-01',residentKey:key(store),date:THROUGH,time:'12:00',drugName:'LORazepam',medicationKey:'lorazepam',psychotropicClass:'antianxiety',outcome:'Effective'});}
 return store;
}
for(const item of [{name:'exact supplied scheduled plus PRN example without a non-drug flag',nonDrug:false,prnDate:'2026-11-01',action:1,watch:1},{name:'scheduled plus PRN flags retain both wine and non-drug watch counts',nonDrug:true,prnDate:'2026-11-01',action:1,watch:2},{name:'a non-drug flag alone counts beside No start date without a PRN14 flag',nonDrug:true,prnDate:'2026-12-10',action:0,watch:2}])test(item.name,()=>{
 const store=mixed(item),view=M.psychotropics(store),row=view.rows.find(row=>row.residentKey===key(store));
 assert.equal(view.needAction,item.action);assert.equal(view.watch,item.watch);assert.equal(view.noStartDate,2);assert.equal(row.started,null);assert.equal(row.gdr,null);assert.equal(row.prnOnly,false);
 assert.deepEqual(view.rows.map(row=>row.residentKey),[key(store),key(store,2),key(store,3)],'The mixed row stays in normal order and the quiet-only row sorts last.');
 const quiet=row.flags.find(flag=>flag.type==='no-start-date');assert.equal(quiet.counted,false);assert.equal(quiet.tone,'grey');assert.equal(row.flags.filter(flag=>flag.type==='non-drug').length,item.nonDrug?1:0);
 const prn=row.flags.find(flag=>flag.type==='prn14');if(item.action){assert.equal(prn.label,'PRN past 14 days');assert.equal(prn.days,43);assert.equal(prn.tone,'wine');assert.equal(prn.counted,true);}else assert.equal(prn,undefined);
 if(item.nonDrug){const flag=row.flags.find(flag=>flag.type==='non-drug');assert.equal(flag.counted,true);assert.equal(flag.tone,'black');}
});

test('quiet-only last sorting remains dashboard-only while a resident keeps alphabetical medication order',()=>{
 const store=mixed();store.orders.push(order(store,{drugName:'Alprazolam',medicationKey:'alprazolam',strength:'0.5 mg',orderText:'Alprazolam 0.5 mg daily',frequency:'daily'}));
 const dashboard=M.psychotropics(store),compact=M.psychotropics(store,key(store));assert.deepEqual(compact.rows.map(row=>row.drugKey),['alprazolam','lorazepam']);
 assert.equal(dashboard.rows[0].drugKey,'lorazepam');assert.equal(dashboard.rows.at(-1).residentKey,key(store,3));assert.equal(dashboard.rows.find(row=>row.drugKey==='alprazolam').flags.length,1);assert.equal(dashboard.needAction,1);assert.equal(dashboard.watch,1);
});

test('stale real flags stay grey and uncounted even when the missing-start row sorts normally',()=>{
 const store=mixed({nonDrug:true});store.coverage.behaviors=[{from:THROUGH,to:'2026-12-14'}];const view=M.psychotropics(store),row=view.rows.find(row=>row.drugKey==='lorazepam');
 assert.equal(view.stale,true);assert.equal(view.needAction,0);assert.equal(view.watch,0);assert(row.flags.every(flag=>flag.counted===false&&flag.tone==='grey'));assert.equal(view.rows[0].drugKey,'lorazepam');
});

function listing(store,date,rows,residents=[key(store)]){return M.mergeReports(store,{facility:store.facility,residents:residents.map(key=>store.residents[key]),orders:rows.map(row=>({...row,snapshotDate:date,seenOn:[date]})),coverage:{orders:[{from:date,to:date}]}});}
function restarted(hospital=false){let store=building(2);store=listing(store,'2026-11-29',[order(store)]);mark(store,'2026-03-01');const who=key(store,hospital?2:1);store=listing(store,'2026-12-06',[order(store,{residentKey:who,drugName:'Vitamin D',medicationKey:'vitamin d',strength:'1000 IU',orderText:'Vitamin D 1000 IU daily',frequency:'daily',psychotropicClass:null})],[who]);return listing(store,THROUGH,[order(store,{orderDate:'2026-12-10'})]);}

test('Started on or before the last missing-drug date rejects atomically; the next day succeeds',()=>{
 const store=restarted(),before=JSON.stringify(store),row=M.psychotropics(store,key(store)).rows[0];assert.equal(row.lastAbsentOrderDate,'2026-12-06');assert.equal(row.started,null);
 for(const date of ['2026-03-01','2026-12-05','2026-12-06']){const input={residentKey:key(store),drugKey:'lorazepam',type:'started',date,author:'Test Reviewer 01'},entry=JSON.stringify(input);assert.throws(()=>M.addMark(store,input,{today:TODAY}),{message:'Off the Order Listing on Dec 6, 2026. Choose a later date.'});assert.equal(JSON.stringify(store),before);assert.equal(JSON.stringify(input),entry);}
 const added=mark(store,'2026-12-07');assert.equal(added.date,'2026-12-07');assert.equal(M.psychotropics(store,key(store)).rows[0].started,'2026-12-07');assert.equal(store.marks.length,2);
});

test('a hospital absence does not reject earlier Started dates or reset the existing course',()=>{
 const store=restarted(true),row=M.psychotropics(store,key(store)).rows[0];assert.equal(row.lastAbsentOrderDate,null);assert.equal(row.started,'2026-03-01');assert.doesNotThrow(()=>mark(store,'2026-12-06'));assert.equal(M.psychotropics(store,key(store)).rows[0].started,'2026-12-06');
});

test('legacy saved Started marks before a real gap still open, remain stored and stay ignored',()=>{
 const store=restarted();store.marks.push({id:'Test-legacy-Started-01',residentKey:key(store),drugKey:'lorazepam',type:'started',date:'2026-12-06',author:'Test Reviewer 01'});
 const opened=parseBuildingFile(JSON.stringify(store)),before=JSON.stringify(opened);assert.equal(M.psychotropics(opened,key(opened)).rows[0].started,null);assert.deepEqual(opened.marks,store.marks);assert.equal(JSON.stringify(opened),before);assert.deepEqual(M.withoutLegacyOrderHistory(opened).marks,store.marks);
});
