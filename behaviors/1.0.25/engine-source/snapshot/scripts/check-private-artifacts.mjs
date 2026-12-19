import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { sourceFiles } from './source-files.mjs';
import { forbiddenSourcePath,restrictedTextCount } from './privacy-policy.mjs';
import { recoveryArtifacts } from './recovery-artifacts.mjs';

const files=sourceFiles(),forbidden=files.filter(file=>forbiddenSourcePath(file.name));
assert.equal(forbidden.length,0,`Privacy guard found ${forbidden.length} prohibited source artifact(s); paths are not printed.`);
let restricted=0,credentials=0;
function inspect(text){restricted+=restrictedTextCount(text);if(/(?:gh[pousr]_[A-Za-z0-9]{36,}|github_pat_[A-Za-z0-9_]{70,}|-----BEGIN (?:RSA |EC |OPENSSH |DSA )?PRIVATE KEY-----)/.test(text))credentials++;}
for(const file of files){
  restricted+=restrictedTextCount(file.name);
  const bytes=readFileSync(file.path);if(bytes.includes(0))continue;
  inspect(bytes.toString('utf8'));
}
for(const artifact of recoveryArtifacts())for(const member of artifact.members){restricted+=restrictedTextCount(member.path);assert(!member.bytes.includes(0),'Recovery package must contain text only.');inspect(member.bytes.toString('utf8'));}
assert.equal(restricted,0,`Privacy guard found ${restricted} restricted text match(es); content is not printed.`);
assert.equal(credentials,0,`Privacy guard found ${credentials} credential candidate file(s); content is not printed.`);
console.log('Source privacy guard passed without printing identifying content.');
