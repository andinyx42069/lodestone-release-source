const {spawnSync} = require('node:child_process'), path = require('node:path');
const root = path.resolve(__dirname, '..');
const release = 'dist/Lodestone_Falls_RELEASE.html', dev = 'dist/Lodestone_Falls_DEVELOPMENT.html';
const zone = 'America/New_York';
const checks = [
  ['served-release.cjs', zone, release],
  ...[release, dev].map(html => ['accuracy/accuracy.cjs', 'America/New_York', html]),
  ['build-pipeline.cjs', zone, release],
  ['history-practice.cjs', zone, dev],
  ['forward-compatibility.cjs', zone, release],
  ...['America/New_York','UTC','America/Los_Angeles','Pacific/Auckland'].map(tz=>['facility-clock.cjs',tz,release]),
  ...['UTC','America/Los_Angeles','Pacific/Auckland'].map(tz=>['clinical-defaults.cjs',tz,release]),
  ...['America/New_York', 'UTC', 'America/Los_Angeles'].map(tz => ['parser.cjs', tz, release]),
  ...['major-injury-model.cjs', 'followup-model.cjs', 'clinical-review.cjs', 'clinical-release.cjs', 'incident-review.cjs',
    'activity-log.cjs', 'log-polish.cjs', 'neuro.cjs'].map(name => [name, zone, release]),
  ...[zone, 'UTC'].map(tz => ['history-schedule.cjs', tz, release]),
  ...[release, dev].flatMap(html => ['sample-data.cjs', 'v1-item-90.cjs', 'v1-items-91-94.cjs', 'v1-item-80.cjs', 'v1-item-88.cjs', 'v1-circumstances-ontime.cjs', 'v1-followup-repeat.cjs', 'v1-items-41-48.cjs', 'v1-items-49-53.cjs', 'v1-items-54-56.cjs', 'documentation-comparisons.cjs', 'verification-deadlines.cjs', 'v1-release.cjs', 'calendar-qapi.cjs', 'five-fixes-regression.cjs', 'nurse-bug-fixes.cjs', 'clinical-defaults.cjs', 'remove-guard.cjs', 'row-keyboard.cjs', 'nurse-workflow.cjs', 'major-injury-controls.cjs', 'facility-verification.cjs', 'name-building.cjs', 'same-minute-import.cjs', 'favicon.cjs', 'followup-items.cjs', 'rca-start-date.cjs', 'rca-every-fall.cjs', 'root-cause-ui.cjs', 'approved-all-fixes-workflow.cjs', 'approved-all-fixes-resident-flags.cjs', 'wording-review.cjs', 'intervention-review-v2.cjs', 'verification-names.cjs', 'resident-interventions.cjs', 'incident-interventions.cjs', 'missing-incident-doc-issues.cjs', 'resident-history-refinements.cjs', 'resident-history-filters.cjs', 'temp-resource-cleanup.cjs', 'storage-security.cjs', 'file-location-reminder.cjs', 'compact-followup.cjs', 'completion-settings.cjs', 'analytics-scope.cjs', 'initial-save.cjs', 'remember-file.cjs', 'review-fixes.cjs', 'two-builds-browser.cjs', 'drop-saving.cjs', 'persistence.cjs',
    'browser-settings.cjs', 'settings-save.cjs', 'save-feedback.cjs', 'save-read-retry.cjs', 'save-notice-recovery.cjs', 'open-incident-tabs.cjs', 'incident-page-parity.cjs', 'residents-range-units.cjs', 'followup-redesign.cjs', 'followup-intervention-plan.cjs', 'dashboard-refinements.cjs', 'report-date-footer.cjs', 'report-check-visibility.cjs', 'category-defaults.cjs', 'fall-type-correction.cjs', 'import-reconciliation.cjs', 'staged-import.cjs', 'batch-count.cjs', 'import-workflow.cjs', 'security.cjs'].map(name => [name, zone, html]))
];
let failed = 0;
for (const [file, tz, html] of checks) {
  const result = spawnSync(process.execPath, [path.join(root, 'test', file)], {
    cwd: root, env: {...process.env, TZ: tz, FALLS_TEST_HTML: html}, encoding: 'utf8', timeout: file === 'accuracy/accuracy.cjs' ? 240000 : 120000
  });
  console.log(file + ' [' + tz + '; ' + html + ']: ' + (result.status === 0 ? 'PASS' : 'FAIL') + '\n' + (result.stdout || '') + (result.stderr || ''));
  if (result.error) console.error(result.error.message);
  if (result.status !== 0) failed++;
}
console.log((checks.length - failed) + '/' + checks.length + ' test executions passed.');
process.exitCode = failed ? 1 : 0;
