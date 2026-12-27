'use strict';
// Reads the selected built application. Only generic synthetic records are used.
const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),vm=require('node:vm');
const app=process.env.FALLS_TEST_APP?path.resolve(process.env.FALLS_TEST_APP):path.resolve(__dirname,'..');
const build=require(path.join(app,'test/build-source.cjs'));
const models={};vm.runInNewContext(build.scripts[0],models);
const clone=x=>JSON.parse(JSON.stringify(x)),reason=models.FallsReview.reasons[0];
const at='2026-11-18T15:00:00Z',later='2026-11-18T16:00:00Z';
let passed=0;
function check(name,run){if(process.env.FALLS_TEST_SKIP_MODELS==='1')return;run();passed++;console.log('PASS: '+name);}
function fall(id='synthetic-review-1'){
 const f={recordId:id,resident:'Resident 1',residentId:'synthetic-resident-1',dateTime:'2026-11-15T09:00:00',dateRaw:'11/15/26',timeRaw:'9:00 AM',typeCode:'witnessed_fall',section:'Witnessed Fall',unit:'Unit A',roomCode:'Room 1',location:'Hallway',context:false,injuryNoted:['No injury'],sentToHosp:false,narrative:{desc:'Fictional Lodestone Commons incident.',action:'Fictional immediate response: assisted to chair.',env:'None',phys:'None',sit:'None'},tasks:[],interventions:[]};
 f.tasks=[models.FallsReview.initial(f),...['careplan','kardex'].map(key=>({taskId:key,key,label:key==='careplan'?'Care plan reviewed and updated':'Kardex reviewed and updated',status:'open',due:'2026-11-15T09:00:00',confirmedBy:null,confirmedAt:null}))];
 return f;
}
const review=f=>f.tasks.find(t=>t.key==='falls_review');
function file(falls){
 const data=JSON.parse(fs.readFileSync(path.join(app,'test/fixtures/design/lodestone-commons-synthetic.json'),'utf8'));
 Object.assign(data,{format:'lodestone.falls',version:1,building:'community',tracking:'on',liveSince:'2026-11-01T00:00:00',falls:clone(falls),audit:[],excelData:{},worksheet:{},repeatReviews:{}});
 return data;
}
check('No accepts a reason without forcing intervention prose',()=>{
 const f=fall();
 assert.doesNotThrow(()=>models.FallsReview.answer(f,'not_fit','',reason,'Reviewer',at,'Unit A shift'),'No with a short reason must save without writing an intervention');
 assert.equal(review(f).status,'confirmed');assert.equal(review(f).reviewAnswer,'not_fit');
 assert.equal(f.fallsReviewHistory.length,1);assert.equal(f.fallsReviewHistory[0].reason,reason);assert.equal(f.fallsReviewHistory[0].changedTo,'');
 assert.notEqual(f.fallsReviewHistory[0].updatedVerified,true);assert.notEqual(review(f).reviewUpdatedVerified,true);
 for(const key of ['careplan','kardex'])assert.equal(f.tasks.find(t=>t.key===key).status,'open','a review decision does not complete '+key);
});
check('No still rejects missing or unrecognized reasons without mutating the review',()=>{
 for(const r of ['', 'Not a supported reason']){const f=fall(),before=JSON.stringify(f);assert.throws(()=>models.FallsReview.answer(f,'not_fit','',r,'Reviewer',at,'Unit A shift'));assert.equal(JSON.stringify(f),before);}
});
check('Yes needs no intervention prose and creates no new intervention entry',()=>{
 const f=fall();models.FallsReview.answer(f,'fits','','','Reviewer',at,'Unit A shift');assert.equal(review(f).status,'confirmed');assert.equal(f.fallsReviewHistory[0].answer,'fits');
 assert.equal(models.FallInterventions.active(f).filter(x=>x.source!=='pcc').length,0);
});
check('A reason-only No round-trips through the actual saved-data validator',()=>{
 const f=fall();models.FallsReview.answer(f,'not_fit','',reason,'Reviewer',at,'Unit A shift');const data=file([f]),before=JSON.stringify(data);
 models.FallsSecurity.store(data);assert.equal(JSON.stringify(data),before);const reopened=JSON.parse(JSON.stringify(data));models.FallsSecurity.store(reopened);
 assert.deepEqual(reopened.falls[0].fallsReviewHistory,data.falls[0].fallsReviewHistory);assert.equal(review(reopened.falls[0]).reviewAnswer,'not_fit');
 assert.equal(models.FallsReview.changes(reopened.falls,true).length,0,'a reason-only No is not an implemented intervention change');
 assert.equal(models.FallInterventions.active(reopened.falls[0]).length,1,'only imported immediate action is present');
});
check('Cannot determine is retained separately, stays open and resolves without deleting history',()=>{
 const f=fall();models.FallsReview.answer(f,'undetermined','','','Reviewer',at,'Unit A shift');assert.equal(review(f).status,'open');assert(review(f).reviewUndetermined);
 assert.equal(models.FallsReview.undetermined([f]).length,1);assert.equal(models.FallsReview.reviews([f],true).length,0);assert.equal(models.FallsReview.changes([f],true).length,0);
 models.FallsSecurity.store(file([f]));models.FallsReview.answer(f,'fits','','','Reviewer',later,'Unit A shift');
 assert.equal(review(f).status,'confirmed');assert.equal(review(f).reviewUndetermined,undefined);assert.equal(models.FallsReview.undetermined([f]).length,0);
 assert.deepEqual(clone(f.fallsReviewHistory.map(x=>x.answer)),['undetermined','fits']);
});
check('A later No also resolves uncertainty without losing the earlier decision',()=>{
 const f=fall();models.FallsReview.answer(f,'undetermined','','','Reviewer',at,'Unit A shift');
 models.FallsReview.answer(f,'not_fit','','Other','Reviewer',later,'Unit A shift');
 assert.equal(models.FallsReview.undetermined([f]).length,0);assert.equal(review(f).reviewAnswer,'not_fit');assert.equal(review(f).reviewUndetermined,undefined);
 assert.deepEqual(clone(f.fallsReviewHistory.map(x=>x.answer)),['undetermined','not_fit']);assert.equal(models.FallsReview.reviews([f],true).length,1);assert.equal(models.FallsReview.changes([f],true).length,0);
});
check('Undoing a Yes or No resolution restores the prior unresolved marker and preserves history',()=>{
 for(const answer of ['fits','not_fit']){
  const f=fall();models.FallsReview.answer(f,'undetermined','','','Reviewer',at,'Unit A shift');models.FallsReview.answer(f,answer,'',answer==='not_fit'?reason:'','Reviewer',later,'Unit A shift');
  const prior=clone(f.fallsReviewHistory);models.FallsReview.undo(f,'Reviewer','2026-11-18T17:00:00Z');
  assert.equal(review(f).status,'open');assert.equal(review(f).reviewAnswer,undefined);assert.deepEqual(clone(review(f).reviewUndetermined),{by:'Reviewer',at});
  assert.equal(models.FallsReview.undetermined([f]).length,1);assert.equal(f.fallsReviewHistory.length,2);assert.deepEqual(clone(f.fallsReviewHistory[0]),prior[0]);
  const undone=clone(f.fallsReviewHistory[1]);assert.equal(undone.undoneBy,'Reviewer');assert.equal(undone.undoneAt,'2026-11-18T17:00:00Z');delete undone.undoneAt;delete undone.undoneBy;assert.deepEqual(undone,prior[1]);
  assert.equal(models.FallsReview.reviews([f],true).length,0,'an undone No resolution is not a current education finding');models.FallsSecurity.store(file([f]));
 }
});
check('Three No reasons still feed DON education while uncertainty does not inflate it',()=>{
 const no=Array.from({length:3},(_,i)=>{const f=fall('synthetic-no-'+i);models.FallsReview.answer(f,'not_fit','',reason,'Reviewer',at,'Unit A shift');return f;});
 const unknown=Array.from({length:3},(_,i)=>{const f=fall('synthetic-unknown-'+i);models.FallsReview.answer(f,'undetermined','','','Reviewer',at,'Unit A shift');return f;});
 const all=no.concat(unknown),group=models.FallsReview.education(all,true).find(x=>x.reason===reason);
 assert(group);assert.equal(group.count,3);assert.equal(models.FallsReview.reviews(all,true).length,3);assert.equal(models.FallsReview.undetermined(all).length,3);assert.equal(models.FallsReview.changes(all,true).length,0);
});
check('Optional review detail is one shared record and does not claim implementation',()=>{
 const f=fall(),detail='Fictional optional detail recorded once.';models.FallsReview.answer(f,'not_fit',detail,reason,'Reviewer',at,'Unit A shift');
 assert.equal(models.FallInterventions.active(f).filter(x=>x.text===detail).length,1);assert.equal(models.FallInterventions.recorded(f).filter(x=>x.text===detail).length,1);
 assert.equal(f.interventions.length,0,'do not copy the same review text into a second manual-entry array');assert.equal(models.FallsReview.changes([f],true).length,0);
 assert.equal(models.FallInterventions.recorded(f).find(x=>x.text===detail).source,'review');
 for(const key of ['careplan','kardex']){const t=f.tasks.find(t=>t.key===key);t.status='confirmed';t.confirmedBy='Reviewer';t.confirmedAt=later;}
 assert.equal(models.FallInterventions.recorded(f).filter(x=>x.text===detail).length,1,'separate care plan/Kardex confirmations cannot duplicate the shared text');
});
check('Undo and rereview preserve historical text while producing one current detail and education finding',()=>{
 const f=fall(),detail='Fictional rereview detail.';models.FallsReview.answer(f,'not_fit',detail,reason,'Reviewer',at,'Unit A shift');models.FallsReview.undo(f,'Reviewer',later);
 assert.equal(models.FallInterventions.active(f).filter(x=>x.text===detail).length,0);assert.equal(models.FallsReview.reviews([f],true).length,0);
 assert.equal(f.fallsReviewHistory[0].changedTo,detail);assert.equal(f.fallsReviewHistory[0].undoneAt,later);
 models.FallsReview.answer(f,'not_fit',detail,reason,'Reviewer','2026-11-18T17:00:00Z','Unit A shift');
 assert.equal(f.fallsReviewHistory.length,2);assert.equal(models.FallInterventions.active(f).filter(x=>x.text===detail).length,1);assert.equal(models.FallInterventions.recorded(f).filter(x=>x.text===detail).length,1);assert.equal(models.FallsReview.reviews([f],true).length,1);
 const others=[fall('synthetic-other-no-1'),fall('synthetic-other-no-2')];others.forEach(x=>models.FallsReview.answer(x,'not_fit','',reason,'Reviewer',at,'Unit A shift'));
 assert.equal(models.FallsReview.education([f,...others],true).find(x=>x.reason===reason).count,3);models.FallsSecurity.store(file([f]));
});
check('Historical confirmed changes and pending plans validate without rewriting their meaning',()=>{
 const confirmed=fall('synthetic-legacy-confirmed');models.FallsReview.answer(confirmed,'change','Fictional historical confirmed change.',reason,'Reviewer',at,'Unit A shift');
 const pending=fall('synthetic-legacy-pending');models.FallsReview.plan(pending,'Fictional historical pending plan.',reason,'Reviewer',at);
 const data=file([confirmed,pending]),before=JSON.stringify(data);models.FallsSecurity.store(data);assert.equal(JSON.stringify(data),before);
 assert.equal(data.falls[0].fallsReviewHistory[0].answer,'change');assert.equal(review(data.falls[0]).reviewUpdatedVerified,true);assert.equal(review(data.falls[1]).status,'open');assert(review(data.falls[1]).reviewPending);
 assert.equal(models.FallsReview.changes(data.falls,false).length,1);assert.equal(models.FallsReview.changes(data.falls,true).length,2);
 assert.equal(models.FallInterventions.recorded(data.falls[0]).filter(x=>x.text==='Fictional historical confirmed change.').length,1);
 assert.equal(models.FallInterventions.recorded(data.falls[1]).filter(x=>x.text==='Fictional historical pending plan.').length,1);
});
check('Malformed new decision fields remain rejected by saved-data validation',()=>{
 const good=fall();models.FallsReview.answer(good,'not_fit','',reason,'Reviewer',at,'Unit A shift');
 for(const mutate of [f=>f.fallsReviewHistory[0].reason='',f=>f.fallsReviewHistory[0].reason='Not a supported reason',f=>f.fallsReviewHistory[0].changedTo={text:'untrusted object'},f=>f.fallsReviewHistory[0].changedTo='x'.repeat(4001),f=>f.fallsReviewHistory[0].answer='unsupported']){
  const bad=clone(good);mutate(bad);assert.throws(()=>models.FallsSecurity.store(file([bad])));
 }
});
check('Malformed unresolved-review markers and conflicting pending plans are rejected',()=>{
 const good=fall();models.FallsReview.answer(good,'undetermined','','','Reviewer',at,'Unit A shift');
 for(const mutate of [t=>t.reviewUndetermined={},t=>t.reviewUndetermined.by='',t=>t.reviewUndetermined.by={},t=>t.reviewUndetermined.at='not a date',t=>t.status='confirmed',t=>t.reviewPending={changedTo:'Fictional conflicting plan.',reason,by:'Reviewer',at}]){
  const bad=clone(good);mutate(review(bad));assert.throws(()=>models.FallsSecurity.store(file([bad])));
 }
});
check('Malformed Undo metadata cannot enter saved review history',()=>{
 const good=fall();models.FallsReview.answer(good,'not_fit','',reason,'Reviewer',at,'Unit A shift');
 for(const mutate of [e=>e.undoneAt='not a date',e=>e.undoneAt=later,e=>{e.undoneAt=later;e.undoneBy={};},e=>{e.undoneAt=later;e.undoneBy='';}]){
  const bad=clone(good);mutate(bad.fallsReviewHistory[0]);assert.throws(()=>models.FallsSecurity.store(file([bad])));
 }
});
check('The actual PDF merge/update functions preserve local review detail and task history',()=>{
 const f=fall(),detail='Fictional shared review detail retained through reimport.';
 models.FallsReview.answer(f,'not_fit',detail,reason,'Reviewer',at,'Unit A shift');
 f.interventions.push({id:'synthetic-manual-1',text:'Fictional separate manual entry.',at,by:'Reviewer',removedAt:'',removedBy:''});
 const original=clone(f),data=file([f]),audit=[];
 const context={...models,Date,store:data,IMPORT_RUN:{ms:Date.parse(later),runDate:'November 18, 2026',older:false},IMPORT_PRESENT:null,IMPORT_SCOPE:null,DQ_BY_COL:{},CONFIG:{rcaForContextMajors:false},SP:{user:'Reviewer'},trackingOn:()=>true,latestPdfRun:()=>0,followupSummary:()=>({eligible:false}),sevOf:()=> 'none',allReviewCodes:()=>[],IncidentReview:{reconcile:()=>[]},reevalContext:()=>0,audit:(...args)=>audit.push(args)};
 vm.createContext(context);
 for(const name of ['incidentTypeKey','fkey','cleanDq','fallFromRecord','updateFromRecord','historyState','recordChanges','mergeImport'])vm.runInContext(build.fn(name),context);
 const incoming={recordId:f.recordId,residentName:f.resident,residentId:f.residentId,incidentDateTime:f.dateTime,incidentDateRaw:f.dateRaw,incidentTimeRaw:f.timeRaw,typeCode:f.typeCode,section:f.section,unit:f.unit,roomCode:f.roomCode,roomRaw:'Room 1',location:'Hallway',injuryNoted:['No injury'],sentToHosp:false,sentRaw:'No',dq:[],admissionDate:null,witnessedCol:true,nursingDescription:'Fictional newer report description.',notes:'Fictional report refresh.',immediateAction:'Fictional newer immediate response.',predisposing:{environmental:'None',physiological:'None',situational:'None'}};
 const result=context.mergeImport([incoming]);assert.equal(result.added,0);assert.equal(data.falls.length,1);
 const reopened=data.falls[0];assert.equal(reopened.narrative.action,incoming.immediateAction);assert.deepEqual(reopened.tasks,original.tasks);assert.deepEqual(reopened.fallsReviewHistory,original.fallsReviewHistory);assert.deepEqual(reopened.interventions,original.interventions);
 assert.equal(models.FallInterventions.recorded(reopened).filter(x=>x.text===detail).length,1);models.FallsSecurity.store(data);
});

