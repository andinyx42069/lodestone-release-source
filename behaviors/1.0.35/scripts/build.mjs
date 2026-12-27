// SPDX-License-Identifier: AGPL-3.0-or-later
import fs from 'node:fs';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import crypto from 'node:crypto';
import zlib from 'node:zlib';
import {build,transform} from 'esbuild';
import {residentIntake} from './resident-intake.mjs';
const root=path.resolve(path.dirname(fileURLToPath(import.meta.url)),'..');
const read=name=>fs.readFileSync(path.join(root,name),'utf8');
const sha=bytes=>crypto.createHash('sha256').update(bytes).digest('hex');
const integrity=JSON.parse(read('vendor/integrity.json'));
for(const [name,pin] of Object.entries(integrity)){
  const bytes=fs.readFileSync(path.join(root,'vendor',name));
  if(bytes.length!==pin.bytes||sha(bytes)!==pin.sha256)throw new Error('Vendor integrity mismatch: '+name);
}
const engineIntegrity=JSON.parse(read('vendor/engine-integrity.json'));
for(const [name,pin] of Object.entries(engineIntegrity)){
  const bytes=fs.readFileSync(path.join(root,'vendor',name));
  if(bytes.length!==pin.bytes||sha(bytes)!==pin.sha256)throw new Error('Engine source/runtime integrity mismatch: '+name);
}
const enginePackage=JSON.parse(read('vendor/report-engine/package.json'));
if(enginePackage.version!=='0.1.22')throw new Error('The exact report-engine version is required.');
const readerPackage=JSON.parse(read('vendor/pdf-reader/package.json'));
if(readerPackage.version!=='0.1.1')throw new Error('The exact PDF reader version is required.');
if(!read('vendor/pdf.mjs').includes('pdfjsVersion = 6.5.438')||!read('vendor/pdf.worker.mjs').includes('pdfjsVersion = 6.5.438'))throw new Error('PDF.js version mismatch.');
const licenses=[{name:'Behavior Management System',text:read('LICENSE')},...fs.readdirSync(path.join(root,'vendor')).filter(n=>n.endsWith('.txt')).map(name=>({name,text:read('vendor/'+name)}))];
const config=JSON.parse(read('build-config.json'));
const excluded=new Set(['node_modules','.git','.sites-checkout','.sites-runtime','test-results']);
function sourceFiles(directory=root){return fs.readdirSync(directory,{withFileTypes:true}).flatMap(item=>{
  const file=path.join(directory,item.name),relative=path.relative(root,file).split(path.sep).join('/');
  if(excluded.has(item.name)||(directory===root&&item.name==='dist')||relative==='engine-source/snapshot/.verification'||/^engine-source\/snapshot\/packages\/[^/]+\/dist$/.test(relative))return [];
  return item.isDirectory()?sourceFiles(file):item.isFile()?[[relative,fs.readFileSync(file)]]:[];
});}
const sourceEntries=sourceFiles().sort((a,b)=>a[0].localeCompare(b[0]));
const sourceArchive=zip(sourceEntries);
// A classic Blob worker also starts from file://, whose opaque origin can
// leave a module worker waiting indefinitely. Keep the vendored source exact.
const pdfWorker=await transform(read('vendor/pdf.worker.mjs'),{format:'iife',target:'es2022',minify:true,legalComments:'inline',sourcefile:'pdf.worker.mjs'});
const result=await build({entryPoints:[path.join(root,'src/main.mjs')],plugins:[residentIntake],bundle:true,write:false,format:'iife',platform:'browser',target:'es2022',minify:true,legalComments:'inline',
  define:{__PDF_WORKER_SOURCE__:JSON.stringify(pdfWorker.code),'process.env.NODE_ENV':'"production"'},
  alias:{'pdfjs-dist/legacy/build/pdf.mjs':path.join(root,'vendor/pdf.mjs'),'@andinyx42069/report-engine':path.join(root,'vendor/report-engine/dist/index.js')},external:['node:*']});
