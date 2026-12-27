import test from 'node:test';
import assert from 'node:assert/strict';
import * as M from '../src/model.mjs';

// Authored numbered Test records only. These reproduce the four supplied cases.
function building(count=2){
  const store=M.createStore({facility:{id:'TEST-BUILDING',name:'Test Building 01'}});
  for(let n=1;n<=count;n++){const pccId=`TESTRES${String(n).padStart(3,'0')}`,key=M.residentKey(store.facility.id,pccId);store.residents[key]={key,pccId,name:`Test, Resident ${String(n).padStart(3,'0')}`,unit:'Test Unit 01',room:String(100+n),longStay:true};}
  return store;
}
const resident=(store,n=1)=>Object.keys(store.residents)[n-1];
function behavior(store,date,options={}){const key=options.residentKey??resident(store),row={key:`test-observation-${store.behaviors.length+1}`,residentKey:key,date,time:'09:00',unit:store.residents[key].unit,room:store.residents[key].room,behaviors:['No Behaviors Observed'],interventions:[],documentedAt:`${date}T09:05`,documentedBy:'Test User',note:'',...options};store.behaviors.push(row);return row;}
function report(store,family,from,to,rows,keys=[resident(store)]){return {facility:store.facility,residents:keys.map(key=>store.residents[key]),[family]:rows,coverage:{[family]:[{from,to}]}};}
function order(store,date,options={}){return {key:'test-order',residentKey:resident(store),drugName:'Quetiapine',medicationKey:'quetiapine',strength:'25 mg',frequency:'daily',orderText:'Quetiapine 25 mg daily',orderCategory:'Pharmacy',status:'Active',psychotropicClass:'antipsychotic',prn:false,revisionDate:date,snapshotDate:date,seenOn:[date],...options};}
function snapshot(store,date,rows,keys=[resident(store)]){return M.mergeReports(store,report(store,'orders',date,date,rows,keys));}

test('corrected Behavior rerun replaces covered residents and removes every derived behavior signal',()=>{
  let store=building();store.coverage.behaviors=[{from:'2026-11-01',to:'2026-12-07'}];
  behavior(store,'2026-12-05',{behaviors:['Hitting Others'],interventions:[{name:'Redirect',outcome:'Worsened'}]});
  const before=JSON.stringify(store),replacement={...store.behaviors[0],key:'test-corrected-observation',behaviors:['No Behaviors Observed'],interventions:[]};
  store=M.mergeReports(store,report(store,'behaviors','2026-12-01','2026-12-14',[replacement]));
  assert.equal(store.behaviors.length,1);assert.equal(store.behaviors[0].key,replacement.key);
  assert.equal(M.sectionE(store,resident(store),'2026-12-07').rows.find(row=>row.code==='E0200A').support,0);
  assert.equal(M.dashboard(store,M.periodFor(store,'all')).towardOthers.value,0);
  assert.deepEqual(M.reviewFlags(store,resident(store),M.periodFor(store,'all')),[]);
  assert.equal(M.qualityMeasure(store).value,0);assert.ok(before.includes('Hitting Others'));
});

test('Behavior and PRN reruns replace listed residents while retaining omitted residents',()=>{
  let store=building();store.coverage.behaviors=[{from:'2026-11-30',to:'2026-12-14'}];
  const first=behavior(store,'2026-12-05',{behaviors:['Hitting Others']}),outside=behavior(store,'2026-11-30',{residentKey:resident(store,2),behaviors:['Pacing']}),second=behavior(store,'2026-12-05',{residentKey:resident(store,2),behaviors:['Pacing']});
  store.prn=[{key:'test-dose-1',residentKey:resident(store),date:'2026-12-05'},{key:'test-dose-2',residentKey:resident(store,2),date:'2026-12-05'},{key:'test-dose-3',residentKey:resident(store,2),date:'2026-11-30'}];
  store.coverage.prn=[{from:'2026-11-30',to:'2026-12-14'}];
  const replacement={...second,key:'test-corrected-2',behaviors:['No Behaviors Observed']};
  store=M.mergeReports(store,report(store,'behaviors','2026-12-01','2026-12-14',[replacement],[resident(store,2)]));
  assert.deepEqual(store.behaviors.map(row=>row.key),[first.key,outside.key,replacement.key]);
  store=M.mergeReports(store,report(store,'prn','2026-12-01','2026-12-14',[],[resident(store,2)]));
  assert.deepEqual(store.prn.map(row=>row.key),['test-dose-1','test-dose-3']);
});

