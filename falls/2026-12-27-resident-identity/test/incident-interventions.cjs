'use strict';
const assert = require('node:assert/strict');
const vm = require('node:vm');
const {chromium} = require('playwright');
const build = require('./build-source.cjs');

const FILE = 'lodestone-commons-incident-interventions.json';
const NOW = '2026-11-28T18:00:00.000Z';
const UUID = '8bc38c1b-cdf0-4d4a-a8cf-10657b8cdd21';
const TEXT = 'Test intervention added from an incident or dashboard.';
const PCC = 'Test immediate action from the source report.';
const CURRENT = 'test-current';
const RESIDENT = 'id:TESTRES01';

// Exercise omitted summary parts even when the counted-fall filter normally supplies a type.
const helpers={};vm.createContext(helpers);
require('./date-presentation-context.cjs')(build,helpers,{now:"2026-11-28T18:00:00Z"});for(const name of ['esc','pastValue','flagDate','flagDateTime','historyFallDateTime','residentLatestFallHtml'])vm.runInContext(build.fn(name),helpers);
assert.equal(helpers.residentLatestFallHtml({recordId:'test-empty',dateTime:'invalid',section:'',location:''},[]),'<span class="flag-label">Latest fall </span>');
for(const location of ['','-','N/A','Not provided','Not documented','Unknown']) {
  const html=helpers.residentLatestFallHtml({recordId:'test-summary',dateTime:'2026-11-20T09:00:00',typeCode:'witnessed_fall',location},[]);
  assert.match(html,/Witnessed<\/|Witnessed$/);assert.equal((html.match(/ · /g)||[]).length,1,'missing location does not leave a separator or placeholder');
}
const locationOnly=helpers.residentLatestFallHtml({recordId:'test-summary',dateTime:'invalid',section:'',location:'Test location'},[]);
assert.equal(locationOnly,'<span class="flag-label">Latest fall </span>Test location');
console.log('PASS: latest-fall summary omits absent/invalid date, absent type and placeholder locations.');

function fixture() {
  const fall = (id, date, extra={}) => ({
    recordId:id, resident:'Test, Resident 01', residentId:'TESTRES01',
    dateTime:date+'T09:00:00', dateRaw:date.slice(5,7)+'/'+date.slice(8,10)+'/26', timeRaw:'9:00 AM',
    typeCode:'witnessed_fall', section:'Witnessed Fall', context:false, reportStatus:'closed',
    unit:'Unit A', roomCode:'Room 1', location:'Hallway', injuryNoted:['No injury'],
    narrative:{desc:'Test incident for Lodestone Commons.', env:'None', phys:'None', sit:'None', notes:'Test notes.', action:PCC},
    tasks:[{key:'careplan', taskId:'careplan', due:'2026-11-21T09:00:00', status:'open', confirmedBy:null, confirmedAt:null}],
    interventions:[], ...extra
  });
  const data = {
    format:'lodestone.falls',version:1,building:'community', tracking:'on', liveSince:'2026-11-01T00:00:00', audit:[], excelData:{},
    falls:[fall(CURRENT,'2026-11-20'),fall('test-prior','2026-11-18'),fall('test-excel','2026-11-17',{excelOnly:true,narrative:{},resident:'Test, Resident 02',residentId:'TESTRES02'})],
    local:{label:'Lodestone Commons',at:NOW,by:'Test User'},
    facility:{building:{label:'Lodestone Commons',beds:20,matches:[],shifts:[{name:'Day',start:7}]}},
    followupSettings:{version:1,defaults:[],taskNames:{},owners:false,rcaLocation:'tool'}
  };
  data.falls[0].interventions=[
    {id:'test-active',text:'Test existing active intervention.',at:'2026-11-20T16:00:00Z',by:'Test User',removedAt:'',removedBy:''},
    {id:'test-removed',text:'Test intervention removed from an earlier display.',at:'2026-11-20T16:00:00Z',by:'Test User',removedAt:'2026-11-21T16:00:00Z',removedBy:'Test User'},
    {id:'test-discontinued',text:'Test existing discontinued intervention.',at:'2026-11-20T16:00:00Z',by:'Test User',removedAt:'',removedBy:'',dcDate:'2026-11-26',dcAt:NOW,dcBy:'Test User'}
  ];
  return data;
}

