// SPDX-License-Identifier: AGPL-3.0-or-later
import fs from 'node:fs';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import crypto from 'node:crypto';
import assert from 'node:assert/strict';
const root=path.resolve(path.dirname(fileURLToPath(import.meta.url)),'..'),read=p=>fs.readFileSync(path.join(root,p),'utf8');
const build=JSON.parse(read('dist/BUILD.json')),html=read('dist/index.html'),hash=s=>crypto.createHash('sha256').update(s).digest('hex');
assert(!html.includes('\ufffd'),'Replacement character in delivered text');
assert.equal(hash(html),build.html.sha256);
const scripts=[...html.matchAll(/<script(?:\s[^>]*)?>([\s\S]*?)<\/script>/g)].map(m=>m[1]);assert.equal(scripts.length,1);
for(const script of scripts){const pin=crypto.createHash('sha256').update(script).digest('base64');assert(build.headers['Content-Security-Policy'].includes("'sha256-"+pin+"'"));}
assert(!/script-src[^;]*unsafe-inline/.test(html));assert(!/<script[^>]+src=/.test(html));
assert(!/<link[^>]+href=["']https?:/.test(html));assert.equal(build.engineVersion,'0.1.14');assert.equal(build.pdfjsVersion,'6.5.438');
const authored=fs.readdirSync(path.join(root,'src')).filter(f=>/\.(mjs|css|html)$/.test(f));
for(const name of authored){const text=read('src/'+name);assert(!text.includes('\u2014'),'Em dash in authored source '+name);}
assert(!/border-radius\s*:\s*(?!0(?:px)?\s*[;}])[^;}]+/i.test(read('src/styles.css')),'Non-square active style');
const worker=await import('data:text/javascript;base64,'+Buffer.from(read('dist/server/index.js')).toString('base64'));
const response=await worker.default.fetch(new Request('https://example.invalid/'));assert.equal(response.status,200);assert.equal(hash(Buffer.from(await response.arrayBuffer())),build.html.sha256);
for(const method of ['POST','PUT','DELETE'])assert.equal((await worker.default.fetch(new Request('https://example.invalid/',{method}))).status,405);
assert.equal((await worker.default.fetch(new Request('https://example.invalid/missing'))).status,404);
const download=await worker.default.fetch(new Request('https://example.invalid/Lodestone_Behaviors_RELEASE.zip'));assert.equal(hash(Buffer.from(await download.arrayBuffer())),build.zip.sha256);
console.log(JSON.stringify({passed:true,scope:'Source, exact CSP/script, Worker delivery and input-network policy checks',htmlSha256:build.html.sha256}));
