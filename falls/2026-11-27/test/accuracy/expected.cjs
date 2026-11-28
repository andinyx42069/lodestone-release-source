// Independent expected numbers for the accuracy dataset.
// Written from docs/CLINICAL-RULES.md, the Nov 6 2026 release decisions and the on-screen labels, never from app code.
// Run with TZ=America/New_York. Pass a clock as NOW=<ISO> to compute for another time on the same date.
'use strict';
const D = require('./dataset.cjs');
const { LIVE_SINCE, COVERAGE_START } = D;
const NOW = process.env.NOW || D.NOW;
// A scenario can move where the imported reports stop (COVERAGE_END) and keep only what those reports could contain (STALE=1).
const COVERAGE_END = process.env.COVERAGE_END || D.COVERAGE_END;
// Item 82 scenario: ITEM82=1 adds its falls; MAJOR_FINDINGS (JSON) is the saved Settings choice; CAREPLAN_DAYS a saved care plan deadline.
const ITEM82 = !!process.env.ITEM82;
const FINDINGS = process.env.MAJOR_FINDINGS ? JSON.parse(process.env.MAJOR_FINDINGS) : ['Fracture', 'Dislocation'];
const incidents = D.incidentsFor({ coverageEnd: COVERAGE_END, stale: !!process.env.STALE, item82: ITEM82 });
const now = Date.parse(NOW), DAY = 864e5;
const t = f => new Date(f.dateTime).getTime();
const dayOf = ms => { const d = new Date(ms); return d.getFullYear() * 10000 + (d.getMonth() + 1) * 100 + d.getDate(); };
const today = dayOf(now);
const today0 = (() => { const d = new Date(now); d.setHours(0, 0, 0, 0); return d.getTime(); })();
const addDays = (ms, days) => { const d = new Date(ms); d.setDate(d.getDate() + days); return d.getTime(); };
const isFall = f => f.section === 'Witnessed Fall' || f.section === 'Unwitnessed Fall';
const falls = incidents.filter(isFall);
const shortDate = ms => new Date(ms).toLocaleDateString('en-US', { month: 'short', day: 'numeric' });

// "N days" = the N calendar dates ending today, inclusive. Previous period = the N calendar dates before, fixed all day.
const windowFor = days => { const start = addDays(today0, -(days - 1)); return { start, end: now, prevStart: addDays(start, -days), prevEnd: start }; };
const inCurrent = days => { const w = windowFor(days); return f => t(f) >= w.start && t(f) <= w.end; };
const inPrevious = days => { const w = windowFor(days); return f => t(f) >= w.prevStart && t(f) < w.prevEnd; };
// Comparisons need the reports to cover every calendar date from the first date of the previous period through yesterday:
// the whole previous period, and reports that reach at least yesterday. A date counts as covered when the reports reach it at all.
const coveredDates = (() => { const out = new Set(), e = Date.parse(COVERAGE_END); for (let d = new Date(COVERAGE_START).setHours(0, 0, 0, 0); d <= e; d = addDays(d, 1)) out.add(dayOf(d)); return out; })();
const prevCovered = days => { const yesterday = addDays(today0, -1); for (let d = windowFor(days).prevStart; d <= yesterday; d = addDays(d, 1)) if (!coveredDates.has(dayOf(d))) return false; return true; };
const label = days => { const w = windowFor(days); return { current: shortDate(w.start) + ' to ' + shortDate(w.end), previous: shortDate(w.prevStart) + ' to ' + shortDate(w.prevEnd - 1) }; };

