const clickSaved=require('./saved-controls.cjs');
const assert=require('node:assert/strict'), fs=require('node:fs'), path=require('node:path');
const {pathToFileURL}=require('node:url');
const {chromium}=require('playwright');
const root=path.resolve(__dirname,'..');
// Fictional, generated PDF exercises the real PDF.js decoder and column parser.
function report({run='3:00 PM', narrative='History of hip fracture in 2019. No injury from this fall.', count=1, injury='Select One'}={}) {
 const text=[];
 const item=(x,y,value)=>text.push(`BT /F1 10 Tf 1 0 0 1 ${x} ${y} Tm (${value.replace(/[()\\]/g,'\\$&')}) Tj ET`);
 item(30,780,'Date:');item(100,780,'October 23, 2026');item(500,780,'Lodestone Commons');
 item(30,760,'Time:');item(100,760,run);item(500,760,'Incidents By Incident Type');
 item(30,740,'Resident Status: Both  Unit: All  Floor: All');
 item(30,725,'Incident Status: Closed + In Progress');item(30,710,'Date Range: 10/01/2026 - 10/23/2026');
 const heads=['Resident Name','Admission','Date and Time','Immediate','Location','Witnessed','Room','Sent','Injury'];
 const xs=[30,200,320,450,580,700,800,900,1000];heads.forEach((h,i)=>item(xs[i],670,h));
 item(30,640,'Witnessed Fall Incidents');
 const values=['Resident 1 (SYN1)','10/01/2026','10/23/26 2:30 PM','Assessed','Room','Y','Unit A Room 1','N',injury];
 values.forEach((v,i)=>item(xs[i],610,v));
 item(30,580,'Nursing Description: '+narrative);item(30,560,'Notes: Synthetic report only.');
 item(30,540,'Predisposing Environmental Factors: Unknown');
 item(30,520,'Predisposing Physiological Factors: Unknown');
 item(30,500,'Predisposing Situation Factors: Unknown');
 item(30,470,`Total for 'Witnessed Fall' Incidents : ${count}`);
 let body='%PDF-1.4\n';const content=text.join('\n');
 const objects=['<< /Type /Catalog /Pages 2 0 R >>','<< /Type /Pages /Kids [3 0 R] /Count 1 >>','<< /Type /Page /Parent 2 0 R /MediaBox [0 0 1200 820] /Resources << /Font << /F1 4 0 R >> >> /Contents 5 0 R >>','<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>',`<< /Length ${Buffer.byteLength(content)} >>\nstream\n${content}\nendstream`];
 const offsets=[0];objects.forEach((o,i)=>{offsets.push(Buffer.byteLength(body));body+=`${i+1} 0 obj\n${o}\nendobj\n`;});
 const pos=Buffer.byteLength(body);body+='xref\n0 6\n0000000000 65535 f \n'+offsets.slice(1).map(n=>String(n).padStart(10,'0')+' 00000 n \n').join('')+`trailer\n<< /Size 6 /Root 1 0 R >>\nstartxref\n${pos}\n%%EOF`;
 return Buffer.from(body);
}
async function until(page,fn){for(let i=0;i<200;i++){if(await page.evaluate(fn))return;await page.waitForTimeout(100);}throw Error('Import wait timed out: '+await page.locator('#notices').innerText());}
(async()=>{
 const browser=await chromium.launch();
 try {
  const ctx=await browser.newContext({timezoneId:'America/New_York'});await ctx.setOffline(true);
  const page=await ctx.newPage(), errors=[], network=[];
 await require('./initial-save-prompt.cjs')(page);
  page.on('pageerror',e=>errors.push(e.message));page.on('request',r=>{if(/^https?:/.test(r.url()))network.push(r.url());});page.on('dialog',d=>d.accept('Reviewer'));
  await page.clock.install({time:new Date('2026-10-23T20:00:00Z')});
  await page.addInitScript(()=>{const original=URL.createObjectURL;URL.createObjectURL=function(blob){if(blob.type==='application/json')window.__json=blob.text();return original.call(URL,blob);};});
  await page.goto(pathToFileURL(path.join(root,require('./build-source.cjs').relative)).href+'?b=community');
  const input=async(name,buffer,type)=>page.locator('#fileinput').setInputFiles({name,mimeType:type,buffer});
  const snapshot=async()=>{await clickSaved.copy(page);return JSON.parse(await page.evaluate(()=>window.__json));};
  await input('tracking-on.json',Buffer.from(JSON.stringify({format:'lodestone.falls',version:1,building:'community',tracking:'on',liveSince:'2020-01-01',falls:[],audit:[],excelData:{}})),'application/json');
  await page.waitForFunction(()=>document.querySelector('#dftext').textContent.includes('tracking-on.json')&&!document.querySelector('#fms-report-status').textContent.startsWith('Reading'));
  await input('synthetic-incident.pdf',report(),'application/pdf');
  await until(page,()=>document.querySelectorAll('#logbody .lrow').length===1);
  assert(await page.locator('#filestatus').isVisible(),'batch result is shown once when the import finishes');
  assert.match(await page.locator('#importdetails').innerText(),/Oct 23.*1 of 1 matched/);
  await page.locator('#importdetails').click();assert(await page.locator('#imppanel').isVisible());await page.locator('#imppanel [data-imp-close]').first().click();
  await page.locator('.fms-tabs [data-fms-page=incident-log]').click();
  assert(await page.locator('#filestatus').isHidden(),'navigation removes the finished import banner');assert(await page.locator('#importdetails').isVisible(),'compact import details remain available in the footer');
  let saved=await snapshot();assert.equal(saved.falls.length,1);assert.equal(saved.falls[0].dateTime,'2026-10-23T14:30:00');assert.equal(saved.falls[0].severity,'unknown');
  await page.locator('#logbody .lrow').first().click();
  await page.locator('#logbody .fall-drop [data-incident-tab=followup]').click();
  const checklist=page.locator('#logbody .mini-follow'),expectedTasks=saved.falls[0].tasks.filter(t=>t.key!=='neuro_uploaded');
  const countLabels=await checklist.locator('.followup-count').allTextContents();assert(countLabels.every(v=>v===countLabels[0]),'the header and checklist verification counts agree');assert.match(await checklist.locator('.followup-count').filter({visible:true}).innerText(),new RegExp('of '+(expectedTasks.filter(t=>!['followup_72h','post_fall_assessment'].includes(t.key)).length+(expectedTasks.some(t=>['followup_72h','post_fall_assessment'].includes(t.key))?1:0))+' verified'));
  await checklist.locator('.followup-checks [data-followup-assessment-toggle]').click();
  for(const t of expectedTasks){const control=t.key==='falls_review'?checklist.locator('[data-falls-review]'):t.key==='rca'?checklist.locator('.followup-rca [data-act=rca_open], .bt-pcc-rca [data-task="'+t.taskId+'"]').first():checklist.locator('[data-task="'+t.taskId+'"]').first();assert(await control.isVisible(),'follow-up rendered: '+t.key);}
  assert(await checklist.locator('.fall-panel-body').evaluate(el=>el.scrollHeight<=el.clientHeight+1),'the full checklist uses page scrolling instead of a clipped inner panel');
  assert.equal(await page.locator('#logbody [data-act=issue_dismiss]').count(),0);
  await page.locator('#logbody [data-act=confirm][data-task=md_notified]').click();
  await require('./followup-disclosures.cjs')(checklist);
  const reviewToggle=checklist.locator('[data-followup-review-toggle]');if(await reviewToggle.count()&&await reviewToggle.getAttribute('aria-expanded')!=='true')await reviewToggle.click();await page.locator('#logbody [data-act=review_open_change]').click();
  await page.locator('#logbody [data-review-new]').fill('Synthetic optional review detail');await page.locator('#logbody [data-review-reason]').selectOption({index:1});
  await page.locator('#logbody [data-act=review_not_fit]').click();
  const prior=await snapshot();assert.equal(prior.falls[0].tasks.find(t=>t.key==='md_notified').confirmedBy,'Reviewer');
  const reviewEntry=prior.falls[0].fallsReviewHistory.at(-1);assert.equal(reviewEntry.answer,'not_fit');assert.equal(reviewEntry.changedTo,'Synthetic optional review detail');assert.notEqual(reviewEntry.updatedVerified,true);
  saved=await snapshot();const confirmed=saved.falls[0].tasks.find(t=>t.status==='confirmed');assert(confirmed);
  await require('./open-page.cjs').backToList(page);await page.locator('.fms-tabs [data-fms-page=dashboard]').click();await (await require('./layout-navigation.cjs').onPage(page,'dashboard')).locator('#boarddownload').click();await (await require('./layout-navigation.cjs').onPage(page,'dashboard')).locator('#boardxlsx').click();await until(page,()=>!!window.XLSX);
  async function workbook(run,status,stamp='10/23/2026 2:30 PM') {
   return Buffer.from(await page.evaluate(({run,status,stamp})=>{
    const wb=XLSX.utils.book_new();XLSX.utils.book_append_sheet(wb,XLSX.utils.aoa_to_sheet([
     ['Lodestone Commons','Date: October 23, 2026'],['Time: '+run],
     ['Incident #','Incident Status','Incident Type','Resident Name','Resident ID','Incident Date/Time'],
     ['42',status,'Witnessed Fall','Resident 1','SYN1',stamp]
    ]),'Synthetic');return Array.from(new Uint8Array(XLSX.write(wb,{type:'array',bookType:'xlsx'})));
   },{run,status,stamp}));
  }
  await input('synthetic.xlsx',await workbook('3:05 PM','Closed'),'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
  await until(page,()=>document.querySelector('#fsttext').textContent==='0 incidents added.' && !document.querySelector('#fms-report-status').textContent.startsWith('Reading'));
  saved=await snapshot();assert.equal(saved.falls.length,1,'afternoon Excel must reconcile, not duplicate');assert.equal(saved.falls[0].incidentNumber,'42');assert.equal(saved.falls[0].reportStatus,'closed');assert.deepEqual(saved.falls[0].fallsReviewHistory.at(-1),reviewEntry,'Excel reimport preserves the recorded No and its optional intervention detail');assert(saved.falls[0].tasks.some(t=>t.taskId===confirmed.taskId&&t.status==='confirmed'));
  await input('older.xlsx',await workbook('2:55 PM','In Progress'),'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
  await until(page,()=>document.querySelector('#notices').textContent.includes('Older report'));
  saved=await snapshot();assert.equal(saved.falls[0].reportStatus,'closed','older same-day workbook cannot reopen');
  await input('bad-time.xlsx',await workbook('3:10 PM','In Progress','02/30/2026 2:30 PM'),'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
  await until(page,()=>document.querySelector('#notices').textContent.includes('Import stopped'));
  const afterBad=await snapshot();assert.deepEqual(afterBad,saved,'invalid timestamp import keeps working state');
  await input('reimport.pdf',report(),'application/pdf');await until(page,()=>document.querySelector('#fsttext').textContent==='0 incidents added.' && !document.querySelector('#fms-report-status').textContent.startsWith('Reading'));
  saved=await snapshot();assert.equal(saved.falls.length,1);assert.deepEqual(saved.falls[0].fallsReviewHistory.at(-1),reviewEntry,'PDF reimport preserves the recorded No and its optional intervention detail');assert(saved.falls[0].tasks.some(t=>t.taskId===confirmed.taskId&&t.status==='confirmed'));
  // Restoring a legacy cached major label must use source evidence for display and retain RCA evidence.
  const legacy=JSON.parse(JSON.stringify(saved));legacy.falls[0].severity='major';const legacyRca=legacy.falls[0].tasks.find(t=>t.key==='rca')||{taskId:'rca',key:'rca',label:'Existing RCA'};if(!legacy.falls[0].tasks.includes(legacyRca))legacy.falls[0].tasks.push(legacyRca);Object.assign(legacyRca,{status:'confirmed',confirmedBy:'Reviewer',confirmedAt:'2026-10-23T15:00:00Z'});assert.equal(legacy.falls[0].tasks.filter(t=>t.key==='rca').length,1,'legacy fixture has exactly one RCA and retains existing task evidence');
  await input('legacy.json',Buffer.from(JSON.stringify(legacy)),'application/json');
  await until(page,()=>document.querySelector('#notices').textContent.includes('Major injury changed:'));
  assert(await page.locator('#importdetails').isHidden(),'opening another saved JSON must not reuse the prior file import details');
  assert(await page.locator('#fms-import-empty').isVisible());
  assert.match(await (await require('./layout-navigation.cjs').onPage(page,'dashboard')).locator('#bandFalls').innerText(),/(^|\n)0\s*With major injury/);
  saved=await snapshot();assert(saved.falls[0].tasks.some(t=>t.key==='rca'&&t.status==='confirmed'),'RCA history retained');
  const excelFirst=await workbook('3:05 PM','Closed');
  await page.reload();
  await input('excel-first.xlsx',excelFirst,'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
  await until(page,()=>document.querySelectorAll('#logbody .lrow').length===1);
  await page.locator('.fms-tabs [data-fms-page=incident-log]').click();
  saved=await snapshot();assert.equal(saved.falls[0].excelOnly,true);
  await input('pdf-second.pdf',report({run:'3:10 PM'}),'application/pdf');
  await until(page,()=>!document.querySelector('#fms-report-status').textContent.startsWith('Reading'));
  saved=await snapshot();assert.equal(saved.falls.length,1);assert(!saved.falls[0].excelOnly);assert.equal(saved.falls[0].incidentNumber,'42');
  await input('newer-details.pdf',report({run:'3:15 PM',narrative:'Resident sustained a new hip fracture.',injury:'Fracture'}),'application/pdf');
  await until(page,()=>!document.querySelector('#fms-report-status').textContent.startsWith('Reading')&&[...document.querySelectorAll('#bandFalls .tile.alert')].some(t=>t.textContent.includes('With major injury')));
  saved=await snapshot();assert.equal(saved.falls[0].severity,'major');
  await input('older-details.pdf',report({run:'3:00 PM'}),'application/pdf');
  await until(page,()=>document.querySelector('#notices').textContent.includes('Older report'));
  saved=await snapshot();assert.equal(saved.falls[0].severity,'major');assert.match(saved.falls[0].narrative.desc,/new hip fracture/);
  assert.deepEqual(errors,[]);assert.deepEqual(network,[]);
  console.log('PASS: offline real PDF.js extraction, PDF/Excel both orders, afternoon match without duplicate, confirmation and optional review detail preserved, older PDF/Excel protection, invalid-date unchanged state, repeat import, severity update, legacy severity display and RCA preservation.');
 } finally {await browser.close();}
})().catch(e=>{console.error(e.stack);process.exitCode=1;});
