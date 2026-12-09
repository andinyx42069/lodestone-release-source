import assert from 'node:assert/strict';
import test from 'node:test';
import * as M from '../src/model.mjs';
import {validateFile,parseBuildingFile} from '../src/persistence.mjs';

function store(){
  const s=M.createStore({facility:{id:'TEST-BUILDING',name:'Lodestone Commons'}});
  for(let n=1;n<=2;n++){
    const pccId=`TESTRES0${n}`,key=M.residentKey(s.facility.id,pccId);
    s.residents[key]={key,pccId,name:`Test, Resident 0${n}`,unit:`Unit ${n}`,room:`${n}A-001`,longStay:false};
  }
  s.coverage.behaviors=[{from:'2026-11-01',to:'2026-11-14'}];
  return s;
}
const key=(s,n=1)=>M.residentKey(s.facility.id,`TESTRES0${n}`);
const period={from:'2026-11-08',to:'2026-11-14',days:M.dateRange('2026-11-08','2026-11-14')};
function add(s,props={}){
  const row={key:`entry-${s.behaviors.length+1}`,residentKey:key(s),date:'2026-11-14',time:'12:00',behaviors:['Pacing'],interventions:[{name:'Toilet',outcome:'Better'}],documentedBy:'Test User',...props};
  s.behaviors.push(row);return row;
}
function order(s,props={}){
  const row={residentKey:key(s),drugName:'Quetiapine',strength:'25 mg',frequency:'daily',prn:false,revisionDate:'2025-09-01',status:'Active',psychotropicClass:'antipsychotic',snapshotDate:'2026-11-14',seenOn:['2026-11-14'],orderText:'Quetiapine 25 mg daily',...props};
  row.key=M.orderKey(row);s.orders.push(row);s.coverage.orders=[{from:row.snapshotDate,to:row.snapshotDate}];return row;
}
function dose(s,date){
  s.prn.push({key:`dose-${s.prn.length+1}`,residentKey:key(s),date,time:'06:00',drugName:'Lorazepam',psychotropicClass:'antianxiety',outcome:'Effective'});
  s.coverage.prn=[{from:'2026-11-01',to:'2026-11-14'}];
}

test('no-intervention fact counts explicit charted entries once with behavior entries as denominator',()=>{
  const s=store();
  add(s,{interventions:[{name:'No Interventions Attempted'},{name:'No Interventions Attempted'}]});
  add(s,{behaviors:[M.NOT_BEHAVIORS[0]],interventions:[{name:'No Interventions Attempted'}]});
  add(s,{interventions:[]});add(s,{interventions:[{name:'Resident Refused'}]});
  add(s,{date:'2026-11-01',interventions:[{name:'No Interventions Attempted'}]});
  assert.deepEqual(M.dashboard(s,period).noIntervention,{count:1,total:3});
});

test('trend facts follow behavior, unit and resident filters through the prior equal-length period',()=>{
  const s=store();
  add(s,{date:'2026-11-08',behaviors:['Pacing','Hitting Others'],unit:'Unit 1'});
  add(s,{date:'2026-11-09',behaviors:['Pacing'],unit:'Unit 1'});
  add(s,{date:'2026-11-09',residentKey:key(s,2),behaviors:['Pacing','Wandering'],unit:'Unit 2'});
  add(s,{date:'2026-11-01',behaviors:['Pacing','Hitting Others','Wandering'],unit:'Unit 1'});
  add(s,{date:'2026-11-02',behaviors:['Pacing'],unit:'Unit 1'});
  add(s,{date:'2026-11-02',residentKey:key(s,2),behaviors:['Pacing'],unit:'Unit 2'});
  const all=M.dailySeries(s,period);
  assert.equal(all.priorBehaviors,5);assert.deepEqual(all.peakDay,{date:'2026-11-09',count:3});assert.equal(all.maxY,4);
  const filtered=M.dailySeries(s,period,{behavior:'Pacing',unit:'Unit 1',residentKey:key(s)});
  assert.equal(filtered.priorBehaviors,2);assert.deepEqual(filtered.peakDay,{date:'2026-11-08',count:1});assert.equal(filtered.maxY,2);
  assert.equal(filtered.days.reduce((sum,d)=>sum+(d.value??0),0),2);
  assert.equal(M.dailySeries(s,period,{unit:'Unit 2'}).priorBehaviors,1);
  const custom={from:'2026-11-10',to:'2026-11-14',days:M.dateRange('2026-11-10','2026-11-14')};
  assert.equal(M.dailySeries(s,custom).priorBehaviors,5);assert.equal(M.dailySeries(s,custom).peakDay,null);
});