const NO_INJURY = /^(none|no injury|no apparent injury|no injury noted)$/i;
// Item 82: PCC's 17 standard injury labels, in the order Settings lists them. A type the report has that is not one of them is
// kept by the parser as "Unknown injury label: X", running to the end of the field. Its plain labels are X split on commas and
// trimmed; Select One, not_documented and the none values are left out; case and spacing differences are one type.
const STANDARD_INJURIES = ['Other (Describe)', 'Skin Tear', 'Reddened Area', 'Abrasion', 'Bruise', 'Laceration', 'Fracture', 'Dislocation', 'Hematoma', 'Swelling', 'Burn', 'Rash', 'Pain', 'Blister', 'Cut', 'Scratch', 'Bump'];
const injuryKey = v => String(v || '').trim().replace(/\s+/g, ' ').toLowerCase();
const isStandard = l => STANDARD_INJURIES.some(s => injuryKey(s) === injuryKey(l));
const injuryLabels = values => {
  const out = [], seen = new Set();
  (values || []).forEach(v => { const m = /^Unknown injury label:\s*/i.exec(String(v)); (m ? String(v).slice(m[0].length).split(',') : [String(v)]).forEach(x => {
    const l = x.trim(), k = injuryKey(l); if (!k || /^(not_documented|select one|none|no injury|no apparent injury|no injury noted)$/.test(k) || seen.has(k)) return; seen.add(k); out.push(l); }); });
  return out;
};
// Major injury = a finding checked in Settings (default Fracture and Dislocation), compared as plain labels, or an individual decision.
// A fall whose report has an unknown label and no checked finding keeps "Injury not documented" (Andi, Nov 11).
const injuryKind = f => {
  const v = (f.injuryNoted || []).map(x => String(x).trim()).filter(Boolean);
  if (f.majorInjuryDecision) return f.majorInjuryDecision.value ? 'major' : (v.length && v.every(x => NO_INJURY.test(x)) ? 'none' : 'minor');
  if (injuryLabels(v).some(l => FINDINGS.some(s => injuryKey(s) === injuryKey(l)))) return 'major';
  if (!v.length || v.some(x => /^select one$/i.test(x) || /^Unknown injury label:/i.test(x))) return 'unknown';
  if (v.every(x => NO_INJURY.test(x))) return 'none';
  if (injuryLabels(v).every(l => !isStandard(l))) return 'unknown';
  return 'minor';
};
const shift = f => { const h = new Date(t(f)).getHours(); return h >= 7 && h < 15 ? 'Day' : h >= 15 && h < 23 ? 'Evening' : 'Night'; };
const count = (arr, fn) => arr.reduce((o, f) => (o[fn(f)] = (o[fn(f)] || 0) + 1, o), {});

function summary(sel) {
  const s = falls.filter(sel);
  return {
    total: s.length, major: s.filter(f => injuryKind(f) === 'major').length,
    anyInjury: s.filter(f => ['major', 'minor'].includes(injuryKind(f))).length,
    unknownInjury: s.filter(f => injuryKind(f) === 'unknown').length,
    hospital: s.filter(f => f.sentToHosp).length,
    witnessed: s.filter(f => f.section === 'Witnessed Fall').length, unwitnessed: s.filter(f => f.section === 'Unwitnessed Fall').length,
    units: count(s, f => f.unit), shifts: count(s, shift), allIncidents: incidents.filter(sel).length,
    residents: Object.keys(count(s, f => f.resident)).length,
    // Item 80: the Excel Summary splits Falls into falls by residents with 2 or more falls in these dates and falls by residents with
    // one, each period counted on its own; the first row's note gives the number of residents ("By 7 residents").
    ...(() => { const by = count(s, f => f.resident), many = Object.values(by).filter(n => n > 1);
      return { multiFalls: many.reduce((a, n) => a + n, 0), multiResidents: many.length, onceFalls: Object.values(by).filter(n => n === 1).length }; })(),
  };
}

// Repeat fallers follow the selected dates (item 32): a resident is a repeat faller in those dates when any of their falls in those
// dates was the 2nd within 7 calendar dates or the 3rd within 30, counting their earlier falls even before the dates.
// "Within N calendar dates" for a fall = from midnight N-1 dates before the fall's date up to the fall itself.
const pastFalls = falls.filter(f => t(f) <= now);
const byResident = pastFalls.reduce((o, f) => ((o[f.resident] = o[f.resident] || []).push(f), o), {});
Object.values(byResident).forEach(a => a.sort((x, y) => t(x) - t(y)));
const within = (f, g, days) => t(g) <= t(f) && t(g) >= addDays(new Date(t(f)).setHours(0, 0, 0, 0), -(days - 1));
// Item 43: the hover on "Rule met" gives the stretch behind each count: the 7-day (or 30-day) lookback that produced the count shown,
// from its earliest fall to the fall it ends on, the latest such fall when several give the same top count.
// Item 49: the falls in those stretches are the ones that count. The chips list the falls in the dates plus earlier falls (before the
// dates) that count, most recent first (m/d). Falls in the dates that are in no stretch are grey. The Falls count is falls in the dates.
const MON = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const monDay = f => { const d = new Date(t(f)); return MON[d.getMonth()] + ' ' + d.getDate(); };
const slash = f => { const d = new Date(t(f)); return (d.getMonth() + 1) + '/' + d.getDate(); };
function repeatIn(sel) {
  const out = {};
  for (const [r, all] of Object.entries(byResident)) {
    const chosen = all.filter(sel); if (!chosen.length) continue;
    let b7 = 0, b30 = 0, end7 = null, end30 = null;
    for (const f of chosen) {
      const n7 = all.filter(g => within(f, g, 7)).length, n30 = all.filter(g => within(f, g, 30)).length;
      if (n7 >= b7) { b7 = n7; end7 = f; } if (n30 >= b30) { b30 = n30; end30 = f; }
    }
    if (b7 < 2 && b30 < 3) continue;
    const stretches = [], counted = new Set();
    for (const [met, n, end, days] of [[b7 >= 2, b7, end7, 7], [b30 >= 3, b30, end30, 30]]) {
      if (!met) continue;
      const span = all.filter(g => within(end, g, days)), first = span[0];
      stretches.push(n + ' in ' + days + ' days: ' + monDay(first) + (dayOf(t(first)) === dayOf(t(end)) ? '' : ' to ' + monDay(end)));
      span.forEach(g => counted.add(g));
    }
    const desc = (a, b) => t(b) - t(a), chips = [...chosen, ...[...counted].filter(g => !sel(g))].sort(desc);
    out[r] = { falls: chosen.length, reason: (b7 >= 2 ? b7 + ' in 7 days' : '') + (b7 >= 2 && b30 >= 3 ? ', ' : '') + (b30 >= 3 ? b30 + ' in 30 days' : ''),
      met7: b7 >= 2, met30: b30 >= 3, stretch: stretches, chips: chips.map(slash), grey: chosen.filter(g => !counted.has(g)).sort(desc).map(slash),
      chipsMon: chips.map(monDay) }; // item 83: the same falls, listed when a resident is opened, by date as "Nov 7"
  }
  return out;
}

