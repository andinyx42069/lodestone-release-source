'use strict';
// Exercise resident lookup through the real interface; analytics retain their own scope.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const {chromium} = require('playwright');
const build = require('./build-source.cjs');
const origin = 'http://127.0.0.1:4463';
const nav = (page, name) => page.locator('[data-fms-page="' + name + '"]').filter({visible: true}).first().click();
const range = page => page.locator('#rangeseg button.on').getAttribute('data-r');
const historyIds = page => page.locator('#resbody .resident-history-table [data-fall-row]').evaluateAll(rows => rows.map(row => row.dataset.flagFall));
const ownerLabel = async page => (await page.locator('#ownersel-log .mselbtn').innerText()).toLowerCase();
const staffLabel = page => page.locator('#staffsel .mselbtn').innerText();

function fixture() {
  const data = JSON.parse(fs.readFileSync(path.join(__dirname, 'fixtures/design/lodestone-commons-synthetic.json'), 'utf8'));
  Object.assign(data, {
    tracking: 'on', liveSince: '2026-01-01T00:00:00', audit: [], worksheet: {}, repeatReviews: {}, excelData: {},
    staffOnDuty: {version: 1, assignments: {}, shifts: {}},
    followupSettings: {version: 1, defaults: [], taskNames: {}, owners: true, rcaLocation: 'tool', verificationNames: true},
    reportCoverage: [{s: Date.parse('2025-01-01T00:00:00'), e: Date.parse('2026-11-14T23:59:59'), runDate: '11/14/2026'}]
  });
  const fall = (id, resident, date, context = false, owner = '') => ({
    recordId: id, resident: 'Resident ' + resident, residentId: 'synthetic-' + resident,
    dateTime: date, typeCode: 'witnessed_fall', section: 'Witnessed Fall', context,
    unit: 'Unit A', roomCode: 'Room ' + resident, location: 'Hallway', injuryNoted: ['No injury'],
    narrative: {desc: 'Fictional Lodestone Commons event.', action: 'Assisted to chair.', notes: 'Fictional source notes.', phys: 'None', env: 'None', sit: 'None'},
    staff: {names: [{n: 'Reviewer', agency: false}], at: '2026-11-14T12:00:00Z', by: 'Reviewer'},
    tasks: owner ? [{key: 'careplan', taskId: 'careplan', label: 'Care plan reviewed and updated', status: 'open',
      due: '2026-11-13T09:00:00', owner, ownerAt: '2026-11-13T12:00:00Z', ownerBy: 'Reviewer', confirmedAt: null, confirmedBy: null}] : []
  });
  data.falls = [
    fall('synthetic-old', 1, '2025-08-04T09:00:00', true),
    fall('synthetic-august', 1, '2026-08-04T09:00:00'),
    fall('synthetic-latest', 1, '2026-11-13T09:00:00', false, 'Reviewer A'),
    fall('synthetic-other', 2, '2026-11-12T09:00:00', false, 'Reviewer B')
  ];
  data.falls[2].injuryNoted = ['Fracture'];
  data.falls[2].resident = 'Resident 3'; // Same synthetic resident ID, later corrected report name.
  const model = {};
  vm.runInNewContext(build.scripts[0], model);
  model.FallsSecurity.store(structuredClone(data));
  return data;
}

async function prepareContext(context) {
  await context.addInitScript(() => {
    localStorage.setItem('ft_user', 'Reviewer');
    window.print = () => {};
    window.showOpenFilePicker = async () => [await (await navigator.storage.getDirectory()).getFileHandle('lodestone-commons-resident-filters.json')];
  });
}