check('Repeat-circumstance detail uses the shared record and respects removal and planning',()=>{
 const older=fall('synthetic-projection-old'),newer=fall('synthetic-projection-new');
 newer.dateTime='2026-11-16T09:00:00';newer.dateRaw='11/16/26';
 models.FallsReview.answer(older,'change','Fictional historical confirmed detail.',reason,'Reviewer','2026-11-15T16:00:00Z','Unit A shift');
 models.FallsReview.answer(newer,'not_fit','Fictional newer shared review detail.',reason,'Reviewer','2026-11-17T16:00:00Z','Unit A shift');
 const falls=[older,newer],now=Date.parse('2026-11-18T18:00:00Z');class Clock extends Date{static now(){return now;}}
 const context={Date:Clock,FallInterventions:models.FallInterventions,liveSet:()=>falls,isFallRecord:()=>true,incidentResidentKey:()=> 'id:synthetic-resident-1',patternWindow:()=>({s:Date.parse('2026-11-01T00:00:00Z')}),getShifts:()=>[],D30:30*86400000,inWindow:(f,at,period)=>at-Date.parse(f.dateTime)<period,circumstanceValues:()=>[{kind:'shift',key:'shift:day',value:'Day'},{kind:'env',key:'env:lighting',value:'Fictional shared circumstance'}]};
 vm.createContext(context);vm.runInContext(build.fn('repeatCircumstances'),context);
 let group=context.repeatCircumstances()[0];assert.equal(group.falls.length,2);assert.equal(group.shared.length,2);assert.equal(group.intervention,'Fictional newer shared review detail.');
 newer.interventionRemovals=[{source:'review',text:'Fictional newer shared review detail.',by:'Reviewer',at:'2026-11-18T16:00:00Z'}];models.FallInterventions.validate(newer);
 group=context.repeatCircumstances()[0];assert.equal(group.intervention,'Fictional historical confirmed detail.','removed shared text cannot be presented as the latest recorded detail');
 newer.interventions.push({id:'synthetic-projection-manual',text:'Fictional latest manual detail.',at:'2026-11-18T16:30:00Z',by:'Reviewer',removedAt:'',removedBy:''});
 group=context.repeatCircumstances()[0];assert.equal(group.intervention,'Fictional latest manual detail.');
 const pending=fall('synthetic-projection-pending');pending.dateTime='2026-11-17T09:00:00';models.FallsReview.plan(pending,'Fictional later historical planned detail.',reason,'Reviewer','2026-11-18T17:00:00Z');falls.push(pending);
 group=context.repeatCircumstances()[0];assert.equal(group.falls.length,3);assert.equal(group.intervention,'Fictional later historical planned detail.');assert.equal(review(pending).status,'open','projecting a plan does not confirm implementation');
});

