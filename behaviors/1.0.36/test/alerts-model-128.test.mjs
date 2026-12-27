import test from 'node:test';
import assert from 'node:assert/strict';
import * as M from '../src/model.mjs';
import {validateFile,parseBuildingFile,createFileSession} from '../src/persistence.mjs';

const clone=value=>JSON.parse(JSON.stringify(value));
const stamp=(date='2026-11-14',time='09:00:00')=>`${date}T${time}`;
function fixture(){
  const store=M.createStore({facility:{id:'pcc:TEST-BUILDING',name:'Lodestone Commons'}}),key=M.residentKey(store.facility.id,'TESTRES01'),other=M.residentKey(store.facility.id,'TESTRES02');
  for(const [residentKey,id,name]of [[key,'TESTRES01','Test, Resident 01'],[other,'TESTRES02','Test, Resident 02']])store.residents[residentKey]={key:residentKey,pccId:id,name,unit:'Test Unit A',room:'101',longStay:false};
  store.coverage.behaviors=[{from:'2026-11-01',to:'2026-11-14'}];
  store.coverage.alerts=[{from:'2026-11-01',to:'2026-11-14'}];
  return {store,key,other};
}
function behavior(key,extra={}){return {key:'Test behavior 1',residentKey:key,date:'2026-11-14',time:'09:00',unit:'Test Unit A',room:'101',behaviors:['Hitting Others'],interventions:[{name:'Redirect and Reapproach',outcome:'Same'}],...extra};}
function alert(key,extra={}){
  const row={residentKey:key,date:'2026-11-14',time:'09:00',effectiveAt:stamp(),createdAt:stamp('2026-11-14','09:00:10'),createdBy:'Test User',category:'Test behavior',description:'Test nursing alert',followUpQuestion:'Test follow-up question',responsePickList:['Hitting Others'],actions:[],actionedBy:'',actionedAt:'',clearedBy:'',clearedAt:'',...extra};
  row.key=M.alertKey(row);return row;
}
const pn=(text='Test follow-up note.')=>({code:'PN',name:'Progress Note',text});
const add=(store,...rows)=>{store.alerts.push(...rows);return store;};

test('V2 stores start with explicit empty alert facts and implicit Nursing defaults',()=>{
  const {store,key}=fixture();assert.equal(store.version,2);assert.deepEqual(store.alerts,[]);assert.deepEqual(store.settings.alertRoles,{});assert.equal(M.alertRole(store,'Test new description'),'nursing');assert.equal(validateFile(store),store);
  const before=JSON.stringify(store);assert.equal(M.alertRole(store,'constructor'),'nursing');assert.equal(JSON.stringify(store),before);assert.deepEqual(M.followUpForEntries(store,behavior(key)).gaps.map(g=>g.type),['no-alert']);
});

test('V1 migration copies the full working file, preserving drafts, marks and unknown user metadata without a write',()=>{
  const {store,key}=fixture();store.settings.userName='Test User';store.extra={test:'Retained custom metadata'};M.setReviewDraft(store,key,{context:'Test unfinished work',otherCause:'Test short note',investigated:{other:true}});
  store.marks=[{id:'Test mark 1',residentKey:key,drugKey:'sertraline',type:'started',date:'2026-11-01',author:'Test User'}];
  store.version=1;delete store.alerts;delete store.coverage.alerts;delete store.settings.alertRoles;
  const before=JSON.stringify(store),migrated=validateFile(store);assert.notEqual(migrated,store);assert.equal(JSON.stringify(store),before);assert.equal(migrated.version,2);assert.deepEqual(migrated.alerts,[]);assert.deepEqual(migrated.coverage.alerts,[]);assert.deepEqual(migrated.settings.alertRoles,{});
  const inverse=clone(migrated);inverse.version=1;delete inverse.alerts;delete inverse.coverage.alerts;delete inverse.settings.alertRoles;assert.deepEqual(inverse,store);assert.deepEqual(parseBuildingFile(before),migrated);
});

