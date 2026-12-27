import assert from 'node:assert/strict';
import test from 'node:test';
import * as M from '../src/model.mjs';
import {parseBuildingFile} from '../src/persistence.mjs';

// Authored old V1 records reproduce stored 1.0.10 classification mistakes.
// No report file or original resident data is used.
function oldBuilding(){
  const store=M.createStore({facility:{id:'TEST-BUILDING',name:'Test Building 01'}});
  const key=M.residentKey(store.facility.id,'TESTRES01');
  store.residents[key]={key,pccId:'TESTRES01',name:'Test, Resident 01',longStay:true};
  store.coverage.behaviors=[{from:'2026-11-01',to:'2026-12-10'}];
  store.coverage.orders=[{from:'2026-12-10',to:'2026-12-10'}];
  store.behaviors=[
    {key:'test-behavior-1',residentKey:key,date:'2026-12-10',time:'09:00',behaviors:['Pacing'],interventions:[],documentedBy:'Test User'},
    {key:'test-behavior-2',residentKey:key,date:'2026-12-10',time:'17:00',behaviors:['No Behaviors Observed'],interventions:[{name:'Not Applicable',outcome:null}],documentedBy:'Test User'},
  ];
  return {store,key};
}
function oldOrder(store,key,orderText,drugName,extra={}){
  const row={residentKey:key,drugName,strength:'',frequency:'every shift',prn:false,psychotropicClass:'antipsychotic',
    orderText,revisionDate:'2026-11-01',snapshotDate:'2026-12-10',seenOn:['2026-12-10'],status:'Active',...extra};
  row.key=M.orderKey(row);store.orders.push(row);return row;
}
function monitoringRows(store,key){
  return [
    oldOrder(store,key,'Monitor for side effects of antipsychotic medication: sedation, tremors, EPS every shift','Monitor'),
    oldOrder(store,key,'Behavior monitoring for Seroquel use: document episodes of yelling every shift','Seroquel'),
    oldOrder(store,key,'AIMS assessment every 6 months related to Haldol use','Haldol'),
  ];
}
function dose(store,key,drugName='Seroquel'){
  store.coverage.prn=[{from:'2026-12-01',to:'2026-12-10'}];
  const row={key:'test-prn-1',residentKey:key,date:'2026-12-10',time:'12:00',drugName,psychotropicClass:'antipsychotic',outcome:'Effective'};
  store.prn.push(row);return row;
}
function withoutDerivedKeys(store){
  const copy=structuredClone(store);
  for(const row of [...copy.orders,...copy.prn])delete row.medicationKey;
  return copy;
}

test('old V1 monitoring rows stay stored but do not create psychotropic medications or GDR flags',()=>{
  const {store,key}=oldBuilding();monitoringRows(store,key);
  const before=structuredClone(store),opened=parseBuildingFile(JSON.stringify(store,null,2));
  const behaviorBefore=M.dashboard(opened),medications=M.psychotropics(opened);
  assert.equal(medications.rows.length,0);assert.equal(medications.needAction,0);assert.equal(medications.watch,0);
  assert.equal(opened.orders.length,3);
  assert.deepEqual(withoutDerivedKeys(opened),before);
  assert.deepEqual(M.dashboard(opened),behaviorBefore);
  assert.equal(behaviorBefore.behaviors,1);assert.equal(behaviorBefore.entries,2);
});

test('legacy named monitoring rows do not join a real printed 25 MG medication',()=>{
  const {store,key}=oldBuilding();monitoringRows(store,key);
  const actual=oldOrder(store,key,'QUEtiapine Fumarate Tablet 25 MG Give 1 tablet by mouth at bedtime','QUEtiapine',
    {strength:'25 MG',frequency:'at bedtime'});
  const opened=parseBuildingFile(JSON.stringify(store)),before=structuredClone(opened.orders),view=M.psychotropics(opened);
  assert.equal(view.rows.length,1);assert.equal(view.rows[0].drugName,'QUEtiapine');
  assert.equal(view.rows[0].history.length,1);assert.equal(view.rows[0].history[0].key,actual.key);
  assert.equal(view.rows[0].order,opened.orders[3]);assert.equal(view.rows[0].gdr,null);assert.ok(view.rows[0].flags.some(flag=>flag.type==='no-start-date'));
  assert.deepEqual(opened.orders,before);
});

