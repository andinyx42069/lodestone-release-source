'use strict';
const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),vm=require('node:vm');
const build=require('./build-source.cjs'),makeReport=require('./synthetic-report.cjs');
const {chromium}=require('playwright');
const clone=value=>JSON.parse(JSON.stringify(value));
const checks=[];

// Exercise the built saving function with a transactional writer. The durable
// file changes only on successful close; failure injection also covers abort.
function fixture(options={}){
 const original={format:'lodestone.falls',version:1,building:'community',falls:[{recordId:'synthetic-cleanup-1',resident:'Cleanup Resident',note:'Previously saved'}],audit:[]};
 let disk=JSON.stringify(original),mtime=10;
 const current=clone(original);current.falls[0].note='Current unsaved work';
 const L={store:current,revision:4,dirty:true,writing:null,readOnly:false,settingsFilePending:true,
  recordBaseline:'old-baseline',savedAt:'2026-11-17T12:00:00Z',pendingDownload:3,
  diskVersion:{size:Buffer.byteLength(disk),lastModified:mtime}};
 const stats={writes:0,closes:0,aborts:0,opened:0,statusCalls:0,notices:[],pending:null};
 const failure=Error('Original '+(options.fail||'save')+' failure'),abortFailure=Error('Secondary abort failure');
 function failed(error,synchronous){if(synchronous)throw error;return Promise.reject(error);}
 L.handle={queryPermission:async()=> 'granted',requestPermission:async()=> 'granted',
  getFile:async()=>{const snapshot=disk,fileTime=mtime;return {size:Buffer.byteLength(snapshot),lastModified:fileTime,text:async()=>snapshot};},
  createWritable:async()=>{
   stats.opened++;
   return {
    write(body){stats.writes++;stats.pending=body;
     if(options.fail==='write')return failed(failure,options.sync);
     if(options.queueChange&&stats.writes===1){L.store.falls[0].note='Edit queued during save';L.revision++;}
     return Promise.resolve();
    },
    close(){stats.closes++;
     if(options.fail==='close')return failed(failure,options.sync);
     disk=stats.pending;stats.pending=null;mtime++;return Promise.resolve();
    },
    abort(){stats.aborts++;
     if(options.abortFails)return failed(abortFailure,options.abortSync);
     stats.pending=null;return Promise.resolve();
    }
   };
  }};
 const box={FallsSecurity:{fileFormat(v){if(v.format!=='lodestone.falls'||v.version!==1)throw Error('Unsupported falls file format or version.');return 'current';},parse:JSON.parse,store:v=>v},Promise,Date,Error,setTimeout,clearTimeout,FMS_SAMPLE:false,isHistoricalPreview:()=>false,LOCAL:L,LOCALS:{community:L},store:L.store,SAVE_FAILURE_NOTICES:[],
  residentState:data=>JSON.stringify(data.falls),dfStatus(){stats.statusCalls++;},
  notice(...args){stats.notices.push(args);const node={parentNode:{removeChild(item){item.parentNode=null;}},classList:{toggle(){}}};return node;}};
 vm.createContext(box);
 for(const name of ['messageText','ownsLocalSave','syncSaveFailureNotices','saveFailureNotice','clearSaveFailureNotices','hasUnsavedChanges','writeLocal','saveLocal'])vm.runInContext(build.fn(name),box);
 return{box,L,stats,failure,abortFailure,originalDisk:disk,disk:()=>disk};
}
async function test(name,run){await run();checks.push(name);}

