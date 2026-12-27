'use strict';
// Fictional Lodestone Commons records; read the generated build, never a copied implementation.
const assert=require('node:assert/strict'),vm=require('node:vm'),path=require('node:path'),fs=require('node:fs');
const build=require('./build-source.cjs'),models={};vm.runInNewContext(build.scripts[0],models);
const plain=x=>JSON.parse(JSON.stringify(x)),since='2026-08-17T00:00:00';
const dates=['2025-11-21T10:00:00','2026-03-08T10:00:00','2026-06-15T10:00:00',since,'2026-08-18T10:00:00'];
const fall=(i,date=dates[i])=>({recordId:'rca-cutoff-'+i,resident:'Resident '+(i+1),residentId:'SYN'+(i+1),dateTime:date,dateRaw:date.slice(0,10),timeRaw:'10:00 AM',section:'Witnessed Fall',typeCode:'witnessed_fall',injuryNoted:['Fracture'],narrative:{desc:'Fictional Lodestone Commons fall.'},unit:'Unit A',roomCode:'Room '+(i+1),tasks:[],context:date<since});
const record=f=>({...plain(f),incidentDateTime:f.dateTime});
const settings=()=>({format:'lodestone.falls',version:1,building:'community',tracking:'on',liveSince:since,falls:[],audit:[],excelData:{}});
const box={...models,Date,store:settings(),CONFIG:{rcaForContextMajors:false,rcaDueHours:72},SP:{user:'Reviewer'},IMPORT_RUN:null,IMPORT_PRESENT:null,IMPORT_SCOPE:null,
 trackingOn:()=>box.store.tracking==='on',isFallRecord:f=>!!f.typeCode,sevOf:(f,s)=>models.MajorInjury.severity(f,s||box.store),
 taskPastDue:()=>false,taskHasDeadline:t=>!!t.due,hoursAfter:(iso,h)=>models.FacilityClock.addHours(iso,h),
 fkey:(id,date)=>id+'|'+date,incidentTypeKey:s=>s,latestPdfRun:()=>0,
 fallFromRecord:r=>({...plain(r),dateTime:r.incidentDateTime,tasks:[]}),cleanDq:()=>[],historyState:()=>({}),recordChanges:()=>{},
 updateFromRecord:(f,r)=>{f.injuryNoted=r.injuryNoted;},IncidentReview:{reconcile:()=>[]},allReviewCodes:()=>[],notice:()=>{},
 audit:(action,fallId,taskId,extra)=>box.store.audit.push({action,fallId,taskId,extra}),
};
vm.createContext(box);
for(const name of ['rcaTask','followupTasks','followupSummary','btOpenCount','majorInjuryRca','reevalContext','mergeImport'])vm.runInContext(build.fn(name),box);
box.genTasks=f=>box.sevOf(f)==='major'?[box.rcaTask(f)]:[];
assert.equal(models.CONFIG.rcaForContextMajors,false,'Historical RCA exception is disabled in the built application');

// Exact-date eligibility is shared by creation, Settings and the Follow-up summary.
for(let i=0;i<dates.length;i++){const f=fall(i);box.majorInjuryRca(f,box.store);assert.equal(f.tasks.length,i<3?0:1);assert.equal(box.followupSummary(f).eligible,i>=3);}
box.store= settings();const imported=dates.map((_,i)=>fall(i));box.mergeImport(imported.map(record));
assert.deepEqual(box.store.falls.map(f=>f.tasks.filter(t=>t.key==='rca').length),[0,0,0,1,1],'initial import never creates historical RCA');
assert.equal(box.btOpenCount('rca'),2);const issued=box.store.falls.map(f=>plain(f.tasks));box.mergeImport(imported.map(record));
assert.deepEqual(plain(box.store.falls.map(f=>f.tasks)),issued,'reimport retains issued tasks without creating historical RCA');

// Old files can contain context tasks or a stale context flag. Keep the records,
// but count only the same eligible falls nurses can reach in Follow-up.
const legacy=dates.map((_,i)=>{const f=fall(i);f.tasks=[plain(box.rcaTask(f))];return f;});
legacy[0].tasks[0].rca.narrative='Fictional preserved draft';
legacy[1].tasks[0].status='confirmed';legacy[1].tasks[0].confirmedBy='Reviewer';legacy[1].tasks[0].confirmedAt='2026-03-10T10:00:00';
legacy[2].context=false;
box.store={...settings(),falls:legacy,audit:[{action:'retained_fixture_event',at:'2026-08-18T12:00:00',by:'Reviewer'}]};
const oldTasks=plain(legacy.map(f=>f.tasks)),oldAudit=plain(box.store.audit);
assert.equal(box.btOpenCount('rca'),2);assert.equal(legacy.filter(f=>box.followupSummary(f).eligible&&box.followupSummary(f).open).length,2);
box.mergeImport(legacy.map(record));assert.deepEqual(plain(legacy.map(f=>f.tasks)),oldTasks,'old drafts/completions survive reimport');
assert.deepEqual(plain(box.store.audit.slice(0,oldAudit.length)),oldAudit,'prior audit rows remain');
assert.equal(box.btOpenCount('rca'),2);

