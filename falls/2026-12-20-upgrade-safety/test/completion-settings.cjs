const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),vm=require('node:vm');
const {chromium}=require('playwright'),build=require('./build-source.cjs');
const html=fs.readFileSync(build.file,'utf8'),origin='http://127.0.0.1:4199';
const models={};vm.runInNewContext(build.scripts[0],models);
const fixture=JSON.parse(fs.readFileSync(path.join(__dirname,'fixtures/design/lodestone-commons-synthetic.json')));
fixture.falls=fixture.falls.slice(0,3).map((f,i)=>({...f,recordId:'test-fall-'+i,resident:'Resident '+(i+1),residentId:'test-resident-'+i,dateTime:'2026-11-01T09:00:00',dateRaw:'11/1/26',context:false,tasks:[],dq:['DQ4_no_action'],injuryNoted:['None'],narrative:{desc:'Synthetic only',action:'',phys:'Gait imbalance'},reportFields:{action:true}}));
fixture.falls[0].injuryNoted=['Fracture'];fixture.liveSince='2026-10-01';fixture.followupSettings.rcaLocation='pcc';fixture.followupSettings.verificationNames=true;
const task=(key,extra={})=>({taskId:key,key,label:key,status:'open',due:'2026-11-01T17:00:00',confirmedBy:null,confirmedAt:null,...extra});
fixture.falls[0].tasks=[task('md_notified',{label:'Physician/practitioner notified'}),task('followup_72h',{taskId:'followup_72h_1',slot:1,label:'Post-fall assessment - check 1 of 2'}),task('followup_72h',{taskId:'followup_72h_2',slot:2,label:'Post-fall assessment - check 2 of 2'}),task('neuro_review'),models.FallsReview.initial(fixture.falls[0]),task('rca',{label:'RCA completed in PCC'})];
models.FollowupModel.manual(fixture,fixture.falls[0],{name:'Building review',instructions:'Synthetic instructions',due:'2026-11-03T12:00:00Z'},'manual_test','Reviewer','2026-11-01T12:00:00Z');
fixture.falls[1].excelOnly=true;fixture.falls[1].tasks=[task('md_notified',{label:'Physician/practitioner notified'})];
fixture.falls[2].context=true;fixture.falls[2].dateTime='2026-09-01T09:00:00';
fixture.falls.push({...fixture.falls[1],recordId:'test-fall-3',resident:'Resident 4',residentId:'test-resident-3',typeCode:null,section:'Other skin incident',tasks:[task('report_closed',{label:'Incident report closed and signed'}),task('neuro_sheet',{label:'Legacy neuro task'})]});

