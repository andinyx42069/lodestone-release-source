import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { root } from './source-files.mjs';

function run(command,args){const win=process.platform==='win32',executable=win&&command==='npm'?'npm.cmd':command;const result=spawnSync(executable,args,{cwd:root,stdio:'inherit',env:process.env,shell:win&&executable.endsWith('.cmd')});assert.equal(result.status,0,`${command} verification stage failed.`);}
run('node',['scripts/check-public-scope.mjs']);
run('node',['scripts/check-private-artifacts.mjs']);
run('node',['scripts/check-engine-boundary.mjs']);
run('node',['scripts/verify-source-manifest.mjs']);
run('npm',['run','build']);
run('node',['scripts/run-discovered-tests.mjs']);
run('node',['test/run-source-policy.mjs']);
run('node',['scripts/verify-engine-package.mjs']);
run('node',['scripts/compare-engine-artifact.mjs']);
run('node',['scripts/verify-source-manifest.mjs']);
console.log('Engine-only source snapshot verification passed.');
