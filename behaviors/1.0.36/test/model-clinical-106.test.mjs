import assert from 'node:assert/strict';
import test from 'node:test';
import * as M from '../src/model.mjs';
import {createSample} from '../src/sample.mjs';

function store(){
  const s=M.createStore({facility:{id:'TEST-BUILDING',name:'Lodestone Commons'}});
  for(let n=1;n<=2;n++){
    const pccId=`TESTRES0${n}`,key=M.residentKey(s.facility.id,pccId);
    s.residents[key]={key,pccId,name:`Test, Resident 0${n}`,unit:`Unit ${n}`,room:`10${n}`,longStay:true};
  }
  s.coverage.behaviors=[{from:'2026-09-01',to:'2026-11-14'}];return s;
}
const key=(s,n=1)=>M.residentKey(s.facility.id,`TESTRES0${n}`);
function add(s,props={}){
  const row={key:`entry-${s.behaviors.length+1}`,residentKey:key(s),date:'2026-11-14',time:'12:00',behaviors:['Agitated'],interventions:[],...props};
  s.behaviors.push(row);return row;
}
function order(s,props={}){
  const row={residentKey:key(s),drugName:'Sertraline',strength:'50 mg',frequency:'daily',prn:false,revisionDate:'2024-01-01',status:'Active',psychotropicClass:'antidepressant',snapshotDate:'2026-11-14',seenOn:['2026-10-02','2026-11-14'],orderText:'Sertraline 50 mg daily',...props};
  row.key=M.orderKey(row);s.orders.push(row);s.coverage.orders=M.mergeCoverage(s.coverage.orders.concat(M.dateRange(row.snapshotDate,row.snapshotDate).map(date=>({from:date,to:date}))));return row;
}
function at(s,date){s.coverage.behaviors=[{from:'2026-01-01',to:date}];s.coverage.orders=[{from:date,to:date}];for(const row of s.orders){row.snapshotDate=date;row.seenOn=[...new Set([...row.seenOn,date])];}return M.psychotropics(s).rows.find(r=>r.drugName==='Sertraline');}

test('future and overlapping prior ARDs cannot generate E1100 even with complete reports',()=>{
  const s=store();add(s,{behaviors:['Pacing']});
  for(const prior of ['2026-11-08','2026-11-10','2026-11-14','2026-11-20']){
    const e=M.sectionE(s,key(s),'2026-11-14',prior);
    assert.equal(e.priorInvalid,true);assert.equal(e.priorBefore,'2026-11-08');assert.equal(e.priorComplete,false);
    assert.equal(e.change.value,'-');assert.deepEqual(e.change.up,[]);assert.deepEqual(e.change.down,[]);
    assert.equal(e.complete,true);assert.equal(e.rows.find(r=>r.code==='E0200C').support,1);
  }
  const adjacent=M.sectionE(s,key(s),'2026-11-14','2026-11-07');
  assert.equal(adjacent.priorInvalid,false);assert.equal(adjacent.priorComplete,true);assert.equal(adjacent.change.value,'Worse');
});

test('incomplete Section E coverage retains real ranges and blank codes without hiding observed agitation',()=>{
  const s=store();s.coverage.behaviors=[{from:'2026-09-01',to:'2026-11-10'},{from:'2026-11-12',to:'2026-11-14'}];add(s);
  const e=M.sectionE(s,key(s),'2026-11-16');
  assert.equal(e.complete,false);assert.deepEqual(e.missing,['2026-11-11','2026-11-15','2026-11-16']);
  assert.ok(e.rows.every(r=>r.support===null));assert.deepEqual(e.coverageRanges,s.coverage.behaviors);assert.equal(e.agitatedDays,1);
});

