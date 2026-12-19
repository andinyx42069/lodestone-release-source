'use strict';
async function revealVerified(target){const fold=target.locator('xpath=ancestor-or-self::details[@data-followup-verified][1]');if(await fold.count()&&!await fold.evaluate(e=>e.open))await fold.locator(':scope>summary').click();}
const assert=require('node:assert/strict'),vm=require('node:vm'),crypto=require('node:crypto');
const {chromium}=require('playwright'),build=require('./build-source.cjs');
const assets=JSON.parse(build.html.match(/var\s+FMS_SAMPLE_ASSETS\s*=\s*(\{[^\r\n]*\})\s*;/)[1]);
const bytes=kind=>Buffer.from(assets[kind].base64,'base64'),sample=JSON.parse(bytes('json').toString('utf8'));
const fixed=Date.parse('2026-11-14T12:00:00-05:00');
const models={};vm.runInNewContext(build.scripts[0],models);
const dates={FacilityClock:models.FacilityClock,MONTHS:['Jan','Feb','Mar','Apr','May','Jun','Jul','Aug','Sep','Oct','Nov','Dec']};
require('./date-presentation-context.cjs')(build,dates,{now:"2026-11-14T17:00:00Z"});vm.runInNewContext(build.fn('rcaActionByDisplay'),dates);
assert.equal(dates.rcaActionByDisplay('2026-11-15'),'by Nov 15');
assert.equal(dates.rcaActionByDisplay('2026-01-01'),'by Jan 1','date-only values keep their recorded calendar day');
assert.equal(dates.rcaActionByDisplay(''),'');assert.equal(dates.rcaActionByDisplay('earlier free text'),'earlier free text');assert.equal(dates.rcaActionByDisplay('99/99/26'),'by Date unavailable');assert.equal(dates.rcaActionByDisplay('2026-02-30'),'by Date unavailable');

// Expose actual built closures for the unused legacy export and raw-state checks.
// The page still runs the real import, renderer, workbook writer and QAPI paths.
const anchor='function loadStore()',expose='window.__items9194={legacy:boardSummaryRows,sheets:fallsWorkbookSheets,xlsx:ensureXlsx,current:function(){return store;},start:function(value){store.liveSince=value;}};';
assert.equal(build.app.split(anchor).length,2);
const instrumented=build.app.replace(anchor,expose+anchor),hash=text=>crypto.createHash('sha256').update(text).digest('base64');
const html=build.html.replace(build.app,instrumented).replace('sha256-'+hash(build.app),'sha256-'+hash(instrumented));
const fall=(id,dateTime,extra={})=>({recordId:id,resident:'Test, Resident '+String(['before','at','after','minor'].indexOf(id)+1).padStart(2,'0'),residentId:'synthetic-'+id,dateTime,typeCode:'witnessed_fall',section:'Witnessed Fall',witnessedCol:true,reportStatus:'closed',context:false,unit:'Unit A',roomCode:'Room 1',location:'Room',injuryNoted:['Fracture'],narrative:{desc:'Fictional fall during reaching.',action:'Assessed.',notes:'Fictional test.',env:'Poor lighting',phys:'Weakness',sit:'Reaching'},tasks:[],...extra});
const rca=(id,confirmed=true)=>({taskId:'rca-'+id,key:'rca',label:'Root cause analysis',status:confirmed?'confirmed':'open',due:'2026-11-03T12:00:00-05:00',confirmedBy:confirmed?'Test User':null,confirmedAt:confirmed?'2026-11-03T12:00:00-05:00':null,completionLocation:'tool',rca:{method:'5whys',problem:'Fictional problem.',rootCause:id+' root cause.',action:'Keep the item within reach.',actionWho:'Test User',actionBy:'2026-11-15',authoredBy:'Test User',authoredAt:'2026-11-03T12:00:00-05:00'}});
const boundary=structuredClone(require('./fixtures/design/lodestone-commons-synthetic.json'));
Object.assign(boundary,{tracking:'on',liveSince:'2026-11-01T12:00:00-05:00',audit:[],excelData:{},followupSettings:{version:1,defaults:[],taskNames:{},owners:false,rcaLocation:'tool'}});
boundary.falls=[fall('before','2026-11-01T11:59:59-05:00',{context:true,tasks:[rca('Historical')]}),fall('at','2026-11-01T12:00:00-05:00',{tasks:[rca('Boundary')]}),fall('after','2026-11-02T12:00:00-05:00',{tasks:[rca('Later',false)]}),fall('minor','2026-11-02T13:00:00-05:00',{injuryNoted:['No injury'],tasks:[rca('Nonmajor')]})];
models.FallsSecurity.store(boundary);

