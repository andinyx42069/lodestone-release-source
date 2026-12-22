const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
async function revealVerified(target){const fold=target.locator('xpath=ancestor-or-self::details[@data-followup-verified][1]');if(await fold.count()&&!await fold.evaluate(e=>e.open))await fold.locator(':scope>summary').click();}
async function revealReview(host){const toggle=host.locator('[data-followup-review-toggle]');if(await toggle.count()&&await toggle.getAttribute('aria-expanded')!=='true')await toggle.click();}
const {chromium}=require('playwright'),build=require('./build-source.cjs');
assert(build.html.includes('FMS_HISTORICAL_PREVIEW'),'this check requires the development build');
const data=JSON.parse(fs.readFileSync(path.join(__dirname,'fixtures/design/lodestone-commons-synthetic.json')));
data.tracking='off';data.liveSince='2026-11-01T00:00:00-04:00';data.followupSettings.rcaLocation='pcc';data.followupSettings.verificationNames=true;
data.falls=data.falls.slice(0,4).map((f,i)=>({...f,recordId:'practice-'+i,resident:i<3?'Resident 1':'Resident 2',residentId:i<3?'synthetic-1':'synthetic-2',
 dateTime:'2026-09-'+(10+Math.min(i,2))+'T09:00:00',dateRaw:'9/'+(10+Math.min(i,2))+'/26',typeCode:i===3?'witnessed_fall':'unwitnessed_fall',section:i===3?'Witnessed Fall':'Unwitnessed Fall',context:true,tasks:[],
 narrative:{desc:'Synthetic fall report',action:'Assisted to chair',phys:'Gait imbalance'},injuryNoted:['None'],severity:'none'}));
