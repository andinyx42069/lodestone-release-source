// SPDX-License-Identifier: AGPL-3.0-or-later
import assert from 'node:assert/strict';
import {File} from 'node:buffer';
import test from 'node:test';
import {createStore} from '../src/model.mjs';
import {inspectReports,importReportIntake} from '../src/imports.mjs';
import {SAMPLE_REPORT_ASSETS} from '../src/sample-assets.mjs';
import {SAMPLE_ALERT_SHEETS} from '../src/sample-alert-data.mjs';
import {alertWorkbook} from './helpers/alerts-128.mjs';
import {mountManual} from './helpers/ui-manual-116.mjs';

function emptyAudit(name='Test without behavior alerts.xlsx'){
 const sheets=structuredClone(SAMPLE_ALERT_SHEETS);
 sheets.Data=sheets.Data.filter((row,i)=>!i||!/Task\s+Description\s*:\s*Behavior\s+Monitoring\b/i.test(row[9]));
 assert.equal(sheets.Data.length,2);
 return new File([alertWorkbook(sheets)],name,{type:'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'});
}
function sampleReport(id){
 const asset=SAMPLE_REPORT_ASSETS.find(item=>item.id===id);
 return new File([Buffer.from(asset.base64,'base64')],asset.name,{type:asset.mime});
}
function mount(t,options={}){
 const ui=mountManual(createStore(),{
  status:{sample:false},
  onInspectReports:files=>inspectReports(ui.app.getStore(),files),
  onImport:intake=>importReportIntake(ui.app.getStore(),intake),
  ...options
 });
 t.after(()=>ui.restore());
 return ui;
}
async function choose(ui,files){
 await ui.click({action:'add-reports'});
 assert.equal(ui.node('add-reports-dialog').open,true);
 await ui.changeFile(files);
 assert.equal(ui.node('import-status').textContent,'');
 assert.equal(ui.node('import-add').disabled,false);
 return ui.node('report-intake').innerHTML;
}
async function add(ui,firstSave=false){
 await ui.submit('add-reports-form');
 assert.equal(ui.node('import-status').textContent,'');
 assert.equal(ui.node('add-reports-dialog').open,false);
 assert.equal(ui.node('initial-save-dialog').open,firstSave);
 assert.equal(ui.node('report-intake').innerHTML,'');
 assert.equal(ui.node('report-files').value,'');
 assert.equal(ui.node('import-add').disabled,true);
}
test('Add on a new file closes a no-behavior Alert Audit without a save, new building or stale progress',async t=>{
 const ui=mount(t),store=ui.app.getStore(),before=JSON.stringify(store);
 const rows=await choose(ui,[emptyAudit()]);
 assert.match(rows,/1 file · /);assert.match(rows,/No behavior alerts/);
 await add(ui);
 assert.equal(ui.app.getStore(),store);assert.equal(JSON.stringify(store),before);
 assert.equal(ui.changes,0);assert.match(ui.host.html,/Alerts not added/);
 assert.doesNotMatch(ui.host.html,/Reading reports/);
});
test('multiple empty audits close together and allow the same files to be chosen again',async t=>{
 const ui=mount(t),files=[emptyAudit(),emptyAudit('Test second.xlsx')];
 for(let attempt=0;attempt<2;attempt++){
  assert.match(await choose(ui,files),/2 files · /);
  await add(ui);
 }
 assert.deepEqual(ui.app.getStore(),createStore());
});
test('adding an empty audit with the Test Behaviors PDF saves only the ordinary behavior facts',async t=>{
 // Parse PDFs in Node before the UI fixture installs a mock browser window.
 const store=createStore(),pdf=sampleReport('behaviors'),files=[emptyAudit(),pdf];
 const control=await importReportIntake(store,await inspectReports(store,[pdf]));
 assert.equal(control.added,1);assert.ok(control.store.behaviors.length>0);
 const mixed=await inspectReports(store,files);
 assert.ok(mixed.reports.every(report=>!report.problem));
 const ui=mount(t,{onInspectReports:async selected=>{assert.deepEqual(selected,files);return mixed;}});
 await choose(ui,files);await add(ui,true);
 assert.deepEqual(ui.app.getStore(),control.store);
 assert.match(ui.host.html,/Alerts not added/);
});
test('a no-behavior audit closes without changing previously imported Test alerts or their coverage',async t=>{
 const ui=mount(t);
 await choose(ui,[sampleReport('alerts')]);await add(ui,true);
 ui.node('initial-save-dialog').close();
 const store=ui.app.getStore(),before=JSON.stringify(store);
 assert.equal(store.alerts.length,11);
 assert.deepEqual(store.coverage.alerts,[{from:'2026-11-08',to:'2026-11-14'}]);
 await choose(ui,[emptyAudit()]);await add(ui);
 assert.equal(ui.app.getStore(),store);assert.equal(JSON.stringify(store),before);
 assert.match(ui.host.html,/Alerts through Nov 14/);
});
test('an import error replaces progress, keeps the selection available and allows retry',async t=>{
 let attempts=0;
 const ui=mount(t,{onImport:intake=>{
  if(++attempts===1)throw new Error('Test import failed');
  return importReportIntake(ui.app.getStore(),intake);
 }});
 await choose(ui,[emptyAudit()]);await ui.submit('add-reports-form');
 assert.equal(ui.node('import-status').textContent,'Test import failed');
 assert.equal(ui.node('add-reports-dialog').open,true);
 assert.equal(ui.node('import-add').disabled,false);
 await add(ui);assert.equal(attempts,2);
});
test('a report rejected during Add keeps its specific error visible without reading progress',async t=>{
 const ui=mount(t,{onImport:async ({reports})=>{
  reports[0].problem={message:'Test report rejected',detail:'Test validation error'};
  return {store:ui.app.getStore(),reports,added:0};
 }});
 await choose(ui,[sampleReport('alerts')]);await ui.submit('add-reports-form');
 assert.equal(ui.node('import-status').textContent,'');
 assert.equal(ui.node('add-reports-dialog').open,true);
 assert.match(ui.node('report-intake').innerHTML,/Test report rejected/);
 assert.equal(ui.node('import-add').disabled,true);
 assert.equal(ui.node('choose-reports').disabled,false);
 assert.deepEqual(ui.app.getStore(),createStore());
});
test('aborted preview and Add both clear progress without a save prompt',async t=>{
 let previews=0;
 const cancel=()=>{throw new DOMException('Canceled','AbortError');};
 const ui=mount(t,{onInspectReports:files=>++previews===1?cancel():inspectReports(ui.app.getStore(),files),onImport:cancel});
 await ui.click({action:'add-reports'});
 await ui.changeFile([emptyAudit()]);
 assert.equal(ui.node('import-status').textContent,'');
 assert.equal(ui.node('choose-reports').disabled,false);
 await ui.changeFile([emptyAudit()]);await ui.submit('add-reports-form');
 assert.equal(ui.node('import-status').textContent,'');
 assert.equal(ui.node('initial-save-dialog').open,false);
 assert.deepEqual(ui.app.getStore(),createStore());
});