test('Agitated counts normally but never supplies Section E or the quality numerator',()=>{
  const s=store();for(const date of ['2026-11-09','2026-11-10','2026-11-12','2026-11-14'])add(s,{date});add(s,{time:'14:00'});
  const e=M.sectionE(s,key(s),'2026-11-14');assert.equal(M.sectionForBehavior('Agitated'),null);assert.equal(e.agitatedDays,4);
  assert.equal(e.rows.find(r=>r.code==='E0200C').support,0);assert.equal(M.qualityMeasure(s).value,0);
  assert.equal(M.dashboard(s).behaviors,5);assert.equal(M.filterRows(s).length,5);assert.equal(M.dailySeries(s).days.reduce((n,d)=>n+(d.value??0),0),5);
  assert.equal(M.residentSummary(s,key(s)).rows.length,5);assert.equal(M.weeklyTable(s).rows.find(r=>r.name==='Agitated').total,5);
  add(s,{behaviors:['Pacing']});assert.equal(M.sectionE(s,key(s),'2026-11-14').rows.find(r=>r.code==='E0200C').support,1);assert.equal(M.qualityMeasure(s).value,1);
});

test('a historic revision on the first resident listing stays unknown through repeated sightings',()=>{
  const s=store();order(s);const row=M.psychotropics(s).rows[0];
  assert.equal(row.startedKnown,false);assert.equal(row.started,null);assert.equal(row.firstOrderDate,'2026-10-02');assert.equal(row.firstOrderDate,'2026-10-02');
  assert.equal(row.history[0].revisionDate,'2024-01-01');assert.equal(row.gdr,null);assert.deepEqual(row.flags.map(f=>[f.label,f.tone,f.counted]),[['No start date','grey',false]]);
  assert.equal(M.psychotropics(s).needAction,0);assert.equal(M.psychotropics(s).watch,0);
});

test('listing appearances never supply a manual start and stay resident-scoped',()=>{
  const s=store();order(s,{drugName:'Test baseline medication',psychotropicClass:null,seenOn:['2026-01-01'],snapshotDate:'2026-01-01'});
  order(s,{seenOn:['2026-03-15','2026-11-14']});
  order(s,{residentKey:key(s,2),seenOn:['2026-11-14']});
  const view=M.psychotropics(s),known=view.rows.find(r=>r.residentKey===key(s)),baseline=view.rows.find(r=>r.residentKey===key(s,2));
  assert.equal(known.startedKnown,false);assert.equal(known.started,null);assert.equal(known.gdr,null);assert.equal(known.lastAbsentOrderDate,'2026-01-01');
  assert.equal(baseline.startedKnown,false);assert.equal(baseline.firstOrderDate,'2026-11-14');assert.equal(baseline.started,null);
});

test('attempted and contraindicated marks without Started never create an annual reminder',()=>{
  const s=store(),o=order(s);M.addMark(s,{residentKey:key(s),drugKey:M.drugKey(o),type:'gdr-attempt',date:'2025-11-14',author:'Test User'});
  for(const date of ['2026-11-14','2026-11-15']){const row=at(s,date);assert.equal(row.gdr,null);assert.equal(row.flags[0].label,'No start date');}
  M.addMark(s,{residentKey:key(s),drugKey:M.drugKey(o),type:'gdr-contraindicated',date:'2026-11-15',author:'Test User'});
  assert.throws(()=>M.addMark(s,{residentKey:key(s),drugKey:M.drugKey(o),type:'gdr-attempt',date:'2027-01-01',author:'Test User'},{today:'2026-12-14'}),{message:'Choose a date on or before today.'});
  const row=at(s,'2026-11-15');assert.equal(row.gdr,null);assert.equal(row.marks.length,2);assert.equal(row.flags[0].label,'No start date');
});

test('a source-dated reduction between imports retains Last change without creating GDR',()=>{
  const s=store();order(s,{snapshotDate:'2026-10-02',seenOn:['2026-10-02']});order(s,{strength:'25 mg',revisionDate:'2026-11-01',seenOn:['2026-11-14'],orderText:'Sertraline 25 mg daily'});
  const row=M.psychotropics(s).rows[0];assert.equal(row.startedKnown,false);assert.equal(row.lastChange.date,'2026-11-01');assert.equal(row.lastChange.reduction,true);assert.equal(row.lastChange.label,'50 mg to 25 mg');
  assert.equal(row.gdr,null);assert.equal(row.flags[0].label,'No start date');
});