async function nav(page,key) {await page.locator('[data-fms-page="'+key+'"]').filter({visible:true}).first().click();}
async function disk(page) {return page.evaluate(async name=>JSON.parse(await(await(await navigator.storage.getDirectory()).getFileHandle(name)).getFile().then(f=>f.text())),FILE);}
async function opened(page,readOnly=false) {
  await nav(page,'settings');await page.locator('#dfopen').click();
  await page.waitForFunction(readOnly=>{
    const text=document.querySelector('#dftext').textContent;
    return readOnly?/another tab|read.only/i.test(text):text.startsWith('Saving to');
  },readOnly);
}
async function saved(page,count) {
  await page.waitForFunction(async({name,count})=>{
    try {
      const h=await(await navigator.storage.getDirectory()).getFileHandle(name),data=JSON.parse(await(await h.getFile()).text());
      return data.audit.filter(e=>/^intervention_/.test(e.action)).length===count&&!document.querySelector('#dftext').classList.contains('dirty');
    } catch {return false;}
  },{name:FILE,count});
}
function summary(page,host) {return page.locator(host+' [data-flag-row][data-resident-key="'+RESIDENT+'"]');}
async function expand(page,host) {
  const row=summary(page,host);assert.equal(await row.count(),1);
  if(await row.locator('[data-flag-toggle]').getAttribute('aria-expanded')!=='true')await row.locator('td').first().click();
  return page.locator(host+' [data-fall-row][data-flag-fall="'+CURRENT+'"]');
}
async function report(page,mode,id=CURRENT) {
  if(mode==='dashboard') {await nav(page,'residents');return expand(page,'.followup-residents');}
  if(mode==='full') {
    await nav(page,'residents');await summary(page,'.followup-residents').locator('[data-flag-open-fall="'+id+'"]').click();
    const panel=page.locator('article.open-fall-page[data-record-id="'+id+'"]>.incident-tabs');
    await panel.locator('[data-incident-tab=report]').click();return panel;
  }
  await nav(page,'incident-log');await require('./layout-navigation.cjs').mode(page,'incidents');await (await require('./layout-navigation.cjs').onPage(page,'timeframe')).locator('#rangeseg [data-r=all]').click();
  const panel=page.locator('.fall-drop[data-record-id="'+id+'"]>.incident-tabs');
  if(!await panel.count())await page.locator('#logbody>.lrow[data-record-id="'+id+'"]').click();
  await panel.locator('[data-incident-tab=report]').click();return panel;
}
async function unchangedView(page,host,before) {
  if(await host.getAttribute('data-incident-record'))assert.equal(await host.getAttribute('data-incident-selected'),'report');
  assert(Math.abs(await page.evaluate(()=>scrollY)-before)<=1,'intervention action keeps the clicked surface scroll position');
}
async function summaries(page,expected) {
  const verify = async host => {
    const row=summary(page,host),cell=row.locator('td[data-col=done]');
    assert.equal(await row.count(),1);
    assert.equal(await cell.locator('[data-flag-open-fall="'+CURRENT+'"]').count(),1);
    assert.deepEqual(JSON.parse(await cell.locator('[data-flag-open-fall]').getAttribute('data-flag-ids')),['test-current','test-prior']);
    assert.match(await cell.innerText(),/Nov 20, 9:00 AM.*Witnessed.*Hallway/);
    assert.equal(await cell.locator('.flag-interventions,[data-intervention-source],[data-flag-add],form,br').count(),0,'resident summary contains only latest-fall metadata');
    assert(!(await cell.innerText()).includes(PCC));assert(!(await cell.innerText()).includes(TEXT));
    const fall=await expand(page,host);
    assert((await fall.innerText()).includes(PCC),'expanded fall retains immediate action');
    assert.equal(await fall.locator('.flag-intervention[data-intervention-key="added:'+UUID+'"]').count(),expected?1:0);
    if(expected)assert((await fall.innerText()).includes(TEXT));
    assert(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1),'resident tables fit the viewport');
  };
  await nav(page,'residents');await verify('.followup-residents');
  const toggle=page.locator('#repbody [data-flag-list-toggle]');assert.equal(await toggle.count(),1);
  if(await toggle.getAttribute('aria-expanded')!=='true')await toggle.click();await verify('#repbody');
  await nav(page,'incident-log');await require('./layout-navigation.cjs').mode(page,'repeat');await verify('#resbody');
}

