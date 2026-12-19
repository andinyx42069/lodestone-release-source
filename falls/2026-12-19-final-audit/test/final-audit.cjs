'use strict';
// Shared app-suite and local/hosted acceptance. Uses authored sample data only.
const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),http=require('node:http'),crypto=require('node:crypto');
const {chromium}=require('playwright'),build=require('./build-source.cjs');
const styleChecks=require('./final-audit-style-checks.cjs'),dateChecks=require('./final-audit-date-checks.cjs');
const sha=bytes=>crypto.createHash('sha256').update(bytes).digest('hex');
const VIEWS=['dashboard','incident-log','residents','patterns','report-instructions','resources','settings','security','about'];
const STATES=['incident-open','incident-followup','incident-rca','incident-details','resident-open','pattern-open','care-compare','download-menu'];
const TEST_INCIDENT='TESTRES24|2026-11-14T05:45:00|unwitnessed_fall';
const wait=page=>page.evaluate(async()=>{await document.fonts.ready;await new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve)));});
async function nav(page,view){
 const link=page.locator('[data-fms-page="'+view+'"]').filter({visible:true}).first();
 await link.click();await page.waitForFunction(view=>document.body.dataset.fmsView===view,view);await wait(page);
}
async function dimensions(page){
 return page.evaluate(()=>({width:innerWidth,height:innerHeight,scrollWidth:document.documentElement.scrollWidth,
  maxTouchPoints:navigator.maxTouchPoints,pointerCoarse:matchMedia('(pointer:coarse)').matches}));
}
function checkDimensions(metrics,mobile,label){
 assert(metrics.scrollWidth<=metrics.width+1,label+' has no horizontal overflow');
 if(mobile){assert.equal(metrics.width,390);assert.equal(metrics.height,844);assert(metrics.maxTouchPoints>0);assert(metrics.pointerCoarse);}
}
async function focusStyle(page){
 return page.evaluate(()=>{
  const el=document.activeElement;if(!el||el===document.body)return null;
  const style=getComputedStyle(el),range=document.createRange();range.selectNodeContents(el);
  const r=el.getBoundingClientRect(),ink=getComputedStyle(document.documentElement).getPropertyValue('--ink').trim();
  const probe=document.createElement('span');probe.style.color=ink;document.body.appendChild(probe);const inkColor=getComputedStyle(probe).color;probe.remove();
  function key(node){const bits=[];for(let n=node;n&&n!==document.body;n=n.parentElement){let bit=n.tagName.toLowerCase();if(n.id){bit+='#'+n.id;bits.unshift(bit);break;}const same=[...n.parentElement.children].filter(x=>x.tagName===n.tagName);if(same.length>1)bit+=':nth-of-type('+(same.indexOf(n)+1)+')';bits.unshift(bit);}return bits.join('>');}
  return {key:key(el),tag:el.tagName,id:el.id,role:el.getAttribute('role'),text:(el.getAttribute('aria-label')||el.textContent||el.getAttribute('title')||'').replace(/\s+/g,' ').trim().slice(0,180),
    outline:{width:style.outlineWidth,style:style.outlineStyle,color:style.outlineColor,offset:style.outlineOffset},inkColor,
    box:{left:r.left,top:r.top,width:r.width,height:r.height},tabindex:el.tabIndex,tabindexAttribute:el.getAttribute('tabindex'),focusVisible:el.matches(':focus-visible'),nativeScrollStop:((el.scrollHeight>el.clientHeight&&/auto|scroll/.test(style.overflowY))||(el.scrollWidth>el.clientWidth&&/auto|scroll/.test(style.overflowX)))};
 });
}
async function tabwalk(page,label){
 const stops=[],seen=new Set();await page.mouse.move(2,2);
 await page.evaluate(()=>{document.body.tabIndex=-1;document.body.focus();document.body.removeAttribute('tabindex');});
 for(let i=0;i<650;i++){
  await page.keyboard.press('Tab');const stop=await focusStyle(page);
  if(!stop){if(stops.length)break;continue;}
  if(seen.has(stop.key))break;seen.add(stop.key);
  assert.equal(stop.outline.width,'3px',label+' keyboard stop '+stop.key+' has 3px ring');
  assert.equal(stop.outline.style,'solid',label+' keyboard stop '+stop.key+' has solid ring');
  assert.equal(stop.outline.color,stop.inkColor,label+' keyboard stop '+stop.key+' uses ink');
  assert.equal(stop.outline.offset,'2px',label+' keyboard stop '+stop.key+' has 2px offset');
  assert(stop.tabindex>=0||(stop.tabindexAttribute===null&&stop.nativeScrollStop&&stop.focusVisible),label+' actual Tab stop is an authored control or browser-native scroll container: '+JSON.stringify(stop));stops.push(stop);
 }
 assert(stops.length>0,label+' has actual Tab navigation');assert(stops.length<650,label+' Tab navigation completes a cycle');
 return {passed:true,method:'Actual keyboard Tab events, each active DOM control inspected',count:stops.length,stops};
}
async function scan(page,axeSource,label){
 await page.mouse.move(2,2);await page.evaluate(()=>{if(document.activeElement instanceof HTMLElement)document.activeElement.blur();});
 if(!await page.evaluate(()=>!!window.axe))await page.addScriptTag({content:axeSource});
 const result=await page.evaluate(async()=>{const r=await axe.run(document);return {version:r.testEngine.version,violations:r.violations,incomplete:r.incomplete,passes:r.passes.map(x=>({id:x.id,nodes:x.nodes.length})),inapplicable:r.inapplicable.map(x=>x.id)};});
 return {label,...result};
}
async function incidentRow(page){
 await nav(page,'incident-log');
 const row=page.locator('#logbody>.lrow').filter({has:page.locator('[data-incident-toggle]')}).filter({hasText:'Test, Resident 24'}).first();
 assert.equal(await row.getAttribute('data-record-id'),TEST_INCIDENT);
 return row;
}
async function openState(page,state,record){
 if(state==='incident-open'){
  const row=await incidentRow(page),button=row.locator('[data-incident-toggle]');await button.focus();await page.keyboard.press('Enter');
  assert.equal(await row.getAttribute('role'),null);assert.equal(await row.getAttribute('tabindex'),null);
  assert.equal(await button.getAttribute('aria-expanded'),'true');assert(await button.evaluate(el=>el===document.activeElement));
  const panel=page.locator('.fall-drop[data-record-id="'+TEST_INCIDENT+'"]');await panel.locator('[data-incident-tab=report]').click();
  const staff=panel.locator('.fall-staff');assert.equal(await staff.locator('summary').count(),0,'Staff controls have a noninteractive header');
  await staff.locator('[data-disclosure-toggle]').focus();await page.keyboard.press('Space');
  assert.equal(await staff.locator('[data-disclosure-toggle]').getAttribute('aria-expanded'),'true');
  await staff.locator('[data-add-staff]').click();assert(await staff.locator('input[type=text]').evaluate(el=>el===document.activeElement),'Add staff still focuses its editor');
  record.interactions={incidentEnter:true,staffSpaceToggle:true,staffAddFocus:true};
  return;
 }
 if(state==='incident-followup'||state==='incident-rca'){
  const row=await incidentRow(page),toggle=row.locator('[data-incident-toggle]');
  if(await toggle.getAttribute('aria-expanded')!=='true')await toggle.click();
  const panel=page.locator('.fall-drop[data-record-id="'+TEST_INCIDENT+'"]');await panel.locator('[data-incident-tab=followup]').click();
  if(state==='incident-followup'){
   const series=panel.locator('[data-assessment-record]').first();
   assert.equal(await series.count(),1,'The sample includes its assessment series');assert.equal(await series.locator('summary').count(),0,'Assessment controls have a noninteractive header');
   if(await series.count()){
    const button=series.locator('[data-followup-assessment-toggle]');if(await button.getAttribute('aria-expanded')!=='true')await button.click();
    assert.equal(await button.getAttribute('aria-expanded'),'true');
    assert(await series.locator('input[data-assessment-check]').count()>0,'Assessment checkbox controls are in the open state');
   }
   record.interactions={followupTabOpen:true,assessmentSeriesExpanded:await series.count()>0};return;
  }
  const rca=panel.locator('.followup-rca'),button=rca.locator('[data-disclosure-toggle]');
  assert.equal(await rca.locator('summary').count(),0,'RCA buttons have a noninteractive header');
  assert.equal(await rca.locator('button button,button [tabindex],button a').count(),0,'RCA control siblings retain independent semantics');
  if(await button.getAttribute('aria-expanded')==='true')await button.click();
  await button.focus();await page.keyboard.press('Enter');assert.equal(await button.getAttribute('aria-expanded'),'true');assert(await rca.locator('.disclosure-body').isVisible());
  await page.keyboard.press('Space');assert.equal(await button.getAttribute('aria-expanded'),'false');
  await page.keyboard.press('Enter');assert.equal(await button.getAttribute('aria-expanded'),'true');
  record.interactions={rcaEnterOpens:true,rcaSpaceCloses:true,rcaKeyboardReopens:true,independentControlParents:true};return;
 }
 if(state==='incident-details'){
  const row=await incidentRow(page);await row.locator('[data-resident-history]').click();
  await page.waitForFunction(()=>document.body.dataset.fmsView==='residents');
  const date=page.locator('#resbody [data-flag-open-fall="'+TEST_INCIDENT+'"]').first();await date.click();
  await page.locator('.open-fall-page[data-record-id="'+TEST_INCIDENT+'"]').first().waitFor({state:'visible'});
  await page.locator('.open-fall-page[data-record-id="'+TEST_INCIDENT+'"] [data-incident-tab=report]').first().click();
  record.interactions={residentLinkRetained:true,historyDateOpensDetails:true};return;
 }
 if(state==='resident-open'){
  await nav(page,'residents');
  const row=page.locator('[data-flag-row]').filter({visible:true}).first(),button=row.locator('[data-flag-toggle]');
  assert.equal(await row.getAttribute('role'),null);assert.equal(await row.getAttribute('tabindex'),null);
  const wanted=await button.getAttribute('data-flag-toggle');
  if(await button.getAttribute('aria-expanded')==='true')await button.click();
  const trigger=page.locator('[data-flag-toggle="'+wanted+'"]').filter({visible:true}).first();await trigger.focus();await page.keyboard.press('Enter');
  const current=page.locator('[data-flag-toggle="'+wanted+'"]').filter({visible:true}).first();assert.equal(await current.getAttribute('aria-expanded'),'true');
  assert(await current.evaluate(el=>el===document.activeElement),'Flagged resident rerender restores real control focus');
  assert.equal(await page.locator('.flag-head th').filter({has:page.locator('.fms-sr-only')}).first().textContent(),'Open');
  record.interactions={residentKeyboardExpand:true,realButtonFocusRestored:true};return;
 }
 if(state==='pattern-open'){
  await nav(page,'patterns');const trigger=page.locator('[data-pattern-toggle="repeat-circumstances"]').first();
  if(await trigger.getAttribute('aria-expanded')!=='true')await trigger.click();
  assert.equal(await page.locator('[data-pattern-toggle="repeat-circumstances"]').getAttribute('aria-expanded'),'true');
  const evening=page.locator('[data-pattern-toggle]').filter({hasText:'The share of falls on Evening shift increased'});assert.equal(await evening.count(),1,'The sample includes its Evening-shift pattern');if(await evening.getAttribute('aria-expanded')!=='true')await evening.click();assert.equal(await evening.getAttribute('aria-expanded'),'true');
  const residents=await page.locator('.pattern-residents').filter({visible:true}).allTextContents();assert(residents.some(text=>/Test, Resident 14\s*\(2\)\s*·\s*4 others, 1 each/.test(text)),'The actual Evening-shift detail uses the exact requested resident wording: '+JSON.stringify(residents));
  record.interactions={repeatCircumstancesOpened:true,eveningShiftOpen:true,residentSummary:residents};return;
 }
 if(state==='care-compare'){
  await nav(page,'dashboard');await page.locator('#goaledit').click();
  assert.equal(await page.locator('body').getAttribute('data-fms-view'),'settings');
  assert(await page.locator('#cce_major_goal').evaluate(el=>el===document.activeElement),'No goal set focuses the actual goal field');
  const shifts=await page.locator('#shifteditor .shrow').evaluateAll(rows=>rows.map(row=>({name:row.querySelector('[data-f=name]').getAttribute('aria-label'),start:row.querySelector('[data-f=start]').getAttribute('aria-label'),value:row.querySelector('[data-f=name]').value})));
  assert(shifts.length>0);for(const s of shifts){assert.equal(s.name,'Shift name');assert.equal(s.start,'Start time, '+s.value);}
  record.interactions={goalFieldFocused:true,shiftLabels:shifts};return;
 }
 if(state==='download-menu'){
  await nav(page,'dashboard');await page.locator('#boarddownload').click();assert(await page.locator('#boardxlsx').isVisible());
  assert.equal(await page.locator('#boarddownload').getAttribute('aria-expanded'),'true');record.interactions={downloadMenuOpen:true};return;
 }
 throw Error('Unknown required state '+state);
}
async function checkQapi(page,config,mobile){
 await nav(page,'dashboard');if(!await page.locator('#boardpdf').isVisible())await page.locator('#boarddownload').click();await page.locator('#boardpdf').click();
 await page.locator('#qapi').waitFor({state:'attached'});const checked=await dateChecks.checkQapi(page,{mobile});
 const text=await page.locator('#qapi').textContent();assert.doesNotMatch(text,/\b\d{1,2}\/\d{1,2}\/\d{2}\b/,'QAPI has no slash-form dates');
 const result={...checked,generatedPrintDom:true,textSha256:sha(text),textCharacters:text.length};
 const session=await page.context().newCDPSession(page),pdf=await session.send('Page.printToPDF',{printBackground:true,preferCSSPageSize:true});
 const bytes=Buffer.from(pdf.data,'base64');let file=null;
 if(config.pdfOutput){file=path.join(config.pdfOutput,config.pdfPrefix+'-qapi.pdf');fs.writeFileSync(file,bytes,{flag:'wx'});}
 Object.assign(result,await require('./final-audit-pdf-checks.cjs')(page,bytes,build.html,checked.timeOfDayLabels,{previewPrefix:config.pdfOutput?path.join(config.pdfOutput,config.pdfPrefix+'-qapi'):null}));
 result.pdf={file:file?path.basename(file):null,bytes:bytes.length,sha256:sha(bytes)};
 await page.evaluate(()=>window.dispatchEvent(new Event('afterprint')));return result;
}
async function run(config={}){
 const html=Buffer.from(build.html),axeFile=require.resolve('axe-core/axe.min.js'),axeSource=fs.readFileSync(axeFile,'utf8');
 const out=config.output?path.resolve(config.output):null;if(out){assert(!fs.existsSync(out),'Preserve all earlier QA attempts');fs.mkdirSync(out,{recursive:true});}
 const report={passed:false,sampleDate:'2026-11-14',authoredTestSampleOnly:true,originalReportsRead:false,candidate:{sha256:sha(html),bytes:html.length,build:build.relative},cases:[],scans:[],captures:[],errors:[],browser:{channel:'msedge',chromiumSandbox:true},axe:{version:'4.14.1',fullDocument:true,bypassCSPForQaOnly:true,sourceSha256:sha(axeSource)}};
 let browser,server;const clean=value=>config.access?config.access.redact(value):value;
 const capture=async(page,name)=>{if(!out)return;const file=name.replace(/[^a-zA-Z0-9.-]/g,'-')+'.png';await page.screenshot({path:path.join(out,file),fullPage:true,animations:'disabled',caret:'hide'});const bytes=fs.readFileSync(path.join(out,file));report.captures.push({file,bytes:bytes.length,sha256:sha(bytes),width:bytes.readUInt32BE(16),height:bytes.readUInt32BE(20)});};
 try{
  server=http.createServer((request,response)=>{if(!new URL(request.url,'http://local').pathname.startsWith('/app')){response.writeHead(404);return response.end();}response.writeHead(200,{'Content-Type':'text/html; charset=utf-8'});response.end(html);});
  await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
  const targets=config.targets||[{name:'local',url:'http://127.0.0.1:'+server.address().port+'/app',expectedHtmlSha256:sha(html)}];
  browser=await chromium.launch({channel:'msedge',headless:false,chromiumSandbox:true});report.browser.version=browser.version();
  for(const target of targets)for(const mobile of [false,true]){
   assert.equal(target.expectedHtmlSha256,sha(html),'Actual target must pin the checked program');
   const options={viewport:mobile?{width:390,height:844}:{width:1333,height:745},isMobile:mobile,hasTouch:mobile,deviceScaleFactor:1,timezoneId:'America/New_York',serviceWorkers:'block',bypassCSP:true,acceptDownloads:false};
   const context=await browser.newContext(options),label=target.name+'-'+(mobile?'mobile':'desktop'),entry={target:target.name,url:target.url,layout:mobile?'mobile':'desktop',options,passed:false,pages:[],openStates:[],pagesOpened:0};report.cases.push(entry);
   try{
    const origin=new URL(target.url).origin;await context.route('**/*',route=>{const request=route.request(),u=new URL(request.url());if(['http:','https:'].includes(u.protocol)&&(!['GET','HEAD'].includes(request.method())||u.origin!==origin))return route.abort();return route.continue({headers:{...request.headers(),...(target.private?config.access.headers(request.url()):{})}});});
    await context.addInitScript(()=>{window.print=()=>{};window.__auditPickers=0;window.showOpenFilePicker=window.showSaveFilePicker=async()=>{window.__auditPickers++;throw new DOMException('QA picker abort','AbortError');};});
    const page=await context.newPage();entry.pagesOpened++;page.setDefaultTimeout(25000);
    page.on('pageerror',error=>report.errors.push(clean(error.stack||error.message)));page.on('console',message=>{if(message.type()==='error')report.errors.push(clean(message.text()));});
    page.on('dialog',dialog=>void(dialog.type()==='beforeunload'?dialog.accept():dialog.accept('Test User')));
    await page.clock.setFixedTime(new Date('2026-11-14T18:00:00-05:00'));
    const url=new URL(target.url);url.searchParams.set('sample','1');url.searchParams.set('b','community');url.hash='patterns';
    const response=await page.goto(url.href,{waitUntil:'domcontentloaded',timeout:120000});assert(response);assert.equal(response.status(),200);assert.equal(sha(await response.body()),target.expectedHtmlSha256);
    await page.locator('#fms-sample-banner').waitFor({state:'visible'});await wait(page);
    const direct=await page.locator('.fms-tabs [aria-current=page]').evaluate(el=>({focused:document.activeElement===el,outline:getComputedStyle(el).outlineWidth,outlineStyle:getComputedStyle(el).outlineStyle,focusVisible:el.matches(':focus-visible'),borderWidth:getComputedStyle(el).borderWidth}));entry.directHash={page:'patterns',...direct};assert.equal(direct.focused,false,'Direct #patterns does not move focus to active tab');assert(direct.outlineStyle==='none'||direct.outline==='0px','Direct #patterns has no painted active-tab outline: '+JSON.stringify(direct));assert.equal(direct.borderWidth,'0px');
    for(const view of VIEWS){
     await nav(page,view);const record={view,passed:false};
     record.heading=await page.evaluate(()=>({tag:document.activeElement.tagName,tabindex:document.activeElement.getAttribute('tabindex'),outline:getComputedStyle(document.activeElement).outlineWidth,outlineStyle:getComputedStyle(document.activeElement).outlineStyle,text:document.activeElement.textContent.trim()}));
     assert.equal(record.heading.tag,'H2');assert.equal(record.heading.tabindex,'-1');assert(record.heading.outlineStyle==='none'||record.heading.outline==='0px','Script-focused page heading has no painted ring: '+JSON.stringify(record.heading));
     record.metrics=await dimensions(page);checkDimensions(record.metrics,mobile,label+' '+view);
     record.style=await styleChecks.checkPage(page,view,{mobile});record.dates=await dateChecks.checkPage(page,view,{mobile});
     record.tabwalk=await tabwalk(page,label+' '+view);
     await capture(page,label+'-'+view);const axe=await scan(page,axeSource,label+' '+view);report.scans.push(axe);assert.deepEqual(axe.violations,[],label+' '+view+' axe');record.passed=true;entry.pages.push(record);
     console.log('PASS: '+label+' '+view+' '+record.tabwalk.count+' Tab stops and whole-document axe.');
    }
    for(const state of STATES){
     const record={state,view:state,passed:false};await openState(page,state,record);await wait(page);
     record.metrics=await dimensions(page);checkDimensions(record.metrics,mobile,label+' '+state);
     record.style=await styleChecks.checkOpenState(page,state,{mobile});record.dates=await dateChecks.checkOpenState(page,state,{mobile});
     await capture(page,label+'-'+state);const axe=await scan(page,axeSource,label+' '+state);report.scans.push(axe);assert.deepEqual(axe.violations,[],label+' '+state+' axe');record.passed=true;entry.openStates.push(record);
     console.log('PASS: '+label+' '+state+' and whole-document axe.');
    }
    entry.sampleDateExamples=await dateChecks.checkSampleDateExamples(page,{mobile});
    entry.qapi=await checkQapi(page,{...config,pdfOutput:config.pdfOutput?out:null,pdfPrefix:label},mobile);assert.equal(await page.evaluate(()=>__auditPickers),0);
    entry.passed=true;
   }catch(error){entry.error=clean(error.stack||String(error));for(const failedPage of context.pages())await capture(failedPage,label+'-failure').catch(()=>{});throw error;}finally{await context.close();entry.contextClosed=true;}
  }
  assert.deepEqual(report.errors,[]);assert(report.cases.every(c=>c.pages.length===VIEWS.length&&c.openStates.length===STATES.length&&c.passed));report.passed=true;
 }catch(error){report.error=clean(error.stack||String(error));throw error;}
 finally{await browser?.close();if(server?.listening)await new Promise(resolve=>server.close(resolve));report.browser.closed=!browser?.isConnected();report.serverClosed=!server?.listening;report.finishedAtUtc=new Date().toISOString();if(out)fs.writeFileSync(path.join(out,'RESULT.json'),JSON.stringify(clean(report),null,2)+'\n',{flag:'wx'});if(config.onResult)config.onResult(report);}
 return report;
}
module.exports={run,VIEWS,STATES,tabwalk};
if(require.main===module)run().then(report=>console.log('PASS: final audit '+report.cases.length+' desktop/mobile contexts, '+report.scans.length+' whole-document axe scans, every actual Tab stop, interactions and QAPI.')).catch(error=>{console.error(error.stack);process.exitCode=1;});
