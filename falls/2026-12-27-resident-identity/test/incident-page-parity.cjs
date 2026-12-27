'use strict';
async function revealVerified(target){const fold=target.locator('xpath=ancestor-or-self::details[@data-followup-verified][1]');if(await fold.count()&&!await fold.evaluate(e=>e.open))await fold.locator(':scope>summary').click();}
async function neutralPanel(panel){await panel.page().mouse.move(0,0);await panel.locator('[role=tab][aria-selected=true]').focus();}
async function activateNeutral(target){await target.page().mouse.move(0,0);await target.focus();await target.press('Enter');}
const assert = require('node:assert/strict');
const {chromium} = require('playwright');
const build = require('./build-source.cjs');

const task = key => ({key, taskId:key, label:key, due:'2026-11-20T09:00:00', status:'open', confirmedBy:null, confirmedAt:null});
function fixture(tracking) {
  const fall = (id, date) => ({
    recordId:id, resident:'Test, Resident 01', residentId:'TESTRES01',
    dateTime:date+'T09:00:00', dateRaw:date.slice(5,7)+'/'+date.slice(8,10)+'/26', timeRaw:'9:00 AM',
    section:'Witnessed Fall', typeCode:'witnessed_fall', incidentNumber:id==='test-current'?'1002':'1001',
    unit:'Unit A', roomCode:'Room 1', location:'Resident room', context:false, reportStatus:'closed',
    injuryNoted:['No injury'], sentToHosp:false, admissionDate:'2026-11-01',
    narrative:{desc:'Test incident description for Lodestone Commons.', env:'None', phys:'Gait imbalance', sit:'None', notes:'Test incident notes.', action:'Test immediate action.'},
    tasks:[task('careplan'), task('kardex')]
  });
  return {
    format:'lodestone.falls',version:1,building:'community', tracking, liveSince:'2026-11-01T00:00:00',
    falls:[fall('test-current','2026-11-20'), fall('test-prior','2026-11-18')], audit:[], excelData:{},
    local:{label:'Lodestone Commons', at:'2026-11-21T12:00:00Z', by:'Test User'},
    facility:{building:{label:'Lodestone Commons', beds:20, matches:[], shifts:[{name:'Day',start:7}]}},
    followupSettings:{version:1, defaults:[], taskNames:{}, verificationNames:true, owners:true, rcaLocation:'tool'}
  };
}

// Only generated tab/disclosure relationship IDs may differ; disclosure targets are validated before scoped mapping.
const snapshot = async panel => {await neutralPanel(panel);return panel.evaluate(el => {
  const known=/^fms-disclosure-\d+$/, bodies=[...el.querySelectorAll('[id]')].filter(node=>known.test(node.id)), ids=new Map();
  for(const [index,body] of bodies.entries()){
    const id=body.id, allTargets=[...document.querySelectorAll('[id]')].filter(node=>node.id===id);
    if(ids.has(id)||allTargets.length!==1||allTargets[0]!==body||document.getElementById(id)!==body)throw Error('Disclosure target IDs must be unique and existing: '+id);
    const controls=[...document.querySelectorAll('[aria-controls]')].filter(node=>node.getAttribute('aria-controls')===id), box=body.parentElement, header=box.querySelector(':scope>.disclosure-heading');
    if(controls.length!==1||!el.contains(controls[0])||!controls[0].matches('button[data-disclosure-toggle]')||!header||!header.contains(controls[0])||box.querySelector(':scope>.disclosure-body')!==body)throw Error('Disclosure control must target its own existing body: '+id);
    if(controls[0].getAttribute('aria-expanded')!==String(!body.hidden))throw Error('Disclosure expanded state must match its own target: '+id);
    ids.set(id,'fms-disclosure-'+(index+1));
  }
  for(const control of el.querySelectorAll('[data-disclosure-toggle]'))if(!known.test(control.getAttribute('aria-controls')||'')||!ids.has(control.getAttribute('aria-controls')))throw Error('Disclosure control has no known scoped target');
  const copy=el.cloneNode(true);
  for(const node of copy.querySelectorAll('[id]'))if(ids.has(node.id))node.id=ids.get(node.id);
  for(const control of copy.querySelectorAll('[aria-controls]'))if(ids.has(control.getAttribute('aria-controls')))control.setAttribute('aria-controls',ids.get(control.getAttribute('aria-controls')));
  return copy.outerHTML.replace(/incident-panel-\d+/g,'incident-panel');
});};
const typography = panel => panel.evaluate(el => [el,...el.querySelectorAll('*')].map(node => {
  const style=getComputedStyle(node);
  return [style.fontFamily,style.fontSize,style.lineHeight,style.fontWeight,style.fontStyle];
}));

