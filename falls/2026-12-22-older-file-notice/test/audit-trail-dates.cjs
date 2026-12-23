'use strict';
const assert=require('node:assert/strict'),vm=require('node:vm'),fs=require('node:fs'),path=require('node:path'),{spawnSync}=require('node:child_process');
const build=require('./build-source.cjs');
const FILE='lodestone-commons-audit-dates.json',ID='test-audit-dates',UUID='a7a4d5ae-5585-4eb2-bfc6-ae4b2fdb6484',TEXT='Bed alarm at night',NOW='2026-12-08T20:01:00.000Z';
const ADDED='Test, Resident 14 · 11/10/26 6:50 PM · Bed alarm at night · added';
const DC='Bed alarm at night · D/C 12/7/26 · Recorded 12/8/26 3:01 PM';
const UI_ADDED='Test, Resident 14 · Nov 10, 6:50 PM · Bed alarm at night · added';
const UI_DC='Bed alarm at night · D/C Dec 7 · Recorded Dec 8, 3:01 PM';

function modelChecks(){
  const models={};vm.runInNewContext(build.scripts[0],models);
  const fall={recordId:ID,resident:'Test, Resident 14',incidentNumber:'TEST14',dateTime:'2026-11-10T18:50:00',tasks:[],changeHistory:[]};
  const store={falls:[fall],audit:[],followupSettings:{version:1,defaults:[],taskNames:{},owners:false,verificationNames:false}};
  const box={store,REVIEW_TITLES:{},FollowupModel:models.FollowupModel,visibleHistoryEntry:e=>e.field!=='mdsInjury',workbookHead:()=>[],curWin:()=>({s:0,e:Date.parse('2027-01-01')}),inSpan:(f,w)=>Date.parse(f.dateTime)>w.s&&Date.parse(f.dateTime)<=w.e};
  vm.createContext(box);
  require('./date-presentation-context.cjs')(build,box,{now:"2026-12-08T20:01:00.000Z"});vm.runInContext(['esc','fmtDT','historyField','historyValue','workbookDateTime','verificationNamesEnabled','verificationName','compactHistory'].map(build.fn).join('\n')+'\n'+build.section('function reportFieldSnapshot(', '  var FALL_NAV='),box);
  const detail=(action,extra)=>box.activityDescription({action,fallId:ID,extra},fall);
  const shared={resident:fall.resident,fallDateTime:fall.dateTime,text:TEXT,source:'added'};
  for(const [action,happened] of [['intervention_added','Intervention added'],['intervention_removed','Intervention removed']]){
    assert.equal(detail(action,shared).happened,happened);assert.equal(detail(action,shared).details,ADDED);
    for(const value of [undefined,null,'','not a date'])assert.equal(detail(action,{...shared,fallDateTime:value}).details,'Test, Resident 14 · Bed alarm at night · added');
    assert.equal(detail(action,{}).details,'');
  }
  const trio={dcDate:'2026-12-07',dcAt:'2026-12-08T15:01:00',dcBy:'Test User'};
  for(const [action,happened] of [['intervention_discontinued','Intervention discontinued'],['intervention_discontinuation_undone','Intervention D/C undone']]){
    const extra=fields=>action==='intervention_discontinued'?{text:TEXT,...fields}:{text:TEXT,prior:fields};
    assert.equal(detail(action,extra(trio)).happened,happened);assert.equal(detail(action,extra(trio)).details,DC);
    for(const value of [undefined,null,'','not a date','2026-02-30'])assert.equal(detail(action,extra({...trio,dcDate:value})).details,'Bed alarm at night · Recorded 12/8/26 3:01 PM');
    for(const value of [undefined,null,'','not a date'])assert.equal(detail(action,extra({dcDate:'2026-12-07',dcAt:value})).details,'Bed alarm at night · D/C 12/7/26');
    assert.equal(detail(action,extra({dcDate:'bad',dcAt:'bad'})).details,TEXT);
    assert.equal(detail(action,extra({})).details,TEXT);
  }
  assert.equal(detail('task_unconfirmed',{priorAt:'not a date'}).details,'Previous verification');
  assert.equal(detail('worksheet_note',{}).happened,'Dashboard note saved');
  assert.equal(box.activityCalendarDate('2024-02-29'),'2/29/24');assert.equal(box.activityCalendarDate('2025-02-29'),'');
  const changes=[
    {reportRunAt:null,reportRunDate:'2026-11-14',expected:'Report run 11/14/26'},
    {reportRunAt:null,reportRunDate:'October 29, 2026',expected:'Report run October 29, 2026'},
    {reportRunAt:null,reportRunDate:'11/14/2026',expected:'Report run 11/14/2026'},
    {reportRunAt:null,reportRunDate:'2026-11-14T08:00:00',expected:'Report run 11/14/26 8:00 AM'},
    {reportRunAt:'invalid',reportRunDate:'2026-11-14',expected:'Report run 11/14/26'},
    {reportRunAt:null,reportRunDate:'not a date',expected:'Report run not provided'},
    {reportRunAt:null,reportRunDate:'',expected:'Report run not provided'},
    {reportRunAt:'2026-11-14T08:00:00',reportRunDate:'2026-11-13',expected:'Report run 11/14 8:00AM'}
  ];
  fall.changeHistory=changes.map((e,i)=>({...e,field:'sentToHospital',from:false,to:true,importedAt:'2026-12-08T14:0'+i+':00',source:'pdf'}));
  store.audit=[{action:'intervention_added',fallId:ID,at:'2026-12-08T15:01:00',by:'Test User',extra:shared},{action:'intervention_discontinued',fallId:ID,at:'2026-12-08T15:02:00',by:'Test User',extra:{text:TEXT,...trio}}];
  const before=JSON.stringify(store),entries=box.activityEntries(fall);
  assert.equal(entries.length,changes.length+2);assert.equal(entries[0].happened,'Intervention discontinued');
  for(const e of changes)assert(entries.some(x=>x.details===e.expected),e.expected);
  assert(entries.every(e=>!/(?:^| · ) · | · $|^ · /.test(e.details)));
  assert.doesNotMatch(entries.map(e=>e.details).join('\n'),/\d{4}-\d{2}-\d{2}|\dT\d/);
  for(const render of ['activityHistoryHtml','compactHistory']){const html=box[render](fall);assert(html.includes(UI_ADDED));assert(html.includes(UI_DC));}
  const rows=box.activityWorkbookRows();assert(rows.some(r=>r[5]===ADDED));assert(rows.some(r=>r[5]===DC));
  assert.equal(JSON.stringify(store),before,'description, entry, HTML and activity-row reads preserve all saved values and ordering');
}

