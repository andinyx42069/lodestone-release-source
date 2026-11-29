'use strict';
// Exercises the visible notice through actual UI controls and real OPFS files.
// The OS picker is simulated; file writes, aborts, closes and disk reads are native.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const { createRequire } = require('node:module');
const app = process.env.FALLS_TEST_APP ? path.resolve(process.env.FALLS_TEST_APP)
  : fs.existsSync(path.join(__dirname, 'build-source.cjs')) ? path.resolve(__dirname, '..')
  : path.resolve(__dirname, '../../marketing-review-2026-11-16/clean-falls-worktree');
const testDir = path.join(app, 'test');
const build = require(path.join(testDir, 'build-source.cjs'));
const savedControls = require(path.join(testDir, 'saved-controls.cjs'));
const toolRequire = createRequire(process.env.FALLS_TEST_TOOLING || path.join(app, 'package.json'));
const { chromium } = toolRequire('playwright');
const digest = value => crypto.createHash('sha256').update(value).digest('hex');
const NOW = '2026-11-04T17:00:00Z';
const names = { A: 'lodestone-commons-save-notice-a.json', B: 'lodestone-commons-save-notice-b.json' };
const CASES = ['manual-retry', 'automatic-retry', 'cancelled-picker', 'file-isolation'];

function fixture() {
  const data = JSON.parse(fs.readFileSync(path.join(testDir, 'fixtures/design/lodestone-commons-synthetic.json'), 'utf8'));
  data.lastPdfAt = data.lastXlsAt = '2026-11-03T19:20:00Z';
  return data;
}

async function prepareContext(context) {
  await context.addInitScript(() => {
    localStorage.setItem('ft_user', 'Reviewer');
    const state = window.__saveNotice = { mode: 'ok', holdClose: false, waitingClose: false,
      openMode: 'choose', openCalls: 0, writes: 0, closes: 0, aborts: 0, backups: [] };
    window.showOpenFilePicker = async () => {
      state.openCalls++;
      if (state.openMode === 'cancel') throw new DOMException('Cancelled fictional file selection', 'AbortError');
      return [window.__selectedSaveNoticeHandle];
    };
    const createWritable = FileSystemFileHandle.prototype.createWritable;
    FileSystemFileHandle.prototype.createWritable = async function (...args) {
      if (state.mode === 'create') throw new DOMException('Fictional blocked writable creation', 'NotAllowedError');
      const writer = await createWritable.apply(this, args);
      return {
        write: async value => {
          if (state.mode === 'write') throw new DOMException('Fictional blocked write', 'NotAllowedError');
          await writer.write(value);
          state.writes++;
        },
        close: async () => {
          if (state.mode === 'close') throw new DOMException('Fictional failed close', 'NotAllowedError');
          if (state.holdClose) {
            state.waitingClose = true;
            await new Promise(resolve => state.releaseClose = resolve);
          }
          await writer.close();
          state.waitingClose = false;
          state.closes++;
        },
        abort: async () => { state.aborts++; await writer.abort(); },
      };
    };
    const createObjectURL = URL.createObjectURL;
    URL.createObjectURL = function (blob) {
      if (blob.type === 'application/json') state.backups.push(blob.text());
      return createObjectURL.call(URL, blob);
    };
  });
}

const nav = (page, pageName) => page.locator('[data-fms-page="' + pageName + '"]').filter({ visible: true }).first().click();
const failureNodes = page => page.locator('#notices > .notice.terra').filter({ hasText: /Changes not saved|Could not save/ });
const status = page => page.locator('#fms-save-status').innerText();
async function disk(page, key = 'A') {
  return page.evaluate(async name => {
    const handle = await (await navigator.storage.getDirectory()).getFileHandle(name);
    for (let attempt = 0; ; attempt++) {
      try { return JSON.parse(await (await handle.getFile()).text()); }
      catch (error) {
        if (error.name !== 'NotReadableError' || attempt >= 2) throw error;
        await new Promise(resolve => setTimeout(resolve, 25));
      }
    }
  }, names[key]);
}
const taskStatus = data => data.falls.find(fall => fall.recordId === 'rec0').tasks.find(task => task.key === 'md_notified').status;
async function openFall(page) {
  await nav(page, 'incident-log');
  const incidents = page.locator('[data-fms-log-mode="incidents"]').filter({ visible: true });
  if (await incidents.count()) await incidents.first().click();
  await page.locator('#rangeseg [data-r="all"]').click();
  if (!await page.locator('.fall-drop[data-record-id="rec0"]').count()) await page.locator('#logbody > .lrow[data-record-id="rec0"]').click();
  const panel = page.locator('.fall-drop[data-record-id="rec0"]');
  await panel.locator('[data-incident-tab="followup"]').click();
  return panel;
}

