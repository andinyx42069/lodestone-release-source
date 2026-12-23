// Data-accuracy regression: every number the app shows for the edge-case dataset must equal the
// independently computed expected value (expected.cjs, written from the rules, never from app code).
// Runs the whole check at two clock times on the same date; the numbers must match at both. Then three report-coverage
// scenarios check that comparisons appear only when the reports cover the previous period and reach at least yesterday.
// Usage from the repo root:  TZ=America/New_York FALLS_TEST_HTML=dist/Lodestone_Falls_RELEASE.html node test/accuracy/accuracy.cjs
'use strict';
const path = require('node:path'), fs = require('node:fs'), { chromium } = require('playwright');
const { file } = require('./dataset.cjs');
const root = path.resolve(__dirname, '..', '..');
const html = fs.readFileSync(path.join(root, process.env.FALLS_TEST_HTML || 'dist/Lodestone_Falls_RELEASE.html'), 'utf8');
const CLOCKS = ['2026-11-05T12:00:00-05:00', '2026-11-05T23:30:00-05:00'];
const NOON = CLOCKS[0];
// full: every check. Coverage scenarios: the file holds only what reports through coverageEnd could contain; Dashboard and exports only.
const SCENARIOS = [
  ...CLOCKS.map(now => ({ now, full: true, tag: now.slice(11, 16) + ' ' })),
  { now: NOON, coverageEnd: '2026-10-09T23:59:00-04:00', tag: 'reports end Oct 9 ' },
  { now: NOON, coverageEnd: '2026-11-04T10:00:00-05:00', tag: 'reports end yesterday ' },
  { now: NOON, coverageEnd: '2026-11-03T23:59:00-05:00', tag: 'reports end 2 days ago ' },
  // Item 82: a facility injury type (Head Injury) left at the default, then checked in a saved file with a saved care plan deadline.
  { now: NOON, item82: true, tag: 'item 82, default findings ' },
  { now: NOON, item82: true, majorFindings: ['Fracture', 'Dislocation', 'Head Injury'], careplanDays: 1, kardexDays: 7, tag: 'item 82, Head Injury checked ' },
];
const fails = [], passes = [];
let tag = '';
const check = (name, actual, expected) => (String(actual) === String(expected) ? passes : fails).push(tag + name + ': app ' + JSON.stringify(actual) + ', expected ' + JSON.stringify(expected));
const contains = (name, text, needle) => check(name, String(text || '').includes(needle) ? 'contains "' + needle + '"' : 'missing "' + needle + '" in: ' + String(text || '').replace(/\s+/g, ' ').slice(0, 160), 'contains "' + needle + '"');
const num = (text, re) => { const m = re.exec(text || ''); return m ? Number(m[1]) : null; };
// Only the independent fixture's same-year M/D expectation is presented differently.
// Never normalize actual UI text or use the application's date formatter.
function expectedCircumstanceDates(value, now) {
  if (typeof value !== 'string') throw Error('Missing independent circumstance dates');
  const year = Number(now.slice(0, 4)), months = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
  return value.split(' · ').map(part => {
    const m = /^(\d{1,2})\/(\d{1,2})$/.exec(part);
    if (!m) throw Error('Expected one independent M/D date: ' + part);
    const month = Number(m[1]), day = Number(m[2]), date = new Date(Date.UTC(year, month - 1, day));
    if (date.getUTCFullYear() !== year || date.getUTCMonth() !== month - 1 || date.getUTCDate() !== day) throw Error('Invalid independent M/D date: ' + part);
    return months[month - 1] + ' ' + day;
  }).join(' · ');
}
function expectedFor(S) {
  process.env.NOW = S.now;
  if (S.coverageEnd) { process.env.COVERAGE_END = S.coverageEnd; process.env.STALE = '1'; } else { delete process.env.COVERAGE_END; delete process.env.STALE; }
  const env = (k, v) => { if (v == null) delete process.env[k]; else process.env[k] = v; };
  env('ITEM82', S.item82 ? '1' : null); env('MAJOR_FINDINGS', S.majorFindings ? JSON.stringify(S.majorFindings) : null); env('CAREPLAN_DAYS', S.careplanDays != null ? String(S.careplanDays) : null); env('KARDEX_DAYS', S.kardexDays != null ? String(S.kardexDays) : null);
  delete require.cache[require.resolve('./expected.cjs')]; return require('./expected.cjs');
}

