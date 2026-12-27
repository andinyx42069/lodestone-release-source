const clickSaved=require('./saved-controls.cjs');
const assert=require('node:assert/strict'),fs=require('node:fs');
const {chromium}=require('playwright'),build=require('./build-source.cjs'),report=require('./synthetic-report.cjs');
const html=fs.readFileSync(build.file,'utf8'),origin='http://127.0.0.1:4199';
(async()=>{
 const browser=await chromium.launch({channel:process.env.FALLS_TEST_BROWSER||(process.platform==='win32'?'msedge':'chromium')});
 const errors=[],network=[];
 try{
  async function fresh(native=true){
   const cx=await browser.newContext();await cx.setOffline(true);
   await cx.route(origin+'/**',r=>r.fulfill({contentType:'text/html',body:html}));
   await cx.addInitScript(({native})=>{
    window.__saveCalls=0;window.__saveMode='new';
    if(!native){window.showSaveFilePicker=undefined;window.showOpenFilePicker=undefined;}
    else window.showSaveFilePicker=async()=>{__saveCalls++;window.__activeAtSave=navigator.userActivation.isActive;if(__saveMode==='cancel')throw new DOMException('Cancelled','AbortError');return __saveMode==='occupied'?__occupiedHandle:__saveHandle;};
    const create=URL.createObjectURL;URL.createObjectURL=function(b){if(b.type==='application/json')window.__downloaded=b.text();return create.call(URL,b);};
   },{native});
   const p=await cx.newPage();p.setDefaultTimeout(12000);p.on('dialog',d=>d.accept('Reviewer'));p.on('pageerror',e=>errors.push(e.message));p.on('request',r=>{if(/^https?:/.test(r.url())&&!r.url().startsWith(origin+'/'))network.push(r.url());});
   await require('./fixture-categories.cjs')(p);await p.clock.setFixedTime(new Date('2026-11-18T18:00:00Z'));await p.goto(origin+'/app.html?b=community');
   if(native)await p.evaluate(async()=>{const root=await navigator.storage.getDirectory();window.__saveHandle=await root.getFileHandle('lodestone-commons.json',{create:true});window.__occupiedHandle=await root.getFileHandle('occupied.json',{create:true});const w=await __occupiedHandle.createWritable();await w.write('{"doNotReplace":true}');await w.close();});
   // Load the embedded workbook library only to construct fictional input files.
   await (await require('./layout-navigation.cjs').onPage(p,'dashboard')).locator('#boardxlsx').evaluate(b=>b.click());await p.waitForFunction(()=>!!window.XLSX);
   return {cx,p};
  }
  async function excel(p,extra=false){return {name:'synthetic.xlsx',mimeType:'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',buffer:Buffer.from(await p.evaluate(extra=>{const rows=[['Lodestone Commons','Date: October 23, 2026'],['Time: 3:05 PM'],['Incident #','Incident Status','Incident Type','Resident Name','Resident ID','Incident Date/Time'],['42','Closed','Witnessed Fall','Test, Resident 01','SYN1','10/23/2026 2:30 PM'],['43','Closed','Witnessed Fall','Resident 2','SYN2','10/22/2026 2:30 PM'],['44','Closed','Skin Tear','Resident 3','SYN3','10/21/2026 2:30 PM']];if(extra)rows.push(['45','Closed','Witnessed Fall','Resident 4','SYN4','10/20/2026 2:30 PM']);const wb=XLSX.utils.book_new();XLSX.utils.book_append_sheet(wb,XLSX.utils.aoa_to_sheet(rows),'Synthetic');return Array.from(new Uint8Array(XLSX.write(wb,{type:'array',bookType:'xlsx'})));},extra))};}
  const pdf={name:'synthetic.pdf',mimeType:'application/pdf',buffer:report()};
  const put=async(p,files)=>{await p.locator('#fileinput').setInputFiles(files);for(let i=0;i<200;i++){await p.__answerFixtureCategories();if(!await p.locator('#fms-report-status').textContent().then(t=>t.startsWith('Reading')))break;await p.waitForTimeout(50);}};
  const disk=async p=>p.evaluate(async()=>JSON.parse(await(await(await(await navigator.storage.getDirectory()).getFileHandle('lodestone-commons.json')).getFile()).text()));
  const choose=async p=>{await p.locator('[data-initial-save-choose]').click();await p.waitForFunction(()=>!document.querySelector('#fms-initial-save').open);};

  // One first-import prompt, after every file; choosing the location writes the whole batch.
  let {cx,p}=await fresh(),x=await excel(p);await put(p,[x,pdf]);
  assert(await p.locator('#fms-initial-save').isVisible());assert.equal(await p.evaluate(()=>__saveCalls),0,'the app waits for the required user gesture');
  assert.equal(await p.locator('#fsttext').innerText(),'3 incidents added.');
  await choose(p);assert.equal(await p.evaluate(()=>__saveCalls),1);assert.equal(await p.evaluate(()=>__activeAtSave),true);
  assert.equal((await disk(p)).falls.length,3);assert.match(await p.locator('#dftext').textContent(),/^Saving to lodestone-commons.json/);
  await put(p,await excel(p,true));await p.waitForFunction(async()=>{if(document.querySelector('#dftext').classList.contains('dirty'))return false;try{return JSON.parse(await(await __saveHandle.getFile()).text()).falls.length===4;}catch(err){if(err.name==='NotReadableError')return false;throw err;}});
  assert(await p.locator('#fms-initial-save').isHidden());assert.equal(await p.evaluate(()=>__saveCalls),1,'later imports save directly without another picker');
  await p.reload();await p.waitForFunction(()=>document.querySelector('#dftext').textContent.startsWith('Saving to lodestone-commons.json'));assert.equal((await disk(p)).falls.length,4);assert.match(await p.locator('#dftext').textContent(),/^Saving to lodestone-commons.json/,'the created file is remembered and opens through Open saved falls');await cx.close();

  // Cancel and occupied-file refusal preserve the complete unsaved import; retry succeeds.
  ({cx,p}=await fresh());x=await excel(p);await put(p,[pdf,x]);
  await p.evaluate(()=>__saveMode='cancel');await p.locator('[data-initial-save-choose]').click();
  await p.waitForFunction(()=>document.querySelector('#fms-initial-save-status').textContent.includes('Saving has not started'));
  assert(await p.locator('#fms-initial-save').isVisible());assert.equal(await p.locator('#logbody .lrow').count(),2);
  await p.evaluate(()=>__saveMode='occupied');await p.locator('[data-initial-save-choose]').click();
  await p.waitForFunction(()=>{const status=document.querySelector('#fms-initial-save-status');return status.textContent.includes('Changes not saved.')&&Array.from(status.querySelectorAll('[title]')).some(e=>e.title.includes('already contains data'));});
  assert.equal(await p.evaluate(async()=>await(await __occupiedHandle.getFile()).text()),'{"doNotReplace":true}');
  assert.doesNotMatch(await p.locator('#dftext').textContent(),/^Saving to/,'failed creation never leaves a false autosave connection');
  assert.equal(await p.locator('#logbody .lrow').count(),2);
  await p.evaluate(()=>__saveMode='new');await choose(p);assert.equal((await disk(p)).falls.length,3);await cx.close();

  // Queued selections produce one prompt only when the complete queue is done.
  ({cx,p}=await fresh());x=await excel(p);
  await p.locator('#fms-content').evaluate((el,files)=>{for(const f of files){const data=new DataTransfer();data.items.add(new File([new Uint8Array(f.bytes)],f.name,{type:f.type}));el.dispatchEvent(new DragEvent('drop',{bubbles:true,cancelable:true,dataTransfer:data}));}},[pdf,x].map(f=>({name:f.name,type:f.mimeType,bytes:Array.from(f.buffer)})));
  for(let i=0;i<200;i++){await p.__answerFixtureCategories();if(!await p.locator('#fms-report-status').textContent().then(t=>t.startsWith('Reading')))break;await p.waitForTimeout(50);}
  assert(await p.locator('#fms-initial-save').isVisible());await p.locator('[data-initial-save-later]').click();
  assert(await p.locator('#fms-save-status[data-save-state=unsaved]').isVisible());assert.equal(await p.evaluate(()=>__saveCalls),0);
  await put(p,await excel(p,true));assert(await p.locator('#fms-initial-save').isHidden(),'Not now is respected for later imports in this session');
  assert.equal(await p.locator('#logbody .lrow').count(),3);await clickSaved(p,'dfcreate');await p.waitForFunction(()=>document.querySelector('#dftext').textContent.startsWith('Saving to'));
  assert.equal((await disk(p)).falls.length,4);await cx.close();

  // Parse failure and opening JSON do not create an automatic file; verified zero does.
  ({cx,p}=await fresh());await put(p,{name:'bad.pdf',mimeType:'application/pdf',buffer:Buffer.from('%PDF invalid')});
  assert(await p.locator('#fms-initial-save').isHidden());assert.equal(await p.evaluate(()=>__saveCalls),0);
  await put(p,{name:'empty.pdf',mimeType:'application/pdf',buffer:report({empty:true})});assert(await p.locator('#fms-initial-save').isVisible());
  await choose(p);assert.equal((await disk(p)).falls.length,0);await cx.close();
  ({cx,p}=await fresh());await put(p,{name:'saved.json',mimeType:'application/json',buffer:Buffer.from(JSON.stringify({format:'lodestone.falls',version:1,building:'community',falls:[],audit:[],excelData:{}}))});
  await put(p,pdf);assert(await p.locator('#fms-initial-save').isHidden(),'an existing read-only JSON is not silently replaced');await cx.close();

  // Unsupported browsers get an explicit copy workflow, with no false autosave claim.
  ({cx,p}=await fresh(false));x=await excel(p);await put(p,[pdf,x]);
  assert.match(await p.locator('#fms-initial-save').innerText(),/cannot save changes over the same file automatically/);
  const download=p.waitForEvent('download');await choose(p);await download;
  assert.equal((JSON.parse(await p.evaluate(()=>__downloaded))).falls.length,3);assert(await p.locator('#dfconfirm').isVisible());assert.doesNotMatch(await p.locator('#dftext').textContent(),/^Saving to/);await cx.close();
  assert.deepEqual(errors,[]);assert.deepEqual(network,[]);
  console.log('PASS: automatic first-import save setup after complete batches/queues, native full-data creation and later autosave/reload, cancelled/occupied-file recovery without overwrite, deferral/retry, invalid/zero/JSON guards, and honest download-only fallback. Native OS pickers are simulated; file handles/writes are real.');
 }finally{await browser.close();}
})().catch(e=>{console.error(e.stack);process.exitCode=1;});