const js=('window.BEHAVIORS_LICENSES='+JSON.stringify(licenses)+';window.BEHAVIORS_SOURCE_URL='+JSON.stringify(config.sourceUrl)+';window.BEHAVIORS_AUDIENCE='+JSON.stringify(config.audience)+';window.BEHAVIORS_COMPONENTS="report-engine 0.1.22; PDF.js 6.5.438; SheetJS CE 0.20.3; IBM Plex Sans; Cormorant Garamond";\n'+result.outputFiles[0].text).replace(/<\/script/gi,'<\\/script');
const csp="default-src 'none'; script-src 'sha256-"+crypto.createHash('sha256').update(js).digest('base64')+"' blob:; style-src 'unsafe-inline'; font-src data:; img-src data: blob:; worker-src blob:; connect-src blob:; object-src 'none'; base-uri 'none'; form-action 'none'; frame-ancestors 'none'";
const metaCsp=csp.replace("; frame-ancestors 'none'",'');
const html=read('src/index.html').replace('<link rel="stylesheet" href="./styles.css">',()=>`<style>${read('vendor/fonts.css')}\n${read('src/styles.css')}</style>`)
  .replace('<meta charset="utf-8">','<meta charset="utf-8">\n<meta http-equiv="Content-Security-Policy" content="'+metaCsp+'">')
  .replace('</body>',()=>`<script>${js}</script>\n</body>`);