(async () => {
  const browser = await chromium.launch({channel:process.env.FALLS_TEST_BROWSER || (process.platform==='win32'?'msedge':'chromium')});
  try {
    for (const tracking of ['off','on']) for (const viewport of [{width:1333,height:745},{width:390,height:664}]) {
      const context = await browser.newContext({timezoneId:'America/New_York',viewport});
      const origin = 'http://127.0.0.1:4217';
      await context.setOffline(true);
      await context.route(origin+'/**', route => route.fulfill({contentType:'text/html',body:build.html}));
      await context.addInitScript(() => {window.showOpenFilePicker=async()=>[window.__file];});
      const page = await context.newPage(), errors=[];
      page.on('pageerror', error => errors.push(error.message));
      page.on('dialog', dialog => dialog.accept('Test User'));
      await page.clock.setFixedTime(new Date('2026-11-28T17:00:00Z'));
      await page.goto(origin+'/app.html?b=community');
      const nav = key => page.locator('.fms-side-nav [data-fms-page="'+key+'"]').click();
      await page.evaluate(async data => {
        const root=await navigator.storage.getDirectory();
        window.__file=await root.getFileHandle('lodestone-commons-incident-page.json',{create:true});
        const writer=await __file.createWritable();await writer.write(JSON.stringify(data));await writer.close();
      },fixture(tracking));
      await nav('settings');await page.locator('#dfopen').click();
      await page.waitForFunction(()=>document.querySelector('#dftext').textContent.startsWith('Saving to'));
      await nav('incident-log');await require('./layout-navigation.cjs').mode(page,'incidents');
      await (await require('./layout-navigation.cjs').onPage(page,'timeframe')).locator('#rangeseg [data-r=all]').click();
      const row=page.locator('#logbody>.lrow[data-record-id=test-current]');await activateNeutral(row.locator('[data-incident-toggle]'));
      const inline=page.locator('.fall-drop[data-record-id=test-current]>.incident-tabs');
      const expected=await snapshot(inline), expectedType=await typography(inline), defaultTab=tracking==='on'?'followup':'report';
      assert.equal(await inline.locator('[aria-selected=true]').getAttribute('data-incident-tab'),defaultTab);
      assert.equal(await inline.locator('[data-incident-tab=followup]').isDisabled(),tracking==='off');

      // Enter through the resident's real history link, with its normal Previous/Next list.
      await activateNeutral(row.locator('[data-resident-history]'));
      await activateNeutral(page.locator('#resbody [data-flag-open-fall=test-current]'));
      const full=page.locator('article.open-fall-page.xpanel'), panel=full.locator(':scope>.incident-tabs');
      assert.equal(await full.locator('.fall-crumbs [aria-current=page]').innerText(),'Incident details');
      assert.equal(await full.locator('h1 [data-resident-history]').innerText(),'Test, Resident 01');
      assert.match(await full.locator('.fall-kind').innerText(),/Witnessed fall.*#1002/);
      assert.match(await full.locator('.fall-location').innerText(),/TESTRES01.*Unit A.*Room 1.*Resident room/);
      assert.equal(await snapshot(panel),expected,'full page and expanded row have identical mounted panels: '+tracking+' at '+viewport.width);
      assert.deepEqual(await typography(panel),expectedType,'every panel element keeps the log typography');
      assert.equal(await page.locator('.fall-panels').count(),0);
      await activateNeutral(full.locator('[data-fall-step="1"]'));
      assert.equal(await full.getAttribute('data-record-id'),'test-prior');
      await activateNeutral(full.locator('[data-fall-step="-1"]'));
      assert.equal(await snapshot(panel),expected,'Previous/Next remounts the same panel');
      await panel.locator('[data-incident-tab=report]').click();
      assert.equal(await panel.locator('[role=tabpanel]:visible').count(),1);
      assert.equal(await panel.locator('.fall-narrative').innerText(),'Test incident description for Lodestone Commons.');
      assert(await panel.locator('.fall-report .fall-panel-body').evaluate(el=>getComputedStyle(el).maxHeight==='none' && getComputedStyle(el).overflowY==='visible' && el.scrollHeight<=el.clientHeight+1),'report uses ordinary page scrolling');
      assert(await panel.evaluate(el=>Math.abs(el.getBoundingClientRect().width-el.parentElement.getBoundingClientRect().width)<2),'panel spans page content width');
      assert(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1),'no horizontal overflow');
      await panel.locator('[data-incident-tab=report]').focus();await page.keyboard.press('End');
      assert.equal(await panel.locator('[aria-selected=true]').getAttribute('data-incident-tab'),'history','shared keyboard bindings are mounted');
      if(tracking==='on') {
        await panel.locator('[data-incident-tab=followup]').click();
        await panel.locator('[data-act=confirm][data-task=careplan]').click();
        await page.waitForFunction(()=>!document.querySelector('#dftext').classList.contains('dirty')&&document.querySelector('#fms-save-status').textContent.startsWith('Last saved'));
        await page.waitForFunction(async()=>{if(document.querySelector('#dftext').classList.contains('dirty')||!document.querySelector('#fms-save-status').textContent.startsWith('Last saved'))return false;try{return JSON.parse(await(await __file.getFile()).text()).falls[0].tasks.find(t=>t.key==='careplan').status==='confirmed';}catch(error){if(error.name==='NotReadableError'||error.name==='AbortError')return false;throw error;}});
        await activateNeutral(full.locator('[data-fall-step="1"]'));await activateNeutral(full.locator('[data-fall-step="-1"]'));
        await revealVerified(panel.locator('[data-task=careplan][data-act=unconfirm]'));
        assert(await panel.locator('[data-task=careplan][data-act=unconfirm]').isVisible(),'same full-page action survives saving and navigation');
        const updated=await snapshot(panel);
        await activateNeutral(full.locator('[data-fall-back]'));
        await nav('incident-log');await require('./layout-navigation.cjs').mode(page,'incidents');await (await require('./layout-navigation.cjs').onPage(page,'timeframe')).locator('#rangeseg [data-r=all]').click();
        if(!await inline.count())await activateNeutral(row.locator('[data-incident-toggle]'));
        await inline.locator('[data-incident-tab=followup]').click();
        await revealVerified(inline.locator('[data-task=careplan][data-act=unconfirm]'));
        assert.equal(await snapshot(inline),updated,'saved action renders identically back in the log');
      }
      assert.deepEqual(errors,[]);await context.close();
    }
    console.log('PASS: full-page/expanded-row panel equality with follow-up off/on at desktop/phone widths, preserved header, Previous/Next, keyboard tabs, page scrolling and native saved-action parity.');
  } finally {await browser.close();}
})().catch(error=>{console.error(error.stack);process.exitCode=1;});
