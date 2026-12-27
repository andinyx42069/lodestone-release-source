const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
async function revealVerified(target){const fold=target.locator('xpath=ancestor-or-self::details[@data-followup-verified][1]');if(await fold.count()&&!await fold.evaluate(e=>e.open))await fold.locator(':scope>summary').click();}
async function revealReview(host){const toggle=host.locator('[data-followup-review-toggle]');if(await toggle.count()&&await toggle.getAttribute('aria-expanded')!=='true')await toggle.click();}
const {chromium}=require('playwright'),build=require('./build-source.cjs');
const html=fs.readFileSync(build.file,'utf8'),origin='http://127.0.0.1:4197';
const assets=JSON.parse(html.match(/var\s+FMS_SAMPLE_ASSETS\s*=\s*(\{[^\r\n]*\})\s*;/)[1]);
const sampleSeed=JSON.parse(Buffer.from(assets.json.base64,'base64').toString('utf8'));
const reportFields=['resident','residentId','dateTime','typeCode','section','witnessedCol','unit','roomCode','roomRaw','location','injuryNoted','sentToHosp','sentRaw','admissionDate','narrative','incidentNumber','reportStatus'];
const reportValues=records=>{
 const values={};
 for(const f of records){
  // Saved legacy IDs are retained, while a fresh import may append |incident:N.
  // Join on the report identity instead of requiring identical internal record IDs.
  const key=JSON.stringify([f.residentId,f.dateTime,f.typeCode||null,f.incidentNumber||null]);
  assert(!Object.hasOwn(values,key),'each imported incident has a unique report identity');
  values[key]=Object.fromEntries(reportFields.map(k=>[k,f[k]??null]));
 }
 return values;
};
const fixture=JSON.parse(fs.readFileSync(path.join(__dirname,'fixtures/design/lodestone-commons-synthetic.json'),'utf8'));
const preview=process.env.FALLS_PREVIEW_DIR&&path.resolve(process.env.FALLS_PREVIEW_DIR);if(preview)fs.mkdirSync(preview,{recursive:true});
// The demo uses numbered test residents and synthetic alphanumeric IDs only.
const sampleResidents={"TESTRES11":"Test, Resident 11","TESTRES38":"Test, Resident 38","TESTRES41":"Test, Resident 41","TESTRES25":"Test, Resident 25","TESTRES44":"Test, Resident 44","TESTRES48":"Test, Resident 48","TESTRES09":"Test, Resident 09","TESTRES60":"Test, Resident 60","TESTRES64":"Test, Resident 64","TESTRES65":"Test, Resident 65","TESTRES04":"Test, Resident 04","TESTRES29":"Test, Resident 29","TESTRES10":"Test, Resident 10","TESTRES70":"Test, Resident 70","TESTRES67":"Test, Resident 67","TESTRES71":"Test, Resident 71","TESTRES08":"Test, Resident 08","TESTRES21":"Test, Resident 21","TESTRES02":"Test, Resident 02","TESTRES18":"Test, Resident 18","TESTRES12":"Test, Resident 12","TESTRES15":"Test, Resident 15","TESTRES28":"Test, Resident 28","TESTRES17":"Test, Resident 17","TESTRES05":"Test, Resident 05","TESTRES30":"Test, Resident 30","TESTRES26":"Test, Resident 26","TESTRES20":"Test, Resident 20","TESTRES40":"Test, Resident 40","TESTRES39":"Test, Resident 39","TESTRES42":"Test, Resident 42","TESTRES22":"Test, Resident 22","TESTRES07":"Test, Resident 07","TESTRES45":"Test, Resident 45","TESTRES46":"Test, Resident 46","TESTRES43":"Test, Resident 43","TESTRES47":"Test, Resident 47","TESTRES49":"Test, Resident 49","TESTRES50":"Test, Resident 50","TESTRES06":"Test, Resident 06","TESTRES52":"Test, Resident 52","TESTRES51":"Test, Resident 51","TESTRES54":"Test, Resident 54","TESTRES53":"Test, Resident 53","TESTRES01":"Test, Resident 01","TESTRES19":"Test, Resident 19","TESTRES13":"Test, Resident 13","TESTRES56":"Test, Resident 56","TESTRES03":"Test, Resident 03","TESTRES34":"Test, Resident 34","TESTRES55":"Test, Resident 55","TESTRES59":"Test, Resident 59","TESTRES14":"Test, Resident 14","TESTRES58":"Test, Resident 58","TESTRES57":"Test, Resident 57","TESTRES16":"Test, Resident 16","TESTRES61":"Test, Resident 61","TESTRES23":"Test, Resident 23","TESTRES62":"Test, Resident 62","TESTRES24":"Test, Resident 24","TESTRES63":"Test, Resident 63","TESTRES36":"Test, Resident 36","TESTRES37":"Test, Resident 37","TESTRES66":"Test, Resident 66","TESTRES33":"Test, Resident 33","TESTRES68":"Test, Resident 68","TESTRES35":"Test, Resident 35","TESTRES31":"Test, Resident 31","TESTRES69":"Test, Resident 69","TESTRES72":"Test, Resident 72","TESTRES73":"Test, Resident 73","TESTRES27":"Test, Resident 27","TESTRES32":"Test, Resident 32","TESTRES74":"Test, Resident 74","TESTRES75":"Test, Resident 75","TESTRES76":"Test, Resident 76","TESTRES77":"Test, Resident 77","TESTRES78":"Test, Resident 78","TESTRES79":"Test, Resident 79"};
const fallResidents=Object.fromEntries(Object.entries(sampleResidents).filter(([id])=>!['TESTRES12','TESTRES15'].includes(id)));
const activeCase='TESTRES24|2026-11-14T05:45:00|unwitnessed_fall',activeTask='careplan';
// Current approved fallback; /apps is a future change after the marketing launch.
const sampleExitUrl='https://lodestoneclinicalsystems.com/';
fixture.falls=fixture.falls.slice(0,2).map((f,i)=>({...f,resident:'Resident '+(i+1),residentId:'SYN'+(i+1),recordId:'prior-fictional-'+i,dateTime:'2026-11-13T09:00:00',context:false}));
fixture.local={label:'Lodestone Commons',beds:120,at:'2026-11-14T17:00:00.000Z',by:'Test User'};
fixture.facility=fixture.facility||{};fixture.facility.building={...(fixture.facility.building||{}),label:'Lodestone Commons',beds:120,shifts:[{name:'Day review',start:7},{name:'Evening',start:15},{name:'Night',start:23}]};

