import test from 'node:test';
import assert from 'node:assert/strict';
import {spawnSync} from 'node:child_process';

test('main blocks guarded mutations/imports and adopts upgrade stores only after dedicated verified operations succeed',()=>{
  const mainUrl=new URL('../src/main.mjs',import.meta.url).href,modelUrl=new URL('../src/model.mjs',import.meta.url).href;
  const script=`
    import assert from 'node:assert/strict';import fs from 'node:fs';import vm from 'node:vm';import {createStore} from ${JSON.stringify(modelUrl)};
    const original=createStore({facility:{id:'TEST-MAIN-UPGRADE',name:'Lodestone Commons'}}),upgraded=structuredClone(original);original.extra={test:'Original saved state'};upgraded.extra={test:'Verified upgraded state'};
    let options,getStore,imports=0,validations=0,changed=0,flushes=0,upgradeResult=null,upgradeError=null,reopenResult=null;
    const session={state:{fileName:'Test original V1.json',readOnly:true,upgradeRequired:true,busy:false},canChange:()=>!session.state.readOnly,remembered:async()=>null,changed:async()=>{changed++;},save:async()=>{throw new Error('Save an upgraded copy first.');},saveUpgradedCopy:async()=>{if(upgradeError)throw upgradeError;return upgradeResult;},openUpgradedCopy:async()=>reopenResult,close(){}};
    const modules={
      './ui.mjs':{mountApp:received=>{options=received;return {updateStatus(){},updateStore(){},flushReviewDrafts:async()=>{flushes++;},hasPendingReviewDrafts:()=>false,showNotice(){}};}},
      './model.mjs':{createStore:()=>structuredClone(original)},'./sample.mjs':{createSample:()=>{throw new Error('No sample requested');}},
      './persistence.mjs':{OPEN_VERSION_HELP:'Test newer version guidance',validateFile:value=>{validations++;return value;},createFileSession:received=>{getStore=received.getStore;return session;}},
      './imports.mjs':{importReports:async()=>{imports++;},inspectReports:async()=>{imports++;},configurePdfWorker:()=>()=>{}},
      './app-dialogs.mjs':{createAppDialogs:()=>({destroy(){}})},
    };
    const context=vm.createContext({URLSearchParams,URL,DOMException,AbortController,location:{search:''},localStorage:{getItem:()=>null},window:{addEventListener(){}},__PDF_WORKER_SOURCE__:'// Test worker'});
    const module=new vm.SourceTextModule(fs.readFileSync(new URL(${JSON.stringify(mainUrl)}),'utf8'),{context});await module.link(specifier=>{const values=modules[specifier];return new vm.SyntheticModule(Object.keys(values),function(){for(const [name,value]of Object.entries(values))this.setExport(name,value);},{context});});await module.evaluate();
    const before=JSON.stringify(getStore());await assert.rejects(options.onChange(upgraded,'names-setting'),/read only/);await assert.rejects(options.onImport({}),/read only/);await assert.rejects(options.onInspectReports([]),/read only/);assert.equal(validations,0);assert.equal(imports,0);assert.equal(changed,0);assert.equal(JSON.stringify(getStore()),before);
    upgradeError=new Error('Test failed verified write');await assert.rejects(options.onSave('upgrade-copy'),/Test failed/);assert.equal(JSON.stringify(getStore()),before);assert.equal(flushes,0);
    upgradeError=null;upgradeResult=null;assert.equal(await options.onSave('upgrade-copy'),null);assert.equal(JSON.stringify(getStore()),before);assert.equal(flushes,0);
    upgradeResult=upgraded;assert.equal(await options.onSave('upgrade-copy'),upgraded);assert.equal(JSON.stringify(getStore()),JSON.stringify(upgraded));assert.equal(changed,0);
    reopenResult=original;assert.equal(await options.onOpenUpgradedCopy(),original);assert.equal(JSON.stringify(getStore()),JSON.stringify(original));assert.equal(flushes,0);
  `;
  const result=spawnSync(process.execPath,['--experimental-vm-modules','--input-type=module','-e',script],{encoding:'utf8'});assert.equal(result.status,0,result.stderr||result.stdout);
});
