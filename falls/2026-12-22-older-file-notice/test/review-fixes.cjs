const clickSaved=require('./saved-controls.cjs');
const assert = require('node:assert/strict'), fs = require('node:fs');
const {pathToFileURL} = require('node:url'), {chromium} = require('playwright');
const build = require('./build-source.cjs');
const fixture = JSON.parse(fs.readFileSync(require('node:path').join(__dirname, 'fixtures/design/lodestone-commons-synthetic.json')));
const copy = x => JSON.parse(JSON.stringify(x));

(async () => {
  const browser = await chromium.launch();
  try {
    const context = await browser.newContext({timezoneId:'America/New_York', viewport:{width:1280,height:950}});
    await context.setOffline(true);
    await context.addInitScript(() => {
      const create = URL.createObjectURL;
      URL.createObjectURL = function(blob) {
        if(blob.type==='application/json') window.__saved=blob.text();
        if(/spreadsheet|octet-stream/.test(blob.type)) window.__xlsx=blob.arrayBuffer();
        return create.call(URL,blob);
      };
    });
    const p = await context.newPage(), errors=[], requests=[];
    p.on('pageerror', e=>errors.push(e.message));
    p.on('request', r=>{if(/^https?:/.test(r.url()))requests.push(r.url());});
    p.on('dialog', d=>d.accept('Reviewer'));
    await p.clock.setFixedTime(new Date('2026-11-02T16:00:00Z'));
    await require('./fixture-facility-confirmation.cjs')(p);
    await p.goto(pathToFileURL(build.file).href+'?b=community');
    const nav = async name=>p.locator(`[data-fms-page="${name}"]`).filter({visible:true}).first().click();
    const load = async data=>{
      await p.locator('#fileinput').setInputFiles({name:'lodestone-commons.json',mimeType:'application/json',buffer:Buffer.from(JSON.stringify(data))});
      await p.waitForFunction(()=>!document.querySelector('#fms-report-status').textContent.startsWith('Reading'));
    };
    const snapshot = async()=>{await clickSaved.copy(p);return JSON.parse(await p.evaluate(()=>__saved));};
    assert(await p.locator('#fms-start').isVisible(), 'instructions return on the blank Dashboard');
    assert.equal(await p.locator('.fms-footer-line .fms-foot-cell').filter({visible:true}).count(),1,'blank startup keeps only the contact footer');
    assert(await p.locator('#fms-analytics-card').isHidden(), 'no false zero metrics before reports');
    assert(await p.locator('#wsrow').isHidden(), 'no empty report exports before loading reports');
    assert.match(await p.locator('#fms-start').innerText(), /Leave the date range on All for both\./);
    for(const heading of ['Run the PDF','Run the Excel','Add both'])assert.match(await p.locator('#fms-start').innerText(),new RegExp(heading));
    await p.locator('[data-fms-page=report-instructions]').filter({visible:true}).first().click();
    assert(await p.locator('#fms-report-instructions').isVisible());
    await nav('dashboard');assert(await p.locator('#fms-start').isVisible());
    assert(await p.locator('#fms-file-controls').isHidden(),'untouched startup has only the support footer');
    assert(await p.locator('#fms-report-status').isHidden(),'no redundant not-loaded status');
    assert.equal(await p.locator('.fms-import-actions [data-fms-proxy=dfopen]').count(),0,'no duplicate manual opener in the header');
    assert(await p.locator('#dfopen').isHidden());
    assert.equal(await p.locator('#fms-start button').count(),0,'startup instructions use the header actions');
    await p.locator('#fms-start details').first().locator('summary').click();
    assert(await p.locator('#fms-start .fs-steps').first().isVisible(),'complete report settings still expand');
    await p.locator('#fms-start details').first().locator('summary').click();
    await p.evaluate(()=>{window.__pickers=[];window.showOpenFilePicker=async options=>{__pickers.push(options);throw new DOMException('Cancelled','AbortError');};});
    await nav('settings');await p.locator('#dfopen').click();
    await p.waitForFunction(()=>__pickers.length===1);
    assert.equal(await p.evaluate(()=>__pickers[0].multiple),false,'Settings Open saved falls uses the saved-file picker');
    await nav('dashboard');assert(await p.locator('#fms-file-controls').isHidden(),'cancelled picker keeps startup clean');
    await p.evaluate(()=>{window.__reportInputClicks=0;document.querySelector('#fileinput').addEventListener('click',e=>{__reportInputClicks++;e.preventDefault();},{once:true});});
    await p.locator('.fms-import-actions [data-fms-import]').click();
    await p.waitForFunction(()=>__reportInputClicks===1);
    assert.equal(await p.locator('#fileinput').getAttribute('multiple'),'','header Add reports accepts both files without retaining report handles');assert.equal(await p.evaluate(()=>__pickers.length),1);
    await nav('settings');
    assert(await p.locator('#datafile').isVisible(),'saving settings remain available before importing reports');
    await p.locator('[data-set-docflags=off]').click();await nav('dashboard');
    await require('./save-settings.cjs')(p);assert.match(await p.locator('#fms-save-status').innerText(),/Settings saved in browser/);
    assert(await p.locator('#fms-save-status[data-save-state=unsaved]').isHidden(),'settings-only edits save in the browser without a falls-file warning');
    await p.reload();
    const empty={format:'lodestone.falls',version:1,building:'community',falls:[],audit:[],excelData:{},tracking:'off'};
    await load(empty);assert(await p.locator('#fms-start').isVisible(),'settings alone are not an imported report');
    assert(await p.locator('#fms-saved-details > summary').isVisible(),'opening even an empty saved file restores the Saved control');
    // A rejected file must not turn the blank dashboard into a zero-results dashboard.
    await p.locator('#fileinput').setInputFiles({name:'invalid.json',mimeType:'application/json',buffer:Buffer.from('{')});
    await p.waitForFunction(()=>document.querySelector('#notices').textContent.length>0);
    assert(await p.locator('#fms-start').isVisible());
    await p.locator('#fileinput').setInputFiles({name:'empty-report.pdf',mimeType:'application/pdf',buffer:require('./synthetic-report.cjs')({empty:true})});
    await p.waitForFunction(()=>!document.querySelector('#fms-report-status').textContent.startsWith('Reading'));
    assert(await p.locator('#fms-start').isHidden(),'a real verified empty report shows zero results');assert(await p.locator('#fms-analytics-card').isVisible());
    assert.match(await (await require('./layout-navigation.cjs').onPage(p,'dashboard')).locator('#bandFalls').innerText(),/^0\s*Total falls/);
    const emptyResult=await snapshot();assert.equal(emptyResult.runCheck.pdf.emptyReport,true);assert.equal(emptyResult.falls.length,0);
    await load({...empty,lastPdfAt:'2026-11-02T16:00:00Z',runCheck:{pdf:{issues:[{t:'No incidents could be read'}]}}});
    assert(await p.locator('#fms-start').isVisible(),'an unreadable PDF is not proof of zero falls');

    // Exercise both screen and actual XLSX output for explicit yes/no and unknowns.
    const data=copy(fixture);
    data.falls=data.falls.slice(0,5).map((f,i)=>({...f,recordId:'test-hospital-'+i,resident:'Resident '+(i+1),residentId:'test-resident-'+i,dateTime:`2026-11-0${i%2+1}T09:00:00`,dateRaw:`11/0${i%2+1}/26`,context:false,tasks:[],suspect:false}));
    data.falls[0].sentToHosp=true;data.falls[1].sentToHosp=false;data.falls[2].sentToHosp=null;delete data.falls[3].sentToHosp;
    data.falls[4].excelOnly=true;data.falls[4].sentToHosp=false;data.falls[4].dateTime='2026-10-31T12:00:00';data.falls[4].dateRaw='10/31/26';
    await load(data);assert(await p.locator('#fms-start').isHidden());
    assert(await p.locator('#fms-analytics-card').isVisible());
    assert.equal(await p.locator('#trackbtn,#trackgo,#trackpick,#trackrow').count(),0);
    const dates = key=>p.locator(`[data-period="${key}"]`);
    await require('./layout-navigation.cjs').patterns(p);for(const key of ['trend','shift','bd']){assert(await dates(key).isVisible());assert.match(await dates(key).innerText(),/2026/);}
    assert(await (await require('./layout-navigation.cjs').onPage(p,'dashboard')).locator('#ovcaption').isVisible());
    await require('./layout-navigation.cjs').patterns(p);const shiftBefore=await dates('shift').innerText(), bdBefore=await dates('bd').innerText();
    await (await require('./layout-navigation.cjs').onPage(p,'patterns')).locator('[data-sec=trend] [data-sec-r="7"]').click();
    assert.match(await dates('trend').innerText(),/Oct 27 to Nov 2, 2026/);
    assert.equal(await dates('shift').innerText(),shiftBefore);assert.equal(await dates('bd').innerText(),bdBefore);
    await p.locator('[data-sec-m=trend]').selectOption('m:2026-10');
    assert.equal(await dates('trend').innerText(),'Oct 1 to Oct 31, 2026');
    await (await require('./layout-navigation.cjs').onPage(p,'timeframe')).locator('#rangeseg [data-r="7"]').click();
    assert.match(await (await require('./layout-navigation.cjs').onPage(p,'dashboard')).locator('#ovcaption').innerText(),/Oct 27 to Nov 2, 2026/);
    await require('./layout-navigation.cjs').patterns(p);assert.equal(await dates('trend').innerText(),'Oct 1 to Oct 31, 2026');
    await (await require('./layout-navigation.cjs').onPage(p,'dashboard')).locator('#boarddownload').click();await (await require('./layout-navigation.cjs').onPage(p,'dashboard')).locator('#boardxlsx').click();
    await p.waitForFunction(()=>!!window.XLSX&&!!window.__xlsx);
    const rows=await p.evaluate(async()=>XLSX.utils.sheet_to_json(XLSX.read(new Uint8Array(await __xlsx),{type:'array'}).Sheets.Falls,{header:1}));
    const head=rows.find(r=>r.includes('Sent to hospital')), col=head.indexOf('Sent to hospital'), nameCol=head.indexOf('Resident');
    for(let i=0;i<5;i++){
      const row=rows.find(r=>r[nameCol]==='Resident '+(i+1));assert(row,'exported resident row');
      assert.equal(row[col],['Yes','No','Not provided','Not provided','Not provided'][i]);
    }
    await nav('incident-log');assert(await p.locator('#ovcaption').isHidden(),'the date caption stays out of the Incident log');
    for(let i=0;i<5;i++){
      await p.locator('#logbody .lrow').filter({hasText:'Resident '+(i+1)}).first().click();
      const answer=await p.locator('#logbody .fall-drop .fall-facts>div').filter({hasText:'Sent to hospital'}).locator('dd').innerText();
      assert.equal(answer,['Yes','No','Not provided','Not provided','Not provided'][i]);
      await p.locator('#logbody .lrow').filter({hasText:'Resident '+(i+1)}).first().click();
    }
    await p.locator('#logbody .lrow').first().click();
    const narrative=p.locator('#logbody .fall-drop .fall-narrative').first();
    const size=await narrative.evaluate(e=>({size:parseFloat(getComputedStyle(e).fontSize),line:parseFloat(getComputedStyle(e).lineHeight)}));
    assert(size.size>=15&&size.line>=22, 'expanded narrative is legible without enlarging the list');
    const before=await snapshot();
    await nav('settings');await p.locator('[data-set-followup=off]').click();
    assert.equal((await snapshot()).tracking,'off');
    await p.locator('#fms-monitoring-date').fill('');await p.locator('[data-set-followup=on]').click();
    assert.equal((await snapshot()).tracking,'off','Build 37 date requirement is preserved');
    assert(await p.locator('#fms-monitoring-date').isEnabled(),'date is editable while follow-up is off');
    await p.locator('#fms-monitoring-date').fill('2026-11-01');await p.locator('[data-set-followup=on]').click();
    const on=await snapshot();assert.equal(on.tracking,'on');assert.equal(new Date(on.liveSince).getDate(),1);
    assert.deepEqual(on.falls.map(f=>f.sentToHosp),before.falls.map(f=>f.sentToHosp),'view/export/toggle never rewrites source hospital answers');
    await p.reload();await load(on);await nav('settings');
    assert.equal(await p.locator('[data-set-followup=on]').getAttribute('aria-pressed'),'true');
    assert.equal(await p.locator('#fms-monitoring-date').inputValue(),'2026-11-01');
    for(const width of [1280,768,390]){
      await p.setViewportSize({width,height:950});
      for(const page of ['dashboard','incident-log','settings']){
        await nav(page);assert(await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1),page+' overflow at '+width);
      }
    }
    await p.setViewportSize({width:1280,height:950});
    const staffing=copy(fixture);
    staffing.falls[0].staff={names:[{n:'Reviewer',agency:false}],by:'Reviewer',at:'2026-11-02T16:00:00Z'};
    await load(staffing);await nav('dashboard');await (await require('./layout-navigation.cjs').onPage(p,'timeframe')).locator('#rangeseg [data-r=all]').click();
    assert.equal(await p.locator('.fms-workspace-heading #staffsel').count(),0,'Analytics has date controls only');
    assert(await p.locator('#staffsel').isHidden());
    assert.match(await (await require('./layout-navigation.cjs').onPage(p,'dashboard')).locator('#bandFalls .tile').first().innerText(),/^14\b/);
    await nav('incident-log');await p.locator('#staffsel .mselbtn').click();await p.locator('#staffsel input[value="reviewer"]').check();await p.locator('#staffsel [data-done]').click();
    assert.equal(await p.locator('#logbody .lrow').count(),1,'staff filtering still works in the Incident Log');
    await nav('dashboard');assert.match(await (await require('./layout-navigation.cjs').onPage(p,'dashboard')).locator('#bandFalls .tile').first().innerText(),/^14\b/,'a log selection must not secretly filter Analytics');
    assert.equal(await p.locator('.fms-workspace-heading #staffsel').count(),0);
    assert.doesNotMatch(await (await require('./layout-navigation.cjs').onPage(p,'dashboard')).locator('#ovcaption').innerText(),/Reviewer|Only incidents/);
    await nav('incident-log');assert.equal(await p.locator('#logbody .lrow').count(),1,'the log retains its own staff selection');
    await nav('dashboard');assert.equal(await p.locator('.fms-footer-line .fms-foot-cell').filter({visible:true}).count(),4,'loaded footer has exactly four compact sections');
    assert(await p.locator('#fms-file-controls').isHidden(),'full saving controls stay collapsed');
    await p.locator('#fms-saved-details > summary').click();assert(await p.locator('#dfdownload').isVisible(),'Saved opens the original copy and saving controls');await p.keyboard.press('Escape');assert(await p.locator('#fms-file-controls').isHidden());
    await p.locator('#fms-tracking-status button').click();await p.waitForFunction(()=>{const r=document.querySelector('#set-followup').getBoundingClientRect();return r.top>=-1&&r.top<innerHeight;});
    await nav('dashboard');
    if(process.env.FALLS_PREVIEW_DIR){await p.locator('.fms-footer').screenshot({path:require('node:path').join(process.env.FALLS_PREVIEW_DIR,'compact-footer-desktop.png')});}
    await p.setViewportSize({width:390,height:950});await p.locator('#fms-saved-details > summary').click();assert(await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1),'saving popover fits a phone');await p.keyboard.press('Escape');
    if(process.env.FALLS_PREVIEW_DIR){await p.locator('.fms-footer').screenshot({path:require('node:path').join(process.env.FALLS_PREVIEW_DIR,'compact-footer-phone.png')});}
    assert.deepEqual(errors,[]);assert.deepEqual(requests,[]);
    console.log('PASS: restored first-run instructions, real zero versus unreadable report, hospital tri-state XLSX/screen parity, independent visible dates, Settings-only follow-up with required date and save/reopen, readable narrative, responsive offline screens.');
  } finally {await browser.close();}
})().catch(e=>{console.error(e.stack);process.exitCode=1;});
