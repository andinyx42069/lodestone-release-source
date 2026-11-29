// Windows launchers and npm use the same standard-library Python builder.
const {spawnSync} = require('node:child_process');
const path = require('node:path');
const root = path.resolve(__dirname, '..');
const candidates = process.platform === 'win32' ? [['py', '-3'], ['python']] : [['python3'], ['python']];
for (const [command, ...prefix] of candidates) {
  const probe = spawnSync(command, [...prefix, '--version'], {encoding: 'utf8'});
  if (probe.error || probe.status !== 0) continue;
  const result = spawnSync(command, [...prefix, path.join(root, 'tools/build.py'), ...process.argv.slice(2)], {
    cwd: root, stdio: 'inherit', env: {...process.env, PYTHONUTF8: '1'}
  });
  if (result.error) console.error(result.error.message);
  process.exit(result.status ?? 1);
}
console.error('Python 3 is required. Install Python 3, then run the build again.');
process.exit(1);
