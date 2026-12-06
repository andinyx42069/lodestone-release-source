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
 for(const name of ['src','vendor','scripts','test','resources','delivery-source'])fs.cpSync(path.join(original,name),path.join(root,name),{recursive:true});
 fs.mkdirSync(path.join(root,'docs'));
 for(const name of ['LICENSE','package.json','DEPENDENCY-SOURCE-LINKS.json'])fs.copyFileSync(path.join(original,name),path.join(root,name));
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
 check(directives.get('media-src').join(' ')=="'self'",'Training videos must use only the same origin');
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
 const sheetManifestPath=path.join(root,'vendor/sheetjs-integrity.json'),sheetManifestBytes=fs.readFileSync(sheetManifestPath),sheetManifest=JSON.parse(sheetManifestBytes);
 const sheetPath=path.join(root,'vendor/xlsx.full.min.js'),sheetBytes=fs.readFileSync(sheetPath);
 check(sheetManifest.version==='0.20.3'&&info.sheetjsRuntime==='0.20.3','Build metadata must identify the exact approved SheetJS version');
 check(sheetBytes.length===951904&&crypto.createHash('sha256').update(sheetBytes).digest('hex')==='cc015130aa8521e7f088f88898eba949ccdcbfb38df0bd129b44b7273c3a6f41','SheetJS must retain the exact reviewed Falls full browser runtime');
 const sheetLicense=fs.readFileSync(path.join(root,'vendor/SHEETJS-LICENSE.txt'));
 check(sheetLicense.length===11355&&crypto.createHash('sha256').update(sheetLicense).digest('hex')==='4d2a38ac35cda06a555c84074a819d413339cd3691b822cae50f8f322fe01f64','SheetJS must retain the exact upstream Apache license');
 const sheetScript=sheetBytes.toString('utf8'),sheetScriptHash="'sha256-"+crypto.createHash('sha256').update(sheetScript).digest('base64')+"'";
 check(scripts.filter(content=>content===sheetScript).length===1&&sources.includes(sheetScriptHash),'The exact SheetJS runtime must have one dedicated hash-authorized script');
 const escapeLicense=value=>value.replace(/[&<>]/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;'}[c]));
 check(html.includes('<summary>SheetJS Community Edition 0.20.3 · Apache-2.0</summary>')&&html.includes(escapeLicense(sheetLicense.toString('utf8')))&&html.includes('Includes codepage tables 1.15.0, CFB 1.2.2 and CRC32 1.2.0.'),'Offline HTML must include the full SheetJS license and original bundled-component attribution');
 const sourceLinks=JSON.parse(fs.readFileSync(path.join(root,'DEPENDENCY-SOURCE-LINKS.json'))),sheetSource=sourceLinks.unchangedDependencySources.find(row=>row.path==='upstream/xlsx-0.20.3.tgz');
 check(sourceLinks.networkNeededForAppBuild===false&&sheetSource?.bytes===2409319&&sheetSource.sha256==='8dc73fc3b00203e72d176e85b50938627c7b086e607c682e8d3c22c02bb99fe8'&&sheetSource.url==='https://raw.githubusercontent.com/andinyx42069/lodestone-release-source/main/falls/third-party-source/xlsx-0.20.3.tgz','Readable preferred SheetJS source must use the exact existing archive and checksum without a build download');
 for(const name of ['src/workbook.js','vendor/sheetjs-integrity.json','DEPENDENCY-SOURCE-LINKS.json']){
  const file=path.join(root,name),bytes=fs.readFileSync(file);
  fs.appendFileSync(file,name.endsWith('.js')?'\n// Source-fingerprint coverage check.\n':'\n');
  const changed=build();check(changed.status===0,'A source-only fingerprint fixture must build: '+name);
  const changedInfo=JSON.parse(fs.readFileSync(path.join(root,'dist/build-info.json'),'utf8'));
  check(changedInfo.sourceSha256!==info.sourceSha256,'Source fingerprint must include the new workbook/provenance input: '+name);
  if(!name.endsWith('.js'))check(changedInfo.releaseSha256===info.releaseSha256,'Metadata-only source changes must not change the runtime: '+name);
  fs.writeFileSync(file,bytes);
 }
 for(const name of ['xlsx.full.min.js','SHEETJS-LICENSE.txt','SHEETJS-NOTICE.txt']){
  const file=path.join(root,'vendor',name),bytes=fs.readFileSync(file),corrupt=Buffer.from(bytes);corrupt[corrupt.length-1]^=1;fs.writeFileSync(file,corrupt);
  const rejected=build();check(rejected.status!==0&&rejected.stderr.includes('SheetJS runtime integrity mismatch: '+name),'Single-byte SheetJS runtime/license/notice corruption must stop publication: '+name);fs.writeFileSync(file,bytes);
 }
 fs.writeFileSync(sheetManifestPath,JSON.stringify({...sheetManifest,version:'0.0.1'}));
 const wrongSheetVersion=build();check(wrongSheetVersion.status!==0&&wrongSheetVersion.stderr.includes('Unreviewed SheetJS runtime version'),'A SheetJS version change requires explicit review');fs.writeFileSync(sheetManifestPath,sheetManifestBytes);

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