async function savingChecks(){
 await test('successful native save closes without abort and retains current data',async()=>{
  const f=fixture(),expected=clone(f.L.store);
  await f.box.writeLocal();
  assert.deepEqual(JSON.parse(f.disk()),expected);assert.equal(f.stats.aborts,0);assert.equal(f.stats.closes,1);
  assert.equal(f.L.dirty,false);assert.equal(f.L.writing,null);assert.equal(f.L.settingsFilePending,false);
  assert.equal(f.L.pendingDownload,null);assert.equal(f.L.recordBaseline,JSON.stringify(expected.falls));
  assert.notEqual(f.L.savedAt,'2026-11-17T12:00:00Z');assert.equal(f.box.hasUnsavedChanges(),false);
 });
 for(const fail of ['write','close'])for(const sync of [false,true])for(const abortMode of ['ok','reject','throw']){
  await test(fail+' '+(sync?'synchronous':'rejected')+' failure; abort '+abortMode+' retains original error and unsaved data',async()=>{
   const f=fixture({fail,sync,abortFails:abortMode!=='ok',abortSync:abortMode==='throw'}),before=clone(f.L.store);
   await assert.rejects(f.box.writeLocal(),error=>error===f.failure);
   assert.equal(f.stats.aborts,1);assert.equal(f.stats.closes,fail==='write'?0:1);
   assert.equal(f.disk(),f.originalDisk);assert.deepEqual(f.L.store,before);assert.equal(f.L.dirty,true);
   assert.equal(f.L.writing,null);assert.equal(f.L.recordBaseline,'old-baseline');
   assert.equal(f.L.savedAt,'2026-11-17T12:00:00Z');assert.equal(f.L.settingsFilePending,true);
   assert.equal(f.L.pendingDownload,3);assert.equal(f.box.hasUnsavedChanges(),true);
  });
 }
 await test('saveLocal keeps dirty status and useful original close error when abort also fails',async()=>{
  const f=fixture({fail:'close',abortFails:true});f.L.dirty=false;
  await f.box.saveLocal();
  assert.equal(f.stats.aborts,1);assert.equal(f.disk(),f.originalDisk);assert.equal(f.L.dirty,true);
  assert.equal(f.stats.notices.length,1);assert.equal(f.stats.notices[0][1],'Changes not saved.');
  assert.equal(f.stats.notices[0][2],' Your changes are still here. Choose Save a copy.');
  assert(f.stats.notices[0][4].includes(f.failure.message));
  assert(!f.stats.notices[0][4].includes(f.abortFailure.message));assert(f.stats.notices[0][2].includes('Save a copy'));
 });
 await test('edits made during native saving remain queued and both revisions finish saving',async()=>{
  const f=fixture({queueChange:true});await f.box.writeLocal();
  assert.equal(f.stats.writes,2);assert.equal(f.stats.closes,2);assert.equal(f.stats.aborts,0);
  assert.equal(JSON.parse(f.disk()).falls[0].note,'Edit queued during save');assert.equal(f.L.dirty,false);
  assert.equal(f.L.writing,null);assert.equal(f.box.hasUnsavedChanges(),false);
 });
}