test('printed Order Date sets only the PRN clock while absent Order Date preserves revision fallback',()=>{
  for(const [orderDate,days]of [['2026-11-01',40],[undefined,16]]){
    let store=building();store=snapshot(store,'2026-12-10',[order(store,'2026-12-10',{drugName:'Lorazepam',medicationKey:'lorazepam',orderText:'Lorazepam 0.5 mg PRN anxiety',strength:'0.5 mg',frequency:'PRN',psychotropicClass:'antianxiety',prn:true,revisionDate:'2026-11-25',...(orderDate?{orderDate}:{})})]);
    const row=M.psychotropics(store).rows[0];assert.equal(row.prnStarted,orderDate??'2026-11-25');assert.equal(row.flags.find(flag=>flag.type==='prn14').days,days);
    assert.equal(row.started,null);assert.equal(Object.hasOwn(row,'startedFromOrderDate'),false);
  }
});

test('Order Date provenance follows each dated snapshot across same-key and out-of-order imports',()=>{
  const prn=(store,date,orderDate)=>order(store,date,{drugName:'Lorazepam',medicationKey:'lorazepam',orderText:'Lorazepam 0.5 mg PRN anxiety',strength:'0.5 mg',frequency:'PRN',psychotropicClass:'antianxiety',prn:true,revisionDate:'2026-11-01',...(orderDate?{orderDate}:{})});
  for(const sequence of [[['2026-12-10','2026-11-01'],['2026-12-01','2026-10-01']],[['2026-12-01','2026-10-01'],['2026-12-10','2026-11-01']]]){
    let store=building();for(const [date,orderDate]of sequence)store=snapshot(store,date,[prn(store,date,orderDate)]);
    assert.equal(store.orders.length,1);assert.equal(store.orders[0].orderDate,'2026-11-01');assert.deepEqual(store.orders[0].orderDates,{'2026-12-01':'2026-10-01','2026-12-10':'2026-11-01'});
    let row=M.psychotropics(store).rows[0];assert.equal(row.started,null);assert.equal(row.prnStarted,'2026-11-01');assert.equal(row.flags.find(flag=>flag.type==='prn14').days,40);
    store=snapshot(store,'2026-12-15',[prn(store,'2026-12-15')]);row=M.psychotropics(store).rows[0];assert.equal(Object.hasOwn(store.orders[0],'orderDate'),false);assert.equal(store.orders[0].orderDates['2026-12-15'],null);assert.equal(row.prnStarted,'2026-11-01');assert.equal(row.started,null);
  }
});

test('an older same-key import cannot move the latest source snapshot behind its printed Order Date',async()=>{
  let store=building();store=snapshot(store,'2026-12-10',[order(store,'2026-12-10',{orderDate:'2026-12-01',revisionDate:'2026-01-01'})]);store=snapshot(store,'2026-11-10',[order(store,'2026-11-10',{revisionDate:'2026-01-01'})]);
  assert.equal(store.orders.length,1);assert.equal(store.orders[0].snapshotDate,'2026-12-10');assert.equal(store.orders[0].orderDate,'2026-12-01');assert.equal(M.psychotropics(store).rows[0].started,null,'A later dated order cannot establish a course start after its own earlier observed presence.');
  const {validateFile}=await import('../src/persistence.mjs');assert.doesNotThrow(()=>validateFile(store));
});

