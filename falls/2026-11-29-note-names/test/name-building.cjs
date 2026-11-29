'use strict';
// Report import offers an unnamed building ("Your building") the report's own
// facility name: Yes saves the (editable) name, No imports without naming,
// Cancel import applies nothing. A named building keeps the mismatch question.
const assert=require('node:assert/strict'),crypto=require('node:crypto');
const {chromium}=require('playwright'),build=require('./build-source.cjs');
const syntheticReport=require('./synthetic-report.cjs');
const assets=JSON.parse(build.html.match(/var\s+FMS_SAMPLE_ASSETS\s*=\s*(\{[^\r\n]*\})\s*;/)[1]);
const bytes=kind=>Buffer.from(assets[kind].base64,'base64');
const anchor='function loadStore()',expose='window.__nameBuilding={current:function(){return store;},xlsx:ensureXlsx};';
assert.equal(build.app.split(anchor).length,2);
const instrumented=build.app.replace(anchor,expose+anchor),hash=text=>crypto.createHash('sha256').update(text).digest('base64');
const html=build.html.replace(build.app,instrumented).replace('sha256-'+hash(build.app),'sha256-'+hash(instrumented));

(async()=>{
 const browser=await chromium.launch({channel:process.env.FALLS_TEST_BROWSER||(process.platform==='win32'?'msedge':'chromium'),args:['--mute-audio']}),errors=[],external=[];
 try{
  async function fresh(){
   const context=await browser.newContext({timezoneId:'America/New_York',viewport:{width:1333,height:745}}),origin='http://127.0.0.1:4412';
   await context.setOffline(true);await context.route(origin+'/**',route=>route.fulfill({contentType:'text/html',body:html}));
   await context.addInitScript(()=>{localStorage.setItem('ft_user','Reviewer');window.print=()=>{};HTMLAnchorElement.prototype.click=function(){};});
   const page=await context.newPage();page.setDefaultTimeout(30000);page.on('pageerror',error=>errors.push(error.message));page.on('dialog',dialog=>dialog.accept(dialog.type()==='prompt'?'Reviewer':undefined));
   page.on('request',request=>{if(/^https?:/.test(request.url())&&!request.url().startsWith(origin+'/'))external.push(request.url());});
   await page.addLocatorHandler(page.locator('#fms-initial-save[open]'),async()=>page.locator('[data-initial-save-later]').click());
   await page.clock.setFixedTime(new Date('2026-11-16T12:00:00-05:00'));await page.goto(origin+'/app.html?b=community');return {context,page};
  }
  const reportFile=(kind,buffer=bytes(kind))=>({name:assets[kind].name,buffer,mimeType:kind==='pdf'?'application/pdf':'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'});
  const reports=()=>[reportFile('pdf'),reportFile('xlsx')];
  const current=page=>page.evaluate(()=>JSON.parse(JSON.stringify(__nameBuilding.current())));
  const header=page=>page.locator('#fms-community').innerText();
  const question=page=>page.locator('dialog[aria-label="Confirm report facility"]');
  const added=page=>page.waitForFunction(()=>/incidents? added\./.test(document.querySelector('#fsttext').textContent)&&!document.querySelector('#fms-report-status').textContent.startsWith('Reading'));
  const changedExcel=async(page,name)=>Buffer.from(await page.evaluate(async({base64,name})=>{const XLSX=await __nameBuilding.xlsx(),book=XLSX.read(Uint8Array.from(atob(base64),c=>c.charCodeAt(0)),{type:'array'});book.Sheets[book.SheetNames[0]].A1={t:'s',v:name};return Array.from(new Uint8Array(XLSX.write(book,{type:'array',bookType:'xlsx'})));},{base64:assets.xlsx.base64,name}));

  // Yes: the report's name is offered, a blank name is refused, Enter saves it.
  let {context,page}=await fresh();
  assert.match(await header(page),/^Your building · /);
  await page.locator('#fileinput').setInputFiles(reports());let dialog=question(page);await dialog.waitFor();
  assert.equal(await dialog.locator('h2').innerText(),'Name this building?');
  assert.equal(await dialog.locator('p').first().innerText(),'The report says Lodestone Commons.');
  assert.equal(await dialog.locator('[data-building-name]').inputValue(),'Lodestone Commons');
  assert(await dialog.locator('[data-building-name]').evaluate(e=>e===document.activeElement),'the name field takes focus');
  assert.deepEqual(await dialog.locator('.actions button').evaluateAll(b=>b.map(x=>[x.textContent,x.className])),[['Cancel import','btn ghost'],['No','btn ghost'],['Yes','btn']]);
  await dialog.locator('[data-building-name]').fill('   ');await dialog.locator('[data-facility-name]').click();
  assert.equal(await dialog.locator('[data-building-name-error]').innerText(),'Enter a building name between 1 and 120 characters.');
  assert.equal((await current(page)).falls.length,0,'a refused name applies nothing');
  await dialog.locator('[data-building-name]').fill('Lodestone Commons');await dialog.locator('[data-building-name]').press('Enter');await added(page);
  let state=await current(page);
  assert.equal(state.falls.length,175);assert.equal(state.local.label,'Lodestone Commons');assert.equal(state.local.by,'Reviewer');
  assert(state.audit.some(a=>a.action==='local_numbers_set'&&a.extra&&a.extra.label==='Lodestone Commons'),'naming is in the activity record');
  assert.match(await header(page),/^Lodestone Commons · /);
  await page.locator('.fms-side-nav [data-fms-page="settings"]').click();await page.locator('#ccedit').click();
  assert.equal(await page.locator('#cce_building_name').inputValue(),'Lodestone Commons','Settings shows the same building name');
  assert.doesNotMatch(await page.locator('#cctitle').getAttribute('title')||'',/Beds and Care Compare entered by/,'naming alone does not claim beds or Care Compare were entered');
  await page.locator('#cce_cancel').click();await page.locator('.fms-side-nav [data-fms-page="dashboard"]').click();

  // The same reports now match the building and are not questioned again.
  await page.evaluate(()=>{window.__asked=false;new MutationObserver(()=>{if(document.querySelector('dialog[aria-label="Confirm report facility"]'))window.__asked=true;}).observe(document.body,{childList:true});document.querySelector('#fsttext').textContent='';});
  await page.locator('#fileinput').setInputFiles(reports());
  await page.waitForFunction(()=>document.querySelector('#fsttext').textContent!==''&&!document.querySelector('#fms-report-status').textContent.startsWith('Reading'));
  assert.equal(await page.evaluate(()=>window.__asked),false,'a named, matching building is not asked');

  // A named building receiving another facility's report keeps the mismatch question.
  await page.locator('#fileinput').setInputFiles(reportFile('xlsx',await changedExcel(page,'Unrecognized facility')));dialog=question(page);await dialog.waitFor();
  assert.equal(await dialog.locator('h2').count(),0);assert.equal(await dialog.locator('[data-building-name]').count(),0);
  assert.equal(await dialog.locator('p').innerText(),'This report says Unrecognized facility. Add it to Lodestone Commons?');
  assert.deepEqual(await dialog.locator('.actions button').evaluateAll(b=>b.map(x=>[x.textContent,x.className])),[['Cancel','btn ghost'],['Add','btn']]);
  await dialog.locator('[data-facility-cancel]').click();await page.waitForFunction(()=>!document.querySelector('dialog[aria-label="Confirm report facility"]'));
  assert.equal((await current(page)).local.label,'Lodestone Commons','the mismatch question never renames');
  await page.locator('#fileinput').setInputFiles(reportFile('xlsx',await changedExcel(page,'Lodestone Commons Annex')));dialog=question(page);await dialog.waitFor();
  assert.match(await dialog.locator('p').innerText(),/Lodestone Commons Annex/,'an accepted facility name never silently accepts a different facility with the same prefix');
  await dialog.locator('[data-facility-cancel]').click();
  await context.close();

  // An edited name is the one saved.
  ({context,page}=await fresh());await page.locator('#fileinput').setInputFiles(reports());dialog=question(page);await dialog.waitFor();
  await dialog.locator('[data-building-name]').fill('Lodestone Commons Unit B');await dialog.locator('[data-facility-name]').click();await added(page);
  assert.equal((await current(page)).local.label,'Lodestone Commons Unit B');assert.match(await header(page),/^Lodestone Commons Unit B · /);
  state=await current(page);assert.equal(state.reportFacilityKey,'lodestonecommons');
  await page.evaluate(()=>{window.__asked=false;new MutationObserver(()=>{if(document.querySelector('dialog[aria-label="Confirm report facility"]'))window.__asked=true;}).observe(document.body,{childList:true});document.querySelector('#fsttext').textContent='';});
  await page.locator('#fileinput').setInputFiles(reports());await added(page);
  assert.equal(await page.evaluate(()=>window.__asked),false,'editing the display name still recognizes the same report facility');
  assert(!(await page.evaluate(()=>Object.keys(localStorage).filter(k=>k.startsWith('fallsTracker.settings.v1.')).map(k=>localStorage.getItem(k)).join(''))).includes('reportFacilityKey'),'report identity is excluded from browser settings');
  await context.close();
  ({context,page}=await fresh());
  await page.locator('#fileinput').setInputFiles({name:'fictional-building.json',buffer:Buffer.from(JSON.stringify(state)),mimeType:'application/json'});
  await page.waitForFunction(()=>__nameBuilding.current().local?.label==='Lodestone Commons Unit B');
  await page.evaluate(()=>{window.__asked=false;new MutationObserver(()=>{if(document.querySelector('dialog[aria-label="Confirm report facility"]'))window.__asked=true;}).observe(document.body,{childList:true});document.querySelector('#fsttext').textContent='';});
  await page.locator('#fileinput').setInputFiles(reports());await added(page);
  assert.equal(await page.evaluate(()=>window.__asked),false,'reopening the saved JSON preserves the accepted report facility');
  await context.close();

  // No: the reports are added and the building stays unnamed.
  ({context,page}=await fresh());await page.locator('#fileinput').setInputFiles(reports());dialog=question(page);await dialog.waitFor();
  await dialog.locator('[data-facility-confirm]').click();await added(page);
  state=await current(page);assert.equal(state.falls.length,175);assert(!(state.local&&state.local.label),'No leaves the building unnamed');
  assert.match(await header(page),/^Your building · /);
  await page.locator('#fileinput').setInputFiles(reports());dialog=question(page);await dialog.waitFor();
  assert.equal(await dialog.locator('h2').innerText(),'Name this building?','No offers naming again on the next import');
  await dialog.locator('[data-facility-cancel]').click();
  await context.close();

  // Cancel import: nothing is added and the building stays unnamed.
  ({context,page}=await fresh());await page.locator('#fileinput').setInputFiles(reports());dialog=question(page);await dialog.waitFor();
  await dialog.locator('[data-facility-cancel]').click();await page.waitForFunction(()=>document.querySelector('#notices').textContent.includes('Facility confirmation was cancelled'));
  state=await current(page);assert.equal(state.falls.length,0);assert(!(state.local&&state.local.label));assert.match(await header(page),/^Your building · /);
  await context.close();

  // Escape has the same no-change outcome as Cancel import.
  ({context,page}=await fresh());await page.locator('#fileinput').setInputFiles(reports());dialog=question(page);await dialog.waitFor();
  await dialog.locator('[data-building-name]').fill('An unsaved edit');await page.keyboard.press('Escape');
  await page.waitForFunction(()=>document.querySelector('#notices').textContent.includes('Facility confirmation was cancelled'));
  state=await current(page);assert.equal(state.falls.length,0);assert(!(state.local&&state.local.label));
  assert(!state.audit.some(a=>a.action==='local_numbers_set'),'Escape does not record a name change');
  await context.close();

  // Cancelling a later category question also cancels the proposed name.
  ({context,page}=await fresh());const before=await current(page);
  await page.locator('#fileinput').setInputFiles({name:'fictional-custom-category.pdf',buffer:syntheticReport({category:'Found on floor',witnessed:''}),mimeType:'application/pdf'});
  dialog=question(page);await dialog.waitFor();await dialog.locator('[data-facility-name]').click();
  const categories=page.locator('dialog[aria-label="Facility incident categories"]');await categories.waitFor();
  assert.deepEqual(await current(page),before,'a naming answer stays staged until the whole import is accepted');
  await categories.locator('[data-cancel]').click();
  await page.waitForFunction(()=>document.querySelector('#notices').textContent.includes('Category answers remain unresolved'));
  assert.deepEqual(await current(page),before,'category cancellation leaves records, name, facility key and audit unchanged');
  assert.match(await header(page),/^Your building · /);
  await context.close();

  assert.deepEqual(errors,[]);assert.deepEqual(external,[]);
  console.log('PASS: an unnamed building is offered the report name (editable, blank refused, Enter saves); Yes names it, records it and stops the question for matching reports; No imports unnamed; Cancel import applies nothing; a named building keeps the mismatch question with app buttons.');
 }finally{await browser.close();}
})().catch(error=>{console.error(error.stack||error);process.exitCode=1;});