(async()=>{
 const browser=await chromium.launch({channel:process.env.FALLS_TEST_BROWSER||(process.platform==='win32'?'msedge':'chromium')});
 try{
  const c=await browser.newContext({timezoneId:'America/New_York',viewport:{width:1280,height:950}});await c.setOffline(true);
  await c.route(origin+'/**',r=>r.fulfill({contentType:'text/html',body:html}));
  await c.addInitScript(()=>{
   const create=URL.createObjectURL;URL.createObjectURL=function(b){if(b.type==='application/json')window.__download=b.text();return create.call(URL,b);};
   window.showOpenFilePicker=async()=>[window.__file];window.__saveCalls=0;
   window.showSaveFilePicker=async()=>{__saveCalls++;if(window.__cancelSave)throw new DOMException('Cancelled','AbortError');return window.__newFile;};
  });
  const p=await c.newPage(),errors=[],requests=[];p.setDefaultTimeout(10000);p.on('pageerror',e=>errors.push(e.message));p.on('dialog',d=>d.accept('Reviewer'));
  p.on('request',r=>{if(/^https?:/.test(r.url())&&!r.url().startsWith(origin+'/'))requests.push(r.url());});
  await p.clock.setFixedTime(new Date('2026-11-02T16:00:00Z'));
  await p.goto(origin+'/app.html?b=community');
  await p.evaluate(async data=>{const dir=await navigator.storage.getDirectory();window.__file=await dir.getFileHandle('lodestone-commons.json',{create:true});const w=await __file.createWritable();await w.write(JSON.stringify(data));await w.close();},fixture);
  const nav=async name=>p.locator(`[data-fms-page="${name}"]`).filter({visible:true}).first().click();
  await nav('settings');await p.locator('#dfopen').click();await p.waitForFunction(()=>document.querySelector('#dftext').textContent.startsWith('Saving to'));
  const disk=async()=>p.evaluate(async()=>JSON.parse(await(await(await(await navigator.storage.getDirectory()).getFileHandle('lodestone-commons.json')).getFile()).text()));
  const open=async id=>{await nav('incident-log');await (await require('./layout-navigation.cjs').onPage(p,'timeframe')).locator('#rangeseg [data-r=all]').click();const row=p.locator('#logbody .lrow').filter({hasText:'Resident '+(id+1)});if(!await p.locator(`.fall-drop[data-record-id="test-fall-${id}"]`).count())await row.click();};
  const panel=()=>p.locator('.fall-drop[data-record-id="test-fall-0"]');
  const saved=async()=>{await p.waitForFunction(()=>!document.querySelector('#dftext').classList.contains('dirty')&&!document.querySelector('#dftext').textContent.includes('not saved yet'));await require('./followup-disclosures.cjs')(panel());};
  await open(0);
  assert.match(await panel().locator('.followup-count').filter({visible:true}).getAttribute('title'),/does not prove the assessment exists in the EHR/);
  // Two queued clicks produce one confirmation, with who/when written to the real file.
  await panel().locator('[data-act=confirm][data-task=md_notified]').evaluate(b=>{b.click();b.click();});await saved();
  let data=await disk(),done=data.falls[0].tasks.find(t=>t.key==='md_notified');
  assert.equal(done.status,'confirmed');assert.equal(done.confirmedBy,'Reviewer');assert.equal(done.confirmedAt,'2026-11-02T16:00:00.000Z');
  assert.equal(data.audit.filter(a=>a.action==='task_confirmed'&&a.taskId==='md_notified').length,1);
  await panel().locator('.followup-checks [data-followup-assessment-toggle]').click();await panel().locator('input[data-task=followup_72h_1]').check();await saved();
  assert.match(await panel().locator('.assessment-count').innerText(),/1\/2/);
  await panel().locator('[data-act=neuro_yes]').click();await saved();
  assert(await panel().locator('[data-act=confirm][data-task=neuro_sheet]').isVisible());
  await panel().locator('[data-act=confirm][data-task=neuro_sheet]').click();await saved();
  await panel().locator('[data-act=review_fits]').click();await saved();
  await panel().locator('[data-act=confirm][data-task=rca]').click();await saved();
  assert.doesNotMatch(await panel().innerText(),/Building-added/);assert.match(await panel().locator('[data-task-row=manual_test] .task-name').getAttribute('title'),/Synthetic instructions/);
  await panel().locator('[data-act=confirm][data-task=manual_test]').click();await saved();
  await panel().locator('[data-incident-tab=docs]').click();assert.equal(await panel().locator('[data-act=issue_fixed]').count(),0);assert(await panel().locator('.disc-review[data-issue=DQ4_no_action] .disc-card').getAttribute('title'));assert.equal(await panel().locator('.disc-review[data-issue=DQ4_no_action] details').count(),0);
  await p.reload();await p.waitForFunction(()=>document.querySelector('#dftext').textContent.startsWith('Saving to'));await open(0);
  assert.match(await panel().locator('[data-task-row=md_notified] .verified-stamp').getAttribute('title'),/Verified by Reviewer/);await panel().locator('[data-incident-tab=docs]').click();assert.equal(await panel().locator('[data-act=issue_fixed]').count(),0);await panel().locator('[data-incident-tab=followup]').click();
  await require('./followup-disclosures.cjs')(panel());await panel().locator('[data-act=unconfirm][data-task=md_notified]').click();await saved();
  data=await disk();assert.equal(data.falls[0].tasks.find(t=>t.key==='md_notified').status,'open');
  assert(data.audit.some(a=>a.action==='task_unconfirmed'&&a.extra.priorBy==='Reviewer'));
  await panel().locator('[data-incident-tab=docs]').click();
  assert.equal(await panel().locator('[data-act=issue_dismiss]').count(),0,'documentation notices have no Dismiss buttons');
  assert(await panel().locator('.disc-review[data-issue=DQ4_no_action]').isVisible());assert.equal(await panel().locator('[data-act=issue_fixed]').count(),0);
  await open(1);await p.locator('.fall-drop[data-record-id="test-fall-1"] [data-incident-tab=followup]').click();assert(await p.locator('.fall-drop[data-record-id="test-fall-1"] [data-act=confirm][data-task=md_notified]').isVisible(),'Excel-only active falls can be verified manually');const excel=p.locator('.fall-drop[data-record-id="test-fall-1"]');await excel.locator('[data-incident-tab=report]').click();assert.equal(await excel.locator('.excel-only-note').innerText(),'Excel export only. Nursing description, factors and notes come from the PDF.');assert.equal(await excel.locator('.fall-narrative,.report-text-row:not([data-incident-interventions])').count(),0,'Excel-only incidents have no invented PDF narrative fields');const interventions=excel.locator('[data-incident-interventions]');assert.equal(await interventions.count(),1,'Excel-only falls retain the required Interventions row');assert.equal(await interventions.locator('[data-flag-add="test-fall-1"]').count(),1);assert.equal(await interventions.locator('[data-intervention-source=pcc]').count(),0);
  await open(2);assert.equal(await p.locator('.fall-drop[data-record-id="test-fall-2"] [data-act=confirm]').count(),0,'history stays outside active follow-up');
  assert.equal(await p.locator('.fall-drop[data-record-id="test-fall-2"] .mini-follow').count(),0,'pre-start history has no empty Follow-up panel');
  assert.doesNotMatch(await p.locator('.fall-drop[data-record-id="test-fall-2"]').innerText(),/before the building’s follow-up start date/);
  await nav('incident-log');await p.locator('#logscope [data-s=all]').click();await open(3);
  const nonfall=p.locator('.fall-drop[data-record-id="test-fall-3"]');assert.equal(await nonfall.locator('[data-incident-tab=followup],.mini-follow').count(),0);
  assert.equal(await nonfall.locator('[data-act=confirm]').count(),0);
  assert.equal(await nonfall.locator('[data-task=neuro_sheet],[data-act=issue_dismiss]').count(),0,'no post-fall actions or Dismiss on non-fall notices');
  assert.equal((await disk()).falls[3].tasks.length,2,'rendering preserves legacy stored tasks');
  // One Settings action collects multiple unsaved sections before any re-render.
  await nav('settings');assert.equal(await p.locator('#fms-save-settings').count(),0);
  await p.locator('[data-bt-name=md_notified]').fill('Building provider review');
  await p.locator('#fms-monitoring-date').fill('2026-10-15');
  if(!await p.locator('#bt-schedule-form').isVisible())await p.locator('[aria-controls=bt-schedule-form]').click();await p.locator('#bt-schedule-form [name=everyHours]').fill('12');
  await p.locator('[name=rcaLocation][value=tool]').check();
  await p.locator('#shifteditor [data-f=name]').first().fill('Day review');
  if(!await p.locator('#cce_building_name').isVisible())await p.locator('#ccedit').click();await p.locator('#cce_building_name').fill('Lodestone Commons');await p.locator('#cce_beds').fill('120');
  await require('./save-settings.cjs')(p);await p.waitForFunction(()=>document.querySelector('#fms-settings-save-status').textContent.startsWith('Settings saved in browser'));
  data=await disk();assert.equal(data.followupSettings.taskNames.md_notified,'Building provider review');
  assert.equal(data.followupSettings.followupSchedule.everyHours,12);assert.equal(data.followupSettings.rcaLocation,'tool');
  assert.equal(data.local.beds,120);assert.equal(data.facility.building.shifts[0].name,'Day review');assert.match(data.liveSince,/2026-10-15/);
  let before=JSON.stringify(data.followupSettings);
  await p.locator('[data-bt-name=md_notified]').fill('Updated provider review');await require('./save-settings.cjs')(p);before=JSON.stringify((await disk()).followupSettings);
  if(!await p.locator('#bt-schedule-form').isVisible())await p.locator('[aria-controls=bt-schedule-form]').click();await p.locator('#bt-schedule-form [name=everyHours]').fill('0');
  await require('./save-settings.cjs')(p);assert.match(await p.locator('#fms-settings-save-status').innerText(),/not saved/);
  assert.equal(JSON.stringify((await disk()).followupSettings),before,'invalid settings reject all draft sections atomically');
  await p.reload();await p.waitForFunction(()=>document.querySelector('#dftext').textContent.startsWith('Saving to'));await nav('settings');
  assert.equal(await p.locator('[data-bt-name=md_notified]').inputValue(),'Updated provider review');
  if(!await p.locator('#cce_building_name').isVisible())await p.locator('#ccedit').click();assert.equal(await p.locator('#cce_beds').inputValue(),'120');await p.locator('#cce_cancel').click();
  for(const width of [1280,768,390]){await p.setViewportSize({width,height:950});assert(await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1),'Settings overflow '+width);}
  await open(0);assert(await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1),'open fall fits a phone');
  assert(await panel().locator('[data-act=confirm][data-task=md_notified]').isVisible());
  await panel().locator('[data-falls-review] .task-name').focus();
  const widths=await panel().locator('[data-falls-review]').evaluate(e=>({row:e.getBoundingClientRect().width,label:e.querySelector('.ti').getBoundingClientRect().width}));
  assert(widths.label>=widths.row*.8,'review instructions keep a readable column');
  if(process.env.FALLS_PREVIEW_DIR){await p.setViewportSize({width:1280,height:950});await nav('settings');await p.locator('.set-head').screenshot({path:path.join(process.env.FALLS_PREVIEW_DIR,'settings-save.png')});await open(0);await panel().screenshot({path:path.join(process.env.FALLS_PREVIEW_DIR,'followup-completion.png')});}
  await c.close();
  // Save settings leaves file setup to the explicit Start saving control.
  const cx=await browser.newContext();await cx.setOffline(true);await cx.route(origin+'/**',r=>r.fulfill({contentType:'text/html',body:html}));
  const q=await cx.newPage();q.on('dialog',d=>d.accept('Reviewer'));q.on('pageerror',e=>errors.push(e.message));
  await q.goto(origin+'/app.html?b=community');await navFallback(q);
  await q.evaluate(async()=>{const root=await navigator.storage.getDirectory();window.__newFile=await root.getFileHandle('settings.json',{create:true});window.__calls=0;window.showSaveFilePicker=async()=>{__calls++;throw new DOMException('Cancelled','AbortError');};});
  await q.locator('#shifteditor [data-f=name]').first().fill('Day review');await require('./save-settings.cjs')(q);await q.waitForFunction(()=>document.querySelector('#fms-settings-save-status').textContent.startsWith('Settings saved in browser'));
  assert.equal(await q.evaluate(()=>__calls),0);assert(await q.locator('#fms-save-status[data-save-state=unsaved]').isHidden());await q.locator('#dfcreate').click();assert.equal(await q.evaluate(()=>__calls),1);assert(await q.locator('#fms-save-status[data-save-state=unsaved]').isHidden());
  await q.evaluate(()=>window.showSaveFilePicker=async()=>__newFile);await q.locator('#dfcreate').click();
  await q.waitForFunction(()=>document.querySelector('#dftext').textContent.startsWith('Saving to'));
  assert.equal(await q.evaluate(async()=>JSON.parse(await(await __newFile.getFile()).text()).falls.length),0);
  assert.deepEqual(errors,[]);assert.deepEqual(requests,[]);await cx.close();
  console.log('PASS: real-file task/slot/neuro/RCA/review/custom confirmations, stamps, Undo/history, documentation decisions, Excel-only/history boundaries, atomic multi-section Settings save/reload, cancelled first save, responsive offline UI.');
 }finally{await browser.close();}
})().catch(e=>{console.error(e.stack);process.exitCode=1;});
async function navFallback(p){await p.locator('[data-fms-page=settings]').filter({visible:true}).first().click();}
