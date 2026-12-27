const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
const {chromium}=require('playwright'),build=require('./build-source.cjs'),report=require('./synthetic-report.cjs');
const crypto=require('node:crypto'),scriptHash=s=>crypto.createHash('sha256').update(s).digest('base64');
const reportProbe='window.__readReportSource=function(){return {meta:JSON.parse(JSON.stringify(LAST_IMPORT_META)),supportJson:JSON.stringify(lastResult,null,2)};};';
assert.equal(build.app.split('function loadStore()').length,2);
const reportApp=build.app.replace('function loadStore()',reportProbe+'function loadStore()');
assert.equal(build.html.split('sha256-'+scriptHash(build.app)).length,2);
const reportHtml=build.html.replace(build.app,reportApp).replace('sha256-'+scriptHash(build.app),'sha256-'+scriptHash(reportApp));
const fixture=JSON.parse(fs.readFileSync(path.join(__dirname,'fixtures/design/lodestone-commons-synthetic.json')));
const fresh=()=>({...structuredClone(fixture),reportCoverage:[],runCheck:{},excelData:{}});
const stamp=date=>new Date(date).getTime(),origin='http://127.0.0.1:4208';
(async()=>{const browser=await chromium.launch({channel:process.env.FALLS_TEST_BROWSER||(process.platform==='win32'?'msedge':'chromium')});try{
 const cx=await browser.newContext({timezoneId:'America/New_York',viewport:{width:1333,height:745}});await cx.setOffline(true);
 await cx.route(origin+'/**',r=>r.fulfill({contentType:'text/html',body:reportHtml}));
 await cx.addInitScript(()=>{window.showOpenFilePicker=async()=>[window.__file];FileSystemHandle.prototype.requestPermission=function(){return Promise.resolve('granted');};});
 const p=await cx.newPage(),errors=[];p.setDefaultTimeout(10000);p.on('pageerror',e=>errors.push(e.message));p.on('dialog',d=>d.accept('Reviewer'));
 await require('./initial-save-prompt.cjs')(p);await p.clock.setFixedTime(new Date('2026-11-04T17:00:00Z'));await p.goto(origin+'/app.html?b=community');
 const nav=async page=>p.locator('.fms-side-nav [data-fms-page="'+page+'"]').click();
 const text=()=>p.locator('#fms-import-empty').innerText();
 const open=async(data,name)=>{await p.locator('#fileinput').setInputFiles({name,mimeType:'application/json',buffer:Buffer.from(JSON.stringify(data))});await p.waitForFunction(name=>document.querySelector('#dftext').textContent.includes(name)&&!document.querySelector('#fms-report-status').textContent.startsWith('Reading'),name);};
 const saved={...fresh(),lastPdfAt:'2026-11-03T19:20:00Z',lastXlsAt:'2026-11-04T19:20:00Z',latestRun:{pdf:stamp('2026-09-23T15:00:00-04:00'),xls:stamp('2026-10-09T16:00:00-04:00')}};
 const bytes=JSON.stringify(saved);
 await p.evaluate(async bytes=>{const root=await navigator.storage.getDirectory();window.__file=await root.getFileHandle('lodestone-commons-report-date.json',{create:true});const w=await __file.createWritable();await w.write(bytes);await w.close();},bytes);
 await nav('settings');await p.locator('#dfopen').click();await p.waitForFunction(()=>document.querySelector('#dftext').textContent.startsWith('Saving to'));
 for(const page of ['dashboard','incident-log']){await nav(page);assert.equal(await text(),'Oct 9','JSON shows the newest report, not the later import timestamp');assert.match(await p.locator('#fms-import-empty').getAttribute('title'),/PDF: Sep 23\..*Excel: Oct 9\./);}
 await p.reload();await p.waitForFunction(()=>document.querySelector('#dftext').textContent.startsWith('Saving to'));assert.equal(await text(),'Oct 9','Open saved falls restores the date on a new page session');
 assert.equal(await p.evaluate(async()=>{const root=await navigator.storage.getDirectory(),h=await root.getFileHandle('lodestone-commons-report-date.json');return (await h.getFile()).text();}),bytes,'displaying the date does not rewrite the connected JSON');
 const cases=[
  ['run-check',{...fresh(),runCheck:{pdf:{runDate:'October 15, 2026'},xls:{runDate:'October 17, 2026'}}},'Oct 17'],
  ['coverage',{...fresh(),reportCoverage:[{source:'incident-detail-pdf',runDate:'2026-09-28',s:1,e:2}]},'Sep 28'],
  ['excel-row',{...fresh(),excelData:{synthetic:{runDate:'October 8, 2026',runAt:stamp('2026-10-09T16:00:00-04:00')}}},'Oct 9'],
  ['incident-provenance',(()=>{const d=fresh();d.falls[0].pdfAsOf=stamp('2026-10-02T15:00:00-04:00');d.lastPdfAt='2026-11-04T17:00:00Z';return d;})(),'Oct 2'],
  ['status-provenance',(()=>{const d=fresh();d.falls[0].statusAsOf='2026-10-03';return d;})(),'Oct 3'],
  ['different-file',{...fresh(),latestRun:{pdf:stamp('2025-09-22T15:00:00-04:00')}},'Sep 22, 2025'],
  ['missing-run-date',{...fresh(),lastPdfAt:'2026-11-04T17:00:00Z',reportCoverage:[{s:1,e:stamp('2027-12-31')}]},'Report date not recorded'],
  ['empty-report',{...fresh(),falls:[],latestRun:{pdf:stamp('2026-10-21T15:00:00-04:00')}},'Oct 21']
 ];
 for(const [name,data,expected] of cases){await open(data,'lodestone-commons-'+name+'.json');assert.equal(await text(),expected,name);assert(await p.locator('#importdetails').isHidden(),'another JSON never inherits session-only matching counts');}
 // A fresh PDF keeps its matching-count link; an older PDF cannot replace the newest saved run.
 await open({...fresh(),falls:[]},'lodestone-commons-new.json');await p.locator('#fileinput').setInputFiles({name:'synthetic.pdf',mimeType:'application/pdf',buffer:report()});
 await p.waitForFunction(()=>!document.querySelector('#importdetails').hidden&&document.querySelector('#importdetails').textContent.includes('1 of 1 matched'));
 assert.match(await p.locator('#importdetails').innerText(),/^Oct 23/);await p.locator('#importdetails').click();assert(await p.locator('#imppanel').isVisible());await p.locator('#imppanel [data-imp-close]').first().click();
 await open({...fresh(),latestRun:{xls:stamp('2026-10-26T15:00:00-04:00')}},'lodestone-commons-newer-excel.json');await p.locator('#fileinput').setInputFiles({name:'older-synthetic.pdf',mimeType:'application/pdf',buffer:report()});
 await p.waitForFunction(()=>!document.querySelector('#fms-report-status').textContent.startsWith('Reading'));assert.match(await p.locator('#importdetails').innerText(),/^Oct 26 · PDF details$/,'older PDF keeps its details link without replacing the newest report date');const originalReportSource=await p.evaluate(()=>__readReportSource());assert.equal(originalReportSource.meta.runDate,'October 23, 2026');assert.equal(originalReportSource.meta.runTime,'3:00 PM');await p.locator('#importdetails').click();assert.equal(await p.locator('#imppanel .imp-info').evaluate(el=>[...el.querySelectorAll('div')].find(row=>row.querySelector('dt')?.textContent==='Run').querySelector('dd').textContent),'Oct 23, 3:00 PM');assert.deepEqual(await p.evaluate(()=>__readReportSource()),originalReportSource,'Run presentation preserves every raw metadata field and exact support JSON');await p.locator('#imppanel [data-imp-close]').first().click();
 for(const width of [1333,390]){await p.setViewportSize({width,height:745});await nav('incident-log');assert.match(await p.locator('#importdetails').innerText(),/^Oct 26/);assert(await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1));}
 assert.deepEqual(errors,[]);await cx.close();console.log('PASS: Open saved falls restores the newest saved report date after reload; PDF/Excel and legacy provenance, file isolation, empty/missing dates, current PDF details, older-report protection, unchanged JSON and responsive footer.');
}finally{await browser.close();}})().catch(e=>{console.error(e.stack);process.exitCode=1;});
