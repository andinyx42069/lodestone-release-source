const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
const {chromium}=require('playwright'),build=require('./build-source.cjs');
const fixture=JSON.parse(fs.readFileSync(path.join(__dirname,'fixtures/design/lodestone-commons-synthetic.json')));
// Real serializable handles and real IndexedDB; OPFS contains fictional test data only.
// Windows uses installed Edge: bundled Chromium crashes deserializing OPFS handles.
// Permission prompts are simulated because browser UI needs a native manual check.
(async()=>{
 const browser=await chromium.launch({channel:process.env.FALLS_TEST_BROWSER||(process.platform==='win32'?'msedge':'chromium')});
 try{
  const cx=await browser.newContext();await cx.setOffline(true);
  const html=fs.readFileSync(build.file,'utf8'),origin='http://127.0.0.1:4198';
  await cx.route(origin+'/**',r=>r.fulfill({contentType:'text/html',body:html}));
  await cx.addInitScript(()=>{
   if(typeof FileSystemHandle==='undefined')return;
   window.__picks=0;window.__permissionRequests=0;
   window.showOpenFilePicker=async()=>{__picks++;return [window.__fixtureHandle];};
   const create=URL.createObjectURL;URL.createObjectURL=function(blob){if(blob.type==='application/json')window.__json=blob.text();return create.call(URL,blob);};
   const mode=new URL(location.href).searchParams.get('rememberTest');
   const query=FileSystemHandle.prototype.queryPermission;
   FileSystemHandle.prototype.queryPermission=function(options){return mode==='prompt'&&!window.__allowed||mode==='denied'?Promise.resolve('prompt'):query.call(this,options);};
   FileSystemHandle.prototype.requestPermission=function(){__permissionRequests++;window.__activeAtRequest=navigator.userActivation.isActive;window.__allowed=mode!=='denied';return Promise.resolve(__allowed?'granted':'denied');};
   const getFile=FileSystemFileHandle.prototype.getFile;
   FileSystemFileHandle.prototype.getFile=function(){if(mode==='delay'&&this.name==='lodestone-commons.json')return new Promise(resolve=>{window.__releaseFile=()=>getFile.call(this).then(resolve);});return getFile.call(this);};
   window.__links=async()=>{const db=await new Promise((res,rej)=>{const r=indexedDB.open('lodestone-falls-file-links-v1',1);r.onsuccess=()=>res(r.result);r.onerror=()=>rej(r.error);});try{return await new Promise((res,rej)=>{const tx=db.transaction(['files','preferences'],'readonly'),r=tx.objectStore('files').getAll();let handles;r.onsuccess=()=>handles=r.result;tx.oncomplete=()=>res(handles);tx.onerror=()=>rej(tx.error);});}finally{db.close();}};
  });
  const p=await cx.newPage(),errors=[],network=[];p.setDefaultTimeout(10000);
  await p.clock.setFixedTime(new Date('2026-11-07T17:00:00Z'));
  p.on('pageerror',e=>errors.push(e.message));p.on('request',r=>{if(/^https?:/.test(r.url())&&!r.url().startsWith(origin+'/'))network.push(r.url());});p.on('dialog',d=>d.accept('Reviewer'));
  const visit=async(mode='',pathname='/app.html')=>{
   await p.goto(origin+pathname+'?b=community'+(mode?'&rememberTest='+mode:''));
   await p.waitForFunction(()=>{const e=document.querySelector('#fms-remember-toggle');return e&&!e.disabled;});
  };
  const nav=async page=>p.locator(`[data-fms-page="${page}"]`).filter({visible:true}).first().click();
  const loaded=async()=>p.waitForFunction(()=>!!document.querySelector('#dftext').textContent.includes('Saving to lodestone-commons.json'));
  const choose=async()=>{await nav('settings');await p.locator('#dfopen').click();await loaded();await p.waitForFunction(async()=> (await __links()).length===1);await nav('dashboard');};
  const disk=async()=>p.evaluate(async()=>JSON.parse(await(await(await navigator.storage.getDirectory()).getFileHandle('lodestone-commons.json')).getFile().then(f=>f.text())));
  await visit();
  assert(await p.locator('#fms-start').isVisible());
  await p.evaluate(async data=>{const root=await navigator.storage.getDirectory(),h=await root.getFileHandle('lodestone-commons.json',{create:true}),w=await h.createWritable();await w.write(JSON.stringify(data));await w.close();window.__fixtureHandle=h;},fixture);
  await choose();
  const initial=await disk();assert.equal(initial.falls.length,fixture.falls.length);
  const metadata=await p.evaluate(async()=>{const links=await __links();return links.map(h=>({native:h instanceof FileSystemFileHandle,kind:h.kind,keys:Object.keys(h)}));});
  assert.deepEqual(metadata,[{native:true,kind:'file',keys:[]}],'IndexedDB holds a native handle, no resident record snapshot');
  await visit();assert.equal(await p.evaluate(()=>__permissionRequests),0,'background restoration never requests permission');await loaded();assert.equal(await p.evaluate(()=>__picks),0,'reopening a remembered file never opens a file picker');
  assert.deepEqual(await disk(),initial,'restoration never writes the saved file');
  await nav('settings');await p.locator('[data-set-docflags=off]').click();
  await p.waitForFunction(async()=>{try{const h=await(await navigator.storage.getDirectory()).getFileHandle('lodestone-commons.json');return JSON.parse(await(await h.getFile()).text()).docFlags==='off';}catch(error){if(error instanceof DOMException&&(error.name==='NotReadableError'||error.name==='NotFoundError'))return false;throw error;}});
  const outside=await disk();outside.local.label='Outside edit';
  await p.evaluate(async data=>{const h=await(await navigator.storage.getDirectory()).getFileHandle('lodestone-commons.json'),w=await h.createWritable();await w.write(JSON.stringify(data));await w.close();},outside);
  await p.locator('[data-set-docflags=on]').click();await p.waitForFunction(()=>Array.from(document.querySelectorAll('#notices .notice')).some(n=>n.textContent.includes("Changes not saved.")&&Array.from(n.querySelectorAll('[title]')).some(e=>e.title.includes("changed outside"))));
  assert.deepEqual(await disk(),outside,'restored file handle keeps outside-change protection');
  await p.evaluate(async data=>{const h=await(await navigator.storage.getDirectory()).getFileHandle('lodestone-commons.json'),w=await h.createWritable();await w.write(JSON.stringify(data));await w.close();},fixture);

  await visit('','/new-version.html');await loaded();assert.equal(await p.evaluate(()=>__picks),0,'another app filename on the same origin reuses the selected file');

  await visit('prompt');
  await p.waitForSelector('[data-remember-continue]');
  assert.equal(await p.locator('#fms-remember-panel button').count(),1,'permission recovery has only Continue');assert(await p.locator('#dfopen').isHidden());
  assert.equal(await p.locator('#logbody .lrow').count(),0,'no resident data before access is granted');
  assert.equal(await p.evaluate(()=>__permissionRequests),0);
  await p.locator('[data-remember-continue]').click();await loaded();
  assert.equal(await p.evaluate(()=>__permissionRequests),1);assert.equal(await p.evaluate(()=>__activeAtRequest),true,'permission request stays inside the button gesture');assert.equal(await p.evaluate(()=>__picks),0);
  await visit('denied');await p.waitForSelector('[data-remember-continue]');await p.locator('[data-remember-continue]').click();
  await p.waitForFunction(()=>__permissionRequests===1);
  assert.equal(await p.locator('#logbody .lrow').count(),0);assert(await p.locator('[data-remember-continue]').isVisible());assert.deepEqual(await disk(),initial);

  await visit();await loaded();await nav('settings');await p.locator('#fms-remember-toggle').uncheck();
  await p.waitForFunction(async()=> (await __links()).length===0);
  assert.equal(await p.locator('#logbody .lrow').count(),fixture.falls.length,'forgetting keeps the current work open');assert.deepEqual(await disk(),initial);
  await visit();assert.equal(await p.locator('#logbody .lrow').count(),0);assert.equal(await p.locator('#fms-remember-toggle').isChecked(),false);
  await nav('settings');await p.locator('#fms-remember-toggle').check();await nav('dashboard');
  await p.evaluate(async()=>window.__fixtureHandle=await(await navigator.storage.getDirectory()).getFileHandle('lodestone-commons.json'));await choose();

  // A pending remembered read must not replace a manually opened file.
  await visit('delay');await p.waitForFunction(()=>typeof __releaseFile==='function');
  const manual=JSON.parse(JSON.stringify(fixture));manual.falls=manual.falls.slice(0,1);
  await p.locator('#fileinput').setInputFiles({name:'manual.json',mimeType:'application/json',buffer:Buffer.from(JSON.stringify(manual))});
  await p.waitForFunction(()=>document.querySelector('#dftext').textContent.includes('manual.json'));
  await p.evaluate(()=>__releaseFile());await p.waitForTimeout(100);
  assert.equal(await p.locator('#logbody .lrow').count(),1);assert.match(await p.locator('#dftext').textContent(),/manual.json/);
  await p.waitForFunction(async()=> (await __links()).length===0,'manual handle-less opening clears the older bookmark');
  await visit();await p.evaluate(async()=>window.__fixtureHandle=await(await navigator.storage.getDirectory()).getFileHandle('lodestone-commons.json'));await choose();
  await p.evaluate(()=>{const transaction=IDBDatabase.prototype.transaction;IDBDatabase.prototype.transaction=function(names,mode){if(this.name==='lodestone-falls-file-links-v1'&&mode==='readwrite')throw new DOMException('Synthetic storage failure','QuotaExceededError');return transaction.call(this,names,mode);};});
  await p.locator('#fileinput').setInputFiles({name:'new-manual.json',mimeType:'application/json',buffer:Buffer.from(JSON.stringify(manual))});
  await p.waitForFunction(()=>document.querySelector('#dftext').textContent.includes('new-manual.json')&&!document.querySelector('#fms-report-status').textContent.startsWith('Reading'));
  assert.equal(await p.locator('#logbody .lrow').count(),1);
  await visit();assert.equal(await p.locator('#logbody .lrow').count(),0,'failed metadata update cannot reopen the older file');
  await p.evaluate(async()=>window.__fixtureHandle=await(await navigator.storage.getDirectory()).getFileHandle('lodestone-commons.json'));await choose();
  await p.evaluate(async()=>{const w=await __fixtureHandle.createWritable();await w.write('{invalid');await w.close();});
  await visit();await p.waitForFunction(()=>Array.from(document.querySelectorAll('#notices .notice')).some(n=>n.textContent.includes("File not opened.")&&Array.from(n.querySelectorAll('[title]')).some(e=>e.title.includes("JSON"))));
  assert.equal(await p.locator('#logbody .lrow').count(),0,'corrupt saved file is never adopted');
  await p.evaluate(async data=>{const h=await(await navigator.storage.getDirectory()).getFileHandle('lodestone-commons.json'),w=await h.createWritable();await w.write(JSON.stringify({...data,building:'other'}));await w.close();},fixture);
  await visit();await p.waitForFunction(()=>Array.from(document.querySelectorAll('#notices .notice')).some(n=>n.textContent.includes("File not opened.")&&Array.from(n.querySelectorAll('[title]')).some(e=>e.title.includes("another building"))));
  assert.equal(await p.locator('#logbody .lrow').count(),0,'wrong-building link cannot silently adopt data');
  await p.evaluate(async()=>{await(await navigator.storage.getDirectory()).removeEntry('lodestone-commons.json');});
  await visit();await p.waitForFunction(()=>document.querySelector('#fms-remember-panel').textContent.includes('unavailable'));
  assert.equal(await p.locator('#logbody .lrow').count(),0);assert(await p.locator('#dfopen').isHidden());
  assert.equal(await p.locator('#fms-remember-panel button').count(),1);await p.locator('#fms-remember-panel [data-fms-page=settings]').click();assert(await p.locator('#dfopen').isVisible(),'missing files can be replaced from Settings');
  assert.deepEqual(errors,[]);assert.deepEqual(network,[]);
  console.log('PASS: real native handle/IndexedDB persistence, automatic reopening with granted access across reloads, actual autosave/conflict protection, user-gesture permission reconnect/denial, metadata-only storage, forget without deletion, manual-open race, storage-failure stale-link blocking, corrupt/missing/wrong-building rejection, offline/no external requests. Native OS picker prompts remain a manual check.');
 }finally{await browser.close();}
})().catch(e=>{console.error(e.stack);process.exitCode=1;});
