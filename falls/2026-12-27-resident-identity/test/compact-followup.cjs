const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),vm=require('node:vm');
const {chromium}=require('playwright'),build=require('./build-source.cjs');
const html=fs.readFileSync(build.file,'utf8'),models={};vm.runInNewContext(build.scripts[0],models);
const base=JSON.parse(fs.readFileSync(path.join(__dirname,'fixtures/design/lodestone-commons-synthetic.json')));
base.liveSince='2026-10-01';base.followupSettings.rcaLocation='pcc';base.followupSettings.verificationNames=true;base.followupSettings.taskNames={post_fall_assessment:'Post-fall assessment completed',fall_risk:'Fall risk re-evaluation completed',careplan:'Care plan updated'};
const task=(key,label,extra={})=>({taskId:key,key,label,status:'open',due:'2026-11-01T17:00:00Z',confirmedBy:null,confirmedAt:null,...extra});
base.falls=base.falls.slice(0,2).map((f,i)=>({...f,recordId:'compact-'+i,resident:'Resident '+(i+1),residentId:'synthetic-'+i,dateTime:'2026-11-01T09:00:00',typeCode:'witnessed_fall',context:false,narrative:{desc:'Synthetic fall description',action:'Assisted to chair'},tasks:[]}));
for(const f of base.falls){f.tasks=models.NeuroTasks.initial(f,'silent',72,false).concat(f===base.falls[0]?[task('transfer_assessment','Lift and transfer assessment done')]:[],[
 task('md_notified','Physician/practitioner notified'),task('careplan','Care plan updated'),task('post_fall_assessment','Post-fall assessment completed',{status:'confirmed',confirmedBy:'Reviewer',confirmedAt:'2026-11-01T12:00:00Z'}),task('fall_risk','Fall risk re-evaluation completed'),
 ...Array.from({length:9},(_,i)=>task('followup_72h','Post-fall assessment - check '+(i+1)+' of 9',{taskId:'slot'+(i+1),slot:i+1})),models.FallsReview.initial(f),task('rca','RCA completed in PCC')]);}
Object.assign(base.falls[1].tasks.find(t=>t.taskId==='slot9'),{status:'not_required',confirmedBy:'Reviewer',confirmedAt:'2026-11-01T12:00:00Z'});
const legacy=base.falls[1].tasks.find(t=>t.key==='falls_review');Object.assign(legacy,{status:'confirmed',reviewAnswer:'change',confirmedBy:'Reviewer',confirmedAt:'2026-11-01T15:00:00Z'});
models.FollowupModel.manual(base,base.falls[0],{name:'Building review',instructions:'Synthetic <img src=x onerror=alert(1)> instruction',due:'2026-11-03T12:00:00Z'},'synthetic_manual','Reviewer','2026-11-01T12:00:00Z');
models.FollowupModel.manual(base,base.falls[1],{name:'Building transfer review',due:'2026-11-03T12:00:00Z'},'transfer_assessment','Reviewer','2026-11-01T12:00:00Z');
const renamed=JSON.parse(JSON.stringify(base));renamed.followupSettings.taskNames.careplan='Building care plan review';assert.equal(models.FollowupModel.label(renamed,{key:'careplan',label:'Care plan updated'}),'Building care plan review');
models.FallsReview.plan(base.falls[0],'Fictional historical pending detail.',models.FallsReview.reasons[0],'Reviewer','2026-11-01T14:00:00Z');
const copy=x=>JSON.parse(JSON.stringify(x)),f=copy(base.falls[0]),review=f.tasks.find(t=>t.key==='falls_review'),at='2026-11-02T16:00:00Z';
models.FallsReview.plan(f,'New intervention',models.FallsReview.reasons[0],'Reviewer',at);
assert.equal(review.status,'open');assert.equal(review.confirmedBy,null);assert.equal(f.fallsReviewHistory,undefined);
models.FallsSecurity.store({...copy(base),falls:[copy(f)]});
for(const mutate of [p=>p.changedTo='',p=>p.changedTo={},p=>p.changedTo='x'.repeat(4001),p=>p.reason='other',p=>p.by='',p=>p.at='bad']){const bad=copy(f);mutate(bad.tasks.find(t=>t.key==='falls_review').reviewPending);assert.throws(()=>models.FallsSecurity.store({...copy(base),falls:[bad]}));}
const before=JSON.stringify(f);assert.throws(()=>models.FallsReview.plan(f,'',models.FallsReview.reasons[0],'Reviewer',at));assert.equal(JSON.stringify(f),before,'invalid plan is atomic');
models.FallsReview.answer(f,'change','New intervention',models.FallsReview.reasons[0],'Reviewer',at,'Day');
assert.equal(review.status,'confirmed');assert.equal(review.reviewPending,undefined);assert.equal(review.reviewUpdatedVerified,true);assert.equal(f.fallsReviewHistory.length,1);models.FallsReview.validate(f);

