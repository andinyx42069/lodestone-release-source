import test from 'node:test';
import assert from 'node:assert/strict';
import * as Model from '../src/model.mjs';
import {followUpHtml,behaviorFollowUpPrintHtml,followUpWhen} from '../src/follow-up-view.mjs';
import {mountManual} from './helpers/ui-manual-116.mjs';

function fixture(){
 const store=Model.createStore({facility:{id:'TEST-ALERT-UI-128',name:'Lodestone Commons'}});
 const keys=['TESTRES01','TESTRES02'].map(pccId=>Model.residentKey(store.facility.id,pccId));
 keys.forEach((key,index)=>store.residents[key]={key,pccId:`TESTRES0${index+1}`,name:`Test, Resident 0${index+1}`,unit:'Test Unit',room:`10${index+1}`});
 store.coverage.behaviors=[{from:'2026-11-01',to:'2026-11-14'}];
 store.coverage.alerts=[{from:'2026-11-01',to:'2026-11-14'}];
 store.coverage.prn=[{from:'2026-11-01',to:'2026-11-14'}];
 store.behaviors=[
  {key:'Test-UI-entry-01',residentKey:keys[0],date:'2026-11-14',time:'09:00',behaviors:['Hitting Others'],interventions:[{name:'Redirect and Reapproach',outcome:'Worsened'}]},
  {key:'Test-UI-entry-02',residentKey:keys[1],date:'2026-11-13',time:'17:00',behaviors:['Cursing at Others'],interventions:[]},
  {key:'Test-UI-entry-03',residentKey:keys[0],date:'2026-11-12',time:'15:00',behaviors:['Wandering'],interventions:[{name:'Provide Comfort',outcome:'Better'}]}
 ];
 const alert=(index,description,{note='',at='',clearedAt='',otherActions=[]}={})=>{
  const row=store.behaviors[index],effectiveAt=`${row.date}T${row.time}:00`,createdAt=`${row.date}T${row.time}:30`;
  return {key:JSON.stringify([row.residentKey,effectiveAt,description,createdAt]),residentKey:row.residentKey,date:row.date,time:row.time,effectiveAt,createdAt,createdBy:'Test User',category:'Test category',description,followUpQuestion:'Test question',responsePickList:['Test response'],actions:[...(note?[{code:'PN',name:'Progress Note',text:note}]:[]),...otherActions],actionedBy:note?'Test User':'',actionedAt:at,clearedBy:clearedAt?'Test User':'',clearedAt};
 };
 store.alerts=[alert(0,'Test nursing',{note:'Test full nursing note <img src=x onerror=alert(1)>',at:'2026-11-14T09:40:00',clearedAt:'2026-11-14T09:42:00',otherActions:[{code:'I',name:'Intervention',text:'Test intervention'}]}),alert(0,'Test social work',{note:'Test social work note',at:'2026-11-15T10:15:00',clearedAt:'2026-11-15T10:16:00'}),alert(1,'Test cleared',{clearedAt:'2026-11-13T17:52:00'})];
 store.settings.alertRoles={'Test social work':'social-work'};
 store.prn=[{key:'Test-UI-dose',residentKey:keys[0],date:'2026-11-14',time:'09:30',drugName:'Lorazepam',medicationKey:'lorazepam',psychotropicClass:'antianxiety',outcome:'Ineffective'}];
 return {store,keys};
}
function mount(store,options={}){const ui=mountManual(store,{view:'behavior-log',status:{sample:false,fileName:'Test Behaviors.json'},...options});window.scrollTo=()=>{};return ui;}
function installPrintDocument(ui){
 const appended=[],classes=new Set(),originalGet=document.getElementById;
 document.body={appendChild(node){appended.push(node);},classList:{add:name=>classes.add(name),remove:name=>classes.delete(name)}};
 document.createElement=()=>({id:'',className:'',innerHTML:'',remove(){this.removed=true;}});
 document.getElementById=id=>appended.find(node=>node.id===id&&!node.removed)??originalGet(id);
 let prints=0;window.print=()=>{prints++;};
 return {appended,classes,get prints(){return prints;},get html(){return appended.at(-1)?.innerHTML??'';}};
}

