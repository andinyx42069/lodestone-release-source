import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { existsSync, readFileSync } from 'node:fs';
import { basename } from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const packageRoot = new URL('../packages/report-engine/', import.meta.url);
const packageDirectory = fileURLToPath(packageRoot);
const packageJson = JSON.parse(readFileSync(new URL('package.json', packageRoot), 'utf8'));
const expectedTarball = `andinyx42069-report-engine-${packageJson.version}.tgz`;
const artifactFile = `report-engine/${expectedTarball}`;
const releasePath = new URL(`../releases/${artifactFile}`, import.meta.url);
const manifestPath = new URL('../releases/report-engine-artifacts.json', import.meta.url);

assert.notEqual(packageJson.version, '0.1.9', '0.1.9 is immutable.');
assert.equal(packageJson.name, '@andinyx42069/report-engine');

const dryRun = spawnSync(platformCommand('npm'), ['pack', '--dry-run', '--json'], {
  cwd: packageDirectory,
  encoding: 'utf8',
  shell: process.platform === 'win32',
});
assert.equal(dryRun.status, 0, dryRun.stderr || 'npm pack --dry-run failed.');
const [packed] = JSON.parse(dryRun.stdout);
assert.equal(packed.filename, expectedTarball);
assert(packed.files.every(({ path }) => path === 'package.json' || path.startsWith('dist/')), 'Package contains files outside dist/ and package.json.');
assert(packed.files.some(({ path }) => path === 'dist/index.js'), 'Package is missing dist/index.js.');
assert(packed.files.some(({ path }) => path === 'dist/index.d.ts'), 'Package is missing dist/index.d.ts.');

assert(existsSync(releasePath), `Missing offline recovery artifact releases/${artifactFile}.`);
assert(existsSync(manifestPath), 'Missing releases/report-engine-artifacts.json.');
const manifest = JSON.parse(readFileSync(manifestPath, 'utf8'));
const artifact = manifest.artifacts?.find((item) => item.version === packageJson.version);
assert(artifact, `Artifact manifest does not contain ${packageJson.version}.`);
assert.equal(artifact.file, artifactFile);
const actualSha256 = createHash('sha256').update(readFileSync(releasePath)).digest('hex');
assert.equal(artifact.sha256, actualSha256, `${basename(releasePath.pathname)} SHA-256 differs from the artifact manifest.`);

console.log(`${packageJson.name}@${packageJson.version} package and offline artifact verified (${actualSha256}).`);

function platformCommand(command) {
  return process.platform === 'win32' ? `${command}.cmd` : command;
}
