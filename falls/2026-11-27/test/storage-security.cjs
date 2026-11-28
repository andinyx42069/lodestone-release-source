const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),os=require('node:os');
const {pathToFileURL}=require('node:url'),{chromium}=require('playwright'),build=require('./build-source.cjs');
const fixture=JSON.parse(fs.readFileSync(path.join(__dirname,'fixtures/design/lodestone-commons-synthetic.json')));
const dir=fs.mkdtempSync(path.join(os.tmpdir(),'falls-storage-safety-'));
const app=path.join(dir,'app.html'),other=path.join(dir,'other.html'),frame=path.join(dir,'frame.html');
const html=fs.readFileSync(build.file,'utf8'),url=pathToFileURL(app).href;
const blank='<!doctype html><title>Synthetic storage boundary check</title>';
async function seed(p){await p.evaluate(async()=>{
 localStorage.setItem('fallsTracker.rememberFiles','on');localStorage.setItem('synthetic-other-app','untouched');
 const db=await new Promise((res,rej)=>{const r=indexedDB.open('lodestone-falls-file-links-v1',1);r.onupgradeneeded=()=>{r.result.createObjectStore('files');r.result.createObjectStore('preferences');};r.onsuccess=()=>res(r.result);r.onerror=()=>rej(r.error);});
 await new Promise((res,rej)=>{const tx=db.transaction(['files','preferences'],'readwrite');tx.objectStore('files').put({kind:'file',name:'synthetic-only.json'},'community');tx.objectStore('preferences').put(true,'enabled');tx.oncomplete=res;tx.onerror=()=>rej(tx.error);});db.close();
});}
async function links(p){return p.evaluate(async()=>{
 const db=await new Promise((res,rej)=>{const r=indexedDB.open('lodestone-falls-file-links-v1',1);r.onsuccess=()=>res(r.result);r.onerror=()=>rej(r.error);});
 try{return await new Promise((res,rej)=>{const tx=db.transaction(['files','preferences']),r=tx.objectStore('files').getAll(),pref=tx.objectStore('preferences').get('enabled');let files,enabled;r.onsuccess=()=>files=r.result;pref.onsuccess=()=>enabled=pref.result;tx.oncomplete=()=>res({files,enabled});tx.onerror=()=>rej(tx.error);});}finally{db.close();}
});}
(async()=>{
 const browser=await chromium.launch();const errors=[];
 try{
  fs.writeFileSync(app,blank);fs.writeFileSync(other,blank);
  fs.writeFileSync(frame,'<!doctype html><iframe src="'+url+'"></iframe>');
  const c=await browser.newContext();await c.setOffline(true);
  await c.addInitScript(data=>{
   window.__pickers=0;window.__disk={text:JSON.stringify(data),mtime:1,writes:0};
   window.showOpenFilePicker=async()=>{__pickers++;const h={name:'lodestone-commons.json',kind:'file',queryPermission:async()=>'granted',requestPermission:async()=>'granted',getFile:async()=>new File([__disk.text],'lodestone-commons.json',{type:'application/json',lastModified:__disk.mtime}),createWritable:async()=>{let next;return {write:async t=>next=t,close:async()=>{__disk.text=next;__disk.mtime++;__disk.writes++;},abort:async()=>{}};}};return [h];};
  },fixture);
  const p=await c.newPage();p.setDefaultTimeout(10000);p.on('pageerror',e=>errors.push(e.message));p.on('dialog',d=>d.accept('Reviewer'));
  await p.goto(url);await seed(p);await p.goto(pathToFileURL(other).href);
  const observed=await p.evaluate(()=>localStorage.getItem('synthetic-other-app')==='untouched');
  console.log('Synthetic cross-file localStorage visibility in '+browser.version()+': '+observed+' (browser behavior, not an isolation guarantee).');
  fs.writeFileSync(app,html);await p.goto(url+'?b=community');
  await p.locator('[data-fms-page=settings]').filter({visible:true}).first().click();
  await p.waitForFunction(()=>{const e=document.querySelector('#fms-remember-toggle');return e&&!e.disabled;});
  assert.equal(await p.locator('#fms-remember-toggle').isChecked(),true);
  assert.deepEqual(await links(p),{files:[],enabled:true},'migration clears old file links while retaining the current remembering setting');
  await p.locator('#fms-remember-settings [data-fms-page=security]').click();assert.match(await p.locator('#fms-security-body').textContent(),/Other local HTML opened in this browser profile may retrieve the reference/);
  await p.locator('[data-fms-page=settings]').filter({visible:true}).first().click();await p.locator('#fms-remember-toggle').uncheck();await p.waitForFunction(()=>localStorage.getItem('fallsTracker.rememberFiles')==='off');
  assert.deepEqual(await links(p),{files:[],enabled:false},'turning remembering off clears Falls file links');
  assert.equal(await p.evaluate(()=>localStorage.getItem('synthetic-other-app')),'untouched','do not delete another app cache');
  assert.equal(await p.evaluate(()=>__pickers),0);assert.equal(await p.locator('#logbody .lrow').count(),0,'no automatic resident-file reopening');
  await p.locator('#dfopen').click();await p.waitForFunction(()=>document.querySelector('#dftext').textContent.startsWith('Saving to'));
  await p.locator('[data-set-docflags=off]').click();
  await p.waitForFunction(()=>__disk.writes>0&&JSON.parse(__disk.text).docFlags==='off');
  assert.equal(JSON.parse(await p.evaluate(()=>__disk.text)).falls.length,fixture.falls.length,'in-session saving keeps the complete file');
  assert.deepEqual(await links(p),{files:[],enabled:false},'selecting a file must not persist its handle on file URLs');
  assert.equal(await p.evaluate(()=>Object.values(localStorage).some(v=>v.includes('Resident 1'))),false,'no resident snapshot in localStorage');
  await p.reload();assert.equal(await p.evaluate(()=>__pickers),0);assert.equal(await p.locator('#logbody .lrow').count(),0,'reload requires a fresh file selection');
  await p.goto(pathToFileURL(frame).href);const child=p.frames().find(f=>f!==p.mainFrame());await child.waitForLoadState();
  assert(await child.locator('[data-fms-security-blocked]').isVisible());assert.equal(await child.locator('#fileinput').count(),0,'embedded app cannot accept resident files');
  await p.goto(pathToFileURL(other).href);const popupPromise=p.waitForEvent('popup');await p.evaluate(u=>window.open(u,'synthetic-security-popup'),url);const popup=await popupPromise;await popup.waitForLoadState();assert(await popup.locator('[data-fms-security-blocked]').isVisible());await popup.close();
  await c.close();
  const insecure=await browser.newContext();await insecure.setOffline(true);await insecure.route('http://insecure.example.invalid/**',r=>r.fulfill({contentType:'text/html',body:html}));
  const q=await insecure.newPage();await q.goto('http://insecure.example.invalid/app.html');assert(await q.locator('[data-fms-security-blocked]').isVisible());assert.equal(await q.locator('#fileinput').count(),0);await insecure.close();
  const failure=await browser.newContext();await failure.setOffline(true);
  await failure.addInitScript(()=>{
   window.__residentReads=0;window.__pickerCalled=false;
   const open=indexedDB.open.bind(indexedDB);indexedDB.open=function(name,...args){if(name==='lodestone-falls-file-links-v1')throw new DOMException('Synthetic cleanup failure','SecurityError');return open(name,...args);};
   const read=FileReader.prototype.readAsText;FileReader.prototype.readAsText=function(...args){__residentReads++;return read.apply(this,args);};
   window.showOpenFilePicker=async()=>{__pickerCalled=true;throw new DOMException('Cancelled','AbortError');};
  });
  const f=await failure.newPage();f.on('pageerror',e=>errors.push(e.message));await f.goto(url+'?b=community');
  await f.locator('[data-fms-page=settings]').filter({visible:true}).first().click();
  await f.waitForFunction(()=>document.querySelector('#fms-remember-settings').textContent.includes('could not be reset'));
  await f.locator('#dfopen').click();assert.equal(await f.evaluate(()=>__pickerCalled),false);
  await f.locator('#fileinput').setInputFiles({name:'lodestone-commons.json',mimeType:'application/json',buffer:Buffer.from(JSON.stringify(fixture))});
  await f.waitForFunction(()=>document.querySelector('#notices').textContent.includes('File access needs attention'));
  assert.equal(await f.evaluate(()=>__residentReads),0,'cleanup failure refuses resident-file reads');assert.equal(await f.locator('#logbody .lrow').count(),0);await failure.close();
  assert.deepEqual(errors,[]);
  console.log('PASS: local-file bookmark migration, security disclosure and opt-out, cleanup failure refuses resident reads, no resident browser cache, current-session save, no silent reload, unrelated storage retained, frame/opener and insecure-transport startup refusal.');
 }finally{
  await browser.close();
  const resolved=path.resolve(dir),temp=path.resolve(os.tmpdir());assert.equal(path.dirname(resolved),temp);assert(path.basename(resolved).startsWith('falls-storage-safety-'));fs.rmSync(resolved,{recursive:true,force:true});
 }
})().catch(e=>{console.error(e.stack);process.exitCode=1;});
