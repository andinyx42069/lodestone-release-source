import assert from 'node:assert/strict';
import { readFileSync,mkdirSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { join } from 'node:path';
import { spawnSync } from 'node:child_process';
import { root } from './source-files.mjs';
import { recoveryArtifacts } from './recovery-artifacts.mjs';

const dest=join(root,'.verification/fresh-pack');mkdirSync(dest,{recursive:true});
const npm=process.platform==='win32'?'npm.cmd':'npm',packed=spawnSync(npm,['pack','--json','--pack-destination',dest],{cwd:join(root,'packages/report-engine'),encoding:'utf8',shell:process.platform==='win32'});
assert.equal(packed.status,0,'Fresh engine npm pack failed.');const[entry]=JSON.parse(packed.stdout);
const version=JSON.parse(readFileSync(join(root,'packages/report-engine/package.json'),'utf8')).version;
const artifact=recoveryArtifacts().find(artifact=>artifact.version===version);assert(artifact,'Current recovery artifact is required.');
const fresh=readFileSync(join(dest,entry.filename)),accepted=artifact.bytes;
assert.equal(entry.version,version);assert.equal(entry.entryCount,artifact.members.length);assert.deepEqual(fresh,accepted,'Fresh engine package differs from the immutable recovery archive.');
console.log(JSON.stringify({packageExact:true,bytes:fresh.length,sha256:createHash('sha256').update(fresh).digest('hex'),members:entry.entryCount}));