test('opening a V1 native file preserves original bytes, clean state and no native writes until an intentional save',async()=>{
  const {store}=fixture();store.version=1;delete store.alerts;delete store.coverage.alerts;delete store.settings.alertRoles;
  const text=JSON.stringify(store)+'\n';let writes=0,current=store;
  const handle={name:'Lodestone Commons.json',getFile:async()=>({size:Buffer.byteLength(text),text:async()=>text,arrayBuffer:async()=>new TextEncoder().encode(text).buffer}),createWritable:async()=>{writes++;throw new Error('Unexpected write');}};
  const original={window:globalThis.window,navigator:globalThis.navigator,indexedDB:globalThis.indexedDB};
  Object.defineProperty(globalThis,'window',{configurable:true,value:{showOpenFilePicker:async()=>[handle]}});Object.defineProperty(globalThis,'navigator',{configurable:true,value:{}});Object.defineProperty(globalThis,'indexedDB',{configurable:true,value:undefined});
  const session=createFileSession({getStore:()=>current});
  try{current=await session.open();assert.equal(current.version,2);assert.deepEqual(current.alerts,[]);assert.equal(session.state.dirty,false);assert.equal(writes,0);assert.equal((await handle.getFile()).size,Buffer.byteLength(text));}
  finally{await session.close();for(const [name,value]of Object.entries(original))Object.defineProperty(globalThis,name,{configurable:true,value});}
});

test('same resident and minute joins while seconds, other minutes, dates and residents do not alias',()=>{
  const {store,key,other}=fixture(),entry=behavior(key);store.behaviors=[entry];
  add(store,alert(key,{effectiveAt:stamp('2026-11-14','09:00:59')}),alert(key,{time:'09:01',effectiveAt:stamp('2026-11-14','09:01:00')}),alert(other),alert(key,{date:'2026-11-13',effectiveAt:stamp('2026-11-13')}));
  const result=M.followUpForEntries(store,entry);assert.equal(result.nursing.alerts.length,1);assert.equal(result.nursing.alerts[0].effectiveAt,stamp('2026-11-14','09:00:59'));assert.equal(result.nursing.status,'not-cleared');
});

test('a later-day note stays with its own alert and leaves its sibling open',()=>{
  const {store,key}=fixture(),entry=behavior(key);add(store,alert(key,{clearedAt:stamp('2026-11-15','10:22:00'),actions:[pn(),{code:'F',name:'Focus',text:'Test focus action'}],actionedAt:stamp('2026-11-15','10:20:00'),actionedBy:'Test User'}),alert(key,{description:'Test second nursing alert',createdAt:stamp('2026-11-14','09:00:20')}));
  const result=M.followUpForEntries(store,entry);assert.equal(result.nursing.status,'not-cleared');assert.equal(result.nursing.alerts.length,2);assert.equal(result.nursing.notes.length,1);assert.equal(result.nursing.notes[0].at,stamp('2026-11-15','10:20:00'));assert.equal(result.nursing.notes[0].by,'Test User');assert.equal(result.nursing.otherActions[0].name,'Focus');assert.equal(result.hasGap,true);assert.deepEqual(result.gaps[0].alerts,[store.alerts[1]]);
});

test('different roles in one episode are independent and keep No note versus Not cleared facts',()=>{
  const {store,key}=fixture(),entry=behavior(key);add(store,alert(key,{clearedAt:stamp('2026-11-14','09:52:00'),clearedBy:'Test User'}),alert(key,{description:'Test social-work alert'}));M.setAlertRole(store,'Test social-work alert','social-work');
  const result=M.followUpForEntries(store,entry);assert.equal(result.nursing.status,'no-note');assert.equal(result.socialWork.status,'not-cleared');assert.deepEqual(result.gaps.map(g=>[g.type,g.role]),[['no-note','nursing'],['not-cleared','social-work']]);assert.equal(result.gaps[0].alerts[0].clearedBy,'Test User');assert.equal(result.hasGap,true);
});

test('a completed sibling preserves both kinds of open work in its own role',()=>{
  const {store,key}=fixture(),entry=behavior(key);add(store,alert(key,{clearedAt:stamp('2026-11-14','09:52:00')}),alert(key,{description:'Test another nursing alert'}));assert.equal(M.followUpForEntries(store,entry).nursing.status,'not-cleared');
  store.alerts=[...store.alerts,alert(key,{description:'Test noted alert',clearedAt:stamp(),actions:[pn()]})];assert.equal(M.followUpForEntries(store,entry).nursing.status,'not-cleared');assert.equal(M.followUpForEntries(store,entry).hasGap,true);assert.deepEqual(M.followUpForEntries(store,entry).gaps.map(g=>[g.type,g.alerts.length]),[['no-note',1],['not-cleared',1]]);
});

