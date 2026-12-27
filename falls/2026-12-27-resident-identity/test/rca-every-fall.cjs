'use strict';
// Fictional Lodestone Commons records only. Exercise the actual application functions.
const assert=require('node:assert/strict'),vm=require('node:vm'),path=require('node:path'),build=require('./build-source.cjs');
const models={};vm.runInNewContext(build.scripts[0],models);vm.runInNewContext(build.scripts[1],models);
const plain=x=>JSON.parse(JSON.stringify(x)),fixed=Date.parse('2026-11-21T17:00:00Z');
class Clock extends Date{constructor(...a){super(...(a.length?a:[fixed]));}static now(){return fixed;}}
const settings=(every)=>({version:1,defaults:[],taskNames:{},rcaLocation:'tool',...(every===undefined?{}:{rcaEveryFall:every})});
const freshStore=()=>({format:'lodestone.falls',version:1,building:'community',tracking:'on',liveSince:'2026-08-17T00:00:00',falls:[],audit:[],excelData:{}});
const fall=(id,extra={})=>({recordId:id,resident:'Test, Resident 01',residentId:'SYN1',dateTime:'2026-11-14T05:45:00',dateRaw:'11/14/26',timeRaw:'5:45 AM',typeCode:'unwitnessed_fall',section:'Unwitnessed Fall',unit:'Unit A',roomCode:'Room 1',context:false,injuryNoted:['Bruise'],narrative:{desc:'Fictional Lodestone Commons fall.',env:'None',phys:'Gait Imbalance',sit:'Ambulating without assist'},tasks:[],...extra});
const record=f=>({recordId:f.recordId,residentId:f.residentId,residentName:f.resident,incidentDateTime:f.dateTime,incidentDateRaw:f.dateRaw,incidentTimeRaw:f.timeRaw,typeCode:f.typeCode,section:f.section,unit:f.unit,roomCode:f.roomCode,injuryNoted:f.injuryNoted,dq:[],nursingDescription:f.narrative.desc,notes:f.narrative.notes||'',predisposing:{environmental:f.narrative.env,physiological:f.narrative.phys,situational:f.narrative.sit}});
const box={...models,Date:Clock,TextDecoder,atob,Uint8Array,store:freshStore(),CONFIG:{...models.CONFIG,rcaForContextMajors:false,rcaDueHours:72},SP:{user:'Reviewer'},IMPORT_RUN:null,IMPORT_PRESENT:null,IMPORT_SCOPE:null,
 FALL_SECTIONS_APP:models.PccIncidentParser.FALL_SECTIONS,trackingOn:()=>box.store.tracking==='on',sevOf:(f,s)=>models.MajorInjury.severity(f,s||box.store),
 getShifts:()=>[{name:'Day',start:7},{name:'Evening',start:15},{name:'Night',start:23}],fkey:(id,date)=>id+'|'+date,latestPdfRun:()=>0,cleanDq:x=>x||[],DQ_BY_COL:{},allReviewCodes:()=>[],
 notice:()=>{},audit:(action,fallId,taskId,extra)=>box.store.audit.push({action,fallId,taskId,extra}),esc:v=>String(v??'').replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;'),liveAll:()=>box.store.falls,
 ensureUser:()=>true,taskEditable:()=>true,btSettings:()=>models.FollowupModel.settings(box.store),renderAll:()=>{},saveStore:()=>{},verificationLabel:()=> 'Verified',fmtDT:v=>v,
};vm.createContext(box);
for(const name of ['automaticFallTypeFor','incidentTypeKey','fallTypeFor','isFallRecord','hoursAfter','rcaTask','headStatus','scanPrefill','legacySlotDueTimes','taskDay','taskHasDeadline','taskPastDue','taskOnTime','genTasks','followupTasks','followupSummary','majorInjuryRca','reevalContext','fallFromRecord','updateFromRecord','historyState','recordChanges','mergeImport','rcaFactorsHtml','saveRca','taskCell','auditRows','followupOnTime','settingsFields','browserSettingsSnapshot'])vm.runInContext(build.fn(name),box);