test('later printed Order Dates never supply a manual start across continuous or restarted courses',()=>{
  let store=building();store=snapshot(store,'2026-11-25',[order(store,'2026-11-25',{revisionDate:'2026-11-01'})]);
  assert.equal(M.psychotropics(store).rows[0].started,null);
  store=snapshot(store,'2026-12-10',[order(store,'2026-12-10',{revisionDate:'2026-11-01',orderDate:'2026-11-01'})]);
  assert.equal(M.psychotropics(store).rows[0].started,null);
  let restart=building();restart=snapshot(restart,'2026-01-15',[order(restart,'2026-01-15',{revisionDate:'2025-01-01',orderDate:'2025-01-01'})]);restart=snapshot(restart,'2026-04-15',[]);restart=snapshot(restart,'2026-12-10',[order(restart,'2026-12-10',{revisionDate:'2025-01-01',orderDate:'2026-09-01'})]);
  const current=M.psychotropics(restart).rows[0];assert.equal(current.started,null);assert.equal(current.gdr,null);assert.equal(current.lastAbsentOrderDate,'2026-04-15');assert.equal(restart.orders.length,1);assert.equal(restart.orders[0].orderDates['2026-01-15'],'2025-01-01');
});

test('a medication gap requires a new manual start and excludes old marks and cross-gap reductions',()=>{
  let store=building();store=snapshot(store,'2026-01-15',[order(store,'2026-01-15',{strength:'50 mg',orderText:'Quetiapine 50 mg daily',revisionDate:'2025-09-01'})]);
  M.addMark(store,{residentKey:resident(store),drugKey:'quetiapine',type:'gdr-attempt',date:'2026-03-01',author:'Test User'});
  store=snapshot(store,'2026-04-15',[]);
  store=snapshot(store,'2026-12-10',[order(store,'2026-12-10',{orderDate:'2026-09-01',revisionDate:'2026-11-25'})]);
  const row=M.psychotropics(store).rows[0];assert.equal(row.started,null);assert.equal(row.lastAbsentOrderDate,'2026-04-15');assert.equal(row.gdr,null);assert.equal(row.marks.length,1);assert.equal(row.history.length,2);assert.equal(row.flags.find(flag=>flag.type==='no-start-date').label,'No start date');
  M.addMark(store,{residentKey:resident(store),drugKey:'quetiapine',type:'started',date:'2026-09-01',author:'Test User'});
  M.addMark(store,{residentKey:resident(store),drugKey:'quetiapine',type:'gdr-attempt',date:'2026-10-01',author:'Test User'});
  const marked=M.psychotropics(store).rows[0];assert.equal(marked.gdr.index,0);assert.equal(marked.gdr.attemptNumber,2);assert.equal(marked.gdr.attempts.length,1);assert.equal(marked.gdr.due,'2027-08-31');
});

test('a drug on every resident listing stays on its prior course and partial other-resident listings create no gap',()=>{
  let store=building();store=snapshot(store,'2026-01-15',[order(store,'2026-01-15',{revisionDate:'2025-09-01'})]);
  store=snapshot(store,'2026-04-15',[order(store,'2026-04-15',{revisionDate:'2025-09-01'})]);
  store=snapshot(store,'2026-06-15',[],[resident(store,2)]);
  store=snapshot(store,'2026-12-10',[order(store,'2026-12-10',{revisionDate:'2025-09-01'})]);
  const row=M.psychotropics(store).rows[0];assert.equal(row.started,null);assert.equal(row.lastAbsentOrderDate,null);assert.equal(row.firstSeenDate,'2026-01-15');assert.equal(row.gdr,null);
});

