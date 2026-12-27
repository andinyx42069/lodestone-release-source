import test from 'node:test';
import assert from 'node:assert/strict';
import * as Model from '../src/model.mjs';
import {intakeProblem} from '../src/report-intake.mjs';
import {manualUiStore,mountManual} from './helpers/ui-manual-116.mjs';

test('missing manual start is quiet on dashboard, sorted last and omitted from resident Flag cell',async t=>{
 const store=manualUiStore(),keys=Object.keys(store.residents);Model.addMark(store,{residentKey:keys[1],drugKey:'quetiapine',type:'started',date:'2025-01-15',author:'Test Nurse 01'});Model.addMark(store,{residentKey:keys[2],drugKey:'trazodone',type:'started',date:'2026-09-19',author:'Test Nurse 02'});
 const ui=mountManual(store);t.after(()=>ui.restore());const dashboard=ui.host.innerHTML.split('id="psychotropics"')[1].split('</section>')[0];
 assert.match(dashboard,/2 need action · 1 to watch · 1 no start date/);assert.match(dashboard,/<span class="hint"><button type="button" class="text-button quiet dashboard-started"[^>]*>No start date<\/button><span class="hint-text"/);assert.match(dashboard,/Admission date if they came in on it\. Otherwise the date it was started\. Check the pharmacy GDR log or PCC order history\./);assert(dashboard.indexOf('Test, Resident 01')>dashboard.indexOf('Test, Resident 04'));
 await ui.open(keys[0]);const html=ui.host.innerHTML;assert.match(html,/data-mark-started/);assert.doesNotMatch(html,/First appearance on|PCC Order Listing history|Before Jan|Last GDR not known|history-derived/);
 const medication=html.split('<h3 class="mini-heading"><span class="hint')[1].split('</table>')[0];assert.doesNotMatch(medication,/>No start date</);assert.match(medication,/<div class="flags"><\/div>/);
});

