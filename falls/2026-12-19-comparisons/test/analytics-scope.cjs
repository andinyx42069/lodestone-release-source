const clickSaved=require('./saved-controls.cjs');
const assert = require('node:assert/strict'), fs = require('node:fs'), path = require('node:path');
const {pathToFileURL} = require('node:url'), {chromium} = require('playwright');
const build = require('./build-source.cjs');
const data = JSON.parse(fs.readFileSync(path.join(__dirname,'fixtures/design/lodestone-commons-synthetic.json')));
// Non-fall injury text must never be counted as a fall with major injury.
const incident = (i,date,extra={}) => ({recordId:'test-incident-'+i,resident:'Resident '+i,
  residentId:'test-resident-'+i,dateTime:date,section:'Other incident',typeCode:null,
  unit:'Unit A',roomCode:'Room 1',reportStatus:'open',tasks:[],context:false,
  injuryNoted:['Fracture'],sentToHosp:true,narrative:{desc:'Synthetic incident with fracture'},...extra});
data.falls.push(incident(15,'2026-11-01T09:00:00'),incident(16,'2026-09-15T15:00:00'),
  incident(17,'2026-11-01T09:00:00',{voided:true}),incident(18,'2026-11-01T09:00:00',{suspect:true}));

(async()=>{
  const browser=await chromium.launch();
  try {
    const context=await browser.newContext({timezoneId:'America/New_York',viewport:{width:1280,height:950}});
    await context.setOffline(true);
    await context.addInitScript(()=>{
      const create=URL.createObjectURL;
      URL.createObjectURL=function(blob){
        if(blob.type==='application/json')window.__saved=blob.text();
        if(/spreadsheet|octet-stream/.test(blob.type))window.__xlsx=blob.arrayBuffer();
        return create.call(URL,blob);
      };
      window.print=()=>{};
    });
    const p=await context.newPage(), errors=[],requests=[];
    p.on('pageerror',e=>errors.push(e.message));
    p.on('request',r=>{if(/^https?:/.test(r.url()))requests.push(r.url());});
    p.on('dialog',d=>d.accept('Reviewer'));
    await p.clock.setFixedTime(new Date('2026-11-02T16:00:00Z'));
    await p.goto(pathToFileURL(build.file).href+'?b=community');
    await p.locator('#fileinput').setInputFiles({name:'lodestone-commons.json',mimeType:'application/json',buffer:Buffer.from(JSON.stringify(data))});
    await p.waitForFunction(()=>!document.querySelector('#fms-report-status').textContent.startsWith('Reading'));
    const nav=async name=>p.locator(`[data-fms-page="${name}"]`).filter({visible:true}).first().click();
    const scope=async value=>{await require('./layout-navigation.cjs').page(p,'dashboard');await p.locator(`[data-analytics-scope="${value}"]`).click();};
    const total=async()=>Number((await (await require('./layout-navigation.cjs').onPage(p,'dashboard')).locator('#bandFalls .tile').first().innerText()).match(/^\d+/)[0]);
    const save=async()=>{await clickSaved.copy(p);return JSON.parse(await p.evaluate(()=>__saved));};
    const book=async()=>{
      await p.evaluate(()=>{window.__xlsx=null;});
      await (await require('./layout-navigation.cjs').onPage(p,'dashboard')).locator('#boarddownload').click();await (await require('./layout-navigation.cjs').onPage(p,'dashboard')).locator('#boardxlsx').click();await p.waitForFunction(()=>!!window.__xlsx);
      return p.evaluate(async()=>{
        const wb=XLSX.read(new Uint8Array(await __xlsx),{type:'array'}),result={};
        for(const key of ['Falls','Summary'])result[key]=XLSX.utils.sheet_to_json(wb.Sheets[key],{header:1});
        return result;
      });
    };
    const incidentRows=rows=>{const start=rows.findIndex(r=>r.includes('Resident')&&r.includes('Sent to hospital'));return rows.slice(start+1).filter(r=>r.length);};
    const shiftTotal=async()=>p.locator('#shiftchart .bdrow:not(.bdhead) > .num:not(.bdprev)').evaluateAll(es=>es.reduce((n,e)=>n+Number(e.textContent),0));
    await nav('dashboard');await (await require('./layout-navigation.cjs').onPage(p,'timeframe')).locator('#rangeseg [data-r=all]').click();await (await require('./layout-navigation.cjs').onPage(p,'patterns')).locator('[data-sec=trend] [data-sec-r=all]').click();await (await require('./layout-navigation.cjs').onPage(p,'patterns')).locator('[data-sec=shift] [data-sec-r=all]').click();
    assert.doesNotMatch(await (await require('./layout-navigation.cjs').onPage(p,'needs-review')).locator('#repcard').innerText(),/Select a resident to review their falls/);
    const before=await save();
    assert.equal(await total(),14,'default Analytics counts falls only');
    const fallTiles=await (await require('./layout-navigation.cjs').onPage(p,'dashboard')).locator('#bandFalls').innerText();
    assert.equal(await (await require('./layout-navigation.cjs').onPage(p,'dashboard')).locator('[data-analytics-scope=falls]').getAttribute('aria-pressed'),'true');
    assert.equal(await (await require('./layout-navigation.cjs').onPage(p,'timeframe')).locator('#rangeseg [data-r=all]').innerText(),'All dates');
    assert(await (await require('./layout-navigation.cjs').onPage(p,'dashboard')).locator('#ratebox').isVisible());
    assert.equal(await shiftTotal(),14);
    assert.equal(await (await require('./layout-navigation.cjs').onPage(p,'patterns')).locator('#shiftchart polyline,#shiftlegend').count(),0,'shift rows replace the monthly chart and legend');
    assert.equal(await p.locator('#shiftchart .bdprev,#shiftchart .bdchg').count(),0,'All dates has no shift comparison columns');
    assert.match(await (await require('./layout-navigation.cjs').onPage(p,'patterns')).locator('#trendchart svg').getAttribute('aria-label'),/14 falls/);
    const fallsBook=await book();assert.equal(incidentRows(fallsBook.Falls).length,14);
    await scope('all');
    assert.equal(await total(),16,'all incidents includes non-falls, excludes voided/suspect records');
    assert.match(await (await require('./layout-navigation.cjs').onPage(p,'dashboard')).locator('#bandFalls').innerText(),/16\s*Total incidents[\s\S]*14\s*Falls[\s\S]*2\s*Other incidents/);
    assert.equal(await (await require('./layout-navigation.cjs').onPage(p,'dashboard')).locator('[data-analytics-scope=all]').getAttribute('aria-pressed'),'true');
    assert.equal(await (await require('./layout-navigation.cjs').onPage(p,'patterns')).locator('#bdscope .on').getAttribute('data-s'),'all');
    assert.equal(await p.locator('#mb-unit').count(),0,'the At a glance unit bar is removed');
    await p.locator('[data-sec=bd] [data-sec-r=all]').click();
    await p.locator('#bdsel').selectOption('unit');
    const shownUnits=await p.locator('#bdbody .bdrow:not(.bdhead) .bdlab').allTextContents();
    const expectedUnits=[...new Set(data.falls.filter(f=>!f.voided&&!f.suspect).map(f=>f.unit||'Not in export'))];
    assert.deepEqual(shownUnits.sort(),expectedUnits.sort(),'Incidents by still lists every unit in All dates');
    await p.locator('#bdsel').selectOption('type');
    assert(await (await require('./layout-navigation.cjs').onPage(p,'dashboard')).locator('#ratebox').isHidden());assert(await (await require('./layout-navigation.cjs').onPage(p,'dashboard')).locator('#goaleditor').isHidden());
    assert.equal(await (await require('./layout-navigation.cjs').onPage(p,'patterns')).locator('#trendtitle').innerText(),'Incidents over time');
    assert.match(await (await require('./layout-navigation.cjs').onPage(p,'patterns')).locator('#trendchart svg').getAttribute('aria-label'),/16 incidents/);
    assert.equal(await shiftTotal(),16);assert.match(await (await require('./layout-navigation.cjs').onPage(p,'patterns')).locator('#shiftchart .bdhead').innerText(),/% of incidents/);
    assert.match(await (await require('./layout-navigation.cjs').onPage(p,'patterns')).locator('[data-period=trend]').innerText(),/Sep 15 to Nov 2, 2026/);
    const allBook=await book();assert.equal(incidentRows(allBook.Falls).length,14);
    assert(!allBook.Summary.some(r=>r[0]==='Analytics incident scope'),'item 80 workbook is always falls only');
    assert(!allBook.Summary.some(r=>r[0]==='Incidents in Analytics view (All incidents)'));
    const fallsRow=allBook.Summary.find(r=>r[0]==='Falls');assert.equal(fallsRow[1],14);
    const majorRow=rows=>rows.find(r=>r[0]==='Falls with major injury');
    assert.equal(majorRow(allBook.Summary)[1],majorRow(fallsBook.Summary)[1],'non-fall injury must not change fall-specific measures');
    await (await require('./layout-navigation.cjs').onPage(p,'dashboard')).locator('#boarddownload').click();await (await require('./layout-navigation.cjs').onPage(p,'dashboard')).locator('#boardpdf').click();
    assert.match(await p.locator('#qapi').innerText(),/QAPI.*Falls summary/);
    assert.match(await p.locator('#qapi').innerText(),/Analytics selection: All incidents\. 16 incidents/);
    await p.evaluate(()=>window.dispatchEvent(new Event('afterprint')));
    await (await require('./layout-navigation.cjs').onPage(p,'timeframe')).locator('#rangeseg [data-r="7"]').click();assert.equal(await total(),1);
    assert.match(await (await require('./layout-navigation.cjs').onPage(p,'patterns')).locator('#trendchart svg').getAttribute('aria-label'),/16 incidents/,'chart timeframe stays independent');
    await scope('falls');assert.equal(await total(),0,'same seven-day range has no falls');
    await scope('all');await (await require('./layout-navigation.cjs').onPage(p,'timeframe')).locator('#monthsel').selectOption('m:2026-10');assert.equal(await total(),14);
    await (await require('./layout-navigation.cjs').onPage(p,'timeframe')).locator('#rangeseg [data-r=all]').click();assert.equal(await total(),16);
    await (await require('./layout-navigation.cjs').onPage(p,'patterns')).locator('[data-sec=trend] [data-sec-r="7"]').click();
    assert.match(await (await require('./layout-navigation.cjs').onPage(p,'patterns')).locator('#trendchart svg').getAttribute('aria-label'),/1 incidents/);
    assert.equal(await shiftTotal(),16);assert.equal(await total(),16);
    await (await require('./layout-navigation.cjs').onPage(p,'patterns')).locator('[data-sec=trend] [data-sec-r=all]').click();
    await nav('incident-log');assert.equal(await p.locator('#logscope .on').getAttribute('data-s'),'all');
    assert.equal(await p.locator('#logbody .lrow').count(),17,'the log also retains the suspect incident for review');
    await p.locator('#logscope [data-s=falls]').click();await nav('dashboard');assert.equal(await total(),14);
    assert.equal(await (await require('./layout-navigation.cjs').onPage(p,'dashboard')).locator('#bandFalls').innerText(),fallTiles,'returning to Falls restores unchanged fall measures');
    assert(await (await require('./layout-navigation.cjs').onPage(p,'dashboard')).locator('#ratebox').isVisible());
    for(const width of [1440,1280,768,390]){
      await p.setViewportSize({width,height:950});
      for(const value of ['all','falls']){
        await scope(value);
        assert(await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1),'no overflow at '+width);
        assert(await p.locator('[data-analytics-scope='+value+']').isVisible());
      }
    }
    if(process.env.FALLS_PREVIEW_DIR){
      await p.setViewportSize({width:1280,height:950});await scope('all');
      await p.locator('#fms-analytics-card').screenshot({path:path.join(process.env.FALLS_PREVIEW_DIR,'analytics-all-desktop.png')});
      await p.setViewportSize({width:390,height:950});
      await p.locator('#fms-analytics-card').screenshot({path:path.join(process.env.FALLS_PREVIEW_DIR,'analytics-all-mobile.png')});
    }
    assert.deepEqual((await save()).falls,before.falls,'view and export controls never rewrite stored incidents');
    assert.deepEqual(errors,[]);assert.deepEqual(requests,[]);
    console.log('PASS: Analytics Falls/All incidents totals, dates, trend/shift comparison rows, complete unit breakdown, workbook scope, fall-only QAPI/measures, unchanged saved records and responsive offline controls.');
  }finally{await browser.close();}
})().catch(e=>{console.error(e.stack);process.exitCode=1;});