async function downloadChecks(){
 const browser=await chromium.launch({channel:process.env.FALLS_TEST_BROWSER||(process.platform==='win32'?'msedge':'chromium'),args:['--mute-audio']});
 const origin='http://127.0.0.1:4328',errors=[],outside=[],csp=[];
 const cx=await browser.newContext({acceptDownloads:true,timezoneId:'America/New_York',serviceWorkers:'block'});
 try{
  await cx.setOffline(true);await cx.route(origin+'/**',route=>route.fulfill({contentType:'text/html',body:build.html}));
  await cx.addInitScript(()=>{
   window.showOpenFilePicker=undefined;window.showSaveFilePicker=undefined;
   const create=URL.createObjectURL,revoke=URL.revokeObjectURL;
   window.__cleanupUrls=[];
   URL.createObjectURL=function(blob){const url=create.call(URL,blob);__cleanupUrls.push({url,type:blob.type,revokes:0});return url;};
   URL.revokeObjectURL=function(url){const item=__cleanupUrls.find(x=>x.url===url);if(item)item.revokes++;return revoke.call(URL,url);};
   document.addEventListener('securitypolicyviolation',event=>{(window.__cleanupCsp||(window.__cleanupCsp=[])).push(event.violatedDirective);});
  });
  const p=await cx.newPage();p.setDefaultTimeout(15000);
  p.on('pageerror',error=>errors.push(error.message));
  p.on('request',request=>{if(/^https?:/.test(request.url())&&!request.url().startsWith(origin+'/'))outside.push(request.url());});
  p.on('dialog',dialog=>dialog.accept(dialog.type()==='prompt'?'Fictional reviewer':undefined));
  await require('./fixture-categories.cjs')(p);
  await p.clock.install({time:new Date('2026-11-18T17:00:00Z')});
  await p.goto(origin+'/app.html?b=community');
  await p.locator('#fileinput').setInputFiles({name:'fictional-cleanup.json',mimeType:'application/json',
   buffer:Buffer.from(JSON.stringify({format:'lodestone.falls',version:1,building:'community',tracking:'off',falls:[],audit:[],excelData:{}}))});
  await p.waitForFunction(()=>document.querySelector('#dftext').textContent.includes('fictional-cleanup.json'));
  await p.locator('#fileinput').setInputFiles({name:'fictional-cleanup.pdf',mimeType:'application/pdf',
   buffer:makeReport({resident:'Cleanup Resident (SYN1)',narrative:'Fictional temporary-resource sentinel.'})});
  for(let i=0;i<200;i++){
   await p.__answerFixtureCategories();
   if(await p.locator('#importdetails').isVisible()&&!await p.locator('#fms-report-status').textContent().then(s=>s.startsWith('Reading')))break;
   await p.waitForTimeout(50);
  }
  assert(await p.locator('#importdetails').isVisible(),'real synthetic PDF reached Import details: '+JSON.stringify({notices:await p.locator('#notices').textContent(),status:await p.locator('#fms-report-status').textContent(),errors,dialogs:await p.locator('dialog[open]').allTextContents()}));
  assert.equal(await p.locator('#logbody .lrow').count(),1);
  await p.locator('#importdetails').click();
  await p.locator('#imppanel details>summary').click();
  await p.clock.pauseAt(new Date('2026-11-18T17:01:00Z'));
  const beforeStatus=await p.locator('#dftext').textContent(),downloaded=[];
  p.on('download',download=>downloaded.push(download));
  const urls=[],bytes=[];
  for(let attempt=0;attempt<2;attempt++){
   const waiting=p.waitForEvent('download');await p.locator('#dljson').click();const download=await waiting;
   assert.equal(download.suggestedFilename(),'falls-import-community-2026-11-18.json');
   bytes.push(fs.readFileSync(await download.path()));
   urls.push(await p.evaluate(()=>__cleanupUrls.filter(x=>x.type==='application/json').at(-1).url));
  }
  await test('real Import-details downloads retain filename and complete parsed fictional report bytes',async()=>{
   assert(bytes[0].equals(bytes[1]));const parsed=JSON.parse(bytes[0]);assert.equal(parsed.records.length,1);
   assert(bytes[0].includes(Buffer.from('Cleanup Resident')));assert(bytes[0].includes(Buffer.from('Fictional temporary-resource sentinel.')));
   assert.equal(bytes[0].toString(),JSON.stringify(parsed,null,2));assert.notEqual(urls[0],urls[1]);
   assert.equal(await p.locator('#dftext').textContent(),beforeStatus);assert.equal(await p.locator('#logbody .lrow').count(),1);
  });
  await p.clock.runFor(59999);
  await test('each actual export URL remains readable for the established 60-second JSON download interval',async()=>{
   const state=await p.evaluate(async urls=>Promise.all(urls.map(async url=>({url,revokes:__cleanupUrls.find(x=>x.url===url).revokes,text:await(await fetch(url)).text()}))),urls);
   for(const item of state){assert.equal(item.revokes,0);assert.equal(item.text,bytes[0].toString());}
  });
  await p.clock.runFor(1);
  await test('both completed export URLs are revoked once at expiry without deleting completed downloads',async()=>{
   const state=await p.evaluate(async urls=>Promise.all(urls.map(async url=>{let readable=true;try{await(await fetch(url)).arrayBuffer();}catch{readable=false;}return{revokes:__cleanupUrls.find(x=>x.url===url).revokes,readable};})),urls);
   for(const item of state){assert.equal(item.revokes,1);assert.equal(item.readable,false);}
   for(let i=0;i<downloaded.length;i++)assert(fs.readFileSync(await downloaded[i].path()).equals(bytes[i]));
  });
  await test('a synchronous download-click failure releases the report URL immediately and preserves its error',async()=>{
   const result=await p.evaluate(()=>{
    const original=HTMLAnchorElement.prototype.click,error=Error('Synthetic anchor-click failure');let caught=false;
    HTMLAnchorElement.prototype.click=function(){if(this.download.startsWith('falls-import-'))throw error;return original.call(this);};
    try{document.querySelector('#dljson').onclick({preventDefault(){}});}catch(actual){caught=actual===error;}
    finally{HTMLAnchorElement.prototype.click=original;}
    const item=__cleanupUrls.filter(x=>x.type==='application/json').at(-1);return{caught,url:item.url,revokes:item.revokes};
   });
   assert.equal(result.caught,true);assert.equal(result.revokes,1);assert(!urls.includes(result.url));
   await p.clock.runFor(60000);
   assert.equal(await p.evaluate(url=>__cleanupUrls.find(x=>x.url===url).revokes,result.url),1);
   assert.equal(downloaded.length,2);assert.equal(await p.locator('#dftext').textContent(),beforeStatus);
  });
  csp.push(...await p.evaluate(()=>window.__cleanupCsp||[]));
  assert.deepEqual(errors,[]);assert.deepEqual(outside,[]);assert.deepEqual(csp,[]);
 }finally{await cx.close();await browser.close();}
}

(async()=>{await savingChecks();await downloadChecks();
 console.log('PASS: '+checks.length+' temporary-resource cases; real Import-details download bytes and bounded URL lifetime, immediate failed-click cleanup, native write/close abort with original-error preservation, unchanged dirty/data/queued-save semantics ('+build.relative+'). Browser/OS secure erasure is not asserted.');
})().catch(error=>{console.error(error.stack);process.exitCode=1;});
