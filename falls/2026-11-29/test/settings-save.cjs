const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),{chromium}=require('playwright'),build=require('./build-source.cjs');
const fixture=JSON.parse(fs.readFileSync(path.join(__dirname,'fixtures/design/lodestone-commons-synthetic.json')));
const origin='http://127.0.0.1:4206';
(async()=>{const browser=await chromium.launch({channel:process.env.FALLS_TEST_BROWSER||(process.platform==='win32'?'msedge':'chromium')});try{
 for(const mode of ['new','connected','copy','pending','conflict']){
  const cx=await browser.newContext({timezoneId:'America/New_York',viewport:{width:1333,height:745}});await cx.setOffline(true);await cx.route(origin+'/**',r=>r.fulfill({contentType:'text/html',body:build.html}));
  await cx.addInitScript(mode=>{window.__savePickers=0;window.__openPickers=0;window.__downloads=0;window.__permissionRequests=0;window.__writes=0;
   window.showSaveFilePicker=async()=>{__savePickers++;throw new DOMException('Unwanted save picker','AbortError');};window.showOpenFilePicker=async()=>{__openPickers++;return [window.__file];};
   const create=URL.createObjectURL;URL.createObjectURL=function(b){if(b.type==='application/json')__downloads++;return create.call(URL,b);};HTMLAnchorElement.prototype.click=function(){};
   const write=FileSystemFileHandle.prototype.createWritable;FileSystemFileHandle.prototype.createWritable=function(...args){__writes++;return write.apply(this,args);};
   if(mode==='pending'){FileSystemHandle.prototype.queryPermission=async()=> 'prompt';FileSystemHandle.prototype.requestPermission=async()=>{__permissionRequests++;return 'denied';};}
  },mode);
  const p=await cx.newPage(),errors=[];p.on('pageerror',e=>errors.push(e.message));p.on('dialog',d=>d.accept('Reviewer'));p.setDefaultTimeout(10000);await p.goto(origin+'/app.html?b=community');
  const nav=async page=>p.locator('[data-fms-page="'+page+'"]').filter({visible:true}).first().click();await nav('settings');
  if(mode==='copy'){
   await p.locator('#fileinput').setInputFiles({name:'lodestone-commons-copy.json',mimeType:'application/json',buffer:Buffer.from(JSON.stringify(fixture))});await p.waitForFunction(()=>document.querySelector('#dftext').textContent.includes('lodestone-commons-copy.json'));
  }else if(mode!=='new'){
   await p.evaluate(async data=>{const root=await navigator.storage.getDirectory();window.__file=await root.getFileHandle('lodestone-commons-settings.json',{create:true});const w=await __file.createWritable();await w.write(JSON.stringify(data));await w.close();},fixture);
   await p.locator('#dfopen').click();await p.waitForFunction(()=>document.querySelector('#dftext').textContent.includes('lodestone-commons-settings.json'));
  }
  if(mode==='conflict')await p.evaluate(async()=>{const data=JSON.parse(await(await __file.getFile()).text());data.local.label='Lodestone Commons';data.local.beds=121;const w=await __file.createWritable();await w.write(JSON.stringify(data));await w.close();window.__outsideText=await(await __file.getFile()).text();});
  const before=await p.evaluate(()=>({save:__savePickers,open:__openPickers,downloads:__downloads,permission:__permissionRequests,writes:__writes}));
  const names=p.locator('#shifteditor [data-f=name]');await names.first().fill('Shift A');
  await require('./save-settings.cjs')(p);await p.waitForFunction(()=>{const s=document.querySelector('#fms-settings-save-status');return !(document.querySelector('#fms-save-settings')?.disabled||false)&&s.textContent!=='Saving settings...';});
  const after=await p.evaluate(()=>({save:__savePickers,open:__openPickers,downloads:__downloads,permission:__permissionRequests,writes:__writes}));
  assert.equal(after.save,before.save,mode+': Save settings must not create a JSON');assert.equal(after.open,before.open,mode+': Save settings must not pick another file');assert.equal(after.downloads,before.downloads,mode+': Save settings must not download a copy');assert.equal(after.permission,before.permission,mode+': no connection means no automatic permission request');assert.equal(await names.first().inputValue(),'Shift A');
  const status=await p.locator('#fms-settings-save-status').innerText();
  assert.match(status,/^Settings saved in browser/);
  assert.match(await p.evaluate(()=>localStorage.getItem('fallsTracker.settings.v1.community')),/Shift A/);
  if(mode==='connected'){
   assert.equal(status,'Settings saved in browser and in lodestone-commons-settings.json.');const data=await p.evaluate(async()=>JSON.parse(await(await __file.getFile()).text()));assert.equal(data.facility.building.shifts[0].name,'Shift A');assert.deepEqual(data.falls.map(f=>({id:f.recordId,tasks:f.tasks})),fixture.falls.map(f=>({id:f.recordId,tasks:f.tasks})),'settings save preserves resident records and task confirmations');assert(after.writes>before.writes);
   const beforeInvalid=JSON.stringify(data.facility.building.shifts);await names.first().fill('');await require('./save-settings.cjs')(p);assert.match(await p.locator('#fms-settings-save-status').innerText(),/Settings not saved/);assert.equal(await p.evaluate(async()=>JSON.stringify(JSON.parse(await(await __file.getFile()).text()).facility.building.shifts)),beforeInvalid,'invalid settings must not partially overwrite the connected JSON');
  }else{
   assert.notEqual(await p.locator('#fms-save-status').textContent(),'Unsaved changes','settings-only changes are stored in the browser');if(mode==='conflict')assert.equal(await p.locator('#fms-save-status').textContent(),'File settings not saved','the single indicator still explains a failed file mirror');assert.equal(after.writes,before.writes);if(mode==='conflict'){assert.match(status,/Could not update lodestone-commons-settings\.json/);assert.equal(await p.evaluate(async()=>await(await __file.getFile()).text()),await p.evaluate(()=>__outsideText),'a failed JSON mirror must not overwrite outside changes');}
   await require('./save-settings.cjs')(p);assert.equal(await p.evaluate(()=>__savePickers),before.save,'repeated save still does not start file setup');
  }
  for(const width of [1333,390]){await p.setViewportSize({width,height:745});assert(await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1),'settings fit '+width);}
  assert.deepEqual(errors,[]);await cx.close();console.log('PASS: Save settings '+mode+' workflow; no file picker or download, truthful status, preserved edits and file boundary.');
 }
}finally{await browser.close();}})().catch(e=>{console.error(e.stack);process.exitCode=1;});
