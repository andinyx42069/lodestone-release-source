const {spawnSync, spawn} = require('node:child_process'), path = require('node:path');
const root = path.resolve(__dirname, '..');
const release = 'dist/Lodestone_Falls_RELEASE.html', dev = 'dist/Lodestone_Falls_DEVELOPMENT.html';
const zone = 'America/New_York';
const checks = [
  ['served-release.cjs', zone, release],
  ...[release, dev].map(html => ['accuracy/accuracy.cjs', 'America/New_York', html]),
  ['build-pipeline.cjs', zone, release],
  ['history-practice.cjs', zone, dev],
  ['forward-compatibility.cjs', zone, release],
  ...[release, dev].map(html => ['upgrade-protection.cjs', zone, html]),
  ...['America/New_York','UTC','America/Los_Angeles','Pacific/Auckland'].map(tz=>['facility-clock.cjs',tz,release]),
  ...['UTC','America/Los_Angeles','Pacific/Auckland'].map(tz=>['clinical-defaults.cjs',tz,release]),
  ...['America/New_York', 'UTC', 'America/Los_Angeles'].map(tz => ['parser.cjs', tz, release]),
  ...['major-injury-model.cjs', 'followup-model.cjs', 'clinical-review.cjs', 'clinical-release.cjs', 'incident-review.cjs',
    'activity-log.cjs', 'log-polish.cjs', 'neuro.cjs'].map(name => [name, zone, release]),
  ...[zone, 'UTC'].map(tz => ['history-schedule.cjs', tz, release]),
  ...[release, dev].flatMap(html => ['final-audit.cjs', 'date-chart-test.cjs', 'audit-trail-dates.cjs', 'sample-data.cjs', 'v1-item-90.cjs', 'v1-items-91-94.cjs', 'v1-item-80.cjs', 'v1-item-88.cjs', 'v1-circumstances-ontime.cjs', 'v1-followup-repeat.cjs', 'v1-items-41-48.cjs', 'v1-items-49-53.cjs', 'v1-items-54-56.cjs', 'documentation-comparisons.cjs', 'verification-deadlines.cjs', 'v1-release.cjs', 'calendar-qapi.cjs', 'five-fixes-regression.cjs', 'nurse-bug-fixes.cjs', 'clinical-defaults.cjs', 'remove-guard.cjs', 'row-keyboard.cjs', 'nurse-workflow.cjs', 'major-injury-controls.cjs', 'facility-verification.cjs', 'name-building.cjs', 'same-minute-import.cjs', 'favicon.cjs', 'followup-items.cjs', 'rca-start-date.cjs', 'rca-every-fall.cjs', 'root-cause-ui.cjs', 'approved-all-fixes-workflow.cjs', 'approved-all-fixes-resident-flags.cjs', 'wording-review.cjs', 'intervention-review-v2.cjs', 'verification-names.cjs', 'resident-interventions.cjs', 'incident-interventions.cjs', 'missing-incident-doc-issues.cjs', 'resident-history-refinements.cjs', 'resident-history-filters.cjs', 'temp-resource-cleanup.cjs', 'storage-security.cjs', 'file-location-reminder.cjs', 'compact-followup.cjs', 'completion-settings.cjs', 'analytics-scope.cjs', 'initial-save.cjs', 'remember-file.cjs', 'review-fixes.cjs', 'two-builds-browser.cjs', 'drop-saving.cjs', 'persistence.cjs',
    'browser-settings.cjs', 'settings-save.cjs', 'save-feedback.cjs', 'save-read-retry.cjs', 'save-notice-recovery.cjs', 'open-incident-tabs.cjs', 'incident-page-parity.cjs', 'residents-range-units.cjs', 'followup-redesign.cjs', 'four-page-layout.cjs', 'followup-intervention-plan.cjs', 'dashboard-refinements.cjs', 'report-date-footer.cjs', 'report-check-visibility.cjs', 'category-defaults.cjs', 'fall-type-correction.cjs', 'import-reconciliation.cjs', 'pcc-report-compatibility.cjs', 'pcc-resident-identity.cjs', 'staged-import.cjs', 'batch-count.cjs', 'import-workflow.cjs', 'security.cjs'].map(name => [name, zone, html]))
];
let failed = 0;
function report([file, tz, html], result) {
  console.log(file + ' [' + tz + '; ' + html + ']: ' + (result.status === 0 ? 'PASS' : 'FAIL') + '\n' + (result.stdout || '') + (result.stderr || ''));
  if (result.error) console.error(result.error.message);
  if (result.status !== 0) failed++;
}
function finish() {
  console.log((checks.length - failed) + '/' + checks.length + ' test executions passed.');
  process.exitCode = failed ? 1 : 0;
}
// Optional bounded scheduling keeps each file's builds/time zones sequential.
// The default preserves the original sequential runner and all registered cases.
const concurrency = Math.max(1, Math.min(3, Number(process.env.FALLS_TEST_CONCURRENCY) || 1));
if (concurrency === 1) {
  for (const row of checks) {
    const [file, tz, html] = row;
    report(row, spawnSync(process.execPath, [path.join(root, 'test', file)], {
      cwd: root, env: {...process.env, TZ: tz, FALLS_TEST_HTML: html}, encoding: 'utf8', timeout: file === 'final-audit.cjs' ? 600000 : file === 'accuracy/accuracy.cjs' ? 240000 : (file === 'followup-intervention-plan.cjs' ? 180000 : 120000)
    }));
  }
  finish();
} else {
  const groups = new Map();
  for (const row of checks) { if (!groups.has(row[0])) groups.set(row[0], []); groups.get(row[0]).push(row); }
  const queue = [...groups.values()]; let cursor = 0;
  const run = row => new Promise(resolve => {
    const [file, tz, html] = row;
    const child = spawn(process.execPath, [path.join(root, 'test', file)], {cwd: root, env: {...process.env, TZ: tz, FALLS_TEST_HTML: html}, windowsHide: true, stdio: ['ignore', 'pipe', 'pipe']});
    let stdout = '', stderr = '', error;
    child.stdout.on('data', b => { stdout += b; }); child.stderr.on('data', b => { stderr += b; });
    const timer = setTimeout(() => {
      error = Error('Registered test timed out');
      if (process.platform === 'win32') spawnSync('taskkill', ['/PID', String(child.pid), '/T', '/F'], {windowsHide: true, stdio: 'ignore'});
      else child.kill('SIGTERM');
    }, file === 'final-audit.cjs' ? 600000 : file === 'accuracy/accuracy.cjs' ? 240000 : (file === 'followup-intervention-plan.cjs' ? 180000 : 120000));
    child.on('error', e => { error = e; });
    child.on('close', status => { clearTimeout(timer); report(row, {status: error ? 1 : status, stdout, stderr, error}); resolve(); });
  });
  Promise.all(Array.from({length: concurrency}, async () => { while (cursor < queue.length) for (const row of queue[cursor++]) await run(row); })).then(finish).catch(e => { console.error(e); process.exitCode = 1; });
}