test('unrecognized/raw actions and a blank PN body cannot falsely complete an episode',()=>{
  const {store,key}=fixture(),entry=behavior(key);add(store,alert(key,{actions:[{code:'',name:'',text:'',raw:'Test unrecognized action PN wording'},{code:'PN',name:'Progress Note',text:' '}],clearedAt:stamp('2026-11-14','09:52:00')}));
  const result=M.followUpForEntries(store,entry);assert.equal(result.nursing.status,'no-note');assert.equal(result.nursing.notes.length,0);assert.equal(result.nursing.otherActions.length,2);
});

test('No alert needs a flagged entry, known exact minute and coverage; nonignored matching alerts supply their own role statuses',()=>{
  const {store,key}=fixture();
  const directed=behavior(key),worse=behavior(key,{behaviors:['Pacing'],interventions:[{name:'Redirect and Reapproach',outcome:'Worsened'}]}),noIntervention=behavior(key,{behaviors:['Pacing'],interventions:[{name:'No Interventions Attempted',outcome:null}]});
  for(const entry of [directed,worse,noIntervention])assert.deepEqual(M.followUpForEntries(store,entry).gaps.map(g=>g.type),['no-alert']);
  for(const entry of [behavior(key,{behaviors:['Pacing']}),behavior(key,{time:''})])assert.equal(M.followUpForEntries(store,entry).hasGap,false);
  store.coverage.alerts=[];assert.equal(M.followUpForEntries(store,directed).hasGap,false);assert.equal(M.followUpForEntries(store,directed).alertsCovered,false);
});

test('alerts outside date coverage and alerts unmatched to an underlying entry are hidden',()=>{
  const {store,key}=fixture();add(store,alert(key));store.coverage.alerts=[];let result=M.followUpForEntries(store,behavior(key));assert.equal(result.nursing,null);assert.equal(result.hasGap,false);
  store.coverage.alerts=[{from:'2026-11-01',to:'2026-11-14'}];result=M.followUpForEntries(store,behavior(key,{time:'10:00',behaviors:['Pacing']}));assert.equal(result.nursing,null);assert.equal(result.hasGap,false);
});

test('changing and saving a description role updates status immediately; Ignore does not count as a matched alert',()=>{
  const {store,key}=fixture();add(store,alert(key));const entry=behavior(key),before=JSON.stringify(store.alerts);assert.deepEqual(M.alertDescriptions(store),['Test nursing alert']);
  M.setAlertRole(store,'Test nursing alert','social-work');assert.equal(M.followUpForEntries(store,entry).nursing,null);assert.equal(M.followUpForEntries(store,entry).socialWork.status,'not-cleared');
  const reopened=parseBuildingFile(JSON.stringify(store));assert.equal(M.alertRole(reopened,'Test nursing alert'),'social-work');M.setAlertRole(reopened,'Test nursing alert','ignore');assert.equal(M.followUpForEntries(reopened,entry).socialWork,null);assert.deepEqual(M.followUpForEntries(reopened,entry).gaps.map(g=>g.type),['no-alert']);assert.equal(JSON.stringify(store.alerts),before);
  const unchanged=JSON.stringify(store);assert.throws(()=>M.setAlertRole(store,'Test nursing alert','invalid'));assert.throws(()=>M.setAlertRole(store,'Test absent description','nursing'));assert.equal(JSON.stringify(store),unchanged);
});

test('an updated report replaces exactly its alert identity and preserves unrelated alerts, role settings and source metadata',()=>{
  const {store,key}=fixture(),first=alert(key),other=alert(key,{description:'Test other alert',createdAt:stamp('2026-11-14','09:00:20')});
  const batch=rows=>({facility:store.facility,residents:[],alerts:rows,coverage:{alerts:[{from:'2026-11-01',to:'2026-11-14'}]}});
  let next=M.mergeReports(store,batch([first,other]));M.setAlertRole(next,'Test other alert','social-work');const saved=JSON.stringify(next);
  next=M.mergeReports(next,batch([{...first,actions:[pn('Test later note.')],actionedAt:stamp('2026-11-14','10:00:00'),clearedAt:stamp('2026-11-14','10:00:00')}]))
  assert.equal(next.alerts.length,2);assert.equal(next.alerts.find(a=>a.key===first.key).actions[0].text,'Test later note.');assert.deepEqual(next.alerts.find(a=>a.key===other.key),other);assert.equal(next.settings.alertRoles['Test other alert'],'social-work');assert.notEqual(JSON.stringify(next),saved);assert.equal(M.followUpForEntries(next,behavior(key)).nursing.status,'done');validateFile(next);
});