async function seedAndOpen(page) {
  await page.evaluate(async ({ names, data }) => {
    const directory = await navigator.storage.getDirectory();
    for (const name of Object.values(names)) {
      const handle = await directory.getFileHandle(name, { create: true });
      const writer = await handle.createWritable();
      await writer.write(JSON.stringify(data));
      await writer.close();
    }
    window.__selectedSaveNoticeHandle = await directory.getFileHandle(names.A);
    __saveNotice.writes = __saveNotice.closes = __saveNotice.aborts = 0;
  }, { names, data: fixture() });
  await nav(page, 'settings');
  await page.locator('#dfopen').click();
  await page.waitForFunction(name => document.querySelector('#dftext').textContent.startsWith('Saving to ' + name), names.A);
  assert.doesNotMatch(await status(page), /^Last saved/, 'Opening a file does not invent a successful write');
  assert.equal(taskStatus(await disk(page)), 'open');
}

async function failAutomaticWrite(page, mode, record) {
  const before = await disk(page);
  const panel = await openFall(page);
  await page.evaluate(mode => __saveNotice.mode = mode, mode);
  await panel.locator('[data-act="confirm"][data-task="md_notified"]').click();
  await page.waitForFunction(() => document.querySelector('#fms-save-status').textContent === 'Unsaved changes'
    && Array.from(document.querySelectorAll('#notices > .notice.terra')).some(node => node.textContent.includes('Changes not saved')));
  assert(await failureNodes(page).first().isVisible(), 'The real red notice is visible after failed native persistence');
  assert.deepEqual(await disk(page), before, 'Failed persistence preserves the previous disk file');
  assert.equal(await panel.locator('[data-act="unconfirm"][data-task="md_notified"]').count(), 1, 'The unsaved change remains available in the UI');
  record.checks.push({ name: 'Real native failure shows a physical red notice and retains working changes without overwriting disk', passed: true });
  record.failureNoticeBefore = await failureNodes(page).allTextContents();
  return panel;
}

async function screenshot(page, outputDir, name) {
  if (!outputDir) return;
  fs.mkdirSync(outputDir, { recursive: true });
  const visible = failureNodes(page).filter({ visible: true });
  if (await visible.count()) await visible.first().scrollIntoViewIfNeeded();
  await page.screenshot({ path: path.join(outputDir, name + '.png') });
}