assert.equal(models.FollowupModel.settings({}).rcaEveryFall,true);
assert.equal(models.FollowupModel.settings({followupSettings:settings()}).rcaEveryFall!==false,true,'missing setting in an old JSON defaults On');
for(const value of [true,false])models.FollowupModel.validate(settings(value));
for(const value of [null,0,1,'on',{},[]])assert.throws(()=>models.FollowupModel.validate(settings(value)));
for(const injury of ['Bruise','No injury','Fracture','not_documented']){
 const f=fall('new-'+injury,{injuryNoted:[injury]});f.tasks=box.genTasks(f,true);
 const r=f.tasks.filter(t=>t.key==='rca');assert.equal(r.length,1,'default On issues one RCA for '+injury);assert.equal(r[0].due,'2026-11-17T05:45:00');
 assert(f.tasks.findIndex(t=>t.key==='rca')>f.tasks.findIndex(t=>t.key==='kardex'),'RCA follows Kardex');
}
for(const extra of [{section:'Injury',typeCode:null},{section:'Unknown custom type',typeCode:null},{voided:true},{suspect:{at:'2026-11-14T12:00:00Z',by:'Reviewer'}}])assert(!box.genTasks(fall('excluded',extra),true).some(t=>t.key==='rca'),'excluded incident is not issued an RCA');
box.store.fallTypeChoices=[{name:'Custom counted fall',countAsFall:true},{name:'Unwitnessed Fall',countAsFall:false}];
assert(box.genTasks(fall('custom',{section:'Custom counted fall',typeCode:'fall'}),true).some(t=>t.key==='rca'));
assert.equal(box.genTasks(fall('facility-excluded'),true).length,0);delete box.store.fallTypeChoices;
box.store.followupSettings=settings(false);assert(!box.genTasks(fall('off-minor'),true).some(t=>t.key==='rca'));
assert(box.genTasks(fall('off-major',{injuryNoted:['Fracture']}),true).some(t=>t.key==='rca'),'Off keeps major-injury behavior');
box.store.followupSettings=settings();assert(!box.genTasks(fall('old-minor'),true,box.store,true).some(t=>t.key==='rca'),'existing regeneration never adds the new policy');

// Accepted reimport refreshes source factors without retroactively adding tasks.
const old=fall('old-minor',{tasks:[{taskId:'careplan',key:'careplan',label:'Care plan reviewed and updated',status:'confirmed',due:'2026-11-15T05:45:00',confirmedAt:'2026-11-14T12:00:00Z',confirmedBy:'Reviewer'}]});
box.store={...freshStore(),falls:[old]};const beforeTasks=plain(old.tasks),beforeNarrative=plain(old.narrative);
models.FallsSecurity.store(box.store);assert.deepEqual(plain(old.tasks),beforeTasks,'validation/open does not migrate old tasks');
const updated=record(old);updated.predisposing={environmental:'None',physiological:'Dehydration',situational:'Reaching'};
box.mergeImport([updated]);assert.deepEqual(plain(old.tasks),beforeTasks,'accepted PDF reimport does not add RCA to an existing minor fall');
assert.notDeepEqual(plain(old.narrative),beforeNarrative);assert.match(box.rcaFactorsHtml(old),/Dehydration, Reaching/);
assert.doesNotMatch(box.rcaFactorsHtml(old),/>None/);assert.equal(old.tasks.length,1);
const historical=fall('historical',{dateTime:'2026-08-16T10:00:00',context:true});box.store.falls.push(historical);box.store.liveSince='2026-08-01T00:00:00';box.reevalContext();assert.equal(historical.context,false,'earlier start moves this fall into tracking');const historicalRca=historical.tasks.filter(t=>t.key==='rca');assert.equal(historicalRca.length,1,'a fall first entering tracking gets exactly one RCA under the every-fall On rule');assert.equal(historicalRca[0].due,'2026-08-19T10:00:00','newly tracked RCA retains the existing 72-hour deadline');
box.store=freshStore();box.mergeImport([record(fall('new-import'))]);assert(box.store.falls[0].tasks.some(t=>t.key==='rca'),'new PDF incident gets RCA');
const retained=plain(box.store.falls[0].tasks);box.store.followupSettings=settings(false);box.mergeImport([record(box.store.falls[0])]);assert.deepEqual(plain(box.store.falls[0].tasks),retained,'Off and reimport retain issued RCA unchanged');
assert(box.followupTasks(box.store.falls[0]).some(t=>t.key==='rca'),'issued minor RCA remains visible with Off');
models.FallsSecurity.store(box.store);const roundTrip=models.FallsSecurity.parse(JSON.stringify(box.store));assert.equal(roundTrip.followupSettings.rcaEveryFall,false);assert.deepEqual(plain(roundTrip.falls),plain(box.store.falls));
const snapshot=box.browserSettingsSnapshot(box.store,'community');assert.equal(snapshot.followupSettings.rcaEveryFall,false);assert(!JSON.stringify(snapshot).includes('Fictional Lodestone Commons fall'),'browser settings contain configuration only');