test('description, created second and effective second distinguish identities without delimiter collisions',()=>{
  const {store,key}=fixture();const entries=[alert(key),alert(key,{description:'Test nursing alert|Test punctuation'}),alert(key,{createdAt:stamp('2026-11-14','09:00:11')}),alert(key,{effectiveAt:stamp('2026-11-14','09:00:01')})];
  const next=M.mergeReports(store,{alerts:entries,coverage:{alerts:store.coverage.alerts}});assert.equal(next.alerts.length,4);assert.equal(new Set(next.alerts.map(a=>a.key)).size,4);validateFile(next);
});

test('PRN lines use psychotropic doses in the existing midnight-spanning resident shift, independent of alert coverage',()=>{
  const {store,key,other}=fixture();store.coverage.alerts=[];store.prn=[
    {key:'Test dose 1',residentKey:key,date:'2026-11-14',time:'00:30',drugName:'Lorazepam',medicationKey:'lorazepam',psychotropicClass:'antianxiety',outcome:'Ineffective'},
    {key:'Test dose 2',residentKey:key,date:'2026-11-13',time:'23:40',drugName:'Quetiapine',medicationKey:'quetiapine',psychotropicClass:'antipsychotic',outcome:'Effective'},
    {key:'Test dose 3',residentKey:key,date:'2026-11-13',time:'23:40',drugName:'Acetaminophen',medicationKey:'acetaminophen',psychotropicClass:null,outcome:'Effective'},
    {key:'Test dose 4',residentKey:other,date:'2026-11-13',time:'23:40',drugName:'Lorazepam',medicationKey:'lorazepam',psychotropicClass:'antianxiety',outcome:'Unknown'},
    {key:'Test dose 5',residentKey:key,date:'2026-11-14',time:'08:00',drugName:'Lorazepam',medicationKey:'lorazepam',psychotropicClass:'antianxiety',outcome:'Unknown'}];
  const result=M.followUpForEntries(store,behavior(key,{date:'2026-11-13',time:'23:10'}));assert.deepEqual(result.prn.map(d=>d.key),['Test dose 2','Test dose 1']);assert.equal(result.prn[1].outcome,'Ineffective');assert.equal(result.hasGap,false);assert.equal(result.nursing,null);
});

test('each episode keeps its own PN status when several entry times are displayed together',()=>{
  const {store,key}=fixture();add(store,alert(key,{clearedAt:stamp(),actions:[pn()]}),alert(key,{time:'10:00',effectiveAt:stamp('2026-11-14','10:00:00'),createdAt:stamp('2026-11-14','10:00:10'),clearedAt:stamp('2026-11-14','10:10:00')}));
  const result=M.followUpForEntries(store,[behavior(key),behavior(key,{key:'Test behavior 2',time:'10:00'})]);assert.equal(result.nursing.notes.length,1);assert.equal(result.nursing.episodes.length,2);assert.equal(result.nursing.status,'no-note');assert.deepEqual(result.gaps.map(g=>g.type),['no-note']);assert.equal(result.gaps[0].episodes[0].time,'10:00');
});

test('newly condensed days retain every known minute, preserve counts, and link only matching alert episodes',()=>{
  const {store,key}=fixture();store.coverage.behaviors=[{from:'2026-08-01',to:'2026-11-14'}];store.coverage.alerts=[{from:'2026-08-01',to:'2026-08-01'}];store.behaviors=[behavior(key,{key:'Test quiet 1',date:'2026-08-01',time:'09:00',behaviors:['No Behaviors Observed'],interventions:[]}),behavior(key,{key:'Test quiet 2',date:'2026-08-01',time:'10:00',behaviors:['No Behaviors Observed'],interventions:[{name:'No Interventions Attempted',outcome:null}]})];
  add(store,alert(key,{date:'2026-08-01',effectiveAt:stamp('2026-08-01'),createdAt:stamp('2026-08-01','09:00:10'),actions:[pn()]}),alert(key,{date:'2026-08-01',time:'11:00',effectiveAt:stamp('2026-08-01','11:00:00'),createdAt:stamp('2026-08-01','11:00:10')}));
  M.condenseNoBehaviorEntries(store);assert.equal(store.behaviors.length,1);assert.equal(store.behaviors[0].count,2);assert.deepEqual(store.behaviors[0].entryTimes.map(t=>t.time),['09:00','10:00']);const result=M.followUpForEntries(store,store.behaviors[0]);assert.equal(result.nursing.notes.length,1);assert.equal(result.nursing.alerts.length,1);assert.equal(result.unknownEntryCount,0);assert.equal(result.knownEntryMinutes.length,2);validateFile(store);
  const before=JSON.stringify(store.behaviors);M.condenseNoBehaviorEntries(store);assert.equal(JSON.stringify(store.behaviors),before);
});

