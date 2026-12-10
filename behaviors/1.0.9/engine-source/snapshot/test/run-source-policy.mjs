import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { restrictedTextCount,forbiddenSourcePath } from '../scripts/privacy-policy.mjs';

const phrase='restricted fixture marker',rule={length:phrase.length,sha256:createHash('sha256').update(phrase).digest('hex')};
assert.equal(restrictedTextCount('prefix RESTRICTED\tFIXTURE\nMARKER suffix',[rule]),1);
assert.equal(restrictedTextCount('xrestricted fixture markerz',[rule]),1);
assert.equal(restrictedTextCount('Test, Resident 01',[rule]),0);
assert(forbiddenSourcePath('private-reports/test-input.txt'));
assert(forbiddenSourcePath('reports/test-input.pdf'));
assert(forbiddenSourcePath('.env.local'));
assert(!forbiddenSourcePath('packages/report-engine/src/index.ts'));
console.log('Generic source-policy regression passed.');