async function run(S) {
  const now = S.now, E = expectedFor(S); tag = S.tag;
  const b = await chromium.launch({ channel: process.env.FALLS_TEST_BROWSER || (process.platform === 'win32' ? 'msedge' : 'chromium') });
  try {
    const cx = await b.newContext({ timezoneId: 'America/New_York', viewport: { width: 1333, height: 745 } }), o = 'http://127.0.0.1:4231';
    await cx.setOffline(true); await cx.route(o + '/**', r => r.fulfill({ contentType: 'text/html', body: html }));
    await cx.addInitScript(() => { window.showOpenFilePicker = async () => [window.__file]; window.__blobs = []; const og = URL.createObjectURL; URL.createObjectURL = function (x) { if (x && x.type) window.__blobs.push(x); return og.call(URL, x); }; });
    if (process.env.FALLS_NO_HANDLE_STORE) await cx.addInitScript(() => { const put = IDBObjectStore.prototype.put; IDBObjectStore.prototype.put = function (v, k) { return typeof FileSystemHandle !== 'undefined' && v instanceof FileSystemHandle ? this.count(k) : put.apply(this, arguments); }; });
    const p = await cx.newPage(), errors = []; p.setDefaultTimeout(10000); p.on('pageerror', e => errors.push(e.message)); p.on('dialog', d => d.accept('Reviewer'));
    await p.clock.setFixedTime(new Date(now)); await p.goto(o + '/app.html?b=community');
    await p.evaluate(async d => { const r = await navigator.storage.getDirectory(); window.__file = await r.getFileHandle('lodestone-commons-accuracy.json', { create: true }); const w = await __file.createWritable(); await w.write(JSON.stringify(d)); await w.close(); }, file(S.coverageEnd ? { coverageEnd: S.coverageEnd, stale: true } : S.item82 ? { item82: true, majorFindings: S.majorFindings, careplanDays: S.careplanDays, kardexDays: S.kardexDays } : {}));
    await p.getByRole('button', { name: 'Open falls file' }).click(); await p.waitForTimeout(1500);
    // The file must open: a validation error leaves nothing to check (item 82: a saved facility injury type is valid).
    const openError = await p.evaluate(() => ((/Could not open the falls file[^\n]*(?:\n[^\n]*)?/.exec(document.body.innerText) || [''])[0]).replace(/\s+/g, ' ').trim());
    check('Saved file opens without a validation error', openError, '');
    if (openError) { await cx.close(); return; }
    const nav = async k => { if (await p.locator('body').getAttribute('data-fms-view') === k) return; await p.locator('.fms-side-nav [data-fms-page="' + k + '"]').click(); await p.waitForFunction(k => document.body.dataset.fmsView === k, k); };
    const cardPage = async t => { if (t === 'Flagged residents') await require('../layout-navigation.cjs').review(p); else await nav(['Patterns', 'Building action items', 'Falls over time', 'Falls by shift', 'Incidents by'].includes(t) ? 'patterns' : 'dashboard'); };
    const card = async t => { await cardPage(t); return p.evaluate(t => { const h = [...document.querySelectorAll('h2,h3')].find(x => x.offsetParent && x.textContent.trim() === t); if (!h) return ''; let c = h; while (c && c.offsetHeight < 200) c = c.parentElement; return c.innerText; }, t); };
    const clickIn = async (t, l) => { await cardPage(t); return p.evaluate(([t, l]) => { const h = [...document.querySelectorAll('h2,h3')].find(x => x.offsetParent && x.textContent.trim() === t); let c = h; while (c && c.offsetHeight < 200) c = c.parentElement; const btn = c && [...c.querySelectorAll('button')].find(x => x.offsetParent && x.textContent.trim() === l); if (btn) btn.click(); return !!btn; }, [t, l]); };
    const setRange = async r => { await clickIn('At a glance', r); await clickIn('Falls by shift', r); await nav('dashboard'); await p.waitForTimeout(300); };
    // The approved unit-bar removal leaves unit counts in Incidents by, with its independent timeframe.
    const unitCountsForRange = async r => {
      await nav('patterns');
      const select = p.locator('#bdsel'), month = p.locator('[data-sec-m="bd"]');
      const previousDimension = await select.inputValue(), previousMonth = await month.inputValue();
      const previousRange = await p.locator('[data-sec="bd"] button.on').getAttribute('data-sec-r');
      await select.selectOption('unit');
      await p.locator('[data-sec="bd"] [data-sec-r="' + ({'7 days':'7','30 days':'30','90 days':'90','All dates':'all'}[r]) + '"]').click();
      const counts = await p.locator('#bdbody .bdrow:not(.bdhead)').evaluateAll(rows => Object.fromEntries(rows.map(row => [row.querySelector('.bdlab').textContent.trim(), Number(row.querySelector(':scope > .num:not(.bdprev)').textContent)])));
      await select.selectOption(previousDimension);
      if (previousMonth) await month.selectOption(previousMonth);
      else await p.locator('[data-sec="bd"] [data-sec-r="' + previousRange + '"]').click();
      await nav('dashboard');
      return counts;
    };
    // Repeat circumstances rows on the Patterns card, by resident: dates, the line under them, Same each time, Intervention entered.
    const readCirc = async () => { await nav('patterns'); return p.evaluate(() => { const c = document.querySelector('section.repeat-circumstances'); if (!c) return {};
      return Object.fromEntries([...c.querySelectorAll('tbody tr')].filter(tr => tr.cells.length >= 4 && !tr.querySelector('.wsnote, textarea')).map(tr => { const td = [...tr.cells];
        const sub = (td[1].querySelector('.sub') || {}).textContent || '', dates = td[1].textContent.replace(sub, '').trim();
        const same = [...td[2].children].map(x => (x.firstChild && x.firstChild.nodeType === 3 ? x.firstChild.textContent : x.textContent).trim()).filter(Boolean).sort();
        return [td[0].textContent.trim(), { dates, sub: sub.trim(), same, intervention: (td[3].querySelector('.recorded-intervention-value') || td[3]).textContent.trim() }]; })); }); };
    // Item 82: Settings, Major injury findings (each checkbox's label and whether it is checked) and the care plan and Kardex deadlines.
    const injuryKey = v => String(v || '').trim().replace(/\s+/g, ' ').toLowerCase();
    const settingsChecks = async () => {
      await nav('settings');
      const st = await p.evaluate(() => { const box = document.getElementById('set-major-injury'), wf = document.querySelector('[data-bt-form=workflow]');
        return { list: box ? [...box.querySelectorAll('[data-major-finding]')].map(i => ({ label: (i.closest('label') || i.parentElement).textContent.trim(), checked: i.checked })) : null,
          careplan: wf && wf.querySelector('[name=careplan]') ? wf.querySelector('[name=careplan]').value : null, kardex: wf && wf.querySelector('[name=kardex]') ? wf.querySelector('[name=kardex]').value : null }; });
      const W = E.injurySettings;
      check('Settings major injury findings card present', !!st.list, true);
      check('Settings major injury findings listed, standard first then this building\'s types A to Z, once each', (st.list || []).map(x => injuryKey(x.label)).join(' | '), W.keys.join(' | '));
      check('Settings major injury findings never show "Unknown injury label"', (st.list || []).some(x => /unknown injury label/i.test(x.label)), false);
      check('Settings major injury findings checked', (st.list || []).filter(x => x.checked).map(x => injuryKey(x.label)).join(' | '), W.checked.join(' | '));
      check('Settings care plan due (days after the fall)', st.careplan, String(E.dueDays.careplan));
      check('Settings Kardex due (days after the fall)', st.kardex, String(E.dueDays.kardex));
      await nav('dashboard');
    };

    // Dashboard, every range
    await nav('dashboard');
    for (const r of ['7 days', '30 days', '90 days', 'All dates']) {
      const x = E.ranges[r];
      await clickIn('At a glance', 'Falls'); await setRange(r);
      const g = await card('At a glance');
      check(r + ' total falls', num(g, /(\d+)\D{0,3}\nTotal falls/), x.total);
      check(r + ' with major injury', num(g, /(\d+)\D{0,3}\nWith major injury/), x.major);
      check(r + ' sent to hospital', num(g, /(\d+)\D{0,3}\nSent to hospital/), x.hospital);
      // A zero side of the witnessed bar is not drawn, and with no falls the bar is not drawn at all
      const wit = num(g, /Witnessed\n(\d+)/), unw = num(g, /Unwitnessed\n(\d+)/), none = (wit !== null || unw !== null || !x.total) ? 0 : null;
      check(r + ' witnessed', wit ?? none, x.witnessed);
      check(r + ' unwitnessed', unw ?? none, x.unwitnessed);
      const unitCounts = await unitCountsForRange(r);
      for (const u of ['Unit A', 'Unit B', 'Unit C']) check(r + ' ' + u, unitCounts[u] || 0, x.units[u] || 0);
      if (x.label) {
        const line = g.split('\n').find(l => l.includes(x.label.current)) || g.split('\n').find(l => /compared with|Comparison not available/.test(l)) || '';
        contains(r + ' date line current', line, x.label.current);
        if (x.previousCovered) contains(r + ' date line previous', line, 'compared with ' + x.label.previous);
        else { contains(r + ' date line comparison withheld', line, 'Comparison not available'); check(r + ' date line prints no previous dates', /compared with/.test(line) ? 'printed: ' + line : 'none', 'none'); check(r + ' no arrows', (await p.locator('#bandFalls .trend-arrow').count()) ? 'arrow shown' : 'none', 'none'); }
      }
      await clickIn('At a glance', 'All incidents'); await p.waitForTimeout(300);
      check(r + ' all incidents', num(await card('At a glance'), /(\d+)\D{0,3}\nTotal incidents/) ?? num(await card('At a glance'), /\n(\d+)\D{0,3}\n/), x.allIncidents);
      await clickIn('At a glance', 'Falls');
      const s = await card('Falls by shift');
      for (const sh of ['Day', 'Evening', 'Night']) check(r + ' shift ' + sh, num(s, new RegExp('\\n' + sh + '\\n(\\d+)')) || 0, x.shifts[sh] || 0);
    }
    // Items 69 and 70: Patterns shift and unit cards against the full 30 days before (no cut at the follow-up start), the comparison
    // parts only when the reports cover the period before; titles say what was found and the line under them gives the numbers.
    {
      // Item 84: each pattern is one row (title, count line, chevron) that opens to Residents, Incidents (N), Suggestions and building
      // action items. The count line's hover (a title or .fms-hover-text) holds the earlier counts.
      await nav('patterns');
      for (const k of ['shift', 'unit']) { const t = p.locator('#patcard [data-pattern="' + k + '"] [data-pattern-toggle]').first(); if (await t.count() && (await t.getAttribute('aria-expanded')) === 'false') { await t.click(); await p.waitForTimeout(250); } }
      const pats = await p.evaluate(() => Object.fromEntries(['shift', 'unit'].map(k => { const c = document.querySelector('#patcard [data-pattern="' + k + '"]'); if (!c) return [k, null];
        const el = c.querySelector('[data-pattern-line]'), plain = el ? el.cloneNode(true) : null; if (plain) plain.querySelectorAll('.fms-hover-text').forEach(x => x.remove());
        const tipEl = el && (el.querySelector('.fms-hover-text') || (el.matches('[title]') ? el : el.querySelector('[title]')));
        const inc = [...c.querySelectorAll('summary, button')].map(x => x.textContent.replace(/\s+/g, ' ').trim()).find(x => /^Incidents \(\d+\)/.test(x));
        return [k, { title: (c.querySelector('h3') || {}).textContent.trim(), line: plain ? plain.textContent.replace(/\s+/g, ' ').trim() : '',
          tip: tipEl ? (tipEl.classList.contains('fms-hover-text') ? tipEl.textContent : tipEl.getAttribute('title')).replace(/\s+/g, ' ').trim() : '',
          residents: [...c.querySelectorAll('.pattern-residents')].map(r => ({ label: ((r.querySelector('strong, b') || {}).textContent || '').replace(/:\s*$/, '').trim(),
            names: [...r.querySelectorAll('[data-pattern-resident]')].map(b => { const n = b.nextSibling; return b.textContent.trim() + ' ' + (n && n.nodeType === 3 ? (n.textContent.match(/\(\d+\)/) || [''])[0] : ''); }).map(x => x.trim()),
            single: (() => {
              const body = r.querySelector(':scope > span'), text = body && body.textContent.trim();
              if (!text) return null;
              const buttons = [...body.querySelectorAll('[data-pattern-resident]')], named = [];
              for (const button of buttons) {
                const tail = button.nextSibling, name = button.textContent.trim();
                const match = tail && tail.nodeType === 3 && /^ \(([1-9]\d*)\)/.exec(tail.textContent);
                if (!name || !match || !Number.isSafeInteger(Number(match[1])) || Number(match[1]) < 2) return null;
                named.push(name + ' (' + match[1] + ')');
              }
              if (text === '-' && !buttons.length) return 0;
              const prefix = named.join('\u3000');
              if (prefix && text === prefix) return 0;
              const suffix = prefix ? (text.startsWith(prefix + ' · ') ? text.slice(prefix.length + 3) : null) : text;
              if (suffix === null) return null;
              const match = /^([1-9]\d*) (other|others), 1 each$/.exec(suffix);
              return match && Number.isSafeInteger(Number(match[1])) && ((Number(match[1]) === 1) === (match[2] === 'other')) ? Number(match[1]) : null;
            })() })),
          incidents: inc ? Number(inc.match(/\((\d+)\)/)[1]) : null }]; })));
      for (const k of ['shift', 'unit']) {
        const g = pats[k], w = E.patterns[k], what = 'Patterns ' + k + ' card';
        check(what, JSON.stringify(g && { title: g.title, line: g.line }), JSON.stringify(w && { title: w.title, line: w.line }));
        if (!w || !g) continue;
        check(what + ' hover', g.tip, w.tip);
        check(what + ' residents', JSON.stringify(g.residents), JSON.stringify(w.residents));
        check(what + ' incidents', g.incidents, w.incidents);
      }
      const ps = await p.evaluate(() => ((document.getElementById('patsub') || {}).textContent || '').trim());
      contains('Patterns dates', ps, E.patterns.dates);
      check('Patterns dates have no "full 30 days" (reports start Aug 1)', /full 30 days/.test(ps), false);
      check('Patterns cards have no count at the top right', await p.locator('#patcard .pat-count').count(), 0);
    }
    // Item 82. The Dashboard checks above already count Head Injury as major only where it is checked in Settings.
    if (S.item82) {
      const D82 = require('./dataset.cjs').ITEM82, head = D82[0], planned = D82[5];
      await settingsChecks();
      // Repeat circumstances: the change entered most recently on any fall in the row, a planned one included.
      const circ = await readCirc();
      check('Repeat circumstances residents', Object.keys(circ).sort().join(','), Object.keys(E.circumstances30).sort().join(','));
      for (const [name, c] of Object.entries(E.circumstances30)) check('Repeat circumstances ' + name + ' intervention, latest in the row', (circ[name] || {}).intervention, c.intervention);
      // An open fall names the checked finding as a plain label.
      if (E.injuryKind(head) === 'major') {
        const link = p.locator('#patcard [data-fms-record="' + head.recordId + '"]').first();
        if (await link.count()) {
          await link.evaluate(a => { const sec = a.closest('[data-pattern]'), t = sec && sec.querySelector('[data-pattern-toggle]'); if (t && t.getAttribute('aria-expanded') === 'false') t.click(); });
          await p.waitForTimeout(250);
          await p.locator('#patcard [data-fms-record="' + head.recordId + '"]').first().evaluate(a => { for (let d = a.closest('details'); d; d = d.parentElement && d.parentElement.closest('details')) d.open = true; });
          await p.locator('#patcard [data-fms-record="' + head.recordId + '"]').first().click(); await p.waitForTimeout(500);
        }
        const mi = await p.evaluate(() => { const e = document.querySelector('.open-fall-page .major-injury-control'); return e ? e.textContent.replace(/\s+/g, ' ').trim() : 'no major injury line on the fall page'; });
        contains('Open fall: major because of the plain label', mi, 'Counts as major because Head Injury is selected in Settings');
        check('Open fall: no "Unknown injury label"', /unknown injury label/i.test(mi), false);
        const back = p.locator('.open-fall-page [data-fall-back]').first(); if (await back.count()) { await back.click(); await p.waitForTimeout(300); }
        await nav('dashboard');
      }
      // Undo on a planned change: the row goes back to Yes and No, and Repeat circumstances shows the change before it.
      await nav('incident-log'); await require('../layout-navigation.cjs').mode(p,'incidents'); await p.locator('#rangeseg [data-r="all"]').click(); await p.waitForTimeout(300);
      const lrow = p.locator('#logbody>.lrow[data-record-id="' + planned.recordId + '"]'), found = await lrow.count();
      check('Fall with the planned change is in the Incident log', found, 1);
      if (found) { await lrow.click(); await p.locator('.fall-drop[data-record-id="' + planned.recordId + '"] [data-incident-tab=followup]').click(); await p.waitForTimeout(200); }
      const pan = p.locator('.fall-drop[data-record-id="' + planned.recordId + '"]');
      const acts = async () => (await pan.count()) ? pan.evaluate(e => [...e.querySelectorAll('[data-falls-review] [data-act]')].filter(b => b.offsetParent).map(b => b.textContent.trim()).filter(t => t !== 'Edit').join(' ')) : 'no fall panel';
      const revealReview = async () => { const toggle = pan.locator('[data-followup-review-toggle]'); if (await toggle.count() && await toggle.getAttribute('aria-expanded') !== 'true') await toggle.click(); };
      await revealReview();
      check('Planned change shows Undo then Done', await acts(), 'Undo Done');
      const undo = pan.locator('[data-falls-review] [data-act="review_plan_undo"]');
      if (await undo.count()) { await undo.click(); await p.waitForTimeout(400); }
      await revealReview();
      check('After Undo the row shows Yes, No and Cannot determine', await acts(), 'Yes No Cannot determine from available documentation');
      if (found) { await lrow.click(); await p.waitForTimeout(150); }
      const back2 = p.locator('.open-fall-page [data-fall-back]').first(); if (await back2.count()) { await back2.click(); await p.waitForTimeout(300); }
      await nav('dashboard');
      const after = await readCirc(), who = Object.keys(E.circumstances30).find(n => n === planned.resident);
      if (who) check('Repeat circumstances ' + who + ' intervention after Undo', (after[who] || {}).intervention, E.circumstances30[who].interventionAfterUndo);
    }
    if (S.full) {
    await setRange('30 days');
    const fu = await p.evaluate(() => document.body.innerText);
    check('Follow-up: falls with overdue items', num(fu, /(\d+)\nFalls with overdue items/), E.followup.fallsWithOverdue);
    check('Follow-up: due today', num(fu, /(\d+)\nDue today/), E.followup.fallsDueToday);
    check('Follow-up: falls still open', num(fu, /(\d+)\nFalls still open/), E.followup.fallsStillOpen);
    { // Item 84: Follow-up's Residents group is Flagged residents filtered to those who need review (the card's default 30 days).
      await require('../layout-navigation.cjs').review(p);
      const fc = await p.evaluate(() => (document.querySelector('#fms-residents-needs-review') || {}).innerText || '');
      check('Follow-up: residents to review', num(fc, /Residents\s+(\d+) to review/), Object.values(E.flagged('30')).filter(x => x.need).length); }
    const doc = await card('Documentation discrepancies');
    for (const [k, v] of Object.entries(E.docIssues30)) check('Doc issue (30 days) ' + k, num(doc, new RegExp('(\\d+)\\n' + k)) || 0, v);
    // Item 83: the facility's repeat rule stays in a hover on the Flagged residents card (#repcard).
    await require('../layout-navigation.cjs').review(p);
    const repeatRule = await p.evaluate(() => { const c = document.querySelector('#repcard'); return c ? [...c.querySelectorAll('[title],.fms-hover-text')].map(x => x.title || x.textContent).join(' | ') : ''; });
    contains('Repeat-faller rule on the Dashboard', repeatRule, '3 or more in 30');

    // Repeat circumstances pattern (item 34). It uses the Patterns dates, so it is the same whatever the Dashboard range (item 45).
    if (S.full) {
      for (const r of ['30 days', '90 days', 'All dates']) {
        await setRange(r); const at = r === '30 days' ? '' : ' at ' + r;
        const circ = await readCirc();
        check('Repeat circumstances residents' + at, Object.keys(circ).sort().join(','), Object.keys(E.circumstances30).sort().join(','));
        for (const [name, c] of Object.entries(E.circumstances30)) {
          const g = circ[name] || {};
          check('Repeat circumstances ' + name + ' falls' + at, g.dates, expectedCircumstanceDates(c.dates, now)); check('Repeat circumstances ' + name + ' days apart (two falls only, item 85)' + at, g.sub, c.sub);
          check('Repeat circumstances ' + name + ' same each time' + at, (g.same || []).join(' | '), c.same.join(' | '));
          check('Repeat circumstances ' + name + ' intervention' + at, g.intervention, c.intervention);
        }
      }
      // Item 83: the Dashboard card is Flagged residents. Counts: Repeat falls, New admissions (30 days), Need review. Always current:
      // the last 30 days (default) or the last 90 days by its own switch, whatever the Dashboard dates are (item 52). One list, a row per
      // flagged resident: Flag, Reviewed (review date), Latest fall, Falls since; residents who need review first, newest fall first.
      const flagsOf = s => ['Major injury', 'Repeat fall', 'New admission', 'Repeat circumstances'].filter(f => String(s || '').includes(f)).join(' + ');
      const readFlagged = async () => { await require('../layout-navigation.cjs').review(p); return p.evaluate(() => {
        const c = document.querySelector('#repcard'); if (!c) return { text: '', rows: [] };
        const d = c.querySelector('[data-flagged-list]');
        if (d && d.tagName === 'DETAILS') d.open = true; else if (d && d.getAttribute('aria-expanded') === 'false') d.click();
        const n = k => { const e = c.querySelector('[data-count="' + k + '"]'); return e ? Number(e.textContent.replace(/[^\d]/g, '')) : null; };
        const cell = (r, k) => {
          if(k!=='done'){const e=r.querySelector('[data-col="'+k+'"]');return e?e.textContent.replace(/\s+/g,' ').trim():null;}
          // The resident summary links the latest fall; source/app entries belong to its expanded fall row.
          const host=document.querySelector('#repcard'),selector='tr[data-resident-key="'+CSS.escape(r.dataset.residentKey)+'"]';
          let row=host.querySelector(selector);const wasOpen=row.getAttribute('aria-expanded')==='true';if(!wasOpen)row.querySelector('td').click();
          row=host.querySelector(selector);const fall=row.nextElementSibling,copy=fall&&fall.hasAttribute('data-fall-row')?fall.children[3].cloneNode(true):null;
          if(!wasOpen)row.querySelector('td').click();if(!copy)return null;
          copy.querySelectorAll('.fms-hover-text,button,form').forEach(n=>n.remove());const pcc=copy.querySelector('[data-intervention-source=pcc]'),immediate=pcc?pcc.textContent.trim():'';
          const entries=[...copy.querySelectorAll('[data-intervention-source=app] .intervention-text,[data-intervention-source=planned]')].map(n=>n.textContent.trim());
          return JSON.stringify({immediate:immediate==='Not provided'?'-':immediate||'-',intervention:entries.sort().join('\n')||'-'});
        };
        return { text: c.innerText, repeat: n('repeat'), admission: n('admission'), need: n('need'),
          rows: [...c.querySelectorAll('tr[data-resident]')].map(r => ({ name: r.getAttribute('data-resident'), flag: cell(r, 'flag'), reviewed: cell(r, 'reviewed'), done: cell(r, 'done'), since: cell(r, 'since') })) };
      }); };
      const flaggedChecks = (label, win, F) => {
        const want = E.flagged(win), rep = win === '90' ? E.repeat90 : E.repeatFallers, names = Object.keys(want);
        contains('Flagged residents dates ' + label, F.text, E.ranges[win + ' days'].label.current);
        check('Flagged residents Repeat falls ' + label, F.repeat, Object.keys(rep).length);
        check('Flagged residents New admissions ' + label, F.admission, 0);
        check('Flagged residents Need review ' + label, F.need, names.filter(n => want[n].need).length);
        check('Flagged residents listed, need review first, newest fall first ' + label, F.rows.map(r => r.name).join(','), E.flaggedOrder(win).join(','));
        for (const n of names) {
          const g = F.rows.find(r => r.name === n) || {}, rv = E.reviews[n];
          check('Flagged ' + label + ' ' + n + ' flag', flagsOf(g.flag), want[n].flags.join(' + '));
          check('Flagged ' + label + ' ' + n + ' reviewed', g.reviewed, rv ? rv.short : '-');
          check('Flagged ' + label + ' ' + n + ' falls since', g.since, rv ? String(rv.since) : '-');
          if (rv && rv.changed) check('Flagged ' + label + ' ' + n + ' expanded latest fall source/app entries', g.done, JSON.stringify(E.latestFallExport(n)));
        }
      };
      for (const r of ['30 days', 'All dates']) { await setRange(r); flaggedChecks('at ' + r, '30', await readFlagged()); }
      const sw = async (sel, what) => { const l = p.locator(sel).filter({ visible: true }); const n = await l.count(); check(what + ' switch present', n > 0, true); if (n) { await l.first().click(); await p.waitForTimeout(400); } };
      await sw('#repcard [data-repeat-window="90"]', 'Flagged residents 90-day');
      flaggedChecks('at 90', '90', await readFlagged());
      await sw('#repcard [data-repeat-window="30"]', 'Flagged residents 30-day (reset)');
    }

    // Incident log counts, filters and repeat fallers
    await nav('incident-log');
    const read = () => p.evaluate(() => { const e = [...document.querySelectorAll('*')].find(x => x.children.length === 0 && x.offsetParent && /^\d+ of \d+ (falls|incidents)$/.test(x.textContent.trim())); return e ? Number(e.textContent.trim().split(' ')[0]) : null; });
    for (const [r, key] of [['7 days', '7'], ['30 days', '30'], ['90 days', '90'], ['All dates', 'all']]) {
      await p.locator('#rangeseg [data-r="' + key + '"]').click(); await p.waitForTimeout(300);
      check('Log ' + r + ' falls', await read(), E.ranges[r].total);
      for (const [chip, field] of [['Major injury', 'major'], ['Hospital', 'hospital']]) {
        const c = p.locator('button').filter({ hasText: new RegExp('^\\W*' + chip + '$') }).first(); await c.click(); await p.waitForTimeout(250);
        check('Log ' + r + ' ' + chip, await read(), E.ranges[r][field]); await c.click(); await p.waitForTimeout(200);
      }
    }
    // Repeat fallers tab (items 52 and 53): always current, the last 30 days (default) or 90 days by its own switch, whatever dates were
    // picked; no date buttons and no Falls column on the tab.
    for (const [key, win, label, want] of [['30', '30', '30 days', E.repeatFallers], ['all', '30', 'All dates picked, 30-day switch', E.repeatFallers], ['all', '90', '90-day switch', E.repeat90]]) {
      await require('../layout-navigation.cjs').mode(p,'incidents'); await p.locator('#rangeseg [data-r="' + key + '"]').click();
      await require('../layout-navigation.cjs').mode(p,'repeat'); await p.waitForTimeout(300);
      { const l = p.locator('[data-repeat-window="' + win + '"]').filter({ visible: true }); const n = await l.count(); check('Repeat fallers ' + label + ' switch present', n > 0, true); if (n) { await l.first().click(); await p.waitForTimeout(400); } }
      const tabInfo = await p.evaluate(() => { const tb = document.querySelector('#resbody'), tbl = tb && tb.closest('table'); return { dateButtons: !!(document.querySelector('#rangeseg') || {}).offsetParent, cols: [...(tbl ? tbl.querySelectorAll('thead th') : []), ...((document.querySelector('#rescols') || {}).children || [])].map(x => x.textContent.trim()), text: document.querySelector('#fms-log-pane, main, body').innerText }; });
      check('Repeat fallers ' + label + ' date buttons hidden', tabInfo.dateButtons, false);
      check('Repeat fallers ' + label + ' no Falls column', tabInfo.cols.includes('Falls'), false);
      contains('Repeat fallers ' + label + ' dates', tabInfo.text, E.ranges[win + ' days'].label.current);
      // Items 43 and 83: one list in #resbody, a row per repeat faller, residents who need review first. Rule met reads the reason and
      // its hover gives the stretch behind each count. Reviewed, Latest fall and Falls since as on the Dashboard. Opening a row lists
      // the falls in the dates plus earlier falls that count, newest first (item 49's set), and the fall a review covered carries the
      // review date. The separate Reviewed section is gone.
      const tab = await p.evaluate(() => {
        const cell = (r, k) => {
          if(k!=='done'){const e=r.querySelector('[data-col="'+k+'"]');return e?e.textContent.replace(/\s+/g,' ').trim():null;}
          // The resident summary links the latest fall; source/app entries belong to its expanded fall row.
          const host=document.querySelector('#resbody'),selector='tr[data-resident-key="'+CSS.escape(r.dataset.residentKey)+'"]';
          let row=host.querySelector(selector);const wasOpen=row.getAttribute('aria-expanded')==='true';if(!wasOpen)row.querySelector('td').click();
          row=host.querySelector(selector);const fall=row.nextElementSibling,copy=fall&&fall.hasAttribute('data-fall-row')?fall.children[3].cloneNode(true):null;
          if(!wasOpen)row.querySelector('td').click();if(!copy)return null;
          copy.querySelectorAll('.fms-hover-text,button,form').forEach(n=>n.remove());const pcc=copy.querySelector('[data-intervention-source=pcc]'),immediate=pcc?pcc.textContent.trim():'';
          const entries=[...copy.querySelectorAll('[data-intervention-source=app] .intervention-text,[data-intervention-source=planned]')].map(n=>n.textContent.trim());
          return JSON.stringify({immediate:immediate==='Not provided'?'-':immediate||'-',intervention:entries.sort().join('\n')||'-'});
        };
        return { line: (document.querySelector('#ressum') || {}).textContent || '', reviewedSection: !!document.querySelector('#repeat-reviewed'),
          rows: [...document.querySelectorAll('#resbody tr[data-resident]')].map(r => {
            const why = r.querySelector('[data-col="rule"]'), plain = why ? why.cloneNode(true) : null; if (plain) plain.querySelectorAll('.fms-hover-text').forEach(x => x.remove());
            const tip = why && why.querySelector('.fms-hover-text');
            return { name: r.getAttribute('data-resident'), reason: plain ? plain.textContent.replace(/\s+/g, ' ').trim() : '', stretch: tip ? [...tip.children].map(x => x.textContent.trim()).filter(Boolean) : [],
              reviewed: cell(r, 'reviewed'), done: cell(r, 'done'), since: cell(r, 'since') }; }) }; });
      const wantNeed = Object.keys(want).filter(n => !E.reviewed(n)), order = Object.keys(want).sort((a, b) => (!E.reviewed(b) - !E.reviewed(a)) || (E.lastFall(b) - E.lastFall(a)));
      check('Repeat fallers ' + label + ' listed, need review first, newest fall first', tab.rows.map(r => r.name).join(','), order.join(','));
      check('Repeat fallers ' + label + ' no separate Reviewed section', tab.reviewedSection, false);
      contains('Repeat fallers ' + label + ' count line', tab.line, Object.keys(want).length + ' residents · ' + wantNeed.length + ' need review');
      for (const [name, c] of Object.entries(want)) {
        const g = tab.rows.find(r => r.name === name) || {}, rv = E.reviews[name];
        check('Repeat ' + label + ' ' + name + ' reason', g.reason, c.reason);
        check('Repeat ' + label + ' ' + name + ' stretch', (g.stretch || []).join(' | '), c.stretch.join(' | '));
        check('Repeat ' + label + ' ' + name + ' reviewed', g.reviewed, rv ? rv.short : '-');
        check('Repeat ' + label + ' ' + name + ' falls since', g.since, rv ? String(rv.since) : '-');
        if (rv && rv.changed) check('Repeat ' + label + ' ' + name + ' expanded latest fall source/app entries', g.done, JSON.stringify(E.latestFallExport(name)));
      }
      if (label !== 'All dates picked, 30-day switch') {
        for (const [name, c] of Object.entries(want)) {
          const row = p.locator('#resbody tr[data-resident="' + name + '"]').first(); if (!(await row.count())) continue;
          await row.locator('td').first().click(); await p.waitForTimeout(150);
          const got = await row.evaluate(r => { const out = []; for (let x = r.nextElementSibling; x && !x.hasAttribute('data-resident'); x = x.nextElementSibling) {
            if (!x.hasAttribute('data-fall-row')) continue; const c = k => { const e = x.querySelector('[data-col="' + k + '"]'); return e ? e.textContent.replace(/\s+/g, ' ').trim() : ''; };
            out.push({ day: c('when').split(',')[0].trim(), reviewed: c('reviewed') }); } return out; });
          check('Repeat ' + label + ' ' + name + ' falls when opened', got.map(x => x.day).join(' '), E.residentFallHistory(name).join(' '));
          const rv = E.reviews[name], marked = got.filter(x => x.reviewed).map(x => x.day + ' ' + x.reviewed.split(' ').slice(0, 2).join(' '));
          check('Repeat ' + label + ' ' + name + ' review shown on the fall it covered', marked.join(' | '), rv ? rv.throughDay + ' ' + rv.short : '');
          await row.locator('td').first().click(); await p.waitForTimeout(100);
        }
      }
    }
    await require('../layout-navigation.cjs').mode(p,'incidents'); await p.locator('#rangeseg [data-r="all"]').click(); await p.waitForTimeout(300);

    // Task states: done, overdue (only from the day after the due date), on-track (a date is shown), or verify (no date, never wine)
    const WINE = 'rgb(184, 53, 90)';
    const ids = [...new Set(Object.keys(E.followup.taskStates).map(k => k.split(':')[0]))];
    for (const id of ids) {
      const row = p.locator('#logbody>.lrow[data-record-id="' + id + '"]');
      // Log Follow-up column: done/total with the series as one item, wine only when the fall has an overdue item (items 25, 28)
      const cell = await row.evaluate(r => { const c = r.querySelector('.log-followup'); return c ? { text: c.textContent.trim(), wine: getComputedStyle(c).color === 'rgb(184, 53, 90)' } : { text: 'missing', wine: false }; });
      const wantCell = E.followup.logCell[id];
      if (wantCell) { check('Log follow-up ' + id, cell.text, wantCell.text); check('Log follow-up ' + id + ' wine', cell.wine ? 'wine' : 'not wine', wantCell.overdue ? 'wine' : 'not wine'); }
      await row.click();
      const pan = p.locator('.fall-drop[data-record-id="' + id + '"]'); await pan.locator('[data-incident-tab=followup]').click(); await p.waitForTimeout(200);
      const st = await pan.evaluate(e => Object.fromEntries([...e.querySelectorAll('[data-task-row]')].map(r => {
        const d = r.querySelector('.task-due'), c = d ? d.className : '', text = (d ? d.textContent : '') + ' ' + (d ? d.title : '');
        const state = (r.querySelector('.verified-stamp') || /\bdone\b/.test(c)) ? 'done' : (/\boverdue\b/.test(c) || /overdue/i.test(text)) ? 'overdue' : (d && d.getAttribute('datetime')) ? 'on-track' : 'verify';
        const wine = [r, ...r.querySelectorAll('.task-due, .tl')].some(x => getComputedStyle(x).color === 'rgb(184, 53, 90)');
        return [r.dataset.taskRow, { state, wine }];
      }).concat(
        // Post-fall series boxes: checked or N/A is done, otherwise open; a finished series is one finished row
        [...e.querySelectorAll('[data-assessment-check]')].map(i => [i.dataset.task, { state: i.checked ? 'done' : 'open', wine: false }]),
        [...e.querySelectorAll('.assessment-check.is-exempt')].map(b => [b.dataset.task, { state: 'done', wine: false }]))));
      if (await pan.locator('[data-assessment-complete]').count()) { const verified = pan.locator('details[data-followup-verified]'); if (await verified.count() && !await verified.evaluate(e => e.open)) await verified.locator(':scope > summary').click(); }
      const series = await pan.evaluate(e => { const done = e.querySelector('[data-assessment-complete]'), g = e.querySelector('section.followup-checks[data-assessment-record]');
        return { finished: !!done, count: ((g && g.querySelector('.assessment-count')) || {}).textContent || (done ? done.innerText : ''), firstBox: ((g && g.querySelector('.assessment-number')) || {}).textContent || null }; });
      const ws = E.followup.series[id];
      if (ws) {
        check('Series ' + id + ' finished', series.finished, ws.finished);
        contains('Series ' + id + ' count', series.count, ws.done + '/' + ws.total);
        if (ws.na) contains('Series ' + id + ' N/A', series.count, ws.na + ' N/A');
        if (!ws.finished) check('Series ' + id + ' first box', series.firstBox, ws.firstBox);
      }
      for (const [k, v] of Object.entries(E.followup.taskStates)) if (k.startsWith(id + ':')) {
        const key = k.split(':')[1], got = st[key] || (ws && ws.finished && /^(post_fall_assessment|followup_72h)/.test(key) ? { state: 'done', wine: false } : { state: 'missing', wine: false });
        check('Task ' + k, got.state, v);
        if (v === 'verify' || v === 'on-track' || v === 'done') check('Task ' + k + ' not wine', got.wine ? 'wine ' + WINE : 'not wine', 'not wine');
      }
      await row.click(); await p.waitForTimeout(150);
    }
    await settingsChecks(); // item 82: the 17 standard findings only, Fracture and Dislocation checked, care plan due the day of the fall
    }

    // Workbook and QAPI summary at 30 and 90 days
    await nav('dashboard');
    // Item 80: the downloads sit in the Download drop-down; older builds have the buttons on the page.
    const openDownload = async () => { if (await p.locator('#boarddownload').count()) await p.locator('#boarddownload').click(); };
    const workbook = async () => { await p.evaluate(() => { window.__blobs = []; }); await openDownload(); await p.locator('#boardxlsx').click(); await p.waitForFunction(() => window.__blobs.some(x => /sheet|octet/.test(x.type)), null, { timeout: 15000 });
      return p.evaluate(async () => { const bl = window.__blobs.find(x => /sheet|octet/.test(x.type)); const w = XLSX.read(new Uint8Array(await bl.arrayBuffer()), { type: 'array' }); return Object.fromEntries(w.SheetNames.map(n => [n, XLSX.utils.sheet_to_json(w.Sheets[n], { header: 1 })])); }); };
    const qapi = async () => { await p.evaluate(() => { window.print = () => {}; }); await openDownload(); await p.locator('#boardpdf').click(); await p.waitForTimeout(800);
      return p.evaluate(() => { const q = document.getElementById('qapi'); const tables = [...q.querySelectorAll('table')].map(t => [...t.rows].map(r => [...r.cells].map(c => c.innerText.trim())));
        const ot = q.querySelector('table.ontime-table'), ontime = ot ? [...ot.rows].map(r => [...r.cells].map(c => ({ text: c.innerText.trim(), wine: getComputedStyle(c).color === 'rgb(184, 53, 90)' || c.classList.contains('ontime-below') }))) : [];
        return { text: q.innerText, tables, ontime }; }); };
    const qRow = (q, label) => { for (const t of q.tables) for (const r of t) if (r[0] === label) return r; return null; };
    const n0 = v => num(String(v), /^(\d+)/);
    // Item 80 workbook: dates are Excel serials of the facility's wall clock; percentages are fractions shown as 0%.
    const serDate = v => new Date(Math.round((Number(v) - 25569) * 86400000));
    const serMonth = v => typeof v === 'number' ? serDate(v).toISOString().slice(0, 7) : v;
    const serDay = v => typeof v === 'number' ? serDate(v).toLocaleDateString('en-US', { month: 'short', day: 'numeric', timeZone: 'UTC' }) : v;
    const pct = v => typeof v === 'number' ? Math.round(v * 100) + '%' : v;
    const smv = (sm, ...labels) => (labels.map(l => sm[l]).find(Boolean) || []);

    // The comparison column in both exports follows the same coverage rule as the Dashboard.
    const comparison = (r, sm, q, x) => {
      if (x.previousCovered) {
        check('Workbook ' + r + ' previous falls', sm['Falls'] && sm['Falls'][1], x.previous.total);
        check('QAPI ' + r + ' previous falls', n0((qRow(q, 'Falls') || [])[2]), x.previous.total);
        contains('QAPI ' + r + ' previous dates', q.text, x.label.previous);
      } else {
        const pv = String(sm['Falls'] && sm['Falls'][1]);
        check('Workbook ' + r + ' previous period not covered', /not available/i.test(pv) || pv === '-' ? 'not shown' : 'printed ' + JSON.stringify(pv), 'not shown');
        contains('QAPI ' + r + ' comparison withheld', q.text, 'Comparison not available');
        check('QAPI ' + r + ' no percent change printed', /\([+\u2212-]\d+%\)/.test(q.text) ? 'printed a % change' : 'none', 'none');
      }
    };
    for (const r of ['30 days', '90 days']) {
      await setRange(r);
      const x = E.ranges[r];
      const wb = await workbook(); const sm = Object.fromEntries((wb.Summary || []).filter(row => row.length > 1).map(row => [row[0], row.slice(1)]));
      if (process.env.DUMP_WB && S.full && r === '30 days') require('node:fs').writeFileSync(process.env.DUMP_WB, JSON.stringify(wb));
      check('Workbook ' + r + ' falls', sm['Falls'] && sm['Falls'][0], x.total);
      const q = await qapi();
      check('QAPI ' + r + ' falls', n0((qRow(q, 'Falls') || [])[1]), x.total);
      if (S.full) {
        // Follow-up on time by item and unit (item 35), in the QAPI and the workbook
        const want = E.onTime[r], target = num(q.text, /On-time target: (\d+)%/);
        const head = (q.ontime[0] || []).map(c => c.text);
        check('QAPI ' + r + ' on-time columns', head.slice(1).join(','), want.units.concat(['All']).join(','));
        check('QAPI ' + r + ' on-time items', q.ontime.slice(1).map(row => row[0].text).join(','), want.rows.map(w => w.label).join(','));
        for (const w of want.rows) {
          const row = q.ontime.find(rr => rr[0].text === w.label) || [];
          check('QAPI ' + r + ' on-time ' + w.label, row.slice(1).map(c => c.text).join(' '), w.cells.join(' '));
          if (target !== null) check('QAPI ' + r + ' on-time ' + w.label + ' wine below target', row.slice(1).map(c => c.wine ? 'wine' : '.').join(' '), w.cells.map(v => v !== '-' && parseInt(v) < target ? 'wine' : '.').join(' '));
        }
        const ws = wb['Follow-up on time'] || wb.Summary || [], hi = ws.findIndex(rr => rr[0] === 'Follow-up item');
        check('Workbook ' + r + ' on-time columns', hi < 0 ? 'missing' : ws[hi].slice(1).join(','), want.units.concat(['All']).join(','));
        const end = ws.findIndex((rr, i) => i > hi && !rr.length), body = hi < 0 ? [] : ws.slice(hi + 1, end < 0 ? undefined : end);
        check('Workbook ' + r + ' on-time items', body.map(rr => rr[0]).join(','), want.rows.map(w => w.label).join(','));
        for (const w of want.rows) { const row = body.find(rr => rr[0] === w.label) || []; check('Workbook ' + r + ' on-time ' + w.label, row.slice(1).map(pct).join(' '), w.cells.join(' ')); }
      }
      contains('QAPI ' + r + ' period dates', q.text, x.label.current);
      comparison(r, sm, q, x);
      if (wb['Open items']) { // Item 80
        check('Workbook ' + r + ' sheets', Object.keys(wb).join(','), 'Summary,Open items,Falls,Flagged residents,Building action items,Patterns,Counts,Trend,Activity log');
        const many = smv(sm, 'Falls by residents who fell more than once'), once = smv(sm, 'Falls by residents who fell once');
        check('Workbook ' + r + ' falls by residents who fell more than once', many[0], x.multiFalls);
        check('Workbook ' + r + ' falls by residents who fell once', once[0], x.onceFalls);
        if (x.previousCovered) { check('Workbook ' + r + ' previous falls by residents who fell more than once', many[1], x.previous.multiFalls); check('Workbook ' + r + ' previous falls by residents who fell once', once[1], x.previous.onceFalls); }
        const fs2 = wb.Falls || [], fh = fs2.findIndex(rr => rr[0] === 'Date'), rows = fh < 0 ? [] : fs2.slice(fh + 1).filter(rr => rr.length);
        check('Workbook ' + r + ' Falls rows', rows.length, x.total);
        const at = rr => Number(rr[0]) + Number(rr[2] || 0);
        check('Workbook ' + r + ' Falls newest first', rows.every((rr, i) => !i || at(rows[i - 1]) >= at(rr)), true);
        check('Workbook ' + r + ' Falls Day matches Date', rows.every(rr => serDate(rr[0]).toLocaleDateString('en-US', { weekday: 'short', timeZone: 'UTC' }) === rr[1]), true);
      }
      if (!(S.full && r === '30 days')) continue;
      check('Workbook 30d major injury', sm['Falls with major injury'] && sm['Falls with major injury'][0], x.major);
      check('Workbook 30d hospital', smv(sm, 'Sent to hospital', 'Falls sent to hospital')[0], x.hospital);
      check('Workbook 30d witnessed', sm['Witnessed falls'] && sm['Witnessed falls'][0], x.witnessed);
      check('Workbook 30d repeat fallers', sm['Repeat fallers'] && sm['Repeat fallers'][0], Object.keys(E.repeatFallers).length);
      if (wb['Flagged residents']) { // The full scenario left the shared Flagged residents/Repeat fallers switch at 90 days; other scenarios keep its 30-day default.
        const fr = wb['Flagged residents'], fh = fr.findIndex(rr => rr[0] === 'Resident'), rows = fh < 0 ? [] : fr.slice(fh + 1).filter(rr => rr.length), h = fr[fh] || [];
        const ix = k => h.indexOf(k), flagWin = S.full ? '90' : '30', want = E.flagged(flagWin);
        check('Workbook Flagged residents order', rows.map(rr => rr[0]).join(','), E.flaggedOrder(flagWin).join(','));
        for (const rr of rows) { const name = rr[0], w = want[name] || { flags: [] }, rv = E.reviews[name], tg = 'Workbook Flagged residents ' + name;
          check(tg + ' flags', rr[ix('Flags')], w.flags.join('\n'));
          check(tg + ' reviewed', serDay(rr[ix('Reviewed')]), rv ? rv.short : '-');
          check(tg + ' falls since', rr[ix('Falls since')], rv ? rv.since : '-');
          const latest = E.latestFallExport(name);check(tg + ' latest fall PCC immediate action', rr[ix('Immediate action')], latest.immediate);check(tg + ' latest fall app-only intervention', String(rr[ix('Intervention')] || '-').split('\n').sort().join('\n'), latest.intervention); }
        const oi = wb['Open items'] || [], oh = oi.findIndex(rr => rr[0] === 'Unit'), orows = oh < 0 ? [] : oi.slice(oh + 1).filter(rr => rr.length);
        check('Workbook Open items rows', orows.length, E.followup.openRows);
        check('Workbook Open items falls with overdue items', new Set(orows.filter(rr => rr[6] === 'Overdue').map(rr => rr[1] + '|' + rr[3])).size, E.followup.fallsWithOverdue);
        check('Workbook Open items falls still open', new Set(orows.map(rr => rr[1] + '|' + rr[3])).size, E.followup.fallsStillOpen);
        const rank = { Overdue: 0, Due: 1, 'To verify': 2 };
        check('Workbook Open items order', orows.every((rr, i) => !i || rank[orows[i - 1][6]] < rank[rr[6]] || (rank[orows[i - 1][6]] === rank[rr[6]] && (typeof orows[i - 1][5] !== 'number' || typeof rr[5] !== 'number' || orows[i - 1][5] <= rr[5]))), true);
      }
      if (wb.Residents) { // Item 59: Residents sheet, Reviewed column: "m/d/yy Name", or ", fell again m/d/yy" when a fall came after the review; blank when never reviewed
        const rs = wb['Residents'] || [], hi = rs.length ? rs[0].indexOf('Reviewed') : -1;
        check('Workbook Residents Reviewed column', hi >= 0, true);
        if (hi >= 0) for (const r of rs.slice(1)) { const name = r[0]; if (!name) continue; check('Workbook Residents ' + name + ' reviewed', String(r[hi] == null ? '' : r[hi]), E.reviews[name] ? E.reviews[name].excel : ''); }
        // Item 63: What we changed, Owner and Date come from the review; a resident with no review keeps an older file's note. Item 68: local m/d/yy.
        const ci = rs.length ? rs[0].indexOf('What we changed') : -1, oi = rs.length ? rs[0].indexOf('Owner') : -1, di = rs.length ? rs[0].indexOf('Date') : -1;
        check('Workbook Residents note columns', [ci, oi, di].every(i => i >= 0), true);
        const cell = (r, i) => String(r[i] == null ? '' : r[i]);
        if (ci >= 0 && oi >= 0 && di >= 0) for (const r of rs.slice(1)) { const name = r[0], w = E.residentNotes[name]; if (!name || !w) continue;
          check('Workbook Residents ' + name + ' what we changed', cell(r, ci), w.changed); check('Workbook Residents ' + name + ' owner', cell(r, oi), w.owner); check('Workbook Residents ' + name + ' date', cell(r, di), w.date); }
      }
      if (!wb.Residents) check('Workbook Patterns columns', ((wb.Patterns || []).find(rr => rr[0] === 'Pattern') || []).join(','), 'Pattern,What Patterns shows,Residents,Incidents,Building action items');
      else { // Item 68: Patterns sheet note Date is the local date as m/d/yy (notes are stored in UTC). Only cards that show get rows.
        const ps = wb['Patterns'] || [], hr = ps.findIndex(r => r[0] === 'Pattern'), h = hr >= 0 ? ps[hr] : [];
        const fi = h.indexOf('What we found'), ci = h.indexOf('What we changed'), oi = h.indexOf('Owner'), di = h.indexOf('Date');
        const seen = new Set();
        for (const r of ps.slice(hr + 1)) { const found = r[fi], w = E.patternNotes[found]; if (!w) continue; const tag2 = 'Workbook Patterns note "' + found + '"';
          if (!seen.has(found)) { check(tag2 + ' changed', String(r[ci] || ''), w.changed); check(tag2 + ' owner', String(r[oi] || ''), w.owner); }
          check(tag2 + ' date', String(r[di] == null ? '' : r[di]), w.date); seen.add(found); }
        check('Workbook Patterns shows seeded shift and unit notes', ['shift', 'unit'].every(k => [...seen].some(s => s.includes(k === 'shift' ? 'shift' : 'Unit'))), true);
        // QAPI Pattern notes (item 47; columns from items 81 and 81a) list every card review saved inside the period:
        // Pattern | Reviewed | Findings | Action items | Owner | Due date | Status. Reviewed is the save date, m/d/yy.
        const qn = q.tables.find(t => t[0] && t[0][0] === 'Pattern' && t[0].includes('Reviewed')) || [], qh = qn[0] || [];
        const qf = qh.indexOf('Findings'), qr = qh.indexOf('Reviewed');
        for (const [found, w] of Object.entries(E.patternNotes)) { const row = qn.find(rr => rr[qf] === found); check('QAPI pattern note "' + found + '" reviewed', row ? row[qr] : 'missing', w.date); }
      }
      const bedsRow = Object.keys(sm).find(k => /bed/i.test(k)); check('Workbook bed term', bedsRow ? (/licensed/i.test(Object.keys(sm).filter(k => /bed/i.test(k)).join(' ')) ? 'licensed' : 'certified') : 'none', 'certified');
      const trend0 = wb.Trend || [[]], mh = trend0.findIndex(row => row[0] === 'Month'), mEnd = trend0.findIndex((row, i) => i > mh && !row.length);
      const trend = mh > 0 ? [trend0[mh]].concat(trend0.slice(mh + 1, mEnd < 0 ? undefined : mEnd).map(row => [serMonth(row[0])].concat(row.slice(1)))) : trend0;
      const tIdx = trend[0].indexOf('Falls'), months = trend.slice(1).map(row => row[0]);
      check('Trend months', months.join(','), Object.keys(E.monthFalls).sort().join(','));
      for (const [m, v] of Object.entries(E.monthFalls)) { const row = trend.find(t => t[0] === m); check('Trend ' + m + ' falls', row ? row[tIdx] : null, v); }
      if (wb.Residents) { const res = wb.Residents, h = res[0], wi = h.indexOf('2-hour window'); // the item 80 workbook has no Residents sheet
        for (const row of res.slice(1)) check('Workbook window ' + row[0], row[wi] ? 'named' : 'blank', E.windows[row[0]]); }
      check('QAPI 30d major injury', n0((qRow(q, 'Falls with major injury') || [])[1]), x.major);
      check('QAPI 30d any injury', n0((qRow(q, 'Falls with any injury') || [])[1]), x.anyInjury);
      check('QAPI 30d hospital', n0((qRow(q, 'Sent to hospital') || [])[1]), x.hospital);
      check('QAPI 30d residents who fell', n0((qRow(q, 'Residents who fell') || [])[1]), x.residents);
      check('QAPI 30d repeat fallers', n0((qRow(q, 'Repeat fallers') || [])[1]), Object.keys(E.repeatFallers).length);
      contains('QAPI 30d unknown-injury line', q.text, 'Injury not documented: ' + x.unknownInjury + ' of ' + x.total);
      check('QAPI 30d follow-up on time %', num(q.text, /(\d+)% of follow-up action items were done on time/), E.followup.onTimePercent);
      check('QAPI 30d bed term', /licensed/i.test(q.text) ? 'licensed' : 'certified', 'certified');
      check('QAPI 30d repeat definition', /3 or more falls by one resident in the period/.test(q.text) ? 'old definition' : 'facility rule', 'facility rule');
    }
    check('No page errors', errors.length, 0);
    await cx.close();
  } finally { await b.close(); }
}

(async () => {
  for (const S of SCENARIOS.slice(0, Number(process.env.ACC_SCENARIOS) || SCENARIOS.length)) await run(S); // ACC_SCENARIOS=1 runs only the first, for quick work on the test
  console.log((fails.length ? 'FAIL' : 'PASS') + ': data accuracy, ' + passes.length + ' of ' + (passes.length + fails.length) + ' checks match across ' + CLOCKS.length + ' clock times, ' + SCENARIOS.filter(x => x.coverageEnd).length + ' report-coverage scenarios and ' + SCENARIOS.filter(x => x.item82).length + ' item 82 scenarios.');
  for (const f of fails) console.log('  MISMATCH ' + f);
  if (process.env.ACC_SHOW) for (const f of passes) if (new RegExp(process.env.ACC_SHOW).test(f)) console.log('  ok ' + f); // e.g. ACC_SHOW=Workbook lists the matching checks
  if (fails.length) process.exitCode = 1;
})().catch(e => { console.error(e.stack); process.exitCode = 1; });