test('legacy condensed unknown minutes never invent matches, No alert gaps or complete knowledge',()=>{
  const {store,key}=fixture(),row={key:'Test legacy condensed',residentKey:key,date:'2026-11-14',unit:'Test Unit A',room:'101',count:3,condensed:true,interventionDetails:[{time:'10:00',interventions:[{name:'Redirect and Reapproach',outcome:'Worsened'}]}]};store.behaviors=[row];add(store,alert(key,{actions:[pn()]}));
  const result=M.followUpForEntries(store,row);assert.equal(result.nursing,null);assert.equal(result.unknownEntryCount,2);assert.equal(result.knownEntryMinutes.length,1);assert.deepEqual(result.gaps.map(g=>g.type),['no-alert']);assert.equal(result.gaps[0].episodes[0].time,'10:00');
  const lost={...row,interventionDetails:[{time:'',interventions:[{name:'Redirect and Reapproach',outcome:'Worsened'}]}]};assert.equal(M.followUpForEntries(store,lost).hasGap,false);assert.equal(M.followUpForEntries(store,lost).unknownEntryCount,3);
});

test('No follow-up filter composes with period, unit, search and existing behavior filters',()=>{
  const {store,key,other}=fixture();store.behaviors=[behavior(key),behavior(key,{key:'Test behavior 2',time:'10:00',unit:'Test Unit B'}),behavior(other,{key:'Test behavior 3',time:'11:00'})];add(store,alert(key,{clearedAt:stamp(),actions:[pn()]}));
  assert.deepEqual(M.filterRows(store,M.periodFor(store,'30'),{noFollowUp:true}).map(r=>r.key),['Test behavior 3','Test behavior 2']);assert.deepEqual(M.filterRows(store,M.periodFor(store,'30'),{noFollowUp:true,unit:'Test Unit B'}).map(r=>r.key),['Test behavior 2']);assert.deepEqual(M.filterRows(store,M.periodFor(store,'30'),{noFollowUp:true,search:'TESTRES02'}).map(r=>r.key),['Test behavior 3']);
  store.coverage.alerts=[];assert.deepEqual(M.filterRows(store,M.periodFor(store,'30'),{noFollowUp:true}),[]);
});

test('alert validation rejects malformed timestamps, identities, actions, roles and duplicate rows without mutation',()=>{
  const {store,key}=fixture();add(store,alert(key));validateFile(store);
  for(const change of [s=>{s.alerts[0].effectiveAt+='Z';},s=>{s.alerts[0].date='2026-11-13';},s=>{s.alerts[0].time='09:01';},s=>{s.alerts[0].createdAt='2026-02-30T09:00:00';},s=>{s.alerts[0].actionedAt='2026-11-14T29:00:00';},s=>{s.alerts[0].key='Test wrong key';},s=>{s.alerts[0].actions[0]={code:'PN',name:'Progress Note',text:null};},s=>{s.alerts[0].responsePickList=[null];},s=>{s.settings.alertRoles['Test nursing alert']='invalid';},s=>{s.alerts.push(clone(s.alerts[0]));},s=>{s.coverage.alerts=[{from:'2026-11-14',to:'2026-11-01'}];}]){
    const bad=clone(store);change(bad);const before=JSON.stringify(bad);assert.throws(()=>validateFile(bad));assert.equal(JSON.stringify(bad),before);
  }
});

test('adding alerts and changing their roles leaves Residents to review and manual medication facts unchanged',()=>{
  const {store,key}=fixture();store.behaviors=[behavior(key)];const before=M.residentReviewList(store),meds=M.psychotropics(store);add(store,alert(key));M.setAlertRole(store,'Test nursing alert','ignore');assert.deepEqual(M.residentReviewList(store),before);assert.deepEqual(M.psychotropics(store),meds);
});