fs.mkdirSync(path.join(root,'dist/server'),{recursive:true});fs.writeFileSync(path.join(root,'dist/index.html'),html);
fs.writeFileSync(path.join(root,'dist/source.zip'),sourceArchive);
const headers={'Content-Type':'text/html; charset=utf-8','Content-Security-Policy':csp,'Strict-Transport-Security':'max-age=31536000','X-Content-Type-Options':'nosniff','Referrer-Policy':'no-referrer','X-Frame-Options':'DENY','Cache-Control':'no-store, no-transform','X-Robots-Tag':'noindex, nofollow'};
function crc32(bytes){let crc=-1;for(const b of bytes){crc^=b;for(let bit=0;bit<8;bit++)crc=(crc>>>1)^((crc&1)?0xedb88320:0);}return(crc^-1)>>>0;}
function zip(entries,stored=new Set(),payloads=null){
  let offset=0;const parts=[],central=[];
  for(const [name,content]of entries){
    const filename=Buffer.from(name),bytes=Buffer.from(content),method=stored.has(name)?0:8,compressed=method===0?bytes:zlib.deflateRawSync(bytes,{level:9}),crc=crc32(bytes),local=Buffer.alloc(30),dir=Buffer.alloc(46);
    local.writeUInt32LE(0x04034b50);local.writeUInt16LE(20,4);local.writeUInt16LE(method,8);local.writeUInt16LE(33,12);local.writeUInt32LE(crc,14);local.writeUInt32LE(compressed.length,18);local.writeUInt32LE(bytes.length,22);local.writeUInt16LE(filename.length,26);
    payloads?.set(name,{offset:offset+local.length+filename.length,bytes:bytes.length,method});parts.push(local,filename,compressed);
    dir.writeUInt32LE(0x02014b50);dir.writeUInt16LE(20,4);dir.writeUInt16LE(20,6);dir.writeUInt16LE(method,10);dir.writeUInt16LE(33,14);dir.writeUInt32LE(crc,16);dir.writeUInt32LE(compressed.length,20);dir.writeUInt32LE(bytes.length,24);dir.writeUInt16LE(filename.length,28);dir.writeUInt32LE(offset,42);central.push(dir,filename);offset+=local.length+filename.length+compressed.length;
  }
  const c=Buffer.concat(central),end=Buffer.alloc(22);end.writeUInt32LE(0x06054b50);end.writeUInt16LE(entries.length,8);end.writeUInt16LE(entries.length,10);end.writeUInt32LE(c.length,12);end.writeUInt32LE(offset,16);return Buffer.concat([...parts,c,end]);
}
const archivePayloads=new Map();
const archive=zip([['Lodestone_Behaviors_RELEASE.html',html],['source.zip',sourceArchive],['LICENSE',read('LICENSE')],['README.txt','Behavior Management System 1.0.35 '+(config.audience==='public'?'public release':'private development candidate')+'\nExtract this ZIP and open Lodestone_Behaviors_RELEASE.html directly in Edge (file:// is supported). No local server is needed. Reports stay in the browser.\nEach report stops after 30 seconds if it cannot be read. Cancel or Escape stops reading; retry or use the hosted app if needed.\nMatching preferred source is included in source.zip. Exact engine 0.1.22 preferred source is included. See DEPENDENCY-SOURCES.json for upstream tag and registry status.\n']],new Set(['source.zip']),archivePayloads);
fs.writeFileSync(path.join(root,'dist/Lodestone_Behaviors_RELEASE.zip'),archive);
// The offline archive stores this exact source ZIP once. The Worker embeds the
// same bytes once and joins immutable surrounding segments for its download.
const sourcePayload=archivePayloads.get('source.zip');
if(sourcePayload?.method!==0||!archive.subarray(sourcePayload.offset,sourcePayload.offset+sourcePayload.bytes).equals(sourceArchive))throw new Error('Offline source ZIP segment mismatch.');
const zipBefore=archive.subarray(0,sourcePayload.offset),zipAfter=archive.subarray(sourcePayload.offset+sourcePayload.bytes);
const worker=`// SPDX-License-Identifier: AGPL-3.0-or-later\nconst HTML=${JSON.stringify(Buffer.from(html).toString('base64'))};\nconst ZIP_BEFORE=${JSON.stringify(zipBefore.toString('base64'))};\nconst ZIP_AFTER=${JSON.stringify(zipAfter.toString('base64'))};\nconst SOURCE=${JSON.stringify(sourceArchive.toString('base64'))};\nconst HEADERS=${JSON.stringify(headers)};\nconst bytes=s=>Uint8Array.from(atob(s),c=>c.charCodeAt(0));\nconst offline=()=>{const before=bytes(ZIP_BEFORE),source=bytes(SOURCE),after=bytes(ZIP_AFTER),result=new Uint8Array(before.length+source.length+after.length);result.set(before);result.set(source,before.length);result.set(after,before.length+source.length);return result;};\nexport default {async fetch(request){const url=new URL(request.url);if(!['GET','HEAD'].includes(request.method))return new Response('Method not allowed',{status:405,headers:{...HEADERS,Allow:'GET, HEAD'}});if(['/','/index.html'].includes(url.pathname))return new Response(request.method==='HEAD'?null:bytes(HTML),{headers:HEADERS});if(url.pathname==='/Lodestone_Behaviors_RELEASE.zip')return new Response(request.method==='HEAD'?null:offline(),{headers:{...HEADERS,'Content-Type':'application/zip','Content-Disposition':'attachment; filename="Lodestone_Behaviors_RELEASE.zip"'}});if(['/source','/source/','/source.zip'].includes(url.pathname))return new Response(request.method==='HEAD'?null:bytes(SOURCE),{headers:{...HEADERS,'Content-Type':'application/zip','Content-Disposition':'attachment; filename="Lodestone_Behaviors_SOURCE.zip"'}});return new Response('Not found',{status:404,headers:HEADERS});}};\n`;
const workerGzipBytes=zlib.gzipSync(worker).length;
if(workerGzipBytes>10*1024*1024)throw new Error('The Worker exceeds the existing 10 MiB compressed delivery limit.');
fs.writeFileSync(path.join(root,'dist/server/index.js'),worker);
fs.writeFileSync(path.join(root,'dist/BUILD.json'),JSON.stringify({appVersion:'1.0.35',audience:config.audience,sourceMode:config.sourceMode,engineVersion:enginePackage.version,engineSourceCommit:JSON.parse(read('engine-source/PREFERRED-SOURCE-MANIFEST.json')).sourceCommit,pdfjsVersion:'6.5.438',sheetjsVersion:'0.20.3',html:{bytes:Buffer.byteLength(html),sha256:sha(html)},zip:{bytes:archive.length,sha256:sha(archive)},source:{bytes:sourceArchive.length,sha256:sha(sourceArchive),files:sourceEntries.length},worker:{bytes:Buffer.byteLength(worker),gzipBytes:workerGzipBytes,sha256:sha(worker)},headers},null,2)+'\n');
console.log(JSON.stringify({passed:true,appVersion:'1.0.35',engineVersion:enginePackage.version,htmlSha256:sha(html),workerGzipBytes}));