async function sampleChecks(page) {
  await page.goto(origin + '/app.html?sample=1#dashboard');
  await page.waitForFunction(() => document.querySelector('#ovcaption')?.textContent.includes('Oct 16 to Nov 14, 2026'));
  const caption = await (await require('./layout-navigation.cjs').onPage(page,'dashboard')).locator('#ovcaption').innerText();
  const counts = await (await require('./layout-navigation.cjs').onPage(page,'dashboard')).locator('#bandFalls').innerText();
  assert.match(counts, /^12[▲▼=]?\s+Total falls/);
  assert.equal(await range(page), '30');
  await nav(page, 'incident-log');
  const link = page.locator('#logbody [data-resident-history]').first();
  const key = await link.getAttribute('data-resident-history');
  const assets = JSON.parse(build.html.match(/var\s+FMS_SAMPLE_ASSETS\s*=\s*(\{[^\r\n]*\})\s*;/)[1]);
  const seed = JSON.parse(Buffer.from(assets.json.base64, 'base64').toString('utf8'));
  const expected = seed.falls.filter(f => !f.voided && !f.suspect && f.typeCode && 'id:' + f.residentId === key)
    .sort((a, b) => Date.parse(b.dateTime) - Date.parse(a.dateTime) || a.recordId.localeCompare(b.recordId)).map(f => f.recordId);
  await link.click();
  assert.deepEqual(await historyIds(page), expected, 'named lookup includes every saved fall, newest first');
  assert.equal(await range(page), '30');
  await nav(page, 'dashboard');
  assert.equal(await (await require('./layout-navigation.cjs').onPage(page,'dashboard')).locator('#ovcaption').innerText(), caption);
  assert.equal(await (await require('./layout-navigation.cjs').onPage(page,'dashboard')).locator('#bandFalls').innerText(), counts);
  assert.equal(await range(page), '30');
  await (await require('./layout-navigation.cjs').onPage(page,'dashboard')).locator('#boarddownload').click();
  await (await require('./layout-navigation.cjs').onPage(page,'dashboard')).locator('#boardpdf').click();
  const summary = await page.locator('#qapi').textContent();
  assert.match(summary, /Oct 16 to Nov 14, 2026/);
  assert.doesNotMatch(summary, /Full history/);
  assert.equal(await page.locator('#qapi .qhead .qfig').first().locator('.v').textContent(), '12');
  return 7;
}

async function filterChecks(page) {
  await page.goto(origin + '/app.html?b=community');
  const data = fixture();
  await page.evaluate(async data => {
    const handle = await (await navigator.storage.getDirectory()).getFileHandle('lodestone-commons-resident-filters.json', {create: true});
    const stream = await handle.createWritable();
    await stream.write(JSON.stringify(data));
    await stream.close();
  }, data);
  await nav(page, 'settings');
  await page.locator('#dfopen').click();
  await page.waitForFunction(() => document.querySelector('#dftext')?.textContent.startsWith('Saving to'));
  await nav(page, 'incident-log');
  await (await require('./layout-navigation.cjs').onPage(page,'timeframe')).locator('#rangeseg [data-r="90"]').click();
  await page.locator('#ownersel-log .mselbtn').click();
  await page.locator('#ownersel-log [data-owner-choice="reviewer b"]').click();
  await page.locator('#staffsel .mselbtn').click();
  await page.locator('#staffsel input[value="reviewer"]').check();
  await page.locator('#staffsel [data-done]').click();
  const before = {owner: await ownerLabel(page), staff: await staffLabel(page)};
  // Dashboard facts include all owners. Follow a flagged resident's fall, then their name.
  // This first By resident visit must work even when the retained log owner excludes them.
  await nav(page, 'dashboard');
  await (await require('./layout-navigation.cjs').onPage(page,'needs-review')).locator('#repbody [data-flagged-list]').click();
  await (await require('./layout-navigation.cjs').onPage(page,'needs-review')).locator('#repbody [data-flag-row="id:synthetic-1"]').locator('td').first().click();
  await (await require('./layout-navigation.cjs').onPage(page,'needs-review')).locator('#repbody [data-fall-row][data-flag-fall="synthetic-latest"] [data-flag-open-fall]').click();
  await page.locator('.fall-title [data-resident-history="id:synthetic-1"]').click();
  assert.equal(await range(page), '90');
  assert.equal(await ownerLabel(page), before.owner);
  assert.equal(await staffLabel(page), before.staff);
  assert.deepEqual(await historyIds(page), ['synthetic-latest', 'synthetic-august', 'synthetic-old']);
  assert.equal(await page.locator('#resbody>.resrow .rn').innerText(), '0', 'named lookup does not invent a matching filtered fall');
  await nav(page, 'dashboard');
  const caption = await (await require('./layout-navigation.cjs').onPage(page,'dashboard')).locator('#ovcaption').innerText();
  assert.match(caption, /Aug 17 to Nov 14, 2026/);
  assert.equal(await range(page), '90');
  await (await require('./layout-navigation.cjs').onPage(page,'dashboard')).locator('#boarddownload').click();
  await (await require('./layout-navigation.cjs').onPage(page,'dashboard')).locator('#boardpdf').click();
  const qapi = await page.locator('#qapi').textContent();
  assert.match(qapi, /Aug 17 to Nov 14, 2026/);
  assert.doesNotMatch(qapi, /Full history/);
  await nav(page, 'incident-log');
  await require('./layout-navigation.cjs').mode(page,'residents');
  assert.equal(await page.locator('#resbody>.resrow').count(), 0, 'normal navigation clears the temporary named-history exception');
  await require('./layout-navigation.cjs').mode(page,'incidents');
  await page.locator('#ownersel-log .mselbtn').click();
  await page.locator('#ownersel-log [data-owner-choice=""]').click();
  await (await require('./layout-navigation.cjs').onPage(page,'timeframe')).locator('#monthsel').selectOption('m:2026-08');
  assert.equal(await (await require('./layout-navigation.cjs').onPage(page,'timeframe')).locator('#rangeseg button.on').count(), 0, 'explicit month clears numeric and all-dates highlights');
  await page.locator('#logbody [data-resident-history="id:synthetic-1"]').click();
  assert.deepEqual(await historyIds(page), ['synthetic-latest', 'synthetic-august', 'synthetic-old'], 'resident key links historical and corrected report names');
  assert.equal(await (await require('./layout-navigation.cjs').onPage(page,'timeframe')).locator('#monthsel').inputValue(), 'm:2026-08');
  assert.equal(await (await require('./layout-navigation.cjs').onPage(page,'timeframe')).locator('#rangeseg button.on').count(), 0, 'resident lookup keeps the explicit month as the only selected timeframe');
  assert.equal(await page.locator('#resbody>.resrow .rn').innerText(), '1', 'historical-month count remains scoped');
  await page.locator('#resident-search').fill('Resident 2');
  assert.equal(await page.locator('#resbody>.resrow').count(), 0, 'typing a new search clears the named-key exception');
  await (await require('./layout-navigation.cjs').onPage(page,'timeframe')).locator('#monthsel').selectOption('');
  assert.equal(await range(page), '30', 'clearing the month highlights the restored 30-day range');
  assert.equal(await (await require('./layout-navigation.cjs').onPage(page,'timeframe')).locator('#monthsel').inputValue(), '');
  assert.equal(await page.locator('#rescols .rn').innerText(), 'Falls, 30 days');
  assert.equal(await staffLabel(page), before.staff);
  await (await require('./layout-navigation.cjs').onPage(page,'timeframe')).locator('#rangeseg [data-r="90"]').click();
  assert.equal(await range(page), '90', 'selecting a numeric range restores only its own highlight');
  assert.equal(await (await require('./layout-navigation.cjs').onPage(page,'timeframe')).locator('#rangeseg button.on').count(), 1);
  assert.equal(await (await require('./layout-navigation.cjs').onPage(page,'timeframe')).locator('#monthsel').inputValue(), '');
  return 16;
}