// Repeat circumstances (items 34 and 37): two falls within 30 calendar dates sharing at least two kinds of circumstance among shift,
// a location other than the resident's own room, activity (situational factor) and environmental factor, with the later fall in the
// Patterns dates (item 45: the last 30 calendar dates, not before the follow-up start; the Dashboard range does not change it). Blank, None and similar are not circumstances. The resident's own room is where most falls happen, so it is never a
// circumstance: it does not count toward the two and is not listed under "Same each time" (Nov 7 2026 decision; shift still counts).
// The card lists the matching falls plus the resident's other falls in the dates; "Same each time" is every circumstance shared by two
// or more of the listed falls, with "(n of N)" when 3 or more falls are listed.
const NOT_A_VALUE = /^(?:none|not provided|not documented|not applicable|other(?:\s*\(describe\))?\s*:?|unknown|n\/a|-|no location)$/i;
// Own room as PCC and nurses write it: "Resident room", "Resident's Room", "Residents room", "Own room", "Room". A room that names a
// place ("Resident's Bathroom", "Dining room") is a specific location and still counts.
const OWN_ROOM = /^(?:resident(?:['’]?s['’]?)?|own)? ?room$/i;
function circumstances(f) {
  const out = [], add = (kind, v) => { v = String(v || '').trim().replace(/\s+/g, ' '); if (!v || NOT_A_VALUE.test(v)) return; if (kind === 'location' && OWN_ROOM.test(v)) return; const key = kind + ':' + v.toLowerCase(); if (!out.some(x => x.key === key)) out.push({ kind, value: v, key }); };
  add('shift', shift(f)); add('location', f.location);
  ['sit', 'env'].forEach(k => String((f.narrative || {})[k] || '').split(/[;\n,]+/).forEach(v => add(k, v)));
  return out;
}
const md = f => { const d = new Date(t(f)); return (d.getMonth() + 1) + '/' + d.getDate(); };
function repeatCircumstances(sel) {
  const out = {};
  for (const [r, all] of Object.entries(byResident)) {
    const hit = new Set();
    all.forEach((later, i) => { if (!sel(later)) return; for (let j = 0; j < i; j++) {
      if (!within(later, all[j], 30)) continue;
      const a = circumstances(later), b = circumstances(all[j]), kinds = new Set(a.filter(x => b.some(y => y.key === x.key)).map(x => x.kind));
      if (kinds.size >= 2) { hit.add(later); hit.add(all[j]); }
    } });
    if (!hit.size) continue;
    const listed = all.filter(f => hit.has(f) || sel(f)); if (listed.length < 2) continue;
    const shared = {};
    listed.forEach(f => circumstances(f).forEach(c => { (shared[c.key] = shared[c.key] || { value: c.value, n: 0 }).n++; }));
    const days = Math.round((Date.UTC(...ymd(listed[listed.length - 1])) - Date.UTC(...ymd(listed[0]))) / DAY);
    // Item 82: "Intervention entered" is the change entered most recently on any fall in the row, by when it was entered: each
    // confirmed change ("Interventions appropriate?" No, with a Changed to) and a planned one not yet confirmed. Same moment: the later
    // fall's. "-" when there is none. Undo of a planned change brings back the one before it.
    const changes = listed.flatMap((f, i) => [
      ...(f.fallsReviewHistory || []).filter(e => e.answer === 'change' && String(e.changedTo || '').trim()).map(e => ({ at: Date.parse(e.at), i, text: e.changedTo, planned: false })),
      ...(f.tasks || []).filter(x => x.key === 'falls_review' && x.reviewPending && String(x.reviewPending.changedTo || '').trim()).map(x => ({ at: Date.parse(x.reviewPending.at), i, text: x.reviewPending.changedTo, planned: true }))]);
    const latest = a => (a.slice().sort((x, y) => y.at - x.at || y.i - x.i)[0] || { text: '-' }).text;
    out[r] = { dates: listed.map(md).join(' · '), sub: listed.length === 2 ? days + ' day' + (days === 1 ? '' : 's') + ' apart' : '', // item 85: no "N falls" line
      same: Object.values(shared).filter(c => c.n >= 2).map(c => c.value + (listed.length >= 3 ? ' (' + c.n + ' of ' + listed.length + ')' : '')).sort(),
      intervention: latest(changes), interventionAfterUndo: latest(changes.filter(c => !c.planned)) };
  }
  return out;
}
const ymd = f => { const d = new Date(t(f)); return [d.getFullYear(), d.getMonth(), d.getDate()]; };

