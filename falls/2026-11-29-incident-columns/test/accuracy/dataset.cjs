// Edge-case Lodestone Commons dataset for the independent data-accuracy check.
// Fictional only: numbered residents, Unit A/B/C, Room n. No app code is used here.
'use strict';
const NOW = '2026-11-05T20:00:00-05:00'; // default fixed clock, America/New_York (accuracy.cjs also runs 12:00 and 23:30)
const LIVE_SINCE = '2026-10-01T00:00:00'; // follow-up start, local midnight
const COVERAGE_START = '2026-08-01T00:00:00'; // first date the imported reports cover
const COVERAGE_END = '2026-11-05T23:59:00Z'; // last moment the imported reports cover (a scenario can move it)

let n = 0;
const narrative = (o = {}) => Object.assign({
  desc: 'Resident found on floor beside bed.', notes: 'Provider and family notified.',
  action: 'Assisted to bed, vitals stable.', env: 'Poor lighting', phys: 'Gait imbalance', sit: 'Ambulating without assist'
}, o);

function inc(dt, r, o = {}) {
  n++;
  const [date, time] = dt.split('T');
  const [y, m, day] = date.split('-').map(Number);
  const [hh, mm] = time.split(':').map(Number);
  const ap = hh >= 12 ? 'PM' : 'AM', h12 = ((hh + 11) % 12) + 1;
  const section = o.section || 'Witnessed Fall';
  return Object.assign({
    recordId: 'acc-' + n, incidentNumber: String(9000 + n),
    resident: 'Resident ' + r, residentId: 'test-resident-' + r,
    dateTime: dt, dateRaw: m + '/' + day + '/' + String(y).slice(2), timeRaw: h12 + ':' + String(mm).padStart(2, '0') + ap,
    section, typeCode: section === 'Witnessed Fall' ? 'witnessed_fall' : section === 'Unwitnessed Fall' ? 'unwitnessed_fall' : null,
    unit: 'Unit ' + 'ABC'[r % 3], roomCode: 'Room ' + r, location: 'Resident room',
    reportStatus: 'closed', injuryNoted: ['No injury'], sentToHosp: false, dq: [],
    narrative: narrative(o.narrative), context: false, addedAt: '2026-11-05T12:00:00Z', tasks: []
  }, o, { narrative: narrative(o.narrative) });
}
// An incident that is in the Excel export but has no matching PDF.
function excelOnly(dt, r, injury, dq = []) {
  const f = inc(dt, r, { injuryNoted: injury, dq });
  return Object.assign(f, { excelOnly: true, unit: null, roomCode: null, location: null, admissionDate: null, severity: 'none',
    narrative: { desc: '', notes: '', action: '', env: '', phys: '', sit: '' } });
}
const U = 'Unwitnessed Fall';
const task = (key, due, status = 'open', confirmedAt = '2026-11-05T15:00:00Z') => ({ taskId: key, key, label: key, due, status,
  confirmedBy: status === 'open' ? null : 'Reviewer', confirmedAt: status === 'open' ? null : confirmedAt });
// One post-fall assessment check in the series (check n after the fall).
const check = (n, due, status = 'open', confirmedAt) => Object.assign(task('followup_72h', due, status, confirmedAt),
  { taskId: 'followup_72h_' + n, slot: n, label: 'Post-fall assessment - check ' + n + ' of 8' });