test('unknown previous coverage stays unknown and chart maximum contains observed odd and even peaks',()=>{
  const s=store();
  for(let n=0;n<5;n++)add(s,{date:'2026-11-09'});
  for(let n=0;n<5;n++)add(s,{date:'2026-11-10'});
  s.coverage.behaviors=[{from:'2026-11-01',to:'2026-11-02'},{from:'2026-11-04',to:'2026-11-14'}];
  let view=M.dailySeries(s,period);assert.equal(view.priorBehaviors,null);assert.equal(view.maxY,6);assert.deepEqual(view.peakDay,{date:'2026-11-09',count:5});
  add(s,{date:'2026-11-09'});view=M.dailySeries(s,period);assert.equal(view.maxY,6);assert.deepEqual(view.peakDay,{date:'2026-11-09',count:6});
  add(s,{date:'2026-11-09'});assert.equal(M.dailySeries(s,period).maxY,8);
  s.behaviors=[];view=M.dailySeries(s,period);assert.equal(view.maxY,2);assert.equal(view.peakDay,null);
  s.coverage.behaviors=[];view=M.dailySeries(s);assert.deepEqual(view.days,[]);assert.equal(view.priorBehaviors,null);assert.equal(view.maxY,2);
});

test('baseline medication starts never become guessed historic GDR overdue dates',()=>{
  const s=store();order(s);
  const view=M.psychotropics(s),row=view.rows[0],flag=row.flags.find(f=>f.type==='gdr');
  assert.equal(row.started,null);assert.equal(row.startedKnown,false);assert.equal(row.startedBefore,'2026-11-14');
  assert.equal(row.gdr.unknown,true);assert.equal(row.gdr.due,null);assert.equal(row.gdr.overdue,false);
  assert.equal(flag.label,'Last GDR not known');assert.equal(flag.tone,'black');assert.equal(flag.counted,true);
  assert.equal(view.needAction,0);assert.equal(view.watch,1);
});

test('later first appearance anchors known start and first-year deadline with its year',()=>{
  const s=store();order(s,{drugName:'Test baseline medication',psychotropicClass:null,snapshotDate:'2026-08-31',seenOn:['2026-08-31']});
  order(s,{revisionDate:'2024-09-01',seenOn:['2026-09-01','2026-11-14']});
  const row=M.psychotropics(s).rows[0],flag=row.flags.find(f=>f.type==='gdr');
  assert.equal(row.started,'2026-09-01');assert.equal(row.startedKnown,true);assert.equal(row.gdr.to,'2027-08-31');assert.equal(row.gdr.due,'2027-06-30');assert.equal(row.gdr.overdue,false);
  assert.equal(flag.label,'GDR 1 of 2 due by Jun 30, 2027');assert.equal(flag.tone,'black');
  const old=store();order(old,{revisionDate:'2024-09-01'});
  assert.equal(M.psychotropics(old).rows[0].flags.find(f=>f.type==='gdr').label,'Last GDR not known');
});

test('unknown-start annual GDR is due through its event anniversary and uses real marks',()=>{
  const s=store();s.coverage.behaviors=[{from:'2026-08-01',to:'2026-08-31'}];const o=order(s,{snapshotDate:'2026-08-31',seenOn:['2026-08-31']});
  M.addMark(s,{residentKey:key(s),drugKey:M.drugKey(o),type:'gdr-attempt',date:'2025-08-31',author:'Test User'});
  let row=M.psychotropics(s).rows[0],flag=row.flags.find(f=>f.type==='gdr');assert.equal(row.gdr.due,'2026-08-31');assert.equal(flag.label,'GDR due by Aug 31');assert.equal(flag.tone,'black');
  s.coverage.behaviors[0].to='2026-09-01';s.coverage.orders=[{from:'2026-09-01',to:'2026-09-01'}];s.orders[0].snapshotDate='2026-09-01';s.orders[0].seenOn.push('2026-09-01');
  row=M.psychotropics(s).rows[0];flag=row.flags.find(f=>f.type==='gdr');assert.equal(row.gdr.overdue,true);assert.equal(row.gdr.overdueSince,'2026-09-01');assert.equal(flag.label,'GDR overdue since Aug 31');assert.equal(flag.tone,'wine');
  M.addMark(s,{residentKey:key(s),drugKey:M.drugKey(o),type:'gdr-contraindicated',date:'2026-09-01',author:'Test User'});
  row=M.psychotropics(s).rows[0];assert.equal(row.gdr.lastGdr.type,'gdr-contraindicated');assert.equal(row.gdr.attempts.length,1);assert.equal(row.gdr.due,'2027-09-01');assert.equal(row.flags.find(f=>f.type==='gdr').tone,'black');
});

