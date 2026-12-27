import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { join } from 'node:path';
import { root,sourceFiles } from './source-files.mjs';

const manifest=JSON.parse(readFileSync(join(root,'SOURCE-MANIFEST.json'),'utf8')),files=sourceFiles().filter(file=>file.name!=='SOURCE-MANIFEST.json');
const version=JSON.parse(readFileSync(join(root,'packages/report-engine/package.json'),'utf8')).version;
const provenance=JSON.parse(readFileSync(join(root,'PROVENANCE.json'),'utf8'));
assert.equal(manifest.engineVersion,version);assert.equal(provenance.engineVersion,version);assert.equal(provenance.package.version,version);
assert.deepEqual(files.map(file=>file.name).sort(),Object.keys(manifest.files).sort());
for(const file of files){const bytes=readFileSync(file.path);assert.equal(bytes.length,manifest.files[file.name].bytes);assert.equal(createHash('sha256').update(bytes).digest('hex'),manifest.files[file.name].sha256);}
assert.equal(manifest.privateGitHistoryIncluded,false);console.log(`All ${files.length} source-manifest pins verified.`);
