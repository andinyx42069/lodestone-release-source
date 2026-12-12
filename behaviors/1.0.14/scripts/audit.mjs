// SPDX-License-Identifier: AGPL-3.0-or-later
import fs from 'node:fs';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import crypto from 'node:crypto';
import assert from 'node:assert/strict';
import zlib from 'node:zlib';
const root=path.resolve(path.dirname(fileURLToPath(import.meta.url)),'..'),read=p=>fs.readFileSync(path.join(root,p),'utf8');
const build=JSON.parse(read('dist/BUILD.json')),html=read('dist/index.html'),hash=s=>crypto.createHash('sha256').update(s).digest('hex');
assert(!html.includes('\ufffd'),'Replacement character in delivered text');
assert.equal(hash(html),build.html.sha256);
const scripts=[...html.matchAll(/<script(?:\s[^>]*)?>([\s\S]*?)<\/script>/g)].map(m=>m[1]);assert.equal(scripts.length,1);
for(const script of scripts){const pin=crypto.createHash('sha256').update(script).digest('base64');assert(build.headers['Content-Security-Policy'].includes("'sha256-"+pin+"'"));}
assert(!/script-src[^;]*unsafe-inline/.test(html));assert(!/<script[^>]+src=/.test(html));
assert(!/<link[^>]+href=["']https?:/.test(html));assert.equal(build.engineVersion,'0.1.19');assert.equal(build.pdfjsVersion,'6.5.438');
const authored=fs.readdirSync(path.join(root,'src')).filter(f=>/\.(mjs|css|html)$/.test(f));
for(const name of authored){const text=read('src/'+name);assert(!text.includes('\u2014'),'Em dash in authored source '+name);}
assert(!/border-radius\s*:\s*(?!0(?:px)?\s*[;}])[^;}]+/i.test(read('src/styles.css')),'Non-square active style');
const workerBytes=fs.readFileSync(path.join(root,'dist/server/index.js')),workerGzipBytes=zlib.gzipSync(workerBytes).length;
assert.equal(workerBytes.length,build.worker.bytes);assert.equal(hash(workerBytes),build.worker.sha256);
assert.equal(workerGzipBytes,build.worker.gzipBytes);assert(workerGzipBytes<=10*1024*1024,'Worker exceeds the existing 10 MiB compressed delivery limit');
const worker=await import('data:text/javascript;base64,'+workerBytes.toString('base64'));
const headers=(response,extra={})=>assert.deepEqual([...response.headers.entries()].sort(),[...new Headers({...build.headers,...extra}).entries()].sort());
const zipHeaders={'Content-Type':'application/zip','Content-Disposition':'attachment; filename="Lodestone_Behaviors_RELEASE.zip"'},sourceHeaders={'Content-Type':'application/zip','Content-Disposition':'attachment; filename="Lodestone_Behaviors_SOURCE.zip"'};
const deliveries=[['/','index.html',{}],['/index.html','index.html',{}],['/Lodestone_Behaviors_RELEASE.zip','Lodestone_Behaviors_RELEASE.zip',zipHeaders],...['/source','/source/','/source.zip'].map(route=>[route,'source.zip',sourceHeaders])];
let deliveryChecks=0;
for(const [route,file,extra]of deliveries)for(const method of ['GET','HEAD']){
  const response=await worker.default.fetch(new Request('https://example.invalid'+route,{method}));assert.equal(response.status,200);headers(response,extra);
  assert.deepEqual(Buffer.from(await response.arrayBuffer()),method==='HEAD'?Buffer.alloc(0):fs.readFileSync(path.join(root,'dist',file)));deliveryChecks++;
}
for(const method of ['GET','HEAD']){
  const response=await worker.default.fetch(new Request('https://example.invalid/missing',{method}));assert.equal(response.status,404);headers(response);assert.equal(await response.text(),'Not found');deliveryChecks++;
}
for(const [route]of [...deliveries,['/missing']])for(const method of ['POST','PUT','DELETE','PATCH','OPTIONS']){
  const response=await worker.default.fetch(new Request('https://example.invalid'+route,{method}));assert.equal(response.status,405);headers(response,{Allow:'GET, HEAD'});assert.equal(await response.text(),'Method not allowed');deliveryChecks++;
}
console.log(JSON.stringify({passed:true,scope:'Source, exact CSP/script, Worker delivery and input-network policy checks',htmlSha256:build.html.sha256,deliveryChecks,workerGzipBytes,workerGzipLimit:10*1024*1024}));