(async()=>{
 const browser=await chromium.launch({channel:process.env.FALLS_TEST_BROWSER||(process.platform==='win32'?'msedge':'chromium')});
 try{
  const origin='http://127.0.0.1:4199',c=await browser.newContext({timezoneId:'America/New_York',viewport:{width:1333,height:745}});await c.setOffline(true);
  await c.route(origin+'/**',r=>r.fulfill({contentType:'text/html',body:html}));
  await c.addInitScript(()=>{window.showOpenFilePicker=async()=>[window.__file];const create=URL.createObjectURL;URL.createObjectURL=function(b){if(/spreadsheet|octet-stream/.test(b.type))window.__xlsx=b.arrayBuffer();return create.call(URL,b);};});
  let declineDialog=false;const p=await c.newPage(),errors=[],requests=[];p.setDefaultTimeout(10000);p.on('pageerror',e=>errors.push(e.message));p.on('dialog',d=>declineDialog?d.dismiss():d.accept('Reviewer'));
  p.on('request',r=>{if(/^https?:/.test(r.url())&&!r.url().startsWith(origin+'/'))requests.push(r.url());});
  await p.clock.setFixedTime(new Date(at));await p.goto(origin+'/app.html?b=community');
  await p.evaluate(async data=>{const root=await navigator.storage.getDirectory();window.__file=await root.getFileHandle('lodestone-commons-compact.json',{create:true});const w=await __file.createWritable();await w.write(JSON.stringify(data));await w.close();},base);
  const nav=async name=>p.locator(`[data-fms-page="${name}"]`).filter({visible:true}).first().click();
  await nav('settings');await p.locator('#dfopen').click();await p.waitForFunction(()=>document.querySelector('#dftext').textContent.startsWith('Saving to'));
  const disk=()=>p.evaluate(async()=>{const root=await navigator.storage.getDirectory(),h=await root.getFileHandle('lodestone-commons-compact.json');return JSON.parse(await(await h.getFile()).text());});
  const saved=async()=>{await p.waitForFunction(()=>!document.querySelector('#dftext').classList.contains('dirty'));await require('./followup-disclosures.cjs')(p.locator('.fall-drop:visible'));};
  const open=async i=>{await nav('incident-log');await (await require('./layout-navigation.cjs').onPage(p,'timeframe')).locator('#rangeseg [data-r=all]').click();if(!await p.locator(`.fall-drop[data-record-id="compact-${i}"]`).count())await p.locator('#logbody .lrow').filter({hasText:'Resident '+(i+1)}).click();await p.locator(`.fall-drop[data-record-id="compact-${i}"] [data-incident-tab=followup]`).click();await require('./followup-disclosures.cjs')(panel(i));};
  const panel=i=>p.locator(`.fall-drop[data-record-id="compact-${i}"]`);
  await open(0);assert.equal(await panel(0).locator('.bt-neuro-question .tl').innerText(),'Neuro checks needed?');
  for(const [key,label] of Object.entries({fall_risk:'Fall risk evaluation done',transfer_assessment:'Lift and transfer assessment done',careplan:'Care plan reviewed and updated'}))assert.equal(await panel(0).locator('[data-task-row="'+key+'"] .tl').innerText(),(key==='post_fall_assessment'?'✓ ':'')+label);
  const viewed=await disk();assert.deepEqual(viewed.followupSettings.taskNames,base.followupSettings.taskNames,'viewing updated labels leaves saved aliases intact');assert.equal(viewed.falls[0].tasks.some(t=>t.key==='transfer_assessment'),true,'earlier issued transfer tasks remain available');
  assert.equal(viewed.falls[0].tasks.find(t=>t.key==='post_fall_assessment').confirmedAt,'2026-11-01T12:00:00Z');
  await panel(0).locator('[data-act=confirm][data-task=transfer_assessment]').click();await saved();
  const transfer=(await disk()).falls[0].tasks.filter(t=>t.key==='transfer_assessment');assert.equal(transfer.length,1);assert.equal(transfer[0].status,'confirmed');assert.equal(transfer[0].confirmedBy,'Reviewer');
  assert.equal(await panel(0).locator('[data-act=not_required][data-task=fall_risk]').count(),0);await panel(0).locator('[data-act=not_required][data-task=synthetic_manual]').click();await saved();assert.equal((await disk()).falls[0].tasks.find(t=>t.taskId==='synthetic_manual').status,'not_required');assert.equal(await panel(0).locator('[data-task-row=synthetic_manual] .tl').innerText(),'Building review');assert.equal(await panel(0).locator('[data-task-row=synthetic_manual] .verified-stamp').innerText(),'Not required by Reviewer · Nov 2, 11:00 AM');assert.equal(await panel(0).locator('[data-task-row=synthetic_manual]').getAttribute('data-followup-verified-row'),'');assert.equal(await panel(0).locator('[data-task-row=synthetic_manual] .followup-checkmark').textContent(),'✓ ');assert.equal(await panel(0).locator('[data-act=unconfirm][data-task=synthetic_manual]').innerText(),'Undo');await panel(0).locator('[data-act=unconfirm][data-task=synthetic_manual]').click();await saved();assert.equal((await disk()).falls[0].tasks.find(t=>t.taskId==='synthetic_manual').status,'open');

  assert.equal(await panel(0).locator('[data-task-row=md_notified] [data-act=confirm]').innerText(),'Done');
  assert.equal(await panel(0).locator('.followup-verification-note').count(),0);assert.match(await panel(0).locator('.followup-count').filter({visible:true}).getAttribute('title'),/Verify only after checking PCC/);
  const geometry=await panel(0).locator('[data-task-row=md_notified]').evaluate(e=>{const a=e.querySelector('.ti').getBoundingClientRect(),b=e.querySelector('.task-result').getBoundingClientRect();return {sameRow:Math.max(a.top,b.top)<Math.min(a.bottom,b.bottom),size:getComputedStyle(e.querySelector('.tl')).fontSize};});
  assert(geometry.sameRow,'label and verification stay in the same row');assert(parseFloat(geometry.size)>=12,'compact text stays readable');
  assert(await panel(0).locator('.mini-follow .task-name').evaluateAll(es=>es.every(e=>{const r=document.createRange();r.selectNodeContents(e);const boxes=Array.from(r.getClientRects()).filter(x=>x.width);return boxes.every(b=>Math.abs(b.top-boxes[0].top)<2)&&r.getBoundingClientRect().width<=e.closest('.ti').getBoundingClientRect().width+1;})),'every name fits one line without truncation at 1333 by 745');
  if(process.env.FALLS_PREVIEW_DIR)await panel(0).screenshot({path:path.join(process.env.FALLS_PREVIEW_DIR,'compact-followup-initial.png')});
  const due=panel(0).locator('[data-task-row=md_notified] .task-due');assert.equal(await due.innerText(),'-');assert.equal(await due.getAttribute('datetime'),null);assert(await due.evaluate(e=>e.classList.contains('none')));const storedMdDue=(await disk()).falls[0].tasks.find(t=>t.key==='md_notified');assert.equal(storedMdDue.due,base.falls[0].tasks.find(t=>t.key==='md_notified').due);assert.equal(vm.runInNewContext(build.fn('taskHasDeadline')+';taskHasDeadline(task)',{task:storedMdDue}),false);
  assert.equal(await panel(0).locator('[data-task-row=synthetic_manual] img').count(),0,'instructions are escaped');
  assert.match(await panel(0).locator('[data-task-row=synthetic_manual] .task-name').getAttribute('title'),/<img/);
  await panel(0).locator('[data-act=neuro_yes]').click();await saved();
  assert(await panel(0).locator('[data-task-row=neuro_sheet] [data-act=confirm]').isVisible());
  const order=Array.from(models.FollowupModel.order((await disk()).falls[0].tasks),t=>t.key);assert.equal(order.indexOf('neuro_sheet'),order.indexOf('neuro_review')+1);assert(await panel(0).locator('[data-task-row=neuro_review]').evaluate(e=>e.hasAttribute('data-followup-verified-row')&&!!e.closest('details[data-followup-verified]')),'the answered neuro question is in Verified');assert(await panel(0).locator('[data-task-row=neuro_sheet]').evaluate(e=>!e.hasAttribute('data-followup-verified-row')&&!e.closest('details[data-followup-verified]')),'the unverified neuro sheet stays in unfinished follow-up');
  assert.equal((await disk()).falls[0].tasks.find(t=>t.key==='neuro_sheet').status,'open','Yes does not verify completion');
  await panel(0).locator('[data-task-row=neuro_sheet] [data-act=confirm]').click();await saved();
  assert.match(await panel(0).locator('[data-task-row=neuro_sheet] .verified-stamp').getAttribute('title'),/Verified by Reviewer/);
  const checks=()=>panel(0).locator('.followup-checks'),slot=n=>checks().locator('input[data-task=slot'+n+']');
  assert.equal(await checks().locator('input[type=checkbox]').count(),10,'all nine assessment controls exist inside the schedule disclosure');
  assert.deepEqual(await checks().locator('.assessment-number').allTextContents(),['Fall',...Array.from({length:9},(_,i)=>String(i+1))]);
  await checks().locator('[data-followup-assessment-toggle]').click();await slot(1).click();await saved();assert(await slot(1).isChecked());
  assert(await slot(1).evaluate(el=>el.closest('label').classList.contains('is-done')),'a completed assessment has a checkmark and filled tile');
  assert.match(await slot(1).getAttribute('aria-label'),/Verified by Reviewer on/);assert.match(await checks().locator('.assessment-count').innerText(),/2\/10/);
  assert.equal((await disk()).falls[0].tasks.find(t=>t.taskId==='slot1').confirmedBy,'Reviewer');
  await slot(2).focus();await p.keyboard.press('Space');await p.waitForFunction(()=>!document.querySelector('#dftext').classList.contains('dirty'));assert(await slot(2).isChecked(),'Space checks an assessment');assert(await slot(2).evaluate(el=>el===document.activeElement),'focus survives the update');
  declineDialog=true;await slot(1).click();declineDialog=false;assert(await slot(1).isChecked(),'cancelling Undo restores the checked control');
  await slot(1).click();await saved();assert.equal(await slot(1).isChecked(),false);assert.equal((await disk()).falls[0].tasks.find(t=>t.taskId==='slot1').status,'open');
  assert((await disk()).audit.some(a=>a.action==='task_unconfirmed'&&a.taskId==='slot1'&&a.extra.priorBy==='Reviewer'),'Undo retains the original confirmation in the audit');
  await slot(1).click();await saved();assert.match(await checks().locator('.assessment-count').innerText(),/3\/10/);
  await panel(0).locator('[data-act=review_open_change]').click();const change=()=>panel(0).locator('.review-change-form');
  await change().locator('[data-review-new]').fill('Updated synthetic intervention');await change().locator('[data-review-reason]').selectOption(models.FallsReview.reasons[0]);
  await change().locator('[data-act=review_plan]').click();await saved();
  let record=(await disk()).falls[0],pending=record.tasks.find(t=>t.key==='falls_review');assert.equal(pending.status,'open');assert.equal(pending.confirmedAt,null);assert.equal(record.fallsReviewHistory,undefined);assert.equal(pending.reviewPending.changedTo,'Updated synthetic intervention');
  await nav('dashboard');await (await require('./layout-navigation.cjs').onPage(p,'dashboard')).locator('#boarddownload').click();await (await require('./layout-navigation.cjs').onPage(p,'dashboard')).locator('#boardxlsx').click();await p.waitForFunction(()=>!!window.__xlsx);
  const exported=await p.evaluate(async()=>{const wb=XLSX.read(new Uint8Array(await __xlsx),{type:'array'});return wb.SheetNames.map(n=>XLSX.utils.sheet_to_json(wb.Sheets[n],{header:1}));});
  assert(JSON.stringify(exported[1]).includes('Interventions appropriate?'),'unfinished intervention review remains in Open items');assert(JSON.stringify(exported[2]).includes('Updated synthetic intervention'),'Falls uses the existing active-intervention view');
  await p.reload();await p.waitForFunction(()=>document.querySelector('#dftext').textContent.startsWith('Saving to'));await open(0);await checks().locator('[data-followup-assessment-toggle]').click();
  assert.equal((await disk()).falls[0].tasks.filter(t=>t.key==='transfer_assessment').length,1,'reopening retains the transfer confirmation without duplication');
  assert(await slot(1).isChecked());assert(await slot(2).isChecked());assert.match(await checks().locator('.assessment-count').innerText(),/3\/10/,'numbered completion survives saving and reload');
  assert(await change().isHidden());assert.equal(await change().locator('[data-review-new]').inputValue(),'Updated synthetic intervention');assert.match(await panel(0).locator('[data-falls-review] .review-pending-detail').innerText(),/Updated synthetic intervention/);
  await panel(0).locator('[data-falls-review] [data-act=review_change]').click();await saved();record=(await disk()).falls[0];
  assert.equal(record.tasks.find(t=>t.key==='falls_review').reviewAnswer,'change');assert.equal(record.tasks.find(t=>t.key==='falls_review').reviewPending,undefined);assert.equal(record.fallsReviewHistory.length,1);
  assert.match(await panel(0).locator('[data-falls-review] .verified-stamp').getAttribute('title'),/Updated and verified/);
  await panel(0).locator('[data-falls-review] [data-act=unconfirm]').click();await saved();assert(await panel(0).locator('[data-act=review_change]').isVisible());assert.equal(await panel(0).locator('[data-act=review_open_change]').innerText(),'Edit');assert.equal((await disk()).falls[0].tasks.find(t=>t.key==='falls_review').reviewPending.changedTo,'Updated synthetic intervention');
  await panel(0).locator('[data-act=review_change]').click();await saved();record=(await disk()).falls[0];assert.equal(record.fallsReviewHistory.length,2);assert.equal(record.fallsReviewHistory[0].changedTo,'Updated synthetic intervention');
  assert(record.tasks.find(t=>t.key==='neuro_sheet').confirmedBy==='Reviewer','unrelated completion is preserved');
  await open(1);assert.equal(await panel(1).locator('[data-task-row=transfer_assessment]').count(),1,'a legacy identifier collision never produces ambiguous verification buttons');assert.equal(await panel(1).locator('[data-task-row=transfer_assessment] .tl').innerText(),'Building transfer review');await panel(1).locator('[data-act=neuro_no]').click();await saved();assert.equal(await panel(1).locator('[data-task-row=neuro_sheet]').count(),0);
  assert.match(await panel(1).locator('.bt-neuro-question .verified-stamp').getAttribute('title'),/^No by Reviewer/);
  await panel(1).locator('.followup-checks [data-followup-assessment-toggle]').click();assert.match(await panel(1).locator('.assessment-count').innerText(),/1\/10 · 1 N\/A/);assert.equal(await panel(1).locator('input[data-task=slot9]').count(),0);assert.match(await panel(1).locator('.assessment-check.is-exempt').innerText(),/9\s*N\/A/,'legacy not-required records are not presented as completed assessments');
  for(const width of [1333,768,390]){await p.setViewportSize({width,height:1000});assert(await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1),'no horizontal overflow at '+width);if(width===390){const labelWidth=await panel(1).locator('[data-falls-review] .ti').evaluate(e=>e.getBoundingClientRect().width/e.closest('.taskline').getBoundingClientRect().width);assert(labelWidth>.8,'completed task names retain their width on phones');}}
  await open(0);if(await checks().getAttribute('open')===null)await checks().locator('[data-followup-assessment-toggle]').click();for(const width of [1333,390]){await p.setViewportSize({width,height:1000});const tops=await checks().locator('.assessment-check').evaluateAll(es=>es.map(e=>e.getBoundingClientRect().top));assert((width<700||tops.every(y=>Math.abs(y-tops[0])<1)),'all numbered assessments stay on one line at '+width);assert(await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1));}await slot(9).scrollIntoViewIfNeeded();assert(await slot(9).isVisible(),'the last assessment remains reachable on a phone');
  await slot(9).click();await saved();assert(await slot(9).isChecked());
  assert(await slot(9).evaluate(el=>{const a=el.getBoundingClientRect(),b=el.closest('.assessment-strip').getBoundingClientRect();return a.left>=b.left&&a.right<=b.right;}),'the checked item stays visible after a phone update');
  if(process.env.FALLS_PREVIEW_DIR){await p.setViewportSize({width:1280,height:1000});await open(0);await panel(0).screenshot({path:path.join(process.env.FALLS_PREVIEW_DIR,'compact-followup-desktop.png')});await p.setViewportSize({width:390,height:1000});await panel(0).screenshot({path:path.join(process.env.FALLS_PREVIEW_DIR,'compact-followup-phone.png')});}
  for(let n=3;n<=8;n++){await slot(n).click();await saved();}assert.match(await panel(0).locator('[data-assessment-complete]').innerText(),/10\/10/);assert(await panel(0).locator('[data-assessment-complete] .undo').isVisible());
  assert.equal((await disk()).falls[0].tasks.filter(t=>t.key==='followup_72h'&&t.status==='confirmed').length,9,'all nine completions are saved separately');
  if(/DEVELOPMENT/.test(build.relative)){
    const actualBefore=await disk();await nav('settings');await p.locator('#fms-test-asof').fill('2026-11-01');await p.locator('#fms-test-form [type=submit]').click();await open(0);
    assert(await panel(0).locator('[data-act=confirm][data-task=md_notified]').isVisible(),'practice mode exposes the normal completion controls');
    await panel(0).locator('[data-act=confirm][data-task=md_notified]').click();await p.waitForFunction(()=>document.querySelector('.fall-drop[data-record-id="compact-0"] [data-task-row=md_notified]')?.hasAttribute('data-followup-verified-row'));await require('./followup-disclosures.cjs')(panel(0));assert.match(await panel(0).locator('[data-task-row=md_notified]').innerText(),/✓ Physician/);
    assert.deepEqual(await disk(),actualBefore,'viewing preview leaves the saved record intact');
    await p.locator('#fms-test-banner [data-fms-test-reset]').click();assert.equal(await p.locator('body').getAttribute('data-fms-test'),'false');
    const live=p.locator('#logbody [data-record-id="compact-0"]');assert(await live.locator('[data-act=confirm][data-task=md_notified]').isVisible(),'returning to today opens this active fall with real completion controls');
    await live.locator('[data-act=confirm][data-task=md_notified]').click();await saved();assert.equal((await disk()).falls[0].tasks.find(t=>t.key==='md_notified').confirmedBy,'Reviewer');
  }
  assert.deepEqual(errors,[]);assert.deepEqual(requests,[]);await c.close();
  console.log('PASS: numbered assessment checkboxes, checked styling/counts, keyboard/focus, cancelled and recorded Undo, saved completion/reload, legacy N/A, one-line phone scrolling, compact task rows/dates, escaped expandable instructions, neuro Yes/No and adjacent completion, pending intervention persistence without completion, Verify updated/Undo/history, native saving/reload and responsive offline layout.');
 }finally{await browser.close();}
})().catch(e=>{console.error(e.stack);process.exitCode=1;});
