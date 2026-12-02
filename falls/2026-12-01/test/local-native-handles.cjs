// Supplemental browser experiment. Run separately from npm test.
// Real native handles from a synthetic OS file drop, never a mocked picker,
// permission override, resident report, or the user's normal browser profile.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const os = require('node:os');
const crypto = require('node:crypto');
const {execFileSync} = require('node:child_process');
const {pathToFileURL} = require('node:url');
const {chromium} = require('playwright');
const build = require('./build-source.cjs');
const work = fs.mkdtempSync(path.join(os.tmpdir(), 'lodestone-native-reference-'));
const fixture = JSON.parse(fs.readFileSync(path.join(__dirname, 'fixtures/design/lodestone-commons-synthetic.json'), 'utf8'));
const content = JSON.stringify(fixture);
const selected = path.join(work, 'lodestone-commons-synthetic.json');
fs.writeFileSync(selected, content, 'utf8');

const shared = `
const database='lodestone-falls-file-links-v1';
async function db(){return new Promise((resolve,reject)=>{
 const r=indexedDB.open(database,1);
 r.onupgradeneeded=()=>{r.result.createObjectStore('files');r.result.createObjectStore('preferences');};
 r.onsuccess=()=>resolve(r.result);r.onerror=()=>reject(r.error);
});}
async function put(handle){const d=await db();try{await new Promise((resolve,reject)=>{
 const tx=d.transaction(['files','preferences'],'readwrite');
 tx.objectStore('files').put(handle,'community');
 tx.objectStore('preferences').put(true,'enabled');
 tx.objectStore('preferences').put('synthetic-canary','probe-marker');
 tx.oncomplete=resolve;tx.onerror=()=>reject(tx.error);
});}finally{d.close();}}
async function probe(){const result={origin:location.origin,secure:isSecureContext,
 activation:navigator.userActivation.isActive,localMarker:localStorage.getItem('native-reference-marker'),errors:[]};
try{const d=await db();let handle;await new Promise((resolve,reject)=>{
 const tx=d.transaction(['files','preferences'],'readonly');
 const h=tx.objectStore('files').get('community'),m=tx.objectStore('preferences').get('probe-marker'),p=tx.objectStore('preferences').get('enabled');
 h.onsuccess=()=>handle=h.result;m.onsuccess=()=>result.idbMarker=m.result;p.onsuccess=()=>result.enabled=p.result;
 tx.oncomplete=resolve;tx.onerror=()=>reject(tx.error);
});d.close();result.handle=!!handle;if(handle){
 result.native=handle instanceof FileSystemFileHandle;result.name=handle.name;
 result.readPermission=await handle.queryPermission({mode:'read'});
 result.writePermission=await handle.queryPermission({mode:'readwrite'});
 try{result.text=await(await handle.getFile()).text();}catch(e){result.errors.push({stage:'read',name:e.name,message:e.message});}
}}catch(e){result.errors.push({stage:'database',name:e.name,message:e.message});}return result;}
`;
const sourceScript = shared + `
window.startup=probe();window.selection=null;
document.addEventListener('dragover',e=>e.preventDefault());
document.addEventListener('drop',e=>{
 e.preventDefault();const trusted=e.isTrusted,promise=e.dataTransfer.items[0].getAsFileSystemHandle();
 (async()=>{try{const handle=await promise;
  window.selectedHandle=handle;
  const result={trusted,native:handle instanceof FileSystemFileHandle,name:handle.name,
   readPermission:await handle.queryPermission({mode:'read'}),text:await(await handle.getFile()).text()};
  localStorage.setItem('native-reference-marker','synthetic-canary');await put(handle);
  window.selection=result;
 }catch(e){window.selection={error:e.name,message:e.message};}})();
});`;
const readerScript = shared + `window.result=null;probe().then(async r=>{
 try{r.pathFetch={read:true,text:await(await fetch(${JSON.stringify(pathToFileURL(selected).href)})).text()};}catch(e){r.pathFetch={read:false,name:e.name,message:e.message};}
 r.pathFrame=location.protocol==='file:'?await new Promise(resolve=>{const frame=document.createElement('iframe'),timer=setTimeout(()=>resolve({timeout:true}),4000);
  frame.onload=()=>{clearTimeout(timer);try{resolve({read:true,text:frame.contentWindow.document.body.innerText});}catch(e){resolve({read:false,name:e.name,message:e.message});}};
  frame.onerror=()=>{clearTimeout(timer);resolve({read:false,error:true});};frame.src=${JSON.stringify(pathToFileURL(selected).href)};document.body.appendChild(frame);}):{skipped:true,reason:'Frame path probe applies to local files only'};
 r.fetchControl=await(await fetch('data:text/plain,synthetic-control')).text();window.result=r;
},e=>window.result={error:e.name,message:e.message});`;
function html(script) {
  const hash = crypto.createHash('sha256').update(script).digest('base64');
  return `<!doctype html><meta charset="utf-8"><meta http-equiv="Content-Security-Policy" content="default-src 'none'; script-src 'sha256-${hash}'; style-src 'unsafe-inline'; connect-src file: data:; frame-src file:; object-src 'none'; base-uri 'none'"><title>Lodestone Commons synthetic reference experiment</title><style>body{min-height:500px;margin:0}</style><p>Synthetic data only</p><script>${script}</script>`;
}
const firstDir = path.join(work, 'first-app'), otherDir = path.join(work, 'separate-app');
fs.mkdirSync(firstDir); fs.mkdirSync(otherDir);
const source = path.join(firstDir, 'first.html'), sibling = path.join(firstDir, 'second.html'), other = path.join(otherDir, 'other.html');
fs.writeFileSync(source, html(sourceScript)); fs.writeFileSync(sibling, html(readerScript)); fs.writeFileSync(other, html(readerScript));
const app = path.join(work, 'reviewed-app.html');
fs.copyFileSync(build.file, app);
const report = {appSha256: crypto.createHash('sha256').update(fs.readFileSync(app)).digest('hex'),browsers:[]};
let completed=false;
process.on('beforeExit',()=>{if(!completed){console.error('INCOMPLETE: the browser experiment did not reach its controls and cleanup checks.');process.exitCode=1;}});

