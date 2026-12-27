const assert=require('node:assert/strict'),path=require('node:path');
const {pathToFileURL}=require('node:url');
const {chromium}=require('playwright');
const report=require('./synthetic-report.cjs');
async function wait(p,f){for(let i=0;i<300;i++){if(p.__answerFixtureCategories)await p.__answerFixtureCategories();if(await p.evaluate(f))return;await p.waitForTimeout(40);}throw Error('Timed out: '+await p.locator('#notices').innerText());}
(async()=>{const browser=await chromium.launch();try{
 const ctx=await browser.newContext();await ctx.setOffline(true);
 await ctx.addInitScript(()=>{
  window.__disk={text:'',mtime:0,writes:0,cancel:false};const d=window.__disk;
  const h={name:'community.json',queryPermission:async()=>'granted',requestPermission:async()=>'granted',getFile:async()=>new File([d.text],'community.json',{lastModified:d.mtime}),createWritable:async()=>{let text;return {write:async t=>text=t,close:async()=>{d.text=text;d.mtime++;d.writes++;},abort:async()=>{}};}};
  window.showOpenFilePicker=async()=>[h];window.showSaveFilePicker=async()=>{if(d.cancel)throw new DOMException('Cancelled','AbortError');return h;};
 });
 const p=await ctx.newPage(),errors=[],network=[];p.on('pageerror',e=>errors.push(e.message));p.on('request',r=>{if(/^https?:/.test(r.url()))network.push(r.url());});p.on('dialog',d=>d.accept());
 await require('./initial-save-prompt.cjs')(p);await require('./fixture-categories.cjs')(p);
 const url=pathToFileURL(path.resolve(__dirname,'../'+require('./build-source.cjs').relative)).href+'?b=community';
 async function fresh(){await p.goto(url);await p.locator('.fms-tabs [data-fms-page=dashboard]').click();/* Initialize embedded SheetJS for fixture generation; exports are hidden on first run. */await (await require('./layout-navigation.cjs').onPage(p,'dashboard')).locator('#boardxlsx').evaluate(b=>b.click());await wait(p,()=>!!window.XLSX);await p.evaluate(()=>{window.__statuses=[];new MutationObserver(()=>__statuses.push(document.querySelector('#fsttext').textContent)).observe(document.querySelector('#fsttext'),{childList:true,subtree:true});});}
 async function excel(extra=false){return {name:'synthetic.xlsx',mimeType:'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',buffer:Buffer.from(await p.evaluate(extra=>{
  const rows=[['Lodestone Commons','Date: October 23, 2026'],['Time: 3:05 PM'],['Incident #','Incident Status','Incident Type','Resident Name','Resident ID','Incident Date/Time'],['42','Closed','Witnessed Fall','Test, Resident 01','SYN1','10/23/2026 2:30 PM'],['43','Closed','Witnessed Fall','Resident 2','SYN2','10/22/2026 2:30 PM'],['44','Closed','Skin Tear','Resident 3','SYN3','10/21/2026 2:30 PM']];
  if(extra)rows.push(['45','Closed','Witnessed Fall','Resident 4','SYN4','10/20/2026 2:30 PM']);const wb=XLSX.utils.book_new();XLSX.utils.book_append_sheet(wb,XLSX.utils.aoa_to_sheet(rows),'Synthetic');return Array.from(new Uint8Array(XLSX.write(wb,{type:'array',bookType:'xlsx'})));
 },extra))};}
 const pdf={name:'synthetic.pdf',mimeType:'application/pdf',buffer:report()};
 async function put(files){await p.locator('#fileinput').setInputFiles(files);await wait(p,()=>!document.querySelector('#fms-report-status').textContent.startsWith('Reading'));}
 await fresh();let x=await excel();await put([x,pdf]);assert.equal(await p.locator('#fsttext').innerText(),'3 incidents added.');assert.deepEqual(await p.evaluate(()=>__statuses),['3 incidents added.']);assert(await p.locator('#fms-create-data').isVisible());
 await p.evaluate(()=>__disk.cancel=true);await p.locator('#fms-create-data').click();await p.waitForTimeout(100);assert(await p.locator('#fms-create-data').isVisible());assert.equal(await p.evaluate(()=>__disk.writes),0);
 await p.evaluate(()=>__disk.cancel=false);await p.locator('#fms-create-data').click();await wait(p,()=>__disk.writes>0);assert.equal(await p.evaluate(()=>JSON.parse(__disk.text).falls.length),3);assert(await p.locator('#fms-create-data').isHidden());
 await put(await excel(true));assert.equal(await p.locator('#fsttext').innerText(),'1 incident added.');await wait(p,()=>JSON.parse(__disk.text).falls.length===4);assert(await p.locator('#fms-create-data').isHidden());
 await put([x,pdf]);assert.equal(await p.locator('#fsttext').innerText(),'0 incidents added.');
 await fresh();x=await excel();await put([pdf,x]);assert.equal(await p.locator('#fsttext').innerText(),'3 incidents added.');assert.deepEqual(await p.evaluate(()=>__statuses),['3 incidents added.']);
 await fresh();await put(pdf);assert.equal(await p.locator('#fsttext').innerText(),'1 incident added.');await put(x);assert.equal(await p.locator('#fsttext').innerText(),'2 incidents added.');
 await fresh();await p.locator('#fms-content').evaluate((el,files)=>{for(const f of files){const d=new DataTransfer();d.items.add(new File([new Uint8Array(f.bytes)],f.name,{type:f.type}));el.dispatchEvent(new DragEvent('drop',{bubbles:true,cancelable:true,dataTransfer:d}));}},[x,pdf].map(f=>({name:f.name,type:f.mimeType,bytes:Array.from(f.buffer)})));await wait(p,()=>!document.querySelector('#fms-report-status').textContent.startsWith('Reading'));assert.deepEqual(await p.evaluate(()=>__statuses),['3 incidents added.','0 incidents added.'],'queued selections snapshot only when each starts');
 await fresh();await put([{name:'bad.pdf',mimeType:'application/pdf',buffer:Buffer.from('%PDF invalid')},x]);assert.equal(await p.locator('#fsttext').innerText(),'');assert.match(await p.locator('#notices').innerText(),/Import stopped/);assert.equal(await p.locator('#logbody .lrow').count(),0);assert(!/[—]|incident\(s\)|to the board/.test(await p.locator('#notices').innerText()));
 await fresh();await put({name:'empty.json',mimeType:'application/json',buffer:Buffer.from(JSON.stringify({format:'lodestone.falls',version:1,building:'community',falls:[],audit:[],excelData:{}}))});assert(await p.locator('#fms-create-data').isHidden());assert(await p.locator('#filestatus').isHidden());await put([x,pdf]);assert.equal(await p.locator('#fsttext').innerText(),'3 incidents added.');assert(await p.locator('#fms-create-data').isHidden(),'an existing read-only file is not silently replaced');
 assert.deepEqual(errors,[]);assert.deepEqual(network,[]);console.log('PASS: full batch counts both orders, Excel-only non-fall incidents, PDF upgrades, duplicate imports, existing records, partial failure, one summary, JSON opening, cancelled creation, new native data file and subsequent automatic saves, offline/no external requests.');
}finally{await browser.close();}})().catch(e=>{console.error(e.stack);process.exitCode=1;});