test('eligibility uses printed full order text rather than saved drug name, strength or class',()=>{
  const {store,key}=oldBuilding();
  oldOrder(store,key,'Behavior monitoring for Seroquel use every shift','Quetiapine',{strength:'25 MG'});
  const actual=oldOrder(store,key,'QUEtiapine Fumarate Tablet 25 MG Give 1 tablet at bedtime','QUEtiapine',
    {strength:'',frequency:'at bedtime',revisionDate:'2026-12-01'});
  const opened=parseBuildingFile(JSON.stringify(store)),view=M.psychotropics(opened);
  assert.equal(view.rows.length,1);assert.equal(view.rows[0].order.key,actual.key);
  assert.equal(view.rows[0].history.length,1);
  assert.equal(opened.orders[0].strength,'25 MG','Bogus saved source metadata is retained, without making its row a medication.');
  assert.equal(opened.orders[1].strength,'','Reading a printed strength does not rewrite stored source fields.');
});

test('an optional stored category must be Pharmacy when present',()=>{
  for(const [category,eligible]of [[undefined,true],['Pharmacy',true],[' pharmacy ',true],['Other',false],['',false],[null,false]]){
    const {store,key}=oldBuilding();
    const extra=category===undefined?{}:{orderCategory:category};
    const row=oldOrder(store,key,'QUEtiapine Tablet 25 MG at bedtime','QUEtiapine',{strength:'25 MG',...extra});
    const before=structuredClone(row),view=M.psychotropics(store);
    assert.equal(view.rows.length,eligible?1:0,'Category '+String(category));
    assert.deepEqual(row,before);
  }
});

test('latest monitoring-only listing cannot keep an absent real medication active for PRN flags',()=>{
  const {store,key}=oldBuilding();
  store.coverage.orders.unshift({from:'2026-11-14',to:'2026-11-14'});
  oldOrder(store,key,'QUEtiapine Tablet 25 MG at bedtime','QUEtiapine',
    {strength:'25 MG',frequency:'at bedtime',snapshotDate:'2026-11-14',seenOn:['2026-11-14']});
  oldOrder(store,key,'Behavior monitoring for Seroquel use: document episodes of yelling every shift','Seroquel');
  dose(store,key);
  const opened=parseBuildingFile(JSON.stringify(store)),before=structuredClone(opened.orders),view=M.psychotropics(opened);
  assert.equal(view.rows.length,1);assert.equal(view.rows[0].order,null);assert.equal(view.rows[0].gdr,null);
  const flag=view.rows[0].flags.find(flag=>flag.type==='non-drug');
  assert.ok(flag);assert.equal(flag.tone,'grey');assert.equal(flag.counted,false);
  assert.equal(view.needAction,0);assert.equal(view.watch,0);
  assert.deepEqual(opened.orders,before);
});

test('a discontinued real medication stays closed despite an active legacy monitoring row',()=>{
  const {store,key}=oldBuilding();
  store.coverage.orders.unshift({from:'2026-11-14',to:'2026-11-14'});
  const text='Haloperidol Tablet 1 MG at bedtime';
  oldOrder(store,key,text,'Haloperidol',{strength:'1 MG',frequency:'at bedtime',snapshotDate:'2026-11-14',seenOn:['2026-11-14'],pccOrderId:'TESTORDER01'});
  oldOrder(store,key,text,'Haloperidol',{strength:'1 MG',frequency:'at bedtime',status:'Discontinued',pccOrderId:'TESTORDER01'});
  oldOrder(store,key,'AIMS assessment every 6 months related to Haldol use','Haldol');
  const opened=parseBuildingFile(JSON.stringify(store)),before=structuredClone(opened.orders);
  assert.equal(M.psychotropics(opened).rows.length,0);
  dose(opened,key,'Haldol');
  const view=M.psychotropics(opened),flag=view.rows[0].flags.find(flag=>flag.type==='non-drug');
  assert.equal(view.rows[0].order,null);assert.equal(view.rows[0].gdr,null);
  assert.ok(flag);assert.equal(flag.tone,'grey');assert.equal(flag.counted,false);
  assert.deepEqual(opened.orders,before);
});