const origin='http://127.0.0.1:4199',actualNow='2026-11-02T16:00:00Z';
(async()=>{
 const browser=await chromium.launch({channel:process.env.FALLS_TEST_BROWSER||(process.platform==='win32'?'msedge':'chromium')});
 try{
  const c=await browser.newContext({timezoneId:'America/New_York',viewport:{width:1280,height:1000}});await c.setOffline(true);
  await c.route(origin+'/**',r=>r.fulfill({contentType:'text/html',body:build.html}));
  await c.addInitScript(()=>{
   localStorage.setItem('ft_user','Reviewer');window.__pickers=0;window.__writes=0;window.__reads=0;
   window.showOpenFilePicker=async()=>{__pickers++;return [__file];};window.showSaveFilePicker=async()=>{__pickers++;throw new DOMException('Cancelled','AbortError');};
   const write=FileSystemFileHandle.prototype.createWritable;FileSystemFileHandle.prototype.createWritable=function(...args){__writes++;return write.apply(this,args);};
   const read=File.prototype.arrayBuffer;File.prototype.arrayBuffer=function(...args){__reads++;return read.apply(this,args);};
  });
  const p=await c.newPage(),errors=[],requests=[],downloads=[];p.setDefaultTimeout(12000);
  p.on('pageerror',e=>errors.push(e.message));p.on('dialog',d=>d.accept('Reviewer'));p.on('download',d=>downloads.push(d.suggestedFilename()));
  p.on('request',r=>{if(/^https?:/.test(r.url())&&!r.url().startsWith(origin+'/'))requests.push(r.url());});
  await p.clock.setFixedTime(new Date(actualNow));await p.goto(origin+'/app.html?b=community');
  await p.evaluate(async value=>{const root=await navigator.storage.getDirectory();window.__file=await root.getFileHandle('lodestone-commons-practice.json',{create:true});const w=await __file.createWritable();await w.write(JSON.stringify(value));await w.close();__writes=0;},data);
  const nav=async page=>p.locator(`[data-fms-page="${page}"]`).filter({visible:true}).first().click();
  const disk=()=>p.evaluate(async()=>{const root=await navigator.storage.getDirectory(),h=await root.getFileHandle('lodestone-commons-practice.json');return (await h.getFile()).text();});
  const start=async date=>{await nav('settings');await p.locator('#fms-test-asof').fill(date);await p.locator('#fms-test-form [type=submit]').click();await p.waitForFunction(()=>document.body.dataset.fmsTest==='true');};
  const open=async i=>{await nav('incident-log');const row=p.locator('#logbody .lrow[data-record-id="practice-'+i+'"]');assert(await row.isVisible(),'selected historical date also governs the log window');if(!await p.locator('.fall-drop[data-record-id="practice-'+i+'"]').count())await row.click();await p.locator('.fall-drop[data-record-id="practice-'+i+'"] [data-incident-tab=followup]').click();};
  const panel=i=>p.locator('.fall-drop[data-record-id="practice-'+i+'"]');
  await nav('settings');await p.locator('#dfopen').click();await p.waitForFunction(()=>document.querySelector('#dftext').textContent.startsWith('Saving to'));
  const original=await disk();assert.equal(await p.evaluate(()=>__writes),0,'opening does not write');
  // A JSON read started just before Test mode must not replace the practice copy later.
  await p.evaluate(()=>{const read=File.prototype.arrayBuffer;window.__hold=true;File.prototype.arrayBuffer=function(...args){if(__hold)return new Promise((resolve,reject)=>{window.__lateRead=()=>Promise.resolve().then(()=>read.apply(this,args)).then(resolve,reject);});return read.apply(this,args);};});
  await p.locator('#dfopen').click();await p.waitForFunction(()=>typeof __lateRead==='function');
  await start('2026-09-12');await p.evaluate(()=>{__hold=false;__lateRead();});await p.evaluate(()=>new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(r))));
  assert.equal(await p.evaluate(()=>new Date().toISOString()),new Date(actualNow).toISOString(),'the browser clock itself stays unchanged');
  assert.equal(await p.locator('#fms-file-status').innerText(),'Practice only');assert.equal(await p.locator('#fms-save-settings').count(),0);
  assert(await p.locator('[data-fms-import]').first().isDisabled());assert.equal(await p.evaluate(()=>localStorage.getItem('ft_user')),'Reviewer');
  await nav('dashboard');await (await require('./layout-navigation.cjs').onPage(p,'needs-review')).locator('#repbody [data-flagged-list]').click();assert.match(await (await require('./layout-navigation.cjs').onPage(p,'needs-review')).locator('#repbody').innerText(),/Resident 1/);assert.equal(await (await require('./layout-navigation.cjs').onPage(p,'patterns')).locator('#patbody .pat-empty').count(),0,'historical patterns use the selected test date too');
  await (await require('./layout-navigation.cjs').onPage(p,'needs-review')).locator('#repbody [data-flag-go-repeat]').click();await p.locator('#resbody tr[data-resident]').first().locator('td').first().click();assert(await p.locator('#resbody tr[data-fall-row]').count()>0);await require('./layout-navigation.cjs').mode(p,'incidents');await p.locator('#logbody>.lrow').first().click();
  const repeated=p.locator('#logbody .fall-drop').first();await repeated.locator('[data-incident-tab=followup]').click();assert(await repeated.locator('[data-act=confirm]').count()>0);await repeated.locator('[data-act=confirm]').first().click();
  assert.match(await repeated.locator('.verified-stamp').first().getAttribute('title'),/Verified by Practice/);
  await open(3);await panel(3).locator('[data-act=neuro_yes]').click();assert(await panel(3).locator('[data-act=confirm][data-task=neuro_sheet]').isVisible());
  await panel(3).locator('[data-act=confirm][data-task=neuro_sheet]').click();assert.match(await panel(3).locator('[data-task-row=neuro_sheet] .verified-stamp').getAttribute('title'),/Verified by Practice/);
  await panel(3).locator('.followup-checks [data-followup-assessment-toggle]').click();await panel(3).locator('input[data-task=followup_72h_1]').check();assert.match(await panel(3).locator('.assessment-count').innerText(),/1\/10/);
  await panel(3).locator('[data-act=confirm][data-task=md_notified]').click();await revealVerified(panel(3).locator('[data-act=unconfirm][data-task=md_notified]'));await panel(3).locator('[data-act=unconfirm][data-task=md_notified]').click();assert(await panel(3).locator('[data-act=confirm][data-task=md_notified]').isVisible());
  await revealReview(panel(3));await panel(3).locator('[data-act=review_open_change]').click();await panel(3).locator('[data-review-new]').fill('Synthetic practice intervention');await panel(3).locator('[data-review-reason]').selectOption({index:1});
  await panel(3).locator('[data-act=review_not_fit]').click();await revealVerified(panel(3).locator('[data-falls-review]'));assert.match(await panel(3).innerText(),/Synthetic practice intervention/);assert.match(await panel(3).locator('[data-falls-review] .verified-stamp').getAttribute('title'),/Review recorded: No/);
  assert.equal(await disk(),original,'every practice completion, reversal, task issue and intervention change leaves the native file byte-for-byte unchanged');
  assert.equal(await p.evaluate(()=>__writes),0);assert.equal(await p.evaluate(()=>localStorage.getItem('ft_user')),'Reviewer','practice identity is not persisted');assert.equal(await p.evaluate(()=>Object.values(localStorage).some(v=>v.includes('Synthetic practice intervention'))),false,'no practice resident copy is cached');
  // Bypass disabled presentation to exercise the independent file/export guards.
  await nav('dashboard');assert(await (await require('./layout-navigation.cjs').onPage(p,'dashboard')).locator('#boardxlsx').isDisabled());assert(await (await require('./layout-navigation.cjs').onPage(p,'dashboard')).locator('#boardpdf').isDisabled());
  await (await require('./layout-navigation.cjs').onPage(p,'dashboard')).locator('#boardxlsx').evaluate(b=>{b.disabled=false;b.click();});assert.deepEqual(downloads,[]);
  const reads=await p.evaluate(()=>__reads);await p.locator('#fileinput').evaluate((el,body)=>{el.disabled=false;const d=new DataTransfer();d.items.add(new File([body],'practice-input.json',{type:'application/json'}));el.files=d.files;el.dispatchEvent(new Event('change',{bubbles:true}));},original);
  assert.equal(await p.evaluate(()=>__reads),reads);assert.equal(await p.evaluate(()=>__pickers),2);assert.equal(await disk(),original);
  await p.locator('#fms-saved-details > summary').click();await p.locator('#dfdownload').evaluate(b=>{b.disabled=false;b.click();});assert.deepEqual(downloads,[]);await p.keyboard.press('Escape');
  await start('2026-09-13');await open(3);assert.match(await panel(3).locator('[data-task-row=neuro_sheet] .verified-stamp').getAttribute('title'),/Verified by Practice/,'changing test date keeps the practice session');
  if(process.env.FALLS_PREVIEW_DIR){await panel(3).screenshot({path:path.join(process.env.FALLS_PREVIEW_DIR,'interactive-history.png')});await p.locator('#fms-test-banner').screenshot({path:path.join(process.env.FALLS_PREVIEW_DIR,'practice-banner.png')});}
  await p.locator('#fms-test-banner [data-fms-test-reset]').click();assert.equal(await p.locator('body').getAttribute('data-fms-test'),'false');assert.equal(await disk(),original);assert.equal(await p.evaluate(()=>__writes),0);
  await nav('settings');assert.equal(await p.locator('[data-set-followup=off]').getAttribute('aria-pressed'),'true');assert.equal(await p.locator('#fms-monitoring-date').inputValue(),'2026-11-01');assert.equal(await p.locator('#fms-save-settings').count(),0);
  // The restored native connection can still save real changes after the test.
  await p.locator('[data-set-docflags=off]').click();await p.waitForFunction(()=>!document.querySelector('#dftext').classList.contains('dirty'));
  const realSaved=JSON.parse(await disk());assert.equal(realSaved.docFlags,'off');assert(realSaved.falls.every(f=>f.context&&f.tasks.length===0));assert(!JSON.stringify(realSaved).includes('Synthetic practice intervention'));assert(!realSaved.audit.some(a=>a.by==='Practice'));
  const beforeReload=await disk();await start('2026-09-12');await open(3);await panel(3).locator('[data-act=confirm][data-task=md_notified]').click();
  const writesBeforeReload=await p.evaluate(()=>__writes);await p.reload();await p.waitForFunction(()=>document.querySelector('#dftext').textContent.startsWith('Saving to'));assert.equal(await p.locator('body').getAttribute('data-fms-test'),'false');assert.equal(await disk(),beforeReload);assert.equal(await p.evaluate(()=>__writes),0);assert(writesBeforeReload>0);
  for(const width of [1280,390]){await p.setViewportSize({width,height:1000});await start('2026-09-12');assert(await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1),'practice layout fits '+width);await p.locator('#fms-test-banner [data-fms-test-reset]').click();}
  assert.deepEqual(errors,[]);assert.deepEqual(requests,[]);assert.deepEqual(downloads,[]);await c.close();
  const unsaved=await browser.newContext({timezoneId:'America/New_York'});await unsaved.setOffline(true);await unsaved.route(origin+'/**',r=>r.fulfill({contentType:'text/html',body:build.html}));
  const q=await unsaved.newPage();q.on('dialog',d=>d.accept(d.type()==='prompt'?'Reviewer':undefined));await q.clock.setFixedTime(new Date(actualNow));await q.goto(origin+'/app.html?b=community');
  await q.locator('#fileinput').setInputFiles({name:'lodestone-commons-unsaved.json',mimeType:'application/json',buffer:Buffer.from(JSON.stringify(data))});
  const nav2=async page=>q.locator(`[data-fms-page="${page}"]`).filter({visible:true}).first().click();
  await nav2('settings');await q.locator('[data-set-docflags=off]').click();await nav2('incident-log');await q.locator('#rangeseg [data-r=all]').click();await q.locator('#logbody>.lrow[data-record-id=practice-0]').click();await q.locator('.fall-drop [data-incident-tab=report]').click();await q.locator('.fall-drop [data-act=major_mark]').click();await nav2('settings');
  assert(await q.locator('#fms-save-status[data-save-state=unsaved]').isVisible());
  await q.locator('#fms-test-asof').fill('2026-09-12');await q.locator('#fms-test-form [type=submit]').click();assert.match(await q.locator('#unsavednotice').innerText(),/original work has unsaved changes/);
  assert(await q.evaluate(()=>!window.dispatchEvent(new Event('beforeunload',{cancelable:true}))),'practice keeps the real unsaved-work protection');
  await q.locator('#fms-test-banner [data-fms-test-reset]').click();await nav2('settings');assert.equal(await q.locator('[data-set-docflags=off]').getAttribute('aria-pressed'),'true');assert(await q.locator('#fms-save-status[data-save-state=unsaved]').isVisible());await unsaved.close();
  console.log('PASS: historical practice from follow-up-off, repeat-faller and log controls, simulated task dates, neuro/slot/Undo/intervention workflows, zero native writes/exports/new-import reads during practice, exact exit/reload restoration and working real saving afterward.');
 }finally{await browser.close();}
})().catch(e=>{console.error(e.stack);process.exitCode=1;});