test('condensed days keep exact entry, intervention and same-shift evidence with one log row per resident/day',()=>{
  const store=building();store.coverage.behaviors=[{from:'2026-01-01',to:'2026-12-31'}];store.coverage.prn=[{from:'2026-01-01',to:'2026-12-31'}];
  behavior(store,'2026-01-02',{time:'09:00',interventions:[{name:'Redirect',outcome:'Better'},{name:'Not Applicable',outcome:null}]});
  behavior(store,'2026-01-02',{time:'17:00',unit:'Test Unit 02',room:'202',interventions:[{name:'Not Applicable',outcome:null}]});
  const boundary=M.addDays('2026-12-31',-89);const full=behavior(store,boundary),old=behavior(store,M.addDays(boundary,-1));
  const period=M.periodFor(store,'all'),before=M.dashboard(store,period),stats=M.interventionStats(store,period),dose={residentKey:resident(store),date:'2026-01-02',time:'10:00',drugName:'Lorazepam',psychotropicClass:'antianxiety'};
  assert.equal(M.nonDrugFlag(store,dose),null);
  M.condenseNoBehaviorEntries(store);
  assert.deepEqual(M.dashboard(store,period),before);assert.deepEqual(M.interventionStats(store,period),stats);assert.equal(M.nonDrugFlag(store,dose),null);
  assert.equal(M.filterRows(store,period).filter(row=>row.date==='2026-01-02').length,1);
  assert.equal(M.filterRows(store,period,{unit:'Test Unit 01'}).reduce((sum,row)=>sum+M.behaviorEntryCount(row),0),3);
  assert.equal(M.filterRows(store,period,{unit:'Test Unit 02'}).reduce((sum,row)=>sum+M.behaviorEntryCount(row),0),1);
  assert.ok(store.behaviors.includes(full));assert.equal(store.behaviors.some(row=>row.key===old.key),false);assert.equal(store.behaviors.find(row=>row.date==='2026-01-02').count,2);
  const once=JSON.stringify(store);M.condenseNoBehaviorEntries(store);assert.equal(JSON.stringify(store),once,'Repeated saving does not inflate condensed counts or intervention details.');
});

test('condensing preserves intervention unit filters, worsening counts and review cutoffs within a quiet day',()=>{
  const store=building();store.coverage.behaviors=[{from:'2026-01-01',to:'2026-12-31'}];
  behavior(store,'2026-01-02',{time:'09:00',interventions:[{name:'Redirect',outcome:'Better'}]});
  behavior(store,'2026-01-02',{time:'17:00',unit:'Test Unit 02',room:'202',interventions:[{name:'Redirect',outcome:'Worsened'},{name:'Not Applicable',outcome:null}]});
  behavior(store,'2026-01-02',{time:'18:00',unit:'Test Unit 02',room:'202',interventions:[{name:'Resident Refused',outcome:null}]});
  M.appendReview(store,{residentKey:resident(store),author:'Test User',savedAt:'2026-01-02T12:00:00Z',reviewedThrough:'2026-01-02T12:00:00'});
  const period=M.periodFor(store,'all'),before=M.dashboard(store,period),outcomes=M.residentSummary(store,resident(store),period),flags=M.reviewFlags(store,resident(store),period);
  M.condenseNoBehaviorEntries(store);
  assert.deepEqual(M.dashboard(store,period),before);assert.deepEqual(M.reviewFlags(store,resident(store),period),flags);assert.equal(flags.includes('Worsened after intervention'),true);
  const after=M.residentSummary(store,resident(store),period);assert.equal(after.outcomes,outcomes.outcomes);assert.equal(after.better,outcomes.better);
  const first=M.filterRows(store,period,{unit:'Test Unit 01'})[0],second=M.filterRows(store,period,{unit:'Test Unit 02'})[0];
  assert.equal(M.realInterventions(first).length,1);assert.equal(M.realInterventions(first)[0].outcome,'Better');assert.equal(M.realInterventions(second).length,1);assert.equal(M.realInterventions(second)[0].outcome,'Worsened');
  assert.equal(second.excludedInterventions['Resident Refused'],1);assert.equal(M.filterRows(store,period,{worsened:true}).reduce((sum,row)=>sum+M.behaviorEntryCount(row),0),1);assert.equal(M.filterRows(store,period,{worsened:true,unit:'Test Unit 01'}).length,0);
});

