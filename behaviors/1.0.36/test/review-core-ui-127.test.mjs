import test from 'node:test';
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import * as M from '../src/model.mjs';
import {SAMPLE_REPORT_ASSETS} from '../src/sample-assets.mjs';
import {mountManual} from './helpers/ui-manual-116.mjs';

function fixture(){
 const store=M.createStore({facility:{id:'TEST-CORE-UI-127',name:'Lodestone Commons'}}),keys=Array.from({length:5},(_,i)=>M.residentKey(store.facility.id,`TESTRES0${i+1}`));
 keys.forEach((key,i)=>store.residents[key]={key,pccId:`TESTRES0${i+1}`,name:`Test, Resident 0${i+1}`,unit:'Test Unit',room:`0${i+1}`,longStay:i===0||i===4});store.coverage.behaviors=[{from:'2026-09-01',to:'2026-12-18'}];store.coverage.prn=[{from:'2026-08-29',to:'2026-12-18'}];store.coverage.orders=[{from:'2026-12-18',to:'2026-12-18'}];
 const order=(index,name,classification,prn=false)=>{const row={residentKey:keys[index],orderText:`${name} 25 MG ${prn?'as needed for anxiety':'daily'}`,drugName:name,medicationKey:name.toLowerCase(),strength:'25 MG',frequency:prn?'as needed':'daily',prn,psychotropicClass:classification,status:'Active',orderDate:'2026-11-01',revisionDate:'2026-11-01',snapshotDate:'2026-12-18',seenOn:['2026-12-18']};row.key=M.orderKey(row);store.orders.push(row);};
 order(0,'Sertraline','antidepressant');order(0,'Buspirone','antianxiety');order(1,'Sertraline','antidepressant');order(2,'Lorazepam','antianxiety',true);order(3,'Zolpidem','hypnotic',true);
 M.addMark(store,{residentKey:keys[0],drugKey:'sertraline',type:'started',date:'2026-03-01',author:'Test User'},{today:'2026-12-19'});
 store.behaviors=[{key:'Test-behavior-1',residentKey:keys[0],date:'2026-12-18',time:'10:00',behaviors:['Pacing'],interventions:[{name:'Provide Comfort',outcome:'Better'}]},{key:'Test-behavior-2',residentKey:keys[4],date:'2026-12-18',time:'11:00',behaviors:['Refusing Care','Wandering'],interventions:[]},{key:'Test-quiet-3',residentKey:keys[2],date:'2026-12-18',time:'10:00',behaviors:['No Behaviors Observed'],interventions:[]}];
 for(const [i,date,time]of [[2,'2026-08-29','10:00'],[2,'2026-08-30','10:00'],[2,'2026-11-20','10:00'],[2,'2026-11-20','14:00'],[2,'2026-12-18','10:00'],[3,'2026-12-18','10:00']])store.prn.push({key:`Test-dose-${store.prn.length}`,residentKey:keys[i],date,time,drugName:i===3?'Zolpidem':'Lorazepam',medicationKey:i===3?'zolpidem':'lorazepam',psychotropicClass:i===3?'hypnotic':'antianxiety',outcome:'Unknown'});
 return{store,keys};
}
function mount(store=fixture().store,options={}){
 const ui=mountManual(store,{status:{sample:false,fileName:'Test Behaviors.json',...options.status},onEnsureUser:async()=> 'Test User',...options}),originalAll=ui.host.querySelectorAll.bind(ui.host),originalOne=ui.host.querySelector.bind(ui.host);let version=null,buttons=[],fold={open:false};
 function current(){if(version===ui.host.html)return buttons;version=ui.host.html;const start=version.indexOf('data-no-start-fold'),end=version.indexOf('</details>',start);fold={open:/data-no-start-fold open/.test(version)};buttons=[...version.matchAll(/<button\b([^>]*)>([\s\S]*?)<\/button>/g)].map(match=>{
  const attrs=Object.fromEntries([...match[1].matchAll(/([^\s=]+)(?:="([^"]*)")?/g)].map(([,key,value])=>[key,value??''])),dataset=Object.fromEntries(Object.entries(attrs).filter(([key])=>key.startsWith('data-')).map(([key,value])=>[key.slice(5).replace(/-([a-z])/g,(_,letter)=>letter.toUpperCase()),value])),inFold=match.index>start&&match.index<end,node={attrs,dataset,content:match[2],disabled:Object.hasOwn(attrs,'disabled'),style:{},scrolls:[],get isConnected(){return version===ui.host.html;},closest:selector=>selector==='[data-no-start-fold]'&&inFold?fold:null,focus(){this.foldOpenAtFocus=inFold?fold.open:null;document.activeElement=this;},scrollIntoView(value){this.scrolls.push(value);},setAttribute(name,value){attrs[name]=String(value);},removeAttribute(name){delete attrs[name];},addEventListener(){}};return node;
 });return buttons;}
 ui.host.querySelectorAll=selector=>selector==='.dashboard-started'?current().filter(node=>node.attrs.class?.split(' ').includes('dashboard-started')):selector==='[data-resident]'?current().filter(node=>node.dataset.resident):selector==='[data-review-save]'?current().filter(node=>node.dataset.reviewSave):originalAll(selector);
 ui.host.querySelector=selector=>selector==='[data-no-start-fold]'?(current(),fold):originalOne(selector);
 return{...ui,keys:Object.keys(store.residents),buttons:current,quiet:()=>ui.host.querySelectorAll('.dashboard-started'),fold:()=>fold,clickButton:node=>{document.activeElement=node;return ui.listeners.get('click')({target:{closest:()=>node}});},open:key=>ui.click({resident:key,surface:'psychotropics'}),close:()=>ui.click({action:'close-review'}),render:()=>ui.app.updateUserName('Test User'),check:(key,field,value=true)=>ui.listeners.get('change')({target:{dataset:{reviewKey:key,investigate:field},checked:value}}),input:(key,field,value)=>ui.listeners.get('input')({target:{dataset:{reviewKey:key,reviewField:field},value}}),complete:key=>ui.listeners.get('submit')({target:{dataset:{reviewForm:key}},preventDefault(){}}),period:value=>ui.click({periodScope:'glance',period:value})};
}
const card=(html,id)=>html.split(`id="${id}"`)[1]?.split('</section>')[0]??'';
const detail=(html,key)=>{const start=html.indexOf(`data-review-form="${key}"`),meds=html.indexOf(`data-meds-only="${key}"`),index=start<0?meds:start;assert.notEqual(index,-1);return html.slice(index,html.indexOf('</details>',index)+10);};
function deferred(){let resolve;const promise=new Promise(done=>{resolve=done;});return{promise,resolve};}
function persistedChange(next,reason,app){app.updateStore(next);app.updateStatus({fileName:'Test Behaviors.json',savedAt:'2026-12-19T15:00:00Z',dirty:false,busy:false,pendingDownload:false});return next;}

test('the psychotropics dashboard groups drugs and matching flag lines once per resident while preserving flag counters',t=>{
 const{store,keys}=fixture(),expected=M.psychotropics(store),ui=mount(store);t.after(()=>ui.restore());const html=ui.host.html,psych=html.slice(html.indexOf('id="psychotropics"'),html.indexOf('id="quality-measure"'));
 assert.match(psych,new RegExp(`${expected.needAction} need action · ${expected.watch} to watch · ${expected.noStartDate} no start date`));assert.equal((psych.match(new RegExp(`data-psychotropic-resident="${keys[0]}"`,'g'))||[]).length,1);
 const row=psych.match(new RegExp(`<tr[^>]*data-psychotropic-resident="${keys[0]}"[\\s\\S]*?</tr>`))[0];assert.equal((row.match(/class="psychotropic-line psychotropic-drug"/g)||[]).length,2);assert.equal((row.match(/class="psychotropic-line psychotropic-drug-flags"/g)||[]).length,2);assert.match(row,/Buspirone/);assert.match(row,/Sertraline/);assert.equal((row.match(/class="text-button resident-name"/g)||[]).length,1);
});

test('only-No-start residents are counted in a closed fold and counted residents keep their quiet drugs in the main table',t=>{
 const{store,keys}=fixture(),ui=mount(store);t.after(()=>ui.restore());const psych=ui.host.html.slice(ui.host.html.indexOf('id="psychotropics"'),ui.host.html.indexOf('id="quality-measure"')),fold=psych.slice(psych.indexOf('<details class="quality-closed" data-no-start-fold'));
 assert.match(fold,/<summary>No start date only · 1<\/summary>/);assert.doesNotMatch(fold.slice(0,fold.indexOf('>')),/ open/);assert.match(fold,new RegExp(`data-psychotropic-resident="${keys[1]}"`));assert.doesNotMatch(fold,new RegExp(`data-psychotropic-resident="${keys[0]}"`));assert.ok(psych.indexOf(`data-psychotropic-resident="${keys[0]}"`)<psych.indexOf('data-no-start-fold'));
});

test('resident name and chevron toggle one shared psychotropics detail even when their drug target differs',async t=>{
 const{store,keys}=fixture(),ui=mount(store);t.after(()=>ui.restore());await ui.click({resident:keys[0],surface:'psychotropics',medicationDrug:'sertraline'});assert.equal((ui.host.html.match(new RegExp(`data-review-form="${keys[0]}"`,'g'))||[]).length,1);await ui.click({resident:keys[0],surface:'psychotropics',medicationDrug:'buspirone'});assert.doesNotMatch(ui.host.html,/data-review-form=/);
});

test('a drug-specific Started save advances into the quiet fold and opens it before focusing the next control',async t=>{
 const{store,keys}=fixture(),ui=mount(store);t.after(()=>ui.restore());const first=ui.quiet().find(node=>node.dataset.markResident===keys[0]);assert.equal(first.dataset.markDrug,'buspirone');await ui.clickButton(first);assert.equal(ui.node('mark-date').value,'');ui.node('mark-date').value='2026-03-01';await ui.submit('mark-form');const saved=ui.app.getStore().marks.at(-1);assert.equal(saved.drugKey,'buspirone');const active=document.activeElement;assert.equal(active.dataset.markResident,keys[1]);assert.equal(active.dataset.markDrug,'sertraline');assert.equal(active.foldOpenAtFocus,true);assert.equal(ui.fold().open,true);assert.deepEqual(active.scrolls,[{block:'nearest',inline:'nearest'}]);
});

test('the last grouped Started save uses a connected resident fallback with the inherited ink-ring attribute',async t=>{
 const{store}=fixture(),ui=mount(store);t.after(()=>ui.restore());let last;while(ui.quiet().length){const next=ui.quiet()[0];last=next.dataset.markResident;await ui.clickButton(next);ui.node('mark-date').value='2026-03-01';await ui.submit('mark-form');}assert.equal(document.activeElement.dataset.resident,last);assert.equal(document.activeElement.dataset.surface,'psychotropics');assert.equal(document.activeElement.attrs['data-focus-ring'],'');assert.ok(ui.buttons().includes(document.activeElement));
});

test('a meds-only resident creates no review form, draft, save action or signing work when opened and closed',async t=>{
 const{store,keys}=fixture(),ui=mount(store);t.after(()=>ui.restore());await ui.open(keys[1]);const html=detail(ui.host.html,keys[1]);assert.match(html,/data-meds-only=/);assert.doesNotMatch(html,/resident-review-questions|save-review-progress|data-review-save|Discard draft|review-saving-as/);assert.match(ui.host.html,/data-mark-date-type="started"/);assert.equal(M.getReviewDraft(ui.app.getStore(),keys[1]),null);await ui.close();assert.equal(ui.changes,0);assert.equal(Object.hasOwn(ui.app.getStore(),'reviewDrafts'),false);
});

test('actual behaviors show the review and a saved legacy eight-check draft keeps a meds-only review reachable',async t=>{
 const{store,keys}=fixture();M.setReviewDraft(store,keys[1],{context:'Test older unfinished context'});delete store.reviewDrafts[keys[1]].otherCause;delete store.reviewDrafts[keys[1]].investigated.other;const before=JSON.stringify(store),ui=mount(store);t.after(()=>ui.restore());await ui.open(keys[1]);assert.match(ui.host.html,/data-review-form=/);assert.match(ui.host.html,/Test older unfinished context/);assert.equal((ui.host.html.match(/data-investigate=/g)||[]).length,9);assert.equal(JSON.stringify(ui.app.getStore()),before);await ui.close();await ui.open(keys[0]);assert.match(ui.host.html,/resident-review-questions/);
});

test('Other reveals a bounded field, counts toward nine, and a sole blank note blocks completion with the exact message',async t=>{
 const{store,keys}=fixture();let signs=0;const ui=mount(store,{onEnsureUser:async()=>{signs++;return'Test User';}});t.after(()=>ui.restore());await ui.open(keys[0]);await ui.check(keys[0],'other');assert.match(ui.host.html,/>1 of 9 checked</);assert.match(ui.host.html,/aria-label="Other cause" maxlength="200"/);assert.match(ui.host.html,/Add a short note for Other\./);const before=JSON.stringify(ui.app.getStore());await ui.complete(keys[0]);assert.equal(signs,0);assert.equal(JSON.stringify(ui.app.getStore()),before);
});

test('unchecking Other hides its field while progress preserves its text for reopen',async t=>{
 const{store,keys}=fixture(),ui=mount(store);t.after(()=>ui.restore());await ui.open(keys[0]);await ui.check(keys[0],'other');ui.input(keys[0],'otherCause','Test short unfinished note');await ui.check(keys[0],'other',false);assert.match(ui.host.html,/class="field other-cause-field" hidden/);assert.match(ui.host.html,/value="Test short unfinished note"/);await ui.click({action:'save-review-progress',key:keys[0]});assert.equal(M.getReviewDraft(ui.app.getStore(),keys[0]).otherCause,'Test short unfinished note');await ui.close();await ui.open(keys[0]);await ui.check(keys[0],'other');assert.match(ui.host.html,/value="Test short unfinished note"/);
});

test('only Other plus a note completes, removes its draft and escapes the note in Earlier reviews',async t=>{
 const{store,keys}=fixture(),ui=mount(store);t.after(()=>ui.restore());const note='<img src=x onerror="Test"> & short';await ui.open(keys[0]);await ui.check(keys[0],'other');ui.input(keys[0],'otherCause',note);await ui.complete(keys[0]);assert.equal(ui.app.getStore().reviews.length,1);assert.equal(ui.app.getStore().reviews[0].otherCause,note);assert.equal(M.getReviewDraft(ui.app.getStore(),keys[0]),null);await ui.open(keys[0]);assert.match(ui.host.html,/Looked in PCC: Other: &lt;img src=x onerror=&quot;Test&quot;&gt; &amp; short/);assert.doesNotMatch(ui.host.html,/<img src=x/);
});

test('Other with another checked cause can complete without a note',async t=>{
 const{store,keys}=fixture(),ui=mount(store);t.after(()=>ui.restore());await ui.open(keys[0]);await ui.check(keys[0],'other');await ui.check(keys[0],'pain');await ui.complete(keys[0]);assert.equal(ui.app.getStore().reviews[0].investigated.other,true);assert.equal(ui.app.getStore().reviews[0].otherCause,'');
});

test('resident PRN doses by week follow Behaviors by week and replace all chart dose squares and legends',async t=>{
 const{store,keys}=fixture(),ui=mount(store);t.after(()=>ui.restore());await ui.open(keys[2]);const html=detail(ui.host.html,keys[2]);assert.ok(html.indexOf('PRN doses by week')>html.indexOf('Behaviors by week'));assert.ok(html.indexOf('PRN doses by week')<html.indexOf('<h3 class="mini-heading">Interventions'));assert.match(html,/No behaviors in this period\./);assert.match(html,/class="mini-table prn-weekly-table"/);assert.match(html,/Check for earlier intervention/);assert.doesNotMatch(ui.host.html,/class="prn-dose"|class="prn-flag|PRN, no non-drug attempt that shift|class="chart-legend"/);assert.match(html,/>2<span class="hint-text"[^>]*>Nov 20, 10:00 AM · PRN result Unknown; Nov 20, 2:00 PM · PRN result Unknown/);assert.doesNotMatch(html.match(/class="mini-table prn-weekly-table"[\s\S]*?<\/table>/)[0],/wine/);
});

test('All dates exposes the uncovered PRN week as a hyphen with its exact explanation and totals stay bold',async t=>{
 const{store,keys}=fixture(),ui=mount(store);t.after(()=>ui.restore());await ui.period('all');await ui.open(keys[2]);const html=detail(ui.host.html,keys[2]);assert.match(html,/>PRN doses by week</);assert.match(html,/Not checked\. No Behavior report covers these days\./);assert.match(html,/class="num strong"><span class="hint [^"]*"[^>]*>5<span/);assert.match(html,/Aug 29, 10:00 AM/);
});

test('sleep PRNs have dose rows without a non-drug row and residents without doses omit the section',async t=>{
 const{store,keys}=fixture(),ui=mount(store);t.after(()=>ui.restore());await ui.open(keys[3]);let html=detail(ui.host.html,keys[3]);assert.match(html,/PRN doses by week/);assert.doesNotMatch(html,/Check for earlier intervention/);await ui.close();await ui.open(keys[0]);html=detail(ui.host.html,keys[0]);assert.doesNotMatch(html,/PRN doses by week/);
});

test('PRN-only resident history uses an explicit PRN period without adding fake dashboard Behavior facts',async t=>{
 const{store,keys}=fixture();store.behaviors=[];store.coverage.behaviors=[];const ui=mount(store);t.after(()=>ui.restore());await ui.open(keys[2]);const html=detail(ui.host.html,keys[2]);assert.match(html,/PRN doses by week/);assert.match(html,/No behaviors in this period\./);assert.match(html,/Not checked\. No Behavior report covers these days\./);assert.match(ui.host.html,/No Behavior Monitoring report added\./);assert.equal(M.periodFor(ui.app.getStore()).from,null);
});

test('quality measure uses plain item names with exact Section E links and the approved header explanation',t=>{
 const{store}=fixture(),ui=mount(store);t.after(()=>ui.restore());const html=ui.host.html.slice(ui.host.html.indexOf('id="quality-measure"'));assert.match(html,/>Counts toward measure<span/);assert.match(html,/The MDS codes each item 0 to 3/);for(const[name,code,page]of [['Other behaviors','E0200C',221],['Rejection of care','E0800',232],['Wandering','E0900',235]]){assert.ok(html.includes(name));assert.ok(html.includes(`${code}<br>`));assert.ok(html.includes(`#page=${page}`));}assert.doesNotMatch(html,/<td>E0200/);
});

test('a long-stay success announces Saved only after the write resolves and retains the checked quality-fold row briefly',async t=>{
 const{store,keys}=fixture(),gate=deferred();let ui;ui=mount(store,{onChange:async(next,reason,app)=>{assert.equal(reason,'long-stay');app.updateStore(next);await gate.promise;app.updateStatus({fileName:'Test Behaviors.json',savedAt:'2026-12-19T15:00:00Z',dirty:false,busy:false,pendingDownload:false});return next;}});t.after(()=>ui.restore());const target={id:`long-stay-${encodeURIComponent(keys[1])}-quality`,dataset:{longStay:keys[1]},checked:true},saving=ui.listeners.get('change')({target});await Promise.resolve();assert.doesNotMatch(ui.host.html,/>Saved<\/span>/);gate.resolve();await saving;assert.equal(ui.app.getStore().residents[keys[1]].longStay,true);assert.match(ui.host.html,/role="status" aria-live="polite">Saved<\/span>/);const fold=ui.host.html.slice(ui.host.html.indexOf('data-long-stay-fold'));assert.ok(fold.includes(`data-long-stay="${keys[1]}"`));
});

test('long-stay failure and sample mode never claim Saved',async t=>{
 const{store,keys}=fixture(),failed=mount(store,{onChange:async()=>{throw Error('Test long-stay save failed');}});await failed.listeners.get('change')({target:{dataset:{longStay:keys[1]},checked:true}});assert.match(failed.host.html,/Test long-stay save failed/);assert.doesNotMatch(failed.host.html,/>Saved<\/span>/);failed.restore();const sample=mount(store,{status:{sample:true}});t.after(()=>sample.restore());await sample.listeners.get('change')({target:{dataset:{longStay:keys[1]},checked:true}});assert.doesNotMatch(sample.host.html,/>Saved<\/span>/);
});

test('an opened Quality resident keeps the same detail checkbox through successful uncheck and recheck while counts follow the model',async t=>{
 const{store,keys}=fixture(),ui=mount(store,{onChange:persistedChange});t.after(()=>ui.restore());await ui.click({resident:keys[0],surface:'quality'});const id=`long-stay-${encodeURIComponent(keys[0])}-detail`;
 const block=()=>ui.host.html.match(new RegExp(`<form class="resident-review" data-review-form="${keys[0]}">[\\s\\S]*?</form>`))?.[0];assert.ok(block());
 for(const checked of [false,true]){
  const target={id,dataset:{longStay:keys[0]},checked};await ui.listeners.get('change')({target});const content=block();assert.ok(content,'the opened Quality detail stays reachable in both directions');assert.match(content,/role="status" aria-live="polite">Saved<\/span>/);assert.ok(content.includes(`id="${id}"`));assert.equal(ui.app.getStore().residents[keys[0]].longStay,checked);const qm=M.qualityMeasure(ui.app.getStore());assert.ok(ui.host.html.includes(`${qm.value} of ${qm.total} long-stay on this report`));
 }
 await ui.listeners.get('change')({target:{id,dataset:{longStay:keys[0]},checked:false}});assert.ok(block());await ui.close();assert.equal(block(),undefined);assert.equal(M.qualityMeasure(ui.app.getStore()).residents.some(resident=>resident.key===keys[0]),false);
});

test('a rejected Quality uncheck leaves the original saved flag and open detail and never shows Saved',async t=>{
 const{store,keys}=fixture(),before=JSON.stringify(store),ui=mount(store,{onChange:async()=>{throw Error('Test Quality write rejected');}});t.after(()=>ui.restore());await ui.click({resident:keys[0],surface:'quality'});await ui.listeners.get('change')({target:{id:`long-stay-${encodeURIComponent(keys[0])}-detail`,dataset:{longStay:keys[0]},checked:false}});assert.equal(JSON.stringify(ui.app.getStore()),before);assert.ok(ui.host.html.includes(`data-review-form="${keys[0]}"`));assert.match(ui.host.html,/Test Quality write rejected/);assert.doesNotMatch(ui.host.html,/>Saved<\/span>/);
});

test('long-stay feedback expires after three seconds without losing the active detail checkbox and destroy cancels owned timers',async()=>{
 const actualSet=globalThis.setTimeout,actualClear=globalThis.clearTimeout,timers=new Map(),cleared=[];let sequence=0,ui;
 globalThis.setTimeout=(callback,delay)=>{const id=++sequence;timers.set(id,{callback,delay});return id;};globalThis.clearTimeout=id=>{cleared.push(id);timers.delete(id);};
 try{
  const{store,keys}=fixture();ui=mount(store,{onChange:persistedChange});await ui.open(keys[0]);const id=`long-stay-${encodeURIComponent(keys[0])}-detail`,target=ui.node(id);target.id=id;target.dataset={longStay:keys[0]};target.checked=false;document.activeElement=target;
  await ui.listeners.get('change')({target});assert.match(ui.host.html,/>Saved<\/span>/);const[first,timer]=[...timers].find(([,entry])=>entry.delay===3000);assert.equal(timer.delay,3000);const active=ui.node(id);active.dataset={longStay:keys[0]};document.activeElement=active;timer.callback();assert.doesNotMatch(ui.host.html,/>Saved<\/span>/);assert.equal(document.activeElement.id,id);
  const next=ui.node(id);next.dataset={longStay:keys[0]};next.checked=true;await ui.listeners.get('change')({target:next});const pending=[...timers].filter(([key,entry])=>key!==first&&entry.delay===3000).at(-1)[0];ui.app.destroy();assert.ok(cleared.includes(pending));assert.equal(ui.windowListeners.has('resize'),false);
 }finally{ui?.restore();globalThis.setTimeout=actualSet;globalThis.clearTimeout=actualClear;}
});

test('paired medication and flag lines are aligned by the larger measured height and resize cleanup is registered',t=>{
 const ui=mount();t.after(()=>ui.restore());const drug={style:{},getBoundingClientRect:()=>({height:20})},flag={style:{},getBoundingClientRect:()=>({height:49})},row={querySelectorAll:selector=>selector==='.psychotropic-drug'?[drug]:[flag]},original=ui.host.querySelectorAll;ui.host.querySelectorAll=selector=>selector==='.psychotropics-group-row'?[row]:original(selector);ui.windowListeners.get('resize')();assert.equal(drug.style.minHeight,'49px');assert.equal(flag.style.minHeight,'49px');
});

test('start and Settings show four practice downloads and a new-tab sample link without the old Try sample action',t=>{
 const empty=M.createStore(),start=mount(empty);const html=start.host.html;assert.ok(html.indexOf('See how it works')<html.indexOf('Start with a report'));assert.match(html,/href="\?sample=1#dashboard" target="_blank" rel="noopener noreferrer"/);assert.match(html,/Opens a made-up building in a new tab\. Your work stays here\./);assert.match(html,/Practice Add reports with these four files\./);assert.equal((html.match(/data-sample-download=/g)||[]).length,4);assert.doesNotMatch(html,/data-action="try-sample"/);start.restore();const settings=mount(fixture().store,{view:'settings'});t.after(()=>settings.restore());assert.ok(settings.host.html.indexOf('See how it works')<settings.host.html.indexOf('<h3>Behaviors file</h3>'));
});

test('practice download actions decode exactly the embedded bytes and revoke their owned blob URL on destroy',async()=>{
 const ui=mount(M.createStore()),urls=[],revoked=[],downloads=[],oldURL=globalThis.URL,oldCreate=document.createElement,oldBody=document.body;
 globalThis.URL={createObjectURL(blob){urls.push(blob);return'test-blob:'+urls.length;},revokeObjectURL(value){revoked.push(value);}};document.body={appendChild(){}};document.createElement=()=>({href:'',download:'',click(){downloads.push({href:this.href,name:this.download});},remove(){}});
 try{for(const asset of SAMPLE_REPORT_ASSETS){await ui.listeners.get('click')({target:{closest:()=>({dataset:{sampleDownload:asset.id},disabled:false})},preventDefault(){}});const raw=Buffer.from(await urls.at(-1).arrayBuffer());assert.equal(raw.length,asset.bytes);assert.equal(createHash('sha256').update(raw).digest('hex'),asset.sha256);assert.equal(downloads.at(-1).name,asset.name);}ui.app.destroy();assert.equal(revoked.length,SAMPLE_REPORT_ASSETS.length);}finally{globalThis.URL=oldURL;document.createElement=oldCreate;document.body=oldBody;ui.restore();}
});


test('resolved changes without a connected write or with a Firefox copy awaiting confirmation never announce Saved',async()=>{
 for(const scenario of [
  {name:'no connected file',initial:{fileName:'',savedAt:null},after:{fileName:'',dirty:true,busy:false,pendingDownload:false}},
  {name:'opened Firefox file without a writable handle',initial:{fileName:'Test Firefox.json',savedAt:'2026-12-18T12:00:00Z'},after:{dirty:true,busy:false,pendingDownload:false}},
  {name:'Firefox downloaded copy awaiting confirmation',initial:{fileName:'Test Firefox.json',savedAt:'2026-12-18T12:00:00Z'},after:{dirty:false,busy:false,pendingDownload:true}}
 ]){
  const{store,keys}=fixture(),ui=mount(store,{status:{sample:false,...scenario.initial},onChange:async(next,reason,app)=>{app.updateStore(next);app.updateStatus(scenario.after);return next;}});
  try{await ui.listeners.get('change')({target:{id:`long-stay-${encodeURIComponent(keys[1])}-quality`,dataset:{longStay:keys[1]},checked:true}});assert.equal(ui.app.getStore().residents[keys[1]].longStay,true);assert.doesNotMatch(ui.host.html,/>Saved<\/span>/,scenario.name);}finally{ui.restore();}
 }
});

test('Saved is announced once beside the initiating checkbox when the same resident has log and detail controls',async t=>{
 const{store,keys}=fixture(),ui=mount(store,{onChange:persistedChange});t.after(()=>ui.restore());await ui.click({openLogResident:keys[0]});
 for(const surface of ['detail','log']){
  const id=`long-stay-${encodeURIComponent(keys[0])}-${surface}`;assert.ok(ui.host.html.includes(`id="${id}"`));await ui.listeners.get('change')({target:{id,dataset:{longStay:keys[0]},checked:surface==='log'}});
  const regions=ui.host.html.match(/<span class="long-stay-saved quiet"[^>]*>Saved<\/span>/g)??[];assert.equal(regions.length,1);assert.ok(regions[0].includes(`data-long-stay-feedback-for="${id}"`));assert.match(regions[0],/role="status" aria-live="polite"/);
  const other=`long-stay-${encodeURIComponent(keys[0])}-${surface==='log'?'detail':'log'}`;assert.ok(ui.host.html.includes(`data-long-stay-feedback-for="${other}" role="status" aria-live="polite"></span>`));
 }
});

test('opening a same-building file clears feedback timers and an obsolete timer cannot clear the new files Saved message',async()=>{
 const actualSet=globalThis.setTimeout,actualClear=globalThis.clearTimeout,timers=new Map(),cleared=[];let sequence=0,ui,fileName='Test File A.json';
 globalThis.setTimeout=(callback,delay)=>{const id=++sequence;timers.set(id,{callback,delay});return id;};globalThis.clearTimeout=id=>{cleared.push(id);timers.delete(id);};
 try{
  const{store,keys}=fixture(),nextFile=JSON.parse(JSON.stringify(store));ui=mount(store,{onChange:(next,reason,app)=>{app.updateStore(next);app.updateStatus({fileName,savedAt:'2026-12-19T15:00:00Z',dirty:false,busy:false,pendingDownload:false});return next;}});
  const target={id:`long-stay-${encodeURIComponent(keys[1])}-quality`,dataset:{longStay:keys[1]},checked:true};await ui.listeners.get('change')({target});const[first,oldTimer]=[...timers].find(([,entry])=>entry.delay===3000);assert.match(ui.host.html,/>Saved<\/span>/);
  fileName='Test File B.json';ui.app.updateStatus({fileName,savedAt:null,dirty:false,busy:false,pendingDownload:false});ui.app.updateStore(nextFile,{resetDrafts:true});assert.ok(cleared.includes(first));assert.doesNotMatch(ui.host.html,/>Saved<\/span>/);assert.equal(ui.app.getStore().residents[keys[1]].longStay,false);
  await ui.listeners.get('change')({target});const[current]=[...timers].find(([,entry])=>entry.delay===3000);assert.notEqual(current,first);const descriptor=Object.getOwnPropertyDescriptor(ui.host,'innerHTML');let renders=0;Object.defineProperty(ui.host,'innerHTML',{...descriptor,set(value){renders++;descriptor.set.call(this,value);}});const html=ui.host.html;oldTimer.callback();assert.equal(renders,0);assert.equal(ui.host.html,html);assert.ok(timers.has(current));assert.match(ui.host.html,/>Saved<\/span>/);
 }finally{ui?.restore();globalThis.setTimeout=actualSet;globalThis.clearTimeout=actualClear;}
});

test('a completed callback from a replaced file creates no Saved feedback or feedback timer in the replacement file',async()=>{
 const actualSet=globalThis.setTimeout,actualClear=globalThis.clearTimeout,timers=new Map();let sequence=0,ui;
 globalThis.setTimeout=(callback,delay)=>{const id=++sequence;timers.set(id,{callback,delay});return id;};globalThis.clearTimeout=id=>timers.delete(id);
 try{
  const{store,keys}=fixture(),nextFile=JSON.parse(JSON.stringify(store)),gate=deferred();ui=mount(store,{onChange:async(next,reason,app)=>{app.updateStore(next);app.updateStatus({busy:true});await gate.promise;app.updateStatus({fileName:'Test File B.json',savedAt:'2026-12-19T15:00:00Z',dirty:false,busy:false,pendingDownload:false});return app.getStore();}});
  const saving=ui.listeners.get('change')({target:{id:`long-stay-${encodeURIComponent(keys[1])}-quality`,dataset:{longStay:keys[1]},checked:true}});await Promise.resolve();ui.app.updateStore(nextFile,{resetDrafts:true});gate.resolve();await saving;assert.equal(ui.app.getStore().residents[keys[1]].longStay,false);assert.doesNotMatch(ui.host.html,/>Saved<\/span>/);assert.equal([...timers.values()].filter(entry=>entry.delay===3000).length,0);
 }finally{ui?.restore();globalThis.setTimeout=actualSet;globalThis.clearTimeout=actualClear;}
});


test('each dashboard Started button owns only its visible label and describes a sibling tooltip outside the button',t=>{
 const{store}=fixture(),ui=mount(store);t.after(()=>ui.restore());const controls=ui.quiet();assert.ok(controls.length>1);
 const pairs=[...ui.host.html.matchAll(/<span class="hint"><button\b([^>]*class="text-button quiet dashboard-started"[^>]*)>([\s\S]*?)<\/button><span class="hint-text" id="([^"]+)" role="tooltip">([\s\S]*?)<\/span><\/span>/g)];assert.equal(pairs.length,controls.length);assert.equal(new Set(pairs.map(match=>match[3])).size,pairs.length);
 for(const[,attributes,label,id,description]of pairs){assert.equal(label,'No start date');assert.doesNotMatch(label,/<|hint-text|tooltip/);assert.ok(attributes.includes(`aria-describedby="${id}"`));assert.match(attributes,/aria-label="No start date for Test, Resident 0[12]/);assert.match(attributes,/data-dashboard-started/);assert.match(attributes,/data-mark-resident=/);assert.match(attributes,/data-mark-drug=/);assert.ok(description.length>0);assert.ok(controls.some(control=>control.attrs['aria-describedby']===id));}
});
