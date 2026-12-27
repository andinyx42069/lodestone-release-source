import test from 'node:test';
import assert from 'node:assert/strict';
import {createStore,residentKey} from '../src/model.mjs';
import {createSample} from '../src/sample.mjs';
import {createFileSession,parseBuildingFile,validateFile,MAX_FILE_BYTES} from '../src/persistence.mjs';

const tick=()=>new Promise(resolve=>setTimeout(resolve,0));
const deferred=()=>{let resolve,reject;const promise=new Promise((a,b)=>{resolve=a;reject=b;});return {promise,resolve,reject};};
function building(id='TEST-BUILDING'){
 const store=createStore({facility:{id,name:'Lodestone Commons'}}),key=residentKey(id,'TESTRES01');
 store.residents[key]={key,pccId:'TESTRES01',name:'Test, Resident 01',unit:'Unit 1',room:'101',longStay:false};
 return store;
}
const serialize=store=>JSON.stringify(store,null,2)+'\n';
function fileHandle(name,text=''){
 const state={text,writes:0,aborts:0,reads:0,failWrite:false,corrupt:false,readErrors:[],beforeClose:null};
 return {name,state,permission:'granted',requests:0,queries:0,requestPermission:async function(){this.requests++;return this.permission;},queryPermission:async function(){this.queries++;return this.permission;},
  async getFile(){state.reads++;if(state.readErrors.length)throw state.readErrors.shift();return {size:new TextEncoder().encode(state.text).byteLength,text:async()=>state.text};},
  async createWritable(){state.writes++;let pending;return {async write(value){if(state.failWrite)throw new Error('Write failed');pending=value;},async close(){if(state.beforeClose)await state.beforeClose();state.text=state.corrupt?'unverified external text':pending;},async abort(){state.aborts++;}};}
 };
}
function lockManager(){const active=new Set();return {active,request(name,options,callback){if(active.has(name))return Promise.resolve(callback(null));active.add(name);return Promise.resolve(callback({name})).finally(()=>active.delete(name));}};}
function fakePreferences(){
 const values=new Map();let initialized=false;
 return {values,open(){const req={};queueMicrotask(()=>{const db={close(){},createObjectStore(){initialized=true;},transaction(){const tx={objectStore(){return {get(key){return op(()=>values.get(key));},put(value,key){return op(()=>{values.set(key,value);return key;});},delete(key){return op(()=>values.delete(key));}};}};function op(action){const operation={};queueMicrotask(()=>{operation.result=action();operation.onsuccess?.();queueMicrotask(()=>tx.oncomplete?.());});return operation;}return tx;}};req.result=db;if(!initialized)req.onupgradeneeded?.();req.onsuccess?.();});return req;}};
}
function environment(options={}){
 const descriptors=Object.fromEntries(['window','navigator','document','indexedDB'].map(name=>[name,Object.getOwnPropertyDescriptor(globalThis,name)]));
 const locks=options.locks===false?undefined:options.locks??lockManager(),win=options.window??{};
 Object.defineProperty(globalThis,'window',{configurable:true,writable:true,value:win});
 Object.defineProperty(globalThis,'navigator',{configurable:true,writable:true,value:{locks}});
 Object.defineProperty(globalThis,'document',{configurable:true,writable:true,value:options.document??{}});
 Object.defineProperty(globalThis,'indexedDB',{configurable:true,writable:true,value:options.indexedDB});
 return {locks,restore(){for(const [name,descriptor]of Object.entries(descriptors)){if(descriptor)Object.defineProperty(globalThis,name,descriptor);else delete globalThis[name];}}};
}
async function nativeSession(store,handle,options={}){
 const env=environment({window:{showOpenFilePicker:async()=>[handle],showSaveFilePicker:async()=>handle},...options});
 let current=store;const session=createFileSession({getStore:()=>current});
 await session.open();return {session,env,get store(){return current;},set store(next){current=next;},async close(){await session.close();env.restore();}};
}