const incidents = [
  // 90-day boundary: "90 days" on Nov 5 is Aug 8 through Nov 5, so Aug 7 is out
  inc('2026-08-07T10:00:00', 1),
  inc('2026-08-07T21:30:00', 2, { section: U }),
  inc('2026-08-20T14:00:00', 3),
  // before follow-up start, open tasks must not count as follow-up
  inc('2026-09-20T16:00:00', 4, { tasks: [task('careplan', '2026-09-21T16:00:00')] }),
  inc('2026-09-28T02:00:00', 5, { section: U, sentToHosp: true, injuryNoted: ['Fracture'] }),
  // 30-day boundary: "30 days" on Nov 5 is Oct 7 through Nov 5, so both Oct 6 falls are out of 30 days and in 90
  inc('2026-10-06T08:00:00', 7),
  inc('2026-10-06T21:30:00', 8, { section: U }),
  // shift edges: Day 7a-3p, Evening 3p-11p, Night 11p-7a
  inc('2026-10-10T06:59:00', 1),
  inc('2026-10-11T07:00:00', 2),
  inc('2026-10-12T14:59:00', 3),
  inc('2026-10-13T15:00:00', 4, { section: U }),
  inc('2026-10-14T22:59:00', 5),
  inc('2026-10-15T23:00:00', 6, { section: U }),
  inc('2026-10-16T00:30:00', 6, { section: U }),
  // major injury: findings, overrides, narrative-only wording
  inc('2026-10-18T10:00:00', 7, { injuryNoted: ['Fracture'], sentToHosp: true }),
  inc('2026-10-19T11:00:00', 8, { injuryNoted: ['Dislocation', 'Bruise'] }),
  inc('2026-10-20T12:00:00', 9, { injuryNoted: ['Bruise'], narrative: { desc: 'Possible fracture of wrist, x-ray ordered.' } }),
  inc('2026-10-21T13:00:00', 10, { injuryNoted: ['Bruise'], majorInjuryDecision: { value: true, by: 'Reviewer', at: '2026-11-01T12:00:00Z' } }),
  inc('2026-10-22T16:00:00', 1, { injuryNoted: ['Fracture'], majorInjuryDecision: { value: false, by: 'Reviewer', at: '2026-11-01T12:00:00Z' }, sentToHosp: true }),
  // documentation issues
  inc('2026-10-23T09:00:00', 2, { reportStatus: 'open', dq: ['DQ1_select_one'], injuryNoted: ['Select One'] }),
  inc('2026-10-24T17:00:00', 3, { section: U, dq: ['DQ5_unwitnessed_marked'] }),
  inc('2026-10-25T18:00:00', 4, { narrative: { env: '', phys: '', sit: '' } }),            // all blank: no factor picked
  inc('2026-10-26T19:00:00', 5, { narrative: { env: 'None', phys: '', sit: '' } }),        // None plus blanks: no factor picked
  inc('2026-10-26T20:30:00', 5, { narrative: { env: 'None', phys: 'None', sit: 'None' } }), // None in all three: no factor picked
  inc('2026-10-27T08:00:00', 4, { narrative: { env: 'None', phys: 'None', sit: 'Other: reaching for remote' } }), // typed Other is a factor
  inc('2026-10-27T09:00:00', 6, { narrative: { env: 'None', phys: 'Gait imbalance', sit: '' } }), // None beside a real factor
  inc('2026-10-27T20:00:00', 6, { narrative: { notes: 'Not provided' } }),                 // notes blank
  inc('2026-10-28T01:00:00', 7, { narrative: { notes: '' }, dq: ['DQ6_no_location'], location: '' }),
  // Excel-only falls (no PDF): the Excel still carries the injury
  excelOnly('2026-10-25T14:00:00', 12, ['Fracture']),
  excelOnly('2026-10-26T09:00:00', 13, ['Select One'], ['DQ1_select_one']),
  // 7-day boundary: "7 days" on Nov 5 is Oct 30 through Nov 5, so both Oct 29 falls are out of 7 days
  inc('2026-10-29T09:00:00', 9, { section: U }),
  inc('2026-10-29T21:30:00', 9),
  // recent, open report still within a week (not "open more than a week")
  inc('2026-11-01T03:00:00', 10, { reportStatus: 'open', section: U }),
  inc('2026-11-04T10:00:00', 10),                                                          // with Nov 1: 2 falls in 7 days
  // follow-up states (overdue starts the day after the due date; day-of-fall items are verified, never overdue)
  inc('2026-11-03T09:00:00', 8, { tasks: [
    task('md_notified', '2026-11-03T09:00:00'),                                            // open day-of-fall item: to verify, never overdue
    task('family_notified', '2026-11-03T09:00:00', 'confirmed', '2026-11-03T20:00:00Z'),    // verified: done, not in the on-time count
    task('careplan', '2026-11-04T09:00:00', 'confirmed', '2026-11-05T15:00:00Z'),           // confirmed the day after: late
    task('kardex', '2026-11-10T09:00:00')] }),                                              // not due yet
  inc('2026-11-02T14:00:00', 11, { tasks: [
    task('md_notified', '2026-11-02T14:00:00'),                                            // to verify
    task('careplan', '2026-11-03T14:00:00'),                                               // open, due Nov 3: overdue
    task('kardex', '2026-11-04T14:00:00', 'confirmed', '2026-11-04T15:00:00Z')] }),         // confirmed on the due date: on time
  inc('2026-10-31T11:00:00', 14, { tasks: [
    task('family_notified', '2026-10-31T11:00:00'),                                        // the only open item is a day-of-fall item: still open, not overdue
    task('post_fall_assessment', '2026-10-31T11:00:00', 'confirmed', '2026-10-31T18:00:00Z'),
    task('careplan', '2026-11-01T11:00:00', 'confirmed', '2026-11-01T20:00:00Z'),           // on time
    task('kardex', '2026-11-07T11:00:00', 'not_required', '2026-11-02T15:00:00Z')] }),      // not due yet
  inc('2026-11-04T23:30:00', 1, { section: U, sentToHosp: true, tasks: [task('careplan', '2026-11-05T22:00:00'), task('kardex', '2026-11-11T23:30:00')] }),
  inc('2026-11-05T10:00:00', 2, { tasks: [
    task('md_notified', '2026-11-05T10:00:00', 'confirmed', '2026-11-05T15:00:00Z'),
    task('family_notified', '2026-11-05T10:00:00', 'not_required'),
    task('kardex', '2026-11-05T09:00:00')] }),                                              // open, due today (time passed): due today, not overdue
  // dated after the report run: a PCC typo
  inc('2026-11-20T10:00:00', 3),
  // non-falls: must never count as falls, majors or repeat falls
  inc('2026-10-30T10:00:00', 3, { section: 'Medication Error' }),
  inc('2026-11-02T11:00:00', 3, { section: 'Injury', injuryNoted: ['Fracture'], sentToHosp: true }),
  inc('2026-10-08T15:30:00', 5, { section: 'Medication Error' }),

  // Repeat fallers follow the selected dates: a fall in the dates that is the 2nd within 7 calendar dates or the 3rd within 30
  inc('2026-10-13T10:00:00', 15), inc('2026-10-20T09:00:00', 15),                          // 7 dates apart: not 2 in 7
  inc('2026-10-13T10:00:00', 16), inc('2026-10-19T23:00:00', 16),                          // 6 dates apart: 2 in 7
  inc('2026-10-05T10:00:00', 17), inc('2026-10-08T10:00:00', 17),                          // earlier fall before the 30 days still counts
  inc('2026-09-12T10:00:00', 27), inc('2026-09-20T14:00:00', 27), inc('2026-10-09T09:00:00', 27), // 3 in 30 with 1 fall in the 30 days: 2 grey

  // Repeat circumstances: two falls within 30 days sharing at least two of shift, a location other than the resident's own room,
  // activity, environmental factor. Most falls above share the defaults (Resident room, Poor lighting, Ambulating without assist).
  inc('2026-10-15T09:00:00', 18, { location: 'Dining room', narrative: { env: 'Clutter or obstacles', sit: 'Transferring' } }),
  inc('2026-10-25T10:00:00', 18, { location: 'Hallway', narrative: { env: 'Wet or slippery floor', sit: 'Reaching for item' } }), // shift only: not listed
  inc('2026-10-16T02:00:00', 19, { location: 'Bathroom', narrative: { env: 'Poor lighting', sit: 'Toileting' },
    fallsReviewHistory: [{ answer: 'change', at: '2026-10-17T14:00:00Z', by: 'Reviewer', reason: "Didn't match location", changedTo: 'Toileting every 2 hours overnight', interventionEntered: '', unit: 'Unit B', shift: 'Night' }] }),
  inc('2026-10-22T16:00:00', 19, { location: 'Bathroom', narrative: { env: 'Wet or slippery floor', sit: 'Toileting' } }), // location and activity
  inc('2026-11-03T03:00:00', 19, { location: 'Bathroom', narrative: { env: 'None', sit: 'Toileting; Ambulating without assist' } }),
  inc('2026-10-17T08:00:00', 20, { location: 'Hallway', narrative: { env: 'None', phys: 'None', sit: 'None' } }),
  inc('2026-10-28T20:00:00', 20, { location: 'Hallway', narrative: { env: 'None', phys: 'None', sit: 'None' } }), // location only once None is ignored
  inc('2026-10-14T17:00:00', 23, { narrative: { env: 'Clutter or obstacles', sit: 'Transferring' } }),
  inc('2026-10-24T19:00:00', 23, { narrative: { env: 'Wet or slippery floor', sit: 'Reaching for item' } }), // Evening and Resident room only: not listed
  inc('2026-10-18T08:30:00', 24, { location: 'Hallway', narrative: { env: 'Clutter or obstacles', sit: 'Transferring' } }),
  inc('2026-10-27T13:00:00', 24, { location: 'Hallway', narrative: { env: 'Wet or slippery floor', sit: 'Reaching for item' } }), // Day and Hallway: listed
  inc('2026-10-14T23:30:00', 25, { location: "Resident's Room", narrative: { env: 'Clutter or obstacles', sit: 'Transferring' } }),
  inc('2026-10-26T01:00:00', 25, { location: 'Resident’s Room', narrative: { env: 'Wet or slippery floor', sit: 'Reaching for item' } }), // Night and own room, PCC wording: not listed
  inc('2026-10-14T23:45:00', 26, { location: "Resident's Bathroom", narrative: { env: 'Clutter or obstacles', sit: 'Transferring' } }),
  inc('2026-10-26T02:00:00', 26, { location: "Resident's Bathroom", narrative: { env: 'Wet or slippery floor', sit: 'Reaching for item' } }), // Night and bathroom: listed

  // Items 69 and 70: Unit A had 14 falls in the 30 days before the Patterns dates (Sep 6 to Oct 6), 12 of them before the follow-up
  // start (Oct 1). Against the full period before, Unit A (17 now) is not up 50%. Cut off at the follow-up start, it would look new.
  // One fall each for twelve Unit A residents, Day shift, so none of them is a repeat faller.
  ...[30, 33, 36, 39, 42, 45, 48, 51, 54, 57, 60, 63].map((r, i) => inc('2026-09-' + String(8 + i * 2).padStart(2, '0') + 'T10:00:00', r)),

  // Post-fall assessments: one series, the assessment right after the fall plus 8 checks every 8 hours
  inc('2026-11-02T08:00:00', 21, { tasks: [
    task('post_fall_assessment', '2026-11-02T08:00:00', 'confirmed', '2026-11-02T14:00:00Z'),
    check(1, '2026-11-02T16:00:00', 'confirmed', '2026-11-02T22:00:00Z'),                  // on time
    check(2, '2026-11-03T00:00:00', 'confirmed', '2026-11-04T14:00:00Z'),                  // late
    check(3, '2026-11-03T08:00:00', 'not_required', '2026-11-03T14:00:00Z'),               // N/A on its due date: on time
    check(4, '2026-11-03T16:00:00'), check(5, '2026-11-04T00:00:00'), check(6, '2026-11-04T08:00:00'), check(7, '2026-11-04T16:00:00'), // overdue
    check(8, '2026-11-05T00:00:00'),                                                      // due today
    task('careplan', '2026-11-03T08:00:00', 'confirmed', '2026-11-03T15:00:00Z'),
    task('kardex', '2026-11-09T08:00:00')] }),
  inc('2026-10-28T06:00:00', 22, { tasks: [
    task('post_fall_assessment', '2026-10-28T06:00:00', 'confirmed', '2026-10-28T12:00:00Z'),
    ...['2026-10-28T14:00:00', '2026-10-28T22:00:00', '2026-10-29T06:00:00', '2026-10-29T14:00:00', '2026-10-29T22:00:00', '2026-10-30T06:00:00', '2026-10-30T14:00:00', '2026-10-30T22:00:00']
      .map((due, i) => check(i + 1, due, 'confirmed', '2026-10-31T16:00:00Z')),
    task('careplan', '2026-10-29T06:00:00', 'confirmed', '2026-10-29T15:00:00Z')] }),     // every item done: the series shows finished
];

