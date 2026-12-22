import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { readdirSync } from 'node:fs';
import { join, relative } from 'node:path';
import { fileURLToPath } from 'node:url';

const repoRoot = fileURLToPath(new URL('..', import.meta.url));
const packagesRoot = fileURLToPath(new URL('../packages/', import.meta.url));
const testEntries = discover(packagesRoot)
  .filter((path) => /(?:^|[\\/])test[\\/]run-[^\\/]+\.mjs$/i.test(path))
  .filter((path) => !/(?:^|[\\/])run-private-/i.test(path))
  .sort();

assert(testEntries.length > 0, 'No public test runners were discovered.');

for (const entry of testEntries) {
  const label = relative(repoRoot, entry);
  console.log(`Running ${label}`);
  const result = spawnSync(process.execPath, [entry], {
    cwd: repoRoot,
    env: process.env,
    stdio: 'inherit',
  });
  assert.equal(result.status, 0, `${label} failed.`);
}

console.log(`All ${testEntries.length} discovered public test runners passed.`);

function discover(directory) {
  const found = [];
  for (const entry of readdirSync(directory, { withFileTypes: true })) {
    const path = join(directory, entry.name);
    if (entry.isDirectory()) found.push(...discover(path));
    else found.push(path);
  }
  return found;
}
