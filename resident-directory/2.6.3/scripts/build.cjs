const fs=require('node:fs'),path=require('node:path'),crypto=require('node:crypto');
const root=path.resolve(__dirname,'..'),read=p=>fs.readFileSync(path.join(root,p),'utf8');
const options=process.argv.slice(2);
if(options.length&&!(options.length===2&&options[0]==='--audience'&&['public','private'].includes(options[1])))throw Error('Use --audience public or --audience private');
const audience=options[1]||'public',securityInfoFile=audience==='private'?'src/security-info.private.js':'src/security-info.js';
const sha=b=>crypto.createHash('sha256').update(b).digest('hex');
const escape=s=>s.replace(/[&<>]/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;'}[c]));
const pdfIntegrity=JSON.parse(read('vendor/integrity.json'));
if(!/^\d+\.\d+\.\d+$/.test(pdfIntegrity.version))throw Error('Invalid PDF runtime version');
const pdfRuntime=new Map(['pdf.mjs','pdf.worker.mjs'].map(name=>{
 const expected=pdfIntegrity.files?.[name],bytes=fs.readFileSync(path.join(root,'vendor',name));
 if(!expected||!Number.isSafeInteger(expected.bytes)||expected.bytes!==bytes.length||!/^([a-f0-9]{64})$/.test(expected.sha256)||sha(bytes)!==expected.sha256)throw Error('PDF runtime integrity mismatch: '+name);
 if(!bytes.toString('utf8').includes('pdfjsVersion = '+pdfIntegrity.version+'\n'))throw Error('PDF runtime version mismatch: '+name);
 return [name,bytes];
}));
const sheetjsIntegrity=JSON.parse(read('vendor/sheetjs-integrity.json'));
if(sheetjsIntegrity.version!=='0.20.3')throw Error('Unreviewed SheetJS runtime version');
const sheetjsRuntime=new Map(['xlsx.full.min.js','SHEETJS-LICENSE.txt','SHEETJS-NOTICE.txt'].map(name=>{
 const expected=sheetjsIntegrity.files?.[name],bytes=fs.readFileSync(path.join(root,'vendor',name));
 if(!expected||!Number.isSafeInteger(expected.bytes)||expected.bytes!==bytes.length||!/^([a-f0-9]{64})$/.test(expected.sha256)||sha(bytes)!==expected.sha256)throw Error('SheetJS runtime integrity mismatch: '+name);
 return [name,bytes];
}));
if(!sheetjsRuntime.get('xlsx.full.min.js').toString('utf8').includes('version="'+sheetjsIntegrity.version+'"'))throw Error('SheetJS runtime version mismatch');
// The offline classic-worker transport is pinned to the reviewed module shape.
// A future PDF.js update must explicitly review this adapter before release.
const classicPdfWorker=require('../src/io.js').adaptClassicWorker(pdfRuntime.get('pdf.worker.mjs').toString('utf8'));
const sample=require('./sample.cjs').pdf();
fs.mkdirSync(path.join(root,'test/fixtures'),{recursive:true});fs.writeFileSync(path.join(root,'test/fixtures/Lodestone-Commons-Admission-Record.pdf'),sample);
const resourceSpec=JSON.parse(read('delivery-source/resources-manifest.json'));
for(const item of resourceSpec.files){const bytes=fs.readFileSync(path.join(root,'resources',item.file));if(bytes.length!==item.bytes||sha(bytes)!==item.sha256)throw Error('Resources integrity mismatch: '+item.file);}
const version=JSON.parse(read('package.json')).version;
const frameManifest=JSON.parse(read('vendor/frame/manifest.json'));
const frameAssets=new Map(frameManifest.assets.map(asset=>{const bytes=fs.readFileSync(path.join(root,'vendor/frame',asset.file));if(sha(bytes)!==asset.sha256)throw Error('Frame artwork integrity mismatch');return [asset.key,'data:'+asset.mime+';base64,'+bytes.toString('base64')];}));
const resolvedCss=(read('src/styles.css')+'\n'+read('src/info-pages.css')).replace(/__FRAME_([A-Z0-9_]+)__/g,(_,key)=>{if(!frameAssets.has(key))throw Error('Unknown frame artwork '+key);return frameAssets.get(key);});
const countyBytes=fs.readFileSync(path.join(root,'vendor/zip-county.json'));
const countyData=JSON.parse(countyBytes);
const countyScript='const COUNTY_DATA_B64='+JSON.stringify(countyBytes.toString('base64'))+';\nwindow.AdmissionCountyData=JSON.parse(new TextDecoder().decode(Uint8Array.from(atob(COUNTY_DATA_B64),c=>c.charCodeAt(0))));\n'+read('src/county.js')+'\n'+read('src/census.js');
const fontManifest=JSON.parse(read('vendor/font-manifest.json'));
const fontCss=fontManifest.faces.map(face=>{
 const bytes=fs.readFileSync(path.join(root,'vendor',face.file));
 if(sha(bytes)!==face.sha256)throw Error('Embedded font integrity mismatch');
 return "@font-face{font-family:'"+face.family+"';font-style:"+face.style+";font-weight:"+face.weight+";font-display:swap;src:url(data:font/woff2;base64,"+bytes.toString('base64')+") format('woff2')}";
}).join('\n');
const replacements={VERSION:version,
 CSP:'@@CSP@@',CSS:fontCss+'\n'+resolvedCss,SECURITY:read('src/security.js'),SECURITYINFO:read(securityInfoFile),INFOPAGES:read('src/info-pages.js'),PARSER:read('src/parser.js'),COUNTY:countyScript,IO:read('src/io.js'),CONTACTWORKFLOWS:read('src/contact-workflows.js'),DIRECTORYTOOLS:read('src/directory-tools.js'),BUILDING:read('src/building.js'),SHEETJS:sheetjsRuntime.get('xlsx.full.min.js').toString('utf8'),WORKBOOK:read('src/workbook.js'),APP:'window.AdmissionBuild='+JSON.stringify({version})+';\n'+read('src/app.js'),
 VENDOR:'const PDFJS_B64='+JSON.stringify(pdfRuntime.get('pdf.mjs').toString('base64'))+';\nconst WORKER_B64='+JSON.stringify(pdfRuntime.get('pdf.worker.mjs').toString('base64'))+';\nconst SAMPLE_PDF_B64='+JSON.stringify(sample.toString('base64'))+';',
 LICENSES:[['LICENSE','Full GNU Affero General Public License, version 3'],['vendor/PDFJS-LICENSE.txt','PDF.js · Apache-2.0'],['vendor/SHEETJS-LICENSE.txt','SheetJS Community Edition 0.20.3 · Apache-2.0'],['vendor/PDFJS-JBIG2-APACHE.txt','JBIG2 JavaScript bridge · Apache-2.0'],['vendor/PDFJS-OPENJPEG-BSD.txt','OpenJPEG JavaScript bridge · BSD-2-Clause'],['vendor/PDFJS-QCMS-MIT.txt','qcms JavaScript bridge · MIT'],['vendor/JPGJS-APACHE-NOTICE.txt','JPEG decoder derived from jpgjs · Apache-2.0'],['vendor/COREJS-MIT.txt','core-js · MIT'],['vendor/IBM-PLEX-SANS-OFL.txt','IBM Plex Sans · OFL-1.1'],['vendor/CORMORANT-GARAMOND-OFL.txt','Cormorant Garamond · OFL-1.1'],['vendor/TINOS-OFL.txt','Tinos · OFL-1.1'],['vendor/frame/NOTICE.md','Falls frame artwork · AGPL-3.0-or-later'],['docs/COUNTY-DATA.md','County data · source and provenance notice']].map(([file,label],index)=>(index===1?'<h3>Third-party components</h3>':'')+'<details'+(index===0?' id="resident-agpl-license"':'')+'><summary>'+escape(label)+'</summary><pre>'+escape((file==='vendor/SHEETJS-LICENSE.txt'?read('vendor/SHEETJS-NOTICE.txt')+'\n':'')+read(file))+'</pre></details>').join('\n')
};
// HTML parsing normalizes CRLF/CR before CSP checks, including on Windows.
let html=read('src/index.html').replace(/@@([A-Z]+)@@/g,(_,key)=>{if(!(key in replacements))throw Error('Unknown template field');return replacements[key];}).replace(/\r\n?/g,'\n');
const scriptHashes=[...html.matchAll(/<script\b([^>]*)>([\s\S]*?)<\/script\s*>/gi)].map(([,attributes,content])=>{
 if(/\bsrc\s*=/i.test(attributes))throw Error('Standalone build cannot load external scripts');
 return "'sha256-"+crypto.createHash('sha256').update(content,'utf8').digest('base64')+"'";
});
if(!scriptHashes.length)throw Error('No application scripts were found');
const csp="default-src 'none'; script-src "+[...new Set(scriptHashes)].join(' ')+" blob: https://geocoding.geo.census.gov; worker-src blob:; style-src 'unsafe-inline'; img-src data: blob:; connect-src blob: https://geocoding.geo.census.gov; media-src 'self'; font-src data:; base-uri 'none'; form-action 'none'; object-src 'none'; frame-src 'none'";
html=html.replace('@@CSP@@',csp);
if(/@@[A-Z]+@@/.test(html))throw Error('Unresolved template');
fs.mkdirSync(path.join(root,'dist'),{recursive:true});
for(const name of ['index.html','Resident_Directory_RELEASE.html','Admission_Record_Parser_RELEASE.html'])fs.writeFileSync(path.join(root,'dist',name),html);
const sourceHash=sha(Buffer.from(['src/index.html','src/styles.css','src/info-pages.js','src/info-pages.css','delivery-source/resources-manifest.json','src/security.js','src/security-info.js','src/parser.js','src/io.js','src/app.js','src/county.js','src/census.js','src/contact-workflows.js','src/directory-tools.js','src/building.js','src/workbook.js','vendor/xlsx.full.min.js','vendor/sheetjs-integrity.json','vendor/SHEETJS-LICENSE.txt','vendor/SHEETJS-NOTICE.txt','DEPENDENCY-SOURCE-LINKS.json','scripts/build.cjs','scripts/sample.cjs','vendor/integrity.json','vendor/font-manifest.json','vendor/zip-county.json','docs/COUNTY-DATA.md'].map(read).join('\n')+'\n'+fontCss+'\n'+JSON.stringify(frameManifest)+'\n'+read('src/security-info.private.js')+'\n'+audience));
const info={application:'Resident Directory',version,audience,sourceSha256:sourceHash,releaseSha256:sha(Buffer.from(html)),releaseBytes:Buffer.byteLength(html),pdfRuntime:pdfIntegrity.version,sheetjsRuntime:sheetjsIntegrity.version,pdfWorkerTransports:{hosted:'Native module worker',offline:'Native classic worker with reviewed module-format adapter',classicWorkerSha256:sha(Buffer.from(classicPdfWorker))},sample:'Fictional Lodestone Commons numbered Test examples only',countyData:{...countyData.metadata,sha256:sha(countyBytes)},csp};
fs.writeFileSync(path.join(root,'dist/build-info.json'),JSON.stringify(info,null,2)+'\n');console.log(JSON.stringify(info));