test('entered Started date and author render independently of source dates, list and remove like other marks',async t=>{
 const store=manualUiStore();store.settings.showNames=true;const key=Object.keys(store.residents)[0],mark=Model.addMark(store,{residentKey:key,drugKey:'sertraline',type:'started',date:'2026-09-19',author:'Test Nurse <02>'});const ui=mountManual(store);t.after(()=>ui.restore());await ui.open(key);
 assert.match(ui.host.innerHTML,/Sep 19<\/button><span class="hint-text"[^>]*>Entered by Test Nurse &lt;02&gt;\.<\/span>/);assert.match(ui.host.innerHTML,/Started Sep 19 · <button/);assert.match(ui.host.innerHTML,/data-remove-mark="mark-/);assert.doesNotMatch(ui.host.innerHTML,/Printed Order Date on the current medication course|First appearance on/);
 await ui.click({removeMark:mark.id});assert.equal(ui.node('remove-mark-detail').innerHTML,'<strong>Started</strong> · Sep 19');await ui.submit('remove-mark-form');assert.equal(ui.app.getStore().marks.some(m=>m.id===mark.id),false);assert.match(ui.host.innerHTML,/data-mark-started/);
});

test('dashboard omits the no-start suffix when every scheduled row has a manual start',t=>{
 const store=manualUiStore();for(const n of [0,1,2])Model.addMark(store,{residentKey:Object.keys(store.residents)[n],drugKey:['sertraline','quetiapine','trazodone'][n],type:'started',date:'2026-09-19',author:'Test Nurse 01'});const ui=mountManual(store);t.after(()=>ui.restore());assert.equal(Model.psychotropics(store).noStartDate,0);assert.doesNotMatch(ui.host.innerHTML,/to watch · 0 no start date|>No start date</);
});

test('Started is first and Add opens it, scheduled Mark exposes it while PRN-only hides it',async t=>{
 const store=manualUiStore(),[key,,,prn]=Object.keys(store.residents),ui=mountManual(store);t.after(()=>ui.restore());
 assert.match(ui.host.innerHTML,/<select id="mark-type"[^>]*><option value="started">Started<\/option><option value="stopped">Stopped<\/option><option value="gdr-attempt">GDR attempted<\/option><option value="gdr-contraindicated">GDR contraindicated<\/option><option value="extension">Extension documented/);
 await ui.click({markResident:key,markDrug:'sertraline',markStarted:''});assert.equal(ui.node('mark-type').value,'started');assert.equal(ui.node('option-started').hidden,false);assert.equal(ui.node('option-started').disabled,false);await ui.click({action:'close-mark'});
 await ui.open(prn);const section=ui.host.innerHTML.split('Lorazepam 25 mg every 6 hours PRN')[1];assert(section);assert.doesNotMatch(section.split('</table>')[0],/data-mark-started/);
 await ui.click({markResident:prn,markDrug:'lorazepam'});assert.equal(ui.node('option-started').hidden,true);assert.equal(ui.node('option-started').disabled,true);assert.equal(ui.node('mark-type').value,'gdr-attempt');
});

test('future Started submit shows custom app message and retains dialog and date without saving',async t=>{
 const store=manualUiStore(),key=Object.keys(store.residents)[0],ui=mountManual(store);t.after(()=>ui.restore());await ui.click({markResident:key,markDrug:'sertraline',markStarted:''});ui.node('mark-date').value='2099-12-31';await ui.submit('mark-form');
 assert.equal(ui.node('mark-status').textContent,'Choose a date on or before today.');assert.equal(ui.node('mark-dialog').open,true);assert.equal(ui.node('mark-date').value,'2099-12-31');assert.equal(ui.changes,0);assert.equal(ui.app.getStore().marks.length,0);assert.doesNotMatch(ui.host.innerHTML,/<input type="date" id="mark-date"[^>]*\bmax=/);
});

test('successful Started save closes and updates only marks, retaining source Last change and course facts',async t=>{
 const store=manualUiStore(),key=Object.keys(store.residents)[0],before=Model.psychotropics(store,key).rows[0].lastChange,orders=JSON.stringify(store.orders),ui=mountManual(store);t.after(()=>ui.restore());await ui.click({markResident:key,markDrug:'sertraline',markStarted:''});ui.node('mark-date').value='2026-09-19';await ui.submit('mark-form');
 assert.equal(ui.node('mark-dialog').open,false);assert.equal(ui.changes,1);assert.equal(ui.app.getStore().marks[0].type,'started');assert.equal(ui.app.getStore().marks[0].author,'Test Nurse 01');assert.equal(JSON.stringify(ui.app.getStore().orders),orders);assert.deepEqual(Model.psychotropics(ui.app.getStore(),key).rows[0].lastChange,before);
});

test('instructions remove only first-time history and preserve weekly Order Date and backups',t=>{
 const ui=mountManual(manualUiStore(),{view:'instructions'});t.after(()=>ui.restore());assert.doesNotMatch(ui.host.innerHTML,/First time only|last 2 years|discontinued and completed/);assert.match(ui.host.innerHTML,/Order Summary and Order Date columns/);assert.match(ui.host.innerHTML,/<details class="card"><summary>How saving and backups work<\/summary>/);
});

test('exact new heading and GDR tooltip copy reaches rendered clinical rows',t=>{
 const store=manualUiStore(),key=Object.keys(store.residents)[0];Model.addMark(store,{residentKey:key,drugKey:'sertraline',type:'started',date:'2026-09-19',author:'Test Nurse 01'});const ui=mountManual(store);t.after(()=>ui.restore());assert.match(ui.host.innerHTML,/Psychotropic order and PRN review flags\. GDR dates come from the start dates and marks entered here\. Add current orders to resume flags when orders are out of date\./);assert.match(ui.host.innerHTML,/CMS Appendix PP: two GDR attempts in the first year, in separate quarters at least one month apart, then once a year\./);assert.doesNotMatch(ui.host.innerHTML,/Andi-approved scheduling/);
});

test('repeated picker and body drop append, exact metadata duplicates appear once and focus follows addability',async t=>{
 const calls=[],ui=mountManual(Model.createStore(),{onInspectReports:async files=>{calls.push(files.slice());return {reports:files.map(file=>file.name.startsWith('Bad')?{family:null,file,problem:{message:'Not one of the three reports.',detail:file.name+'\nNot one of the three reports.'}}:{family:'orders',file,batch:{orders:[],coverage:{orders:[{from:'2026-12-13',to:'2026-12-13'}]}}})};}});t.after(()=>ui.restore());
 const bad={name:'Bad Test.pdf',size:10,lastModified:1},one={name:'Test one.csv',size:20,lastModified:2},duplicate={...one},changedSize={...one,size:21},changedModified={...one,lastModified:3};
 await ui.click({action:'add-reports'});await ui.changeFile([bad]);assert.equal(document.activeElement.id,'choose-reports');await ui.changeFile([one]);assert.equal(document.activeElement.id,'import-add');assert.equal(calls.at(-1).length,2);assert.match(ui.node('report-intake').innerHTML,/data-report-problem/);
 await ui.drop([duplicate,changedSize,changedModified]);assert.deepEqual(calls.at(-1),[bad,one,changedSize,changedModified]);assert.equal(document.activeElement.id,'import-add');assert.match(ui.node('report-intake').innerHTML,/3 files · Dec 13/);const count=calls.length;await ui.drop([duplicate]);assert.equal(calls.length,count);assert.equal(document.activeElement.id,'import-add');await ui.click({action:'close-import'});await ui.click({action:'add-reports'});assert.equal(ui.node('import-add').disabled,true);await ui.changeFile([one]);assert.deepEqual(calls.at(-1),[one]);
});

test('every bad-report hover contains only filename and mapped plain message, with codes kept out',()=>{
 for(const [code,family] of [['BEHAVIOR_FILTERED','behaviors'],['BEHAVIOR_LAYOUT_INCOMPLETE','behaviors'],['ORDER_SUMMARY_REQUIRED','orders'],['ORDER_ACTIVE_REQUIRED','orders'],['UNRECOGNIZED_REPORT',null]]){
  const problem=intakeProblem({code,message:'Page 7: internal.engine.code',detail:'Page 7: internal.engine.code'},family,{name:'Test report.pdf'});assert.equal(problem.detail,'Test report.pdf\n'+problem.message);assert.doesNotMatch(problem.detail,/Page 7|internal\.engine|ORDER_|BEHAVIOR_|UNRECOGNIZED/);
 }
});
