const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const root = path.resolve(__dirname, '..');
const candidate = fs.readFileSync(path.join(root, require('./build-source.cjs').relative), 'utf8');
const baseline = fs.readFileSync(path.join(root, 'test/fixtures/parser-baseline.html'), 'utf8');
const scripts = html => [...html.matchAll(/<script\b[^>]*>([\s\S]*?)<\/script>/g)].map(m => m[1]);
function fn(source, name) {
  const start = source.indexOf('  function ' + name + '(');
  assert(start >= 0, name);
  const rest = source.slice(start);
  const end = /\n  (?:function |var |\/\*)/.exec(rest.slice(1));
  return end ? rest.slice(0, end.index + 1) : rest;
}
function load(html, names) {
  const source = scripts(html)[3];
  const box = { Date, store: {}, state: { range: '30' }, CONFIG: {}, D7: 7*86400000, D30: 30*86400000, D90: 90*86400000 };
  vm.createContext(box);
  if(html===candidate)vm.runInContext(scripts(html)[0],box);
  vm.runInContext(names.map(name => fn(source, name)).join('\n'), box);
  return box;
}
const c = load(candidate, ['majorInjuryInText', 'classifySeverity', 'sevOf', 'parseReportClock', 'spreadsheetIncidentKey', 'runStamp', 'xlsCellY', 'xlsParseRows', 'reportCoverageRange', 'recordReportCoverage', 'coverageContains', 'shiftIndexOf']);
let count = 0;
function check(label, actual, expected) { assert.deepEqual(actual, expected, label); count++; }
const fall = (text, injuryNoted = []) => ({ narrative: { desc: text }, injuryNoted });
const cases = [
  ['History of hip fracture in 2019. No injury from this fall.', 'unknown'],
  ['Resident fell. No injury. Daughter has a fracture.', 'unknown'],
  ['Daughter\u2019s fracture was discussed.', 'unknown'],
  ['Fracture in her daughter.', 'unknown'],
  ['Roommate sustained fracture.', 'unknown'],
  ['Previous fracture. Resident sustained a new hip fracture today.', 'major'],
  ['History of fracture but resident has a new fracture.', 'major'],
  ['Daughter has a fracture, resident has a new fracture.', 'major'],
  ['Family reports resident has a hip fracture.', 'major'],
  ['No fracture. Resident unresponsive after fall.', 'unknown'],
  ['No fracture or dislocation identified.', 'unknown'],
  ['Fracture ruled out.', 'unknown'],
  ['Fracture was not found.', 'unknown'],
  ['Possible fracture; awaiting evaluation.', 'unknown'],
  ['R/o hip fracture.', 'unknown'],
  ['Monitor for loss of consciousness.', 'unknown'],
  ['No loss of consciousness, no fracture.', 'unknown'],
  ['If unresponsive call provider.', 'unknown'],
  ['Healed fracture of hip.', 'unknown'],
  ['Hip fracture from 2019.', 'unknown'],
  ['Resident sustained left hip fracture.', 'major'],
  ['Resident with subdural bleed.', 'major'],
  ['No fracture but intracranial bleed confirmed.', 'major'],
  ['No injuries were identified.', 'unknown']
];
for (const [text, expected] of cases) check(text, c.classifySeverity(fall(text)), expected);
for (const [values, expected] of [[['Fracture'],'major'], [['Dislocation'],'major'], [['Bruise'],'minor'], [['No injury'],'none'], [['None'],'none'], [['not_documented'],'unknown'], [['Unknown injury label: possible fracture'],'unknown'], [['Bruise','not_documented'],'unknown']]) check('structured ' + values.join(','), c.classifySeverity(fall('', values)), expected);
for(const label of ['None','No injury','No apparent injury','No injury noted'])check('preserved PDF no-injury label '+label,c.classifySeverity(fall('', ['Unknown injury label: '+label])),'none');
check('current affirmative notes override historical description', c.classifySeverity({ narrative: { desc: 'History of fracture.', notes: 'Resident sustained new fracture.' }, injuryNoted: [] }), 'major');
check('cached major does not defeat corrected source interpretation', c.sevOf({ ...fall('History of hip fracture in 2019.'), severity: 'major' }), 'unknown');
const headers = ['Incident #','Incident Status','Incident Type','Resident Name','Resident ID','Incident Date/Time'];
function rows(stamp, status='Closed') { return [['Date: October 23, 2026'], ['Time: 2:35 PM'], headers, ['42',status,'Witnessed Fall','Resident 1','SYN-1',stamp]]; }
for (const [stamp, key] of [
 ['10/23/2026 2:30 PM','SYN-1|202610231430'], ['10/23/2026 14:30','SYN-1|202610231430'],
 ['10/23/2026 12:00 AM','SYN-1|202610230000'], ['10/23/2026 12:00 PM','SYN-1|202610231200'],
 ['10/23/2026 2:30:45 pm','SYN-1|202610231430'], ['2/29/2024 23:59','SYN-1|202402292359']
]) { const parsed=c.xlsParseRows(rows(stamp)); check(stamp, parsed.rows[0].key, key); }
for (const stamp of ['2/29/2026 14:30','4/31/2026 14:30','13/1/2026 14:30','10/23/2026 24:00','10/23/2026 0:30 PM','10/23/2026 13:30 PM','10/23/2026 14:60','10/23/2026 14:30:60','10/23/2026','10/23/2026 14:30 trailing']) {
 const parsed=c.xlsParseRows(rows(stamp));check('reject ' + stamp, parsed.rows.length, 0);check('account for invalid timestamp', parsed.meta.noDate, 1);
}
check('printed run meridian retained', c.xlsParseRows(rows('10/23/2026 14:30')).meta.runTime, '2:35 PM');
const am=c.runStamp('October 23, 2026','2:35 AM'), pm=c.runStamp('October 23, 2026','2:35 PM');
check('same-day AM/PM ordering',pm-am,12*3600000);
check('zone suffix does not swallow meridian', c.runStamp('October 23, 2026','2:35 PM EDT'),pm);
check('24-hour run equals afternoon run', c.runStamp('October 23, 2026','14:35'),pm);
check('ISO run date is local midnight',c.runStamp('2026-10-23'),new Date(2026,9,23).getTime());
check('invalid printed clock has no fabricated timestamp',c.runStamp('October 23, 2026','25:00'),0);
check('invalid ISO calendar rejected',c.runStamp('2026-02-30','14:35'),0);
check('struck row excluded',c.xlsParseRows(rows('10/23/2026 14:30','Struck Out')).rows.length,0);
const reordered=[['Synthetic report'],headers.slice().reverse(),rows('10/23/2026 14:30')[3].slice().reverse()];
check('header order independence',c.xlsParseRows(reordered).rows[0].key,'SYN-1|202610231430');
const missing=rows('10/23/2026 14:30');missing[3][4]='';check('missing resident ID accounted',c.xlsParseRows(missing).meta.noId,1);
c.store={reportCoverage:[]};check('no report means no coverage',c.coverageContains({s:99,e:199}),false);
c.store.reportCoverage=[{s:100,e:149},{s:150,e:200}];check('adjacent reports cover range',c.coverageContains({s:99,e:199}),true);
c.store.reportCoverage=[{s:100,e:149},{s:151,e:200}];check('one-ms gap is not coverage',c.coverageContains({s:99,e:199}),false);
check('impossible coverage date rejected',c.reportCoverageRange({filters:{dateRange:'02/30/2026 - 03/01/2026'}}),null);
const coverageMeta={runDate:'October 23, 2026',runTime:'3:00 PM',filters:{dateRange:'10/01/2026 - 10/23/2026',residentStatus:'Both',unit:'All',floor:'All',incidentStatus:'Closed + In Progress'},sections:[{match:true,printed:0,parsed:0}]};
c.store={reportCoverage:[]};c.recordReportCoverage(coverageMeta,{scopeOk:true},[]);check('verified zero-count report can establish coverage',c.store.reportCoverage.length,1);
for(const [field,value] of [['residentStatus','Current'],['unit','Unit A'],['floor','1'],['incidentStatus','In Progress']]){
 c.store={reportCoverage:[]};const meta=JSON.parse(JSON.stringify(coverageMeta));meta.filters[field]=value;c.recordReportCoverage(meta,{scopeOk:true},[]);check('filtered report is not broad coverage: '+field,c.store.reportCoverage.length,0);
}
c.store={reportCoverage:[]};c.recordReportCoverage(coverageMeta,{scopeOk:true},[{t:'Missing column'}]);check('import issue prevents coverage',c.store.reportCoverage.length,0);
const mismatch=JSON.parse(JSON.stringify(coverageMeta));mismatch.sections[0].match=false;c.recordReportCoverage(mismatch,{scopeOk:true},[]);check('count mismatch prevents coverage',c.store.reportCoverage.length,0);
const shifts=[{name:'Evening',start:15},{name:'Night',start:23},{name:'Day',start:7}];
for(const [hour,name] of [[0,'Night'],[6,'Night'],[7,'Day'],[14,'Day'],[15,'Evening'],[23,'Night']])check('shift boundary '+hour,shifts[c.shiftIndexOf(new Date(2026,9,23,hour),shifts)].name,name);
const old=load(baseline,['classifySeverity','xlsCellY','xlsParseRows','runStamp']);
check('original reproduces historical false positive',old.classifySeverity(fall(cases[0][0])),'major');
check('original reproduces family false positive',old.classifySeverity(fall(cases[1][0])),'major');
check('original reproduces afternoon mismatch',old.xlsParseRows(rows('10/23/2026 2:30 PM')).rows[0].key,'SYN-1|202610230230');
assert(!candidate.includes('This is an individual care plan problem, not a unit problem.'));count++;
console.log(`PASS: ${count} parser/classification/time/coverage/shift checks; original defects reproduced separately. TZ=${Intl.DateTimeFormat().resolvedOptions().timeZone}`);