function browserFixture(){
 const a=fall('synthetic-no-only'),b=fall('synthetic-undetermined'),yes=fall('synthetic-yes'),detail=fall('synthetic-detail'),legacy=fall('synthetic-legacy');
 a.narrative.action='';
 b.dateTime='2026-11-16T09:00:00';b.dateRaw='11/16/26';
 yes.dateTime='2026-11-17T09:00:00';yes.dateRaw='11/17/26';
 detail.resident='Resident 2';detail.residentId='synthetic-resident-2';detail.dateTime='2026-11-17T11:00:00';detail.dateRaw='11/17/26';detail.timeRaw='11:00 AM';
 legacy.resident='Resident 3';legacy.residentId='synthetic-resident-3';legacy.dateTime='2026-11-14T09:00:00';legacy.dateRaw='11/14/26';
 models.FallsReview.plan(legacy,'Fictional historical planned detail.',reason,'Reviewer','2026-11-14T15:00:00Z');
 legacy.interventions=[{id:'synthetic-legacy-manual-a',text:'Fictional manually recorded first detail.',at:'2026-11-14T15:10:00Z',by:'Reviewer',removedAt:'',removedBy:''},{id:'synthetic-legacy-manual-b',text:'Fictional manually recorded second detail.',at:'2026-11-14T15:20:00Z',by:'Reviewer',removedAt:'',removedBy:''},{id:'synthetic-legacy-removed',text:'Fictional entry removed from display.',at:'2026-11-14T15:30:00Z',by:'Reviewer',removedAt:'2026-11-14T15:40:00Z',removedBy:'Reviewer'}];
 const data=file([a,b,yes,detail,legacy]);
 data.reportCoverage=[{s:Date.parse('2026-10-01T00:00:00'),e:Date.parse('2026-11-18T23:59:59'),source:'incident-detail-pdf',runDate:'11/18/2026'}];
 models.FallsSecurity.store(data);return data;
}

