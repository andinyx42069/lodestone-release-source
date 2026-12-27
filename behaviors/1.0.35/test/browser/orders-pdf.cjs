'use strict';
// Focused browser acceptance for authored Orders PDFs only. No original-report
// paths or user data are accepted. Run after root freezes the delivered build.
const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict'),crypto=require('node:crypto'),{pathToFileURL}=require('node:url');
const app=path.resolve(__dirname,'../..'),args=process.argv.slice(2);
const option=name=>{const at=args.indexOf(name);return at<0?undefined:args[at+1];};
const sha=bytes=>crypto.createHash('sha256').update(bytes).digest('hex');
const plain=locator=>locator.evaluate(element=>{const copy=element.cloneNode(true);copy.querySelectorAll('[role="tooltip"]').forEach(item=>item.remove());return copy.textContent.replace(/\s+/g,' ').trim();});
const ID_ONLY_NAME='Test ID-only Order Listing.pdf',FULL_NAME='Test Full Order Listing.pdf';
const EXPECTED_ID_ONLY_MESSAGE=ID_ONLY_NAME+' is an Order Listing without Order Summary. Export the report with Order Summary, then try again.';

function playwright(){
  const requested=option('--playwright-module')||process.env.PLAYWRIGHT_MODULE_PATH;
  if(requested)return require(path.resolve(requested));
  for(const name of ['playwright','@playwright/test']){try{return require(name);}catch{}}
  throw Error('Browser driver missing; pass --playwright-module or PLAYWRIGHT_MODULE_PATH. This check never skips.');
}
async function nextFrames(page){await page.evaluate(()=>new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve))));}
async function normalProgress(page){await page.waitForFunction(()=>!(/Saving|Reading/.test(document.querySelector('.save-status')?.textContent||'')),{},{timeout:5000});}
async function emptySnapshot(page){return page.evaluate(()=>{
  const text=selector=>document.querySelector(selector)?.textContent.replace(/\s+/g,' ').trim()||'';
  return {masthead:text('.masthead-subtitle'),coverage:text('.coverage-line'),status:text('.save-status'),initialStart:!!document.querySelector('.initial-start'),startSaving:!!document.querySelector('.actionbar [data-action="start-saving"]'),initialSaveOpen:!!document.querySelector('#initial-save-dialog')?.open};
});}
async function chooseOrders(page,bytes,name,record){
  await page.locator('.actionbar [data-action="add-reports"]').click();
  const chooserPromise=page.waitForEvent('filechooser');
  await page.locator('[data-choose-family="orders"]').click();
  const chooser=await chooserPromise;
  assert.equal(await chooser.element().evaluate(element=>element.id==='report-orders'&&element.type==='file'),true,'The real Order Listing chooser must open');
  record.realOrdersChooserActivations++;
  // The genuine chooser is intercepted. Attach the authored PDF through the
  // app's real File input/change handlers without file-payload temp copies.
  await page.evaluate(({encoded,name})=>{
    const bytes=Uint8Array.from(atob(encoded),value=>value.charCodeAt(0)),file=new File([bytes],name,{type:'application/pdf'}),transfer=new DataTransfer();
    transfer.items.add(file);const input=document.getElementById('report-orders');input.files=transfer.files;
    input.dispatchEvent(new Event('input',{bubbles:true}));input.dispatchEvent(new Event('change',{bubbles:true}));
  },{encoded:Buffer.from(bytes).toString('base64'),name});
  assert.equal(await page.evaluate(()=>['behaviors','prn'].every(family=>!document.getElementById('report-'+family)?.files?.length)),true,'Only Orders fixtures may be selected');
  await page.locator('#import-add').click();
}
async function picture(page,out,name,record){
  await page.evaluate(()=>document.fonts.ready);await nextFrames(page);
  const file=name+'.png';await page.screenshot({path:path.join(out,file),animations:'disabled',caret:'hide'});
  record.screenshots.push({file,sha256:sha(fs.readFileSync(path.join(out,file)))});
}
async function validateSavedTestStore(page,validateFile,record){
  await page.locator('#initial-save-dialog [data-action="connect-save"]').click();
  await page.waitForFunction(()=>document.querySelector('.save-status')?.textContent.trim()==='Saved',{},{timeout:15000});
  const store=await page.evaluate(()=>window.__ordersPdfFixture.read());validateFile(store);
  assert(store.orders.length>0,'The saved authored file must contain Orders');
  for(const family of ['behaviors','prn','reviews','marks'])assert.equal(store[family].length,0,'Orders-only import must leave '+family+' empty');
  assert(Object.values(store.residents).length>0,'Saved Orders need resident identities');
  assert(Object.values(store.residents).every(resident=>/\bTest\b/.test(resident.name)),'Saved fixture identities must remain authored Test identities');
  assert(store.coverage.orders.length>0,'Saved Orders need printed snapshot coverage');
  assert(store.orders.every(order=>!Object.hasOwn(order,'source')),'Physical source cell bags do not belong in the canonical app file');
  record.realOpfsHandleWithStubbedPicker=true;record.savedAuthoredSchemaValidated=true;
  record.savedOrdersPresent=true;record.savedOtherReportFamiliesEmpty=true;
}

