'use strict';
// Assertion helpers for the shared browser runner. No browser launch or writes.
const assert=require('node:assert/strict');
const responsiveTrend=require('./responsive-trend-checks.cjs');
const oldDate=/\b\d{1,2}\/\d{1,2}\/\d{2}\b/;
async function noLegacyDates(page,label){assert.doesNotMatch(await page.locator('body').innerText(),oldDate,label+' has no visible M/D/YY dates');}
async function checkPage(page,view,{mobile=false}={}){
 const key=String(view).toLowerCase();await noLegacyDates(page,key);let responsive=null;
 if(key.includes('incident')){
  const row=page.locator('#logbody > .lrow[data-record-id="TESTRES24|2026-11-14T05:45:00|unwitnessed_fall"]');
  if(await row.count()&&await row.isVisible()){
   assert.equal(await row.locator('.ldate').innerText(),'Sat, Nov 14');
   assert.match(await row.locator('.time').innerText(),/^Sat, Nov 14\s*\n5:45 AM$/,'incident time stays on its second line');
  }
 }
 if(key.includes('pattern')){
  const svg=page.locator('#trendchart svg');assert.equal(await svg.count(),1);
  const chart=await svg.evaluate(el=>({texts:[...el.querySelectorAll('text')].map(t=>({text:t.textContent.trim(),anchor:t.getAttribute('text-anchor'),size:parseFloat(getComputedStyle(t).fontSize)})),median:el.querySelectorAll('[data-trend-median-label],[stroke-dasharray]').length}));
  const ticks=chart.texts.filter(t=>t.anchor==='end'&&/^\d+$/.test(t.text)).map(t=>Number(t.text));
  assert.deepEqual(ticks,[0,1,2],'sample30-day chart uses the0–2 scale');assert.equal(chart.median,0,'zero-median line and label are absent');assert(chart.texts.some(t=>t.text==='Oct 16'),'axis uses month names');assert(chart.texts.every(t=>t.size>=11),'all visible chart labels are at least11px');
  responsive={paint:await responsiveTrend.checkPaint(page),resize:await responsiveTrend.checkResize(page,{mobile})};
 }
 return {view,mobile,dateStyle:true,...(responsive?{responsive}: {})};
}
async function checkOpenState(page,state,{mobile=false}={}){
 await noLegacyDates(page,state);
 const host=page.locator('.open-fall-page,.fall-drop').filter({visible:true}).first();
 if(await host.count()){
  const id=await host.getAttribute('data-record-id');
  if(id?.startsWith('TESTRES24|')){
   const facts=host.locator('.fall-facts');if(await facts.count()&&await facts.isVisible())assert.match(await facts.innerText(),/Admitted to facility\s+Aug 3, 2023/i,'old-year admission date stays explicit');
  }
  if(id?.startsWith('TESTRES14|2026-11-10')){
   const trail=host.locator('.fall-history');if(await trail.count()&&await trail.isVisible())assert.match(await trail.innerText(),/Nov 10, 6:50 PM/,'audit detail uses the shared date/time punctuation');
  }
 }
 return {state,mobile,dateStyle:true};
}
async function checkQapi(page,{mobile=false}={}){
 const q=page.locator('#qapi');assert.equal(await q.count(),1);const text=await q.innerText();assert.doesNotMatch(text,oldDate,'QAPI uses the shared date style');
 const labels=await q.evaluate(root=>{const block=[...root.querySelectorAll('.qpat')].find(el=>el.querySelector('.qph')?.textContent.trim()==='Time of day');return block?[...block.querySelectorAll('tbody tr')].map(row=>row.cells[0]?.textContent.trim()||''):null;});
 assert(labels&&labels.length,'QAPI Time of day section has rows');
 assert(labels.every(label=>!/(?:Overnight|Morning|Afternoon|Evening)/.test(label)),'time-of-day groups share no shift names');
 assert(labels.some(label=>/^(?:12|6):00 (?:AM|PM) to (?:12|6):00 (?:AM|PM)$/.test(label)),'QAPI group names are the hour ranges');
 return {mobile,timeOfDayLabels:labels,dateStyle:true};
}
async function checkSampleDateExamples(page,{mobile=false}={}){
 const nav=async view=>page.locator('[data-fms-page="'+view+'"]').filter({visible:true}).first().click();
 await nav('incident-log');
 const open=async id=>{const back=page.locator('[data-fall-back]').filter({visible:true});if(await back.count())await back.first().click();const row=page.locator('#logbody > .lrow[data-record-id="'+id+'"]'),toggle=row.locator('[data-incident-toggle]');if(await toggle.getAttribute('aria-expanded')!=='true')await toggle.click();return page.locator('.fall-drop[data-record-id="'+id+'"],.open-fall-page[data-record-id="'+id+'"]').filter({visible:true}).first();};
 const first=await open('TESTRES24|2026-11-14T05:45:00|unwitnessed_fall');await first.locator('[data-incident-tab=report]').click();assert.match(await first.locator('.fall-facts').innerText(),/Aug 3, 2023/);await checkOpenState(page,'incident24 report',{mobile});
 const oldRow=page.locator('#logbody > .lrow[data-record-id="TESTRES24|2026-11-14T05:45:00|unwitnessed_fall"]');if(await oldRow.isVisible())await oldRow.locator('[data-incident-toggle]').click();
 const second=await open('TESTRES14|2026-11-10T18:50:00|unwitnessed_fall');await second.locator('[data-incident-tab=report]').click();const history=second.locator('.fall-history');assert.equal(await history.count(),1,'specific sample incident exposes its audit trail');await history.evaluate(el=>el.open=true);assert(await history.isVisible(),'audit trail is visible in the report tab');assert.match(await history.innerText(),/Nov 10, 6:50 PM/);
 await noLegacyDates(page,'explicit sample date examples');const secondToggle=page.locator('#logbody > .lrow[data-record-id="TESTRES14|2026-11-10T18:50:00|unwitnessed_fall"] [data-incident-toggle]');if(await secondToggle.count()&&await secondToggle.getAttribute('aria-expanded')==='true')await secondToggle.click();await nav('dashboard');return{mobile,admission:'Aug 3, 2023',audit:'Nov 10, 6:50 PM'};
}
module.exports={checkPage,checkOpenState,checkQapi,checkSampleDateExamples};
