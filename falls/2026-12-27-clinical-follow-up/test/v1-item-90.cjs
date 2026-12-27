'use strict';
const assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm');
const {chromium}=require('playwright'),build=require('./build-source.cjs'),saved=require('./saved-controls.cjs');
const plain=value=>JSON.parse(JSON.stringify(value));
const assets=JSON.parse(build.html.match(/var\s+FMS_SAMPLE_ASSETS\s*=\s*(\{[^\r\n]*\})\s*;/)[1]);
const bytes=kind=>Buffer.from(assets[kind].base64,'base64');
const fixture=JSON.parse(bytes('json').toString('utf8'));
const models={};vm.runInNewContext(build.scripts[0],models);

// Item 94's independent approved identity list includes two residents with only other incidents.
const approvedResidents={"TESTRES01":"Test, Resident 01","TESTRES02":"Test, Resident 02","TESTRES03":"Test, Resident 03","TESTRES04":"Test, Resident 04","TESTRES05":"Test, Resident 05","TESTRES06":"Test, Resident 06","TESTRES07":"Test, Resident 07","TESTRES08":"Test, Resident 08","TESTRES09":"Test, Resident 09","TESTRES10":"Test, Resident 10","TESTRES11":"Test, Resident 11","TESTRES12":"Test, Resident 12","TESTRES13":"Test, Resident 13","TESTRES14":"Test, Resident 14","TESTRES15":"Test, Resident 15","TESTRES16":"Test, Resident 16","TESTRES17":"Test, Resident 17","TESTRES18":"Test, Resident 18","TESTRES19":"Test, Resident 19","TESTRES20":"Test, Resident 20","TESTRES21":"Test, Resident 21","TESTRES22":"Test, Resident 22","TESTRES23":"Test, Resident 23","TESTRES24":"Test, Resident 24","TESTRES25":"Test, Resident 25","TESTRES26":"Test, Resident 26","TESTRES27":"Test, Resident 27","TESTRES28":"Test, Resident 28","TESTRES29":"Test, Resident 29","TESTRES30":"Test, Resident 30","TESTRES31":"Test, Resident 31","TESTRES32":"Test, Resident 32","TESTRES33":"Test, Resident 33","TESTRES34":"Test, Resident 34","TESTRES35":"Test, Resident 35","TESTRES36":"Test, Resident 36","TESTRES37":"Test, Resident 37","TESTRES38":"Test, Resident 38","TESTRES39":"Test, Resident 39","TESTRES40":"Test, Resident 40","TESTRES41":"Test, Resident 41","TESTRES42":"Test, Resident 42","TESTRES43":"Test, Resident 43","TESTRES44":"Test, Resident 44","TESTRES45":"Test, Resident 45","TESTRES46":"Test, Resident 46","TESTRES47":"Test, Resident 47","TESTRES48":"Test, Resident 48","TESTRES49":"Test, Resident 49","TESTRES50":"Test, Resident 50","TESTRES51":"Test, Resident 51","TESTRES52":"Test, Resident 52","TESTRES53":"Test, Resident 53","TESTRES54":"Test, Resident 54","TESTRES55":"Test, Resident 55","TESTRES56":"Test, Resident 56","TESTRES57":"Test, Resident 57","TESTRES58":"Test, Resident 58","TESTRES59":"Test, Resident 59","TESTRES60":"Test, Resident 60","TESTRES61":"Test, Resident 61","TESTRES62":"Test, Resident 62","TESTRES63":"Test, Resident 63","TESTRES64":"Test, Resident 64","TESTRES65":"Test, Resident 65","TESTRES66":"Test, Resident 66","TESTRES67":"Test, Resident 67","TESTRES68":"Test, Resident 68","TESTRES69":"Test, Resident 69","TESTRES70":"Test, Resident 70","TESTRES71":"Test, Resident 71","TESTRES72":"Test, Resident 72","TESTRES73":"Test, Resident 73","TESTRES74":"Test, Resident 74","TESTRES75":"Test, Resident 75","TESTRES76":"Test, Resident 76","TESTRES77":"Test, Resident 77","TESTRES78":"Test, Resident 78","TESTRES79":"Test, Resident 79"};
assert.equal(fixture.falls.length,175,'embedded sample retains all 175 incidents');
assert.equal(fixture.falls.filter(f=>f.typeCode).length,154,'embedded sample has 154 falls');
assert.equal(fixture.falls.filter(f=>!f.typeCode).length,21,'embedded sample retains 21 other incidents');
assert.deepEqual(Object.fromEntries(fixture.falls.map(f=>[String(f.residentId),f.resident])),approvedResidents,'all 79 approved fictional identities are embedded');
assert.equal(new Set(fixture.falls.filter(f=>f.typeCode).map(f=>f.residentId)).size,77,'77 approved residents have falls');
const historical=fixture.falls.filter(f=>f.typeCode&&f.context);
assert.equal(historical.length,125,'125 pre-go-live falls remain historical context');
assert(historical.every(f=>Date.parse(f.dateTime)<Date.parse(fixture.liveSince)),'historical falls precede follow-up start');
assert(historical.every(f=>(f.tasks||[]).every(t=>t.key==='rca')),'historical records have no follow-up beyond the existing RCA placeholders');
assert.equal(historical.filter(f=>f.tasks.length).length,3,'three historical major-injury RCA placeholders are retained');
assert.equal(fixture.reportCoverage.length,47,'the saved sample retains all 47 report runs');
assert(fixture.reportCoverage.every(r=>r.s===0),'all supplied PDF runs cover Date Range All');