function fixture(){return {
  format:'lodestone.falls',version:1,building:'community',tracking:'on',liveSince:'2026-11-01T00:00:00',audit:[],excelData:{},
  local:{label:'Lodestone Commons',at:NOW,by:'Test User'},facility:{building:{label:'Lodestone Commons',beds:20,matches:[],shifts:[{name:'Day',start:7}]}},
  followupSettings:{version:1,defaults:[],taskNames:{},owners:false,verificationNames:false,rcaLocation:'tool'},
  falls:[{recordId:ID,resident:'Test, Resident 14',residentId:'TESTRES14',incidentNumber:'TEST14',dateTime:'2026-11-10T18:50:00',dateRaw:'11/10/26',timeRaw:'6:50 PM',typeCode:'witnessed_fall',section:'Witnessed Fall',context:false,reportStatus:'closed',unit:'Unit A',roomCode:'Room 14',location:'Hallway',injuryNoted:['No injury'],narrative:{desc:'Test incident for Lodestone Commons.',env:'None',phys:'None',sit:'None',notes:'Test notes.',action:'Test immediate action from the source report.'},tasks:[],interventions:[],changeHistory:[{field:'sentToHospital',from:false,to:true,importedAt:'2026-12-08T19:00:00Z',reportRunAt:null,reportRunDate:'2026-11-14',source:'pdf'}]}]
};}
async function snapshot(page){return page.evaluate(async name=>{const f=await(await(await navigator.storage.getDirectory()).getFileHandle(name)).getFile();return {text:await f.text(),size:f.size,modified:f.lastModified};},FILE);}
async function saved(page,count){await page.waitForFunction(async({name,count})=>{try{const data=JSON.parse(await(await(await(await navigator.storage.getDirectory()).getFileHandle(name)).getFile()).text());return data.audit.filter(e=>/^intervention_/.test(e.action)).length===count&&document.querySelector('#dftext').textContent.startsWith('Saving to')&&!document.querySelector('#dftext').classList.contains('dirty');}catch{return false;}},{name:FILE,count});}
async function openIncident(page){
  await require('./layout-navigation.cjs').page(page,'incident-log');
  await page.locator('#rangeseg [data-r=all]').filter({visible:true}).click();
  const row=page.locator('#logbody>.lrow[data-record-id="'+ID+'"]');await row.click();
  const panel=page.locator('.fall-drop[data-record-id="'+ID+'"]>.incident-tabs');await panel.locator('[data-incident-tab=report]').click();return panel;
}
async function browserChecks(){
  const {chromium}=require('playwright'),browser=await chromium.launch({channel:process.env.FALLS_TEST_BROWSER||(process.platform==='win32'?'msedge':'chromium')});
  let context;
  try{
    context=await browser.newContext({timezoneId:'America/New_York',viewport:{width:1333,height:745},serviceWorkers:'block',acceptDownloads:true});
    const origin='http://127.0.0.1:4361',errors=[],outside=[];await context.setOffline(true);
    await context.route('**/*',route=>{const request=route.request(),url=new URL(request.url());if(url.origin!==origin||!['GET','HEAD'].includes(request.method())){outside.push(request.method()+' '+url.origin+url.pathname);return route.abort();}return route.fulfill({contentType:'text/html',body:build.html});});
    await context.addInitScript(({name,uuid})=>{localStorage.setItem('ft_user','Test User');crypto.randomUUID=()=>uuid;window.showOpenFilePicker=async()=>[await(await navigator.storage.getDirectory()).getFileHandle(name)];},{name:FILE,uuid:UUID});
    const page=await context.newPage();page.setDefaultTimeout(12000);page.on('pageerror',e=>errors.push(e.message));page.on('dialog',d=>d.accept('Test User'));await page.clock.setFixedTime(new Date(NOW));await page.goto(origin+'/app.html?b=community');
    await page.evaluate(async({name,data})=>{const h=await(await navigator.storage.getDirectory()).getFileHandle(name,{create:true}),w=await h.createWritable();await w.write(JSON.stringify(data));await w.close();},{name:FILE,data:fixture()});
    await require('./layout-navigation.cjs').page(page,'settings');await page.locator('#dfopen').click();await saved(page,0);
    let panel=await openIncident(page);await panel.locator('[data-flag-add="'+ID+'"]').click();const form=panel.locator('[data-flag-form="'+ID+'"]');await form.locator('input').fill(TEXT);await form.locator('[type=submit]').click();await saved(page,1);
    const entry=panel.locator('.flag-intervention[data-intervention-key="added:'+UUID+'"]');await entry.focus();await entry.locator('[data-flag-dc]').click();const dc=panel.locator('[data-intervention-dc-form][data-intervention-key="added:'+UUID+'"]');await dc.locator('[data-intervention-dc-date]').fill('2026-12-07');await dc.locator('[type=submit]').click();await saved(page,2);
    const before=await snapshot(page),stored=JSON.parse(before.text),fall=stored.falls.find(f=>f.recordId===ID),added=stored.audit.find(e=>e.action==='intervention_added'),discontinued=stored.audit.find(e=>e.action==='intervention_discontinued');
    assert.equal(fall.interventions[0].dcDate,'2026-12-07');assert.equal(added.extra.fallDateTime,'2026-11-10T18:50:00');assert.equal(discontinued.extra.dcDate,'2026-12-07');assert.equal(Date.parse(discontinued.extra.dcAt),Date.parse(NOW));
    const history=panel.locator('[data-incident-pane=report] .fall-history');assert(await history.isVisible());assert.match(await history.locator('summary').innerText(),/Audit trail/i);if(!await history.evaluate(e=>e.open))await history.locator('summary').click();const details=await history.locator('.activity-entry .tm').allTextContents();assert(details.includes(UI_ADDED),JSON.stringify(details));assert(details.includes(UI_DC),JSON.stringify(details));assert(details.includes('Report run Nov 14'));assert.doesNotMatch(details.join('\n'),/\d{4}-\d{2}-\d{2}|\dT\d/);assert.deepEqual(await snapshot(page),before,'viewing History preserves exact file bytes, size and modification time');
    await require('./layout-navigation.cjs').page(page,'dashboard');await page.locator('#boarddownload').click();const downloadPromise=page.waitForEvent('download');await page.locator('#boardxlsx').click();const download=await downloadPromise;assert.match(download.suggestedFilename(),/\.xlsx$/i);const bytes=fs.readFileSync(await download.path());
    const rows=await page.evaluate(bytes=>{const wb=XLSX.read(new Uint8Array(bytes),{type:'array'});return XLSX.utils.sheet_to_json(wb.Sheets['Activity log'],{header:1,defval:''});},Array.from(bytes));
    assert(rows.some(r=>r[4]==='Intervention added'&&r[5]===ADDED));assert(rows.some(r=>r[4]==='Intervention discontinued'&&r[5]===DC));assert(rows.some(r=>r[5]==='Report run 11/14/26'));assert.doesNotMatch(rows.map(r=>String(r[5]||'')).join('\n'),/\d{4}-\d{2}-\d{2}|\dT\d/);assert.deepEqual(await snapshot(page),before,'actual workbook download preserves exact file bytes, size and modification time');
    assert.deepEqual(errors,[]);assert.deepEqual(outside,[]);
    console.log('PASS: actual intervention Add/backdated D/C, History and downloaded Excel Activity log show exact readable dates; viewing/export preserve saved-file bytes and modification time.');
  }finally{if(context)await context.close();await browser.close();}
}
async function main(){
  modelChecks();
  if(process.argv.includes('--calendar-only')){console.log('PASS: audit date-only D/C and Report run values preserve calendar dates in '+process.env.TZ+'.');return;}
  for(const zone of ['UTC','America/Los_Angeles','Pacific/Auckland']){const r=spawnSync(process.execPath,[__filename,'--calendar-only'],{env:{...process.env,TZ:zone},encoding:'utf8',timeout:20000,windowsHide:true});assert.equal(r.status,0,zone+'\n'+r.stdout+r.stderr);process.stdout.write(r.stdout);}
  await browserChecks();
  console.log('PASS: audit-trail dates cover added/removed/D/C/undo, omitted invalid parts, Report run fallback, timezone-safe calendar days and immutable saved data.');
}
module.exports={modelChecks,fixture,browserChecks};if(require.main===module)main().catch(e=>{console.error(e.stack);process.exitCode=1;});