async function main(){
  assert(args.includes('--ready'),'Root must explicitly mark the frozen build ready');
  const htmlArg=option('--html'),expectedHtmlSha=option('--html-sha'),outputArg=option('--output');
  assert(htmlArg&&outputArg,'Pass --html <frozen delivered HTML> and --output <new attempt directory>');
  assert(/^[a-f0-9]{64}$/.test(expectedHtmlSha||''),'Pass the exact root-supplied --html-sha');
  const out=path.resolve(outputArg);assert(!fs.existsSync(out),'Preserve every earlier browser attempt');fs.mkdirSync(out,{recursive:true});
  const report={passed:false,scope:'two fresh file-origin contexts, authored ID-only rejection followed by full Summary retry',authoredTestDataOnly:true,originalClinicalReportsRead:false,realInputPathsAccepted:false,nativeWindowsPickerDialogClaimed:false,headless:false,chromiumSandbox:true,testStorageVerificationRequested:args.includes('--verify-opfs'),cases:[]};
  let browser,deadline;
  try{
    const build=JSON.parse(fs.readFileSync(path.join(app,'dist/BUILD.json'),'utf8')),htmlPath=path.resolve(htmlArg),html=fs.readFileSync(htmlPath);
    assert.equal(build.html.sha256,expectedHtmlSha,'Root HTML pin must match the frozen build record');
    assert.equal(sha(html),expectedHtmlSha,'Read the exact frozen delivered HTML');
    report.appVersion=build.appVersion;report.engineVersion=build.engineVersion;report.html={sha256:expectedHtmlSha};
    const fixturePath=path.join(app,'test/helpers/orders-fixtures-v15.mjs');
    assert(fs.existsSync(fixturePath),'The frozen authored Orders fixture has not been handed off');
    const fixture=await import(pathToFileURL(fixturePath).href);
    assert.equal(typeof fixture.buildOrderListingGeometryDocument,'function','Full authored Orders body fixture is required; header-only fixtures are not a substitute');
    const pdf=fixture.orderListingPdfBytes||fixture.ordersGeometryPdfBytes;
    assert.equal(typeof pdf,'function','The authored Orders PDF writer is missing');
    report.fixtureSourceSha256=sha(fs.readFileSync(fixturePath));
    const idOnly=pdf(fixture.buildOrderListingGeometryDocument({variant:'id-only'}));
    assert(Buffer.from(idOnly).subarray(0,8).toString('ascii').startsWith('%PDF-'),'Authored ID-only fixture must be an actual PDF');
    const validateFile=(await import(pathToFileURL(path.join(app,'src/persistence.mjs')).href)).validateFile;
    const {chromium}=playwright(),channel=option('--channel')||(process.platform==='win32'?'msedge':undefined);
    browser=await chromium.launch({channel,headless:false,chromiumSandbox:true,args:['--inprivate','--mute-audio']});report.channel=channel||'chromium';report.browserVersion=browser.version();
    deadline=setTimeout(()=>{report.deadlineExceeded=true;void browser?.close().catch(()=>{});},180000);
    for(const {name,viewport,variant,merged=false} of [
      {name:'orders-file-desktop',viewport:{width:1333,height:745},variant:'basic',merged:true},
      {name:'orders-file-phone',viewport:{width:390,height:844},variant:'with-id'},
    ]){
      const record={name,viewport,variant,sharedTextMergedFixture:merged,passed:false,errors:[],csp:[],networkAttempts:[],nativeWorkerEvents:0,realOrdersChooserActivations:0,screenshots:[],realOpfsHandleWithStubbedPicker:false,savedAuthoredSchemaValidated:false};report.cases.push(record);
      const context=await browser.newContext({viewport,deviceScaleFactor:1,timezoneId:'America/New_York',serviceWorkers:'block',acceptDownloads:false});let page;
      try{
        await context.route('**/*',route=>{const request=route.request(),url=new URL(request.url());if(['http:','https:'].includes(url.protocol)||!['GET','HEAD'].includes(request.method())){record.networkAttempts.push({method:request.method(),origin:url.origin,path:url.pathname});return route.abort();}return route.continue();});
        await context.addInitScript(({verifyOpfs})=>{
          localStorage.setItem('behaviors-user','Test User');window.__ordersPdfFixture={workers:[],pickerCalls:0};
          const NativeWorker=window.Worker;
          window.Worker=class extends NativeWorker{
            constructor(url,options){super(url,options);this.__ordersFixtureIndex=-1;if(options?.name==='Behaviors PDF reader'){this.__ordersFixtureIndex=window.__ordersPdfFixture.workers.push({documentLoaded:false,terminated:false})-1;this.addEventListener('message',event=>{if(event.data?.action==='GetDoc')window.__ordersPdfFixture.workers[this.__ordersFixtureIndex].documentLoaded=true;});}}
            terminate(){if(this.__ordersFixtureIndex>=0)window.__ordersPdfFixture.workers[this.__ordersFixtureIndex].terminated=true;return super.terminate();}
          };
          if(verifyOpfs){window.__ordersPdfFixture.handle=async()=>{if(!navigator.storage?.getDirectory)throw Error('Explicit Test OPFS verification is unavailable for this file origin');const root=await navigator.storage.getDirectory();return root.getFileHandle('Test Orders PDF Browser.json',{create:true});};window.showSaveFilePicker=async()=>{window.__ordersPdfFixture.pickerCalls++;return window.__ordersPdfFixture.handle();};window.__ordersPdfFixture.read=async()=>JSON.parse(await(await(await window.__ordersPdfFixture.handle()).getFile()).text());}
        },{verifyOpfs:report.testStorageVerificationRequested});
        page=await context.newPage();page.setDefaultTimeout(30000);page.on('pageerror',error=>record.errors.push(error.message));page.on('worker',()=>record.nativeWorkerEvents++);
        page.on('console',message=>{if(/Content Security Policy|Refused to/i.test(message.text()))record.csp.push(message.text());});
        page.on('dialog',dialog=>void dialog.dismiss());page.on('download',download=>{record.unexpectedDownload=true;void download.cancel();});
        const response=await page.goto(pathToFileURL(htmlPath).href,{waitUntil:'domcontentloaded',timeout:60000});assert.equal(new URL(page.url()).protocol,'file:');assert.equal(sha(await response.body()),expectedHtmlSha);await page.locator('.initial-start').waitFor();
        const before=await emptySnapshot(page);assert(before.initialStart&&!before.startSaving&&!before.initialSaveOpen);assert.match(before.coverage,/Orders not added/);
        await chooseOrders(page,idOnly,ID_ONLY_NAME,record);
        await page.waitForFunction(message=>document.querySelector('#import-status')?.textContent.includes(message),EXPECTED_ID_ONLY_MESSAGE,{timeout:40000});await normalProgress(page);
        assert.equal(await plain(page.locator('#import-status')),EXPECTED_ID_ONLY_MESSAGE,'Valid ID-only report needs precise Summary guidance');assert(!/isn['’]t an Order Listing/.test(await plain(page.locator('#import-status'))),'ID-only report is not the wrong report family');
        assert.deepEqual(await emptySnapshot(page),before,'A rejected ID-only file must not change the original empty app state');record.idOnlyGuidanceVerified=true;record.idOnlyImportAtomic=true;
        const firstWorkers=await page.evaluate(()=>window.__ordersPdfFixture.workers);assert.equal(firstWorkers.length,1);assert(firstWorkers[0].documentLoaded&&firstWorkers[0].terminated,'The ID-only negative case must use and dispose its real PDF worker');
        assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1),true);await picture(page,out,name+'-id-only',record);
        await page.locator('[data-action="close-import"]').click();await page.waitForFunction(()=>!document.querySelector('#add-reports-dialog')?.open);
        if(merged)assert.equal(typeof fixture.buildOrderListingMergedGeometryDocument,'function','The measured shared-text merge fixture is required');
        const full=pdf(merged?fixture.buildOrderListingMergedGeometryDocument():fixture.buildOrderListingGeometryDocument({variant}),merged?{sharedTextObject:true}:undefined);assert(Buffer.from(full).subarray(0,8).toString('ascii').startsWith('%PDF-'));
        await chooseOrders(page,full,FULL_NAME,record);
        await page.waitForFunction(()=>{const dialog=document.querySelector('#add-reports-dialog'),status=document.querySelector('#import-status');return !!document.querySelector('#initial-save-dialog')?.open&& !dialog?.open||!!dialog?.open&&!!status?.classList.contains('wine')&&!/^Reading/.test(status.textContent)&&!(/Saving|Reading/.test(document.querySelector('.save-status')?.textContent||''));},{},{timeout:40000});
        assert.equal(await page.locator('#initial-save-dialog').evaluate(element=>element.open),true,'Full authored Summary PDF must import through the actual app');await normalProgress(page);
        assert.match(await plain(page.locator('.coverage-line')),/Orders through [A-Z][a-z]{2} \d{1,2}/);assert.equal(await page.locator('.initial-start').count(),0);assert.equal(await page.locator('.actionbar [data-action="start-saving"]').count(),1);record.fullSummaryImported=true;record.ordersOnlyNonemptyUiVerified=true;record.printedOrdersCoverageVisible=true;
        if(report.testStorageVerificationRequested)await validateSavedTestStore(page,validateFile,record);else await page.locator('#initial-save-dialog [data-action="close-initial-save"]').click();
        await page.waitForFunction(()=>!document.querySelector('#initial-save-dialog')?.open);await normalProgress(page);record.workers=await page.evaluate(()=>window.__ordersPdfFixture.workers);
        assert.equal(record.workers.length,2,'Recognized Orders PDFs must not retry through a second text-reader worker');assert.equal(record.nativeWorkerEvents,2);assert(record.workers.every(worker=>worker.documentLoaded&&worker.terminated),'Every actual PDF worker must read its document and terminate');
        assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1),true,'Phone and desktop content must fit horizontally');record.noHorizontalOverflow=true;await picture(page,out,name+'-imported',record);
        assert.deepEqual(record.errors,[]);assert.deepEqual(record.csp,[]);assert.deepEqual(record.networkAttempts,[]);assert(!record.unexpectedDownload);assert.equal(record.realOrdersChooserActivations,2);record.passed=true;
      }catch(error){record.error=error.stack||error.message;}finally{await context.close();record.contextClosed=true;fs.writeFileSync(path.join(out,name+'.json'),JSON.stringify(record,null,2)+'\n',{flag:'wx'});}
    }
    report.passed=report.cases.length===2&&report.cases.every(record=>record.passed)&&!report.deadlineExceeded;
  }catch(error){report.error=error.stack||error.message;}finally{
    clearTimeout(deadline);if(browser)await browser.close();report.ownedBrowserClosed=!browser?.isConnected();report.noServerStarted=true;report.contexts=report.cases.length;report.actualPdfWorkers=report.cases.reduce((total,record)=>total+(record.workers?.length||0),0);report.finishedAtUtc=new Date().toISOString();
    fs.writeFileSync(path.join(out,'RESULT.json'),JSON.stringify(report,null,2)+'\n',{flag:'wx'});process.stdout.write(JSON.stringify(report,null,2)+'\n');
  }
  assert(report.passed,'Authored Orders PDF browser acceptance failed; inspect the preserved attempt');
}
main().catch(error=>{process.stderr.write(error.stack+'\n');process.exitCode=1;});
