import assert from 'node:assert/strict';
import {test} from 'node:test';
import {spawnSync} from 'node:child_process';

test('stopped imports restore the prior file status, preserve data, and allow a successful retry',()=>{
  const mainUrl=new URL('../src/main.mjs',import.meta.url).href,modelUrl=new URL('../src/model.mjs',import.meta.url).href;
  const script=`
    import assert from 'node:assert/strict';
    import fs from 'node:fs';
    import vm from 'node:vm';
    import {createStore} from ${JSON.stringify(modelUrl)};
    const source=fs.readFileSync(new URL(${JSON.stringify(mainUrl)}),'utf8');
    const copy=value=>JSON.parse(JSON.stringify(value));
    const coverageError='The report coverage dates were not found. Add the report with its date-range header.';
    async function boot(initialState,operation,{flush=async()=>{}}={}){
      let options,visibleStatus,currentState={fileName:'',dirty:false,busy:false,readOnly:false,savedAt:'',message:'No data file',remember:true,pendingDownload:false,pendingDownloadName:'',...initialState},getStore,changedCalls=0;
      const initialStore=createStore({facility:{id:'COMMONS',name:'Lodestone Commons'}}),notices=[],updates=[];
      const modules={
        './ui.mjs':{mountApp:received=>{options=received;visibleStatus={...received.status};return {updateStatus:patch=>{visibleStatus={...visibleStatus,...patch};updates.push(copy(visibleStatus));},updateStore(){},flushReviewDrafts:flush,hasPendingReviewDrafts:()=>false,showNotice:(message,details)=>notices.push({message,...details})};}},
        './model.mjs':{createStore:()=>copy(initialStore)},
        './sample.mjs':{createSample:()=>{throw new Error('Sample mode was not requested.');}},
        './persistence.mjs':{OPEN_VERSION_HELP:'Test newer version guidance',validateFile:value=>value,createFileSession:received=>{getStore=received.getStore;return {get state(){return {...currentState};},canChange:()=>!currentState.busy&&!currentState.readOnly,remembered:async()=>null,changed:async()=>{changedCalls++;currentState={...currentState,dirty:true,message:'Unsaved. Use Save now.'};received.onState({...currentState});},close(){}};}},
        './imports.mjs':{importReports:operation,configurePdfWorker:()=>()=>{}},
        './app-dialogs.mjs':{createAppDialogs:()=>({destroy(){}})},
      };
      const context=vm.createContext({URLSearchParams,URL,DOMException,AbortController,location:{search:''},localStorage:{getItem:()=>null},window:{addEventListener(){}},__PDF_WORKER_SOURCE__:'// synthetic test worker'});
      const main=new vm.SourceTextModule(source,{context,identifier:${JSON.stringify(mainUrl)}});
      await main.link(specifier=>{const values=modules[specifier];assert.ok(values,'Only the app’s declared imports are linked.');return new vm.SyntheticModule(Object.keys(values),function(){for(const [name,value] of Object.entries(values))this.setExport(name,value);},{context,identifier:specifier});});
      await main.evaluate();
      return {options,get status(){return copy(visibleStatus);},get store(){return copy(getStore());},get changedCalls(){return changedCalls;},initialStore,notices,updates};
    }
    for(const previous of [
      {message:'No data file'},
      {fileName:'Lodestone Commons - Behaviors.json',message:'Saved',savedAt:'2026-12-07T01:00:00.000Z'},
      {fileName:'Lodestone Commons - Behaviors.json',message:'Unsaved. Use Save now.',dirty:true,pendingDownload:true,pendingDownloadName:'Lodestone Commons - Behaviors - copy.json'},
    ]){
      const app=await boot(previous,async(store,selection,{onProgress})=>{onProgress('Reading report 1 of 1');throw new Error(coverageError);});
      const before=app.store;await assert.rejects(app.options.onImport({behaviors:[]}),error=>error.message===coverageError);
      assert.equal(app.status.message,previous.message,'The error does not leave a reading-progress message visible.');
      assert.equal(app.status.busy,false);assert.equal(app.status.dirty,previous.dirty??false);
      assert.equal(app.status.fileName,previous.fileName??'');assert.equal(app.status.pendingDownload,previous.pendingDownload??false);
      assert.deepEqual(app.store,before);assert.equal(app.changedCalls,0);assert.equal(app.notices.at(-1).message,coverageError);
      assert.ok(app.updates.some(state=>state.message==='Reading report 1 of 1'),'the test exercised actual progress before rejection');
    }
    const canceled=await boot({message:'Saved'},async(store,selection,{onProgress})=>{onProgress('Reading report 1 of 1');throw new DOMException('Import canceled','AbortError');});
    await assert.rejects(canceled.options.onImport({behaviors:[]}),error=>error.name==='AbortError');
    assert.equal(canceled.status.message,'Saved');assert.equal(canceled.status.busy,false);assert.equal(canceled.notices.length,0);assert.equal(canceled.changedCalls,0);
    let attempts=0;const next=createStore({facility:{id:'COMMONS',name:'Lodestone Commons'}});next.settings.showNames=true;
    const retry=await boot({message:'Saved'},async(store,selection,{onProgress})=>{onProgress('Reading report 1 of 1');if(++attempts===1)throw new Error(coverageError);return next;});
    await assert.rejects(retry.options.onImport({orders:[]}),error=>error.message===coverageError);
    const accepted=await retry.options.onImport({orders:[]});
    assert.deepEqual(accepted,next);assert.deepEqual(retry.store,next);assert.equal(retry.changedCalls,1);
    assert.equal(retry.status.message,'Unsaved. Use Save now.');assert.equal(retry.status.busy,false);assert.equal(retry.status.dirty,true);
    let releaseLate,lateSignal,announceLate;const lateStarted=new Promise(resolve=>{announceLate=resolve;});
    const late=await boot({message:'Saved'},async(store,selection,{signal,onProgress})=>{lateSignal=signal;onProgress('Reading report 1 of 1');return new Promise(resolve=>{releaseLate=resolve;announceLate();});});
    const lateBefore=late.store,pending=late.options.onImport({behaviors:[]});pending.catch(()=>{});await lateStarted;
    assert.equal(typeof releaseLate,'function');late.options.onCancelImport();assert.equal(lateSignal.aborted,true);releaseLate(next);
    await assert.rejects(pending,error=>error.name==='AbortError');assert.deepEqual(late.store,lateBefore);assert.equal(late.changedCalls,0);assert.equal(late.status.message,'Saved');assert.equal(late.status.busy,false);assert.equal(late.notices.length,0);
    let finishFlush,parsesAfterCancel=0;const heldFlush=new Promise(resolve=>{finishFlush=resolve;});
    const flushing=await boot({message:'Saved'},async()=>{parsesAfterCancel++;return next;},{flush:()=>heldFlush});
    const flushingBefore=flushing.store,waiting=flushing.options.onImport({behaviors:[]});waiting.catch(()=>{});
    flushing.options.onCancelImport();finishFlush();await assert.rejects(waiting,error=>error.name==='AbortError');
    assert.equal(parsesAfterCancel,0);assert.deepEqual(flushing.store,flushingBefore);assert.equal(flushing.changedCalls,0);assert.equal(flushing.status.message,'Saved');assert.equal(flushing.status.busy,false);assert.equal(flushing.notices.length,0);


  `;
  const result=spawnSync(process.execPath,['--experimental-vm-modules','--input-type=module','-e',script],{encoding:'utf8'});
  assert.equal(result.status,0,result.stderr||result.stdout);
});
