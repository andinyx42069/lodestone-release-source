const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
module.exports=async function(browser,build){
  const data=structuredClone(require('./accuracy/dataset.cjs').file());
  data.repeatReviews={};
  const template=structuredClone(data.falls.find(f=>f.residentId==='test-resident-2'));data.falls=data.falls.filter(f=>f.residentId!=='test-resident-2');for(const [i,date] of ['2026-07-22','2026-08-02','2026-08-14','2026-10-04'].entries())data.falls.push({...structuredClone(template),recordId:'maple-grey-'+i,dateTime:date+'T12:00:00',dateRaw:(+date.slice(5,7))+'/'+(+date.slice(8,10))+'/26',timeRaw:'12:00 PM',tasks:[]});
  data.worksheet={'pattern:shift:Day shift':{found:'Day shift review for Lodestone Commons.',changed:'Review care-round coverage.',owner:'Reviewer',by:'Reviewer',at:'2026-11-06T12:00:00Z'}};
  const c=await browser.newContext({timezoneId:'America/New_York',viewport:{width:1333,height:745}}),origin='http://127.0.0.1:4303';
  try{
    await c.setOffline(true);await c.route(origin+'/**',r=>r.fulfill({contentType:'text/html',body:build.html}));
    await c.addInitScript(()=>{localStorage.setItem('ft_user','Reviewer');window.showOpenFilePicker=async()=>[window.__file];window.print=()=>{};});
    const p=await c.newPage(),errors=[];p.setDefaultTimeout(12000);p.on('pageerror',e=>errors.push(e.message));p.on('dialog',d=>d.accept('Reviewer'));
    await p.clock.setFixedTime(new Date('2026-11-07T17:00:00Z'));await p.goto(origin+'/app.html?b=community');
    await p.evaluate(async d=>{const root=await navigator.storage.getDirectory();window.__file=await root.getFileHandle('lodestone-commons-items-49-53.json',{create:true});const w=await __file.createWritable();await w.write(JSON.stringify(d));await w.close();},data);
    const nav=async name=>p.locator('.fms-side-nav [data-fms-page="'+name+'"]').click(),disk=()=>p.evaluate(async()=>await(await __file.getFile()).text());
    await nav('settings');await p.locator('#dfopen').click();await p.waitForFunction(()=>document.querySelector('#dftext').textContent.startsWith('Saving to'));await nav('dashboard');
    const before=await disk(),out=path.join(__dirname,'../test-results/items-49-53',build.relative.includes('DEVELOPMENT')?'development':'release');fs.mkdirSync(out,{recursive:true});
    const shot=async(name,locator)=>{await p.mouse.move(0,0);await locator.evaluate(e=>window.scrollBy(0,e.getBoundingClientRect().top-20));await p.evaluate(()=>new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(r))));await p.screenshot({path:path.join(out,name+'.png')});};
    assert.equal(await p.locator('#repeat-card-window .on').getAttribute('data-repeat-window'),'30');
    const counts=await p.locator('#repbody [data-count=repeat]').innerText();
    await p.locator('#rangeseg [data-r=all]').click();assert.equal(await p.locator('#repbody [data-count=repeat]').innerText(),counts,'Dashboard dates do not change current repeats');
    await p.locator('#repbody [data-flagged-list]').click();assert.deepEqual(await p.locator('#repbody .flag-head th').allTextContents(),['Resident','Flag','Reviewed','Latest fall','Falls since','']);await shot('dashboard-30-open',p.locator('#repcard'));
    await p.locator('#repeat-card-window [data-repeat-window="90"]').click();await shot('dashboard-90',p.locator('#repcard'));await p.locator('#repbody [data-flag-go-repeat]').click();
    assert.equal(await p.locator('#repeat-log-window .on').getAttribute('data-repeat-window'),'90');assert(await p.locator('#rangeseg').isHidden());assert(await p.locator('#monthsel').isHidden());assert.deepEqual(await p.locator('#resbody .flag-head th').allTextContents(),['Resident','Rule met','Reviewed','Latest fall','Falls since','']);
    const row=p.locator('#resbody tr[data-resident="Resident 2"]');await row.locator('td').first().click();assert.equal(await row.getAttribute('aria-expanded'),'true');assert.deepEqual(await row.evaluate(r=>{let a=[];for(let x=r.nextElementSibling;x&&!x.hasAttribute('data-resident');x=x.nextElementSibling)if(x.hasAttribute('data-fall-row'))a.push(x.dataset.flagFall);return a;}),['maple-grey-3','maple-grey-2','maple-grey-1','maple-grey-0']);
    await p.locator('#resident-search').fill('Resident 2 test-resident-2');await shot('tab-90-open',p.locator('#fms-incidents-pane .rescard'));await p.locator('#resident-search').fill('');
    await p.locator('#repeat-log-window [data-repeat-window="30"]').click();await shot('tab-30',p.locator('#fms-incidents-pane .rescard'));
    await p.locator('[data-fms-log-mode=incidents]').click();assert(await p.locator('#rangeseg').isVisible());assert(await p.locator('#monthsel').isVisible());await p.locator('#rangeseg [data-r=all]').click();await p.locator('[data-fms-log-mode=repeat]').click();assert.equal(await p.locator('#repeat-log-window .on').getAttribute('data-repeat-window'),'30');await shot('tab-after-all-dates-still-30',p.locator('#fms-incidents-pane .rescard'));
    await p.locator('[data-fms-log-mode=residents]').click();await p.locator('#monthsel').selectOption('m:2026-10');await p.locator('[data-fms-log-mode=repeat]').click();await p.locator('#repeat-log-window [data-repeat-window="90"]').click();await p.locator('[data-fms-log-mode=residents]').click();assert.equal(await p.locator('#monthsel').inputValue(),'m:2026-10','By resident dates remain selected');
    await nav('dashboard');assert.equal(await p.locator('#repeat-card-window .on').getAttribute('data-repeat-window'),'90','tab changes update card');assert.equal(await disk(),before,'window switches do not write resident files');
    await nav('settings');await p.locator('#dfopen').click();await nav('dashboard');assert.equal(await p.locator('#repeat-card-window .on').getAttribute('data-repeat-window'),'30','opening the same file resets to 30');
    await p.locator('[data-sec=bd] [data-sec-r=all]').click();await p.evaluate(()=>document.fonts.ready);
    for(const width of [1333,1100,900,768,390]){
      await p.setViewportSize({width,height:745});assert(await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1),'page fits '+width);
      const layout=await p.locator('.card:has(#bdscope)').evaluate(card=>{const cr=card.getBoundingClientRect(),els=[...card.querySelectorAll('.bd-title h2,#bdsel,.bd-controls button,.bd-controls select')];return els.map(e=>{const r=e.getBoundingClientRect();return {x:r.left,y:r.top,right:r.right,bottom:r.bottom,cardLeft:cr.left,cardRight:cr.right};});});
      assert(layout.every(e=>e.x>=e.cardLeft&&e.right<=e.cardRight+1),'header inside '+width);for(let i=0;i<layout.length;i++)for(let j=i+1;j<layout.length;j++){const a=layout[i],b=layout[j];assert(!(a.x<b.right-1&&a.right>b.x+1&&a.y<b.bottom-1&&a.bottom>b.y+1),'no header overlap '+width);}
      if(width===1333){const middle=await p.locator('.bd-title h2,#bdsel,.bd-controls').evaluateAll(es=>es.map(e=>{const r=e.getBoundingClientRect();return r.top+r.height/2;}));assert(Math.max(...middle)-Math.min(...middle)<5,'all header groups on one line at 1333');}
      if(width===1333||width===900)await shot('incidents-by-'+width,p.locator('.card:has(#bdscope)'));
    }
    await p.setViewportSize({width:1333,height:745});const sizes=[];for(const value of ['location','type']){await p.locator('#bdsel').selectOption(value);sizes.push(await p.locator('#bdsel').evaluate(e=>e.getBoundingClientRect().width));}assert(sizes[1]>sizes[0],'dimension select follows selected text');
    await p.locator('#rangeseg [data-r=all]').click();await p.locator('#boarddownload').click();await p.locator('#boardpdf').click();await p.emulateMedia({media:'print'});
    const note=p.locator('#qapi .pattern-notes-table .sub').first();assert(await note.isVisible());const style=await note.evaluate(e=>({size:parseFloat(getComputedStyle(e).fontSize),parentSize:parseFloat(getComputedStyle(e.parentElement).fontSize),color:getComputedStyle(e).color}));assert(style.size<=style.parentSize);assert.equal(style.color,'rgb(123, 132, 127)');await shot('qapi-pattern-notes',p.locator('#qapi h2').filter({hasText:'Pattern notes'}));
    assert.deepEqual(errors,[]);console.log('PASS: current shared 30/90 repeat window, global-date independence, file-open reset, no resident-file writes, selected-window falls and earlier counting stretches, no Falls columns, selected-text dropdown and one-line 1333 header, compact grey QAPI focus.');
  }finally{await c.close();}
};
if(require.main===module){const {chromium}=require('playwright'),build=require('./build-source.cjs');(async()=>{const browser=await chromium.launch({channel:process.platform==='win32'?'msedge':'chromium'});try{await module.exports(browser,build);}finally{await browser.close();}})().catch(e=>{console.error(e.stack);process.exitCode=1;});}