async function runUi(page,{width=1333,outputDir,checks=[]}={}){
 const name='lodestone-commons-review-v2.json',data=browserFixture(),detail='=2+2 <img src=x onerror="window.__unsafeReview=true">',hostile='=1+1 <img src=x onerror="window.__unsafeIntervention=true">';
 const note=name=>checks.push({name,passed:true});
 const nav=async key=>page.locator('[data-fms-page="'+key+'"]').filter({visible:true}).first().click();
 const disk=()=>page.evaluate(async name=>{const h=await(await navigator.storage.getDirectory()).getFileHandle(name);return JSON.parse(await(await h.getFile()).text());},name);
 const waitSaved=async(id,kind)=>{await page.waitForFunction(async({name,id,kind})=>{try{const h=await(await navigator.storage.getDirectory()).getFileHandle(name),d=JSON.parse(await(await h.getFile()).text()),f=d.falls.find(f=>f.recordId===id),t=f.tasks.find(t=>t.key==='falls_review');return kind==='unknown'?t.status==='open'&&!!t.reviewUndetermined:kind==='yes'?t.status==='confirmed'&&t.reviewAnswer==='fits':t.status==='confirmed'&&t.reviewAnswer==='not_fit';}catch{return false;}},{name,id,kind});await require('./followup-disclosures.cjs')(page.locator('.fall-drop[data-record-id="'+id+'"]'));};
 const open=async id=>{await nav('incident-log');await (await require('./layout-navigation.cjs').onPage(page,'timeframe')).locator('#rangeseg [data-r=all]').click();const panel=page.locator('.fall-drop[data-record-id="'+id+'"]');if(!await panel.count())await page.locator('#logbody>.lrow[data-record-id="'+id+'"]').click();return panel;};
 const follow=async id=>{const panel=await open(id);await panel.locator('[data-incident-tab=followup]').click();await require('./followup-disclosures.cjs')(panel);return panel;};
 const audit=async id=>{const panel=await open(id);await panel.locator('[data-incident-tab=report]').click();const trail=panel.locator('.fall-history');assert.equal(await trail.count(),1);if(await trail.getAttribute('open')===null)await trail.locator('summary').click();return {panel,trail};};
 const shot=async(label,target)=>{if(outputDir){fs.mkdirSync(outputDir,{recursive:true});await target.screenshot({path:path.join(outputDir,label+'.png')});}};
 const assertDeferredUiAbsent=async()=>{assert.equal(await page.locator('[data-incident-tab=interventions],[data-fall-interventions],.shared-intervention-context,[data-act=show_interventions]').count(),0,'unapproved central intervention and shared Kardex/care-plan UI must stay absent');};
 await nav('dashboard');await page.locator('#fms-remember-panel').waitFor({state:'visible'});
 assert.match(await page.locator('#fms-remember-panel').innerText(),/Have a falls file\?/);assert.match(await page.locator('#fms-remember-panel').innerText(),/Choose it once\. Next time it opens by itself\./);assert.equal(await page.locator('[data-file-hint-open]').innerText(),'Open falls file');
 assert.match(await page.locator('#fms-start .fs-cols>div').first().innerText(),/then print it and choose Microsoft Print to PDF\./);assert.doesNotMatch(await page.locator('#fms-start').innerText(),/saved falls/i);
 const initialOrder=await page.evaluate(()=>{const ids=['fms-sample-start','fms-start','fms-remember-panel'];return ids.map(id=>document.getElementById(id)).every((e,i,all)=>!i||!!(all[i-1].compareDocumentPosition(e)&Node.DOCUMENT_POSITION_FOLLOWING));});assert(initialOrder,'first visit presents sample, instructions, then falls-file chooser');await shot('first-visit-home',page.locator('#fms-content'));note('First visit uses the approved sample/instructions/file order and falls-file/Print to PDF wording');
 await nav('settings');assert.equal(await page.locator('body').getAttribute('data-fms-view'),'settings');await nav('dashboard');assert.equal(await page.evaluate(()=>localStorage.getItem('fallsTracker.fileChosen.v1')),null,'opening Settings does not mark a falls file chosen');assert(await page.locator('#fms-remember-panel').isVisible());
 await nav('incident-log');assert.equal(await page.locator('body').getAttribute('data-fms-view'),'incident-log');await nav('dashboard');assert.equal(await page.evaluate(()=>localStorage.getItem('fallsTracker.fileChosen.v1')),null,'navigation alone does not mark a falls file chosen');assert(await page.locator('#fms-sample-start').isVisible());assert(await page.locator('#fms-start').isVisible());assert(await page.locator('#fms-remember-panel').isVisible());assert(await page.evaluate(()=>!!(document.getElementById('fms-start').compareDocumentPosition(document.getElementById('fms-remember-panel'))&Node.DOCUMENT_POSITION_FOLLOWING)),'returning to the first empty Dashboard keeps the approved order');
 await page.evaluate(async({name,data})=>{const h=await(await navigator.storage.getDirectory()).getFileHandle(name,{create:true}),w=await h.createWritable(),empty={...data,falls:[],excelData:{},reportCoverage:[]};delete empty.lastXlsAt;delete empty.lastPdfAt;delete empty.runCheck;await w.write(JSON.stringify(empty));await w.close();}, {name,data});
 await nav('settings');await page.locator('#dfopen').click();await page.waitForFunction(()=>document.querySelector('#dftext').textContent.startsWith('Saving to'));
 await nav('dashboard');assert.equal(await page.evaluate(()=>localStorage.getItem('fallsTracker.fileChosen.v1')),'1');assert.equal(await page.locator('body').getAttribute('data-fms-empty'),'true');assert(await page.locator('#fms-sample-start').isVisible());assert(await page.locator('#fms-start').isVisible());assert(await page.evaluate(()=>!!(document.getElementById('fms-remember-panel').compareDocumentPosition(document.getElementById('fms-sample-start'))&Node.DOCUMENT_POSITION_FOLLOWING)),'choosing even an empty falls file restores the existing leading position');await page.evaluate(async({name,data})=>{const h=await(await navigator.storage.getDirectory()).getFileHandle(name),w=await h.createWritable();await w.write(JSON.stringify(data));await w.close();},{name,data});await page.reload();await page.waitForFunction(()=>document.querySelector('#dftext').textContent.startsWith('Saving to'));assert.equal(await page.evaluate(()=>localStorage.getItem('fallsTracker.fileChosen.v1')),'1','first-visit preference survives reopening');
 await assertDeferredUiAbsent();
 let panel=await follow('synthetic-no-only'),row=panel.locator('[data-falls-review]');
 await require('./followup-disclosures.cjs')(panel);await row.locator('[data-act=review_open_change]').click();await row.locator('[data-act=review_not_fit]').click();assert.equal(await row.locator('[data-review-error]').innerText(),'Choose a reason.');
 assert.equal((await disk()).falls[0].fallsReviewHistory,undefined,'a missing reason does not partially save a review');
 await row.locator('[data-review-reason]').selectOption(reason);assert.equal(await row.locator('[data-review-new]').inputValue(),'');await row.locator('[data-act=review_not_fit]').click();await waitSaved('synthetic-no-only','no');
 assert.match(await row.innerText(),/Review recorded: No/);assert.doesNotMatch(await row.innerText(),/Updated and verified/);
 const primaryNo=await row.locator('.task-name').first().evaluate(e=>{const root=e.closest('[data-falls-review]');let strike=false;for(let x=e;x&&x!==root.parentElement;x=x.parentElement)if(getComputedStyle(x).textDecorationLine.includes('line-through'))strike=true;return {text:e.innerText,strike};});assert.match(primaryNo.text,/No/);assert.doesNotMatch(primaryNo.text,/✓/);assert.equal(primaryNo.strike,false,'a recorded No must not look like a checked appropriate answer');
 let saved=await disk(),f=saved.falls.find(f=>f.recordId==='synthetic-no-only');assert.equal(f.fallsReviewHistory[0].changedTo,'');assert.equal(f.interventions.length,0);assert(f.tasks.filter(t=>['kardex','careplan'].includes(t.key)).every(t=>t.status==='open'));
 await shot('no-reason-only',panel);note('No requires a reason but saves without intervention prose or auto-completing care plan/Kardex');

 panel=await follow('synthetic-undetermined');row=panel.locator('[data-falls-review]');await row.locator('[data-act=review_undetermined]').click();await waitSaved('synthetic-undetermined','unknown');
 assert.match(await row.innerText(),/Cannot determine/);assert.doesNotMatch(await row.innerText(),/Updated and verified/);await shot('cannot-determine-open',panel);note('Cannot determine remains open and is saved separately');
 for(const resolution of ['no','yes']){if(resolution==='no'){await require('./followup-disclosures.cjs')(panel);await row.locator('[data-act=review_open_change]').click();await row.locator('[data-review-reason]').selectOption(reason);await row.locator('[data-act=review_not_fit]').click();}else await row.locator('[data-act=review_fits]').click();await waitSaved('synthetic-undetermined',resolution);await row.locator('[data-act=unconfirm]').click();await waitSaved('synthetic-undetermined','unknown');const stored=(await disk()).falls.find(f=>f.recordId==='synthetic-undetermined');assert.equal(stored.fallsReviewHistory.filter(e=>e.undoneAt).length,resolution==='no'?1:2);assert.equal(review(stored).status,'open');assert(review(stored).reviewUndetermined);}
 note('Undo of either uncertainty resolution restores the open marker without deleting either decision');
 panel=await follow('synthetic-yes');row=panel.locator('[data-falls-review]');const earlier=row.locator('details.earlier-interventions');assert(await earlier.count());if(await earlier.getAttribute('open')===null)await earlier.locator('summary').click();assert.match(await earlier.innerText(),/Cannot determine/);assert.match(await earlier.innerText(),/No/);assert.doesNotMatch(await earlier.innerText(),/Kept/,'Earlier must not mislabel No or uncertainty as Kept');await row.locator('[data-act=review_fits]').click();await waitSaved('synthetic-yes','yes');note('Yes needs no prose; earlier No/uncertain decisions retain honest labels');

 panel=await follow('synthetic-detail');row=panel.locator('[data-falls-review]');await require('./followup-disclosures.cjs')(panel);await row.locator('[data-act=review_open_change]').click();await row.locator('[data-review-reason]').selectOption(reason);await row.locator('[data-review-new]').fill(detail);await row.locator('[data-act=review_not_fit]').click();await waitSaved('synthetic-detail','no');
 await row.locator('[data-act=unconfirm]').click();await page.waitForFunction(async name=>{try{const h=await(await navigator.storage.getDirectory()).getFileHandle(name),d=JSON.parse(await(await h.getFile()).text());return d.falls.find(f=>f.recordId==='synthetic-detail').tasks.find(t=>t.key==='falls_review').status==='open';}catch{return false;}},name);
 await require('./followup-disclosures.cjs')(panel);await row.locator('[data-act=review_open_change]').click();await row.locator('[data-review-reason]').selectOption(reason);await row.locator('[data-review-new]').fill(detail);await row.locator('[data-act=review_not_fit]').click();await waitSaved('synthetic-detail','no');assert((await row.innerText()).includes(detail));assert.equal(await row.locator('img').count(),0,'new No detail remains escaped');assert.equal(await page.evaluate(()=>!!window.__unsafeReview),false);
 for(const key of ['careplan','kardex']){assert.equal(await panel.locator('[data-task-row="'+key+'"] input,[data-task-row="'+key+'"] textarea').count(),0,'Kardex/care plan remain checks without an intervention editor');await panel.locator('[data-task="'+key+'"][data-act=confirm]').click();await page.waitForFunction(async({name,key})=>{try{const h=await(await navigator.storage.getDirectory()).getFileHandle(name),d=JSON.parse(await(await h.getFile()).text());return d.falls.find(f=>f.recordId==='synthetic-detail').tasks.find(t=>t.key===key).status==='confirmed';}catch{return false;}},{name,key});}
 f=(await disk()).falls.find(f=>f.recordId==='synthetic-detail');assert.equal(f.fallsReviewHistory.filter(x=>x.changedTo===detail&&!x.undoneAt).length,1);assert.equal(f.fallsReviewHistory.filter(x=>x.changedTo===detail&&x.undoneAt).length,1);assert.equal(f.interventions.length,0);await shot('optional-detail-review',panel);await assertDeferredUiAbsent();note('One optional review detail is stored once; Kardex/care plan remain independent checkbox confirmations');

 await nav('residents');const residentHeading=page.locator('.followup-residents h2').filter({has:page.locator('[data-reviewed-resident-help]')});
 const reviewedText='Reviewed residents leave this list. Find them in the Flagged residents box on this page, and choose Reopen to bring one back.';
 assert.equal(await page.locator('[data-reviewed-resident-note]').count(),0,'the yellow resident note is removed');
 const help=residentHeading.locator('[role=tooltip]');assert.equal((await help.textContent()).trim(),reviewedText);const focusable=residentHeading.locator('[data-reviewed-resident-help]');assert.equal(await focusable.count(),1);await focusable.focus();assert(await help.isVisible(),'the heading help is available on keyboard focus');assert.match(await focusable.evaluate(e=>getComputedStyle(e).textDecorationStyle),/dotted/);await shot('reviewed-residents-help',residentHeading);note('Residents guidance is exact, focusable hover help with no yellow note');
 const flagged=page.locator('.followup-residents tr[data-resident="Resident 1"]');if(await flagged.locator('[data-flag-toggle]').getAttribute('aria-expanded')!=='true')await flagged.locator('td').first().click();const manualRow=page.locator('.followup-residents tr[data-flag-fall="synthetic-yes"]');await manualRow.locator('[data-flag-add]').click();const form=manualRow.locator('[data-flag-form]');await form.locator('input').fill(hostile);await form.locator('button[type=submit]').click();
 await page.waitForFunction(async({name,hostile})=>{try{const h=await(await navigator.storage.getDirectory()).getFileHandle(name),d=JSON.parse(await(await h.getFile()).text());return d.falls.find(f=>f.recordId==='synthetic-yes').interventions.some(x=>x.text===hostile);}catch{return false;}},{name,hostile});
 assert.equal(await manualRow.locator('.flag-intervention').filter({hasText:hostile}).count(),1);assert.equal(await manualRow.locator('img').count(),0);assert.equal(await page.evaluate(()=>!!window.__unsafeIntervention),false);assert.doesNotMatch(await manualRow.innerText(),/still active|proved.*worked/i);await shot('existing-resident-entry',manualRow);
 const manualAudit=await audit('synthetic-yes');assert.match(await manualAudit.trail.innerText(),/img src=x/);assert.equal(await manualAudit.trail.locator('img').count(),0);note('Existing resident-row Add intervention escapes optional text and preserves the audit trail');

 await page.reload();await page.waitForFunction(()=>document.querySelector('#dftext').textContent.startsWith('Saving to'));saved=await disk();models.FallsSecurity.store(saved);assert.equal(review(saved.falls.find(f=>f.recordId==='synthetic-undetermined')).status,'open');assert(review(saved.falls.find(f=>f.recordId==='synthetic-undetermined')).reviewUndetermined);assert.equal(saved.falls.find(f=>f.recordId==='synthetic-no-only').fallsReviewHistory[0].changedTo,'');assert.equal(saved.falls.find(f=>f.recordId==='synthetic-detail').fallsReviewHistory.filter(x=>x.changedTo===detail&&!x.undoneAt).length,1);assert.equal(saved.falls.find(f=>f.recordId==='synthetic-yes').interventions.filter(x=>x.text===hostile).length,1);note('Native save/reopen retains No-only, restored uncertainty and each optional detail once');

 await nav('patterns');const patternCard=page.locator('section.repeat-circumstances');assert.equal(await patternCard.count(),1);const toggle=patternCard.locator('[data-pattern-toggle]');if(await toggle.getAttribute('aria-expanded')!=='true')await toggle.click();const patternResident=patternCard.locator('tbody tr[data-circumstance-resident]').filter({hasText:'Resident 1'});assert.equal(await patternResident.count(),1);assert((await patternResident.locator('td').nth(3).innerText()).includes(hostile));assert.equal(await patternResident.locator('img').count(),0);
 const median=await (await require('./layout-navigation.cjs').onPage(page,'patterns')).locator('#trendchart svg').evaluate(svg=>{const label=[...svg.querySelectorAll('text')].find(t=>/^median /i.test(t.textContent)),rects=[...svg.querySelectorAll('rect')].filter(e=>Number(e.getAttribute('height'))>0);if(!label)return {present:false};const a=label.getBoundingClientRect(),v=svg.getBoundingClientRect();return {present:true,text:label.textContent,inside:a.left>=v.left-1&&a.right<=v.right+1&&a.top>=v.top-1&&a.bottom<=v.bottom+1,overlaps:rects.filter(e=>{const b=e.getBoundingClientRect();return a.left<b.right&&a.right>b.left&&a.top<b.bottom&&a.bottom>b.top;}).length};});assert(median.present,'synthetic chart includes a median label');assert(median.inside);assert.equal(median.overlaps,0,'median label must not overlap any positive bar');await shot('median-clear-of-bars',page.locator('#trendchart'));note('The median label stays inside the chart and clear of bars');
 await page.evaluate(()=>delete window.__xlsx);await (await require('./layout-navigation.cjs').onPage(page,'dashboard')).locator('#boarddownload').click();await (await require('./layout-navigation.cjs').onPage(page,'dashboard')).locator('#boardxlsx').click();await page.waitForFunction(()=>!!window.__xlsx);
 const exported=await page.evaluate(async({hostile,detail})=>{const wb=XLSX.read(new Uint8Array(await __xlsx),{type:'array'}),rows=Object.fromEntries(wb.SheetNames.map(n=>[n,XLSX.utils.sheet_to_json(wb.Sheets[n],{header:1})]));return {rows,hostileCells:Object.values(wb.Sheets).flatMap(s=>Object.entries(s).filter(([a,c])=>!a.startsWith('!')&&c&&[hostile,detail].includes(c.v)).map(([a,c])=>({address:a,type:c.t,formula:c.f||null,value:c.v}))) };},{hostile,detail});
 assert(exported.hostileCells.filter(c=>c.value===hostile).length>=2,'manual formula-looking detail appears in both split export sheets');assert(exported.hostileCells.some(c=>c.value===detail),'new No optional detail is checked as a formula-looking string cell too');assert(exported.hostileCells.every(c=>c.type==='s'&&c.formula===null));
 const activity=JSON.stringify(exported.rows['Activity log']);assert(activity.includes(reason));assert(activity.includes('cannot determine'));assert(activity.includes('No, review recorded'));const summary=exported.rows.Summary;assert.equal(summary.find(r=>r[0]==='Interventions changed at falls review')[1],0);assert.equal(summary.find(r=>r[0]==='Intervention reviews: No')[1],2);assert.equal(summary.find(r=>r[0]==='Intervention reviews: cannot determine')[1],1);
 const rows=exported.rows.Falls,head=rows.find(r=>r.includes('Resident')&&r.includes('Immediate action')&&r.includes('Intervention'));assert(head);assert(!head.includes('Interventions'));const who=head.indexOf('Resident'),immediate=head.indexOf('Immediate action'),intervention=head.indexOf('Intervention'),detailRow=rows.find(r=>r[who]==='Resident 2'),latest=rows.find(r=>r[who]==='Resident 1'&&r[intervention]===hostile),blank=rows.find(r=>r[who]==='Resident 1'&&r[immediate]==='-'&&r[intervention]==='-');assert(detailRow);assert.equal(String(detailRow[intervention]).split(detail).length-1,1);assert.equal(detailRow[immediate],data.falls.find(f=>f.recordId==='synthetic-detail').narrative.action);assert(latest);assert.equal(latest[immediate],data.falls.find(f=>f.recordId==='synthetic-yes').narrative.action);assert(blank,'reason-only No creates no intervention in the export');
 const legacyRow=rows.find(r=>r[who]==='Resident 3');assert(legacyRow);assert.deepEqual(String(legacyRow[intervention]).split('\n').sort(),['Planned (not confirmed): Fictional historical planned detail.','Fictional manually recorded first detail.','Fictional manually recorded second detail.'].sort(),'each visible app-only detail keeps its own line');assert.doesNotMatch(String(legacyRow[intervention]),/removed from display|D\/C/,'old app-display removal metadata is not a clinical discontinuation');
 const flaggedRows=exported.rows['Flagged residents'],flaggedHead=flaggedRows.find(r=>r.includes('Resident')&&r.includes('Immediate action')&&r.includes('Intervention'));assert(flaggedHead);assert(!flaggedHead.includes('What was done'));const latestFlagged=flaggedRows.find(r=>r[flaggedHead.indexOf('Resident')]==='Resident 1');assert(latestFlagged);assert.equal(latestFlagged[flaggedHead.indexOf('Immediate action')],data.falls.find(f=>f.recordId==='synthetic-yes').narrative.action);assert.equal(latestFlagged[flaggedHead.indexOf('Intervention')],hostile);note('Both workbook sheets separate PCC immediate action from app-only intervention text and keep formula-looking text as strings');

 await nav('incident-log');let back=page.locator('[data-fall-back]').filter({visible:true});if(await back.count())await back.first().click();await require('./layout-navigation.cjs').mode(page,'residents');const ordinary=page.locator('#resbody>.resrow').filter({hasText:'Resident 2'});assert.equal(await ordinary.count(),1);if(await ordinary.locator('[data-resident-toggle]').getAttribute('aria-expanded')!=='true')await ordinary.click();await page.locator('#resbody>.resx [data-flag-fall="synthetic-detail"] [data-flag-open-fall]').click();panel=page.locator('.open-fall-page[data-record-id="synthetic-detail"]');const trail=panel.locator('.fall-history');if(await trail.getAttribute('open')===null)await trail.locator('summary').click();assert((await trail.innerText()).includes(detail));assert.equal(await trail.locator('img').count(),0);assert.equal(await page.evaluate(()=>!!window.__unsafeReview),false);await shot('ordinary-fall-audit-history',panel);await assertDeferredUiAbsent();
 for(const w of [width,390]){await page.setViewportSize({width:w,height:745});assert(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1),'existing history fits '+w);}note('Ordinary residents retain incident audit history through the approved expanded resident rows');
 return {checks,savedFileName:name,syntheticOnly:true};
}