test('undated reductions retain the Last change interval without supplying a GDR event',()=>{
  const s=store();order(s,{snapshotDate:'2026-10-02',seenOn:['2026-10-02'],revisionDate:'2024-01-01'});order(s,{strength:'25 mg',revisionDate:'2025-01-01',seenOn:['2026-11-14'],orderText:'Sertraline 25 mg daily'});
  const row=M.psychotropics(s).rows[0];assert.equal(row.lastChange.date,null);assert.equal(row.lastChange.label,'changed between Oct 2 and Nov 14');assert.equal(row.gdr,null);assert.equal(row.started,null);
});

test('a concurrent lower-strength order does not prove that the higher dose was reduced',()=>{
  const s=store();order(s);order(s,{strength:'25 mg',revisionDate:'2026-11-01',seenOn:['2026-11-14'],orderText:'Sertraline 25 mg daily'});
  const row=M.psychotropics(s).rows[0];assert.equal(row.activeOrders.length,2);assert.equal(row.lastChange.reduction,false);assert.equal(row.gdr,null);assert.equal(row.flags[0].label,'No start date');
});

test('first-year deadlines reserve both a separate quarter and a calendar month',()=>{
  for(const [started,due,end]of [['2026-01-02','2026-12-01','2027-01-01'],['2026-03-15','2026-12-31','2027-03-14'],['2026-07-10','2027-06-09','2027-07-09']]){
    const row=M.gdrWindow(started,due);assert.equal(row.due,due);assert.equal(row.to,end);assert.equal(row.attemptNumber,1);assert.equal(row.overdue,false);
    assert.equal(M.gdrWindow(started,M.addDays(due,1)).overdue,true);
  }
  const leap=M.gdrWindow('2024-02-29','2024-12-31');assert.equal(leap.to,'2025-02-27');assert.equal(leap.due,'2024-12-31');
});

test('first and second GDR requirements have independent flags and due boundaries',()=>{
  const s=store();order(s,{drugName:'Test baseline medication',psychotropicClass:null,seenOn:['2026-01-01'],snapshotDate:'2026-01-01'});
  const o=order(s,{seenOn:['2026-01-02','2026-12-02'],snapshotDate:'2026-12-02'});s.coverage.behaviors=[{from:'2026-01-01',to:'2026-12-02'}];
  M.addMark(s,{residentKey:key(s),drugKey:M.drugKey(o),type:'started',date:'2026-01-02',author:'Test User'});
  let row=M.psychotropics(s).rows[0];assert.equal(row.flags[0].label,'GDR 1 of 2 overdue since Dec 2');assert.equal(row.flags[0].tone,'wine');
  M.addMark(s,{residentKey:key(s),drugKey:M.drugKey(o),type:'gdr-attempt',date:'2026-09-01',author:'Test User'});
  row=M.psychotropics(s).rows[0];assert.equal(row.flags[0].label,'GDR 2 of 2 due by Jan 1, 2027');assert.equal(row.gdr.attemptNumber,2);
  M.addMark(s,{residentKey:key(s),drugKey:M.drugKey(o),type:'gdr-attempt',date:'2026-10-01',author:'Test User'});
  row=M.psychotropics(s).rows[0];assert.equal(row.gdr.met,true);assert.equal(row.flags.length,0);
});

test('first-year attempts and contraindications require separate quarters and a full calendar month',()=>{
  for(const attempts of [[{date:'2026-01-02'},{date:'2026-02-02'}],[{date:'2026-03-31'},{date:'2026-04-01'}]])assert.equal(M.gdrWindow('2026-01-02','2026-12-01',attempts).met,false);
  assert.equal(M.gdrWindow('2026-01-02','2026-12-01',[{date:'2026-03-31'},{date:'2026-04-30'}]).met,true);
  const c=M.gdrWindow('2026-01-02','2026-12-01',[],[{date:'2026-11-01'}]);assert.equal(c.met,false);assert.equal(c.contraindicated,true);assert.equal(c.attempts.length,0);assert.equal(c.attemptNumber,2);assert.equal(c.firstYearMarkCount,1);assert.equal(c.overdue,false);
});