test('legacy closed rows are ignored while eligible current source object identity stays intact',()=>{
  const {store,key}=oldBuilding();
  const text='QUEtiapine Tablet 25 MG at bedtime';
  oldOrder(store,key,text,'QUEtiapine',{strength:'25 MG',frequency:'at bedtime',pccOrderId:'TESTORDER01'});
  oldOrder(store,key,text,'QUEtiapine',{strength:'25 MG',frequency:'at bedtime',pccOrderId:'TESTORDER01',status:'Discontinued'});
  oldOrder(store,key,'Behavior monitoring for Seroquel use every shift','Seroquel');
  const opened=parseBuildingFile(JSON.stringify(store)),before=structuredClone(opened.orders),row=M.psychotropics(opened).rows[0];
  assert.equal(row.statusConflict,false);assert.ok(row.flags.length);assert.equal(row.history.length,1);assert.equal(row.flags[0].type,'no-start-date');
  assert.ok(row.flags.every(flag=>flag.tone==='grey'&&!flag.counted));
  assert.ok(row.history.every(order=>opened.orders.includes(order)));
  assert.equal(row.activeOrders[0],opened.orders[0]);
  assert.deepEqual(opened.orders,before);
});

test('a name-only PRN audit dose remains valid and countable without any eligible medication order',()=>{
  const {store,key}=oldBuilding();
  oldOrder(store,key,'Behavior monitoring for Seroquel use every shift','Seroquel');
  dose(store,key);
  const opened=parseBuildingFile(JSON.stringify(store)),view=M.psychotropics(opened),row=view.rows[0];
  assert.equal(view.rows.length,1);assert.equal(row.order,null);assert.equal(row.gdr,null);assert.equal(row.prnStarted,null);
  assert.equal(row.flags.length,1);assert.equal(row.flags[0].type,'non-drug');assert.equal(row.flags[0].count,1);
  assert.equal(row.flags[0].tone,'black');assert.equal(row.flags[0].counted,true);assert.equal(view.watch,1);
  assert.deepEqual(parseBuildingFile(JSON.stringify(opened)),opened);
});

test('nonmedication source rows still prove the resident appeared on an earlier listing',()=>{
  const {store,key}=oldBuilding();
  store.coverage.orders.unshift({from:'2026-11-14',to:'2026-11-14'});
  oldOrder(store,key,'Behavior monitoring for Seroquel use every shift','Seroquel',
    {snapshotDate:'2026-11-14',seenOn:['2026-11-14']});
  oldOrder(store,key,'Risperidone Tablet 0.25 MG twice daily','Risperidone',
    {strength:'0.25 MG',frequency:'twice daily',revisionDate:'2026-12-08'});
  const opened=parseBuildingFile(JSON.stringify(store)),row=M.psychotropics(opened).rows[0];
  assert.equal(row.drugName,'Risperidone');assert.equal(row.firstOrderDate,'2026-11-14');
  assert.equal(row.firstSeenDate,'2026-12-10');assert.equal(row.startedKnown,false);
  assert.equal(Object.hasOwn(row,'startedFromRevision'),false);assert.equal(row.started,null);assert.equal(row.lastAbsentOrderDate,'2026-11-14');
  assert.equal(opened.orders.length,2);
});
