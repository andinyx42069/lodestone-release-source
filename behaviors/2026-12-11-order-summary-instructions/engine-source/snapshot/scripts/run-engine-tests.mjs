import assert from 'node:assert/strict';
import {readdirSync} from 'node:fs';
import {spawnSync} from 'node:child_process';
import {fileURLToPath} from 'node:url';
const directory=new URL('../packages/report-engine/test/',import.meta.url);
const tests=readdirSync(directory).filter(name=>/^run-(?!private-).+\.mjs$/.test(name)).sort();
assert(tests.length>0,'No self-contained public engine tests discovered.');
for(const test of tests) {
  const result=spawnSync(process.execPath,[fileURLToPath(new URL(test,directory))],{stdio:'inherit',env:process.env});
  assert.equal(result.status,0,`${test} failed`);
}
console.log(`All ${tests.length} self-contained public engine runners passed.`);
