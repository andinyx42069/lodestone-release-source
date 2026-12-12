import assert from 'node:assert/strict';
import { readFileSync,readdirSync } from 'node:fs';
import { join,dirname,resolve,sep } from 'node:path';
import { root } from './source-files.mjs';

const base=join(root,'packages/report-engine/src'),forbidden=[/\bfetch\s*\(/,/\bXMLHttpRequest\b/,/\bWebSocket\b/,/\blocalStorage\b/,/\bsessionStorage\b/];
function walk(dir){for(const entry of readdirSync(dir,{withFileTypes:true})){const path=join(dir,entry.name);if(entry.isDirectory())walk(path);else if(/\.ts$/.test(path)){
  const text=readFileSync(path,'utf8');for(const rule of forbidden)assert(!rule.test(text),'Engine network or persistence boundary violation.');
  for(const match of text.matchAll(/(?:\bfrom\s*|\bimport\s*\()(['"])([^'"]+)\1/g)){
    const target=match[2];assert(target.startsWith('.'),'Shared engine cannot import an external runtime module.');
    assert(resolve(dirname(path),target).startsWith(base+sep),'Shared engine import escapes its source boundary.');
  }
}}}
walk(base);console.log('Shared engine source boundary verified.');
