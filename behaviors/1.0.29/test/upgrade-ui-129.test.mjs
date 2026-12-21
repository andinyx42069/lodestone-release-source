import test from 'node:test';
import assert from 'node:assert/strict';
import {mountManual} from './helpers/ui-manual-116.mjs';
import {legacy} from './helpers/upgrade-129.mjs';
import {validateFile} from '../src/persistence.mjs';

const status={sample:false,fileName:'Test original V1.json',dirty:false,busy:false,readOnly:true,upgradeRequired:true,sourceVersion:1};
const content=html=>html.split('<div id="view-content">')[1].split('<footer class="footer">')[0].replace(/\sdisabled(?=[\s>])/g,'').replace(/bms-tip-\d+/g,'bms-tip-known').replace(/follow-up-tip-\d+/g,'follow-up-tip-known').replace(/Test original V1\.json · (?:Not saved|Original file protected)/g,'Test original V1.json · [file status]');

test('guarded existing data renders the same dashboard/log/Section E/settings values as the same current store',()=>{
  const store=validateFile(legacy()),before=JSON.stringify(store);
  for(const view of ['dashboard','behavior-log','section-e','settings']){
    const normal=mountManual(store,{view,status:{...status,readOnly:false,upgradeRequired:false,sourceVersion:2}});const expected=content(normal.host.html);normal.restore();
    const guarded=mountManual(store,{view,status});try{assert.equal(content(guarded.host.html),expected,view+' existing data/presentation unchanged apart from disabled edits');assert.match(guarded.host.html,/Your saved work is open/);assert.match(guarded.host.html,/aria-label="File upgrade"/);assert.match(guarded.host.html,/id="file-upgrade-action"/);assert.equal(JSON.stringify(store),before);}finally{guarded.restore();}
  }
});
test('forced legacy ordinary-save/import/edit events cannot reach file mutation callbacks',async()=>{
  let saves=0,imports=0,inspects=0;const store=validateFile(legacy()),before=JSON.stringify(store),ui=mountManual(store,{status,onSave:async()=>{saves++;},onInspectReports:async()=>{inspects++;},onImport:async()=>{imports++;}});
  try{for(const action of ['save-copy','save-now','confirm-copy','connect-save','start-saving','add-reports','choose-reports'])await ui.click({action});await ui.changeFile([{name:'Test authored report.xlsx',size:1}]);await ui.drop([{name:'Test authored report.xlsx',size:1}]);await ui.submit('review-form');await ui.listeners.get('change')({target:{dataset:{setting:'showNames'},checked:false}});assert.equal(saves,0);assert.equal(imports,0);assert.equal(inspects,0);assert.equal(ui.changes,0);assert.equal(JSON.stringify(store),before);}finally{ui.restore();}
});
test('upgrade action remains intentional and the downloaded-copy action is distinctly named and escaped',async()=>{
  const calls=[],ui=mountManual(validateFile(legacy()),{status,onSave:async mode=>calls.push(mode),onOpenUpgradedCopy:async()=>calls.push('reopen')});
  try{await ui.click({action:'upgrade-copy'});assert.deepEqual(calls,['upgrade-copy']);ui.app.updateStatus({upgradePendingReopen:true,upgradeDownloadName:'Test <copy>.json'});assert.match(ui.host.html,/Open upgraded copy/);assert.match(ui.host.html,/Test &lt;copy&gt;\.json/);await ui.click({action:'open-upgraded-copy'});assert.deepEqual(calls,['upgrade-copy','reopen']);ui.app.updateStatus({busy:true});await ui.click({action:'upgrade-copy'});await ui.click({action:'open-upgraded-copy'});assert.deepEqual(calls,['upgrade-copy','reopen']);}finally{ui.restore();}
});
test('current V2 uses the inherited save-copy action and has no upgrade banner',async()=>{
  const calls=[],ui=mountManual(validateFile(legacy()),{status:{...status,readOnly:false,upgradeRequired:false,sourceVersion:2},onSave:async mode=>calls.push(mode)});try{assert.doesNotMatch(ui.host.html,/aria-label="File upgrade"/);await ui.click({action:'save-copy'});assert.deepEqual(calls,['copy']);await ui.click({action:'upgrade-copy'});assert.deepEqual(calls,['copy']);}finally{ui.restore();}
});

test('Settings file status follows busy, downloaded-copy, error and completed transitions as plain text',()=>{
  const fileName='Test <original>.json',ui=mountManual(validateFile(legacy()),{view:'settings',status:{...status,fileName}});
  const fileStatus={textContent:''},saveStatus={textContent:'',classList:{toggle(){}}},query=ui.host.querySelectorAll.bind(ui.host);
  ui.host.querySelectorAll=selector=>selector==='[data-file-status]'?[fileStatus]:selector==='.save-status'?[saveStatus]:query(selector);
  try{
    assert.match(ui.host.html,/<p data-file-status class="small muted"/);
    ui.app.updateStatus({busy:true});
    assert.equal(fileStatus.textContent,fileName+' · Saving upgraded copy...');
    const message='Downloaded upgraded copy. Open that copy to make changes.';
    ui.app.updateStatus({upgradePendingReopen:true,upgradeDownloadName:'Test upgraded V2.json',message});
    assert.match(ui.host.html,/Open upgraded copy/);
    ui.app.updateStatus({busy:false});
    assert.equal(saveStatus.textContent,message);
    assert.equal(fileStatus.textContent,fileName+' · '+message);
    assert.doesNotMatch(fileStatus.textContent,/Saving upgraded copy/);
    ui.app.updateStatus({busy:true});
    ui.app.updateStatus({busy:false,message:'The Test copy could not be saved.'});
    assert.equal(fileStatus.textContent,fileName+' · The Test copy could not be saved.');
    ui.app.updateStatus({upgradeRequired:false,upgradePendingReopen:false,readOnly:false,fileName:'Test current V2.json',message:'Saved'});
    assert.equal(fileStatus.textContent,'Test current V2.json · Saved');
    assert.equal(saveStatus.textContent,'Saved');
  }finally{ui.restore();}
});