// Day-of-fall items are verified, not scheduled: no due date, shown as "to verify" until done, never overdue, left out of every
// overdue, due-today and on-time count. The key decides, whatever due value a saved file carries.
// Items with a deadline after the fall: overdue starts the day after the due date. Due today is on track.
// Confirmed on or before the due date's day is on time. A fall is still open while any item, a verify item included, is open.
const VERIFY_KEYS = ['neuro_review', 'post_fall_assessment', 'fall_risk', 'transfer_assessment', 'md_notified', 'family_notified', 'post_fall_huddle']; // post_fall_huddle: item 77d, day-of-fall
// Post-fall assessments (item 28) are one series: the assessment right after the fall ("Fall") and the checks after it.
const SERIES_KEYS = ['post_fall_assessment', 'followup_72h'];
const isSeries = x => SERIES_KEYS.includes(x.key);
const isVerify = x => VERIFY_KEYS.includes(x.key);
const tracked = falls.filter(f => t(f) >= new Date(LIVE_SINCE).getTime() && (f.tasks || []).length);
const dueDay = x => dayOf(new Date(x.due).getTime());
const taskState = x => x.status !== 'open' ? 'done' : isVerify(x) ? 'verify' : dueDay(x) < today ? 'overdue' : 'on-track';
function followup() {
  const open = f => f.tasks.filter(x => x.status === 'open');
  const openDeadline = f => open(f).filter(x => !isVerify(x));
  const pastDue = tracked.flatMap(f => f.tasks).filter(x => !isVerify(x) && dueDay(x) < today);
  const onTime = pastDue.filter(x => x.status !== 'open' && x.confirmedAt && dayOf(Date.parse(x.confirmedAt)) <= dueDay(x)).length;
  return {
    fallsWithOverdue: tracked.filter(f => openDeadline(f).some(x => dueDay(x) < today)).length,
    fallsDueToday: tracked.filter(f => openDeadline(f).some(x => dueDay(x) === today)).length,
    fallsStillOpen: tracked.filter(f => open(f).length).length,
    onTimePercent: pastDue.length ? Math.round(100 * onTime / pastDue.length) : null,
    taskStates: Object.fromEntries(tracked.flatMap(f => f.tasks.map(x => [f.recordId + ':' + x.taskId, isSeries(x) ? (x.status !== 'open' ? 'done' : 'open') : taskState(x)]))),
    // Each series: done = confirmed, N/A = not required, finished when nothing is open; the first box is "Fall".
    series: Object.fromEntries(tracked.filter(f => f.tasks.some(isSeries)).map(f => { const s = f.tasks.filter(isSeries);
      return [f.recordId, { done: s.filter(x => x.status === 'confirmed').length, na: s.filter(x => x.status === 'not_required').length, total: s.length,
        finished: s.every(x => x.status !== 'open'), firstBox: s.some(x => x.key === 'post_fall_assessment') ? 'Fall' : '1' }]; })),
    // Item 80: the Excel Open items sheet has one row per open item, the post-fall series as one row, by status.
    openRows: tracked.reduce((a, f) => a + open(f).filter(x => !isSeries(x) && x.key !== 'report_closed').length + (open(f).some(isSeries) ? 1 : 0), 0),
    openOverdueFalls: tracked.filter(f => openDeadline(f).some(x => dueDay(x) < today)).map(f => f.recordId).length,
    // Log Follow-up column (items 25 and 28): done/total, the series counting as one item, wine when the fall has an overdue item.
    logCell: Object.fromEntries(tracked.map(f => { const s = f.tasks.filter(isSeries), other = f.tasks.filter(x => !isSeries(x) && x.key !== 'report_closed');
      const total = other.length + (s.length ? 1 : 0), done = other.filter(x => x.status !== 'open').length + (s.length && s.every(x => x.status !== 'open') ? 1 : 0);
      return [f.recordId, { text: done + '/' + total, overdue: openDeadline(f).some(x => dueDay(x) < today) }]; })),
  };
}

