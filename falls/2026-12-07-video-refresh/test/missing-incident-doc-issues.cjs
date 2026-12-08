'use strict';
const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
const {chromium}=require('playwright'),build=require('./build-source.cjs'),helper=require('./missing-incident-doc-issues-helper.cjs');
const evidence=process.env.FALLS_DOC_EVIDENCE?path.resolve(process.env.FALLS_DOC_EVIDENCE):null;
(async()=>{
 const browser=await chromium.launch({channel:process.env.FALLS_TEST_BROWSER||(process.platform==='win32'?'msedge':'chromium'),chromiumSandbox:true});
 const errors=[],external=[],results=[];let fixture;
 const context=async()=>{const ctx=await browser.newContext({timezoneId:'America/New_York',viewport:{width:1333,height:745},hasTouch:true,serviceWorkers:'block'});await ctx.setOffline(true);await ctx.route('**/*',route=>{const r=route.request(),u=new URL(r.url());if(u.origin!=='http://127.0.0.1:4361'||!['GET','HEAD'].includes(r.method())){external.push(r.url());return route.abort();}return route.fulfill({contentType:'text/html',body:build.html});});const page=await ctx.newPage();page.setDefaultTimeout(15000);page.on('pageerror',e=>errors.push(e.message));await helper.install(page);await page.goto('http://127.0.0.1:4361/app.html?b=community');return {ctx,page};};
 try{
  let {ctx,page}=await context();fixture=await helper.createFixture(page);
  if(evidence){fs.mkdirSync(evidence,{recursive:true});for(const [name,body]of [['test-first-export.pdf',helper.pdf(false)],['test-later-export.pdf',helper.pdf(true)],['test-after-first.json',JSON.stringify(fixture.first,null,2)],['test-after-missing.json',JSON.stringify(fixture.data,null,2)]])fs.writeFileSync(path.join(evidence,name),body);}
  if(process.env.FALLS_DOC_BASELINE_ONLY==='1'){
   for(const mode of ['expanded','full']){const host=await helper.panel(page,fixture.data,mode);assert(await host.locator('[data-incident-tab=docs]').isDisabled());assert.equal(await host.locator('[data-act=void],[data-act=keepvalid]').count(),0);results.push({mode,baselineReproduced:true,missingIncidentSaved:true,ordinaryCardCount:0,docsDisabled:true,resolutionButtonsMounted:0});}
  }else{
   await ctx.close();
   for(const mode of ['expanded','full'])for(const action of ['void','keepvalid']){
    ({ctx,page}=await context());const width=action==='void'?1333:390;
    const result=await helper.exercise(page,fixture.data,{mode,action,width,screenshotPath:evidence?path.join(evidence,mode+'-'+width+'.png'):undefined});results.push({mode,action,width,checks:result.checks});await ctx.close();
   }
   ({ctx,page}=await context());await helper.writeOpen(page,fixture.data);
   for(const mode of ['expanded','full']){const locked=await ctx.newPage();locked.setDefaultTimeout(15000);locked.on('pageerror',e=>errors.push(e.message));await helper.install(locked);await locked.goto('http://127.0.0.1:4361/app.html?b=community');results.push({mode:'readonly-'+mode,...(await helper.exercise(locked,fixture.data,{mode,width:mode==='full'?390:1333,readOnly:true,write:false}))});await locked.close();}await ctx.close();
   ({ctx,page}=await context());const other=structuredClone(fixture.data);other.falls.find(f=>f.residentId===helper.TARGET).narrative.action='';other.falls.find(f=>f.residentId===helper.TARGET).dq=['DQ4_no_action'];await helper.writeOpen(page,other);const host=await helper.panel(page,other,'expanded');assert.equal(await host.locator('[data-incident-tab=docs]').innerText(),'Doc issues · 2');await host.locator('[data-incident-tab=docs]').click();assert.equal(await host.locator('.disc-card').count(),1);results.push({mode:'missing-plus-ordinary',checks:['Missing prompt and ordinary discrepancy each count once']});await ctx.close();
  }
  assert.deepEqual(errors,[]);assert.deepEqual(external,[]);const record={passed:true,build:build.relative,baselineOnly:process.env.FALLS_DOC_BASELINE_ONLY==='1',realPdfImport:true,realNativeSavedFile:true,results,checks:results.reduce((n,r)=>n+(r.checks?.length||0),0),pageErrors:errors,externalRequests:external};if(evidence)fs.writeFileSync(path.join(evidence,'RESULT.json'),JSON.stringify(record,null,2)+'\n');console.log(JSON.stringify(record));
 }finally{await browser.close();}
})().catch(e=>{console.error(e.stack);process.exitCode=1;});