function launchOptions(name) {
  return {headless:true,chromiumSandbox:true,timeout:20000,viewport:{width:900,height:700},
    ...(name==='msedge'?{channel:'msedge'}:{executablePath:chromium.executablePath()})};
}
function inspectProcessFlags(profile) {
  if(process.platform!=='win32')return {checked:false,reason:'Windows process check only'};
  const literal="'"+profile.replace(/'/g,"''")+"'";
  const command="$probeProfile="+literal+"; @((Get-CimInstance Win32_Process -Filter \"Name = 'chrome.exe' OR Name = 'msedge.exe'\" | Where-Object { $_.CommandLine -like ('*'+$probeProfile+'*') }) | ForEach-Object { [PSCustomObject]@{ originBypass=[bool]($_.CommandLine -match '--disable-web-security|--allow-file-access-from-files|--unsafely-treat-insecure-origin'); noSandbox=[bool]($_.CommandLine -match '--no-sandbox') } }) | ConvertTo-Json -Compress";
  try{let values=JSON.parse(execFileSync('powershell.exe',['-NoProfile','-NonInteractive','-Command',command],{encoding:'utf8',timeout:15000}).trim());if(!Array.isArray(values))values=[values];assert(values.length);assert(values.every(v=>!v.originBypass&&!v.noSandbox));return {checked:true,matchingProcesses:values.length,originBypass:false,noSandbox:false};}
  catch(e){if(e.code==='ERR_ASSERTION')throw e;return {checked:false,reason:'Process command lines unavailable'};}
}
async function reader(context, location) {
  const page=await context.newPage();
  try{await page.goto(location);await page.waitForFunction(()=>window.result!==null,{},{timeout:10000});const result=await page.evaluate(()=>window.result);assert.equal(result.activation,false);if(typeof result.text==='string'){result.matchesSynthetic=result.text===content;assert(result.matchesSynthetic);delete result.text;}assert.equal(result.fetchControl,'synthetic-control');assert.equal(result.pathFetch.read,false,'a known path alone must not allow a local-file fetch');if(result.pathFrame.text!==undefined){result.pathFrame.containsSyntheticRecord=result.pathFrame.text.includes('Resident 1');delete result.pathFrame.text;}assert.notEqual(result.pathFrame.containsSyntheticRecord,true,'a known path must not expose the JSON through a frame');assert.notEqual(result.pathFrame.timeout,true,'the frame check must finish');return result;}
  finally{await page.close();}
}
async function select(context,page) {
  const cd=await context.newCDPSession(page),data={items:[],files:[selected],dragOperationsMask:1};
  for(const type of ['dragEnter','dragOver','drop'])await cd.send('Input.dispatchDragEvent',{type,x:120,y:120,data});
  await page.waitForFunction(()=>window.selection!==null,{},{timeout:10000});
  const result=await page.evaluate(()=>window.selection);
  assert.equal(result.native,true);assert.equal(result.trusted,true);assert.equal(result.readPermission,'granted');assert.equal(result.text,content);
  delete result.text;result.matchesSynthetic=true;return result;
}
(async()=>{
 const names=process.env.FALLS_NATIVE_BROWSERS?process.env.FALLS_NATIVE_BROWSERS.split(','):['chromium',...(process.platform==='win32'?['msedge']:[])];
 for(const name of names){assert(['chromium','msedge'].includes(name));const result={browser:name,stages:{}};let context;
  try{const profile=fs.mkdtempSync(path.join(os.tmpdir(),'lodestone-native-'+name+'-'));context=await chromium.launchPersistentContext(profile,launchOptions(name));await context.setOffline(true);result.version=context.browser().version();result.processFlags=inspectProcessFlags(profile);const p=await context.newPage();await p.goto(pathToFileURL(source).href);
   result.stages.nativeSelection=await select(context,p);
   result.stages.sameFolderOtherHtml=await reader(context,pathToFileURL(sibling).href);
   result.stages.separateFolderOtherHtml=await reader(context,pathToFileURL(other).href);
   await context.route('https://probe.example.invalid/**',r=>r.fulfill({contentType:'text/html',body:html(readerScript)}));
   result.stages.unrelatedHttpsOrigin=await reader(context,'https://probe.example.invalid/check.html');assert.equal(result.stages.unrelatedHttpsOrigin.handle,false);assert.equal(result.stages.unrelatedHttpsOrigin.localMarker,null);
   const clean=await context.browser().newContext();await clean.setOffline(true);result.stages.separateContext=await reader(clean,pathToFileURL(other).href);assert.equal(result.stages.separateContext.handle,false);await clean.close();
   await p.reload();const reload=await p.evaluate(()=>window.startup);if(reload.text!==undefined){reload.matchesSynthetic=reload.text===content;delete reload.text;}result.stages.sourceReload=reload;
   await context.close();context=null;
   context=await chromium.launchPersistentContext(profile,launchOptions(name));await context.setOffline(true);result.stages.browserRestart=await reader(context,pathToFileURL(other).href);
   const selectedPage=await context.newPage();await selectedPage.goto(pathToFileURL(source).href);await select(context,selectedPage);
   result.stages.beforeAppCleanup=await reader(context,pathToFileURL(other).href);
   const protectedPage=await context.newPage();await protectedPage.goto(pathToFileURL(app).href+'?b=community');await protectedPage.locator('#fms-remember-toggle').waitFor({state:'attached'});await protectedPage.waitForFunction(()=>document.querySelector('#fms-remember-explainer')?.textContent.includes('Downloaded local HTML'));
   await protectedPage.waitForFunction(()=>document.querySelector('#fms-remember-settings').textContent.includes('This build does not remember file-access links'));
   assert(await protectedPage.locator('#fms-remember-toggle').isDisabled());
   result.stages.afterAppCleanup=await reader(context,pathToFileURL(other).href);assert.equal(result.stages.afterAppCleanup.handle,false);assert.equal(result.stages.afterAppCleanup.enabled,false);
   result.stages.syntheticFileUnchanged=fs.readFileSync(selected,'utf8')===content;assert(result.stages.syntheticFileUnchanged);
   console.log(JSON.stringify(result));report.browsers.push(result);
  }finally{if(context)await context.close();}
 }
 if(process.env.FALLS_NATIVE_REPORT)fs.writeFileSync(process.env.FALLS_NATIVE_REPORT,JSON.stringify(report,null,2)+'\n','utf8');
 completed=true;
 console.log('PASS: native file-reference experiment, website/fresh-context controls, reload/restart boundaries and actual-build handle cleanup. Synthetic file unchanged.');
})().catch(e=>{console.error(e.stack);process.exitCode=1;});