// Report-scope checks read dropdown findings, never narratives or cached severity.
const run={MajorInjury:models.MajorInjury,filterIssues:()=>[],pdfPresent:()=>({injury:true}),PDF_COLS:[]};
vm.runInNewContext(build.fn('injuryDisplayLabel')+'\n'+build.fn('pdfRunCheck'),run);
const check=(values,count)=>{
 const records=Array.from({length:count},(_,i)=>({injuryNoted:[...values[i%values.length]],witnessedCol:false,narrative:{desc:'A fictional narrative mentions a fracture.'}}));
 const original=JSON.stringify(records),result=run.pdfRunCheck({meta:{sections:[]},records});
 assert.equal(JSON.stringify(records),original,'run check preserves raw source values');
 return plain(result.issues).map(issue=>issue.t);
};
assert(check([['Bruise']],20).some(text=>/Only falls with injuries/.test(text)));
const noInjury=['None','No injury','No apparent injury','No injury noted'];
const noInjuryValues=noInjury.flatMap(label=>[[label],['Unknown injury label: '+label]]);
assert.deepEqual(check(noInjuryValues,20),[],'no-injury text is not counted as an injury');
assert(check(noInjuryValues,32).some(text=>/Only falls without injuries/.test(text)));
assert.deepEqual(check([['No injury'],['Bruise']],30),[],'mixed findings do not claim a narrowed report');
assert.deepEqual(check([[],['not_documented']],30),[],'entirely missing answers never claim only uninjured falls');
assert.deepEqual(check([['No injury'],['not_documented']],30),[],'unanswered findings are not affirmative no-injury answers');

const display={};vm.runInNewContext(build.fn('injuryDisplayLabel')+'\n'+build.fn('historyValue'),display);
assert.equal(display.injuryDisplayLabel('Unknown injury label: No injury'),'No injury');
assert.equal(display.injuryDisplayLabel('Unknown injury label: <custom finding>'),'<custom finding>');
assert.equal(display.historyValue('injuryNoted',['Unknown injury label: Bruise','not_documented']),'Bruise; Not answered');
assert.equal(display.historyValue('description',['Unknown injury label: literal note']),'Unknown injury label: literal note','only injury values receive the display formatter');