// A draft start-date change is honored before context flags are reevaluated.
const stale=fall(4);stale.context=false;const later={...settings(),liveSince:'2026-09-01T00:00:00'};
box.majorInjuryRca(stale,later);assert.equal(stale.tasks.length,0);
const missing=fall(0);missing.context=false;missing.tasks=[];box.majorInjuryRca(missing,box.store);assert.equal(missing.tasks.length,0);
box.store.falls.push(missing);box.mergeImport([record(missing)]);assert.equal(missing.tasks.length,0,'stale old context does not permit severity upgrade/backfill');
box.store.liveSince='2025-01-01T00:00:00';box.reevalContext();
assert.equal(box.btOpenCount('rca'),5,'earlier start makes retained open items available again; completed item stays closed');
assert.equal(legacy[1].tasks[0].status,'confirmed');assert.equal(legacy[0].tasks[0].rca.narrative,'Fictional preserved draft');
console.log('PASS: cutoff boundary, initial/reimport, old saved tasks, stale context, draft date changes, reactivation and preserved RCA/audit history.');

module.exports=async function browserCheck(browser){
 const context=await browser.newContext({viewport:{width:1333,height:745},timezoneId:'America/New_York'});
 const origin='http://127.0.0.1:4375';await context.setOffline(true);await context.route(origin+'/**',route=>route.fulfill({contentType:'text/html',body:build.html}));
 const page=await context.newPage(),errors=[],outside=[];page.setDefaultTimeout(12000);page.on('pageerror',e=>errors.push(e.message));page.on('dialog',d=>d.accept('Reviewer'));page.on('request',r=>{if(/^https?:/.test(r.url())&&!r.url().startsWith(origin))outside.push(r.url());});
 await page.addInitScript(()=>{localStorage.setItem('ft_user','Reviewer');const original=URL.createObjectURL;URL.createObjectURL=function(blob){if(blob.type==='application/json')window.__savedJson=blob.text();return original.call(URL,blob);};});
 try{
  await page.goto(origin+'/app.html?b=community');
  const data={...settings(),falls:dates.map((_,i)=>{const f=fall(i);f.tasks=[plain(box.rcaTask(f))];return f;}),audit:[{action:'retained_fixture_event',at:'2026-08-18T12:00:00',by:'Reviewer'}]};
  data.falls[0].tasks[0].rca.narrative='Fictional preserved draft';data.falls[1].tasks[0].status='confirmed';data.falls[1].tasks[0].confirmedBy='Reviewer';data.falls[1].tasks[0].confirmedAt='2026-03-10T10:00:00';
  const preserved=plain(data.falls),audit=plain(data.audit);
  await page.locator('#fileinput').setInputFiles({name:'lodestone-commons-rca-cutoff.json',mimeType:'application/json',buffer:Buffer.from(JSON.stringify(data))});
  await page.waitForFunction(()=>document.querySelector('#dftext').textContent.includes('lodestone-commons-rca-cutoff.json'));
  const nav=async name=>page.locator('.fms-side-nav [data-fms-page="'+name+'"]').click();
  await nav('settings');const rca=page.locator('[data-bt-name=rca]').locator('..');assert.match(await rca.innerText(),/Open on 2 falls/);
  await nav('dashboard');assert.equal(await (await require('./layout-navigation.cjs').onPage(page,'dashboard')).locator('.followup-summary [data-fms-review=followup] .num').innerText(),'2');
  await (await require('./layout-navigation.cjs').onPage(page,'dashboard')).locator('.followup-summary [data-fms-review=followup]').click();assert.equal(await page.locator('#logbody>.lrow').count(),2);
  for(const id of ['rca-cutoff-3','rca-cutoff-4'])assert.equal(await page.locator('#logbody>.lrow[data-record-id="'+id+'"]').count(),1);
  await require('./saved-controls.cjs').copy(page);const saved=await page.evaluate(async()=>JSON.parse(await window.__savedJson));
  assert.deepEqual(saved.falls,preserved,'opening/display/saving does not rewrite old task history');assert.deepEqual(saved.audit.slice(0,audit.length),audit);
  const output=path.resolve(__dirname,'../test-results/rca-start-date',build.relative.includes('DEVELOPMENT')?'development':'release');fs.mkdirSync(output,{recursive:true});
  await nav('settings');await page.locator('[data-bt-name=rca]').scrollIntoViewIfNeeded();await page.screenshot({path:path.join(output,'settings-cutoff.png')});
  assert.deepEqual(errors,[]);assert.deepEqual(outside,[]);
  console.log('PASS: actual nurse Settings count matches Follow-up card/list, with unchanged retained tasks, drafts, completion and audit on Save a copy.');
 }finally{await context.close();}
};
if(require.main===module){let engine;try{engine=require('playwright');}catch(e){if(e.code!=='MODULE_NOT_FOUND')throw e;engine=require(require.resolve('playwright',{paths:[path.resolve(__dirname,'../../../falls-management-system')]}));}const {chromium}=engine;(async()=>{const browser=await chromium.launch({channel:process.platform==='win32'?'msedge':'chromium',args:['--mute-audio']});try{await module.exports(browser);}finally{await browser.close();}})().catch(e=>{console.error(e.stack);process.exitCode=1;});}