test('Psychotropics action/watch totals count displayed flag rows and exclude paused grey rows',()=>{
  const s=store();order(s,{drugName:'Lorazepam',psychotropicClass:'antianxiety',prn:true,orderText:'Lorazepam 0.5 mg PRN',strength:'0.5 mg'});dose(s,'2026-11-05');dose(s,'2026-11-12');
  let view=M.psychotropics(s);assert.equal(view.rows.length,1);assert.equal(view.rows[0].flags.length,3);assert.equal(view.needAction,1);assert.equal(view.watch,2);assert.equal(view.rows[0].gdr,null);
  s.orders[0].status='On hold';view=M.psychotropics(s);assert.equal(view.needAction,0);assert.equal(view.watch,0);assert.ok(view.rows[0].flags.every(f=>f.tone==='grey'&&!f.counted));
  s.orders[0].status='Active';s.orders[0].snapshotDate='2026-10-02';s.orders[0].seenOn=['2026-10-02'];s.coverage.orders=[{from:'2026-10-02',to:'2026-10-02'}];
  view=M.psychotropics(s);assert.equal(view.stale,true);assert.equal(view.needAction,0);assert.equal(view.watch,0);
});

test('old V1 building files remain valid without review drafts and opening them does not add data',()=>{
  const s=store(),before=JSON.stringify(s);assert.equal(M.getReviewDraft(s,key(s)),null);assert.equal(M.validateStore(s),s);validateFile(s);
  assert.equal(JSON.stringify(s),before);assert.equal(Object.hasOwn(s,'reviewDrafts'),false);
});

test('drafts survive file serialization with whitespace, checked fields and progress intact',()=>{
  const s=store(),context='  Paste from PCC\nTest context  ',note='\nTest note\n';
  const input={context,note,investigated:{pain:true},carePlanKardex:true,refusalAgainstGoals:'yes',atBathing:'no',towardResident:'yes',completedQuestions:[true,false,false,false],openQuestion:1};
  const saved=M.setReviewDraft(s,key(s),input);input.completedQuestions[0]=false;saved.investigated.pain=false;
  let draft=M.getReviewDraft(s,key(s));assert.equal(draft.context,context);assert.equal(draft.note,note);assert.equal(draft.investigated.pain,true);assert.equal(Object.keys(draft.investigated).length,8);assert.deepEqual(draft.completedQuestions,[true,false,false,false]);
  M.setReviewDraft(s,key(s),{note:' updated ',investigated:{sleep:true},openQuestion:2});
  const reopened=parseBuildingFile(JSON.stringify(validateFile(s)));draft=M.getReviewDraft(reopened,key(s));
  assert.equal(draft.context,context);assert.equal(draft.note,' updated ');assert.equal(draft.investigated.pain,true);assert.equal(draft.investigated.sleep,true);assert.equal(draft.openQuestion,2);assert.equal(draft.towardResident,'yes');
});

test('draft removal is resident-scoped and helper results do not expose mutable saved objects',()=>{
  const s=store();M.setReviewDraft(s,key(s),{context:'Test context'});M.setReviewDraft(s,key(s,2),{note:'Test note'});
  const view=M.getReviewDraft(s,key(s));view.context='Changed outside';assert.equal(M.getReviewDraft(s,key(s)).context,'Test context');
  assert.equal(M.removeReviewDraft(s,key(s)),true);assert.equal(M.getReviewDraft(s,key(s)),null);assert.equal(M.removeReviewDraft(s,key(s)),false);assert.equal(M.getReviewDraft(s,key(s,2)).note,'Test note');validateFile(s);
});

test('invalid draft edits fail atomically and malformed loaded drafts cannot cross resident boundaries',()=>{
  const s=store();M.setReviewDraft(s,key(s),{context:'Test context'});const before=JSON.stringify(s);
  for(const bad of [{openQuestion:4},{completedQuestions:[true,false,false]},{investigated:{pain:'yes'}},{carePlanKardex:'yes'},{context:3},{note:'x'.repeat(100001)},{towardResident:'maybe'}]){
    assert.throws(()=>M.setReviewDraft(s,key(s),bad));assert.equal(JSON.stringify(s),before);
  }
  assert.throws(()=>M.setReviewDraft(s,'OTHER-BUILDING::TESTRES01',{note:'Test note'}));assert.equal(JSON.stringify(s),before);
  const mutations=[x=>x.reviewDrafts=[],x=>x.reviewDrafts[key(x)].openQuestion=-1,x=>x.reviewDrafts[key(x)].completedQuestions=[false,false,false,1],x=>delete x.reviewDrafts[key(x)].investigated.pain,x=>x.reviewDrafts['OTHER-BUILDING::TESTRES01']=x.reviewDrafts[key(x)]];
  for(const mutate of mutations){const invalid=JSON.parse(before);mutate(invalid);assert.throws(()=>validateFile(invalid));}
});