(async()=>{
 const browser=await chromium.launch({channel:process.env.FALLS_TEST_BROWSER||(process.platform==='win32'?'msedge':'chromium')});
 const errors=[],external=[];
 try{
  async function fresh(){
   const context=await browser.newContext({timezoneId:'America/New_York',viewport:{width:1333,height:900},acceptDownloads:true}),origin='http://127.0.0.1:4390';
   await context.setOffline(true);await context.route(origin+'/**',route=>route.fulfill({contentType:'text/html',body:build.html}));
   await context.addInitScript(()=>{localStorage.setItem('ft_user','Reviewer');window.print=()=>{};const create=URL.createObjectURL;URL.createObjectURL=function(blob){if(blob.type==='application/json')window.__item90Json=blob.text();if(/sheet|octet/.test(blob.type))window.__item90Book=blob.arrayBuffer();return create.call(URL,blob);};});
   const page=await context.newPage();page.setDefaultTimeout(20000);page.on('pageerror',error=>errors.push(error.message));page.on('dialog',dialog=>dialog.accept(dialog.type()==='prompt'?'Reviewer':undefined));
   page.on('request',request=>{if(/^https?:/.test(request.url())&&!request.url().startsWith(origin+'/'))external.push(request.url());});
   await page.addLocatorHandler(page.locator('#fms-initial-save[open]'),async()=>page.locator('[data-initial-save-later]').click());
   await page.clock.setFixedTime(new Date('2026-11-14T17:00:00Z'));await page.goto(origin+'/app.html?b=community');
   return {context,page};
  }
  const nav=(page,name)=>page.locator('.fms-side-nav [data-fms-page="'+name+'"]').click();
  const input=(page,name,buffer,mimeType)=>page.locator('#fileinput').setInputFiles({name,buffer,mimeType});
  const snapshot=async page=>{await saved.copy(page);return JSON.parse(await page.evaluate(()=>window.__item90Json));};
  const load=async(page,data,name)=>{await input(page,name,Buffer.from(JSON.stringify(data)),'application/json');await page.waitForFunction(name=>document.querySelector('#dftext').textContent.includes(name),name);};
  const waitImport=page=>page.waitForFunction(()=>!document.querySelector('#fms-report-status').textContent.startsWith('Reading')&&/incidents? added\./.test(document.querySelector('#fsttext').textContent));
  const workbook=async page=>{await nav(page,'dashboard');await (await require('./layout-navigation.cjs').onPage(page,'timeframe')).locator('#rangeseg [data-r=all]').click();await page.evaluate(()=>delete window.__item90Book);await (await require('./layout-navigation.cjs').onPage(page,'dashboard')).locator('#boarddownload').click();await (await require('./layout-navigation.cjs').onPage(page,'dashboard')).locator('#boardxlsx').click();await page.waitForFunction(()=>!!window.__item90Book);return page.evaluate(async()=>{const book=XLSX.read(new Uint8Array(await __item90Book),{type:'array'});return Object.fromEntries(book.SheetNames.map(name=>[name,XLSX.utils.sheet_to_json(book.Sheets[name],{header:1,defval:''})]));});};
  const sourceFile=(kind,buffer=bytes(kind))=>({name:assets[kind].name,buffer,mimeType:kind==='pdf'?'application/pdf':'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'});
  const xlsxWithName=async(page,name,matchingLabel='')=>Buffer.from(await page.evaluate(({base64,name,matchingLabel})=>{const book=XLSX.read(Uint8Array.from(atob(base64),c=>c.charCodeAt(0)),{type:'array'}),sheet=book.Sheets[book.SheetNames[0]];sheet.A1={t:'s',v:name};if(matchingLabel){sheet.AZ1={t:'s',v:matchingLabel};const range=XLSX.utils.decode_range(sheet['!ref']);range.e.c=Math.max(range.e.c,51);sheet['!ref']=XLSX.utils.encode_range(range);}return Array.from(new Uint8Array(XLSX.write(book,{type:'array',bookType:'xlsx'})));},{base64:assets.xlsx.base64,name,matchingLabel}));

  // Real decoder/import journey, using only the assets embedded in this build.
  let {context,page}=await fresh();
  const facility=page.locator('dialog[aria-label="Confirm report facility"]');
  await page.locator('#fileinput').setInputFiles(sourceFile('xlsx'));await facility.waitFor();
  assert.match(await facility.innerText(),/^Name this building\?\n+The report says Lodestone Commons\.\n+Building name/);
  assert.doesNotMatch(await facility.innerText(),/Date:|Time:|User:|Resident Status:|Unit:|Floor:/i,'Excel facility display excludes the remaining header');
  await facility.locator('[data-facility-cancel]').click();await page.waitForFunction(()=>document.querySelector('#notices').textContent.includes('Facility confirmation was cancelled'));
  assert.equal(await page.locator('#logbody>.lrow').count(),0,'Cancel cannot apply the staged report');assert.equal(await page.locator('body').getAttribute('data-fms-empty'),'true');
  await page.locator('#fileinput').setInputFiles(sourceFile('xlsx'));await facility.waitFor();await page.keyboard.press('Escape');
  await page.waitForFunction(()=>!document.querySelector('dialog[aria-label="Confirm report facility"]'));
  assert.equal(await page.locator('#logbody>.lrow').count(),0,'Escape cannot apply the staged report');assert.equal(await page.locator('body').getAttribute('data-fms-empty'),'true');
  await page.locator('#fileinput').setInputFiles([sourceFile('pdf'),sourceFile('xlsx')]);await facility.waitFor();await facility.locator('[data-facility-confirm]').click();await waitImport(page);
  let imported=await snapshot(page);assert.equal(imported.falls.length,175);assert.equal(imported.falls.filter(f=>f.typeCode).length,154);assert.equal(imported.falls.filter(f=>!f.typeCode).length,21);
  assert(imported.runCheck?.pdf&&imported.runCheck?.xls,'both actual report checks are retained');
  const reportIssues=['pdf','xls'].flatMap(kind=>imported.runCheck[kind].issues||[]);assert.deepEqual(reportIssues,[],'Date Range All report pair has no run-check findings');
  assert.equal(imported.runCheck.xls.rangeAll,true,'Excel reports Date Range All');
  assert(imported.reportCoverage?.some(r=>r.s===0&&r.e>=Date.parse('2026-11-14T15:00:00Z')),'PDF establishes complete report coverage');
  assert.deepEqual(Object.fromEntries(imported.falls.map(f=>[String(f.residentId),f.resident])),approvedResidents,'native report imports retain every approved fictional identity');
  const importedNoInjury=imported.falls.find(f=>f.typeCode&&(f.injuryNoted||[]).includes('Unknown injury label: No injury'));assert(importedNoInjury,'actual PDF preserves its unfamiliar dropdown text');
  await nav(page,'incident-log');await (await require('./layout-navigation.cjs').onPage(page,'timeframe')).locator('#rangeseg [data-r=all]').click();await page.locator('#logbody>.lrow[data-record-id="'+importedNoInjury.recordId+'"]').click();
  const importedPanel=page.locator('.fall-drop[data-record-id="'+importedNoInjury.recordId+'"]');await importedPanel.locator('[data-incident-tab=report]').click();
  assert.match(await importedPanel.locator('.fall-facts').innerText(),/No injury/);assert.doesNotMatch(await importedPanel.locator('.fall-facts').innerText(),/Unknown injury label:/);
  const importedBook=await workbook(page);assert.doesNotMatch(JSON.stringify(importedBook),/Unknown injury label:/,'actual report-derived workbook has readable injury values');

  // A1 is display-only: the historic whole-header matching behavior is retained.
  await page.locator('#fileinput').setInputFiles(sourceFile('xlsx',await xlsxWithName(page,'')));await facility.waitFor();assert.match(await facility.innerText(),/^This report says No facility name\./);assert.doesNotMatch(await facility.innerText(),/Date:|Time:|User:|Resident Status:/i);await facility.locator('[data-facility-cancel]').click();await page.waitForFunction(()=>!document.querySelector('dialog[aria-label="Confirm report facility"]'));assert.deepEqual((await snapshot(page)).falls,imported.falls,'blank-A1 cancellation preserves all imported records');
  const modifiedExcel=await xlsxWithName(page,'Different Fictional Building','Lodestone Commons');
  const empty={format:'lodestone.falls',version:1,building:'community',tracking:'off',falls:[],audit:[],excelData:{},facility:{building:{label:'Lodestone Commons',beds:0,matches:[],shifts:[{name:'Day',start:7}]}}};
  await load(page,empty,'lodestone-commons-item90-empty.json');await page.locator('#fileinput').setInputFiles(sourceFile('xlsx',modifiedExcel));await waitImport(page);
  assert.equal(await facility.count(),0,'a configured match elsewhere in the header still verifies the facility');assert.equal((await snapshot(page)).falls.length,175);
  await context.close();

  // A representative record makes UI, history, patterns, and exports exercise
  // the formatter while source text, decisions, tasks, and history stay intact.
  ({context,page}=await fresh());
  const data=structuredClone(fixture);data.format='lodestone.falls';data.version=1;delete data.browserSettingsId;delete data.browserSettingsSavedAt;
  const major=data.falls.find(f=>f.typeCode&&!f.context&&Date.parse(f.dateTime)>=Date.parse(data.liveSince)&&models.MajorInjury.severity(f,data)==='major');assert(major,'approved sample includes an eligible post-go-live major-injury example');
  major.injuryNoted=['Unknown injury label: Fracture'];
  major.changeHistory=plain(models.IncidentHistory.append([],{injuryNoted:['Unknown injury label: Bruise']},{injuryNoted:major.injuryNoted},{source:'pdf',importedAt:'2026-11-14T16:00:00Z',reportRunAt:'2026-11-14T15:00:00Z',reportRunDate:'November 14, 2026'}));
  const earlierDay=new Date(Date.parse(major.dateTime.slice(0,10)+'T12:00:00Z')-7*86400000).toISOString().slice(0,10);
  const earlier=structuredClone(major);earlier.recordId='item90-earlier-fictional-fall';earlier.incidentNumber='90001';earlier.dateTime=earlierDay+'T09:00:00';earlier.dateRaw=(+earlierDay.slice(5,7))+'/'+(+earlierDay.slice(8,10))+'/'+earlierDay.slice(2,4);earlier.timeRaw='9:00 AM';earlier.injuryNoted=['Unknown injury label: No injury'];earlier.severity='none';earlier.tasks=[];delete earlier.majorInjuryDecision;delete earlier.changeHistory;delete earlier.fallsReviewHistory;data.falls.push(earlier);
  await load(page,data,'lodestone-commons-item90-display.json');
  const before=await snapshot(page),raw=value=>value.falls.map(f=>({recordId:f.recordId,injuryNoted:f.injuryNoted,severity:f.severity,majorInjuryDecision:f.majorInjuryDecision,changeHistory:f.changeHistory,tasks:f.tasks}));
  const expectedSeverity=before.falls.map(f=>models.MajorInjury.severity(f,before));
  await nav(page,'incident-log');await (await require('./layout-navigation.cjs').onPage(page,'timeframe')).locator('#rangeseg [data-r=all]').click();await page.locator('#logbody>.lrow[data-record-id="'+major.recordId+'"]').click();
  const panel=page.locator('.fall-drop[data-record-id="'+major.recordId+'"]');await panel.locator('[data-incident-tab=report]').click();
  assert.match(await panel.locator('.fall-facts').innerText(),/Fracture/);assert.doesNotMatch(await panel.locator('.fall-report').textContent(),/Unknown injury label:/,'report and visible audit history use display labels');
  await panel.locator('[data-incident-tab=history]').click();assert.match(await panel.locator('.incident-prior-falls').innerText(),/No injury/);assert.doesNotMatch(await panel.locator('.incident-prior-falls').innerText(),/Unknown injury label:/);
  await nav(page,'dashboard');await (await require('./layout-navigation.cjs').onPage(page,'timeframe')).locator('#rangeseg [data-r=all]').click();
  const majorPattern=page.locator('#patbody [data-pattern=major]');assert(await majorPattern.count(),'major pattern remains present');assert.doesNotMatch(await majorPattern.textContent(),/Unknown injury label:/i,'pattern evidence and hidden incident rows use display labels');
  await (await require('./layout-navigation.cjs').onPage(page,'patterns')).locator('#bdsel').selectOption('injury');assert.doesNotMatch(await (await require('./layout-navigation.cjs').onPage(page,'patterns')).locator('#bdbody').textContent(),/Unknown injury label:/,'injury breakdown uses display labels');
  const exported=await workbook(page);assert.doesNotMatch(JSON.stringify(exported),/Unknown injury label:/,'all workbook injury/history/pattern values use display labels');
  const after=await snapshot(page);assert.deepEqual(after.falls,before.falls,'viewing and exporting preserve every saved field, including historical context');assert.deepEqual(raw(after),raw(before),'display and export never rewrite raw injury/history, decisions, severity, or tasks');assert.deepEqual(after.falls.map(f=>models.MajorInjury.severity(f,after)),expectedSeverity,'active severity classification stays unchanged');
  for(const width of [1333,767,390]){
   await page.setViewportSize({width,height:900});await nav(page,'patterns');const button=page.locator('.building-table [data-building-done]').first();assert(await button.count(),'approved sample has an open building action item');
   const geometry=await button.evaluate(element=>{const range=document.createRange();range.selectNodeContents(element);const rects=Array.from(range.getClientRects()).filter(rect=>rect.width>0),button=element.getBoundingClientRect(),cell=element.closest('td').getBoundingClientRect();return {lines:new Set(rects.map(rect=>Math.round(rect.top))).size,inside:button.left>=cell.left-1&&button.right<=cell.right+1&&rects.every(rect=>rect.left>=button.left-1&&rect.right<=button.right+1),buttonWidth:button.width,cellWidth:cell.width,buttonLeft:button.left,buttonRight:button.right,cellLeft:cell.left,cellRight:cell.right,textRects:rects.map(rect=>({left:rect.left,right:rect.right,top:rect.top})),padding:getComputedStyle(element).padding};});
   assert.equal(geometry.lines,1,'Done remains one line at '+width);assert(geometry.inside,'Done fits its own table cell at '+width+': '+JSON.stringify(geometry));assert(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1),'building action table fits viewport at '+width);
  }
  await context.close();assert.deepEqual(errors,[]);assert.deepEqual(external,[]);
  console.log('PASS: injury-scope checks distinguish findings, explicit no-injury and unanswered values; display-only labels preserve raw data/classification/history; embedded item94 inventory79residents/154falls+21other incidents and47coverage runs; native PDF+Excel imports are warning-free; A1 facility prompt/cancel/header matching; building Done fits1333/767/390.');
 }finally{await browser.close();}
})().catch(error=>{console.error(error.stack);process.exitCode=1;});