// Follow-up on time by item and unit (item 35), for the selected dates. Rows are the follow-up items with deadlines, named as nurses
// see them; columns are every unit with falls plus All. A cell counts items due on a date in the selected dates and before today:
// due today is still on track, so it is not yet on time or late, the same as the overall on-time percentage. Done on or before the
// due date (N/A by its recorded date) is on time. "-" when nothing was due.
const ITEM_NAMES = { careplan: 'Care plan reviewed and updated', kardex: 'Kardex reviewed and updated', /* item 75 rename */ followup_72h: 'Post-fall assessments', neuro_sheet: 'Neuro checks', falls_review: 'Interventions appropriate?', rca: 'Root cause analysis' };
function onTimeTable(firstMs) {
  const first = dayOf(firstMs), unitOf = f => String(f.unit || '').trim() || 'No unit';
  const units = [...new Set(falls.map(unitOf))].sort(), rows = {};
  tracked.forEach(f => f.tasks.filter(x => !isVerify(x) && x.due).forEach(x => {
    const r = rows[x.key] || (rows[x.key] = { label: ITEM_NAMES[x.key] || x.key, cells: {}, all: { due: 0, done: 0 } });
    const d = dueDay(x); if (d < first || d >= today) return;
    const c = r.cells[unitOf(f)] || (r.cells[unitOf(f)] = { due: 0, done: 0 }), ok = x.status !== 'open' && x.confirmedAt && dayOf(Date.parse(x.confirmedAt)) <= d;
    c.due++; r.all.due++; if (ok) { c.done++; r.all.done++; }
  }));
  const pct = c => c && c.due ? Math.round(100 * c.done / c.due) + '%' : '-';
  return { units, rows: Object.values(rows).sort((a, b) => a.label.localeCompare(b.label)).map(r => ({ label: r.label, cells: units.map(u => pct(r.cells[u])).concat([pct(r.all)]) })) };
}

// Documentation discrepancies for the falls in a range, plus "Dated in the future" whatever the range.
function docIssues(sel) {
  const s = incidents.filter(sel), blank = v => !String(v || '').trim(), has = (f, c) => (f.dq || []).includes(c);
  const pdf = s.filter(f => !f.excelOnly); // narrative checks need the PDF
  return {
    'Open more than 2 weeks': s.filter(f => f.reportStatus === 'open' && now - t(f) > 14 * DAY).length,
    'Injury not answered': s.filter(f => has(f, 'DQ1_select_one')).length,
    'Unwitnessed marked witnessed': s.filter(f => has(f, 'DQ5_unwitnessed_marked')).length,
    'No factor picked': pdf.filter(f => [f.narrative.env, f.narrative.phys, f.narrative.sit].every(v => blank(v) || /^none$/i.test(String(v).trim()))).length,
    'Notes blank': pdf.filter(f => blank(f.narrative.notes) || /^not provided$/i.test(f.narrative.notes.trim())).length,
    'Location blank': s.filter(f => has(f, 'DQ6_no_location')).length,
    'Dated in the future': incidents.filter(f => t(f) > now).length,
  };
}

// Residents sheet (downloaded at 30 days): a 2-hour window is named only when half or more of the resident's falls in the range share it.
function sharedWindows() {
  const by = {};
  for (const f of falls.filter(inCurrent(30))) (by[f.resident] = by[f.resident] || []).push(new Date(t(f)).getHours() + new Date(t(f)).getMinutes() / 60);
  const out = {};
  for (const [r, hs] of Object.entries(by)) {
    let best = 0;
    for (let s = 0; s < 24; s++) best = Math.max(best, hs.filter(h => ((h - s + 24) % 24) < 2).length);
    out[r] = best * 2 >= hs.length ? 'named' : 'blank';
  }
  return out;
}