test('reserved-looking source descriptions save as safe own role keys while reserved properties elsewhere still reject',()=>{
  const {store,key}=fixture(),prototype=Object.getPrototypeOf(store.settings.alertRoles);
  for(const description of ['__proto__','constructor','prototype']){add(store,alert(key,{description}));M.setAlertRole(store,description,'social-work');assert.equal(M.alertRole(store,description),'social-work');assert.equal(Object.hasOwn(store.settings.alertRoles,description),true);}
  assert.equal(Object.getPrototypeOf(store.settings.alertRoles),prototype);assert.equal(Object.prototype.testPolluted,undefined);
  const reopened=parseBuildingFile(JSON.stringify(store));for(const description of ['__proto__','constructor','prototype'])assert.equal(M.alertRole(reopened,description),'social-work');assert.equal(Object.getPrototypeOf(reopened.settings.alertRoles),Object.prototype);
  for(const description of ['__proto__','constructor','prototype']){const bad=clone(store);bad.extra=JSON.parse(`{"${description}":"Test unsupported"}`);assert.throws(()=>validateFile(bad),/unsupported property/);}
  const nested=clone(store);Object.defineProperty(nested.settings.alertRoles,'Test nested role',{value:JSON.parse('{"__proto__":"Test unsupported"}'),enumerable:true});assert.throws(()=>validateFile(nested),/unsupported property/);
});

test('mixed legacy and new condensed entries preserve independently known legacy intervention minutes',()=>{
  const {store,key}=fixture();store.coverage.behaviors=[{from:'2026-08-01',to:'2026-11-14'}];store.coverage.alerts=[{from:'2026-08-01',to:'2026-08-01'}];
  store.behaviors=[{key:'Test legacy day',residentKey:key,date:'2026-08-01',unit:'Test Unit A',room:'101',condensed:true,count:3,interventionDetails:[{time:'09:00',interventions:[{name:'Redirect and Reapproach',outcome:'Same'}]}]},behavior(key,{key:'Test new quiet entry',date:'2026-08-01',time:'10:00',behaviors:['No Behaviors Observed'],interventions:[]})];
  add(store,alert(key,{date:'2026-08-01',effectiveAt:stamp('2026-08-01'),createdAt:stamp('2026-08-01','09:00:10'),actions:[pn()]}),alert(key,{date:'2026-08-01',time:'10:00',effectiveAt:stamp('2026-08-01','10:00:00'),createdAt:stamp('2026-08-01','10:00:10')}));
  M.condenseNoBehaviorEntries(store);const row=store.behaviors[0],result=M.followUpForEntries(store,row);assert.equal(row.count,4);assert.equal(row.entryTimes.length,1);assert.equal(result.knownEntryMinutes.length,2);assert.equal(result.unknownEntryCount,2);assert.equal(result.nursing.alerts.length,2);assert.equal(result.nursing.notes.length,1);assert.equal(result.gaps[0].type,'not-cleared');validateFile(store);
});

test('condensed unit, text and worsened filters retain only their underlying known minutes',()=>{
  const {store,key}=fixture();store.coverage.behaviors=[{from:'2026-08-01',to:'2026-11-14'}];store.coverage.alerts=[{from:'2026-08-01',to:'2026-08-01'}];
  store.behaviors=[behavior(key,{key:'Test quiet A',date:'2026-08-01',time:'09:00',behaviors:['No Behaviors Observed'],interventions:[{name:'Redirect and Reapproach',outcome:'Worsened'}]}),behavior(key,{key:'Test quiet B',date:'2026-08-01',time:'10:00',unit:'Test Unit B',room:'202',behaviors:['No Behaviors Observed'],interventions:[{name:'No Interventions Attempted',outcome:null}]})];
  add(store,alert(key,{date:'2026-08-01',effectiveAt:stamp('2026-08-01'),createdAt:stamp('2026-08-01','09:00:10'),clearedAt:stamp('2026-08-01'),actions:[pn()]}),alert(key,{date:'2026-08-01',time:'10:00',effectiveAt:stamp('2026-08-01','10:00:00'),createdAt:stamp('2026-08-01','10:00:10')}));
  M.condenseNoBehaviorEntries(store);const period=M.periodFor(store,'all');
  for(const filter of [{unit:'Test Unit A'},{search:'Redirect and Reapproach'},{worsened:true}]){const rows=M.filterRows(store,period,filter);assert.equal(rows.length,1);const result=M.followUpForEntries(store,rows);assert.deepEqual(result.knownEntryMinutes.map(t=>t.time),['09:00']);assert.equal(result.hasGap,false);}
  for(const filter of [{unit:'Test Unit B'},{search:'No Interventions Attempted'}]){const rows=M.filterRows(store,period,filter);assert.equal(rows.length,1);const result=M.followUpForEntries(store,rows);assert.deepEqual(result.knownEntryMinutes.map(t=>t.time),['10:00']);assert.equal(result.hasGap,true);}
});
