const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
const {chromium}=require('playwright'),build=require('./build-source.cjs'),savedControls=require('./saved-controls.cjs');
const crypto=require('node:crypto'),scriptHash=s=>crypto.createHash('sha256').update(s).digest('base64');
const saveProbe='window.__saveFeedbackSavedAt=function(){return LOCAL.savedAt;};';
assert.equal(build.app.split('function loadStore()').length,2);
const saveApp=build.app.replace('function loadStore()',saveProbe+'function loadStore()');
assert.equal(build.html.split('sha256-'+scriptHash(build.app)).length,2);
const saveHtml=build.html.replace(build.app,saveApp).replace('sha256-'+scriptHash(build.app),'sha256-'+scriptHash(saveApp));
const fixture=JSON.parse(fs.readFileSync(path.join(__dirname,'fixtures/design/lodestone-commons-synthetic.json'))),origin='http://127.0.0.1:4209';
Object.assign(fixture,{lastPdfAt:'2026-11-03T19:20:00Z',lastXlsAt:'2026-11-03T19:20:00Z'});
// Keep a genuine open-report documentation issue beyond the approved14day threshold.
Object.assign(fixture.falls[0],{dateTime:'2026-10-20T03:49:00',dateRaw:'10/20/26'});
(async()=>{const browser=await chromium.launch({channel:process.env.FALLS_TEST_BROWSER||(process.platform==='win32'?'msedge':'chromium')});try{
 const cx=await browser.newContext({timezoneId:'America/New_York',viewport:{width:1333,height:745}});await cx.setOffline(true);
 await cx.route(origin+'/**',r=>r.fulfill({contentType:'text/html',body:saveHtml}));
 await cx.addInitScript(()=>{
  window.showOpenFilePicker=async()=>[window.__file];window.__holdClose=false;window.__failWrites=false;
  const create=FileSystemFileHandle.prototype.createWritable;
  FileSystemFileHandle.prototype.createWritable=async function(...args){
   if(__failWrites)throw new DOMException('Synthetic blocked write','NotAllowedError');
   const writer=await create.apply(this,args);return {write:value=>writer.write(value),abort:()=>writer.abort(),close:async()=>{
    if(__holdClose){window.__waitingClose=true;await new Promise(resolve=>window.__releaseClose=resolve);}
    await writer.close();window.__waitingClose=false;
   }};
  };
 });
 const p=await cx.newPage(),errors=[];p.setDefaultTimeout(10000);p.on('pageerror',e=>errors.push(e.message));p.on('dialog',d=>d.accept('Reviewer'));
 await p.clock.setFixedTime(new Date('2026-11-04T17:00:00Z'));await p.goto(origin+'/app.html?b=community');
 const nav=async page=>p.locator('.fms-side-nav [data-fms-page="'+page+'"]').click();
 const status=()=>p.locator('#fms-save-status').innerText();
 const disk=()=>p.evaluate(async()=>{for(let attempt=0;;attempt++){try{return JSON.parse(await(await __file.getFile()).text());}catch(e){if(e.name!=='NotReadableError'||attempt)throw e;await new Promise(resolve=>setTimeout(resolve,50));}}});
 const openFall=async()=>{await nav('incident-log');await (await require('./layout-navigation.cjs').onPage(p,'timeframe')).locator('#rangeseg [data-r=all]').click();if(!await p.locator('.fall-drop[data-record-id=rec0]').count())await p.locator('#logbody>.lrow[data-record-id=rec0]').click();};
 await p.evaluate(async data=>{const root=await navigator.storage.getDirectory();window.__file=await root.getFileHandle('lodestone-commons-save-status.json',{create:true});const w=await __file.createWritable();await w.write(JSON.stringify(data));await w.close();},fixture);
 await nav('settings');await p.locator('#dfopen').click();await p.waitForFunction(()=>document.querySelector('#dftext').textContent.startsWith('Saving to'));
 assert.doesNotMatch(await status(),/^Last saved|^Copy saved/,'opening a file must not invent a successful save time');assert.deepEqual(await disk(),fixture,'opening the JSON does not rewrite it');
 await openFall();const panel=p.locator('.fall-drop[data-record-id=rec0]');
 assert.equal(await panel.locator('[role=tabpanel]:visible').count(),1);assert(await panel.locator('.mini-follow').isVisible());
 await panel.locator('[data-incident-tab=docs]').click();assert(await panel.locator('.mini-disc').isVisible());assert(await panel.locator('.mini-follow').isHidden());
 await panel.locator('[data-incident-tab=followup]').click();
 await p.evaluate(()=>__holdClose=true);await panel.locator('[data-act=confirm][data-task=md_notified]').click();await p.waitForFunction(()=>__waitingClose===true);
 assert.equal(await status(),'Saving…');assert.equal(await p.locator('#fms-file-status').innerText(),'Saving…');assert.doesNotMatch(await status(),/Last saved/,'a pending close is not a completed save');
 await p.clock.setFixedTime(new Date('2026-11-04T17:00:10Z'));await p.evaluate(()=>{__holdClose=false;__releaseClose();});await p.waitForFunction(()=>document.querySelector('#fms-save-status').textContent.startsWith('Last saved'));
 assert.equal(await status(),'Last saved 12:00 PM');assert.equal(await p.evaluate(()=>__saveFeedbackSavedAt()),'2026-11-04T17:00:10.000Z','successful close sets the actual save time');assert.match(await p.locator('#fms-save-status').getAttribute('title'),/lodestone-commons-save-status.json/);assert.equal((await disk()).falls[0].tasks.find(t=>t.key==='md_notified').status,'confirmed');
 await p.clock.setFixedTime(new Date('2026-11-04T17:00:20Z'));await require('./followup-disclosures.cjs')(panel);await panel.locator('[data-act=unconfirm][data-task=md_notified]').click();await p.waitForFunction(async()=>document.querySelector('#fms-save-status').textContent==='Last saved 12:00 PM'&&__saveFeedbackSavedAt()==='2026-11-04T17:00:20.000Z');assert.equal((await disk()).falls[0].tasks.find(t=>t.key==='md_notified').status,'open');
 await nav('settings');await p.locator('#shifteditor [data-f=name]').first().fill('Shift A');await p.clock.setFixedTime(new Date('2026-11-04T17:00:35Z'));await require('./save-settings.cjs')(p);await p.waitForFunction(()=>!(document.querySelector('#fms-save-settings')?.disabled||false));
 assert.equal(await p.locator('#fms-settings-save-status').innerText(),'Settings saved in browser and in lodestone-commons-save-status.json.');assert.equal((await disk()).facility.building.shifts[0].name,'Shift A');assert.equal(await status(),'Last saved 12:00 PM');await p.waitForFunction(()=>__saveFeedbackSavedAt()==='2026-11-04T17:00:35.000Z');
 await openFall();await p.clock.setFixedTime(new Date('2026-11-04T17:00:45Z'));await p.evaluate(()=>__failWrites=true);await panel.locator('[data-act=confirm][data-task=md_notified]').click();await p.waitForFunction(()=>document.querySelector('#fms-save-status').textContent==='Unsaved changes');
 assert.equal(await p.locator('#fms-save-status').getAttribute('title'),'Changes have not been saved to lodestone-commons-save-status.json. Last successful save: Nov 4, 12:00 PM.');assert.equal(await p.evaluate(()=>__saveFeedbackSavedAt()),'2026-11-04T17:00:35.000Z','failed write preserves the precise last successful save time');assert.notEqual(await p.evaluate(()=>__saveFeedbackSavedAt()),'2026-11-04T17:00:45.000Z');assert.equal((await disk()).falls[0].tasks.find(t=>t.key==='md_notified').status,'open','failed save leaves the previous file intact');
 await p.evaluate(()=>__failWrites=false);await savedControls(p,'dfsave');await p.waitForFunction(()=>document.querySelector('#fms-save-status').textContent==='Last saved 12:00 PM');assert.equal((await disk()).falls[0].tasks.find(t=>t.key==='md_notified').status,'confirmed');assert.equal(await p.evaluate(()=>__saveFeedbackSavedAt()),'2026-11-04T17:00:45.000Z','retry commits at the later exact time');
 for(const width of [1333,390]){await p.setViewportSize({width,height:745});assert(await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1));await nav('dashboard');assert.equal(await status(),'Last saved 12:00 PM');await openFall();}
 if(process.env.FALLS_PREVIEW_DIR){await p.setViewportSize({width:1333,height:745});await p.locator('.fms-primary').screenshot({path:path.join(process.env.FALLS_PREVIEW_DIR,'last-saved-actual.png')});await panel.screenshot({path:path.join(process.env.FALLS_PREVIEW_DIR,'doc-below-incident-actual.png')});}
 await p.locator('#fileinput').setInputFiles({name:'lodestone-commons-copy.json',mimeType:'application/json',buffer:Buffer.from(JSON.stringify(fixture))});await p.waitForFunction(()=>document.querySelector('#dftext').textContent.includes('lodestone-commons-copy.json'));assert.equal(await status(),'Automatic saving off','a different copy cannot reuse the prior file save time');
 assert.deepEqual(errors,[]);await cx.close();console.log('PASS: one visible incident panel, pending/complete/failed JSON saves, minute-resolution last-save feedback, concise browser/file settings confirmation, Undo, retry, file isolation and responsive layout.');
}finally{await browser.close();}})().catch(e=>{console.error(e.stack);process.exitCode=1;});
