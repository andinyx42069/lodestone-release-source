'use strict';
const assert=require('node:assert/strict'),crypto=require('node:crypto'),build=require('./build-source.cjs');
const {chromium}=require('playwright');
const clone=v=>JSON.parse(JSON.stringify(v));
const digest=s=>crypto.createHash('sha256').update(s).digest('hex');
const at='2026-11-08T12:00:00Z';
function legacy(){return {
 building:'community',schemaVersion:'0.8.0',tracking:'on',liveSince:'2026-11-01T00:00:00Z',audit:[{at,by:'Test User',action:'test_authored',extra:{note:'Test audit retained.'}}],
 falls:[{recordId:'TESTFALL01',resident:'Test, Resident 01',residentId:'TESTRES01',dateTime:'2026-11-08T10:00:00',dateRaw:'11/08/2026',timeRaw:'10:00 AM',section:'Witnessed Fall',typeCode:'witnessed_fall',unit:'Test Unit A',injuryNoted:['No injury'],narrative:{desc:'Test source description.',notes:'Test complete note. <retain> & preserve.'},tasks:[{taskId:'md_notified',key:'md_notified',label:'Physician/practitioner notified',due:'2026-11-08T11:00:00Z',status:'confirmed',confirmedAt:at,confirmedBy:'Test User',owner:'Test User',ownerBy:'Test User',ownerAt:at}],customFutureText:'Test extension field.'}],
 excelData:{},local:{label:'Lodestone Commons',at,by:'Test User',beds:20,majorFallGoal:2},facility:{building:{label:'Lodestone Commons',beds:20,matches:[],shifts:[{name:'Test Day',start:7}]}},
 followupSettings:{version:1,defaults:[],taskNames:{},owners:true,rcaLocation:'tool'},
 worksheet:{'pattern:unit:Test Unit A':{found:'Test saved finding.',changed:'Test saved change.',owner:'Test User',by:'Test User',at}},
 repeatReviews:{'id:TESTRES01':{by:'Test User',at,through:at,changed:'Test older saved review.',owner:'Test User'}},
 reportCoverage:[{s:Date.parse('2026-11-01T00:00:00Z'),e:Date.parse('2026-11-15T00:00:00Z'),at,source:'incident-detail-pdf',runDate:'11/15/2026'}],
 extraArchive:{note:'Test untouched unknown object.',values:[0,false,null,'Test complete text.']}
};}
const hooks=`
window.__upgradeProbe={snapshot:function(){return {store:JSON.parse(JSON.stringify(store)),upgrade:!!LOCAL.upgradeRequired,readonly:!!LOCAL.readOnly,handle:LOCAL.handle&&LOCAL.handle.name,savedAt:LOCAL.savedAt,pending:LOCAL.pendingDownload,feedback:fmsSaveFeedback()};},
seedProfile:async function(mode){
 var alias=await browserSettingsFileAlias(LOCAL.upgradeSource.text),id='12345678-1234-1234-1234-123456789abc',config=browserSettingsSnapshot(store,bKey),r={version:1,last:id,profiles:{},aliases:{}};
 config.local.beds=77;config.docFlags='off';config.notesBlankFlag=false;config.facility.building.shifts[0].name='Test Profile Day';config.followupSettings.taskNames.md_notified='Test Profile provider';
 r.profiles[id]={at:'2099-01-01T00:00:00Z',config:config};r.aliases[alias]=id;
 if(mode==='conflict'){var copy=FallsSecurity.parse(LOCAL.upgradeSource.text);copy.format='lodestone.falls';copy.version=1;var other='23456789-1234-1234-1234-123456789abc';r.profiles[other]={at:'2099-01-01T00:00:00Z',config:config};r.aliases[await browserSettingsFileAlias(JSON.stringify(copy))]=other;}
 if(mode==='bounds')for(var i=1;i<24;i++)r.aliases[i.toString(16).padStart(64,'0')]=id;
 localStorage.setItem(BROWSER_SETTINGS_PREFIX+bKey,JSON.stringify(r));return {alias:alias,id:id};
},load:loadLocalJsonFile,adopt:adoptLocalStore,register:registerLocalFile,write:function(){return writeLocal(LOCAL).then(function(){return '';},function(e){return e.message;});},save:saveLocal,enable:enableDroppedSaving,tracking:setTracking};
`;
const end=build.html.lastIndexOf('\n})();');assert(end>0);const html=build.html.slice(0,end)+hooks+build.html.slice(end);
const checks=[];
let browser;
async function fresh(options={}){
 const data=options.data||legacy(),text=options.text===undefined?JSON.stringify(data,null,2):options.text;
 // Only this test's injected closure probe requires bypassing the built CSP.
 const cx=await browser.newContext({bypassCSP:true,...options.context});await cx.setOffline(true);
 await cx.route('http://127.0.0.1:4319/**',r=>r.fulfill({contentType:'text/html',body:html}));
 await cx.addInitScript(({text,native,sourceName})=>{
  window.__disk={source:text,copy:'',sourceWrites:0,copyWrites:0,sourceTime:10,copyTime:20,queries:0,requests:0,aborts:0,choice:'copy',fault:'',downloads:[],picked:false,savePickers:0};
  const state=window.__disk;
  function file(which){const value=state[which];return new File([value],which==='source'?sourceName:'test-upgraded.json',{type:'application/json',lastModified:state[which+'Time']});}
  const make=which=>({kind:'file',name:which==='source'?sourceName:'test-upgraded.json',queryPermission:async()=>{state.queries++;return 'granted';},requestPermission:async()=>{state.requests++;return 'granted';},getFile:async()=>{if(which==='copy'&&state.copyWrites&&state.fault==='read')throw Error('Test copy read failure.');const f=file(which);if(which==='copy'&&state.copyWrites&&state.fault==='corrupt')return new File(['{}'],f.name,{type:f.type,lastModified:f.lastModified});return f;},isSameEntry:async other=>other===window.__sourceHandle&&which==='source',createWritable:async()=>{if(state.fault==='create')throw Error('Test create failure.');let body='';return {write:async value=>{if(state.fault==='write')throw Error('Test write failure.');body=value;},close:async()=>{if(state.fault==='close')throw Error('Test close failure.');state[which]=body;state[which+'Time']++;state[which+'Writes']++;if(which==='copy'&&state.fault==='source-change'){state.source=state.source.replace('Test source description.','Test external description.');state.sourceTime++;}},abort:async()=>{state.aborts++;}};}});
  window.__sourceHandle=make('source');window.__copyHandle=make('copy');
  if(native){window.showOpenFilePicker=async()=>[state.picked?window.__copyHandle:window.__sourceHandle];window.showSaveFilePicker=async opts=>{state.suggestedName=opts.suggestedName;state.savePickers++;if(state.choice==='cancel')throw new DOMException('Test cancel','AbortError');return state.choice==='source'?window.__sourceHandle:window.__copyHandle;};}
  else{window.showOpenFilePicker=undefined;window.showSaveFilePicker=undefined;}
  const objectURL=URL.createObjectURL;URL.createObjectURL=function(blob){if(blob.type==='application/json')state.downloads.push(blob.text());return objectURL.call(URL,blob);};
 },{text,native:options.native!==false,sourceName:options.sourceName||'test-original.json'});
 const p=await cx.newPage(),errors=[];p.on('pageerror',e=>errors.push(e.message));p.on('dialog',d=>d.accept(d.type()==='prompt'?'Test User':undefined));
 // The development practice overlay captures window.Date when the application starts.
 if(options.fixedTime)await p.clock.setFixedTime(new Date(options.fixedTime));
 await p.goto('http://127.0.0.1:4319/current.html?b=community');
 await p.evaluate(async useHandle=>{await __upgradeProbe.load(await __sourceHandle.getFile(),useHandle&&typeof showOpenFilePicker==='function'?__sourceHandle:null,true);},options.sourceHandle!==false);
 if(options.profile)await p.evaluate(async mode=>{await __upgradeProbe.seedProfile(mode);await __upgradeProbe.load(await __sourceHandle.getFile(),typeof showOpenFilePicker==='function'?__sourceHandle:null,true);
  if(mode==='storage'){const set=Storage.prototype.setItem;Storage.prototype.setItem=function(k,v){if(k==='fallsTracker.settings.v1.community')throw new DOMException('Test settings quota','QuotaExceededError');return set.call(this,k,v);};}
  if(mode==='readback'){const set=Storage.prototype.setItem,get=Storage.prototype.getItem;let before=null;Storage.prototype.setItem=function(k,v){if(k==='fallsTracker.settings.v1.community')before=get.call(this,k);return set.call(this,k,v);};Storage.prototype.getItem=function(k){return k==='fallsTracker.settings.v1.community'&&before!==null?before:get.call(this,k);};}
 },options.profile);
 return {cx,p,text,errors,async close(){assert.deepEqual(errors,[]);await cx.close();}};
}
const snapshot=p=>p.evaluate(()=>__upgradeProbe.snapshot());
async function clickUpgrade(p){await p.locator('#dfupgrade').click();await p.waitForFunction(()=>!document.querySelector('#dfupgrade').disabled);}
async function test(name,fn){await fn();checks.push(name);console.log('PASS: '+name);}
(async()=>{browser=await chromium.launch();try{
 await test('legacy open preserves source bytes and rich displayed state; edits and original writes are blocked',async()=>{
  const f=await fresh();const s=await snapshot(f.p);assert(s.upgrade&&s.readonly);assert.equal(s.handle,null);assert.equal(s.savedAt,null);assert.equal(s.store.falls[0].narrative.notes,legacy().falls[0].narrative.notes);assert.deepEqual(s.store.falls[0].tasks,legacy().falls[0].tasks);assert.deepEqual(s.store.worksheet,legacy().worksheet);assert.equal(s.store.repeatReviews['id:TESTRES01'][0].changed,'Test older saved review.');
  const before=JSON.stringify(s.store);await f.p.evaluate(async()=>{document.querySelector('#dfsave').click();document.querySelector('#dfconfirm').click();__upgradeProbe.tracking(false);await __upgradeProbe.save();await __upgradeProbe.enable();});assert.equal(JSON.stringify((await snapshot(f.p)).store),before);assert.match(await f.p.evaluate(()=>__upgradeProbe.write()),/upgraded copy/);assert.deepEqual(await f.p.evaluate(()=>({writes:__disk.sourceWrites,requests:__disk.requests,text:__disk.source})),{writes:0,requests:0,text:f.text});assert.equal(digest(await f.p.evaluate(()=>__disk.source)),digest(f.text));await f.close();
 });
 for(const phone of [false,true])await test((phone?'phone':'desktop')+' older-file notice and downloaded copy use one action and a complete hint',async()=>{
  const viewport=phone?{width:390,height:844}:{width:1333,height:745};
  const f=await fresh({native:false,context:{viewport,hasTouch:phone,isMobile:phone}}),p=f.p;
  await p.evaluate(()=>document.fonts.ready);
  const panel=p.locator('#fms-upgrade-panel'),term=p.locator('#fms-upgrade-term'),tip=p.locator('#fms-upgrade-tip');
  const fits=r=>r&&r.x>=0&&r.y>=0&&r.x+r.width<=viewport.width&&r.y+r.height<=viewport.height;
  async function checkNotice(name){
   const status=p.locator('#fms-save-status'),action=panel.locator('button:visible');
   assert(await status.isVisible());assert.equal(await status.innerText(),'View only');
   assert.equal(await action.count(),1);assert(await action.isEnabled());
   const button=name?'Open falls file':'Save upgraded copy',label=name?'Copy downloaded':'Older file';
   assert.equal((await panel.innerText()).replace(/\s+/g,' ').trim(),button+' '+label);
   assert.doesNotMatch(await p.locator('body').innerText(),/Save an upgraded copy before editing|This older falls file is open|Upgraded copy requested|A download cannot be verified|Your saved work is open/i);
   const a=await action.boundingBox(),t=await term.boundingBox();
   assert(fits(a)&&fits(t));assert(a.x+a.width<t.x&&Math.abs(a.y+a.height/2-t.y-t.height/2)<1);
   if(phone)await term.tap();else{await action.focus();await p.keyboard.press('Tab');assert(await term.evaluate(el=>el.matches(':focus-visible')));}
   assert(await tip.isVisible());assert(fits(await tip.boundingBox()));
   if(!phone)assert((await tip.boundingBox()).y>=t.y+t.height+5,'the tip clears the entire keyboard focus ring');
   assert.equal(await tip.innerText(),name?'Saved as '+name+'. Open it to keep working. Your original stays unchanged.':'Saved by an earlier version, so it opens view only. Save an upgraded copy to keep working. Your original stays unchanged.');
  }
  await checkNotice();
  const download=p.waitForEvent('download');await clickUpgrade(p);
  const name=(await download).suggestedFilename();await checkNotice(name);
  const pick=p.waitForEvent('filechooser');await p.locator('#dfupgradeopen').click();
  const chooser=await pick;assert.equal(await chooser.element().getAttribute('id'),'fileinput');
  await chooser.setFiles({name,mimeType:'application/json',buffer:Buffer.from(await p.evaluate(()=>__disk.downloads.at(-1)))});
  await p.waitForFunction(()=>!__upgradeProbe.snapshot().upgrade);
  assert.equal((await snapshot(p)).readonly,false);assert(await panel.isHidden());
  assert.equal(await p.evaluate(()=>__disk.source),f.text);
  await f.close();
 });
 for(const native of [true,false])await test((native?'native picker':'download')+' uses the original name and local upgrade date across UTC midnight',async()=>{
  const f=await fresh({native,sourceName:'Lodestone Commons falls.JSON',context:{timezoneId:'America/New_York'},fixedTime:'2026-12-23T01:12:53.456Z'});
  const expected='Lodestone Commons falls - upgraded - 2026-12-22 201253.json';
  if(native){
   await clickUpgrade(f.p);
   assert.equal(await f.p.evaluate(()=>__disk.suggestedName),expected);
   assert.equal((await snapshot(f.p)).handle,'test-upgraded.json','the chosen filename still takes precedence');
  }else{
   const event=f.p.waitForEvent('download');await clickUpgrade(f.p);
   const file=await event;assert.equal(file.suggestedFilename(),expected);assert.equal(await file.failure(),null);
   assert.equal(await f.p.locator('#fms-upgrade-tip').textContent(),'Saved as '+expected+'. Open it to keep working. Your original stays unchanged.');
   assert((await snapshot(f.p)).readonly);
  }
  assert.equal(await f.p.evaluate(()=>__disk.source),f.text);assert.equal(await f.p.evaluate(()=>__disk.sourceWrites),0);
  await f.close();
 });
 await test('upgrade name retains dots in the original and zero-pads the local date and time',async()=>{
  const f=await fresh({sourceName:'Lodestone Commons falls.01.json',context:{timezoneId:'America/New_York'},fixedTime:'2027-01-03T08:04:05.678Z'});
  await clickUpgrade(f.p);
  assert.equal(await f.p.evaluate(()=>__disk.suggestedName),'Lodestone Commons falls.01 - upgraded - 2027-01-03 030405.json');
  await f.close();
 });
 for(const schema of [undefined,'','0.8.0','0.9.0'])await test('known older schema '+String(schema)+' opens for viewing without rewriting',async()=>{const data=legacy();if(schema===undefined)delete data.schemaVersion;else data.schemaVersion=schema;const f=await fresh({data});assert((await snapshot(f.p)).upgrade);assert.equal(await f.p.evaluate(()=>__disk.sourceWrites),0);await f.close();});
 for(const mutation of [{format:'lodestone.falls',version:2},{format:'another.app',version:1},{version:1},{schemaVersion:'9.0.0'},{schemaVersion:'0.8.1'}])await test('unsupported format/schema rejected before replacing the open store '+JSON.stringify(mutation),async()=>{const f=await fresh();const before=await snapshot(f.p),result=await f.p.evaluate(async data=>__upgradeProbe.load(new File([JSON.stringify(data)],'test-future.json',{type:'application/json'}),null),Object.assign(legacy(),mutation));assert.equal(result,false);assert.deepEqual((await snapshot(f.p)).store,before.store);assert.equal(await f.p.evaluate(()=>__disk.sourceWrites+__disk.copyWrites),0);await f.close();});
 for(const fault of ['cancel','source','nonempty','create','write','close','corrupt','read'])await test('upgrade '+fault+' retains original read-only without false Saved',async()=>{const f=await fresh();await f.p.evaluate(fault=>{if(['cancel','source'].includes(fault))__disk.choice=fault;else if(fault==='nonempty')__disk.copy='Test existing content.';else __disk.fault=fault;},fault);await clickUpgrade(f.p);const s=await snapshot(f.p);assert(s.upgrade&&s.readonly);assert.equal(s.handle,null);assert.equal(s.savedAt,null);assert.equal(s.pending,null);assert.equal(s.feedback.state,'upgrade');assert.equal(await f.p.evaluate(()=>__disk.source),f.text);assert.equal(await f.p.evaluate(()=>__disk.sourceWrites),0);await f.close();});
 await test('external source change during copy is detected before adoption',async()=>{const f=await fresh();await f.p.evaluate(()=>__disk.fault='source-change');await clickUpgrade(f.p);assert((await snapshot(f.p)).upgrade);assert.equal(await f.p.evaluate(()=>__disk.sourceWrites),0);assert.match(await f.p.locator('#notices [title]').last().getAttribute('title'),/original falls file changed/);await f.close();});
 await test('verified native upgrade copies every original field, preserves source SHA, and directs later writes only to the copy',async()=>{
  const f=await fresh();await clickUpgrade(f.p);const s=await snapshot(f.p);assert.equal(s.upgrade,false);assert.equal(s.readonly,false);assert.equal(s.handle,'test-upgraded.json');assert(s.savedAt);const copy=JSON.parse(await f.p.evaluate(()=>__disk.copy));assert.equal(copy.format,'lodestone.falls');assert.equal(copy.version,1);delete copy.format;delete copy.version;assert.deepEqual(copy,legacy(),'first upgraded copy retains every original raw field and value');assert.equal(digest(await f.p.evaluate(()=>__disk.source)),digest(f.text));assert.equal(await f.p.evaluate(()=>__disk.sourceWrites),0);
  await f.p.evaluate(async()=>{await __upgradeProbe.save();});assert.equal(await f.p.evaluate(()=>__disk.copyWrites),2);assert.equal(await f.p.evaluate(()=>__disk.sourceWrites),0);assert.equal(digest(await f.p.evaluate(()=>__disk.source)),digest(f.text));
  const reopened=await f.p.evaluate(async()=>__upgradeProbe.load(await __copyHandle.getFile(),__copyHandle,false));assert.equal(reopened,true);assert.equal((await snapshot(f.p)).upgrade,false);assert.equal((await snapshot(f.p)).store.falls[0].narrative.notes,legacy().falls[0].narrative.notes);await f.close();
 });
 await test('download fallback stays read-only until actual upgraded-copy reopen; forced confirmation cannot enable editing',async()=>{
  const f=await fresh({native:false});const download=f.p.waitForEvent('download');await clickUpgrade(f.p);assert.match((await download).suggestedFilename(),/^test-original - upgraded - \d{4}-\d{2}-\d{2} \d{6}\.json$/);const body=await f.p.evaluate(()=>__disk.downloads.at(-1)),copy=JSON.parse(body);assert.equal(copy.format,'lodestone.falls');assert.equal(copy.version,1);delete copy.format;delete copy.version;assert.deepEqual(copy,legacy());await f.p.evaluate(()=>document.querySelector('#dfconfirm').click());const s=await snapshot(f.p);assert(s.upgrade&&s.readonly);assert.equal(s.savedAt,null);assert.equal(s.pending,null);assert.equal(await f.p.evaluate(()=>__disk.sourceWrites),0);
  await f.p.locator('#fileinput').setInputFiles({name:'test-reopened-upgraded.json',mimeType:'application/json',buffer:Buffer.from(body)});await f.p.waitForFunction(()=>!__upgradeProbe.snapshot().upgrade);assert.equal((await snapshot(f.p)).readonly,false);await f.close();
 });
 const profileView=s=>({beds:s.local.beds,docFlags:s.docFlags,notesBlankFlag:s.notesBlankFlag,shifts:s.facility.building.shifts,followupSettings:s.followupSettings});
 for(const native of [true,false])await test((native?'native':'fallback')+' upgraded copy retains the existing browser-only displayed settings without altering raw original data',async()=>{
  const f=await fresh({native,profile:'normal'}),before=profileView((await snapshot(f.p)).store);assert.equal(before.beds,77);assert.equal(before.shifts[0].name,'Test Profile Day');
  if(native)await clickUpgrade(f.p);else{const event=f.p.waitForEvent('download');await clickUpgrade(f.p);await event;const body=await f.p.evaluate(()=>__disk.downloads.at(-1));await f.p.locator('#fileinput').setInputFiles({name:'test-profile-upgraded.json',mimeType:'application/json',buffer:Buffer.from(body)});await f.p.waitForFunction(()=>!__upgradeProbe.snapshot().upgrade);}
  assert.deepEqual(profileView((await snapshot(f.p)).store),before);assert.equal(await f.p.evaluate(()=>__disk.sourceWrites),0);assert.equal(await f.p.evaluate(()=>__disk.source),f.text);
  const raw=JSON.parse(native?await f.p.evaluate(()=>__disk.copy):await f.p.evaluate(()=>__disk.downloads.at(-1)));delete raw.format;delete raw.version;assert.deepEqual(raw,legacy());
  if(native){await f.p.evaluate(async()=>__upgradeProbe.load(await __copyHandle.getFile(),__copyHandle,false));assert.deepEqual(profileView((await snapshot(f.p)).store),before);}
  await f.close();
 });
 for(const profile of ['conflict','storage','readback'])await test('browser-settings '+profile+' failure preserves viewing state and does not reassign another profile',async()=>{
  const f=await fresh({profile}),before=profileView((await snapshot(f.p)).store),configBefore=await f.p.evaluate(()=>localStorage.getItem('fallsTracker.settings.v1.community'));
  await clickUpgrade(f.p);const s=await snapshot(f.p);assert(s.upgrade&&s.readonly);assert.equal(s.savedAt,null);assert.equal(s.feedback.state,'upgrade');assert.deepEqual(profileView(s.store),before);assert.equal(await f.p.evaluate(()=>__disk.sourceWrites),0);assert.equal(await f.p.evaluate(()=>__disk.source),f.text);assert.match(await f.p.locator('#fms-upgrade-message').innerText(),/separate copy was created/);
  if(profile==='conflict')assert.equal(await f.p.evaluate(()=>localStorage.getItem('fallsTracker.settings.v1.community')),configBefore);await f.close();
 });
 await test('copy profile association respects the24-alias bound and retains the original association',async()=>{
  const f=await fresh({profile:'bounds'}),before=JSON.parse(await f.p.evaluate(()=>localStorage.getItem('fallsTracker.settings.v1.community')));assert.equal(Object.keys(before.aliases).length,24);await clickUpgrade(f.p);assert.equal((await snapshot(f.p)).upgrade,false);const after=JSON.parse(await f.p.evaluate(()=>localStorage.getItem('fallsTracker.settings.v1.community')));assert.equal(Object.keys(after.aliases).length,24);const sourceAlias=digest(f.text);assert.equal(after.aliases[sourceAlias],before.aliases[sourceAlias]);assert.equal((await snapshot(f.p)).store.local.beds,77);await f.close();
 });
 await test('invalid UTF-8 is rejected before adoption',async()=>{const f=await fresh();const before=(await snapshot(f.p)).store;const result=await f.p.evaluate(()=>__upgradeProbe.load(new File([new Uint8Array([123,34,120,34,58,34,255,34,125])],'test-invalid.json',{type:'application/json'}),null));assert.equal(result,false);assert.deepEqual((await snapshot(f.p)).store,before);await f.close();});
 await test('handle-less original uses download only even when native saving exists and the original path is externally emptied',async()=>{
  const f=await fresh({sourceHandle:false});await f.p.evaluate(()=>{__disk.source='';__disk.sourceTime++;__disk.choice='source';});const event=f.p.waitForEvent('download');await clickUpgrade(f.p);await event;assert.equal(await f.p.evaluate(()=>__disk.savePickers),0);assert.equal(await f.p.evaluate(()=>__disk.sourceWrites+__disk.copyWrites),0);assert.equal(await f.p.evaluate(()=>__disk.source),'');assert((await snapshot(f.p)).upgrade);const body=await f.p.evaluate(()=>__disk.downloads.at(-1)),copy=JSON.parse(body);delete copy.format;delete copy.version;assert.deepEqual(copy,legacy());await f.close();
 });
 for(const mode of ['missing','throw','unknown'])await test('native different-entry proof '+mode+' fails closed before writing',async()=>{
  const f=await fresh();await f.p.evaluate(mode=>{if(mode==='missing')delete __copyHandle.isSameEntry;else if(mode==='throw')__copyHandle.isSameEntry=async()=>{throw Error('Test identity unavailable.');};else __copyHandle.isSameEntry=async()=>undefined;},mode);await clickUpgrade(f.p);assert((await snapshot(f.p)).upgrade);assert.equal(await f.p.evaluate(()=>__disk.sourceWrites+__disk.copyWrites),0);assert.equal(await f.p.evaluate(()=>__disk.source),f.text);await f.close();
 });
 await test('existing25MiB byte limit rejects an oversized upgraded copy before any write or download',async()=>{
  const data=legacy();data.extraArchive.authoredUtf8=Array.from({length:131},()=>'ü'.repeat(100000));data.extraArchive.padding='';const remaining=25*1024*1024-1-Buffer.byteLength(JSON.stringify(data));assert(remaining>0&&remaining<100000);data.extraArchive.padding='x'.repeat(remaining);const text=JSON.stringify(data);assert.equal(Buffer.byteLength(text),25*1024*1024-1);
  const f=await fresh({native:false,text});assert(await f.p.locator('#dfupgrade').isVisible());await clickUpgrade(f.p);assert.equal(await f.p.evaluate(()=>__disk.sourceWrites+__disk.copyWrites+__disk.downloads.length),0);assert.equal(await f.p.locator('#dftext').textContent(),'Viewing test-original.json · View only');assert.match(await f.p.locator('#notices [title]').last().getAttribute('title'),/25 MiB/);assert.equal(digest(await f.p.evaluate(()=>__disk.source)),digest(text));await f.close();
 });
 console.log('PASS: '+checks.length+' upgrade-protection cases; authored data only; native handles are controlled browser doubles, not Windows native-dialog evidence.');
}finally{if(browser)await browser.close();}})().catch(e=>{console.error(e.stack);process.exitCode=1;});
