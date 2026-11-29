const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),os=require('node:os');
const {pathToFileURL}=require('node:url'),{chromium}=require('playwright'),build=require('./build-source.cjs');
const fixture=JSON.parse(fs.readFileSync(path.join(__dirname,'fixtures/design/lodestone-commons-synthetic.json'),'utf8'));
const dir=fs.mkdtempSync(path.join(os.tmpdir(),'falls-location-reminder-')),app=path.join(dir,'app.html');
fs.writeFileSync(app,fs.readFileSync(build.file));
const key='fallsTracker.fileHint.community',name='lodestone-commons-falls.json';
(async()=>{const browser=await chromium.launch();try{
 const c=await browser.newContext({timezoneId:'America/New_York',viewport:{width:1280,height:950}});await c.setOffline(true);
 await c.addInitScript(data=>{
  window.__opens=[];window.__saves=[];window.__reads=0;window.__writes=0;window.__cancel=false;window.__invalid=false;
  let body=JSON.stringify(data),newBody='',mtime=1;
  window.__handle={kind:'file',name:'lodestone-commons-falls.json',queryPermission:async()=>'granted',requestPermission:async()=>'granted',getFile:async()=>{__reads++;return new File([__invalid?'invalid JSON':body],'lodestone-commons-falls.json',{type:'application/json',lastModified:mtime});},createWritable:async()=>({write:async v=>{body=v;},close:async()=>{__writes++;mtime++;},abort:async()=>{}})};
  window.showOpenFilePicker=async options=>{__opens.push(options);if(__cancel)throw new DOMException('Cancelled','AbortError');return [__handle];};
  window.showSaveFilePicker=async options=>{__saves.push(options);return {kind:'file',name:'lodestone-commons-created.json',queryPermission:async()=>'granted',requestPermission:async()=>'granted',getFile:async()=>new File([newBody],'lodestone-commons-created.json',{type:'application/json',lastModified:mtime}),createWritable:async()=>({write:async v=>{newBody=v;},close:async()=>{__writes++;mtime++;},abort:async()=>{}})};};
 },fixture);
 const p=await c.newPage(),errors=[],network=[];p.setDefaultTimeout(10000);p.on('pageerror',e=>errors.push(e.message));p.on('dialog',d=>d.accept('Reviewer'));p.on('request',r=>{if(/^https?:/.test(r.url()))network.push(r.url());});
 await p.clock.setFixedTime(new Date('2026-11-02T16:00:00Z'));
 const nav=page=>p.locator('[data-fms-page="'+page+'"]').filter({visible:true}).first().click();
 const hint=()=>p.evaluate(k=>JSON.parse(localStorage.getItem(k)||'null'),key);
 const loaded=()=>p.waitForFunction(()=>document.querySelector('#dftext').textContent.startsWith('Saving to'));
 await p.goto(pathToFileURL(app).href+'?b=community');await nav('settings');await p.waitForFunction(()=>{const e=document.querySelector('#fms-remember-toggle');return e&&!e.disabled;});await p.locator('#fms-remember-toggle').uncheck();await p.waitForFunction(()=>localStorage.getItem('fallsTracker.rememberFiles')==='off');
 await p.locator('#dfopen').click();await loaded();assert.deepEqual(await hint(),{name,location:''});
 const openOptions=await p.evaluate(()=>__opens[0]);assert.match(openOptions.id,/^[A-Za-z0-9_-]{1,32}$/);assert.equal(openOptions.startIn,undefined,'saved-file opening must not force Downloads over the remembered picker folder');
 assert.equal(await p.evaluate(()=>__writes),0,'opening a valid file never writes the JSON');
 const location='Approved shared folder / Clinical / Falls';await nav('security');await p.locator('#fms-file-location-note').fill(location);await p.locator('[data-file-hint-form] [type=submit]').click();assert.deepEqual(await hint(),{name,location});
 await p.reload();await nav('dashboard');assert.equal(await p.evaluate(()=>__reads),0,'the reminder never reads the file in the background');assert.equal(await p.evaluate(()=>__opens.length),0);
 const resume=p.locator('[data-file-hint-open]');assert(await resume.isVisible());assert.equal(await resume.count(),1);assert.match(await p.locator('#fms-remember-panel').innerText(),/lodestone-commons-falls\.json/);assert.match(await p.locator('#fms-remember-panel').innerText(),/Approved shared folder/);assert.equal(await p.locator('#dfopen').isVisible(),false,'one opener on startup, with the Settings opener hidden');
 if(process.env.FALLS_PREVIEW_DIR){await p.locator('#fms-remember-panel').screenshot({path:path.join(process.env.FALLS_PREVIEW_DIR,'file-location-reminder.png')});await p.setViewportSize({width:390,height:950});await p.locator('#fms-remember-panel').screenshot({path:path.join(process.env.FALLS_PREVIEW_DIR,'file-location-reminder-phone.png')});await p.setViewportSize({width:1280,height:950});await nav('settings');await p.locator('#fms-remember-settings').screenshot({path:path.join(process.env.FALLS_PREVIEW_DIR,'file-location-settings.png')});await nav('dashboard');}
 await p.evaluate(()=>__cancel=true);await resume.click();assert.deepEqual(await hint(),{name,location});assert.equal(await p.locator('#logbody .lrow').count(),0);
 await p.evaluate(()=>{__cancel=false;__invalid=true;});await resume.click();await p.waitForFunction(()=>Array.from(document.querySelectorAll('#notices .notice')).some(n=>n.textContent.includes("File not opened.")&&Array.from(n.querySelectorAll('[title]')).some(e=>e.title.includes("JSON"))));assert.deepEqual(await hint(),{name,location},'invalid selection preserves the previous valid reminder');
 await p.evaluate(()=>__invalid=false);await resume.click();await loaded();assert.equal(await resume.count(),0,'the resume prompt disappears when the saved file is open');assert.equal((await p.evaluate(()=>__opens.at(-1))).id,openOptions.id);
 const links=await p.evaluate(async()=>{const db=await new Promise((resolve,reject)=>{const r=indexedDB.open('lodestone-falls-file-links-v1',1);r.onsuccess=()=>resolve(r.result);r.onerror=()=>reject(r.error);});try{return await new Promise((resolve,reject)=>{const tx=db.transaction('files'),r=tx.objectStore('files').getAll();r.onsuccess=()=>resolve(r.result);r.onerror=()=>reject(r.error);});}finally{db.close();}});assert.deepEqual(links,[],'no native access reference is retained');
 const metadata=await hint();assert.deepEqual(Object.keys(metadata).sort(),['location','name']);assert.equal(await p.evaluate(()=>Object.values(localStorage).some(v=>v.includes('Resident 1'))),false,'no resident record snapshot is cached');
 await nav('settings');
 if(/DEVELOPMENT/.test(build.relative)){
  await p.locator('#fms-test-asof').fill('2026-10-31');await p.locator('#fms-test-form [type=submit]').click();await nav('settings');
  await p.locator('[data-file-hint-form]').evaluate(form=>{const input=form.querySelector('input');input.disabled=false;input.value='Practice location';form.querySelector('[type=submit]').disabled=false;form.requestSubmit();});assert.deepEqual(await hint(),metadata,'practice cannot change the real reminder even if disabled controls are bypassed');
  await p.locator('#fms-test-banner [data-fms-test-reset]').click();await nav('settings');
 }
 await nav('security');const attack='<img src=x onerror="window.__locationAttack=1">';await p.locator('#fms-file-location-note').fill(attack);await p.locator('[data-file-hint-form] [type=submit]').click();await p.reload();await nav('dashboard');assert.equal(await p.locator('#fms-remember-panel img').count(),0);assert.equal(await p.evaluate(()=>window.__locationAttack||0),0);assert((await p.locator('#fms-remember-panel').innerText()).includes(attack));
 for(const width of [1280,390]){await p.setViewportSize({width,height:950});assert(await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1),'reminder fits '+width);}
 await nav('security');await p.locator('[data-file-hint-clear]').click();assert.equal(await hint(),null);await p.reload();assert.equal(await resume.count(),0);assert.equal(await p.evaluate(()=>__reads),0);
 await nav('settings');await p.locator('#dfcreate').click();await loaded();assert.equal((await p.evaluate(()=>__saves[0])).id,openOptions.id,'create and open share the same picker-purpose ID');assert.equal((await hint()).name,'lodestone-commons-created.json');
 await p.evaluate(k=>localStorage.setItem(k,'{"name":{},"location":[]}'),key);await p.reload();assert.equal(await resume.count(),0,'invalid browser metadata is ignored');assert.deepEqual(errors,[]);assert.deepEqual(network,[]);await c.close();
 console.log('PASS: remembered filename/location text, stable open/save picker ID without forced Downloads, explicit resume/cancellation/invalid-file handling, zero background file reads or retained handles, escaped/invalid metadata, practice isolation, clearing and responsive offline UI. Native picker folder positioning remains an OS-dialog check.');
 }finally{await browser.close();const resolved=path.resolve(dir);assert.equal(path.dirname(resolved),path.resolve(os.tmpdir()));assert(path.basename(resolved).startsWith('falls-location-reminder-'));fs.rmSync(resolved,{recursive:true,force:true});}
})().catch(e=>{console.error(e.stack);process.exitCode=1;});