test('condensed search preserves entry counts for intervention, outcome, placeholder, resident and location queries',()=>{
  const store=building();store.coverage.behaviors=[{from:'2026-01-01',to:'2026-12-31'}];
  behavior(store,'2026-01-02',{interventions:[{name:'Not Applicable',outcome:null}]});
  behavior(store,'2026-01-02',{time:'17:00',unit:'Test Unit 02',room:'202',interventions:[{name:'Redirect',outcome:'Worsened'}]});
  behavior(store,'2026-01-02',{time:'18:00',unit:'Test Unit 02',room:'202',interventions:[{name:'Not Applicable',outcome:null},{name:'No Interventions Attempted',outcome:null}]});
  behavior(store,'2026-01-02',{time:'19:00',unit:'Test Unit 02',room:'202'});
  const period=M.periodFor(store,'all'),queries=['Redirect','Worsened','Not Applicable','No Interventions','Test, Resident','Test Unit 01','202','No Behaviors'],counts=queries.map(search=>M.filterRows(store,period,{search}).length);
  M.condenseNoBehaviorEntries(store);
  assert.deepEqual(queries.map(search=>M.filterRows(store,period,{search}).reduce((sum,row)=>sum+M.behaviorEntryCount(row),0)),counts);
  assert.equal(M.filterRows(store,period,{search:'Redirect',unit:'Test Unit 01'}).length,0);assert.equal(M.filterRows(store,period,{search:'Redirect',unit:'Test Unit 02'}).reduce((sum,row)=>sum+M.behaviorEntryCount(row),0),1);
});

test('a corrected resident report removes only its own condensed entries inside its covered dates',()=>{
  let store=building();store.coverage.behaviors=[{from:'2026-01-01',to:'2026-12-31'}];behavior(store,'2026-01-02');behavior(store,'2026-01-02',{residentKey:resident(store,2)});M.condenseNoBehaviorEntries(store);
  const row={key:'test-corrected-old',residentKey:resident(store),date:'2026-01-02',time:'09:00',behaviors:['Hitting Others'],interventions:[]};
  store=M.mergeReports(store,report(store,'behaviors','2026-01-01','2026-01-03',[row]));
  assert.equal(store.behaviors.length,2);assert.equal(store.behaviors.find(item=>item.residentKey===resident(store)).condensed,undefined);assert.equal(store.behaviors.some(item=>item.residentKey===resident(store,2)&&item.condensed),true);
});

test('120 residents with twelve months of every-shift charting condense below30MB with identical dashboard, Section E and quality counts',()=>{
  const store=building(120),dates=M.dateRange('2026-01-01','2026-12-31');store.coverage.behaviors=[{from:dates[0],to:dates.at(-1)}];
  for(let n=1;n<=120;n++)for(const [index,date]of dates.entries())for(const [shift,time]of ['09:00','17:00','23:30'].entries())behavior(store,date,{residentKey:resident(store,n),time,behaviors:[index%29===0&&shift===1?'Hitting Others':'No Behaviors Observed'],interventions:[{name:'Not Applicable',outcome:null}]});
  const period=M.periodFor(store,'all'),before={dashboard:M.dashboard(store,period),quality:M.qualityMeasure(store),current:M.sectionE(store,resident(store),'2026-12-31'),old:M.sectionE(store,resident(store),'2026-01-07'),stats:M.interventionStats(store,period)};
  assert.ok(Buffer.byteLength(JSON.stringify(store))>30*1024*1024);
  M.condenseNoBehaviorEntries(store);
  assert.ok(Buffer.byteLength(JSON.stringify(store))<30*1024*1024);
  assert.deepEqual({dashboard:M.dashboard(store,period),quality:M.qualityMeasure(store),current:M.sectionE(store,resident(store),'2026-12-31'),old:M.sectionE(store,resident(store),'2026-01-07'),stats:M.interventionStats(store,period)},before);
  assert.equal(store.behaviors.reduce((sum,row)=>sum+M.behaviorEntryCount(row),0),120*365*3);
  assert.equal(store.behaviors.filter(row=>!row.condensed&&row.behaviors[0]==='No Behaviors Observed').every(row=>row.date>=M.addDays('2026-12-31',-89)),true);
});