async function runUi(page, { caseName, width, outputDir } = {}) {
  assert(CASES.includes(caseName));
  const result = { caseName, width, checks: [] };
  await seedAndOpen(page);
  if (caseName === 'manual-retry') {
    await failAutomaticWrite(page, 'write', result);
    await screenshot(page, outputDir, 'failed-write-red-notice');
    // A repeated explicit save is still allowed to fail. Its failure must also recover.
    await savedControls(page, 'dfsave');
    await page.waitForFunction(() => document.querySelector('#fms-save-status').textContent === 'Unsaved changes'
      && Array.from(document.querySelectorAll('#notices > .notice.terra')).some(node => /Could not save|Changes not saved/.test(node.textContent)));
    assert.equal(await status(page), 'Unsaved changes');
    assert.equal(taskStatus(await disk(page)), 'open');
    result.checks.push({ name: 'A failed explicit retry retains the red warning, dirty status and original disk contents', passed: true });

    const closesBeforeBackup = await page.evaluate(() => __saveNotice.closes);
    const download = page.waitForEvent('download');
    await savedControls(page, 'dfdownload');
    assert.match((await download).suggestedFilename(), /-backup-/);
    const unrelated = page.locator('#notices > .notice').filter({ hasText: 'Backup requested' });
    assert(await unrelated.isVisible());
    assert(await failureNodes(page).first().isVisible());
    assert.equal(await status(page), 'Unsaved changes');
    assert.equal(await page.evaluate(() => __saveNotice.closes), closesBeforeBackup);
    assert(await page.locator('#dfconfirm').isHidden(), 'A backup of a connected file is not confirmation that its original was saved');
    result.checks.push({ name: 'Downloading a connected-file backup preserves the unsaved warning and adds an independent notice', passed: true });

    await page.evaluate(() => { __saveNotice.mode = 'ok'; __saveNotice.holdClose = true; });
    await savedControls(page, 'dfsave');
    await page.waitForFunction(() => __saveNotice.waitingClose);
    assert.equal(await status(page), 'Saving…');
    assert(await failureNodes(page).first().isVisible(), 'A pending writer close must not clear the red failure notice');
    await page.evaluate(() => { __saveNotice.holdClose = false; __saveNotice.releaseClose(); });
    await page.waitForFunction(() => document.querySelector('#fms-save-status').textContent.startsWith('Last saved'));
    assert.equal(taskStatus(await disk(page)), 'confirmed');
    result.headerAfter = await status(page);
    result.failureNoticeAfter = await failureNodes(page).allTextContents();
    assert.equal(await failureNodes(page).count(), 0, 'Successful native retry removes every owned red save-failure DOM node, not only the header text');
    assert(await unrelated.isVisible(), 'Successful retry preserves the unrelated Backup requested notice');
    result.checks.push({ name: 'Completed native close saves the latest data, clears only red save notices and preserves the unrelated notice', passed: true });
    await screenshot(page, outputDir, 'retry-saved-no-red-notice');
  } else if (caseName === 'automatic-retry') {
    const panel = await failAutomaticWrite(page, 'close', result);
    assert((await page.evaluate(() => __saveNotice.aborts)) >= 1, 'Failed native close aborts its writer');
    await page.evaluate(() => __saveNotice.mode = 'ok');
    await panel.locator('[data-act="unconfirm"][data-task="md_notified"]').click();
    await page.waitForFunction(() => document.querySelector('#fms-save-status').textContent.startsWith('Last saved'));
    assert.equal(taskStatus(await disk(page)), 'open');
    result.headerAfter = await status(page);
    result.failureNoticeAfter = await failureNodes(page).allTextContents();
    assert.equal(await failureNodes(page).count(), 0, 'A later successful automatic save clears the visible close-failure notice');
    result.checks.push({ name: 'A later automatic save after a failed native close clears the failure notice and persists the current edit', passed: true });
    await screenshot(page, outputDir, 'automatic-retry-saved-no-red-notice');
  } else if (caseName === 'cancelled-picker') {
    await failAutomaticWrite(page, 'create', result);
    const before = await disk(page);
    const noticesBefore = await failureNodes(page).allTextContents();
    const openCalls = await page.evaluate(() => __saveNotice.openCalls);
    await page.evaluate(() => __saveNotice.openMode = 'cancel');
    await nav(page, 'settings');
    await page.locator('#dfopen').click();
    await page.waitForFunction(previous => __saveNotice.openCalls === previous + 1, openCalls);
    assert.equal(await status(page), 'Unsaved changes');
    assert.deepEqual(await failureNodes(page).allTextContents(), noticesBefore);
    assert(await failureNodes(page).first().isVisible());
    assert.deepEqual(await disk(page), before);
    result.checks.push({ name: 'Cancelling a native file picker never dismisses the existing failure or pretends changes were saved', passed: true });
  } else if (caseName === 'file-isolation') {
    await failAutomaticWrite(page, 'write', result);
    const beforeA = await disk(page, 'A');
    await page.evaluate(async name => {
      __saveNotice.mode = 'ok';
      window.__selectedSaveNoticeHandle = await (await navigator.storage.getDirectory()).getFileHandle(name);
    }, names.B);
    await nav(page, 'settings');
    await page.locator('#dfopen').click();
    await page.waitForFunction(name => document.querySelector('#dftext').textContent.startsWith('Saving to ' + name), names.B);
    assert.doesNotMatch(await status(page), /^Unsaved changes|^Last saved/, 'A replacement file does not inherit A dirty state or successful-save time');
    assert.equal(await failureNodes(page).filter({ visible: true }).count(), 0, 'File A failure is not shown as a warning about the newly opened file B');
    const panel = await openFall(page);
    await panel.locator('[data-act="confirm"][data-task="md_notified"]').click();
    await page.waitForFunction(() => document.querySelector('#fms-save-status').textContent.startsWith('Last saved'));
    assert.equal(taskStatus(await disk(page, 'B')), 'confirmed');
    assert.deepEqual(await disk(page, 'A'), beforeA, 'Saving B never writes back the failed A file');
    assert.equal(await failureNodes(page).filter({ visible: true }).count(), 0, 'A successful B save does not resurrect another file failure');
    result.checks.push({ name: 'Opening and successfully saving another file isolates notices, dirty state, save time and original-file disk contents', passed: true });
  }
  assert(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1), 'The workflow remains within the viewport');
  result.checks.push({ name: 'No horizontal clipping at the current desktop or phone size', passed: true });
  result.passed = true;
  return result;
}