// Item 82 scenario only, never in the main file. Residents 28, 29, 31, 34 and 37 are not used above.
// A confirmed intervention change, as the app saves it.
const change = (changedTo, at, shift = 'Day') => ({ answer: 'change', at, by: 'Reviewer', reason: "Didn't match location", changedTo, interventionEntered: '', unit: '', shift });
const ITEM82 = [
  // Part 1: an injury type the PCC report has that is not one of the 17 standard labels. The parser keeps it as
  // "Unknown injury label: X" and lets it run to the end of the field.
  inc('2026-10-22T10:00:00', 31, { injuryNoted: ['Unknown injury label: Head Injury'] }),          // facility type alone
  inc('2026-11-02T15:00:00', 34, { injuryNoted: ['Unknown injury label: Head Injury, Bruise'] }),  // followed by a standard label in the same field
  inc('2026-09-01T10:00:00', 37, { injuryNoted: ['Unknown injury label: head  injury'] }),         // other case and spacing: the same type
  // Part 3: one Repeat circumstances row of three falls (Day shift, Dining room). The second fall's change was entered first,
  // the first fall's later, and the third has a planned change (part 2) entered last.
  inc('2026-10-12T10:00:00', 28, { location: 'Dining room', fallsReviewHistory: [change('Chair alarm at meals', '2026-10-25T15:00:00Z')] }),
  inc('2026-10-20T11:00:00', 28, { location: 'Dining room', fallsReviewHistory: [change('Seated near the nurse at meals', '2026-10-21T15:00:00Z')] }),
  inc('2026-10-30T09:00:00', 28, { location: 'Dining room', tasks: [Object.assign(task('falls_review', '2026-11-02T09:00:00'),
    { reviewPending: { reason: "Didn't match location", changedTo: 'Walk to the dining room with staff', by: 'Reviewer', at: '2026-11-01T14:00:00Z' } })] }),
  // Two changes entered at the same moment: the later fall's shows.
  inc('2026-10-21T14:00:00', 29, { location: 'Hallway', fallsReviewHistory: [change('Hallway rail checked', '2026-10-30T12:00:00Z')] }),
  inc('2026-10-28T13:00:00', 29, { location: 'Hallway', fallsReviewHistory: [change('Escorted in the hallway after lunch', '2026-10-30T12:00:00Z')] }),
];
// An Excel row whose injury type no PDF has. No type and no incident number, so it never becomes a fall.
const ITEM82_EXCEL = { 'test-resident-40|202610150900': { name: 'Resident 40', during: ['Pressure Injury'], post: [] } };

