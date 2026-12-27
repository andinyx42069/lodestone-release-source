// SPDX-License-Identifier: AGPL-3.0-or-later
import assert from 'node:assert/strict';
import {test} from 'node:test';
import {readFileSync} from 'node:fs';
import {spawnSync} from 'node:child_process';

test('app source uses styled dialogs for names and file changes without native prompt or confirm calls',()=>{
  const main=readFileSync(new URL('../src/main.mjs',import.meta.url),'utf8');
  assert.doesNotMatch(main,/\bwindow\.(?:prompt|confirm)\s*\(|(?<![.\w])(?:prompt|confirm)\s*\(/);
  assert.match(main,/dialogs\.name\(userName\)/);
  assert.match(main,/dialogs\.confirm\(/);
  assert.match(main,/onResidentWarning:/);
});

test('name edits apply to the next saved author, cancellation is reversible, and sample names never persist',()=>{
  const mainUrl=new URL('../src/main.mjs',import.meta.url).href,modelUrl=new URL('../src/model.mjs',import.meta.url).href;
  const script=`
    import assert from 'node:assert/strict';import fs from 'node:fs';import vm from 'node:vm';
    import {createStore,residentKey,appendReview} from ${JSON.stringify(modelUrl)};
    const source=fs.readFileSync(new URL(${JSON.stringify(mainUrl)}),'utf8'),copy=value=>JSON.parse(JSON.stringify(value));
    async function boot({sample=false,stored='Test User 01',dirty=false}={}){
      const initial=createStore({facility:{id:'TEST-COMMONS',name:'Test Commons'}}),key=residentKey(initial.facility.id,'TEST01');
      initial.residents[key]={key,pccId:'TEST01',name:'Test, Resident 01',longStay:false};
      let options,getStore,changes=0,opens=0,closed=0,answer=null,accepted=false;const names=[],confirms=[],updates=[],events={},preferences=new Map([['behaviors-user',stored]]),writes=[];
      const dialogs={name:async value=>{names.push(value);return answer;},confirm:async value=>{confirms.push(value);return accepted;},residentWarning:async()=>false,destroy(){}};
      const state={dirty,busy:false,readOnly:false,message:'Test file'};
      const modules={
        './ui.mjs':{mountApp:received=>{options=received;return {updateStore(){},updateStatus(){},updateUserName:name=>updates.push(name),flushReviewDrafts:async()=>{},hasPendingReviewDrafts:()=>false,showNotice(){}};}},
        './model.mjs':{createStore:()=>copy(initial)},'./sample.mjs':{createSample:()=>copy(initial)},
        './imports.mjs':{configurePdfWorker:()=>()=>{},importReports:async store=>store},
        './app-dialogs.mjs':{createAppDialogs:()=>dialogs},
        './persistence.mjs':{OPEN_VERSION_HELP:'Test newer version guidance',validateFile:value=>value,createFileSession:received=>{getStore=received.getStore;return {state,canChange:()=>true,remembered:async()=>null,changed:async()=>{changes++;},close:async()=>{closed++;},open:async()=>{opens++;return copy(initial);}};}}
      };
      const context=vm.createContext({URLSearchParams,URL,DOMException,AbortController,location:{search:sample?'?sample=1':'',href:'https://example.invalid/'},history:{replaceState(){}},localStorage:{getItem:key=>preferences.get(key)||null,setItem:(key,value)=>{preferences.set(key,value);writes.push([key,value]);},removeItem:key=>{preferences.delete(key);writes.push([key,null]);}},window:{addEventListener:(name,handler)=>{events[name]=handler;}},__PDF_WORKER_SOURCE__:'// Test worker'});
      const main=new vm.SourceTextModule(source,{context});await main.link(specifier=>{const values=modules[specifier];assert(values,specifier);return new vm.SyntheticModule(Object.keys(values),function(){for(const [name,value]of Object.entries(values))this.setExport(name,value);},{context});});await main.evaluate();
      return {options,key,names,confirms,updates,writes,preferences,state,get store(){return copy(getStore());},get changes(){return changes;},get opens(){return opens;},get closed(){return closed;},set answer(value){answer=value;},set accepted(value){accepted=value;},async saveReview(time){const next=copy(getStore());appendReview(next,{residentKey:key,author:await options.onEnsureUser(),savedAt:time});await options.onChange(next,'review');return next.reviews.at(-1);}};
    }
    const app=await boot();assert.equal(app.options.getUserName(),'Test User 01');
    assert.equal((await app.saveReview('2026-11-14T10:00:00')).author,'Test User 01');
    await app.options.onChangeUser('  Test User 02  ');assert.equal(app.options.getUserName(),'Test User 02');assert.equal(app.updates.at(-1),'Test User 02');
    assert.equal(app.preferences.get('behaviors-user'),'Test User 02');
    assert.equal((await app.saveReview('2026-11-14T11:00:00')).author,'Test User 02');assert.equal(app.store.reviews[0].author,'Test User 01');assert.equal(app.changes,2,'name preferences do not dirty the building file');
    app.answer=null;assert.equal(await app.options.onChangeUser(),null);assert.equal(app.options.getUserName(),'Test User 02');assert.equal(app.names.at(-1),'Test User 02');
    app.answer='Test User 03';assert.equal(await app.options.onChangeUser(),'Test User 03');assert.equal((await app.saveReview('2026-11-14T12:00:00')).author,'Test User 03');
    await app.options.onChangeUser('   ');assert.equal(app.options.getUserName(),'');assert.equal(app.preferences.has('behaviors-user'),false);
    app.answer=null;const before=JSON.stringify(app.store);await assert.rejects(app.saveReview('2026-11-14T13:00:00'),{name:'AbortError'});assert.equal(JSON.stringify(app.store),before);assert.equal(app.changes,3);
    app.answer='Test User 04';assert.equal(await app.options.onEnsureUser(),'Test User 04');assert.equal(app.preferences.get('behaviors-user'),'Test User 04');
    const shared=await boot({stored:app.preferences.get('behaviors-user')});assert.equal(await shared.options.onEnsureUser(),'Test User 04');assert.equal(shared.names.length,0);
    const sample=await boot({sample:true,stored:'Test User 05'});assert.equal(sample.options.getUserName(),'Test User');await sample.options.onChangeUser('Test User 06');assert.equal(await sample.options.onEnsureUser(),'Test User 06');assert.equal(sample.preferences.get('behaviors-user'),'Test User 05');assert.deepEqual(sample.writes,[]);await sample.options.onExitSample();assert.equal(sample.options.getUserName(),'Test User 05');assert.equal(sample.updates.at(-1),'Test User 05');
    await shared.options.onSample();assert.equal(shared.options.getUserName(),'Test User');await shared.options.onChangeUser('Test User 07');assert.equal(shared.preferences.get('behaviors-user'),'Test User 04');
    const dirty=await boot({dirty:true});await dirty.options.onOpen();assert.equal(dirty.opens,0);assert.equal(dirty.confirms[0].title,'Open another file?');assert.equal(dirty.confirms[0].message,'Unsaved changes in this tab will be lost.');
    await dirty.options.onSample();assert.equal(dirty.closed,0);assert.equal(dirty.confirms.at(-1).title,'Open the sample?');dirty.accepted=true;await dirty.options.onOpen();assert.equal(dirty.opens,1);
  `;
  const result=spawnSync(process.execPath,['--experimental-vm-modules','--input-type=module','-e',script],{encoding:'utf8'});
  assert.equal(result.status,0,result.stderr||result.stdout);
});