const ranges = {};
for (const d of [7, 30, 90]) ranges[d + ' days'] = Object.assign(summary(inCurrent(d)), { previous: summary(inPrevious(d)), previousCovered: prevCovered(d), label: label(d) });
ranges['All dates'] = summary(f => t(f) <= now);
const monthFalls = count(falls.filter(f => t(f) <= now), f => f.dateTime.slice(0, 7));

const out = {
  now: NOW, ranges, followup: followup(),
  repeatFallers: repeatIn(inCurrent(30)), repeat90: repeatIn(inCurrent(90)), repeatAll: repeatIn(() => true),
  circumstances30: repeatCircumstances(f => t(f) >= windowFor(30).start && t(f) <= now), // item 69: Patterns dates no longer start at the follow-up start
  onTime: { '30 days': onTimeTable(windowFor(30).start), '90 days': onTimeTable(windowFor(90).start) },
  docIssues30: docIssues(inCurrent(30)),
  residentsWhoFell: ranges['All dates'].residents, windows: sharedWindows(), monthFalls,
};
if (require.main === module) console.log(JSON.stringify(out, null, 1));
// Item 59: a resident is reviewed when the DON's review covered their latest fall. A fall after "through" puts them back on the list
// with "Reviewed m/d, fell again m/d" (review date, first fall after the review). Need review = residents meeting the rule, not reviewed.
const residentOfKey = k => { const id = k.replace(/^id:/, '').toLowerCase(); const f = pastFalls.find(x => String(x.residentId).toLowerCase() === id); return f && f.resident; };
const mdRv = ms => { const d = new Date(ms); return (d.getMonth() + 1) + '/' + d.getDate(); };
const mdy = ms => { const d = new Date(ms); return (d.getMonth() + 1) + '/' + d.getDate() + '/' + String(d.getFullYear()).slice(2); };
out.reviews = {};
for (const [k, r] of Object.entries(D.REVIEWS)) {
  const name = residentOfKey(k); if (!name) continue;
  const after = (byResident[name] || []).filter(f => t(f) > Date.parse(r.through)).sort((a, b) => t(a) - t(b));
  out.reviews[name] = after.length
    ? { state: 'again', line: 'Reviewed ' + mdRv(Date.parse(r.at)) + ', fell again ' + mdRv(t(after[0])), excel: mdy(Date.parse(r.at)) + ' ' + r.by + ', fell again ' + mdy(t(after[0])) }
    : { state: 'reviewed', excel: mdy(Date.parse(r.at)) + ' ' + r.by };
}
out.reviewed = name => !!(out.reviews[name] && out.reviews[name].state === 'reviewed');
// Item 63: the saved review shows when the resident is opened on the Repeat fallers tab (reviewed or fell again): Reviewed "m/d/yy Name",
// What we changed, Owner; an empty field is left out. The Residents sheet fills What we changed, Owner and Date from the review; a resident
// with no review keeps an older file's note there. Item 68: every note date in the Excel is the local date as m/d/yy.
for (const [k, r] of Object.entries(D.REVIEWS)) {
  const name = residentOfKey(k); if (!name || !out.reviews[name]) continue;
  out.reviews[name].note = { reviewed: mdy(Date.parse(r.at)) + ' ' + r.by, changed: r.changed || null, owner: r.owner || null };
}
// Item 83: Flagged residents and the Incident log list. Reviewed shows the review date ("Oct 21"); Falls since counts falls after the
// review's "through"; the fall the review covered carries the review date when the resident is opened. Older single-object reviews
// show their "changed" as What was done. Flags: Major injury first (an active major classification in the card's current window,
// approved Nov 17), Repeat fall (the card's window), New admission (none here: the dataset has no admission dates), then Repeat
// circumstances (the Patterns list). Need review = flagged and not reviewed. Order: need review first, then newest fall first.
for (const [k, r] of Object.entries(D.REVIEWS)) {
  const name = residentOfKey(k); if (!name || !out.reviews[name]) continue;
  Object.assign(out.reviews[name], { short: monDay({ dateTime: r.at }), throughDay: monDay({ dateTime: r.through }), changed: r.changed || '',
    since: (byResident[name] || []).filter(f => t(f) > Date.parse(r.through)).length });
}
out.lastFall = name => { const a = byResident[name] || []; return a.length ? t(a[a.length - 1]) : 0; };
// The November 19 split export uses the latest fall, independently of the resident-review snapshot.
// This oracle reads only this synthetic dataset: the PCC action is separate from local entries.
out.residentFallHistory = name => (byResident[name] || []).slice().reverse().map(monDay);
out.latestFallExport = name => {
  const a = byResident[name] || [], f = a[a.length - 1];
  if (!f) return { immediate: '-', intervention: '-' };
  const removed = (f.interventionRemovals || []), entries = [];
  for (const e of f.fallsReviewHistory || []) if (['change', 'not_fit'].includes(e.answer) && !e.undoneAt && String(e.changedTo || '').trim()) entries.push({ source: e.answer === 'not_fit' ? 'review' : 'changed', text: e.changedTo });
  for (const task of f.tasks || []) if (task.key === 'falls_review' && task.reviewPending && String(task.reviewPending.changedTo || '').trim()) entries.push({ source: 'planned', text: 'Planned (not confirmed): '+task.reviewPending.changedTo });
  for (const e of f.interventions || []) if (!e.removedAt && String(e.text || '').trim()) entries.push({ source: 'added', text: e.text });
  const visible = entries.filter(e => !removed.some(r => r.source === e.source && r.text === e.text));
  return { immediate: String((f.narrative || {}).action || '').trim() || '-', intervention: visible.map(e => e.text).sort().join('\n') || '-' };
};
out.flagged = win => {
  const rep = win === '90' ? out.repeat90 : out.repeatFallers, o = {};
  const major = new Set(falls.filter(inCurrent(Number(win))).filter(f => !f.voided && !f.suspect && injuryKind(f) === 'major').map(f => f.resident));
  for (const n of new Set([...major, ...Object.keys(rep), ...Object.keys(out.circumstances30)]))
    o[n] = { flags: [major.has(n) && 'Major injury', rep[n] && 'Repeat fall', out.circumstances30[n] && 'Repeat circumstances'].filter(Boolean), need: !out.reviewed(n) };
  return o;
};
out.flaggedOrder = win => Object.keys(out.flagged(win)).sort((a, b) => (!out.reviewed(b) - !out.reviewed(a)) || (out.lastFall(b) - out.lastFall(a)));
out.residentNotes = {};
for (const name of Object.keys(byResident)) {
  const k = Object.keys(D.REVIEWS).find(x => residentOfKey(x) === name), r = k && D.REVIEWS[k];
  const rid = (pastFalls.find(f => f.resident === name) || {}).residentId, old = D.NOTES['pattern:repeat:' + rid];
  out.residentNotes[name] = r ? { changed: r.changed, owner: r.owner, date: mdy(Date.parse(r.at)) }
    : old ? { changed: old.changed, owner: old.owner, date: mdy(Date.parse(old.at)) } : { changed: '', owner: '', date: '' };
}
// Items 69 and 70: Patterns shift and unit cards. Patterns dates are the last 30 calendar dates (the reports start Aug 1, so the full
// 30); the period before is the 30 dates before that, every imported fall, with no cut at the follow-up start. When the reports do not
// cover the period before through yesterday (the Dashboard's comparison rule), the comparison parts do not fire.
// Shift: 8 or more falls; a shift with 5 or more and more than half ("Most falls are on"), or up 10 points or more in share ("Falls
// are increasing on", line adds ", up from q%"). Unit: 5 or more and up 50% or more over the period before, or 8 or more with none
// before; title "Falls are increasing on ...", or "on every unit" when every unit with falls in the dates qualifies.
// Shifts in Settings order (Day, Evening, Night), units alphabetical, percents rounded to the nearest whole number.
out.patterns = (() => {
  const w = windowFor(30), cmp = prevCovered(30);
  const cur = falls.filter(f => t(f) >= w.start && t(f) <= now), prev = falls.filter(f => t(f) >= w.prevStart && t(f) < w.prevEnd);
  const N = cur.length, P = prev.length, pc = (a, b) => Math.round(a / b * 100);
  const join = a => a.length === 1 ? a[0] : a.slice(0, -1).join(', ') + ' and ' + a[a.length - 1];
  const shiftNames = a => a.length === 1 ? a[0] + ' shift' : join(a) + ' shifts';
  let shiftCard = null;
  if (N >= 8) {
    const q = ['Day', 'Evening', 'Night'].map(s => { const h = cur.filter(f => shift(f) === s).length, ph = prev.filter(f => shift(f) === s).length;
      const most = h >= 5 && h / N > 0.5, rise = h >= 5 && !most && cmp && P > 0 && h / N - ph / P >= 0.10 - 1e-10;
      return { s, h, ph, most, rise }; }).filter(x => x.most || x.rise);
    if (q.length) {
      const m = q.filter(x => x.most).map(x => x.s), r = q.filter(x => x.rise).map(x => x.s);
      const rising = q.filter(x => x.rise);
      shiftCard = { title: m.length && r.length ? 'Most falls are on ' + shiftNames(m) + ', and the share on ' + shiftNames(r) + ' increased' : m.length ? 'Most falls are on ' + shiftNames(m) : 'The share of falls on ' + shiftNames(r) + ' increased',
        // Item 84: the focus name only when there are several; the earlier share of a rising shift moves to the hover.
        line: q.map(x => (q.length > 1 ? x.s + ' shift: ' : '') + x.h + ' of ' + N + ' falls (' + pc(x.h, N) + '%)').join(' · '),
        tip: !rising.length ? '' : q.length === 1 ? 'Up from ' + pc(rising[0].ph, P) + '% in the 30 days before' : rising.map(x => x.s + ' shift up from ' + pc(x.ph, P) + '%').join(', ') + ' in the 30 days before',
        focus: q.map(x => ({ label: q.length > 1 ? x.s + ' shift' : 'Residents', falls: cur.filter(f => shift(f) === x.s) })) };
    }
  }
  let unitCard = null;
  if (cmp) {
    const units = [...new Set(cur.map(f => f.unit).filter(Boolean))].sort();
    const q = units.map(u => ({ u, h: cur.filter(f => f.unit === u).length, p: prev.filter(f => f.unit === u).length })).filter(x => x.h >= 5 && (x.p ? x.h / x.p >= 1.5 : x.h >= 8));
    // Item 84: "Unit B: 19 falls (+17)"; the earlier counts move to the hover ("Up from 2 and 3 in the 30 days before", "Up from 4 each").
    if (q.length) unitCard = { title: 'Falls are increasing on ' + (q.length === units.length ? 'every unit' : join(q.map(x => x.u))),
      line: q.map(x => x.u + ': ' + x.h + ' falls (+' + (x.h - x.p) + ')').join(' · '),
      tip: 'Up from ' + (q.every(x => x.p === q[0].p) ? q[0].p + (q.length > 1 ? ' each' : '') : join(q.map(x => String(x.p)))) + ' in the 30 days before',
      focus: q.map(x => ({ label: q.length > 1 ? x.u : 'Residents', falls: cur.filter(f => f.unit === x.u) })) };
  }
  // Item 84: an open pattern lists, per focus, the residents with 2 or more of its falls, most first then by name, as "Resident 1 (3)",
  // then how many residents had one; "Incidents (N)" counts every fall behind the pattern.
  for (const c of [shiftCard, unitCard]) if (c) {
    c.residents = c.focus.map(x => { const n = {}; x.falls.forEach(f => { n[f.resident] = (n[f.resident] || 0) + 1; });
      const all = Object.entries(n).sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]));
      return { label: x.label, names: all.filter(([, k]) => k >= 2).map(([r, k]) => r + ' (' + k + ')'), single: all.filter(([, k]) => k < 2).length }; });
    c.incidents = c.focus.reduce((a, x) => a + x.falls.length, 0); delete c.focus;
  }
  return { shift: shiftCard, unit: unitCard, dates: label(30).current };
})();
// Item 82: Settings, Major injury findings lists the 17 standard labels in their order, then every other type in this building's
// reports (every saved record's injuries, the Excel rows' during and post) and in the saved choice, A to Z, once each. Checked: the
// saved choice. Care plan is due the day of the fall (0 days) unless the file saved its own value; Kardex stays 7.
out.injurySettings = (() => {
  const seen = new Set(STANDARD_INJURIES.map(injuryKey)), extra = [];
  const add = vals => injuryLabels(vals).forEach(l => { const k = injuryKey(l); if (!seen.has(k)) { seen.add(k); extra.push(l); } });
  incidents.forEach(f => add(f.injuryNoted));
  if (ITEM82) Object.values(D.ITEM82_EXCEL).forEach(x => add((x.during || []).concat(x.post || [])));
  add(FINDINGS);
  const list = STANDARD_INJURIES.concat(extra.sort((a, b) => a.localeCompare(b)));
  return { keys: list.map(injuryKey), checked: list.filter(l => FINDINGS.some(s => injuryKey(s) === injuryKey(l))).map(injuryKey) };
})();
out.dueDays = { careplan: process.env.CAREPLAN_DAYS != null ? Number(process.env.CAREPLAN_DAYS) : 0, kardex: process.env.KARDEX_DAYS != null ? Number(process.env.KARDEX_DAYS) : 0 };
out.injuryKind = injuryKind;
out.patternNotes = Object.fromEntries(Object.entries(D.NOTES).filter(([k]) => /^pattern:(shift|unit):/.test(k)).map(([k, n]) => [n.found, { changed: n.changed, owner: n.owner, date: mdy(Date.parse(n.at)) }]));
module.exports = out;
