import test from 'node:test';
import assert from 'node:assert/strict';
import * as Model from '../src/model.mjs';
import {followUpHtml,behaviorFollowUpPrintHtml} from '../src/follow-up-view.mjs';
import {mountManual} from './helpers/ui-manual-116.mjs';

function fixture(){
 const store=Model.createStore({facility:{id:'TEST-FOLLOW-UP-129',name:'Lodestone Commons'}}),key=Model.residentKey(store.facility.id,'TESTRES01');
 store.residents[key]={key,pccId:'TESTRES01',name:'Test, Resident 01',unit:'Test Unit',room:'101'};
 store.coverage.behaviors=[{from:'2026-11-08',to:'2026-11-14'}];store.coverage.alerts=[{from:'2026-11-08',to:'2026-11-14'}];
 store.behaviors=[{key:'Test-entry-129',residentKey:key,date:'2026-11-11',time:'09:00',behaviors:['Hitting Others'],interventions:[]}];
 const common={residentKey:key,date:'2026-11-11',time:'09:00',effectiveAt:'2026-11-11T09:00:00',createdAt:'2026-11-11T09:00:30',createdBy:'Test User',category:'Test category',followUpQuestion:'Test question',responsePickList:['Test response']};
 store.alerts=[{...common,key:'Test-nursing-129',description:'Test nursing alert',actions:[{code:'PN',name:'Progress Note',text:'Test complete note <retain> & preserve.'}],actionedBy:'Test <User & One>',actionedAt:'2026-11-11T09:30:00',clearedBy:'',clearedAt:''},
  {...common,key:'Test-social-129',description:'Test SOCIAL WORK alert',actions:[],actionedBy:'',actionedAt:'',clearedBy:'Test <User & One>',clearedAt:'2026-11-11T09:52:00'}];
 for(const alert of store.alerts)alert.key=Model.alertKey(alert);
 return {store,row:store.behaviors[0]};
}
test('staff names off hides note authors and clearers while preserving full escaped notes and clear times',()=>{
 const{store,row}=fixture(),facts=Model.followUpForEntries(store,row),html=followUpHtml(facts,row,{showNames:false});
 assert.match(html,/Nursing 9:30 AM/);assert.match(html,/Test complete note &lt;retain&gt; &amp; preserve\./);
 assert.match(html,/Social work alert cleared 9:52 AM with no note\./);assert.doesNotMatch(html,/Test &lt;User|by Test|<retain>/);
 const print=behaviorFollowUpPrintHtml(store,[row],{from:'2026-11-08',to:'2026-11-14'});
 assert.match(print,/<b>Nursing note<\/b> · 9:30 AM<p>/);assert.doesNotMatch(print,/Test &lt;User/);assert.match(print,/Test complete note &lt;retain&gt; &amp; preserve/);
});
test('staff names on shows escaped author/clearer metadata in hovers and print',()=>{
 const{store,row}=fixture();store.settings.showNames=true;const html=followUpHtml(Model.followUpForEntries(store,row),row,{showNames:true});
 assert.match(html,/<b>Test &lt;User &amp; One&gt;<\/b>/);assert.match(html,/by Test &lt;User &amp; One&gt; with no note\./);assert.doesNotMatch(html,/<User/);
 assert.match(behaviorFollowUpPrintHtml(store,[row],{from:'2026-11-08',to:'2026-11-14'}),/9:30 AM · Test &lt;User &amp; One&gt;/);
});
test('Settings selects model defaults and explicit saved roles before saving another selection',async t=>{
 const{store}=fixture(),ui=mountManual(store,{view:'settings'});t.after(()=>ui.restore());
 assert.match(ui.host.html,/data-alert-role="Test SOCIAL WORK alert"[^]*?<option value="social-work" selected>/);
 store.settings.alertRoles['Test SOCIAL WORK alert']='ignore';ui.app.updateStore(store);
 assert.match(ui.host.html,/data-alert-role="Test SOCIAL WORK alert"[^]*?<option value="ignore" selected>/);
 await ui.listeners.get('change')({target:{id:'alert-role-0',dataset:{alertRole:'Test SOCIAL WORK alert'},value:'nursing'}});
 assert.equal(ui.app.getStore().settings.alertRoles['Test SOCIAL WORK alert'],'nursing');
 assert.match(ui.host.html,/Source: Saved review history and PCC Behavior Monitoring and Alert Audit reports\./);
});
test('show staff names persists through the current setting action and updates follow-up text',async t=>{
 const{store}=fixture(),ui=mountManual(store,{view:'behavior-log'});t.after(()=>ui.restore());
 assert.doesNotMatch(ui.host.html,/Test &lt;User &amp; One&gt;/);
 await ui.listeners.get('change')({target:{dataset:{setting:'showNames'},checked:true}});
 assert.equal(ui.app.getStore().settings.showNames,true);assert.match(ui.host.html,/Test &lt;User &amp; One&gt;/);
 await ui.listeners.get('change')({target:{dataset:{setting:'showNames'},checked:false}});
 assert.equal(ui.app.getStore().settings.showNames,false);assert.doesNotMatch(ui.host.html,/Test &lt;User &amp; One&gt;/);assert.equal(ui.changes,2);
});
test('report status includes current Alerts coverage and explicitly labels missing Alerts',t=>{
 const{store}=fixture(),ui=mountManual(store,{view:'settings'});t.after(()=>ui.restore());
 assert.match(ui.host.html,/Alerts through Nov 14/);store.coverage.alerts=[];store.alerts=[];ui.app.updateStore(store);
 assert.match(ui.host.html,/Alerts not added/);assert.match(ui.host.html,/Behaviors through Nov 14/);
});