async function main() {
  const output = process.env.FALLS_SAVE_NOTICE_OUTPUT ? path.resolve(process.env.FALLS_SAVE_NOTICE_OUTPUT)
    : path.join(app, 'test-results/save-notice-recovery', build.relative.includes('DEVELOPMENT') ? 'development' : 'release');
  fs.mkdirSync(output, { recursive: true });
  const report = { startedAtUtc: new Date().toISOString(), build: build.relative,
    appSha256: digest(fs.readFileSync(build.file)), driverSha256: digest(fs.readFileSync(__filename)),
    syntheticFixtureOnly: true, existingProfilesOrRealReportsAccessed: false,
    osPickerSimulated: true, realOpfsFileWrites: true, cases: [], errors: [], csp: [], outside: [], writes: [] };
  const browser = await chromium.launch({ channel: process.env.FALLS_TEST_BROWSER || (process.platform === 'win32' ? 'msedge' : 'chromium') });
  try {
    for (const [size, width] of [['desktop', 1333], ['phone', 390]]) {
      for (const caseName of CASES) {
        const context = await browser.newContext({ viewport: { width, height: 745 },
          deviceScaleFactor: width === 1333 ? 1.5 : 1, timezoneId: 'America/New_York', serviceWorkers: 'block' });
        let page;
        try {
          const origin = 'http://127.0.0.1:4461';
          await context.setOffline(true);
          await context.route('**/*', route => {
            const request = route.request(), url = new URL(request.url());
            if (!['GET', 'HEAD'].includes(request.method())) { report.writes.push({ size, caseName, method: request.method() }); return route.abort(); }
            if (url.origin !== origin) { report.outside.push({ size, caseName, origin: url.origin }); return route.abort(); }
            return route.fulfill({ contentType: 'text/html', body: build.html });
          });
          await prepareContext(context);
          page = await context.newPage();
          page.setDefaultTimeout(12000);
          page.on('pageerror', error => report.errors.push({ size, caseName, message: error.message }));
          page.on('console', message => { if (/Content Security Policy|Refused to/.test(message.text())) report.csp.push({ size, caseName, message: message.text() }); });
          page.on('dialog', dialog => dialog.accept(dialog.type() === 'prompt' ? 'Reviewer' : undefined));
          await page.clock.setFixedTime(new Date(NOW));
          await page.goto(origin + '/app.html?b=community');
          const result = await runUi(page, { caseName, width, outputDir: path.join(output, size, caseName) });
          report.cases.push({ size, ...result });
          console.log('PASS: ' + size + ' ' + caseName + ', ' + result.checks.length + ' checks');
        } catch (error) {
          const row = { size, caseName, width, passed: false, failure: error.message };
          if (page) {
            row.header = await status(page).catch(() => null);
            row.physicalRedSaveNotices = await failureNodes(page).allTextContents().catch(() => []);
            await screenshot(page, path.join(output, size, caseName), 'failure').catch(() => {});
          }
          report.cases.push(row);
          console.log('FAIL: ' + size + ' ' + caseName + ': ' + error.message);
        } finally { await context.close(); }
      }
    }
    report.passed = report.cases.length === CASES.length * 2 && report.cases.every(row => row.passed)
      && !['errors', 'csp', 'outside', 'writes'].some(key => report[key].length);
    if (!report.passed) process.exitCode = 1;
  } finally {
    await browser.close();
    report.ownedBrowserClosed = true;
    report.finishedAtUtc = new Date().toISOString();
    fs.writeFileSync(path.join(output, 'result.json'), JSON.stringify(report, null, 2) + '\n');
    console.log(JSON.stringify({ passed: report.passed, cases: report.cases.length,
      passingCases: report.cases.filter(row => row.passed).length, appSha256: report.appSha256,
      errors: report.errors.length, csp: report.csp.length, outside: report.outside.length,
      writes: report.writes.length, output, ownedBrowserClosed: true }));
  }
}

module.exports = { fixture, prepareContext, runUi, cases: CASES, failureNodes };
if (require.main === module) main().catch(error => { console.error(error.stack); process.exitCode = 1; });
