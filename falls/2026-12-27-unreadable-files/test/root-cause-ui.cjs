'use strict';
// Copy to canonical test/root-cause-ui.cjs after applying apply_ui.py.
// Reads the built customer/development artifact through the established helper.
const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),vm=require('node:vm');
const {chromium}=require('playwright'),build=require('./build-source.cjs');
const expectedValues=['Infection','New or worse confusion','Dehydration','Poor sleep','Pain','New or changed medications','Low blood pressure or dizziness on standing','Recent hospitalization'];
const expectedQuotes=[
 'Older adults who have had a hospital stay are more likely to experience a fall in the first month after discharge compared to those who have not been hospitalized.',
 'In one study, 1 in 5 residents of long-term care (LTC) communities were found to have had a fall within 30 days of admission.'
];
const expectedCites=['CDC STEADI, Inpatient Care','PALTmed falls guideline, 2025'];
const expectedUrls=['https://www.cdc.gov/steadi/inpatient-care.html','https://doi.org/10.1016/j.jamda.2025.106033'];
const models={};vm.runInNewContext(build.scripts[0],models);
assert.equal(models.ClinicalData.ruleOut.length,8);
assert.equal(models.ClinicalData.ruleOut[7],'Recent hospitalization');
const source=models.ClinicalData.sources.filter(e=>e.group==='Rule out'&&e.line==='Recent hospitalization');
assert.equal(source.length,1);
assert.deepEqual(Array.from(source[0].blocks,b=>b.basis),['Best practice','Best practice']);
assert.deepEqual(Array.from(source[0].blocks,b=>b.quotes[0].q),expectedQuotes);
assert.deepEqual(Array.from(source[0].blocks,b=>b.cite),expectedCites);
assert.deepEqual(Array.from(source[0].blocks,b=>b.url),expectedUrls);
const sourceIndex=models.ClinicalData.sources.indexOf(source[0]);
assert.equal(models.ClinicalData.sources[sourceIndex-1].line,expectedValues[6]);
assert.equal(models.ClinicalData.sources[sourceIndex+1].group,'Patterns');

const longName='Recent change in Medications/New Medications';
const genericFall=(n,date)=>({recordId:'synthetic-ui-'+n,resident:'Resident 1',residentId:'SYN1',dateTime:date,dateRaw:'11/14/26',timeRaw:'5:45 AM',typeCode:'unwitnessed_fall',section:'Unwitnessed Fall',context:false,witnessedCol:false,unit:'Unit A',roomCode:'Room 1',location:'Resident room',injuryNoted:['Bruise'],sentToHosp:false,reportStatus:'closed',narrative:{desc:'Synthetic incident for layout verification.',env:'Poor lighting',phys:longName,sit:'Ambulating without assist'},tasks:[],dq:[]});
const data={format:'lodestone.falls',version:1,building:'community',tracking:'on',liveSince:'2026-01-01T00:00:00',audit:[],excelData:{},falls:[genericFall(1,'2026-11-14T05:45:00'),genericFall(2,'2026-10-20T05:45:00')],reportCoverage:[{s:Date.parse('2026-01-01T00:00:00'),e:Date.parse('2026-11-21T23:59:59'),runDate:'11/21/2026'}]};
const preview=process.env.FALLS_PREVIEW_DIR&&path.resolve(process.env.FALLS_PREVIEW_DIR);
if(preview)fs.mkdirSync(preview,{recursive:true});

