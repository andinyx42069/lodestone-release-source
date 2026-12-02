const assert = require('node:assert/strict');
const fs = require('node:fs'), path = require('node:path'), os = require('node:os');
const crypto = require('node:crypto'), {spawnSync} = require('node:child_process');
const root = path.resolve(__dirname, '..');
const temp = fs.mkdtempSync(path.join(os.tmpdir(), 'lodestone-build-test-'));
const sha = data => crypto.createHash('sha256').update(data).digest('hex');
function run(...args) {
  const result = spawnSync(process.execPath, ['scripts/python.cjs', ...args], {
    cwd: temp, encoding: 'utf8', timeout: 60000
  });
  if (result.error) throw result.error;
  return result;
}
const outputs = ['Lodestone_Falls_DEVELOPMENT.html', 'Lodestone_Falls_RELEASE.html',
  'Lodestone_Falls_DEVELOPMENT.zip', 'Lodestone_Falls_RELEASE.zip', 'build_manifest.json'];
const outputBytes = () => outputs.map(name => fs.readFileSync(path.join(temp, 'dist', name)));
try {
  for (const name of ['src/Falls_Master.html', 'tools/build.py', 'tools/dev_overlay.py', 'scripts/python.cjs']) {
    const dest = path.join(temp, name); fs.mkdirSync(path.dirname(dest), {recursive: true});
    fs.copyFileSync(path.join(root, name), dest);
  }
  assert.notEqual(run('--check').status, 0, 'missing outputs must fail verification');
  assert.equal(run().status, 0);
  assert.equal(run('--check').status, 0);
  const first = outputBytes();
  assert.equal(run().status, 0); assert.deepEqual(outputBytes(), first, 'repeated builds reproduce every byte');
  const manifest = JSON.parse(first[4]);
  assert.equal(manifest.sha256.development, sha(first[0]));
  assert.equal(manifest.sha256.release, sha(first[1]));
  assert.equal(manifest.overlay_sha256, sha(fs.readFileSync(path.join(temp, 'tools/dev_overlay.py'))));
  assert(first[0].includes('FMS_HISTORICAL_PREVIEW'));
  assert(!first[1].includes('FMS_HISTORICAL_PREVIEW'));
  const masterPath = path.join(temp, 'src/Falls_Master.html'), original = fs.readFileSync(masterPath);
  const marker = '\n<!-- build propagation check -->\n';
  fs.appendFileSync(masterPath, marker);
  assert.notEqual(run('--check').status, 0, 'a master edit invalidates both builds');
  assert.equal(run().status, 0);
  const second = outputBytes();
  for (const html of second.slice(0, 2)) assert(html.includes(marker));
  assert.equal(run('--check').status, 0);
  fs.appendFileSync(path.join(temp, 'dist', outputs[1]), 'tampered');
  assert.notEqual(run('--check').status, 0, 'tampered output must fail');
  assert.equal(run().status, 0);
  assert.deepEqual(outputBytes(), second);
  // A missing overlay anchor or leaked test token must fail before output replacement.
  fs.writeFileSync(masterPath, original.toString().replace('function activeMonitorStart()', 'function missingHook()'));
  assert.notEqual(run().status, 0); assert.deepEqual(outputBytes(), second);
  fs.writeFileSync(masterPath, original.toString() + '\n<!-- FMS_HISTORICAL_PREVIEW -->');
  assert.notEqual(run().status, 0); assert.deepEqual(outputBytes(), second);
  fs.writeFileSync(masterPath, original);
  assert.equal(run().status, 0); assert.deepEqual(outputBytes(), first);
  for (const bytes of first.slice(0, 2)) {
    const html = bytes.toString(), policy = html.match(/Content-Security-Policy" content="([^"]*)/)[1];
    for (const directive of ["default-src 'none'", 'connect-src blob:', 'font-src data:',
      "object-src 'none'", "base-uri 'none'", "form-action 'none'"]) assert(policy.includes(directive));
    for (const [, js] of html.matchAll(/<script\b[^>]*>([\s\S]*?)<\/script>/g)) {
      const hash = crypto.createHash('sha256').update(js).digest('base64');
      assert(policy.includes("'sha256-" + hash + "'"), 'each executable inline script is hash-authorized');
    }
    assert(!/<script[^>]+src\s*=|<link[^>]+href\s*=\s*["']https?:/i.test(html));
  }
  console.log('PASS: deterministic two-output builds, shared master propagation, exact output hashes, stale/tamper detection, failed-build preservation, dev-only controls and CSP hashes.');
} finally {
  const resolved = fs.realpathSync(temp), parent = fs.realpathSync(os.tmpdir());
  if (path.dirname(resolved) !== parent || !path.basename(resolved).startsWith('lodestone-build-test-')) {
    throw Error('Refusing to remove unexpected temporary directory');
  }
  fs.rmSync(resolved, {recursive: true, force: true});
}
