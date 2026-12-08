const clickSaved=require('./saved-controls.cjs');
const assert = require('node:assert/strict'), fs = require('node:fs');
const {pathToFileURL} = require('node:url'), {chromium} = require('playwright');
const build = require('./build-source.cjs');
const dev = build.relative.includes('DEVELOPMENT');
const fixture = JSON.parse(fs.readFileSync(require('node:path').join(__dirname, 'fixtures/design/lodestone-commons-synthetic.json')));
const clone = value => JSON.parse(JSON.stringify(value));
async function ready(p, predicate) {
  await p.waitForFunction(predicate, null, {timeout: 15000});
}
(async () => {
  const browser = await chromium.launch();
  try {
    const context = await browser.newContext({timezoneId: 'America/New_York', viewport: {width: 1400, height: 950}});
    await context.setOffline(true);
    await context.addInitScript(() => {
      const original = URL.createObjectURL;
      URL.createObjectURL = function(blob) {
        if (blob.type === 'application/json') window.__snapshot = blob.text();
        if (/spreadsheet|octet-stream/.test(blob.type)) window.__workbook = blob.arrayBuffer();
        return original.call(URL, blob);
      };
      window.__prints = 0; window.print = () => window.__prints++;
    });
    const p = await context.newPage(), errors = [], network = [], csp = [];
    p.setDefaultTimeout(10000);
    p.on('pageerror', e => errors.push(e.message));
    p.on('request', r => {if (/^https?:/.test(r.url())) network.push(r.url());});
    p.on('console', m => {if (/Content Security Policy|Refused to/.test(m.text())) csp.push(m.text());});
    p.on('dialog', d => d.accept('Reviewer'));
    await p.clock.setFixedTime(new Date('2026-10-31T16:00:00Z'));
    await p.goto(pathToFileURL(build.file).href + '?b=community');
    const nav = async name => p.locator(`[data-fms-page="${name}"]`).filter({visible:true}).first().click();
    const load = async data => {
      await p.locator('#fileinput').setInputFiles({name: 'lodestone-commons.json', mimeType: 'application/json', buffer: Buffer.from(JSON.stringify(data))});
      await ready(p, () => !document.querySelector('#fms-report-status').textContent.startsWith('Reading'));
    };
    const snapshot = async () => {
      await clickSaved.copy(p); return JSON.parse(await p.evaluate(() => __snapshot));
    };
    assert.equal(await p.locator('#fms-private-build-banner').count(), dev ? 1 : 0);
    await load(fixture);
    const original = await snapshot();
    for (const page of ['dashboard', 'incident-log', 'settings', 'security', 'report-instructions', 'about']) {
      await nav(page);
      assert.equal(await p.locator('body').getAttribute('data-fms-view'), page);
    }
    await nav('incident-log');
    await p.locator('#logbody .lrow').first().click();
    assert(await p.locator('#logbody .open-fall-page').isVisible());
    assert(await p.locator('#logbody [data-act="confirm"]').count()>0, 'active saved tasks have verification controls');
    assert.match(await p.locator('#logbody .open-fall-page').innerText(), /Incident report/);
    assert.deepEqual((await snapshot()).falls, original.falls, 'viewing a fall must not issue confirmations');
    await nav('dashboard');
    await (await require('./layout-navigation.cjs').onPage(p,'dashboard')).locator('#boarddownload').click();await (await require('./layout-navigation.cjs').onPage(p,'dashboard')).locator('#boardxlsx').click();
    await ready(p, () => !!window.__workbook && !!window.XLSX);
    const sheets = await p.evaluate(async () => XLSX.read(new Uint8Array(await __workbook), {type:'array'}).SheetNames);
    assert(sheets.includes('Patterns')); assert(!sheets.includes('Worth a look'));
    await (await require('./layout-navigation.cjs').onPage(p,'dashboard')).locator('#boarddownload').click();await (await require('./layout-navigation.cjs').onPage(p,'dashboard')).locator('#boardpdf').click(); assert.equal(await p.evaluate(() => __prints), 1);
    await p.evaluate(() => window.dispatchEvent(new Event('afterprint')));
    // Historical simulation must affect monitoring only; the stored data remains the same.
    const historical = clone(fixture);if(dev)historical.followupSettings.verificationNames=true;
    historical.falls = historical.falls.slice(0, 3).map((f, i) => ({...f,
      recordId: 'test-fall-' + i, resident: 'Resident 1', residentId: 'test-resident-1',
      dateTime: `2026-09-${10+i}T12:00:00`, dateRaw: `9/${10+i}/26`, timeRaw: '12:00 PM',
      context: true, tasks: [], suspect: undefined, voided: undefined, injuryNoted: ['None'],
      typeCode: 'unwitnessed_fall', section: 'Unwitnessed Fall'
    }));
    historical.tracking = 'on'; historical.liveSince = '2026-10-01';
    await load(historical);
    const before = await snapshot();
    await nav('dashboard');
    assert.equal(await (await require('./layout-navigation.cjs').onPage(p,'needs-review')).locator('#repbody [data-count=repeat]').innerText(),'0');
    await nav('settings');
    assert.equal(await p.locator('#fms-test-form').count(), dev ? 1 : 0);
    if (dev) {
      await p.locator('#fms-test-asof').fill('2026-09-12');
      await p.locator('#fms-test-form [type=submit]').click();
      assert.equal(await p.locator('body').getAttribute('data-fms-test'), 'true');
      assert.match(await p.locator('#fms-test-banner').innerText(), /September 12, 2026/);
      assert.equal(await (await require('./layout-navigation.cjs').onPage(p,'timeframe')).locator('#rangeseg button.on').getAttribute('data-r'),'30','preview leaves Analytics on its selected range');
      await nav('dashboard');
      assert.doesNotMatch(await (await require('./layout-navigation.cjs').onPage(p,'needs-review')).locator('#repbody').innerText(), /No current repeat fallers|No repeat fallers met/);
      await (await require('./layout-navigation.cjs').onPage(p,'needs-review')).locator('#repbody [data-flagged-list]').click();assert.match(await (await require('./layout-navigation.cjs').onPage(p,'needs-review')).locator('#repbody').innerText(), /Resident 1/);
      await (await require('./layout-navigation.cjs').onPage(p,'needs-review')).locator('#repbody [data-flag-go-repeat]').click();await p.locator('#resbody tr[data-resident]').first().locator('td').first().click();assert(await p.locator('#resbody tr[data-fall-row]').count()>0);
      await require('./layout-navigation.cjs').mode(p,'incidents');await p.locator('#logbody>.lrow').first().click();
      const inline=p.locator('#logbody .fall-drop').first();
      assert(await inline.isVisible());await inline.locator('[data-incident-tab=followup]').click();
      assert(await inline.locator('[data-act=confirm]').count()>0,'historical practice has interactive follow-up controls');
      assert.match(await inline.innerText(), /Neuros needed|Neuro checks completed/);
      assert.match(await inline.locator('.followup-preview-notice').innerText(),/temporary/);
      await inline.locator('[data-act=confirm]').first().click();
      assert.match(await inline.locator('.verified-stamp').first().getAttribute('title'),/Verified by Practice/);
      await p.locator('#fms-test-banner [data-fms-test-reset]').click();
      const preview=await snapshot();assert.deepEqual(preview.falls,before.falls,'practice confirmations and generated tasks are discarded');assert.equal(preview.liveSince,before.liveSince);assert(!JSON.stringify(preview).includes('FMS_HISTORICAL_PREVIEW'));
      assert.equal(await p.locator('body').getAttribute('data-fms-test'), 'false');
      await nav('dashboard'); assert.equal(await (await require('./layout-navigation.cjs').onPage(p,'needs-review')).locator('#repbody [data-count=repeat]').innerText(),'0');
      await nav('settings'); await p.locator('#fms-test-form [type=submit]').click();
      await p.reload();
      assert.equal(await p.locator('body').getAttribute('data-fms-test'), 'false', 'preview clock resets on reload');
    } else {
      assert.equal(await p.evaluate(() => typeof window.FMS_HISTORICAL_PREVIEW), 'undefined');
      assert.equal(await p.locator('#fms-test-banner').count(), 0);
    }
    await load(fixture);
    for (const width of [1400, 1024, 768, 390]) {
      await p.setViewportSize({width, height: 950});
      for (const page of ['dashboard', 'incident-log', 'settings']) {
        await nav(page);
        assert(await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1), page + ' overflows at ' + width);
      }
    }
    assert.deepEqual(errors, []); assert.deepEqual(csp, []); assert.deepEqual(network, []);
    console.log('PASS: ' + (dev ? 'development historical simulation, interactive practice copy, reset and ' : 'customer exclusion of test controls, ') + 'offline navigation, task controls with isolated historical practice, legacy data retention, workbook/print, responsive screens and no external requests.');
    await context.close();
  } finally {await browser.close();}
})().catch(e => {console.error(e.stack); process.exitCode = 1;});