(async()=>{
 const browser=await chromium.launch({channel:process.env.FALLS_TEST_BROWSER||(process.platform==='win32'?'msedge':'chromium')});
 try{
  const context=await browser.newContext({timezoneId:'America/New_York',viewport:{width:1333,height:745}}),origin='http://127.0.0.1:4329';
  await context.setOffline(true);
  await context.route(origin+'/**',r=>r.fulfill({contentType:'text/html',body:build.html}));
  const p=await context.newPage(),errors=[];p.setDefaultTimeout(15000);p.on('pageerror',e=>errors.push(e.message));p.on('dialog',d=>d.accept('Reviewer'));
  await p.clock.setFixedTime(new Date('2026-11-21T17:00:00Z'));
  await p.goto(origin+'/app.html?b=community');
  const nav=page=>p.locator('[data-fms-page="'+page+'"]').filter({visible:true}).first().click();
  const checkHelp=async (trigger,name)=>{
   assert.equal(await trigger.count(),1,name+' has one recommended-values heading');
   const tooltip=trigger.locator(':scope > .fms-hover-text');
   assert(await tooltip.isHidden(),name+' is closed initially');
   assert.equal(await trigger.evaluate(e=>getComputedStyle(e).textDecorationStyle),'dotted');
   await trigger.hover();assert(await tooltip.isVisible(),name+' opens on hover');
   assert.match(await tooltip.innerText(),/^Recommended to add to PCC as predisposing factors:/);
   assert.deepEqual(await tooltip.locator('.pcc-factor-value').allTextContents(),expectedValues);
   await p.mouse.move(0,0);await trigger.focus();assert(await tooltip.isVisible(),name+' opens with keyboard focus');
   const rect=await tooltip.boundingBox();assert(rect.x>=-1&&rect.x+rect.width<=await p.evaluate(()=>innerWidth)+1,name+' tooltip fits viewport');
   if(preview)await p.screenshot({path:path.join(preview,name+'.png')});
   await trigger.evaluate(e=>e.blur());await p.mouse.move(0,0);
  };
  // Both report-step renderers, including the first-visit Every setting list.
  await p.locator('#fms-start details').first().evaluate(e=>e.open=true);
  await checkHelp(p.locator('#fms-start .pcc-factor-help'),'how-to-start-step5');
  await nav('report-instructions');
  await checkHelp(p.locator('#fms-instruction-body .pcc-factor-help'),'report-instructions-step5');
  const recent=p.locator('#fms-sources [data-source-group="Rule out"] .source-row').filter({has:p.locator('.source-line').getByText('Recent hospitalization',{exact:true})});
  assert.equal(await recent.count(),1);
  assert.deepEqual(await recent.locator('.source-basis').allTextContents(),['Best practice','Best practice']);
  assert.deepEqual(await recent.locator('.source-quote').allTextContents(),expectedQuotes.map(q=>'“'+q+'”'));
  assert.deepEqual(await recent.locator('.source-cite a').allTextContents(),expectedCites);
  assert.deepEqual(await recent.locator('.source-cite a').evaluateAll(es=>es.map(e=>e.getAttribute('href'))),expectedUrls);
  await p.setViewportSize({width:390,height:745});
  await checkHelp(p.locator('#fms-instruction-body .pcc-factor-help'),'report-instructions-step5-mobile');
  await nav('dashboard');await p.locator('#fms-start details').first().evaluate(e=>e.open=true);
  await checkHelp(p.locator('#fms-start .pcc-factor-help'),'how-to-start-step5-mobile');

  // Load fictional records through the actual saved-file path, so dimensions,
  // period comparisons and bar widths are the production renderer's output.
  await p.locator('#fileinput').setInputFiles({name:'lodestone-commons-ui.json',mimeType:'application/json',buffer:Buffer.from(JSON.stringify(data))});
  await p.waitForFunction(()=>document.querySelector('#dftext').textContent.includes('lodestone-commons-ui.json'));
  await p.waitForFunction(()=>!document.querySelector('#fms-report-status').textContent.startsWith('Reading'));
  const dimensions=await (await require('./layout-navigation.cjs').onPage(p,'patterns')).locator('#bdsel option').evaluateAll(es=>es.map(e=>e.value));assert(dimensions.length>8);
  async function checkRows(label){
   const rows=await (await require('./layout-navigation.cjs').onPage(p,'patterns')).locator('#bdbody .bdrow:not(.bdhead)').evaluateAll(es=>es.map(e=>{
    const r=e.getBoundingClientRect(),lab=e.querySelector('.bdlab'),s=getComputedStyle(lab),bar=e.querySelector('.bdbar'),num=e.querySelector('.num');
    const measure=x=>{const b=x.getBoundingClientRect();return {x:b.x,y:b.y,width:b.width,height:b.height,center:b.y+b.height/2};};
    return {text:lab.textContent,title:lab.title,whiteSpace:s.whiteSpace,overflow:s.overflow,textOverflow:s.textOverflow,lineHeight:parseFloat(s.lineHeight),label:measure(lab),row:measure(e),bar:bar&&getComputedStyle(bar).display!=='none'&&bar.getBoundingClientRect().width>0?measure(bar):null,num:measure(num)};
   }));
   for(const r of rows){
    assert.equal(r.title,r.text,label+' retains full title');assert.equal(r.whiteSpace,'normal',label+' wraps');assert.notEqual(r.textOverflow,'ellipsis',label+' avoids ellipsis');assert.notEqual(r.overflow,'hidden',label+' is not clipped');
    assert(r.label.y>=r.row.y-1&&r.label.y+r.label.height<=r.row.y+r.row.height+1,label+' label stays in its row');
    assert(Math.abs(r.num.center-(r.row.y+r.row.height/2))<=2,label+' number centers with row');
    if(r.bar)assert(r.bar.y>=r.row.y-1&&r.bar.y+r.bar.height<=r.row.y+r.row.height+1,label+' bar stays in its row');
   }
   assert(await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1),label+' page fits viewport');return rows;
  }
  // All dimensions share wrapping in normal and comparison rows, desktop and phone.
  // The 889px viewport also checks the CSS layout available at 150% browser zoom
  // on a 1333px-wide screen; a separate real Edge zoom check is still required.
  for(const width of [1333,889,390]){
   await p.setViewportSize({width,height:width===889?497:745});
   for(const range of ['all','30']){
    await p.locator('[data-sec="bd"] [data-sec-r="'+range+'"]').click();
    for(const dimension of dimensions){await (await require('./layout-navigation.cjs').onPage(p,'patterns')).locator('#bdsel').selectOption(dimension);await checkRows(width+' '+range+' '+dimension);}
   }
   await (await require('./layout-navigation.cjs').onPage(p,'patterns')).locator('[data-sec="bd"] [data-sec-r="all"]').click();await (await require('./layout-navigation.cjs').onPage(p,'patterns')).locator('#bdsel').selectOption('phys');
   const rows=await checkRows(width+' long physiological value'),row=rows.find(r=>r.text===longName);assert(row,'physiological label remains complete');
   assert(row.label.height>20,'long physiological value occupies more than one line at '+width);
   if(width===889)assert(Math.abs(row.label.height/row.lineHeight-2)<0.05,'long physiological value takes exactly two lines in the target CSS layout');
   if(preview){await (await require('./layout-navigation.cjs').onPage(p,'patterns')).locator('#bdbody').scrollIntoViewIfNeeded();await p.screenshot({path:path.join(preview,'incidents-by-phys-'+width+'.png')});}
  }
  const demo=await context.newPage();demo.setDefaultTimeout(15000);demo.on('pageerror',e=>errors.push(e.message));
  await demo.goto(origin+'/app.html?b=community&sample=1');
  await demo.waitForFunction(()=>document.body.dataset.fmsSample==='true'&&document.querySelectorAll('#logbody .lrow').length>0);
  await require('./open-page.cjs').openPage(demo,'Test, Resident 24');
  await demo.locator('.open-fall-page [data-incident-tab="followup"]').click();
  const ruleOut=demo.locator('.open-fall-page .rule-out-help');assert.equal(await ruleOut.count(),1);
  await require('./followup-disclosures.cjs')(demo.locator('.open-fall-page.incident-tabs'));await ruleOut.hover();assert(await ruleOut.locator('.fms-hover-text').isVisible());
  assert.deepEqual(await ruleOut.locator('.fms-hover-text > div').allTextContents(),Array.from(models.ClinicalData.ruleOut));
  await demo.close();
  assert.deepEqual(errors,[]);
  console.log('PASS: eighth Rule out and exact two Sources blocks; step5 recommended-values hover/focus in both renderers at desktop/phone widths; all '+dimensions.length+' Incidents by dimensions wrap with full titles and aligned row counts/bars in normal/comparison views at 1333, 889 and 390px ('+build.relative+').');
 }finally{await browser.close();}
})().catch(e=>{console.error(e.stack);process.exitCode=1;});