async function main() {
  const browser = await chromium.launch({channel: process.env.FALLS_TEST_BROWSER || (process.platform === 'win32' ? 'msedge' : 'chromium')});
  const issues = {errors: [], outside: [], writes: []};
  try {
    for (const width of [1333, 390]) {
      const context = await browser.newContext({viewport: {width, height: 850}, timezoneId: 'America/New_York', serviceWorkers: 'block'});
      try {
        await context.setOffline(true);
        await context.route('**/*', route => {
          const request = route.request();
          if (!['GET', 'HEAD'].includes(request.method())) { issues.writes.push(request.method()); return route.abort(); }
          if (new URL(request.url()).origin !== origin) { issues.outside.push(new URL(request.url()).origin); return route.abort(); }
          return route.fulfill({contentType: 'text/html', body: build.html});
        });
        await prepareContext(context);
        const page = await context.newPage();
        page.setDefaultTimeout(15000);
        page.on('pageerror', error => issues.errors.push(error.message));
        page.on('dialog', dialog => dialog.accept(dialog.type() === 'prompt' ? 'Reviewer' : undefined));
        await page.clock.setFixedTime(new Date('2026-11-14T17:00:00Z'));
        const checks = await sampleChecks(page) + await filterChecks(page);
        assert(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1), 'no page overflow at ' + width);
        console.log('PASS: ' + checks + ' resident history/filter checks at ' + width + 'px');
      } finally { await context.close(); }
    }
    assert.deepEqual(issues, {errors: [], outside: [], writes: []});
    console.log('PASS: named full-history lookup retains 30/90-day analytics, QAPI dates, staff and owner filters; no runtime/outside/write errors.');
  } finally { await browser.close(); }
}

module.exports = {fixture, prepareContext, sampleChecks, filterChecks};
if (require.main === module) main().catch(error => { console.error(error.stack); process.exitCode = 1; });