test('PRN orders never get GDR flags; sleep PRNs keep duration while other PRNs keep non-drug checks',()=>{
  for(const [drugName,psychotropicClass]of [['Lorazepam','antianxiety'],['Quetiapine','antipsychotic'],['Zolpidem','hypnotic']]){
    const s=store(),o=order(s,{drugName,psychotropicClass,prn:true,orderText:`${drugName} 50 mg daily PRN`});
    s.prn.push({key:'dose-1',residentKey:key(s),date:'2026-11-14',time:'12:00',drugName,psychotropicClass});s.coverage.prn=[{from:'2026-11-14',to:'2026-11-14'}];
    M.addMark(s,{residentKey:key(s),drugKey:M.drugKey(o),type:'gdr-attempt',date:'2024-01-01',author:'Test User'});
    const row=M.psychotropics(s).rows[0];assert.equal(row.gdr,null);assert.deepEqual(row.flags.map(f=>f.type),psychotropicClass==='hypnotic'?['prn14']:['prn14','non-drug']);assert.equal(row.flags.some(f=>f.type==='gdr'),false);
  }
});

test('scheduled and PRN order dispositions pause only their own order-based flags',()=>{
  const s=store();order(s,{status:'On hold'});order(s,{prn:true,orderText:'Sertraline 50 mg daily PRN',status:'Active'});M.addMark(s,{residentKey:key(s),drugKey:'sertraline',type:'started',date:'2026-09-01',author:'Test User'});
  let row=M.psychotropics(s).rows[0];assert.equal(row.flags.find(f=>f.type==='gdr').tone,'grey');assert.equal(row.flags.find(f=>f.type==='gdr').counted,false);assert.equal(row.flags.find(f=>f.type==='prn14').tone,'wine');
  s.orders[0].status='Active';s.orders[1].status='On hold';row=M.psychotropics(s).rows[0];assert.equal(row.flags.find(f=>f.type==='gdr').tone,'black');assert.equal(row.flags.find(f=>f.type==='gdr').counted,true);assert.equal(row.flags.find(f=>f.type==='prn14').tone,'grey');
});

test('sample clinical fixes retain all general behavior counts and raw stored source dates',()=>{
  const s=createSample(),before=JSON.stringify(s),agitated=M.sectionE(s,Object.keys(s.residents)[6],'2026-11-14'),meds=M.psychotropics(s);
  assert.equal(agitated.agitatedDays,4);assert.equal(M.dashboard(s).behaviors,116);assert.equal(meds.rows.find(r=>r.residentKey===M.residentKey(s.facility.id,'TESTRES04')&&r.drugName==='Trazodone'&&!r.prn).flags[0].label,'GDR overdue since Jul 1, 2025');
  assert.equal(meds.rows.find(r=>r.drugName==='Sertraline').gdr.from,'2026-09-19');assert.equal(meds.rows.filter(r=>r.prn).some(r=>r.gdr!==null),false);assert.equal(JSON.stringify(s),before);
});

test('model-generated non-drug and unknown-change dates retain years outside the report year',()=>{
  const s=store();s.coverage.behaviors=[{from:'2025-11-14',to:'2026-11-14'}];s.coverage.prn=[{from:'2025-11-14',to:'2025-11-14'}];
  const flag=M.nonDrugFlag(s,{residentKey:key(s),drugName:'Lorazepam',psychotropicClass:'antianxiety',date:'2025-11-14',time:'12:00'});assert.equal(flag.label,'Nov 14, 2025, no intervention entry found on this shift');
  order(s,{snapshotDate:'2025-10-02',seenOn:['2025-10-02'],revisionDate:'2024-01-01'});order(s,{strength:'25 mg',seenOn:['2026-11-14'],revisionDate:'2024-02-01',orderText:'Sertraline 25 mg daily'});
  assert.equal(M.psychotropics(s).rows[0].lastChange.label,'changed between Oct 2, 2025 and Nov 14');
});

test('cross-year family coverage labels retain their year against the behavior reports',()=>{
  const s=store();s.coverage.orders=[{from:'2025-12-31',to:'2025-12-31'}];s.coverage.prn=[{from:'2026-01-01',to:'2026-01-01'}];
  assert.equal(M.coverageSummary(s).text,'Behaviors through Nov 14 \u00b7 Orders through Dec 31, 2025 \u00b7 PRN through Jan 1 \u00b7 Alerts not added');
});