(async()=>{
 const browser=await chromium.launch({channel:process.env.FALLS_TEST_BROWSER||(process.platform==='win32'?'msedge':'chromium')}),errors=[],external=[];
 try{
  async function fresh(){
   const context=await browser.newContext({timezoneId:'America/New_York',viewport:{width:1333,height:900}}),origin='http://127.0.0.1:4394';
   await context.setOffline(true);await context.route(origin+'/**',route=>route.fulfill({contentType:'text/html',body:html}));
   await context.addInitScript(()=>{localStorage.setItem('ft_user','Test User');window.print=()=>{};const create=URL.createObjectURL;URL.createObjectURL=function(blob){if(/sheet|octet/.test(blob.type))window.__itemsBook=blob.arrayBuffer();return create.call(URL,blob);};HTMLAnchorElement.prototype.click=function(){};});
   const page=await context.newPage();page.setDefaultTimeout(30000);page.on('pageerror',error=>errors.push(error.message));page.on('dialog',dialog=>dialog.accept(dialog.type()==='prompt'?'Test User':undefined));
   page.on('request',request=>{if(/^https?:/.test(request.url())&&!request.url().startsWith(origin+'/'))external.push(request.url());});
   await page.addLocatorHandler(page.locator('#fms-initial-save[open]'),async()=>page.locator('[data-initial-save-later]').click());
   await page.clock.setFixedTime(new Date(fixed));await page.goto(origin+'/app.html?b=community');return {context,page};
  }
  const nav=(page,name)=>page.locator('.fms-side-nav [data-fms-page="'+name+'"]').click();
  const load=async(page,data,name)=>{await page.locator('#fileinput').setInputFiles({name,mimeType:'application/json',buffer:Buffer.from(JSON.stringify(data))});await page.waitForFunction(name=>document.querySelector('#dftext').textContent.includes(name),name);};
  const current=page=>page.evaluate(()=>JSON.parse(JSON.stringify(__items9194.current())));
  const workbook=async page=>{await page.evaluate(()=>delete window.__itemsBook);await (await require('./layout-navigation.cjs').onPage(page,'dashboard')).locator('#boarddownload').click();await (await require('./layout-navigation.cjs').onPage(page,'dashboard')).locator('#boardxlsx').click();await page.waitForFunction(()=>!!window.__itemsBook);return page.evaluate(async()=>{const bytes=new Uint8Array(await __itemsBook),book=XLSX.read(bytes,{type:'array'}),zip=XLSX.CFB.read(bytes,{type:'array'}),decode=name=>new TextDecoder().decode(XLSX.CFB.find(zip,name).content),parse=text=>new DOMParser().parseFromString(text,'application/xml'),sheet=parse(decode('/xl/worksheets/sheet1.xml')),styles=parse(decode('/xl/styles.xml')),xfs=[...styles.querySelector('cellXfs').children];return {rows:XLSX.utils.sheet_to_json(book.Sheets.Summary,{header:1,defval:''}),assistIndent:[...sheet.querySelectorAll('sheetData row c')].filter(cell=>cell.textContent==='During staff assist').map(cell=>Number(xfs[Number(cell.getAttribute('s'))].querySelector('alignment').getAttribute('indent')))};});};
  const qapi=async page=>{await nav(page,'dashboard');await (await require('./layout-navigation.cjs').onPage(page,'dashboard')).locator('#boarddownload').click();await (await require('./layout-navigation.cjs').onPage(page,'dashboard')).locator('#boardpdf').click();return page.locator('#qapi').innerText();};
  const closePrint=page=>page.evaluate(()=>window.dispatchEvent(new Event('afterprint')));
  const reportFile=(kind,buffer=bytes(kind))=>({name:assets[kind].name,buffer,mimeType:kind==='pdf'?'application/pdf':'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'});
  const changedExcel=async(page,name)=>Buffer.from(await page.evaluate(async({base64,name})=>{const XLSX=await __items9194.xlsx(),book=XLSX.read(Uint8Array.from(atob(base64),c=>c.charCodeAt(0)),{type:'array'});book.Sheets[book.SheetNames[0]].A1={t:'s',v:name};return Array.from(new Uint8Array(XLSX.write(book,{type:'array',bookType:'xlsx'})));},{base64:assets.xlsx.base64,name}));

  // The approved embedded file, each Dashboard date range, and real written XLSX.
  let {context,page}=await fresh();await load(page,sample,'lodestone-commons-approved-demo.json');await nav(page,'dashboard');
  const original=await current(page),live=original.falls.filter(f=>!f.voided&&!f.suspect&&f.typeCode),count=falls=>({witnessed:falls.filter(f=>['witnessed_fall','staff_assist_fall'].includes(f.typeCode)).length,assist:falls.filter(f=>f.typeCode==='staff_assist_fall').length});
  const startDates={'7':'2026-11-08T00:00:00-05:00','30':'2026-10-16T00:00:00-04:00','90':'2026-08-17T00:00:00-04:00'};
  for(const range of ['7','30','90','all']){
   await page.locator('#rangeseg [data-r="'+range+'"]').click();const start=range==='all'?-Infinity:Date.parse(startDates[range]),expected=count(live.filter(f=>Date.parse(f.dateTime)>=start&&Date.parse(f.dateTime)<=fixed));
   const key=page.locator('#mb-wit .mb-key i').filter({hasText:/^Witnessed/});assert.equal(await key.count()?Number(await key.locator('b').innerText()):0,expected.witnessed,'Dashboard Witnessed '+range);
   if(expected.assist)assert.match(await key.innerText(),/\*/);assert.equal(await page.locator('#mb-wit .mb-mark').count()?await page.locator('#mb-wit .mb-mark').getAttribute('title'):'',expected.assist?'Includes '+expected.assist+' fall'+(expected.assist===1?'':'s')+' during staff assist':'','Dashboard staff-assist tooltip '+range);
   const book=await workbook(page),row=book.rows.find(row=>row[0]==='Witnessed falls');assert.equal(row[1],expected.witnessed,'workbook Witnessed '+range);
   const legacy=await page.evaluate(()=>__items9194.legacy()),legacyWitnessed=legacy.find(row=>row[0]==='Witnessed falls');assert.equal(legacyWitnessed[1],expected.witnessed,'legacy Witnessed '+range);
   const assist=book.rows.find(row=>row[0]==='During staff assist'),oldAssist=legacy.find(row=>row[0]==='During staff assist');
   if(assist){assert.equal(book.rows.indexOf(assist),book.rows.indexOf(row)+1);assert.equal(assist[1],expected.assist);assert.deepEqual(book.assistIndent,[2]);assert.equal(oldAssist[1],expected.assist);}
   else assert.equal(expected.assist,0);
   if(range==='all'){assert.equal(row[2],'-');assert.equal(legacyWitnessed[2],'');}
   else{
    // Calendar previous-period boundaries are independent of app window helpers.
    const days=Number(range),first=new Date(startDates[range]);first.setDate(first.getDate()-days);const prev=count(live.filter(f=>Date.parse(f.dateTime)>=first.getTime()&&Date.parse(f.dateTime)<start));
    const compared=row[2]!=='-';assert.equal(row[2],compared?prev.witnessed:'-');assert.equal(legacyWitnessed[2],compared?prev.witnessed:'Not available');
    if(expected.assist||prev.assist){assert(assist,'staff-assist row exists when either period contains one');assert.equal(assist[2],compared?prev.assist:'-');assert.equal(oldAssist[2],compared?prev.assist:'Not available');}
   }
  }
  assert.deepEqual((await current(page)).falls,original.falls,'ranges and exports preserve stored incidents and tasks');
  for(const name of ['dashboard','incident-log','settings','security','report-instructions','about']){await nav(page,name);assert.doesNotMatch(await page.locator('body').innerText(),/\bboard\b/i,'visible wording '+name);assert.doesNotMatch(await page.locator('[title],[aria-label]').evaluateAll(elements=>elements.map(element=>[element.title,element.getAttribute('aria-label')].filter(Boolean).join(' ')).join('\n')),/\bboard\b/i,'hover and accessible wording '+name);}
  await nav(page,'dashboard');
  for(const range of ['30','90','all']){
   await page.locator('#rangeseg [data-r="'+range+'"]').click();const sampleQapi=await qapi(page);assert.doesNotMatch(sampleQapi,/\bboard\b/i);assert.match(sampleQapi,/Flagged on Overview/);assert.match(sampleQapi,/Goals are set by each community on Overview/);
   assert.equal(await page.locator('#qapi h2').filter({hasText:'Root cause analysis'}).evaluate(heading=>heading.nextElementSibling.textContent.trim()),range==='all'?'1 of 4 falls done':'1 of 1 falls done','approved sample RCA count '+range);
   if(range==='90'){
    const measures=await page.locator('#qapi .qmeas').evaluate(table=>({headers:[...table.querySelectorAll('thead th')].map(cell=>cell.textContent.trim()),rows:[...table.querySelectorAll('tbody tr')].map(row=>[...row.cells].map(cell=>cell.textContent.trim()))})),prior=measures.headers.indexOf('Prior 90 days'),baseline=measures.headers.indexOf('12-mo baseline');
    assert(prior>=0,'90-day QAPI shows the prior-period column');assert(baseline>=0,'90-day QAPI shows the baseline column');
    const falls=measures.rows.find(row=>row[0]==='Falls'),rate=measures.rows.find(row=>row[0]==='Estimated fall rate per 1,000 certified-bed-days');
    assert.equal(falls[prior],'28','prior 90-day falls from the approved handoff');assert.equal(falls[baseline],'30.3','approved 12-month fall-count baseline');assert.equal(rate[baseline],'2.8','approved 12-month fall-rate baseline');
    const trend=await page.locator('#qapi .qtrend tbody tr').evaluateAll(rows=>rows.map(row=>[row.cells[0].textContent.replace(/\s+/g,' ').trim().replace(/ to date$/,''),Number(row.cells[2].textContent.trim())]));
    assert.deepEqual(trend,[['Jun 2026',8],['Jul 2026',10],['Aug 2026',9],['Sep 2026',7],['Oct 2026',11],['Nov 2026',7]],'approved six-month QAPI trend');
    await page.emulateMedia({media:'print'});const printed=await page.pdf({printBackground:true,preferCSSPageSize:true});assert.equal((printed.toString('latin1').match(/\/Type\s*\/Page\b/g)||[]).length,3,'90-day approved demo QAPI prints on three pages');await page.emulateMedia({media:'screen'});
   }
   await closePrint(page);
  }
  await context.close();

  // Issued RCA tasks count by selected period, including retained historical tasks.
  ({context,page}=await fresh());await load(page,boundary,'lodestone-commons-rca-boundaries.json');await nav(page,'dashboard');await (await require('./layout-navigation.cjs').onPage(page,'timeframe')).locator('#rangeseg [data-r=all]').click();const before=await current(page);
  let text=await qapi(page);assert.match(text,/3 of 4 falls done/);assert.match(text,/Root cause: Boundary root cause\./);assert.match(text,/Root cause: Nonmajor root cause\./);assert.match(text,/Root cause: Historical root cause\./);assert.doesNotMatch(text,/Later root cause/);assert.match(text,/Action: Keep the item within reach\. · Test User · by Nov 15/);assert.equal(await page.locator('#qapi .qhead .qfig').filter({hasText:'With major injury'}).locator('.v').innerText(),'3','historical major still counts in QAPI measures');await closePrint(page);
  await nav(page,'incident-log');await (await require('./layout-navigation.cjs').onPage(page,'timeframe')).locator('#rangeseg [data-r=all]').click();await page.locator('#logbody>.lrow[data-record-id=at]').click();const panel=page.locator('.fall-drop[data-record-id=at]');await panel.locator('[data-incident-tab=followup]').click();await revealVerified(panel.locator('.followup-rca>.disclosure-heading'));await panel.locator('.followup-rca>.disclosure-heading').click();assert.match(await panel.locator('.rcacard').innerText(),/Keep the item within reach\. · Test User · by Nov 15/);assert.doesNotMatch(await panel.locator('.rcacard').innerText(),/2026-11-15/);
  assert.deepEqual((await current(page)).falls,before.falls,'finished RCA presentation preserves dates, tasks, confirmations and historical drafts');
  for(const start of ['', 'invalid-start']){await page.evaluate(value=>__items9194.start(value),start);text=await qapi(page);assert.equal(await page.locator('#qapi h2').filter({hasText:'Root cause analysis'}).evaluate(heading=>heading.nextElementSibling.textContent.trim()),'3 of 4 falls done','Changing tracking-start metadata preserves the issued RCA count');assert.equal(await page.locator('#qapi .qhead .qfig').filter({hasText:'With major injury'}).locator('.v').innerText(),'3');await closePrint(page);}
  assert.deepEqual((await current(page)).falls,before.falls);assert.equal(before.falls.find(f=>f.recordId==='at').tasks[0].rca.actionBy,'2026-11-15');await context.close();

  // No issued RCA is the approved condition for omitting section 03.
  const noIssued=structuredClone(boundary);noIssued.falls.forEach(f=>{f.tasks=f.tasks.filter(t=>t.key!=='rca');});models.FallsSecurity.store(noIssued);
  ({context,page}=await fresh());await load(page,noIssued,'lodestone-commons-no-issued-rca.json');await nav(page,'dashboard');await (await require('./layout-navigation.cjs').onPage(page,'timeframe')).locator('#rangeseg [data-r=all]').click();const noIssuedBefore=await current(page);text=await qapi(page);
  assert.equal(await page.locator('#qapi h2').filter({hasText:'Root cause analysis'}).count(),0,'No issued RCA omits the section');
  assert.equal(await page.locator('#qapi .qhead .qfig').filter({hasText:'With major injury'}).locator('.v').innerText(),'3','Omitting the empty RCA section preserves independent major-injury measures');
  assert.deepEqual((await current(page)).falls,noIssuedBefore.falls,'Printing the no-issued-RCA case creates no tasks or record changes');await closePrint(page);await context.close();

  // Both actual embedded reports prompt once; whitespace/case also dedupe, distinct names survive.
  for(const name of [null,' lOdEsToNe   cOmMoNs ','Lodestone Commons Annex']){
   ({context,page}=await fresh());const xlsx=name===null?bytes('xlsx'):await changedExcel(page,name);await page.locator('#fileinput').setInputFiles([reportFile('pdf'),reportFile('xlsx',xlsx)]);const dialog=page.locator('dialog[aria-label="Confirm report facility"]');await dialog.waitFor();const message=await dialog.locator('p').first().innerText();
   if(name==='Lodestone Commons Annex')assert.match(message,/This report says Lodestone Commons; Lodestone Commons Annex\. Add it to Your building\?/);
   else{assert.equal(message,'The report says Lodestone Commons.');assert.equal(await dialog.locator('h2').innerText(),'Name this building?');assert.equal(await dialog.locator('[data-building-name]').inputValue(),'Lodestone Commons');}
   assert.equal((await current(page)).falls.length,0,'facility question keeps staged data unapplied');await dialog.locator('[data-facility-cancel]').click();await page.waitForFunction(()=>!document.querySelector('dialog[aria-label="Confirm report facility"]'));assert.equal((await current(page)).falls.length,0,'Cancel preserves the empty file');await context.close();
  }
  assert.deepEqual(errors,[]);assert.deepEqual(external,[]);console.log('PASS: items 91-94 visible Dashboard wording and three-page QAPI; witnessed/staff-assist counts in both workbook summaries and periods with written indentation; recorded RCA action dates, retained issued-task counts and empty-section omission without changing major measures or stored tasks; joint-report facility-name deduplication and cancellation.');
 }finally{await browser.close();}
})().catch(error=>{console.error(error.stack);process.exitCode=1;});