(async()=>{
 const browser=await chromium.launch({channel:process.env.FALLS_TEST_BROWSER||(process.platform==='win32'?'msedge':'chromium')});
 const errors=[],external=[],expectedExitRequests=new WeakMap();
 try{
  const cx=await browser.newContext({timezoneId:'America/New_York',viewport:{width:1333,height:950}});await cx.setOffline(true);
  await cx.route(origin+'/**',r=>r.fulfill({contentType:'text/html',body:html}));
  const instrumentSample=()=>{
   const NativeDate=Date,fixed=Date.parse('2027-05-01T16:00:00Z');
   function FutureDate(...args){return new.target?Reflect.construct(NativeDate,args.length?args:[fixed],new.target):new NativeDate(fixed).toString();}
   Object.setPrototypeOf(FutureDate,NativeDate);FutureDate.prototype=NativeDate.prototype;FutureDate.now=()=>fixed;window.Date=FutureDate;
   window.__sampleIo={openPickers:0,savePickers:0,fileReads:0,fileWrites:0,storageReads:0,storageWrites:0,idbOpens:0};
   window.showOpenFilePicker=async()=>{__sampleIo.openPickers++;return [window.__priorHandle];};
   window.showSaveFilePicker=async()=>{__sampleIo.savePickers++;throw new Error('Unexpected native save picker in sample test');};
   if(typeof FileSystemFileHandle!=='undefined'){
    const read=FileSystemFileHandle.prototype.getFile,write=FileSystemFileHandle.prototype.createWritable;
    FileSystemFileHandle.prototype.getFile=function(...args){__sampleIo.fileReads++;return read.apply(this,args);};
    FileSystemFileHandle.prototype.createWritable=function(...args){__sampleIo.fileWrites++;return write.apply(this,args);};
   }
   const get=Storage.prototype.getItem;Storage.prototype.getItem=function(...args){__sampleIo.storageReads++;return get.apply(this,args);};
   for(const name of ['setItem','removeItem','clear']){const write=Storage.prototype[name];Storage.prototype[name]=function(...args){__sampleIo.storageWrites++;return write.apply(this,args);};}
   const open=IDBFactory.prototype.open;IDBFactory.prototype.open=function(...args){__sampleIo.idbOpens++;return open.apply(this,args);};
  };
  await cx.addInitScript(instrumentSample);
  const watch=p=>{p.setDefaultTimeout(15000);p.on('pageerror',e=>{errors.push(e.message);console.error('Sample test page error: '+e.message);});p.on('console',m=>{if(m.type()==='error')console.error('Sample test console error: '+m.text());});p.on('dialog',d=>d.accept('Test User'));p.on('request',r=>{if(/^https?:/.test(r.url())&&!r.url().startsWith(origin+'/')){const expected=expectedExitRequests.get(p);if(!(expected===r.url()&&r.isNavigationRequest()&&r.frame()===p.mainFrame()))external.push(r.url());}});};
  cx.on('page',watch);
  const main=await cx.newPage();await main.goto(origin+'/app.html?b=community');
  await main.waitForFunction(()=>document.querySelector('#fms-remember-toggle')&&!document.querySelector('#fms-remember-toggle').disabled);
  if(preview){for(const width of [1333,390]){await main.setViewportSize({width,height:950});await main.screenshot({path:path.join(preview,'sample-launch-empty-'+width+'.png'),fullPage:true});}await main.setViewportSize({width:1333,height:950});}
  const nav=(p,name)=>p.locator('[data-fms-page="'+name+'"]').filter({visible:true}).first().click();
  const exploreBeforeExit=async p=>{
   await nav(p,'dashboard');await nav(p,'incident-log');
   for(const mode of ['incidents','residents','repeat','incidents']){await require('./layout-navigation.cjs').mode(p,mode);assert.equal(await p.locator('body').getAttribute('data-fms-log-mode'),mode,'sample navigation visits '+mode);}
   for(const name of ['settings','security','dashboard'])await nav(p,name);
   await p.evaluate(()=>{for(let n=1;n<=5;n++)history.pushState({sampleExitTest:n},'','#sample-exit-history-'+n);});
   assert(await p.evaluate(()=>history.length)>1,'exit is exercised after multiple browser-history entries');
  };
  const local=p=>p.evaluate(()=>Object.fromEntries(Object.keys(localStorage).sort().map(k=>[k,localStorage[k]])));
  const links=p=>p.evaluate(async()=>{
   const db=await new Promise((resolve,reject)=>{const r=indexedDB.open('lodestone-falls-file-links-v1',1);r.onsuccess=()=>resolve(r.result);r.onerror=()=>reject(r.error);});
   try{return await new Promise((resolve,reject)=>{const tx=db.transaction('files','readonly'),keys=tx.objectStore('files').getAllKeys(),values=tx.objectStore('files').getAll();tx.oncomplete=()=>resolve(keys.result.map((key,i)=>({key,name:values.result[i].name,kind:values.result[i].kind})));tx.onerror=()=>reject(tx.error);});}finally{db.close();}
  });
  const disk=p=>p.evaluate(async()=>{const f=await __priorHandle.getFile();return {text:await f.text(),size:f.size,lastModified:f.lastModified};});
  const noSampleIo=async(p,label)=>{
   const io=await p.evaluate(()=>__sampleIo);
   assert.equal(io.openPickers,0,label+' does not open a native file picker');assert.equal(io.savePickers,0,label+' does not request a native save location');
   assert.equal(io.fileReads,0,label+' does not read a remembered or connected file');assert.equal(io.fileWrites,0,label+' does not write any native file');
   assert.equal(io.storageReads,0,label+' does not read real browser settings');assert.equal(io.storageWrites,0,label+' keeps settings and reviewer changes in memory');assert.equal(io.idbOpens,0,label+' does not open remembered-file storage');
  };
  const ready=async p=>{await p.waitForLoadState('domcontentloaded');await p.locator('#fms-sample-banner').waitFor({state:'visible'});assert.match(await p.locator('#fms-sample-banner').innerText(),/test sample/i);assert.equal(await p.locator('#fms-sample-banner [data-sample-download]').count(),0,'compact sample banner has no report links');assert.equal(await p.evaluate(()=>window.opener),null,'sample tab has no opener');};
  const launch=async()=>{const popup=cx.waitForEvent('page');await main.locator('[data-try-sample]').filter({visible:true}).first().click();const p=await popup;await ready(p);return p;};
  const allRows=async(p,scope='falls')=>{await nav(p,'incident-log');if(await p.locator('#logbody [data-fall-back]').count())await p.locator('#logbody [data-fall-back]').click();await (await require('./layout-navigation.cjs').onPage(p,'timeframe')).locator('#rangeseg [data-r=all]').click();await p.locator('#logscope [data-s='+scope+']').click();return p.locator('#logbody>.lrow');};
  const openCase=async(p,id=activeCase)=>{await allRows(p);await p.locator('#logbody>.lrow[data-record-id="'+id+'"]').click();const host=p.locator('.fall-drop[data-record-id="'+id+'"],.open-fall-page[data-record-id="'+id+'"]').first();await host.locator('[data-incident-tab=followup]').click();return host;};
  const identities=async(rows,scope='falls')=>{
   const ids=await rows.locator('.rid').allTextContents(),names=await rows.locator('.rname>b').allTextContents();
   assert.deepEqual([...new Set(ids)].sort(),Object.keys(scope==='all'?sampleResidents:fallResidents).sort(),'the selected scope contains its approved fictional identities');
   assert(names.every((name,i)=>name===sampleResidents[ids[i]]),'resident names match the approved fictional IDs');
  };
  const contents=async p=>{
   await nav(p,'dashboard');assert(await (await require('./layout-navigation.cjs').onPage(p,'timeframe')).locator('#rangeseg [data-r="30"]').evaluate(el=>el.classList.contains('on')),'sample opens on the approved 30 days');
   assert.deepEqual((await (await require('./layout-navigation.cjs').onPage(p,'dashboard')).locator('#bandFalls .tile').allTextContents()).slice(0,4).map(t=>Number(t.match(/^\s*(\d+)/)?.[1])),[12,1,1,6],'opening 30-day falls/injury/hospital/PCC counts match the approved story');
   const falls=await allRows(p);assert.equal(await falls.count(),154,'All dates contains 154 falls');await identities(falls);
   const incidents=await allRows(p,'all');assert.equal(await incidents.count(),175,'All incidents retains the 21 other incidents');await identities(incidents,'all');
   await allRows(p);await nav(p,'dashboard');await (await require('./layout-navigation.cjs').onPage(p,'timeframe')).locator('#rangeseg [data-r="30"]').click();
  };
  const comparisons=async p=>{
   await nav(p,'dashboard');
   for(const [range,current,prior,dates] of [['7',5,2,/Nov 1.*Nov 7/],['30',12,8,/Sep 16.*Oct 15/],['90',29,28,/May 19.*Aug 16/]]){
    await p.locator('#rangeseg [data-r="'+range+'"]').click();
    const caption=await (await require('./layout-navigation.cjs').onPage(p,'dashboard')).locator('#ovcaption').innerText();assert.match(caption,/compared with/i,range+' days has verified comparison coverage');assert.match(caption,dates,range+' days names its preceding calendar window');
    const tile=p.locator('#bandFalls .tile').first();assert.equal(Number((await tile.innerText()).match(/^\s*(\d+)/)[1]),current,range+' days has the approved fall count');
    const arrow=tile.locator('.trend-arrow');
    assert.equal(await arrow.getAttribute('role'),'img','focusable comparison arrow supports its full accessible label');
    assert.equal(await arrow.getAttribute('data-tip'),'Was '+prior,range+' days has only the approved prior count in its hover');
    assert.equal(await arrow.getAttribute('title'),null,'no duplicate native tooltip');
    assert.match(await arrow.getAttribute('aria-label'),new RegExp('Up from '+prior+'\\b'),range+' days retains the full accessible comparison sentence');
    assert.equal(await arrow.locator('svg path').getAttribute('d'),'M6 15V2M1.8 6.2L6 2l4.2 4.2');
   }
   await (await require('./layout-navigation.cjs').onPage(p,'timeframe')).locator('#rangeseg [data-r="30"]').click();
   const arrows=p.locator('#bandFalls .trend-arrow');
   assert.deepEqual(await arrows.locator('svg path').evaluateAll(es=>es.map(e=>e.getAttribute('d'))),['M6 15V2M1.8 6.2L6 2l4.2 4.2','M6 15V2M1.8 6.2L6 2l4.2 4.2','M1 8h14'],'sample falls and major injuries rise while hospital count is unchanged');
   assert.deepEqual(await arrows.evaluateAll(es=>es.map(e=>e.dataset.tip)),['Was 8','Was 0','Was 1']);
   assert.equal(await p.locator('#mb-unit').count(),0);
   assert.doesNotMatch(await p.locator('#fms-dashboard-pane').innerText(),/[▲▼]/,'Overview has no solid triangle arrows');
   await nav(p,'patterns');
   await p.locator('[data-sec=shift] [data-sec-r="30"]').click();
   assert.match(await p.locator('[data-period=shift]').innerText(),/compared with Sep 16 to Oct 15$/);
   assert.equal(await p.locator('#shiftlegend,#shiftchart polyline').count(),0);
   const shiftRows=await p.locator('#shiftchart .bdrow:not(.bdhead)').evaluateAll(es=>es.map(e=>({name:e.querySelector('.bdlab').textContent.trim(),hours:e.querySelector('.bdlab').title,counts:[...e.querySelectorAll(':scope > .num')].map(n=>Number(n.textContent)),share:e.querySelector('.bdpct').textContent,change:e.querySelector('.bdchg').textContent.trim(),path:e.querySelector('.bdchg svg path').getAttribute('d')})));
   assert.deepEqual(shiftRows,[
    {name:'Day',hours:'7:00 AM to 3:00 PM',counts:[3,0],share:'25%',change:'+3',path:'M6 15V2M1.8 6.2L6 2l4.2 4.2'},
    {name:'Evening',hours:'3:00 PM to 11:00 PM',counts:[6,2],share:'50%',change:'+4',path:'M6 15V2M1.8 6.2L6 2l4.2 4.2'},
    {name:'Night',hours:'11:00 PM to 7:00 AM',counts:[3,6],share:'25%',change:'-3',path:'M6 1v13M1.8 9.8L6 14l4.2-4.2'}
   ],'shift comparison has the approved counts, absolute changes, shares and hours');
   assert.equal(shiftRows.reduce((sum,row)=>sum+row.counts[0],0),12,'shift rows add up to sample period falls');
   assert.doesNotMatch(await p.locator('#fms-patterns-pane').innerText(),/[▲▼]/,'Patterns has no solid triangle arrows');
   await p.locator('[data-sec=shift] [data-sec-r=all]').click();
   assert.equal(await p.locator('#shiftchart .bdprev,#shiftchart .bdchg').count(),0,'All dates has no shift comparison columns');
   await p.locator('[data-sec=shift] [data-sec-r="30"]').click();
   await nav(p,'dashboard');
  };
  const closeDemo=async(p,{allowFallback=false,doubleClick=false}={})=>{
   let destinationRequests=0,cleanup=()=>{};const initialHistory=await p.evaluate(()=>history.length);
   expectedExitRequests.set(p,sampleExitUrl);await p.route(sampleExitUrl,route=>{const request=route.request();assert(request.isNavigationRequest()&&request.frame()===p.mainFrame(),'exit fallback navigates this same tab');assert.equal(request.method(),'GET');assert.equal(request.postData(),null,'exit passes no resident data to the destination');destinationRequests++;return route.fulfill({status:200,contentType:'text/html',body:'<!doctype html><title>Exit destination stub</title><link rel="icon" href="data:,"><p>Homepage destination</p>'});});
   const finished=new Promise((resolve,reject)=>{
    const done=result=>{cleanup();resolve(result);},closed=()=>done('closed'),navigated=frame=>{if(frame===p.mainFrame()&&frame.url()===sampleExitUrl)done('destination');};
    const timer=setTimeout(()=>{cleanup();reject(Error('Exit neither closed the sample nor reached the approved homepage'));},5000);
    cleanup=()=>{clearTimeout(timer);p.off('close',closed);p.off('framenavigated',navigated);};p.on('close',closed);p.on('framenavigated',navigated);
   });
   try{
    const button=p.locator('[data-exit-sample]'),action=doubleClick?button.dblclick({delay:20,noWaitAfter:true}):button.click({noWaitAfter:true});
    const [result]=await Promise.all([finished,action.catch(e=>{if(!p.isClosed())throw e;})]);
    if(result==='closed')assert.equal(destinationRequests,0,'successful close never also navigates to the homepage');
    else{assert(allowFallback,'this short popup should close normally');await p.waitForLoadState('domcontentloaded');assert.equal(p.url(),sampleExitUrl,'blocked close reaches the exact approved homepage');assert.equal(destinationRequests,1,'blocked close makes exactly one destination navigation');assert.equal(await p.evaluate(()=>history.length),initialHistory,'fallback replaces the current history entry');await p.close();}
    return result;
   }finally{cleanup();expectedExitRequests.delete(p);}
  };

  // An empty app opens a separate fictional experience, without saving or retaining it.
  const emptyStorage=await local(main),emptyLinks=await links(main);let demo=await launch();let downloads=0;demo.on('download',()=>downloads++);
  await contents(demo);await comparisons(demo);await noSampleIo(demo,'empty-app sample');assert.equal(downloads,0,'opening sample data downloads nothing');
  assert.deepEqual(await local(main),emptyStorage);assert.deepEqual(await links(main),emptyLinks);assert(await main.locator('#fms-start').isVisible(),'the original empty tab stays empty');assert.equal(await main.evaluate(()=>Date.now()),Date.parse('2027-05-01T16:00:00Z'),'sample date never changes the original tab clock');
  await nav(demo,'dashboard');for(const width of [1333,767,390]){await demo.setViewportSize({width,height:950});assert(await demo.locator('[data-exit-sample]').isVisible(),'sample exit is visible at '+width);assert(await demo.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1),'sample fits '+width);if(preview)await demo.screenshot({path:path.join(preview,'sample-data-'+width+'.png')});}
  await closeDemo(demo);assert.deepEqual(await local(main),emptyStorage);assert.deepEqual(await links(main),emptyLinks);

  // A real browser file handle holds fictional prior work; demo changes must never touch it.
  await main.evaluate(async data=>{const root=await navigator.storage.getDirectory();window.__priorHandle=await root.getFileHandle('lodestone-commons-prior.json',{create:true});const w=await __priorHandle.createWritable();await w.write(JSON.stringify(data));await w.close();},fixture);
  await nav(main,'settings');await main.locator('#dfopen').click();await main.waitForFunction(()=>document.querySelector('#dftext').textContent.startsWith('Saving to lodestone-commons-prior.json'));
  await main.waitForFunction(async()=>{const db=await new Promise(resolve=>{const r=indexedDB.open('lodestone-falls-file-links-v1',1);r.onsuccess=()=>resolve(r.result);});try{return await new Promise(resolve=>{const r=db.transaction('files','readonly').objectStore('files').getAll();r.onsuccess=()=>resolve(r.result.length===1);});}finally{db.close();}});
  const originalDisk=await disk(main),originalStorage=await local(main),originalLinks=await links(main),writes=await main.evaluate(()=>__sampleIo.fileWrites);
  demo=await launch();downloads=0;demo.on('download',()=>downloads++);await contents(demo);
  await nav(demo,'settings');await demo.locator('[data-set-owners=on]').click();
  await demo.locator('#shifteditor [data-f=name]').first().fill('Sample day');await require('./save-settings.cjs')(demo);
  const host=await openCase(demo);await revealVerified(host.locator('[data-act=unconfirm][data-task=md_notified]'));assert(await host.locator('[data-act=unconfirm][data-task=md_notified]').isVisible(),'the seeded physician confirmation is retained');assert.match(await host.locator('[data-owner-row='+activeTask+']').innerText(),/Test User/,'the original fictional care-plan owner is retained');
  await host.locator('[data-owner-row='+activeTask+']').click();await host.locator('form[data-owner-form] input[name=owner]').fill('Test User');await host.locator('form[data-owner-form] button[type=submit]').click();
  assert.match(await host.locator('[data-owner-row='+activeTask+']').innerText(),/Test User/);
  await host.locator('[data-act=confirm][data-task='+activeTask+']').click();await revealVerified(host.locator('[data-act=unconfirm][data-task='+activeTask+']'));assert(await host.locator('[data-act=unconfirm][data-task='+activeTask+']').isVisible(),'an open care plan can be completed');
  await host.locator('[data-act=unconfirm][data-task='+activeTask+']').click();assert(await host.locator('[data-act=confirm][data-task='+activeTask+']').isVisible(),'demo completion can be undone');
  await host.locator('[data-act=confirm][data-task='+activeTask+']').click();
  await revealReview(host);await host.locator('[data-act=review_fits]').click();await revealVerified(host.locator('[data-falls-review] [data-act=unconfirm]'));assert(await host.locator('[data-falls-review] [data-act=unconfirm]').isVisible(),'demo intervention review is interactive');
  if(preview)await demo.screenshot({path:path.join(preview,'sample-followup.png')});
  await nav(demo,'residents');const list=demo.locator('#repbody [data-flagged-list]');if(await list.getAttribute('aria-expanded')!=='true')await list.click();
  const key='id:TESTRES14',flagged=demo.locator('#repbody tr[data-resident-key="'+key+'"]');if(await flagged.locator('[data-flag-toggle]').getAttribute('aria-expanded')!=='true')await flagged.locator('td').first().click();
  await demo.locator('#repbody [data-flag-mark="'+key+'"]').click();assert(await demo.locator('#repbody [data-flag-reopen="'+key+'"]').isVisible(),'demo resident can be marked reviewed');
  await noSampleIo(demo,'edited sample');assert.equal(downloads,0,'demo actions do not trigger downloads');
  assert.deepEqual(await disk(main),originalDisk,'demo leaves prior file bytes and version unchanged');assert.equal(await main.evaluate(()=>__sampleIo.fileWrites),writes,'demo cannot autosave through the original tab');
  assert.deepEqual(await local(main),originalStorage,'demo settings and reviewer actions stay in memory');assert.deepEqual(await links(main),originalLinks,'remembered file links remain unchanged');

  assert.equal(downloads,0,'sample workflows never download files');await exploreBeforeExit(demo);await noSampleIo(demo,'sample after navigation and history');const historyExitResult=await closeDemo(demo,{allowFallback:true});
  assert.deepEqual(await disk(main),originalDisk);assert.deepEqual(await local(main),originalStorage);assert.deepEqual(await links(main),originalLinks);assert.equal(await (await allRows(main)).count(),2,'original tab still shows its two prior falls');

  // Direct sample links and reloading start fresh and do not restore real records/settings.
  demo=await cx.newPage();await demo.goto(origin+'/app.html?b=community&sample=1');await ready(demo);await contents(demo);await noSampleIo(demo,'direct sample');
  const changedHost=await openCase(demo);await changedHost.locator('[data-act=confirm][data-task='+activeTask+']').click();await revealVerified(changedHost.locator('[data-act=unconfirm][data-task='+activeTask+']'));assert(await changedHost.locator('[data-act=unconfirm][data-task='+activeTask+']').isVisible());
  await demo.reload();await ready(demo);await contents(demo);await noSampleIo(demo,'reloaded sample');
  const freshHost=await openCase(demo);assert(await freshHost.locator('[data-act=confirm][data-task='+activeTask+']').isVisible(),'new sample edits reset to the seeded open care plan');await revealVerified(freshHost.locator('[data-act=unconfirm][data-task=md_notified]'));assert(await freshHost.locator('[data-act=unconfirm][data-task=md_notified]').isVisible(),'reloading retains the seeded physician confirmation');assert.match(await freshHost.locator('[data-owner-row='+activeTask+']').innerText(),/Test User/,'reloading restores the seeded owner');
  assert.deepEqual(await disk(main),originalDisk);assert.deepEqual(await local(main),originalStorage);assert.deepEqual(await links(main),originalLinks);

  // The optional PCC files are downloaded from a normal, empty tab, not the compact banner.
  const normal=async()=>{const context=await browser.newContext({timezoneId:'America/New_York',viewport:{width:1333,height:950}});await context.setOffline(true);await context.route(origin+'/**',r=>r.fulfill({contentType:'text/html',body:html}));context.on('page',watch);const page=await context.newPage();await page.clock.setFixedTime(new Date('2026-11-14T17:00:00Z'));return {context,page};};
  const blockedExit=async mode=>{
   const blocked=await normal(),p=blocked.page;let closeAttempts=0;
   try{
    await blocked.context.addInitScript(instrumentSample);
    await p.exposeFunction('__recordBlockedClose',()=>{closeAttempts++;});
    await p.addInitScript(({mode})=>{window.close=function(){void window.__recordBlockedClose();if(mode==='throws')throw new DOMException('Synthetic browser close restriction','SecurityError');};},{mode});
    await p.goto(origin+'/app.html?b=community&sample=1');await ready(p);await exploreBeforeExit(p);await noSampleIo(p,'sample with blocked close');
    assert.equal(await closeDemo(p,{allowFallback:true,doubleClick:mode==='no-op'}),'destination',mode+' close restriction uses the homepage fallback');assert.equal(closeAttempts,1,'repeated Exit clicks make only one close attempt');
    assert.deepEqual(await disk(main),originalDisk,'blocked exit leaves the original file unchanged');assert.deepEqual(await local(main),originalStorage,'blocked exit leaves original settings unchanged');assert.deepEqual(await links(main),originalLinks,'blocked exit keeps the original remembered handle');assert.equal(await main.evaluate(()=>__sampleIo.fileWrites),writes,'blocked exit cannot autosave through the original tab');
   }finally{await blocked.context.close();}
  };
  await blockedExit('no-op');await blockedExit('throws');
  const downloaded={},dl=await normal();let deliberateDownloads=0;dl.page.on('download',()=>deliberateDownloads++);await dl.page.goto(origin+'/app.html?b=community');
  for(const [type,magic,name] of [['pdf','%PDF','Lodestone-Commons-Sample-Incidents-By-Incident-Type.pdf'],['xlsx','PK','Lodestone-Commons-Sample-Incident-Analysis.xlsx']]){
   const next=dl.page.waitForEvent('download');await dl.page.locator('[data-sample-download='+type+']').filter({visible:true}).first().click();const download=await next,buffer=fs.readFileSync(await download.path());
   assert.equal(buffer.subarray(0,magic.length).toString(),magic,'download has the '+type+' report format');assert.equal(download.suggestedFilename(),name,'the approved report filename is retained');
   downloaded[type]={name,mimeType:type==='pdf'?'application/pdf':'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',buffer};
  }
  assert.equal(deliberateDownloads,2,'only explicit report downloads occur');await dl.context.close();

  // Exercise real PDF.js/XLSX imports in both orders, in separate empty normal contexts.
  for(const order of [['pdf','xlsx'],['xlsx','pdf']]){
   const imported=await normal(),p=imported.page;
   try{
    await p.addInitScript(()=>{const create=URL.createObjectURL;URL.createObjectURL=function(blob){if(blob.type==='application/json')window.__sampleImportedJson=blob.text();return create.call(URL,blob);};});
    await p.goto(origin+'/app.html?b=community');
    for(const kind of order){
     await p.locator('#fileinput').setInputFiles(downloaded[kind]);let settled=false;
     for(let attempt=0;attempt<400;attempt++){
      await p.waitForTimeout(50);
      const facility=p.locator('dialog[aria-label="Confirm report facility"][open]');
      if(await facility.count()){const text=await facility.innerText();assert.match(text,/Lodestone Commons/);assert.doesNotMatch(text,/resident status|unit:\s*all|user:\s*|Lodestone Commons;\s*Lodestone Commons date:/i,'facility confirmation excludes the Excel metadata header');await facility.locator('[data-facility-confirm]').click();}
      const categories=p.locator('dialog[aria-label="Facility incident categories"][open]');assert.equal(await categories.count(),0,'the five established PCC categories use their defaults');
      const firstSave=p.locator('#fms-initial-save[open]');if(await firstSave.count())await firstSave.locator('[data-initial-save-later]').click();
      if(!(await p.locator('#fms-report-status').innerText()).startsWith('Reading')){settled=true;break;}
     }
     assert(settled,'downloaded '+kind+' import completes');
      if(kind==='pdf'){
       await p.locator('#importdetails').click();
       assert.equal((await p.locator('#imppanel .imp-info>div').filter({has:p.locator('dt', {hasText:/^Date range$/})}).locator('dd').innerText()).trim(),'All','Import details displays Date range All');
       await p.locator('#imppanel [data-imp-close]').first().click();
      }
    }
    assert.equal(await (await allRows(p)).count(),154,order.join(' then ')+' imports 154 falls');const rows=await allRows(p,'all');assert.equal(await rows.count(),175,'21 other incidents are retained');await identities(rows,'all');await allRows(p);await comparisons(p);
    await nav(p,'settings');const exportReady=p.waitForEvent('download');await require('./saved-controls.cjs').copy(p);await exportReady;const data=JSON.parse(await p.evaluate(()=>__sampleImportedJson));
    assert.equal(data.falls.length,175);assert.equal(data.falls.filter(f=>/_fall$/.test(f.typeCode||'')).length,154);assert.equal(data.falls.filter(f=>!f.typeCode).length,21);
    for(const kind of ['pdf','xls']){assert(data.runCheck?.[kind],kind+' has a completed report check');assert.deepEqual(data.runCheck[kind].issues,[],kind+' Date Range All has no run-check issue');}
    assert.equal(data.runCheck.xls.rangeAll,true,'Excel retains its All-date scope');assert(data.reportCoverage?.some(r=>r.s===0&&r.e>=Date.parse('2026-11-14T15:00:00Z')),'the actual PDF import records complete coverage');
    assert.deepEqual(reportValues(data.falls),reportValues(sampleSeed.falls),'both native report import orders reproduce all 17 report fields of every supplied incident');
    const noInjury=data.falls.find(f=>/_fall$/.test(f.typeCode||'')&&(f.injuryNoted||[]).includes('Unknown injury label: No injury'));assert(noInjury,'the source injury value is preserved');
    await allRows(p);await p.locator('#logbody>.lrow[data-record-id="'+noInjury.recordId+'"]').click();const report=p.locator('.fall-drop[data-record-id="'+noInjury.recordId+'"],.open-fall-page[data-record-id="'+noInjury.recordId+'"]').first();await report.locator('[data-incident-tab=report]').click();assert.match(await report.innerText(),/No injury/);assert.doesNotMatch(await report.innerText(),/Unknown injury label:/,'fall report shows the injury text without its internal prefix');
   }finally{await imported.context.close();}
  }
  assert.deepEqual(await disk(main),originalDisk);assert.deepEqual(await local(main),originalStorage);assert.deepEqual(await links(main),originalLinks);
  await cx.close();assert.deepEqual(errors,[]);assert.deepEqual(external,[]);
  console.log('PASS: isolated item94 demo with 79 fictional residents/154 falls/21 other incidents; approved 30-day opening and 7/30/90-day comparisons; seeded owners and confirmations; care-plan Done/Undo, intervention and resident review; no sample file/settings/remembered-link access; original work unchanged; reload restores seeded state; explicit PCC downloads import in both orders with Date Range All, no warnings, complete coverage, 17 report fields matching every incident and plain No injury text; responsive exit; real-history exit '+historyExitResult+'; blocked/throwing close and double-click use one same-tab homepage replacement without real network traffic.');
 }finally{await browser.close();}
})().catch(e=>{console.error(e.stack);process.exitCode=1;});