// coverageEnd: where the imported reports stop. stale: the file holds only what reports through coverageEnd could contain.
// item82: add the item 82 falls.
function incidentsFor({ coverageEnd = COVERAGE_END, stale = false, item82 = false } = {}) {
  const all = item82 ? incidents.concat(ITEM82) : incidents;
  return stale ? all.filter(f => new Date(f.dateTime).getTime() <= Date.parse(coverageEnd)) : all;
}
// Item 59: repeat-faller reviews the DON saved, keyed like the Repeat fallers rows (id: plus the resident ID in capitals).
// "through" is the latest fall the review covered; a fall after it puts the resident back on the list.
const REVIEWS = {
  'id:TEST-RESIDENT-16': { at: '2026-10-21T14:00:00', by: 'Reviewer', through: '2026-10-19T23:00:00', changed: 'Toileting before bed added to the care plan.', owner: 'Unit A manager' }, // 2 in 7 only: reviewed
  'id:TEST-RESIDENT-27': { at: '2026-10-10T09:30:00', by: 'Reviewer', through: '2026-10-09T09:00:00', changed: '', owner: '' },                                               // 3 in 30 only: reviewed, no note
  'id:TEST-RESIDENT-19': { at: '2026-11-04T08:00:00', by: 'Reviewer', through: '2026-11-03T03:00:00', changed: 'Bathroom light on overnight.', owner: 'Night supervisor' },  // both rules: reviewed
  'id:TEST-RESIDENT-8': { at: '2026-10-20T10:00:00', by: 'Reviewer', through: '2026-10-19T11:00:00', changed: 'Low bed.', owner: 'Unit B manager' }                          // fell again 11/3: needs review
};
// Item 68: notes saved on Patterns cards. "at" is stored in UTC; each lands on the evening before in Eastern time, so a raw UTC
// timestamp or a UTC date in the Excel is wrong. Every shift and unit is seeded; only cards that show get a row.
const NOTES = {};
['Day shift', 'Evening shift', 'Night shift'].forEach((s, i) => { NOTES['pattern:shift:' + s] = { found: 'Seeded note ' + s, changed: 'Changed ' + s, owner: 'Owner ' + s, patternTitle: 'One shift is carrying the falls', patternFocus: s, by: 'Reviewer', at: '2026-11-0' + (2 + i) + 'T02:30:00.000Z' }; });
['Unit A', 'Unit B', 'Unit C'].forEach((u, i) => { NOTES['pattern:unit:' + u] = { found: 'Seeded note ' + u, changed: 'Changed ' + u, owner: 'Owner ' + u, patternTitle: 'One unit is up', patternFocus: u, by: 'Reviewer', at: '2026-10-2' + (6 + i) + 'T03:15:00.000Z' }; });
// An older file's repeat-faller note (written before Mark reviewed existed). It fills What we changed, Owner and Date on the Residents
// sheet only when the resident has no review; Resident 16's review wins over its old note.
NOTES['pattern:repeat:test-resident-12'] = { found: '', changed: 'Old note: hip protectors.', owner: 'Old note owner', by: 'Reviewer', at: '2026-10-15T01:00:00.000Z' };
NOTES['pattern:repeat:test-resident-16'] = { found: '', changed: 'Old note that the review replaces.', owner: 'Old owner', by: 'Reviewer', at: '2026-10-15T01:00:00.000Z' };
function file(opts = {}) {
  const coverageEnd = opts.coverageEnd || COVERAGE_END;
  return {
    building: 'community', schemaVersion: '0.8.0', audit: [], excelData: {}, tracking: 'on', liveSince: LIVE_SINCE,
    local: { label: 'Lodestone Commons', at: '2026-11-05T12:00:00Z', by: 'Reviewer' },
    reportCoverage: [opts.coverageEnd
      ? { s: new Date(COVERAGE_START).getTime(), e: Date.parse(coverageEnd), at: new Date(Date.parse(coverageEnd)).toISOString(), source: 'incident-detail-pdf', runDate: new Date(Date.parse(coverageEnd)).toLocaleDateString('en-US', { month: '2-digit', day: '2-digit', year: 'numeric' }) }
      : { s: new Date(COVERAGE_START).getTime(), e: Date.parse(COVERAGE_END), at: '2026-11-05T12:00:00Z', source: 'incident-detail-pdf', runDate: '11/05/2026' }],
    followupSettings: { version: 1, defaults: [], taskNames: {}, rcaLocation: 'tool' },
    repeatReviews: JSON.parse(JSON.stringify(REVIEWS)),
    worksheet: JSON.parse(JSON.stringify(NOTES)),
    falls: JSON.parse(JSON.stringify(incidentsFor(opts))),
    // Item 82: majorFindings is the saved Settings choice (left out: the default, Fracture and Dislocation); careplanDays a saved
    // care plan deadline.
    ...(opts.item82 ? { excelData: JSON.parse(JSON.stringify(ITEM82_EXCEL)) } : {}),
    ...(opts.majorFindings ? { majorInjuryFindings: opts.majorFindings.slice() } : {}),
    ...(opts.careplanDays != null ? { followupSettings: { version: 1, defaults: [], taskNames: {}, rcaLocation: 'tool', standardDueDays: { careplan: opts.careplanDays, kardex: opts.kardexDays != null ? opts.kardexDays : 7 } } } : {})
  };
}
module.exports = { NOW, LIVE_SINCE, COVERAGE_START, COVERAGE_END, REVIEWS, NOTES, incidents, incidentsFor, file, ITEM82, ITEM82_EXCEL };