async function main(){
 if(process.env.FALLS_TEST_MODEL_ONLY==='1'){console.log('Intervention review model scenarios passed: '+passed);return;}
 const {chromium}=require('playwright'),browser=await chromium.launch({channel:process.platform==='win32'?'msedge':'chromium',args:['--mute-audio']});
 const origin='http://127.0.0.1:4398',issues={errors:[],outside:[],writes:[]};let context;
 try{
  context=await browser.newContext({timezoneId:'America/New_York',viewport:{width:1333,height:745},serviceWorkers:'block'});await context.setOffline(true);
  await context.route('**/*',route=>{const req=route.request(),u=new URL(req.url());if(!['GET','HEAD'].includes(req.method())){issues.writes.push({method:req.method(),path:u.pathname});return route.abort();}if(u.origin!==origin){issues.outside.push({origin:u.origin,path:u.pathname});return route.abort();}return route.fulfill({contentType:'text/html',body:build.html});});
  await prepareContext(context);const page=await context.newPage();page.setDefaultTimeout(15000);page.on('pageerror',e=>issues.errors.push(e.message));page.on('dialog',d=>d.accept(d.type()==='prompt'?'Reviewer':undefined));await page.clock.setFixedTime(new Date('2026-11-18T18:00:00Z'));await page.goto(origin+'/app.html?b=community');
  const outputDir=path.join(app,'test-results/intervention-review-v2',build.relative.includes('DEVELOPMENT')?'development':'release');const result=await runUi(page,{width:1333,outputDir});
  assert.deepEqual(issues,{errors:[],outside:[],writes:[]});console.log('PASS: '+passed+' model/import cases and '+result.checks.length+' real-UI persistence/approved-copy/export scenarios.');
 }finally{await context?.close();await browser.close();}
}
async function prepareContext(context){
 await context.addInitScript(()=>{localStorage.setItem('ft_user','Reviewer');window.showOpenFilePicker=async()=>[await(await navigator.storage.getDirectory()).getFileHandle('lodestone-commons-review-v2.json')];const create=URL.createObjectURL.bind(URL);URL.createObjectURL=blob=>{if(/sheet|octet/.test(blob.type))window.__xlsx=blob.arrayBuffer();return create(blob);};});
}
module.exports={runUi,prepareContext,browserFixture};
if(require.main===module)main().catch(e=>{console.error(e.stack);process.exitCode=1;});
