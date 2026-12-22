'use strict';

// Compare the actual sample UI and exports with an independently captured prior
// release. Navigation, expansion and native file checks use the real controls.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const zlib = require('node:zlib');
const build = require('./build-source.cjs');
const navigation = require('./layout-navigation.cjs');
const baselineDefault = require('./fixtures/four-page-layout-baseline.json');
// Original fixture/workbook remain immutable; this separate UI/QAPI fixture was
// derived by exact reviewed transforms; phone trend labels have a separate override.
const presentationDefault = require('./fixtures/four-page-layout-final-audit.json');
const CLOCK = '2026-11-14T17:00:00Z';
const approvedWords = [
  ['View incidents →', 'View incident log →'],
  ['What Patterns shows', 'What the dashboard shows'],
  ['Flagged on Overview', 'Flagged on the dashboard'],
  ['The report check on Overview flagged', 'The report check on the dashboard flagged'],
  ['Set one from At a glance on Overview.', 'Set one from At a glance on the dashboard.'],
  ['are set by each community on Overview.', 'are set by each community on its dashboard.'],
  ['Shows incidents where any of them was on duty.', 'The dashboard shows incidents where any of them was on duty.'],
  ['is on Overview', 'is on the dashboard'],
  ['open Overview', 'open the dashboard'],
  ['The Flagged residents card and the Repeat fallers view use their shared current 30- or 90-day window.', 'The Dashboard card and Repeat fallers tab use their shared current 30- or 90-day window.']
];
function originalWords(value) {
  let s = String(value);
  for (const [current, original] of approvedWords) s = s.split(current).join(original);
  return s;
}
function sameAllowed(actual, expected, label) {
  assert.equal(originalWords(JSON.stringify(actual)), JSON.stringify(expected), label);
}
// Keep the prior fixture immutable. These independent exact Activity log cells
// are the approved display-date change; shorter text naturally wraps in four
// existing rows. Every other XML byte is compared with the original baseline.
const approvedAuditDateCells = [
  [
    "F58",
    "Test, Resident 14 · 2026-11-10T18:50:00 · Family to bring familiar items. · added",
    "Test, Resident 14 · 11/10/26 6:50 PM · Family to bring familiar items. · added"
  ],
  [
    "F59",
    "Test, Resident 14 · 2026-11-10T18:50:00 · Evening 1:1 with CNA 1700-1900. · added",
    "Test, Resident 14 · 11/10/26 6:50 PM · Evening 1:1 with CNA 1700-1900. · added"
  ],
  [
    "F160",
    "Test, Resident 16 · 2026-10-30T08:10:00 · Reacher provided. · added",
    "Test, Resident 16 · 10/30/26 8:10 AM · Reacher provided. · added"
  ],
  [
    "F182",
    "Test, Resident 14 · 2026-10-27T17:55:00 · Reminder sign at bedside to use call light. · added",
    "Test, Resident 14 · 10/27/26 5:55 PM · Reminder sign at bedside to use call light. · added"
  ],
  [
    "F183",
    "Test, Resident 14 · 2026-10-27T17:55:00 · 1:1 activity 1630-1800. · added",
    "Test, Resident 14 · 10/27/26 5:55 PM · 1:1 activity 1630-1800. · added"
  ],
  [
    "F220",
    "Test, Resident 78 · 2026-10-25T03:05:00 · Toileting rounds every 2 hours overnight. · added",
    "Test, Resident 78 · 10/25/26 3:05 AM · Toileting rounds every 2 hours overnight. · added"
  ],
  [
    "F221",
    "Test, Resident 78 · 2026-10-25T03:05:00 · PT to clear before walking alone. · added",
    "Test, Resident 78 · 10/25/26 3:05 AM · PT to clear before walking alone. · added"
  ],
  [
    "F269",
    "Test, Resident 35 · 2026-10-19T10:05:00 · 1:1 activity offered 0930-1030. · added",
    "Test, Resident 35 · 10/19/26 10:05 AM · 1:1 activity offered 0930-1030. · added"
  ]
];
const approvedAuditWrapRows = [58, 59, 221, 269];
function expectedWorkbookXml(name, expected) {
  if (name === 'xl/worksheets/sheet7.xml') {
    let xml = expected;
    const cells = [
      ['B19', '22', 'Overnight (12:00 AM to 6:00 AM)', '12:00 AM to 6:00 AM'],
      ['B20', '5', 'Morning (6:00 AM to 12:00 PM)', '6:00 AM to 12:00 PM'],
      ['B21', '5', 'Afternoon (12:00 PM to 6:00 PM)', '12:00 PM to 6:00 PM'],
      ['B22', '5', 'Evening (6:00 PM to 12:00 AM)', '6:00 PM to 12:00 AM']
    ];
    for (const [cell, style, before, after] of cells) {
      const prefix = '<c r="' + cell + '" s="' + style + '" t="inlineStr"><is><t xml:space="preserve">';
      const suffix = '</t></is></c>';
      assert.equal(xml.split(prefix + before + suffix).length - 1, 1, 'exact prior TOD label cell exists once: ' + cell);
      assert.equal(xml.split(prefix + after + suffix).length - 1, 0, 'old fixture retains prior TOD label: ' + cell);
      xml = xml.replace(prefix + before + suffix, prefix + after + suffix);
    }
    for (const row of [19, 21]) {
      const before = '<row r="' + row + '" ht="31" customHeight="1">';
      const after = '<row r="' + row + '" ht="18" customHeight="1">';
      assert.equal(xml.split(before).length - 1, 1, 'exact shorter TOD wrapping row exists once: ' + row);
      xml = xml.replace(before, after);
    }
    return xml;
  }
  if (name !== 'xl/worksheets/sheet9.xml') return expected;
  let xml = expected;
  for (const [cell, before, after] of approvedAuditDateCells) {
    const prefix = '<c r="' + cell + '" s="5" t="inlineStr"><is><t xml:space="preserve">';
    const suffix = '</t></is></c>', beforeXml = prefix + before + suffix, afterXml = prefix + after + suffix;
    assert.equal(xml.split(beforeXml).length - 1, 1, 'exact prior audit cell exists once: ' + cell);
    assert.equal(xml.split(afterXml).length - 1, 0, 'prior fixture does not already contain migrated audit cell: ' + cell);
    xml = xml.replace(beforeXml, afterXml);
  }
  for (const row of approvedAuditWrapRows) {
    const before = '<row r="' + row + '" ht="57" customHeight="1">';
    const after = '<row r="' + row + '" ht="44" customHeight="1">';
    assert.equal(xml.split(before).length - 1, 1, 'exact prior wrapping row exists once: ' + row);
    xml = xml.replace(before, after);
  }
  return xml;
}
function zipXml(bytes) {
  const b = Buffer.from(bytes), entries = {};
  let end = b.length - 22;
  while (end >= 0 && b.readUInt32LE(end) !== 0x06054b50) end--;
  assert(end >= 0, 'actual workbook has a ZIP directory');
  const count = b.readUInt16LE(end + 10);
  let at = b.readUInt32LE(end + 16);
  for (let i = 0; i < count; i++) {
    assert.equal(b.readUInt32LE(at), 0x02014b50);
    const method = b.readUInt16LE(at + 10), size = b.readUInt32LE(at + 20);
    const nameSize = b.readUInt16LE(at + 28), extra = b.readUInt16LE(at + 30), comment = b.readUInt16LE(at + 32);
    const name = b.toString('utf8', at + 46, at + 46 + nameSize), local = b.readUInt32LE(at + 42);
    assert.equal(b.readUInt32LE(local), 0x04034b50);
    const start = local + 30 + b.readUInt16LE(local + 26) + b.readUInt16LE(local + 28);
    let payload = b.subarray(start, start + size);
    if (method === 8) payload = zlib.inflateRawSync(payload); else assert.equal(method, 0);
    if (/\.(?:xml|rels)$/.test(name)) entries[name] = payload.toString('utf8');
    at += 46 + nameSize + extra + comment;
  }
  return entries;
}
async function snapshot(page, selector) {
  return page.locator(selector).first().evaluate(e => {
    const norm = s => String(s || '').replace(/\s+/g, ' ').trim();
    return {text: norm(e.textContent), attributes: [...e.querySelectorAll('[title],[aria-label],[aria-describedby]')].map(n => ({
      text: norm(n.textContent), title: n.getAttribute('title'), ariaLabel: n.getAttribute('aria-label'),
      describedByText: norm((n.getAttribute('aria-describedby') || '').split(/\s+/).map(id => document.getElementById(id)?.textContent || '').join(' '))
    }))};
  });
}
async function prepareContext(context) {
  await context.addInitScript(() => {
    if (/^https?:$/.test(location.protocol)) localStorage.setItem('ft_user', 'Test User');
    window.print = () => {};
    window.showOpenFilePicker = async () => [await (await navigator.storage.getDirectory()).getFileHandle('lodestone-commons-layout.json')];
  });
}
async function runUi(page, {width = 1333, outputDir, baseline = baselineDefault, presentation = presentationDefault} = {}) {
  const checks = [], note = name => checks.push({name, passed: true});
  const uiBaseline = width === 390 && presentation.mobileUi ? {...presentation.ui, ...presentation.mobileUi} : presentation.ui;
  const shot = async name => { if (outputDir) { fs.mkdirSync(outputDir, {recursive: true}); await page.mouse.move(0, 0); await page.screenshot({path: path.join(outputDir, name + '.png'), fullPage: true}); } };
  const nav = name => navigation.page(page, name);
  const mode = name => navigation.mode(page, name);
  await page.waitForFunction(() => document.body.dataset.fmsSample === 'true' && document.querySelector('.followup-summary .tile'));
  assert.equal(await page.locator('body').getAttribute('data-fms-view'), 'dashboard');
  assert.deepEqual((await page.locator('.fms-tabs [data-fms-page]').allTextContents()).map(s => s.trim()), ['Overview', 'Incidents', 'Residents', 'Patterns']);
  assert.equal(await page.locator('#fms-dashboard-pane>.fms-dash-card').count(), 1);
  assert.deepEqual(await page.locator('#fms-dashboard-pane>div').evaluateAll(es => es.map(e => e.id)), ['fms-dashboard-data', 'fms-analytics-card', 'fms-dashboard-actions']);
  assert.equal(await page.locator('#fms-dashboard-data>.card').count(), 1);
  assert.equal(await page.locator('#fms-dashboard-data>.card h2').first().evaluate(e => (e.querySelector('.fms-hover-help') || e).firstChild.textContent.trim()), 'Follow-up');
  assert.equal(await page.locator('#fms-dashboard-actions>.fms-action-panel').count(), 1);
  assert.equal(await page.locator('#fms-dashboard-pane #patcard,#fms-dashboard-pane #repcard,#fms-dashboard-pane .followup-residents,#fms-dashboard-pane .building-followup').count(), 0);
  note('Overview contains only Follow-up, At a glance and Documentation discrepancies in the specified order');

  sameAllowed(await snapshot(page, '#fms-analytics-card'), uiBaseline.atGlance, 'At a glance matches approved arrows and unit-bar removal with other numbers and labels exact');
  sameAllowed(await snapshot(page, '#fms-dashboard-actions>.fms-action-panel'), uiBaseline.documentation, 'every documentation number, label and hover stays exact');
  assert.equal(await page.locator('#fms-dashboard-data .followup-card>.cardhead>.sub').textContent(), uiBaseline.followupProgress);
  assert.deepEqual(await page.locator('.followup-summary .tile').evaluateAll(es => es.slice(0, 3).map(e => e.textContent.replace(/\s+/g, ' ').trim())), uiBaseline.followupTiles);
  assert.equal(await page.locator('.followup-summary>.tile').count(), 5);
  if (width >= 768) {
    const tops = await page.locator('.followup-summary>.tile .num').evaluateAll(es => es.map(e => e.getBoundingClientRect().top));
    assert(Math.max(...tops) - Math.min(...tops) <= 1, 'all five tile numbers align when labels wrap');
  }
  note('The three existing Follow-up figures and progress line match the prior sample exactly; two new counts align');

  // Download before visiting other views, matching the independently captured baseline.
  const downloadEvent = page.waitForEvent('download');
  await page.locator('#boarddownload').click(); await page.locator('#boardxlsx').click();
  const download = await downloadEvent, bytes = fs.readFileSync(await download.path());
  if (outputDir) await download.saveAs(path.join(outputDir, 'sample-workbook.xlsx'));
  const actualXml = zipXml(bytes);
  assert.deepEqual(Object.keys(actualXml).sort(), Object.keys(baseline.workbookXml).sort(), 'workbook member set stays exact');
  for (const name of Object.keys(baseline.workbookXml)) assert.equal(originalWords(actualXml[name]), expectedWorkbookXml(name, baseline.workbookXml[name]), 'actual workbook XML stays exact outside explicit inherited Activity and four TOD label cells/wrapping: ' + name);
  await page.locator('#boarddownload').click(); await page.locator('#boardpdf').click();
  await page.waitForFunction(() => document.querySelector('#qapi')?.textContent.includes('Falls with major injury'));
  assert.equal(originalWords(await page.locator('#qapi').textContent()), presentation.qapi.text, 'QAPI text matches exact reviewed dates/TOD labels with all periods and counts retained');
  assert.equal(originalWords(await page.locator('#qapi').innerHTML()), presentation.qapi.html, 'QAPI markup matches exact reviewed dates/TOD labels; all other bytes and figures stay exact');
  await page.evaluate(() => window.dispatchEvent(new Event('afterprint')));
  note('Actual downloaded workbook XML stays exact except approved page words, eight inherited activity date cells/four wraps and four TOD label cells/two wraps; formulas, caches, styles and reviewed QAPI stay exact');

  const residentsTile = page.locator('.followup-summary [data-fms-page=residents]');
  const reviewCount = Number(await residentsTile.locator('.num').textContent());
  await residentsTile.click();
  assert.equal(await page.locator('body').getAttribute('data-fms-view'), 'residents');
  assert.equal(await page.locator('body').getAttribute('data-fms-log-mode'), 'needs-review');
  assert.deepEqual(await page.locator('#fms-residents-pane .fms-log-modes button').allTextContents(), ['Needs review', 'All residents', 'Repeat fallers']);
  assert.deepEqual(await page.locator('#fms-residents-pane>.card:visible').evaluateAll(es => es.map(e => e.id)), ['fms-residents-needs-review', 'repcard']);
  assert.equal(await page.locator('.followup-residents [data-flag-row]').count(), reviewCount, 'Overview review count equals the exact displayed list');
  assert(await page.locator('#resident-search').isHidden());
  assert(await page.locator('#rangeseg').isHidden());
  assert(await page.locator('#ownersel-log').isHidden());
  sameAllowed(await snapshot(page, '.followup-residents'), uiBaseline.needsReview, 'Needs review preserves every resident number, label and hover');
  sameAllowed(await snapshot(page, '#repcard'), uiBaseline.flagged, 'Flagged residents preserves every number, label and hover');
  assert(await page.locator('#boarddownload').isHidden()); await shot('residents-needs-review');
  note('Residents defaults to Needs review, contains the two specified cards, exposes no added filters, and matches the prior resident lists');

  await mode('residents');
  sameAllowed(await snapshot(page, '#resbody'), uiBaseline.allResidents, 'All residents retains original rows/counts plus real disclosure-button accessible names');
  assert(await page.locator('#resident-search').isVisible());
  await mode('repeat');
  sameAllowed(await snapshot(page, '#resbody'), uiBaseline.repeatFallers, 'Repeat fallers matches its prior table');
  assert(await page.locator('#repeat-log-window').isVisible());
  await nav('dashboard'); await nav('residents');
  assert.equal(await page.locator('body').getAttribute('data-fms-log-mode'), 'needs-review', 'returning to the permanent Residents destination starts Needs review');
  note('All residents and Repeat fallers retain their original rows and controls; permanent Residents navigation starts Needs review');

  await nav('dashboard');
  const buildingTile = page.locator('.followup-summary [data-fms-page=patterns]');
  const buildingCount = Number(await buildingTile.locator('.num').textContent());
  await buildingTile.click();
  assert.equal(await page.locator('body').getAttribute('data-fms-view'), 'patterns');
  assert.deepEqual(await page.locator('#fms-patterns-pane>.card').evaluateAll(es => es.map(e => e.id || e.querySelector('#trendchart,#shiftchart,#bdbody')?.id)), ['patcard', 'fms-building-actions-card', 'trendchart', 'shiftchart', 'bdbody']);
  assert.equal(await page.locator('.building-followup [data-building-done]').count(), buildingCount, 'Overview building count equals the actionable building rows');
  await page.waitForFunction(() => { const host = document.querySelector('#trendchart'), svg = host?.querySelector('svg'); return svg && host.getBoundingClientRect().width > 0 && Math.abs(svg.viewBox.baseVal.width - host.getBoundingClientRect().width) < 0.3; });
  for (const [key, selector] of Object.entries({patterns: '#patcard', building: '.building-followup', trend: '#trendchart', shift: '#shiftchart', breakdown: '#bdbody', trendCard: '#trendchart >> xpath=..', shiftCard: '#shiftchart >> xpath=..', breakdownCard: '#bdbody >> xpath=..'})) {
    sameAllowed(await snapshot(page, selector), uiBaseline[key], key + ' matches the scoped approved UI baseline');
  }
  assert(await page.locator('#boarddownload').isHidden()); await shot('patterns');
  note('Patterns contains its five cards in order; building/trend remain exact and approved comparison rows preserve counts and controls');

  await nav('incident-log');
  assert.equal(await page.locator('#fms-incidents-pane button[data-fms-log-mode]').count(), 0);
  sameAllowed(await snapshot(page, '#logbody'), uiBaseline.incidents, 'Incidents retains every row/count/hover with shared dates and real disclosure-button accessible names');
  assert(await page.locator('#boarddownload').isHidden()); await shot('incidents');
  for (const [hash, view] of [['dashboard', 'dashboard'], ['incident-log', 'incident-log'], ['residents', 'residents'], ['patterns', 'patterns']]) {
    await page.evaluate(hash => { location.hash = hash; }, hash);
    await page.waitForFunction(view => document.body.dataset.fmsView === view, view);
  }
  note('Incidents keeps its existing rows and removes only its old mode switch; old and new URL hashes resolve');

  await nav('dashboard');
  await page.locator('#ownersel .mselbtn').click(); await page.locator('#ownersel [data-owner-choice="test user"]').click();
  assert.equal(await page.locator('.followup-summary [data-fms-page=residents]').count(), 0, 'a selected owner hides Residents to review');
  const ownerBuildingCount = Number(await page.locator('.followup-summary [data-fms-page=patterns] .num').textContent());
  await page.locator('.followup-summary [data-fms-page=patterns]').click();
  assert.equal(await page.locator('.building-followup [data-building-done]').count(), ownerBuildingCount, 'owner-filtered building count equals its list');
  await nav('residents'); assert.equal(await page.locator('.followup-residents').count(), 0, 'the same owner hides the review table');
  await nav('dashboard'); await page.locator('#ownersel .mselbtn').click(); await page.locator('#ownersel [data-owner-choice=""]').click();
  assert.equal(Number(await page.locator('.followup-summary [data-fms-page=residents] .num').textContent()), reviewCount);
  note('Owner filtering hides the review count/table together and keeps building counts equal to their filtered rows');

  // Use an actual writable OPFS handle; only the operating-system picker is stubbed.
  const assets = JSON.parse(build.html.match(/var\s+FMS_SAMPLE_ASSETS\s*=\s*(\{[^\r\n]*\})\s*;/)[1]);
  const seed = JSON.parse(Buffer.from(assets.json.base64, 'base64').toString('utf8'));
  const savedUrl = new URL(page.url()); savedUrl.searchParams.delete('sample'); savedUrl.hash = 'dashboard';
  await page.goto(savedUrl.href);
  await page.evaluate(async seed => {
    const h = await (await navigator.storage.getDirectory()).getFileHandle('lodestone-commons-layout.json', {create: true});
    const w = await h.createWritable(); await w.write(JSON.stringify(seed)); await w.close();
  }, seed);
  await nav('settings'); await page.locator('#dfopen').click();
  await page.waitForFunction(() => document.querySelector('#dftext').textContent.startsWith('Saving to'));
  const disk = () => page.evaluate(async () => (await (await (await navigator.storage.getDirectory()).getFileHandle('lodestone-commons-layout.json')).getFile()).text());
  const before = await disk();
  await nav('residents');
  const resident = page.locator('.followup-residents [data-flag-row]').first();
  await resident.locator('[data-flag-toggle]').click();
  const fall = page.locator('.followup-residents [data-fall-row] [data-flag-open-fall]').first();
  await fall.click();
  assert(await page.locator('article.open-fall-page').isVisible());
  for (const tab of await page.locator('.open-fall-page [data-incident-tab]').evaluateAll(es => es.map(e => e.dataset.incidentTab))) {
    const button = page.locator('.open-fall-page [data-incident-tab="' + tab + '"]');
    if (!await button.isDisabled()) await button.click();
  }
  const next = page.locator('.open-fall-page [data-fall-step="1"]');
  if (await next.count() && !await next.isDisabled()) { await next.click(); const previous = page.locator('.open-fall-page [data-fall-step="-1"]'); if (await previous.count() && !await previous.isDisabled()) await previous.click(); }
  await page.locator('.open-fall-page [data-fall-back]').click();
  await mode('residents');
  const allRow = page.locator('#resbody>.resrow').first(); await allRow.locator('[data-resident-toggle]').click(); await allRow.locator('[data-resident-toggle]').click();
  await mode('repeat');
  const repeatRow = page.locator('#resbody [data-flag-row]').first(); if (await repeatRow.count()) { await repeatRow.locator('[data-flag-toggle]').click(); await repeatRow.locator('[data-flag-toggle]').click(); }
  await nav('patterns');
  for (const id of await page.locator('#patcard [data-pattern]').evaluateAll(es => es.map(e => e.dataset.pattern))) {
    const toggle = page.locator('#patcard [data-pattern="' + id + '"] [data-pattern-toggle]').first();
    if (await toggle.count()) { await toggle.click(); await toggle.click(); }
  }
  for (const id of ['dashboard', 'incident-log', 'residents', 'patterns', 'resources', 'settings', 'security', 'about', 'licenses']) await nav(id);
  assert.equal(await disk(), before, 'all page visits, resident/fall expansions, contextual tabs and pattern expansions preserve the exact saved falls-file bytes');
  await nav('dashboard');
  assert(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1), 'layout fits viewport ' + width);
  await shot('overview');
  note('Real native saved-file bytes remain unchanged after navigation, resident histories, incident tabs, Previous/Next and pattern expansion');
  return {checks, syntheticOnly: true, width, baselineReleaseSha256: baseline.sourceReleaseSha256, presentationReleaseSha256: presentation.sourceReleaseSha256};
}
async function main() {
  const {chromium} = require('playwright');
  const browser = await chromium.launch({channel: process.platform === 'win32' ? 'msedge' : 'chromium', headless: false, chromiumSandbox: true});
  const issues = {errors: [], outside: [], writes: []};
  try {
    const context = await browser.newContext({viewport: {width: 1333, height: 745}, timezoneId: 'America/New_York', acceptDownloads: true, serviceWorkers: 'block'});
    try {
      const origin = 'http://127.0.0.1:4678';
      await context.setOffline(true);
      await context.route('**/*', route => {
        const r = route.request();
        if (!['GET', 'HEAD'].includes(r.method())) { issues.writes.push(r.method()); return route.abort(); }
        if (new URL(r.url()).origin !== origin) { issues.outside.push(new URL(r.url()).origin); return route.abort(); }
        return route.fulfill({contentType: 'text/html', body: build.html});
      });
      await prepareContext(context);
      const page = await context.newPage(); page.setDefaultTimeout(15000);
      page.on('pageerror', e => issues.errors.push(e.message)); page.on('dialog', d => d.accept(d.type() === 'prompt' ? 'Test User' : undefined));
      await page.clock.setFixedTime(new Date(CLOCK));
      await page.goto(origin + '/app.html?b=community&sample=1#dashboard');
      const result = await runUi(page, {outputDir: path.join(build.root, 'test-results/four-page-layout', build.relative.includes('DEVELOPMENT') ? 'development' : 'release')});
      assert.deepEqual(issues, {errors: [], outside: [], writes: []});
      console.log('PASS: ' + result.checks.length + ' four-page layout/parity/native-file groups at 1333x745; original sample and actual exports compared.');
    } finally { await context.close(); }
  } finally { await browser.close(); }
}
module.exports = {prepareContext, runUi, snapshot, zipXml, originalWords, CLOCK};
if (require.main === module) main().catch(e => { console.error(e.stack); process.exitCode = 1; });