const issued=box.store.falls[0],rca=issued.tasks.find(t=>t.key==='rca');
const values={method:'5whys',problem:'Fictional analysis.',rootcause:'Remote out of reach.',action:'Keep remote within reach.',actionWho:'Reviewer',actionBy:'2026-11-22'};
box.saveRca(issued,'rca_complete',{querySelector:sel=>{const key=/data-rca="([^"]+)"/.exec(sel)?.[1];return key?{value:values[key]||''}:null;}});
assert.equal(rca.status,'confirmed','minor RCA can be completed after setting Off');assert.equal(rca.rca.rootCause,'Remote out of reach.');assert(!Object.hasOwn(rca.rca,'factors'),'PCC display is not authored or stored in RCA');
rca.confirmedAt='2026-11-17T10:00:00Z';const onTime=box.followupOnTime({s:Date.parse('2026-11-01T00:00:00')-1,e:fixed}).rows.find(r=>r.key==='rca');assert.deepEqual(plain(onTime.all),{due:1,done:1},'minor RCA counts by due date and completion in on-time measure');
const rows=box.auditRows([issued]),col=rows[0].indexOf('Root cause analysis');assert(col>=0,'Excel follow-up header covers every RCA');assert.match(rows[1][col],/Verified/);

const factorFall=fall('factors'),unchanged=plain(factorFall);assert.match(box.rcaFactorsHtml(factorFall),/Gait Imbalance, Ambulating without assist/);assert.match(box.rcaFactorsHtml(factorFall),/>Source: PCC</);assert.deepEqual(plain(factorFall),unchanged);
assert.match(box.rcaFactorsHtml(fall('none',{narrative:{env:'None',phys:'None',sit:'None'}})),/>None</);
assert.match(box.rcaFactorsHtml(fall('blank',{narrative:{env:' ',phys:'',sit:null}})),/>Blank</);
assert.equal(box.rcaFactorsHtml(fall('excel',{excelOnly:true})), '');
assert.match(box.rcaFactorsHtml(fall('escaped',{narrative:{env:'<script>fictional</script>',phys:'None'}})),/&lt;script&gt;/);

// Run the sample initializer in a DOM-neutral harness; the embedded sample files remain unchanged.
const assets=JSON.parse(build.html.match(/var\s+FMS_SAMPLE_ASSETS\s*=\s*(\{[^\r\n]*\})\s*;/)[1]),assetBefore=JSON.stringify(assets);
Object.assign(box,{FMS_SAMPLE_ASSETS:assets,bKey:null,building:null,LOCAL:null,localFor:()=>({}),residentState:()=>'',applyFacility:()=>{},applyLocal:()=>{},StaffByShift:{migrate:()=>{}},fillBuildingSelect:()=>{},state:{range:'30'},document:{querySelectorAll:()=>[],createElement:()=>({setAttribute:()=>{}}),body:{prepend:()=>{}}},setView:()=>{},dfStatus:()=>{}});
vm.runInContext(build.fn('startSample'),box);box.startSample();
assert.equal(JSON.stringify(assets),assetBefore,'sample source downloads are not rewritten');
assert.equal(box.store.falls.filter(f=>box.isFallRecord(f)).length,154);assert(box.store.falls.filter(f=>box.isFallRecord(f)).every(f=>f.tasks.filter(t=>t.key==='rca').length===1),'every sample fall, including context examples, has one RCA');
const harold=box.store.falls.find(f=>f.recordId==='TESTRES24|2026-11-14T05:45:00|unwitnessed_fall'),summary=box.followupSummary(harold);
assert.notEqual(models.MajorInjury.severity(harold,box.store),'major','the approved Harold source is nonmajor');assert.equal(summary.verified,4);assert.equal(summary.total,12);assert.equal(harold.tasks.find(t=>t.key==='rca').due,'2026-11-17T05:45:00');
console.log('PASS: default/Off/new imports, cutoff and reimport immutability, task retention and completion, settings round trip/privacy, on-time/export, source factors and all 154 sample fall RCAs (Harold 4 of 12).');

async function browserChecks(){
 let engine;try{engine=require('playwright');}catch(e){if(e.code!=='MODULE_NOT_FOUND')throw e;engine=require(require.resolve('playwright',{paths:[path.resolve(__dirname,'../../../falls-management-system')]}));}
 const browser=await engine.chromium.launch({channel:process.env.FALLS_TEST_BROWSER||(process.platform==='win32'?'msedge':'chromium')});
 try{
  const cx=await browser.newContext({viewport:{width:1333,height:745},timezoneId:'America/New_York'}),origin='http://127.0.0.1:4381',errors=[],outside=[];
  await cx.setOffline(true);await cx.route(origin+'/**',r=>r.fulfill({contentType:'text/html',body:build.html}));await cx.addInitScript(()=>{localStorage.setItem('ft_user','Reviewer');const create=URL.createObjectURL;URL.createObjectURL=b=>{if(b.type==='application/json')window.__rcaJson=b.text();if(/sheet|octet/.test(b.type))window.__rcaXlsx=b.arrayBuffer();return create(b);};});
  const p=await cx.newPage();p.setDefaultTimeout(15000);p.on('pageerror',e=>errors.push(e.message));p.on('dialog',d=>d.accept('Reviewer'));p.on('request',r=>{if(/^https?:/.test(r.url())&&!r.url().startsWith(origin))outside.push(r.url());});await require('./initial-save-prompt.cjs')(p);await p.clock.setFixedTime(new Date(fixed));
  const nav=n=>p.locator('.fms-side-nav [data-fms-page="'+n+'"]').click();
  const snapshot=async()=>{await require('./saved-controls.cjs').copy(p);return p.evaluate(async()=>JSON.parse(await __rcaJson));};
  const open=async data=>{await p.locator('#fileinput').setInputFiles({name:'lodestone-commons-rca.json',mimeType:'application/json',buffer:Buffer.from(JSON.stringify(data))});await p.waitForFunction(()=>document.querySelector('#dftext').textContent.includes('lodestone-commons-rca.json'));};
  const incident=async id=>{await nav('incident-log');await (await require('./layout-navigation.cjs').onPage(p,'timeframe')).locator('#rangeseg [data-r=all]').click();if(await p.locator('[data-fall-back]').count())await p.locator('[data-fall-back]').click();const panel=p.locator('.fall-drop[data-record-id="'+id+'"],.open-fall-page[data-record-id="'+id+'"]').first();if(!await panel.count())await p.locator('#logbody>.lrow[data-record-id="'+id+'"]').click();await panel.locator('[data-incident-tab=followup]').click();return panel;};
  await p.goto(origin+'/app.html?b=community');const prior=fall('SYN1|2026-10-23T14:30:00|witnessed_fall',{dateTime:'2026-10-23T14:30:00',dateRaw:'10/23/26',timeRaw:'2:30 PM',section:'Witnessed Fall',typeCode:'witnessed_fall'});const data={...freshStore(),falls:[prior]};
  await open(data);assert.deepEqual((await snapshot()).falls,data.falls,'opening and saving legacy JSON keeps incident records unchanged');await nav('settings');
  assert.equal(await p.locator('[data-bt-form=rca] + [data-rca-every-fall-setting]').count(),1);assert.equal(await p.locator('[data-set-rca-every-fall=on]').getAttribute('aria-pressed'),'true');
  await p.locator('[data-set-rca-every-fall=off]').click();await require('./save-settings.cjs')(p);assert.equal((await snapshot()).followupSettings.rcaEveryFall,false);assert.deepEqual((await snapshot()).falls,data.falls);
  const report=require('./synthetic-report.cjs');const importPdf=async options=>{await p.locator('#fileinput').setInputFiles({name:'lodestone-commons-test.pdf',mimeType:'application/pdf',buffer:report(options)});await p.waitForFunction(()=>!document.querySelector('#fms-report-status').textContent.startsWith('Reading'));};
  await importPdf({injury:'Bruise',environmental:'None',physiological:'Dehydration',situational:'Reaching'});let saved=await snapshot();assert.equal(saved.falls.length,1);assert.equal(saved.falls[0].tasks.length,0,'reimport of legacy minor never creates RCA');assert.equal(saved.falls[0].narrative.phys,'Dehydration');
  await nav('settings');await p.locator('[data-set-rca-every-fall=on]').click();await require('./save-settings.cjs')(p);
  await importPdf({dateTime:'10/23/26 3:30 PM',injury:'Bruise',environmental:'None',physiological:'Gait Imbalance',situational:'Ambulating without assist'});saved=await snapshot();const minor=saved.falls.find(f=>f.timeRaw==='3:30 PM');assert(minor&&minor.tasks.some(t=>t.key==='rca'));
  let panel=await incident(minor.recordId);await panel.locator('[data-act=rca_open]').click();assert.equal(await panel.locator('.rca-factors .rval').innerText(),'Gait Imbalance, Ambulating without assist');
  assert.equal(await panel.locator('.rca-factors input,.rca-factors textarea,.rca-factors button,.rca-factors a').count(),0);const label=panel.locator('.rca-factors .fms-hover-help');await label.focus();assert.equal(await label.locator('[role=tooltip]').innerText(),'Source: PCC');
  await panel.locator('[data-rca-method=fishbone]').click();assert.equal(await panel.locator('.rca-factors .rval').innerText(),'Gait Imbalance, Ambulating without assist');assert(await panel.locator('[data-rca-fields=fishbone]').isVisible());
  await panel.locator('[data-rca=rootcause]').fill('Fictional cause.');await panel.locator('[data-rca=action]').fill('Keep remote within reach.');await panel.locator('[data-act=rca_save]').click();saved=await snapshot();assert.equal(saved.falls.find(f=>f.recordId===minor.recordId).tasks.find(t=>t.key==='rca').rca.method,'fishbone');
  await importPdf({dateTime:'10/23/26 3:30 PM',run:'4:00 PM',injury:'Bruise',environmental:'Poor lighting',physiological:'None',situational:'Reaching'});panel=await incident(minor.recordId);await panel.locator('[data-act=rca_open]').click();assert.equal(await panel.locator('.rca-factors .rval').innerText(),'Poor lighting, Reaching');
  await nav('settings');await p.locator('[data-set-rca-every-fall=off]').click();await p.locator('[name=rcaLocation][value=pcc]').check();await require('./save-settings.cjs')(p);panel=await incident(minor.recordId);assert.equal(await panel.locator('.bt-pcc-rca [data-act=confirm]').count(),1);assert.equal(await panel.locator('.followup-rca').count(),0);await panel.locator('.bt-pcc-rca [data-act=confirm]').click();saved=await snapshot();assert.equal(saved.falls.find(f=>f.recordId===minor.recordId).tasks.find(t=>t.key==='rca').completionLocation,'pcc');
  await nav('dashboard');await (await require('./layout-navigation.cjs').onPage(p,'timeframe')).locator('#rangeseg [data-r=all]').click();await (await require('./layout-navigation.cjs').onPage(p,'dashboard')).locator('#boarddownload').click();await (await require('./layout-navigation.cjs').onPage(p,'dashboard')).locator('#boardxlsx').click();await p.waitForFunction(()=>!!window.__rcaXlsx);
  const exported=await p.evaluate(async()=>{const wb=XLSX.read(new Uint8Array(await __rcaXlsx),{type:'array'});return {falls:XLSX.utils.sheet_to_json(wb.Sheets.Falls,{header:1}),summary:XLSX.utils.sheet_to_json(wb.Sheets.Summary,{header:1})};});
  const header=exported.falls.find(r=>r.includes('Follow-up done')),completionColumn=header.indexOf('Follow-up done');assert(exported.falls.some(r=>r[completionColumn]==='1 of 11'),'actual Excel fall progress counts completed witnessed minor RCA (one neuro decision, no neuro sheet yet)');assert(exported.summary.some(r=>r[0]==='Root cause analysis'&&r.at(-1)===0),'actual Excel on-time section includes overdue minor RCA');
  await importPdf({dateTime:'10/23/26 4:30 PM',run:'5:00 PM',injury:'Bruise'});saved=await snapshot();assert(!saved.falls.find(f=>f.timeRaw==='4:30 PM').tasks.some(t=>t.key==='rca'));
  await importPdf({dateTime:'10/23/26 5:30 PM',run:'6:00 PM',injury:'Fracture'});saved=await snapshot();assert(saved.falls.find(f=>f.timeRaw==='5:30 PM').tasks.some(t=>t.key==='rca'));
  const excel=fall('excel-only',{excelOnly:true,tasks:[plain(box.rcaTask(fall('excel-only')))]});await open({...freshStore(),falls:[excel],followupSettings:settings(true)});panel=await incident(excel.recordId);await panel.locator('[data-act=rca_open]').click();assert.equal(await panel.locator('.rca-factors').count(),0,'Excel-only guided form omits source factors');
  await p.goto(origin+'/app.html?sample=1');await p.locator('#fms-sample-banner').waitFor();panel=await incident('TESTRES24|2026-11-14T05:45:00|unwitnessed_fall');assert.match(await panel.innerText(),/4 of 12 verified/);const sampleRca=panel.locator('.followup-rca');assert.match(await sampleRca.innerText(),/Nov 17/);assert.equal(await sampleRca.locator('[data-owner-row]').count(),1);await sampleRca.locator('[data-act=rca_open]').click();assert.equal(await panel.locator('.rca-factors .rval').innerText(),'Gait Imbalance, Ambulating without assist');
  assert.deepEqual(errors,[]);assert.deepEqual(outside,[]);await cx.close();console.log('PASS: actual browser default/Off persistence, legacy JSON and PDF reimport retention, new minor/major imports, both guided methods, read-only source hover and refresh, PCC Done, Excel omission and Harold 4 of 12.');
 }finally{await browser.close();}
}
if(process.env.FALLS_RCA_MODEL_ONLY!=='1')browserChecks().catch(e=>{console.error(e.stack);process.exitCode=1;});