test('follow-up lines retain PRN, nursing, social work order and escape full note content',()=>{
 const{store}=fixture(),row=store.behaviors[0],html=followUpHtml(Model.followUpForEntries(store,row),row,{showNames:true});
 assert.match(html,/PRN 9:30 AM[^]*30 min after behavior entry[^]*PRN result · Ineffective[^]*Nursing 9:40 AM/);
 assert.ok(html.indexOf('Nursing 9:40 AM')<html.indexOf('Social work Nov 15'));
 assert.match(html,/<b>Test User<\/b>/);assert.match(html,/Intervention: Test intervention/);
 assert.match(html,/&lt;img src=x onerror=alert\(1\)&gt;/);assert.doesNotMatch(html,/<img src=x/);
 assert.match(html,/role="tooltip"/);assert.match(html,/tabindex="0" aria-describedby="follow-up-tip-/);
});
test('cleared-without-note is a wine gap with exact clear facts while empty follow-up is quiet',()=>{
 const{store}=fixture(),gapRow=store.behaviors[1],quietRow=store.behaviors[2];
 const gap=followUpHtml(Model.followUpForEntries(store,gapRow),gapRow,{showNames:true});
 assert.match(gap,/follow-up-hint wine/);assert.match(gap,/>Nursing · No note</);
 assert.match(gap,/Nursing alert cleared 5:52 PM by Test User with no note\./);
 assert.equal(followUpHtml(Model.followUpForEntries(store,quietRow),quietRow),'<span class="quiet">-</span>');
});
test('same-day note labels use local wall-clock time and later days use a date',()=>{
 assert.equal(followUpWhen('2026-11-14T09:40:00','2026-11-14'),'9:40 AM');
 assert.equal(followUpWhen('2026-11-15T09:40:00','2026-11-14'),'Nov 15');
 assert.equal(followUpWhen('','2026-11-14'),'');
});
test('By date places Follow-up after Interventions and filters displayed rows by actual gaps',async t=>{
 const{store}=fixture(),ui=mount(store);t.after(()=>ui.restore());
 assert.match(ui.host.html,/<th>Interventions<\/th><th>PRNs and follow-up<\/th><th>Unit/);
 assert.match(ui.host.html,/data-log-filter="noIntervention"[^]*data-log-filter="noFollowUp"/);
 await ui.click({logFilter:'noFollowUp'});
 assert.match(ui.host.html,/data-log-entry="Test-UI-entry-02"/);
 assert.doesNotMatch(ui.host.html,/data-log-entry="Test-UI-entry-01"|data-log-entry="Test-UI-entry-03"/);
 await ui.click({logMode:'resident'});
 assert.doesNotMatch(ui.host.html,/<th>PRNs and follow-up<\/th>|data-action="print-follow-up"|data-log-filter="noFollowUp"/);
 assert.match(ui.host.html,/data-long-stay=/);
});
test('Settings exposes exact descriptions, saves role selection and respects read-only state',async t=>{
 const{store}=fixture(),ui=mount(store,{view:'settings'});t.after(()=>ui.restore());
 assert.match(ui.host.html,/<h3>Alerts<\/h3>/);assert.match(ui.host.html,/data-alert-role="Test social work"/);
 await ui.listeners.get('change')({target:{id:'alert-role-0',dataset:{alertRole:'Test nursing'},value:'ignore'}});
 assert.equal(ui.app.getStore().settings.alertRoles['Test nursing'],'ignore');
 assert.equal(Model.followUpForEntries(ui.app.getStore(),store.behaviors[0]).nursing,null);
 ui.app.updateStatus({readOnly:true});
 await ui.listeners.get('change')({target:{id:'alert-role-0',dataset:{alertRole:'Test nursing'},value:'social-work'}});
 assert.equal(ui.app.getStore().settings.alertRoles['Test nursing'],'ignore');
});
test('Settings hides alert mapping before the first alert and report instructions add only its report row',t=>{
 const{store}=fixture();store.alerts=[];
 const ui=mount(store,{view:'settings'});t.after(()=>ui.restore());
 assert.doesNotMatch(ui.host.html,/<h3>Alerts<\/h3>/);
 location.hash='#instructions';ui.windowListeners.get('hashchange')?.();
 assert.match(ui.host.html,/<td><span class="hint alert-audit-help"[^>]*>Alert Audit Report<span class="hint-text"[^>]*>[^]*?<\/span><\/span><\/td><td>Last 14 days<\/td><td>Excel<\/td>/);
});
test('single-resident print contains all notes and drug names with only contributing source names',()=>{
 const{store}=fixture();store.settings.showNames=true;const html=behaviorFollowUpPrintHtml(store,[store.behaviors[0]],{from:'2026-11-01',to:'2026-11-14'},{printedAt:new Date('2026-11-14T12:00:00Z')});
 assert.match(html,/<h1>Behavior follow-up<\/h1>/);assert.match(html,/Test, Resident 01 · TESTRES01 · Test Unit, 101/);
 assert.doesNotMatch(html,/<th>Resident<\/th>|class="wine"|>No note<|>Not cleared<|>No alert<|Progress Notes/);
 assert.match(html,/<b>Nursing note<\/b> · 9:40 AM · Test User/);assert.match(html,/<b>Social work note<\/b> · Nov 15 · Test User/);
 assert.match(html,/Test full nursing note &lt;img/);assert.match(html,/Lorazepam/);
 assert.match(html,/From PCC Behavior Monitoring and Interventions, Alert Audit and PRN Medication Audit reports\. Printed Nov 14\./);
});
test('multi-resident print retains gap labels while retaining the Alert Audit source that determined gaps',()=>{
 const{store}=fixture();store.prn=[];store.alerts=store.alerts.filter(alert=>!alert.actions.some(action=>action.code==='PN'));
 const html=behaviorFollowUpPrintHtml(store,store.behaviors.slice(0,2),{from:'2026-11-01',to:'2026-11-14'});
 assert.match(html,/<th>When<\/th><th>Resident<\/th>/);assert.match(html,/Test, Resident 02/);
 assert.match(html,/>No alert</);assert.match(html,/>Nursing · No note</);assert.doesNotMatch(html,/class="print-resident"/);
 assert.match(html,/From PCC Behavior Monitoring and Interventions and Alert Audit reports\./);
 assert.doesNotMatch(html,/PRN Medication Audit|Progress Notes/);
});
test('print omits Alert Audit when it was unavailable and PRN Audit when no relevant doses were used',()=>{
 const{store}=fixture();store.coverage.alerts=[];store.prn=[];
 const html=behaviorFollowUpPrintHtml(store,store.behaviors,{from:'2026-11-01',to:'2026-11-14'});
 assert.match(html,/From PCC Behavior Monitoring and Interventions report\./);assert.doesNotMatch(html,/Alert Audit|PRN Medication Audit|Progress Notes/);
});
test('an empty gap-filter print keeps its Alert Audit provenance without inventing notes or gap labels',()=>{
 const{store}=fixture();
 const html=behaviorFollowUpPrintHtml(store,[],{from:'2026-11-01',to:'2026-11-14'},{alertsUsed:true});
 assert.match(html,/Behavior Monitoring and Interventions and Alert Audit reports\./);assert.doesNotMatch(html,/>No note<|>No alert<|Nursing note/);
});
test('alerts-only and completely empty prints never invent a Behavior Monitoring source',()=>{
 const{store}=fixture();store.behaviors=[];store.coverage.behaviors=[];
 for(const candidate of [store,Model.createStore({facility:{id:'TEST-EMPTY-PRINT',name:'Lodestone Commons'}})]){
  const html=behaviorFollowUpPrintHtml(candidate,[],{from:null,to:null});
  assert.doesNotMatch(html,/From PCC|Behavior Monitoring and Interventions report|Alert Audit report|PRN Medication Audit report/);
  assert.match(html,/No report rows selected\. Printed /);
 }
});
test('Print action follows active filters and cleans its generated document after printing',async t=>{
 const{store}=fixture(),ui=mount(store);t.after(()=>ui.restore());const print=installPrintDocument(ui);
 await ui.click({logFilter:'noFollowUp'});await ui.click({action:'print-follow-up'});
 assert.equal(print.prints,1);assert.ok(print.classes.has('print-follow-up'));
 assert.match(print.html,/Test, Resident 02/);assert.doesNotMatch(print.html,/Test, Resident 01|Nursing note|Social work note/);
 ui.windowListeners.get('afterprint')();assert.equal(print.appended.at(-1).removed,true);assert.equal(print.classes.has('print-follow-up'),false);
});
test('follow-up markup retains its complete ordered content stack for floating descriptions',()=>{
 const{store}=fixture(),row=store.behaviors[0],html=followUpHtml(Model.followUpForEntries(store,row),row);
 assert.ok(html.startsWith('<div class="follow-up-stack">'));assert.ok(html.endsWith('</div>'));
 assert.equal((html.match(/class="follow-up-line"/g)||[]).length,6);
});