async function scenario(browser,mode) {
  const context=await browser.newContext({timezoneId:'America/New_York',viewport:{width:1333,height:745},serviceWorkers:'block'});
  const origin='http://127.0.0.1:4359',errors=[],requests=[];
  try {
    await context.setOffline(true);
    await context.route('**/*',route=>{
      const request=route.request(),url=new URL(request.url());
      if(url.origin!==origin||!['GET','HEAD'].includes(request.method())) {requests.push(request.method()+' '+url.origin+url.pathname);return route.abort();}
      return route.fulfill({contentType:'text/html',body:build.html});
    });
    await context.addInitScript(({name,uuid})=>{
      localStorage.setItem('ft_user','Test User');
      crypto.randomUUID=()=>uuid;
      window.showOpenFilePicker=async()=>[await(await navigator.storage.getDirectory()).getFileHandle(name)];
    },{name:FILE,uuid:UUID});
    const page=await context.newPage();page.setDefaultTimeout(12000);
    page.on('pageerror',error=>errors.push(error.message));page.on('dialog',dialog=>dialog.accept('Test User'));
    await page.clock.setFixedTime(new Date(NOW));await page.goto(origin+'/app.html?b=community');
    await page.evaluate(async({name,data})=>{const h=await(await navigator.storage.getDirectory()).getFileHandle(name,{create:true}),writer=await h.createWritable();await writer.write(JSON.stringify(data));await writer.close();},{name:FILE,data:fixture()});
    await opened(page);await summaries(page,false);
    let host=await report(page,mode);
    if(mode!=='dashboard') {
      const rows=host.locator('[data-incident-pane=report] .report-text-row');
      const labels=await rows.locator(':scope>b, :scope>.incident-intervention-heading>b').allTextContents(),index=labels.indexOf('Interventions');
      assert.equal(labels[index-1],'Immediate action');
      assert.match(await host.locator('[data-incident-interventions]').evaluate(e=>e.nextElementSibling.textContent),/^Major injury/);
      assert.equal(await host.locator('[data-incident-interventions] [data-intervention-source=pcc]').count(),0);
      assert.match(await host.locator('[data-flag-removed]').innerText(),/removed from earlier display/);
    }
    const add=host.locator('[data-flag-add="'+CURRENT+'"]');await add.scrollIntoViewIfNeeded();let scroll=await page.evaluate(()=>scrollY);await add.click();
    const form=host.locator('[data-flag-form="'+CURRENT+'"]');
    assert(await form.locator('input').evaluate(e=>e===document.activeElement),'form focus stays in clicked host');
    await unchangedView(page,host,scroll);await form.locator('input').fill('  '+TEXT+'  ');
    const save=form.locator('[type=submit]');await save.scrollIntoViewIfNeeded();scroll=await page.evaluate(()=>scrollY);await save.click();await saved(page,1);await unchangedView(page,host,scroll);
    assert(await host.locator('[data-flag-add="'+CURRENT+'"]').evaluate(e=>e===document.activeElement));
    let data=await disk(page);const added=data.falls[0].interventions.find(e=>e.id===UUID),audit=data.audit.filter(e=>/^intervention_/.test(e.action));
    assert.deepEqual(added,{id:UUID,text:TEXT,at:NOW,by:'Test User',removedAt:'',removedBy:''});assert.equal(audit.length,1,'one Save dispatch writes one audit event');
    const entry=()=>host.locator('.flag-intervention[data-intervention-key="added:test-active"]');
    await entry().focus();await entry().locator('[data-flag-dc]').click();
    const dc=host.locator('[data-intervention-dc-form][data-intervention-key="added:test-active"]');
    assert(await dc.locator('[data-intervention-dc-date]').evaluate(e=>e===document.activeElement));
    await dc.locator('[data-intervention-dc-date]').fill('2026-11-27');await dc.locator('[type=submit]').scrollIntoViewIfNeeded();scroll=await page.evaluate(()=>scrollY);
    await dc.locator('[type=submit]').click();await saved(page,2);await unchangedView(page,host,scroll);
    assert.equal(await entry().getAttribute('data-intervention-dc'),'true');assert((await entry().locator('.intervention-text').evaluate(e=>getComputedStyle(e).textDecorationLine)).includes('line-through'));
    const dcData=await disk(page);await entry().focus();await entry().locator('[data-flag-dc-undo]').scrollIntoViewIfNeeded();scroll=await page.evaluate(()=>scrollY);await entry().locator('[data-flag-dc-undo]').click();await saved(page,3);await unchangedView(page,host,scroll);
    data=await disk(page);assert.deepEqual(data.falls[0].interventions.find(e=>e.id===UUID),added);assert.equal(data.falls[0].narrative.action,PCC);
    const adjacent=host.locator('.flag-intervention[data-intervention-key="added:test-discontinued"]');
    await adjacent.evaluate(e=>e.scrollIntoView({block:'center',behavior:'instant'}));await adjacent.click({position:{x:4,y:4}});
    assert(await adjacent.evaluate(e=>e===document.activeElement),'an intervention remains clickable after a neighboring intervention Undo');
    const events=data.audit.filter(e=>/^intervention_/.test(e.action));assert.equal(events.length,3,'Save, D/C and Undo dispatch once each');
    await summaries(page,true);await page.setViewportSize({width:390,height:664});await summaries(page,true);
    await page.setViewportSize({width:1333,height:745});await opened(page);host=await report(page,'expanded');assert.equal(await entry().getAttribute('data-intervention-dc'),'false');
    const excel=await report(page,'expanded','test-excel');assert.equal(await excel.locator('[data-incident-interventions]').count(),1);assert.match(await excel.locator('[data-incident-interventions]').innerText(),/None added/);assert.equal(await excel.locator('[data-flag-add=test-excel]').count(),1);

    // A second actual tab receives the file lock's normal read-only path.
    const readonly=await context.newPage();readonly.setDefaultTimeout(12000);readonly.on('pageerror',error=>errors.push(error.message));readonly.on('dialog',dialog=>dialog.accept('Test User'));
    await readonly.clock.setFixedTime(new Date(NOW));await readonly.goto(origin+'/app.html?b=community');await opened(readonly,true);
    const locked=await report(readonly,'expanded');assert(await locked.locator('[data-flag-add]').isDisabled());assert(await locked.locator('[data-flag-dc]').first().isDisabled());assert(await locked.locator('[data-flag-dc-undo]').isDisabled());
    const before=await disk(readonly);
    await locked.evaluate((el,{id,key})=>{
      for(const button of el.querySelectorAll('[data-flag-add],[data-flag-dc],[data-flag-dc-undo]'))button.dispatchEvent(new MouseEvent('click',{bubbles:true}));
      el.insertAdjacentHTML('beforeend','<form data-flag-form="'+id+'"><input value="Test forced read-only intervention."><button type="submit">Save</button></form><form data-intervention-dc-form="'+id+'" data-intervention-key="'+key+'"><input data-intervention-dc-date type="date" value="2026-11-27"><p data-intervention-dc-error></p></form><button data-flag-dc-undo="'+id+'" data-intervention-key="'+key+'">Undo</button>');
      for(const form of el.querySelectorAll('[data-flag-form],[data-intervention-dc-form]'))form.dispatchEvent(new SubmitEvent('submit',{bubbles:true,cancelable:true}));
      el.querySelector('[data-flag-dc-undo]').dispatchEvent(new MouseEvent('click',{bubbles:true}));
    },{id:CURRENT,key:'added:'+UUID});
    assert.deepEqual(await disk(readonly),before,'read-only event guards reject forced Add/D/C/Undo/submit without file or audit changes');
    await readonly.close();assert.deepEqual(errors,[]);assert.deepEqual(requests,[]);
    console.log('PASS: '+mode+' exact entry/audit, one dispatch, scoped focus, scroll/tab retention, all three summary/detail surfaces, phone fit, Excel-only, native reopen and actual read-only guards.');
    return {added,events,dc:dcData.falls[0].interventions.find(e=>e.id==='test-active')};
  } finally {await context.close();}
}

(async()=>{
  const browser=await chromium.launch({channel:process.env.FALLS_TEST_BROWSER||(process.platform==='win32'?'msedge':'chromium')});
  try {
    const results=[];for(const mode of ['dashboard','expanded','full'])results.push(await scenario(browser,mode));
    assert.deepEqual(results[1],results[0],'expanded incident and dashboard save identical entries and complete audit events');
    assert.deepEqual(results[2],results[0],'full incident and dashboard save identical entries and complete audit events');
    console.log('PASS: fixed-clock, fixed-UUID dashboard/expanded/full addition, D/C and Undo provenance are exactly equal.');
  } finally {await browser.close();}
})().catch(error=>{console.error(error.stack);process.exitCode=1;});
