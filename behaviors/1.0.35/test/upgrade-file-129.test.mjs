import test from 'node:test';
import assert from 'node:assert/strict';
import * as M from '../src/model.mjs';
import {createFileSession,parseBuildingFile,validateFile} from '../src/persistence.mjs';

const bytes=value=>typeof value==='string'?new TextEncoder().encode(value):new Uint8Array(value);
const text=value=>new TextDecoder().decode(value);
const clone=value=>JSON.parse(JSON.stringify(value));
import {legacy} from './helpers/upgrade-129.mjs';

function file(name,content){const snapshot=bytes(content).slice();return {name,size:snapshot.byteLength,text:async()=>text(snapshot),arrayBuffer:async()=>snapshot.slice().buffer};}
function handle(name,content='',entry={}){
  const state={bytes:bytes(content).slice(),writes:0,aborts:0,reads:0,failWrite:false,failClose:false,corrupt:false,beforeClose:null,beforeRead:null};
  const result={name,entry,state,queryPermission:async()=> 'granted',requestPermission:async()=> 'granted',isSameEntry:async other=>other.entry===entry,
    async getFile(){state.reads++;await state.beforeRead?.(state.reads);return file(name,state.bytes);},
    async createWritable(){state.writes++;let pending;return {async write(value){if(state.failWrite)throw new Error('Test write failure');pending=bytes(value);},async close(){if(state.failClose)throw new Error('Test close failure');await state.beforeClose?.();state.bytes=state.corrupt?new Uint8Array([239,187,191,...pending]):pending;},async abort(){state.aborts++;}};}};
  return result;
}
function locks(){const active=new Set();return {active,request(name,options,callback){if(active.has(name))return Promise.resolve(callback(null));active.add(name);return Promise.resolve(callback({name})).finally(()=>active.delete(name));}};}
function preferences(value){return {open(){const request={};queueMicrotask(()=>{let tx;const db={close(){},transaction(){tx={objectStore(){return {get(){const operation={};queueMicrotask(()=>{operation.result=value;operation.onsuccess?.();queueMicrotask(()=>tx.oncomplete?.());});return operation;},put(next){value=next;return this.get();}};}};return tx;}};request.result=db;request.onsuccess?.();});return request;}};}
function environment({source,target,native=true,lock=locks(),remembered=null}={}){
  const old=Object.fromEntries(['window','document','navigator','indexedDB'].map(name=>[name,Object.getOwnPropertyDescriptor(globalThis,name)]));
  const selection={source,target},downloads=[];
  const win=native?{showOpenFilePicker:async()=>[selection.source],showSaveFilePicker:async()=>selection.target}:{};
  const doc={createElement(){const events=new Map();return {files:[selection.source],addEventListener(name,fn){events.set(name,fn);},click(){queueMicrotask(()=>events.get('change')());}};}};
  Object.defineProperty(globalThis,'window',{configurable:true,value:win});Object.defineProperty(globalThis,'document',{configurable:true,value:doc});Object.defineProperty(globalThis,'navigator',{configurable:true,value:{locks:lock}});Object.defineProperty(globalThis,'indexedDB',{configurable:true,value:remembered?preferences(remembered):undefined});
  return {win,selection,downloads,lock,downloadFile:async(value,name)=>downloads.push({value,name}),restore(){for(const [name,descriptor]of Object.entries(old)){if(descriptor)Object.defineProperty(globalThis,name,descriptor);else delete globalThis[name];}}};
}
async function opened(options={}){
  const original=bytes(options.original??JSON.stringify(legacy(),null,2)),source=options.source??handle('Test original V1.json',original),target=options.target??handle('Test upgraded V2.json');
  const env=environment({source,target,...options}),states=[];let store;
  const session=createFileSession({getStore:()=>store,onState:state=>states.push(state),downloadFile:env.downloadFile});store=await session.open();
  return {source,target,env,session,states,get store(){return store;},set store(value){store=value;},original,async close(){await session.close();env.restore();}};
}
function protectedOriginal(ctx){assert.deepEqual(ctx.source.state.bytes,ctx.original);assert.equal(ctx.source.state.writes,0);assert.equal(ctx.session.state.fileName,ctx.source.name);assert.equal(ctx.session.state.readOnly,true);assert.equal(ctx.session.state.upgradeRequired,true);assert.equal(ctx.session.state.dirty,false);assert.equal(ctx.session.state.savedAt,'');assert.equal(ctx.session.canChange(),false);}