test('file validation rejects prototype properties, wrong identity and malformed clinical rows',()=>{
 assert.throws(()=>parseBuildingFile('{"__proto__":{"polluted":true}}'),/unsupported property/);
 assert.equal({}.polluted,undefined);
 const good=building();assert.equal(validateFile(good),good);
 const bad=structuredClone(good);bad.residents[Object.keys(bad.residents)[0]].pccId='OTHER';assert.throws(()=>validateFile(bad),/identity/);
 const shifts=structuredClone(good);shifts.settings.shifts[0].start='29:00';assert.throws(()=>validateFile(shifts),/shift/);
 const row={key:'engine-key',residentKey:Object.keys(good.residents)[0],date:'2026-11-14',time:'15:00',behaviors:['Pacing'],interventions:[{name:'Toilet',outcome:'Better'}]};
 good.behaviors.push(row,{...row});assert.throws(()=>validateFile(good),/repeated/);
 good.behaviors.pop();good.behaviors[0].interventions[0].outcome='invented';assert.throws(()=>validateFile(good),/charting/);
});
test('file byte limit and pathological nesting fail before use',()=>{
 assert.throws(()=>parseBuildingFile(' '.repeat(MAX_FILE_BYTES+1)),/30 MB/);
 const data=building();let nested=data;for(let n=0;n<40;n++){nested.extra={};nested=nested.extra;}assert.throws(()=>validateFile(data),/complex/);
});
test('native save verifies the selected file and subsequent review/settings changes auto-save',async()=>{
 const store=building(),handle=fileHandle('Lodestone Commons.json'),env=environment({window:{showSaveFilePicker:async()=>handle}});
 const states=[],session=createFileSession({getStore:()=>store,onState:s=>states.push(s)});
 try{session.changed();await session.save('connect');assert.equal(handle.state.writes,1);assert.deepEqual(parseBuildingFile(handle.state.text),store);assert.equal(session.state.dirty,false);assert.ok(session.state.savedAt);store.settings.showNames=true;await session.changed();assert.equal(handle.state.writes,2);assert.equal(parseBuildingFile(handle.state.text).settings.showNames,true);assert.ok(states.some(s=>s.busy&&s.dirty));}
 finally{await session.close();env.restore();}
});
test('external changes block both the first and already queued save without overwriting',async()=>{
 const store=building(),handle=fileHandle('Lodestone Commons.json',serialize(store)),ctx=await nativeSession(store,handle);
 try{store.settings.showNames=true;handle.state.text='outside editor owns this version';const results=await Promise.allSettled([ctx.session.save(),ctx.session.save()]);assert.ok(results.every(r=>r.status==='rejected'));assert.equal(handle.state.writes,0);assert.equal(handle.state.text,'outside editor owns this version');assert.equal(ctx.session.state.readOnly,true);const state=ctx.session.state;assert.throws(()=>ctx.session.changed(),/read only/);assert.deepEqual(ctx.session.state,state);}
 finally{await ctx.close();}
});
test('one building lock coordinates different filenames and releases for a later editing tab',async()=>{
 const store=building(),first=fileHandle('Lodestone Commons.json',serialize(store)),second=fileHandle('Lodestone Commons copy.json',serialize(store));let chosen=first;
 const env=environment({window:{showOpenFilePicker:async()=>[chosen]}}),a=createFileSession({getStore:()=>store}),b=createFileSession({getStore:()=>store});
 try{await a.open();chosen=second;await b.open();assert.equal(a.state.readOnly,false);assert.equal(b.state.readOnly,true);await assert.rejects(b.save(),/read only/);assert.equal(second.state.writes,0);await a.close();await tick();await b.open();assert.equal(b.state.readOnly,false);}
 finally{await a.close();await b.close();env.restore();}
});
test('a native file opens read only when browser coordination is unavailable',async()=>{
 const store=building(),handle=fileHandle('Lodestone Commons.json',serialize(store)),ctx=await nativeSession(store,handle,{locks:false});
 try{assert.equal(ctx.session.state.readOnly,true);assert.equal(ctx.session.canChange(),false);await assert.rejects(ctx.session.save(),/read only/);}
 finally{await ctx.close();}
});
test('fallback download stays dirty until the exact current copy is confirmed',async()=>{
 const store=building(),env=environment(),downloads=[],session=createFileSession({getStore:()=>store,downloadFile:async(text,name)=>downloads.push({text,name})});
 try{session.changed();await assert.rejects(session.save('confirm-copy'),/Download the current/);await session.save();assert.equal(downloads.length,1);assert.equal(session.state.dirty,true);assert.equal(session.state.pendingDownload,true);assert.match(session.state.pendingDownloadName,/\d{4}-\d{2}-\d{2}.*\.json$/);await session.save('confirm-copy');assert.equal(session.state.dirty,false);assert.equal(session.state.pendingDownload,false);store.settings.showNames=true;session.changed();await session.save('copy');store.residents[Object.keys(store.residents)[0]].longStay=true;await assert.rejects(session.save('confirm-copy'),/Download the current/);assert.equal(session.state.dirty,true);}
 finally{await session.close();env.restore();}
});
test('a connected clean file stays clean across repeated backup confirmations before and after a verified save',async()=>{
 let store=building();
 const handle=fileHandle('Lodestone Commons.json',serialize(store)),env=environment({window:{showOpenFilePicker:async()=>[handle]}}),downloads=[];
 const session=createFileSession({getStore:()=>store,downloadFile:text=>downloads.push(text)});
 try{
  store=await session.open();
  for(const saved of [false,true]){
   if(saved){store.settings.showNames=true;await session.save();}
   const original=handle.state.text;
   for(let i=0;i<2;i++){
    await session.save('copy');
    assert.equal(session.state.pendingDownload,true);
    assert.equal(session.state.dirty,false);
    await session.save('confirm-copy');
    assert.equal(session.state.pendingDownload,false);
    assert.equal(session.state.dirty,false);
    assert.equal(session.state.fileName,handle.name);
    assert.equal(handle.state.text,original);
    assert.equal(handle.state.writes,Number(saved));
    assert.deepEqual(parseBuildingFile(downloads.at(-1)),store);
   }
  }
 }finally{await session.close();env.restore();}
});
test('confirming a downloaded copy cannot clear unsaved edits of a connected native file',async()=>{
 const store=building(),handle=fileHandle('Lodestone Commons.json',serialize(store)),env=environment({window:{showOpenFilePicker:async()=>[handle]}}),session=createFileSession({getStore:()=>store,downloadFile:()=>{}});
 try{await session.open();store.settings.showNames=true;await session.save('copy');await session.save('confirm-copy');assert.equal(session.state.dirty,true);assert.equal(handle.state.writes,0);}
 finally{await session.close();env.restore();}
});
test('two rapid first-save clicks share a picker and preserve current building data',async()=>{
 const store=building(),handle=fileHandle('Lodestone Commons.json'),chosen=deferred();let calls=0;const env=environment({window:{showSaveFilePicker:()=>{calls++;return chosen.promise;}}}),session=createFileSession({getStore:()=>store});
 try{session.changed();const a=session.save(),b=session.save();assert.equal(calls,1);chosen.resolve(handle);await Promise.all([a,b]);assert.deepEqual(parseBuildingFile(handle.state.text),store);assert.equal(session.state.dirty,false);}
 finally{await session.close();env.restore();}
});
test('save queue retains edits arriving while an earlier write is pending',async()=>{
 const store=building(),handle=fileHandle('Lodestone Commons.json',serialize(store)),ctx=await nativeSession(store,handle),gate=deferred(),entered=deferred();
 handle.state.beforeClose=async()=>{handle.state.beforeClose=null;entered.resolve();await gate.promise;};
 try{store.settings.showNames=true;const first=ctx.session.save();await entered.promise;store.residents[Object.keys(store.residents)[0]].longStay=true;const second=ctx.session.save();gate.resolve();await Promise.all([first,second]);const saved=parseBuildingFile(handle.state.text);assert.equal(saved.settings.showNames,true);assert.equal(saved.residents[Object.keys(saved.residents)[0]].longStay,true);assert.equal(handle.state.writes,2);assert.equal(ctx.session.state.dirty,false);}
 finally{gate.resolve();await ctx.close();}
});
test('opening another file waits for old-handle writes and never redirects their payload',async()=>{
 const store=building(),other=building('TEST-OTHER'),a=fileHandle('Lodestone Commons.json',serialize(store)),b=fileHandle('Other building.json',serialize(other));let chosen=a;
 const env=environment({window:{showOpenFilePicker:async()=>[chosen]}}),session=createFileSession({getStore:()=>store}),gate=deferred(),entered=deferred();
 try{await session.open();a.state.beforeClose=async()=>{entered.resolve();await gate.promise;};store.settings.showNames=true;const saving=session.save();await entered.promise;chosen=b;const opening=session.open();assert.equal(session.canChange(),false);gate.resolve();await saving;const opened=await opening;assert.equal(opened.facility.id,'TEST-OTHER');assert.equal(a.state.writes,1);assert.equal(parseBuildingFile(a.state.text).settings.showNames,true);assert.equal(b.state.writes,0);assert.deepEqual(parseBuildingFile(b.state.text),other);}
 finally{gate.resolve();await session.close();env.restore();}
});
test('write failure aborts and retains dirty state, then a healthy retry succeeds',async()=>{
 const store=building(),handle=fileHandle('Lodestone Commons.json',serialize(store)),ctx=await nativeSession(store,handle),original=handle.state.text;
 try{store.settings.showNames=true;handle.state.failWrite=true;await assert.rejects(ctx.session.save(),/Write failed/);assert.equal(handle.state.aborts,1);assert.equal(handle.state.text,original);assert.equal(ctx.session.state.dirty,true);handle.state.failWrite=false;await ctx.session.save();assert.equal(ctx.session.state.dirty,false);assert.equal(parseBuildingFile(handle.state.text).settings.showNames,true);}
 finally{await ctx.close();}
});
test('failed post-write verification becomes read only instead of blind retry',async()=>{
 const store=building(),handle=fileHandle('Lodestone Commons.json',serialize(store)),ctx=await nativeSession(store,handle);
 try{store.settings.showNames=true;handle.state.corrupt=true;await assert.rejects(ctx.session.save(),/could not be verified/);assert.equal(ctx.session.state.readOnly,true);assert.equal(ctx.session.state.dirty,true);const writes=handle.state.writes;await assert.rejects(ctx.session.save(),/read only/);assert.equal(handle.state.writes,writes);}
 finally{await ctx.close();}
});
test('save picker cancellation retains changes and does not poison the next save',async()=>{
 const store=building(),handle=fileHandle('Lodestone Commons.json');let canceled=true;
 const env=environment({window:{showSaveFilePicker:async()=>{if(canceled)throw new DOMException('Canceled','AbortError');return handle;}}}),session=createFileSession({getStore:()=>store});
 try{session.changed();await assert.rejects(session.save(),{name:'AbortError'});assert.equal(session.state.dirty,true);assert.equal(handle.state.writes,0);canceled=false;await session.save();assert.equal(session.state.dirty,false);}
 finally{await session.close();env.restore();}
});
test('choosing another building as save target cannot overwrite it',async()=>{
 const store=building(),other=building('TEST-OTHER'),handle=fileHandle('Other building.json',serialize(other)),original=handle.state.text;
 const env=environment({window:{showSaveFilePicker:async()=>handle}}),session=createFileSession({getStore:()=>store});
 try{session.changed();await assert.rejects(session.save(),/for this building/);assert.equal(handle.state.writes,0);assert.equal(handle.state.text,original);assert.equal(session.state.dirty,true);}
 finally{await session.close();env.restore();}
});
test('brief unreadable native file retries without a write or false data loss',async()=>{
 const store=building(),handle=fileHandle('Lodestone Commons.json',serialize(store));handle.state.readErrors=[new DOMException('Temporarily unreadable','NotReadableError')];
 const ctx=await nativeSession(store,handle);
 try{assert.equal(handle.state.reads,2);assert.equal(ctx.session.state.readOnly,false);assert.equal(handle.state.writes,0);}
 finally{await ctx.close();}
});
test('remember stores only a file handle reference, can reopen and removes it when disabled',async()=>{
 const store=building(),handle=fileHandle('Lodestone Commons.json',serialize(store)),db=fakePreferences(),env=environment({window:{showOpenFilePicker:async()=>[handle]},indexedDB:db}),a=createFileSession({getStore:()=>store}),b=createFileSession({getStore:()=>store});
 try{await a.open();assert.equal(db.values.size,1);assert.equal(db.values.get('remembered-file').handle,handle);assert.equal(Object.keys(db.values.get('remembered-file')).length,3);await a.close();await tick();const prior=await b.remembered();assert.equal(prior.name,handle.name);const opened=await prior.open();assert.deepEqual(opened,store);await b.setRemember(false);assert.deepEqual(db.values.get('remembered-file'),{remember:false,handle:null,name:''});assert.equal(await b.remembered(),null);assert.equal(b.state.remember,false);}
 finally{await a.close();await b.close();env.restore();}
});
test('denied remembered-file permission preserves the current session',async()=>{
 const store=building(),handle=fileHandle('Lodestone Commons.json',serialize(store)),db=fakePreferences();db.values.set('remembered-file',{handle,name:handle.name});handle.permission='denied';
 const env=environment({indexedDB:db}),session=createFileSession({getStore:()=>store});
 try{const prior=await session.remembered();await assert.rejects(prior.open(),/not granted/);assert.equal(session.state.fileName,'');assert.equal(session.state.busy,false);assert.equal(handle.state.reads,0);}
 finally{await session.close();env.restore();}
});
test('closed sessions reject mutations and sample sessions never write resident files',async()=>{
 const store=building(),env=environment(),downloads=[],closed=createFileSession({getStore:()=>store,downloadFile:()=>downloads.push(1)}),sample=createFileSession({getStore:()=>store,sample:true,downloadFile:()=>downloads.push(1)});
 try{await closed.close();assert.throws(()=>closed.changed(),/closed/);await assert.rejects(closed.save(),/closed/);assert.equal(closed.canChange(),false);await sample.save();sample.changed();assert.equal(await sample.open(),null);assert.equal(downloads.length,0);assert.equal(sample.state.message,'Fictional sample');}
 finally{await sample.close();env.restore();}
});
test('read-only conflict recovery downloads decisions without touching original or clearing dirty',async()=>{
 const store=building(),handle=fileHandle('Lodestone Commons.json',serialize(store)),downloads=[],env=environment({window:{showOpenFilePicker:async()=>[handle]}}),session=createFileSession({getStore:()=>store,downloadFile:text=>downloads.push(text)});
 try{await session.open();store.settings.showNames=true;handle.state.text='external file version';await assert.rejects(session.save(),/changed outside/);await session.save('copy');assert.equal(downloads.length,1);assert.equal(parseBuildingFile(downloads[0]).settings.showNames,true);await session.save('confirm-copy');assert.equal(session.state.dirty,true);assert.equal(session.state.readOnly,true);assert.equal(handle.state.writes,0);assert.equal(handle.state.text,'external file version');}
 finally{await session.close();env.restore();}
});
test('fallback open retains the chosen file and uses download instead of native writes',async()=>{
 const store=building(),text=serialize(store),file={name:'Lodestone Commons.json',size:text.length,text:async()=>text},downloads=[];
 const env=environment({document:{createElement(){const events={};return {files:[file],addEventListener(name,fn){events[name]=fn;},click(){queueMicrotask(()=>events.change());}};}}});
 let current=building('TEST-OTHER');const session=createFileSession({getStore:()=>current,downloadFile:text=>downloads.push(text)});
 try{current=await session.open();assert.equal(current.facility.id,store.facility.id);assert.equal(session.state.readOnly,false);current.settings.showNames=true;session.changed();await session.save();assert.equal(downloads.length,1);assert.equal(session.state.pendingDownload,true);assert.equal(session.state.dirty,true);}
 finally{await session.close();env.restore();}
});
test('remember-preference errors do not turn a verified file write into a failure',async()=>{
 const store=building(),handle=fileHandle('Lodestone Commons.json'),db={open(){const req={};queueMicrotask(()=>{req.error=new Error('Browser storage unavailable');req.onerror();});return req;}};
 const env=environment({window:{showSaveFilePicker:async()=>handle},indexedDB:db}),session=createFileSession({getStore:()=>store});
 try{session.changed();await session.save();assert.equal(session.state.message,'Saved');assert.equal(session.state.dirty,false);assert.equal(session.state.remember,false);assert.equal(handle.state.writes,1);await assert.rejects(session.setRemember(true),/could not remember/);}
 finally{await session.close();env.restore();}
});
test('canonical ordinary and out-of-date samples pass the full persisted-file contract',()=>{
 for(const outdatedOrders of [false,true]){const sample=createSample({outdatedOrders});assert.equal(validateFile(sample),sample);assert.deepEqual(parseBuildingFile(serialize(sample)),sample);assert.equal(new Set(sample.orders.map(o=>o.key)).size,sample.orders.length);}
});
test('already granted remembered files can open without requesting a new permission',async()=>{
 const store=building(),handle=fileHandle('Lodestone Commons.json',serialize(store)),db=fakePreferences();db.values.set('remembered-file',{remember:true,handle,name:handle.name});
 const env=environment({indexedDB:db}),session=createFileSession({getStore:()=>store});
 try{const prior=await session.remembered();assert.equal(await prior.permission(),'granted');const opened=await prior.open({requestPermission:false});assert.deepEqual(opened,store);assert.equal(handle.requests,0);assert.ok(handle.queries>=2);}
 finally{await session.close();env.restore();}
});
test('automatic remembered opening refuses changed permission without showing a prompt',async()=>{
 const store=building(),handle=fileHandle('Lodestone Commons.json',serialize(store)),db=fakePreferences();db.values.set('remembered-file',{remember:true,handle,name:handle.name});handle.permission='prompt';
 const env=environment({indexedDB:db}),session=createFileSession({getStore:()=>store});
 try{const prior=await session.remembered();assert.equal(await prior.permission(),'prompt');await assert.rejects(prior.open({requestPermission:false}),/not granted/);assert.equal(handle.requests,0);assert.equal(handle.state.reads,0);assert.equal(session.state.fileName,'');}
 finally{await session.close();env.restore();}
});
test('remember off survives a new session while retaining no file reference or report data',async()=>{
 const store=building(),db=fakePreferences(),env=environment({indexedDB:db}),a=createFileSession({getStore:()=>store}),b=createFileSession({getStore:()=>store});
 try{await a.setRemember(false);assert.equal(await b.remembered(),null);assert.equal(b.state.remember,false);assert.deepEqual(db.values.get('remembered-file'),{remember:false,handle:null,name:''});}
 finally{await a.close();await b.close();env.restore();}
});
