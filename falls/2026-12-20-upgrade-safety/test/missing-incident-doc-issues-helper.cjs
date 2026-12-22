'use strict';
const assert=require('node:assert/strict');
const FILE='lodestone-commons-missing-incident.json';
const NOW='2026-11-28T18:00:00.000Z';
const TARGET='TESTRES02';
function pdf(later=false){
 const text=[],item=(x,y,value)=>text.push(`BT /F1 10 Tf 1 0 0 1 ${x} ${y} Tm (${value.replace(/[()\\]/g,'\\$&')}) Tj ET`);
 item(30,1360,'Date:');item(100,1360,later?'November 5, 2026':'November 4, 2026');item(500,1360,'Lodestone Commons');
 item(30,1340,'Time:');item(100,1340,'1:00 PM');item(500,1340,'Incidents By Incident Type');
 item(30,1320,'Resident Status: Both  Unit: All  Floor: All');item(30,1300,'Incident Status: Closed + In Progress');item(30,1280,'Date Range: All');
 const xs=[30,240,360,490,620,730,820,930,1040];
 ['Resident Name','Admission','Date and Time','Immediate','Location','Witnessed','Room','Sent','Injury'].forEach((v,i)=>item(xs[i],1240,v));
 item(30,1210,'Witnessed Fall Incidents');const rows=later?[1,3]:[1,2,3];
 rows.forEach((n,i)=>{const y=1170-i*310;['Test, Resident 0'+n+' (TESTRES0'+n+')','10/01/2026','11/0'+n+'/26 9:00 AM','Assessed','Hallway','Y','Unit A Room '+n,'N','No injury'].forEach((v,j)=>item(xs[j],y,v));
 item(30,y-30,'Nursing Description: Test incident for Lodestone Commons.');item(30,y-50,'Notes: Test report only.');
 item(30,y-70,'Predisposing Environmental Factors: Poor lighting');item(30,y-90,'Predisposing Physiological Factors: None');item(30,y-110,'Predisposing Situation Factors: None');});
 item(30,1170-rows.length*310,`Total for 'Witnessed Fall' Incidents : ${rows.length}`);
 let body='%PDF-1.4\n';const content=text.join('\n'),objects=['<< /Type /Catalog /Pages 2 0 R >>','<< /Type /Pages /Kids [3 0 R] /Count 1 >>','<< /Type /Page /Parent 2 0 R /MediaBox [0 0 1200 1400] /Resources << /Font << /F1 4 0 R >> >> /Contents 5 0 R >>','<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>',`<< /Length ${Buffer.byteLength(content)} >>\nstream\n${content}\nendstream`],offsets=[0];
 objects.forEach((o,i)=>{offsets.push(Buffer.byteLength(body));body+=`${i+1} 0 obj\n${o}\nendobj\n`;});const pos=Buffer.byteLength(body);body+='xref\n0 6\n0000000000 65535 f \n'+offsets.slice(1).map(n=>String(n).padStart(10,'0')+' 00000 n \n').join('')+`trailer\n<< /Size 6 /Root 1 0 R >>\nstartxref\n${pos}\n%%EOF`;
 return Buffer.from(body);
}
function empty(){return {format:'lodestone.falls',version:1,building:'community',tracking:'off',falls:[],audit:[],excelData:{},local:{label:'Lodestone Commons',by:'Test User',at:NOW},facility:{building:{label:'Lodestone Commons',beds:20,matches:[],shifts:[{name:'Day',start:7}]}}};}
async function install(page){
 await page.addInitScript(name=>{localStorage.setItem('ft_user','Test User');window.showOpenFilePicker=async()=>[await(await navigator.storage.getDirectory()).getFileHandle(name)];const original=URL.createObjectURL;URL.createObjectURL=function(blob){if(blob.type==='application/json')window.__missingIncidentCopy=blob.text();return original.apply(this,arguments);};},FILE);
 page.on('dialog',d=>d.accept('Test User'));await page.clock.setFixedTime(new Date(NOW));
 await require('./fixture-facility-confirmation.cjs')(page);
}
async function nav(page,key){await page.locator('.fms-side-nav [data-fms-page="'+key+'"]').click();}
async function disk(page){return page.evaluate(async name=>JSON.parse(await(await(await navigator.storage.getDirectory()).getFileHandle(name)).getFile().then(f=>f.text())),FILE);}
async function memory(page){await page.locator('#dfdownload').evaluate(button=>{window.__missingIncidentCopy=null;button.click();});await page.waitForFunction(()=>!!window.__missingIncidentCopy);return JSON.parse(await page.evaluate(()=>window.__missingIncidentCopy));}
async function waitDisk(page,fn){for(let i=0;i<180;i++){try{const data=await disk(page);if(fn(data)&&!await page.locator('#dftext').evaluate(e=>e.classList.contains('dirty')))return data;}catch{}await page.waitForTimeout(100);}throw Error('Saved state did not reach expected condition: '+await page.locator('#notices').innerText());}
async function writeOpen(page,data,{readOnly=false,write=true}={}){
 if(write)await page.evaluate(async({name,data})=>{const h=await(await navigator.storage.getDirectory()).getFileHandle(name,{create:true}),w=await h.createWritable();await w.write(JSON.stringify(data));await w.close();},{name:FILE,data});
 await nav(page,'settings');await page.locator('#dfopen').click();
 await page.waitForFunction(readOnly=>readOnly?/another tab|read.only/i.test(document.querySelector('#dftext').textContent):document.querySelector('#dftext').textContent.startsWith('Saving to'),readOnly);
}
async function createFixture(page){
 await writeOpen(page,empty());
 const input=async(name,buffer)=>page.locator('#fileinput').setInputFiles({name,mimeType:'application/pdf',buffer});
 await input('test-first-export.pdf',pdf(false));await waitDisk(page,data=>data.falls.length===3);
 const first=await disk(page);assert(first.falls.every(f=>!f.suspect&&!f.voided));
 await input('test-later-export.pdf',pdf(true));
 const data=await waitDisk(page,data=>data.falls.some(f=>f.residentId==='TESTRES02'&&f.suspect));
 assert.equal(data.falls.length,3);assert.equal(data.falls.filter(f=>f.suspect).length,1);assert.equal(data.audit.filter(e=>e.action==='suspect_voided_flagged').length,1);
 assert(data.latestRun.pdf>first.latestRun.pdf);return {first,data};
}
async function panel(page,data,mode){
 const id=data.falls.find(f=>f.residentId===TARGET).recordId;
 await nav(page,'incident-log');await require('./layout-navigation.cjs').mode(page,'incidents');await (await require('./layout-navigation.cjs').onPage(page,'timeframe')).locator('#rangeseg [data-r=all]').click();await page.locator('#logscope [data-s=falls]').click();
 if(mode==='full'){
  // Exercise the existing central navigation command, without exposing or changing app state.
  await page.evaluate(id=>{const b=document.createElement('button');b.dataset.testMissingOpen='';b.dataset.fmsReview='documentation';b.dataset.fmsRecord=id;b.textContent='Open test incident';document.body.appendChild(b);},id);
  await page.locator('[data-test-missing-open]').evaluate(e=>e.click());await page.locator('[data-test-missing-open]').evaluate(e=>e.remove());
  return page.locator('article.open-fall-page[data-record-id="'+id+'"]>.incident-tabs');
 }
 const host=page.locator('.fall-drop[data-record-id="'+id+'"]>.incident-tabs');if(!await host.count())await page.locator('#logbody>.lrow[data-record-id="'+id+'"]').locator('.time').click();return host;
}
async function exercise(page,data,{mode='expanded',action='keepvalid',width=1333,readOnly=false,write=true,screenshotPath,extraIssue=false}={}){
 const checks=[];const check=(name,value)=>{checks.push(name);assert(value,name);};
 await page.setViewportSize({width,height:width===390?664:745});await writeOpen(page,data,{readOnly,write});
 const host=await panel(page,data,mode),tab=host.locator('[data-incident-tab=docs]');
 check('Doc issues is enabled for a missing incident with no other cards',!await tab.isDisabled());check('Missing incident counts exactly once',await tab.innerText()==='Doc issues · '+(extraIssue?2:1));await tab.click();
 const body=host.locator('[data-incident-pane=docs]');check('Prompt is visible',await body.getByText('This incident disappeared from a report. Check it in PCC.',{exact:true}).isVisible());
 check('Expected number of ordinary discrepancy cards',await body.locator('.disc-card').count()===(extraIssue?1:0));
 for(const act of ['void','keepvalid'])check(act+' button visible',await body.locator('[data-act="'+act+'"]').isVisible());
 check('No misleading empty state',await body.locator('.no-pcc-flags').count()===0);
 if(screenshotPath){await tab.scrollIntoViewIfNeeded();await page.screenshot({path:screenshotPath,animations:'disabled'});}
 if(readOnly){
  const beforeDisk=await disk(page),beforeMemory=await memory(page),controlStates=[];
  const unchanged=async name=>{const current=await memory(page);check(name+' keeps exact in-memory store',JSON.stringify(current)===JSON.stringify(beforeMemory));check(name+' keeps exact in-memory audit',JSON.stringify(current.audit)===JSON.stringify(beforeMemory.audit));check(name+' keeps native file and saved audit',JSON.stringify(await disk(page))===JSON.stringify(beforeDisk));};
  let locked=host;
  for(const phase of ['fresh mount','rerender']){
   if(phase==='rerender'){await nav(page,'dashboard');locked=await panel(page,data,mode);await locked.locator('[data-incident-tab=docs]').click();}
   for(const act of ['void','keepvalid']){
    const button=locked.locator('[data-act="'+act+'"]');check(phase+' '+act+' is DOM-disabled',await button.isDisabled());
    await button.scrollIntoViewIfNeeded();const box=await button.boundingBox();assert(box);
    if(width===390)await page.touchscreen.tap(box.x+box.width/2,box.y+box.height/2);else await page.mouse.click(box.x+box.width/2,box.y+box.height/2);
    await unchanged(phase+' '+act+' ordinary activation');
    await button.evaluate(e=>e.dispatchEvent(new MouseEvent('click',{bubbles:true})));
    await unchanged(phase+' '+act+' forced event');
    check(phase+' '+act+' leaves the prompt open',await locked.locator('[data-act=void],[data-act=keepvalid]').count()===2&&await locked.locator('[data-incident-tab=docs]').getAttribute('aria-selected')==='true');
    controlStates.push({phase,action:act,disabled:true,ordinaryProtected:true,forcedProtected:true});
   }
  }
  await page.reload();await writeOpen(page,data,{readOnly:true,write:false});locked=await panel(page,data,mode);await locked.locator('[data-incident-tab=docs]').click();
  for(const act of ['void','keepvalid'])check('Native reload and reopen '+act+' stays disabled',await locked.locator('[data-act="'+act+'"]').isDisabled());
  await unchanged('Native reload and reopen');
  return {checks,controlStates,readOnlyMemoryGuardPassed:true,readOnlyAuditGuardPassed:true,nativeFileProtected:true};
 }
 const before=await disk(page),id=data.falls.find(f=>f.residentId===TARGET).recordId;
 const button=body.locator('[data-act="'+action+'"]');if(width===390)await button.tap();else await button.click();
 const saved=await waitDisk(page,data=>!data.falls.find(f=>f.residentId==='TESTRES02').suspect),fall=saved.falls.find(f=>f.recordId===id),event=action==='void'?'fall_voided':'fall_kept_valid';
 check('Only one exact resolution audit event',JSON.stringify(saved.audit)===JSON.stringify(before.audit.concat([{at:NOW,by:'Test User',fallId:id,taskId:null,action:event,extra:null}])));
 check('Resolution leaves original incidents in the saved file',saved.falls.length===data.falls.length);check('Suspect is cleared',!fall.suspect);
 if(action==='void')check('Voided decision has original Test User and timestamp',fall.voided?.by==='Test User'&&fall.voided?.at===NOW);else check('Keep valid decision has original Test User and timestamp',fall.keepConfirmedBy==='Test User'&&fall.keepConfirmedAt===NOW);
 const expected=structuredClone(before.falls);const changed=expected.find(f=>f.recordId===id);delete changed.suspect;if(action==='void')changed.voided={by:'Test User',at:NOW};else{changed.keepConfirmedAt=NOW;changed.keepConfirmedBy='Test User';}check('Every saved incident field is exact except the requested resolution',JSON.stringify(saved.falls)===JSON.stringify(expected));
 check('Original source fields unchanged',JSON.stringify(Object.fromEntries(['resident','residentId','dateTime','section','narrative','injuryNoted'].map(k=>[k,fall[k]])))===JSON.stringify(Object.fromEntries(['resident','residentId','dateTime','section','narrative','injuryNoted'].map(k=>[k,before.falls.find(f=>f.recordId===id)[k]]))));
 check('Resolution prompt removed after action',await page.locator('[data-act=void],[data-act=keepvalid]').count()===0);
 if(action==='keepvalid')check('No other issues disables the resolved tab',await host.locator('[data-incident-tab=docs]').isDisabled());
 await writeOpen(page,saved,{write:false});check('Native reopen preserves exact resolved record',JSON.stringify((await disk(page)).falls.find(f=>f.recordId===id))===JSON.stringify(fall));
 return {checks,saved};
}
module.exports={FILE,NOW,TARGET,pdf,empty,install,nav,disk,memory,writeOpen,createFixture,panel,exercise};