for(const [label,raw,message] of [
  ['unreadable','{invalid',/This file can't be opened here\. It may be from a newer version\. Try behaviors\.lodestoneclinicalsystems\.com\./],
  ['invalid current file','{"format":"lodestone.behaviors","version":2}',/This file can't be opened here/],
  ['other Lodestone app','{"format":"lodestone.falls","version":1}',/Choose a saved Behaviors JSON file/]
]){
  test('Opening '+label+' leaves the original and session unchanged',async()=>{
    const ctx=await opened(),attempt=handle('Test file.json',raw);
    try{
      ctx.env.selection.source=attempt;
      await assert.rejects(ctx.session.open(),message);
      protectedOriginal(ctx);assert.equal(attempt.state.writes,0);
    }finally{await ctx.close();}
  });
}

test('legacy opening preserves BOM/source bytes and rich records while forcing view-only state',async()=>{
  const raw=JSON.stringify(legacy(),null,2),ctx=await opened({original:new Uint8Array([239,187,191,...bytes(raw)])});
  try{protectedOriginal(ctx);assert.equal(ctx.store.version,2);const inverse=clone(ctx.store);inverse.version=1;delete inverse.alerts;delete inverse.coverage.alerts;delete inverse.settings.alertRoles;assert.deepEqual(inverse,JSON.parse(raw));assert.ok(ctx.store.reviewDrafts);assert.ok(ctx.store.orders.some(row=>row.status==='Discontinued'));assert.equal(ctx.store.behaviors[1].documentedBy,'Test User');}
  finally{await ctx.close();}
});
test('every ordinary save mode and forced mutation refuses legacy in-place writes',async()=>{
  const ctx=await opened();try{for(const mode of ['save','connect','copy','confirm-copy'])await assert.rejects(ctx.session.save(mode),/upgraded copy/);assert.throws(()=>ctx.session.changed(),/read only/);protectedOriginal(ctx);assert.equal(ctx.target.state.writes,0);assert.equal(ctx.env.downloads.length,0);}finally{await ctx.close();}
});
test('verified native upgraded copy retains all saved fields, then ordinary edits save only to the new file',async()=>{
  const ctx=await opened();try{const expected=parseBuildingFile(text(ctx.original));ctx.store.settings.customSetting={test:'Forced RAM edit must not enter first copy'};const next=await ctx.session.saveUpgradedCopy();assert.deepEqual(next,expected);assert.deepEqual(parseBuildingFile(text(ctx.target.state.bytes)),expected);assert.deepEqual(ctx.source.state.bytes,ctx.original);assert.equal(ctx.source.state.writes,0);assert.equal(ctx.session.state.fileName,ctx.target.name);assert.equal(ctx.session.state.upgradeRequired,false);assert.equal(ctx.session.state.readOnly,false);assert.ok(ctx.session.state.savedAt);ctx.store=next;ctx.store.settings.showNames=false;await ctx.session.changed();assert.equal(ctx.target.state.writes,2);assert.equal(parseBuildingFile(text(ctx.target.state.bytes)).settings.showNames,false);assert.deepEqual(ctx.source.state.bytes,ctx.original);}finally{await ctx.close();}
});
test('same entry with a different handle/name and every nonempty target refuse without a write',async()=>{
  const ctx=await opened();try{ctx.env.selection.target=handle('Test alias name.json','',ctx.source.entry);await assert.rejects(ctx.session.saveUpgradedCopy(),/original file/);for(const content of [' ','Test existing text',JSON.stringify(M.createStore())]){const target=handle('Test existing destination.json',content);ctx.env.selection.target=target;await assert.rejects(ctx.session.saveUpgradedCopy(),/new empty file/);assert.deepEqual(target.state.bytes,bytes(content));assert.equal(target.state.writes,0);protectedOriginal(ctx);}}finally{await ctx.close();}
});
test('an empty different file entry is allowed even when its filename matches the original',async()=>{
  const ctx=await opened({target:handle('Test original V1.json')});try{const next=await ctx.session.saveUpgradedCopy();assert.equal(next.version,2);assert.equal(ctx.target.state.writes,1);assert.equal(ctx.source.state.writes,0);assert.deepEqual(ctx.source.state.bytes,ctx.original);assert.equal(ctx.session.state.upgradeRequired,false);}finally{await ctx.close();}
});
test('picker cancellation leaves the original active, clean and read-only',async()=>{
  const ctx=await opened();try{ctx.env.win.showSaveFilePicker=async()=>{throw new DOMException('Test canceled','AbortError');};await assert.rejects(ctx.session.saveUpgradedCopy(),{name:'AbortError'});protectedOriginal(ctx);assert.equal(ctx.target.state.writes,0);assert.equal(ctx.session.state.busy,false);}finally{await ctx.close();}
});
for(const failure of ['failWrite','failClose','corrupt'])test('upgrade '+failure+' never adopts the target or reports Saved',async()=>{
  const ctx=await opened();try{ctx.target.state[failure]=true;await assert.rejects(ctx.session.saveUpgradedCopy(),/Test .* failure|could not be verified/);protectedOriginal(ctx);assert.equal(ctx.session.state.busy,false);assert.equal(ctx.states.some(state=>state.savedAt),false);if(failure!=='corrupt')assert.equal(ctx.target.state.aborts,1);}finally{await ctx.close();}
});
test('original-byte change before copying blocks the write even when decoded JSON is identical',async()=>{
  const ctx=await opened();try{ctx.source.state.bytes=new Uint8Array([239,187,191,...ctx.original]);await assert.rejects(ctx.session.saveUpgradedCopy(),/original file changed/);assert.equal(ctx.target.state.writes,0);assert.equal(ctx.session.state.fileName,ctx.source.name);assert.equal(ctx.session.state.readOnly,true);}finally{await ctx.close();}
});
test('original-byte change during destination close leaves the original session active and guarded',async()=>{
  const ctx=await opened();try{ctx.target.state.beforeClose=()=>{ctx.source.state.bytes=new Uint8Array([239,187,191,...ctx.original]);};await assert.rejects(ctx.session.saveUpgradedCopy(),/original file changed/);assert.equal(ctx.source.state.writes,0);assert.equal(ctx.session.state.fileName,ctx.source.name);assert.equal(ctx.session.state.upgradeRequired,true);assert.equal(ctx.session.state.savedAt,'');}finally{await ctx.close();}
});
test('destination becoming nonempty during preflight is never overwritten',async()=>{
  const ctx=await opened();try{ctx.target.state.beforeRead=count=>{if(count===2)ctx.target.state.bytes=bytes('Test outside destination change');};await assert.rejects(ctx.session.saveUpgradedCopy(),/destination changed/);assert.equal(ctx.target.state.writes,0);assert.equal(text(ctx.target.state.bytes),'Test outside destination change');protectedOriginal(ctx);}finally{await ctx.close();}
});
test('another same-building tab lock prevents native copy/adoption without blocking viewing',async()=>{
  const lock=locks();lock.active.add('lodestone-behaviors:TEST-UPGRADE-129');const ctx=await opened({lock});try{protectedOriginal(ctx);await assert.rejects(ctx.session.saveUpgradedCopy(),/Another tab/);assert.equal(ctx.target.state.writes,0);protectedOriginal(ctx);}finally{await ctx.close();}
});
for(const proof of ['missing','throwing','null','undefined'])test('native upgrade '+proof+' identity proof refuses before any destination write',async()=>{
  const ctx=await opened();try{if(proof==='missing')delete ctx.source.isSameEntry;else ctx.source.isSameEntry=async()=>{if(proof==='throwing')throw new Error('Test identity proof failure');return proof==='null'?null:undefined;};await assert.rejects(ctx.session.saveUpgradedCopy(),/original file|Test identity proof failure/);assert.equal(ctx.target.state.writes,0);protectedOriginal(ctx);}finally{await ctx.close();}
});
test('handle-less legacy source uses download-only even when native saving exists and its original path is now empty',async()=>{
  const original=JSON.stringify(legacy()),source=file('Test original V1.json',original),emptyOriginalPath=handle(source.name),env=environment({source,native:false});let store,pickers=0;const session=createFileSession({getStore:()=>store,downloadFile:env.downloadFile});
  try{store=await session.open();env.win.showSaveFilePicker=async()=>{pickers++;return emptyOriginalPath;};assert.equal(await session.saveUpgradedCopy(),null);assert.equal(pickers,0);assert.equal(emptyOriginalPath.state.writes,0);assert.equal(env.downloads.length,1);assert.equal(session.state.readOnly,true);assert.equal(session.state.upgradeRequired,true);assert.equal(session.state.upgradePendingReopen,true);assert.equal(session.state.savedAt,'');assert.equal(await source.text(),original);}finally{await session.close();env.restore();}
});
test('fallback download is a distinct V2 copy and only actual matching reopen enables editing',async()=>{
  const source=file('Test original V1.json',JSON.stringify(legacy())),env=environment({source,native:false});let store;const session=createFileSession({getStore:()=>store,downloadFile:env.downloadFile});
  try{store=await session.open();assert.equal(session.canChange(),false);assert.equal(await session.saveUpgradedCopy(),null);assert.equal(env.downloads.length,1);const saved=env.downloads[0];assert.notEqual(saved.name,source.name);assert.match(saved.name,/upgraded V2/);assert.equal(session.state.upgradePendingReopen,true);assert.equal(session.state.readOnly,true);assert.equal(session.state.savedAt,'');await assert.rejects(session.save('confirm-copy'),/upgraded copy/);await assert.rejects(session.openUpgradedCopy(),/downloaded upgraded copy/);assert.equal(session.state.fileName,source.name);env.selection.source=file(saved.name,saved.value);store=await session.openUpgradedCopy();assert.equal(store.version,2);assert.equal(session.state.fileName,saved.name);assert.equal(session.state.upgradeRequired,false);assert.equal(session.canChange(),true);assert.equal(session.state.savedAt,'');assert.deepEqual(bytes(await source.arrayBuffer()),bytes(JSON.stringify(legacy())));}finally{await session.close();env.restore();}
});
test('remembered V1 path applies the same byte-preserving view-only guard',async()=>{
  const source=handle('Test remembered V1.json',JSON.stringify(legacy())),env=environment({source,remembered:{handle:source,name:source.name,remember:true}});let store;const session=createFileSession({getStore:()=>store});try{const remembered=await session.remembered();store=await remembered.open();assert.equal(store.version,2);assert.equal(session.state.readOnly,true);assert.equal(session.state.upgradeRequired,true);assert.equal(session.state.dirty,false);assert.equal(source.state.writes,0);}finally{await session.close();env.restore();}
});
test('unknown newer formats refuse explicitly without attaching or writing',async()=>{
  const raw=legacy();raw.version=3;const source=handle('Test newer format.json',JSON.stringify(raw)),env=environment({source});const session=createFileSession({getStore:()=>null});try{await assert.rejects(session.open(),/This file can't be opened here\. It may be from a newer version\. Try behaviors\.lodestoneclinicalsystems\.com\./);assert.equal(session.state.fileName,'');assert.equal(source.state.writes,0);}finally{await session.close();env.restore();}
});
test('malformed UTF-8 legacy bytes refuse rather than upgrading replacement text',async()=>{
  const raw=bytes(JSON.stringify(legacy())),offset=text(raw).indexOf('Retain unknown root metadata');raw[offset]=255;const source=handle('Test invalid encoding V1.json',raw),env=environment({source});const session=createFileSession({getStore:()=>null});try{await assert.rejects(session.open(),/UTF-8 JSON/);assert.equal(source.state.writes,0);assert.equal(session.state.fileName,'');}finally{await session.close();env.restore();}
});
test('current V2 files retain ordinary editing and autosave without an upgrade prompt',async()=>{
  const current=parseBuildingFile(JSON.stringify(legacy())),source=handle('Test current V2.json',JSON.stringify(current)),ctx=await opened({source});try{assert.equal(ctx.session.state.upgradeRequired,false);assert.equal(ctx.session.canChange(),true);ctx.store.settings.showNames=false;await ctx.session.changed();assert.equal(source.state.writes,1);assert.equal(parseBuildingFile(text(source.state.bytes)).settings.showNames,false);await assert.rejects(ctx.session.saveUpgradedCopy(),/older building file/);}finally{await ctx.close();}
});
test('current RAM Save and Connect cannot attach or overwrite an existing same-building V1 destination',async()=>{
  const raw=JSON.stringify(legacy()),original=new Uint8Array([239,187,191,...bytes(raw)]),target=handle('Test protected destination V1.json',original),current=parseBuildingFile(raw),env=environment({target});const session=createFileSession({getStore:()=>current});
  try{session.changed();for(const mode of ['save','connect']){await assert.rejects(session.save(mode),/older file is protected/);assert.equal(target.state.writes,0);assert.deepEqual(target.state.bytes,original);assert.equal(session.state.fileName,'');assert.equal(session.state.savedAt,'');assert.equal(session.state.dirty,true);assert.deepEqual(current,parseBuildingFile(raw));}}finally{await session.close();env.restore();}
});
test('fallback-opened V2 stays active when Connect selects an existing same-building V1 destination',async()=>{
  const raw=JSON.stringify(legacy()),current=parseBuildingFile(raw),source=file('Test current fallback V2.json',JSON.stringify(current)),target=handle('Test protected destination V1.json',raw),env=environment({source,native:false});let store;const session=createFileSession({getStore:()=>store});
  try{store=await session.open();env.win.showSaveFilePicker=async()=>target;await assert.rejects(session.save('connect'),/older file is protected/);assert.equal(target.state.writes,0);assert.equal(text(target.state.bytes),raw);assert.equal(session.state.fileName,source.name);assert.equal(session.state.savedAt,'');assert.deepEqual(store,current);assert.equal(session.canChange(),true);}finally{await session.close();env.restore();}
});
test('the upgraded working file survives an ordinary save and new session with manual work and displayed totals intact',async()=>{
  const ctx=await opened();let upgraded,target,source,original,expected;
  try{upgraded=await ctx.session.saveUpgradedCopy();ctx.store=upgraded;const dashboard=clone(M.dashboard(upgraded));upgraded.settings.showNames=false;expected={residents:clone(upgraded.residents),reviews:clone(upgraded.reviews),reviewDrafts:clone(upgraded.reviewDrafts),marks:clone(upgraded.marks),settings:clone(upgraded.settings),extra:clone(upgraded.extra),dashboard};await ctx.session.changed();target=ctx.target;source=ctx.source;original=ctx.original;}finally{await ctx.close();}
  const reopened=await opened({source:target});try{assert.equal(reopened.session.canChange(),true);assert.equal(reopened.session.state.upgradeRequired,false);for(const field of ['residents','reviews','reviewDrafts','marks','settings','extra'])assert.deepEqual(reopened.store[field],expected[field],field);assert.deepEqual(M.dashboard(reopened.store),expected.dashboard);assert.deepEqual(source.state.bytes,original);assert.equal(source.state.writes,0);}finally{await reopened.close();}
});

