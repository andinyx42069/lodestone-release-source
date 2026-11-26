const assert=require('node:assert/strict');
const fs=require('node:fs'),os=require('node:os'),path=require('node:path'),crypto=require('node:crypto');
const {spawnSync}=require('node:child_process');
const original=path.resolve(__dirname,'..');
const scratch=fs.mkdtempSync(path.join(os.tmpdir(),'rd-build-security-'));
const root=path.join(scratch,'app');
let checks=0;
function check(condition,message){assert.ok(condition,message);checks++;}
function build(){return spawnSync(process.execPath,['scripts/build.cjs'],{cwd:root,encoding:'utf8',timeout:30000,windowsHide:true});}
try{
 fs.mkdirSync(root);
 for(const name of ['src','vendor','scripts','test'])fs.cpSync(path.join(original,name),path.join(root,name),{recursive:true});
 fs.mkdirSync(path.join(root,'docs'));
 for(const name of ['LICENSE','package.json'])fs.copyFileSync(path.join(original,name),path.join(root,name));
 fs.copyFileSync(path.join(original,'docs/COUNTY-DATA.md'),path.join(root,'docs/COUNTY-DATA.md'));
 // Deliberately mix Windows and classic-Mac line endings before building.
 const template=path.join(root,'src/index.html');
 fs.writeFileSync(template,fs.readFileSync(template,'utf8').replace(/\r\n?/g,'\n').replace(/\n/g,'\r\n'));
 const app=path.join(root,'src/app.js');
 fs.writeFileSync(app,fs.readFileSync(app,'utf8').replace(/\r\n?/g,'\n').replace(/\n/g,'\r'));
 const good=build();check(good.status===0,'Verified vendor runtime must build: '+good.stderr);
 const html=fs.readFileSync(path.join(root,'dist/index.html'),'utf8');
 check(!html.includes('\r'),'Published script hashes must use browser-normalized LF line endings');
 const info=JSON.parse(fs.readFileSync(path.join(root,'dist/build-info.json'),'utf8'));
 const meta=html.match(/http-equiv="Content-Security-Policy" content="([^"]+)"/)[1];
 check(meta===info.csp,'Build metadata and document must publish the same CSP');
 const directives=new Map(meta.split(';').map(s=>s.trim().split(/\s+/)).map(([name,...values])=>[name,values]));
 const sources=directives.get('script-src');
 check(!sources.includes("'unsafe-inline'"),'Unapproved inline scripts must not be allowed');
 check(!sources.includes("'unsafe-eval'"),'String evaluation must not be allowed');
 check(sources.includes('blob:'),'Offline PDF modules must be supported');
 check(directives.get('worker-src').join(' ')==='blob:','Only local Blob workers are allowed');
 check(directives.get('connect-src').join(' ')==='blob: https://geocoding.geo.census.gov','Only local Blob data and the approved Census host are allowed');
 check(sources.filter(value=>value.startsWith('https:')).join(' ')==='https://geocoding.geo.census.gov','Only the approved Census host is an external script exception for its isolated worker');
 check(directives.get('frame-src').join(' ')==="'none'",'Census transport must not create a frame');
 check(directives.get('style-src').includes("'unsafe-inline'"),'Existing dynamic tooltip layout must remain supported');
 check(directives.get('base-uri').join(' ')==="'none'"&&directives.get('form-action').join(' ')==="'none'"&&directives.get('object-src').join(' ')==="'none'",'Other restrictive policy directives must remain');
 const scripts=[...html.matchAll(/<script\b[^>]*>([\s\S]*?)<\/script\s*>/gi)].map(m=>m[1]);
 check(scripts.length>=8,'All application components must be present');
 for(const content of scripts){
  const hash="'sha256-"+crypto.createHash('sha256').update(content,'utf8').digest('base64')+"'";
  check(sources.includes(hash),'Every exact output script must be approved by its SHA256');
 }
 check(sources.filter(s=>s.startsWith("'sha256-")).length===new Set(scripts).size,'Policy must have no additional unreviewed inline script hashes');
 const injected="window.untrustedImportedScript=true";
 check(!sources.includes("'sha256-"+crypto.createHash('sha256').update(injected,'utf8').digest('base64')+"'"),'A newly injected script must not match an approved hash');
 const manifest=JSON.parse(fs.readFileSync(path.join(root,'vendor/integrity.json'),'utf8'));
 check(info.pdfRuntime===manifest.version,'Build metadata must identify the verified runtime');
 const {adaptClassicWorker}=require(path.join(root,'src/io.js'));
 const officialWorker=fs.readFileSync(path.join(root,'vendor/pdf.worker.mjs'),'utf8');
 const classicWorker=adaptClassicWorker(officialWorker);
 check(manifest.version==='6.5.438','Offline worker adapter must be reviewed with any PDF runtime upgrade');
 check(classicWorker.startsWith("'use strict';\n")&&!classicWorker.includes('import.meta')&&!classicWorker.includes('export{WorkerMessageHandler};'),'Classic worker transport preserves strict mode and removes only module syntax');
 check(classicWorker==="'use strict';\n"+officialWorker.slice(0,-'export{WorkerMessageHandler};'.length).replaceAll('import.meta.url','self.location.href'),'Classic worker derives deterministically from the exact verified module');
 new (require('node:vm').Script)(classicWorker);
 check(true,'Derived classic worker must parse as a classic script without evaluation');
 assert.throws(()=>adaptClassicWorker(officialWorker.replace('pdfjsVersion = 6.5.438','pdfjsVersion = 6.6.0')),/supported 6.5.438 transport/);
 check(true,'Unreviewed runtime upgrades must reject the offline transport adapter');
 for(const name of ['pdf.mjs','pdf.worker.mjs']){
  const file=path.join(root,'vendor',name),bytes=fs.readFileSync(file);
  check(crypto.createHash('sha256').update(bytes).digest('hex')===manifest.files[name].sha256,'Original vendor must match pinned digest: '+name);
  const corrupt=Buffer.from(bytes);corrupt[corrupt.length-1]^=1;fs.writeFileSync(file,corrupt);
  const rejected=build();
  check(rejected.status!==0&&rejected.stderr.includes('PDF runtime integrity mismatch: '+name),'Single-byte vendor corruption must stop publication: '+name);
  fs.writeFileSync(file,bytes);
 }
 const changedManifest={...manifest,version:'0.0.1'};
 fs.writeFileSync(path.join(root,'vendor/integrity.json'),JSON.stringify(changedManifest));
 const wrongVersion=build();
 check(wrongVersion.status!==0&&wrongVersion.stderr.includes('PDF runtime version mismatch'),'A misleading runtime version must stop publication');
 console.log(JSON.stringify({suite:'build-security',checks,status:'passed'}));
}finally{fs.rmSync(scratch,{recursive:true,force:true});}
