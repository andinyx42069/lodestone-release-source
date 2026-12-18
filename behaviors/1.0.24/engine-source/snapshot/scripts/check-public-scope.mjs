import assert from 'node:assert/strict';
import { readFileSync,readdirSync } from 'node:fs';
import { sourceFiles,root } from './source-files.mjs';
import { join } from 'node:path';

const pkg=JSON.parse(readFileSync(join(root,'package.json'),'utf8'));
assert.equal(pkg.private,true);
assert.deepEqual(pkg.workspaces,['packages/report-engine','packages/pdf-reader']);
assert.deepEqual(readdirSync(join(root,'packages')).sort(),['pdf-reader','report-engine']);
const roots=new Set(['README.md','AGENTS.md','.gitattributes','.gitignore','.npmrc','package.json','package-lock.json','PROVENANCE.json','SOURCE-MANIFEST.json','source-policy.json']);
for(const file of sourceFiles()){
  assert(roots.has(file.name)||/^(?:packages\/(?:report-engine|pdf-reader)\/|scripts\/|test\/|docs\/|releases\/|\.github\/workflows\/)/.test(file.name),'File outside the engine snapshot scope.');
  assert(!/(?:^|\/)run-private-/.test(file.name),'Private corpus runners are not included.');
}
console.log('Engine-only source scope verified.');
