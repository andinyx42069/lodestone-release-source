import assert from 'node:assert/strict';
import {test} from 'node:test';
import * as Model from '../src/model.mjs';
import {manualUiStore,mountManual} from './helpers/ui-manual-116.mjs';

const copy=value=>JSON.parse(JSON.stringify(value));
const RAI='https://www.cms.gov/files/document/final-mds-3-0-rai-manual-v1-20-11-october-2026.pdf';

function reviewFixture({priorCoverage=true,priorOutcome=false}={}){
 const store=manualUiStore(),key=Object.keys(store.residents)[0];
 store.facility.name='Lodestone Commons';
 store.coverage.behaviors=[{from:priorCoverage?'2026-10-20':'2026-11-19',to:'2026-12-18'}];
 store.behaviors=[
  {key:'test-current-125',residentKey:key,date:'2026-12-18',time:'10:00',behaviors:['Refusing Care'],interventions:[{name:'Provide Comfort',outcome:'Better'}]},
  {key:'test-prior-125',residentKey:key,date:'2026-11-10',time:'10:00',behaviors:['Refusing Care'],interventions:priorOutcome?[{name:'Provide Comfort',outcome:'Same'}]:[]}
 ];
 Model.appendReview(store,{residentKey:key,savedAt:'2026-11-01T12:00:00.000Z',reviewedThrough:'2026-10-31T23:59:59',author:'Test User',context:'Earlier completed context',note:'Earlier completed note',investigated:{pain:true}});
 return {store,key};
}

function mountReview(store,options={}){
 const ui=mountManual(store,{status:{sample:false,fileName:'Test Behaviors.json',...options.status},onEnsureUser:async()=> 'Test User',...options});
 return {
  ...ui,
  openReview:key=>ui.click({resident:key,surface:'dashboard'}),
  input:(key,field,value)=>ui.listeners.get('input')({target:{dataset:{reviewKey:key,reviewField:field},value}}),
  check:(key,field,checked=true)=>ui.listeners.get('change')({target:{dataset:{reviewKey:key,investigate:field},checked}}),
  carePlan:(key,checked=true)=>ui.listeners.get('change')({target:{dataset:{reviewKey:key,reviewCheck:'carePlanKardex'},checked}}),
  complete:key=>ui.listeners.get('submit')({target:{dataset:{reviewForm:key}},preventDefault(){}}),
  progress:key=>ui.click({action:'save-review-progress',key}),
  closeReview:key=>ui.click({action:'close-review',key})
 };
}

function reviewForm(html,key){
 const start=html.indexOf(`<form class="resident-review" data-review-form="${key}">`);
 assert.notEqual(start,-1,'the resident review stays open');
 const end=html.indexOf('</form>',start);assert.notEqual(end,-1);
 return html.slice(start,end+7);
}

function reviewActions(html,key){
 const form=reviewForm(html,key);
 const progress=form.match(/<button\b[^>]*data-action="save-review-progress"[^>]*>Save progress<\/button>/)?.[0];
 const complete=form.match(/<button\b[^>]*data-review-save="[^"]+"[^>]*>Save and complete<\/button>/)?.[0];
 assert.ok(progress,'Save progress is a distinct action');assert.ok(complete,'Save and complete is a distinct action');
 return {progress,complete};
}

function improvedTile(html){
 return html.match(/<div class="tile"><div class="tile-number">(?:(?!<div class="tile">)[\s\S])*?<div class="tile-label">Improved after intervention<\/div><\/div>/)?.[0]??'';
}

test('Save progress without question 2 creates a draft and preserves review history, cutoff and the open form through close and reopen',async t=>{
 const {store,key}=reviewFixture(),before=copy(store.reviews),since=copy(Model.sinceReviewRows(store,key));let signs=0;
 const ui=mountReview(store,{onEnsureUser:async()=>{signs++;return 'Test User';}});t.after(()=>ui.restore());
 assert.equal(Model.getReviewDraft(store,key),null,'this resident has no preexisting saved draft');
 await ui.openReview(key);
 const actions=reviewActions(ui.host.innerHTML,key);
 assert.match(actions.progress,/type="button"/);assert.doesNotMatch(actions.progress,/ disabled/);
 assert.match(actions.complete,/type="submit"/);assert.match(actions.complete,/ disabled/);
 ui.input(key,'context','Fictional unfinished context');ui.input(key,'note','Fictional unfinished note');
 await ui.carePlan(key);await ui.click({reviewKey:key,reviewAnswer:'refusalAgainstGoals',answer:'no'});
 await ui.click({reviewKey:key,reviewNext:'0'});
 await ui.progress(key);
 const draft=Model.getReviewDraft(ui.app.getStore(),key);
 assert.equal(draft.context,'Fictional unfinished context');assert.equal(draft.note,'Fictional unfinished note');
 assert.equal(draft.carePlanKardex,true);assert.equal(draft.refusalAgainstGoals,'no');
 assert.deepEqual(draft.completedQuestions,[true,false,false,false]);assert.equal(draft.openQuestion,1);
 assert.ok(Model.INVESTIGATE.every(field=>draft.investigated[field]===false));assert.equal(signs,0);
 assert.deepEqual(ui.app.getStore().reviews,before);assert.deepEqual(Model.sinceReviewRows(ui.app.getStore(),key),since);
 assert.match(reviewForm(ui.host.innerHTML,key),/>Fictional unfinished context<\/textarea>/);
 await ui.closeReview(key);
 assert.ok(!ui.host.innerHTML.includes(`data-review-form="${key}"`));assert.match(ui.host.innerHTML,/Review in progress/);
 await ui.openReview(key);
 const restored=reviewForm(ui.host.innerHTML,key);
 assert.match(restored,/>Fictional unfinished note<\/textarea>/);assert.match(restored,/data-review-check="carePlanKardex" checked/);
 assert.deepEqual(Model.getReviewDraft(ui.app.getStore(),key),draft);assert.deepEqual(ui.app.getStore().reviews,before);
});

test('only the separately gated Save and complete submission records a review and removes its draft',async t=>{
 const {store,key}=reviewFixture(),before=copy(store.reviews);let signs=0;
 const ui=mountReview(store,{onEnsureUser:async()=>{signs++;return 'Test User';}});t.after(()=>ui.restore());await ui.openReview(key);
 ui.input(key,'context','Fictional work in progress');await ui.progress(key);
 await ui.complete(key);
 assert.deepEqual(ui.app.getStore().reviews,before);assert.equal(signs,0);assert.ok(Model.getReviewDraft(ui.app.getStore(),key));
 await ui.check(key,'pain');await ui.progress(key);
 assert.deepEqual(ui.app.getStore().reviews,before,'saving checked progress still does not complete a review');
 assert.ok(Model.getReviewDraft(ui.app.getStore(),key));assert.doesNotMatch(reviewActions(ui.host.innerHTML,key).complete,/ disabled/);
 await ui.complete(key);
 const saved=ui.app.getStore(),review=saved.reviews.at(-1);
 assert.equal(saved.reviews.length,before.length+1);assert.deepEqual(saved.reviews.slice(0,-1),before);
 assert.equal(review.context,'Fictional work in progress');assert.equal(review.investigated.pain,true);assert.equal(review.author,'Test User');
 assert.equal(review.reviewedThrough,Model.reviewCutoff(saved,review.savedAt));assert.equal(signs,1);
 assert.equal(Model.getReviewDraft(saved,key),null);assert.equal(ui.app.hasPendingReviewDrafts(),false);
 assert.ok(!ui.host.innerHTML.includes(`data-review-form="${key}"`));assert.match(ui.host.innerHTML,/Review completed\./);
});

test('a rejected progress write preserves newly entered unsaved content for a successful retry',async t=>{
 const {store,key}=reviewFixture(),before=copy(store.reviews);let reject=true;
 const ui=mountReview(store,{onChange:async next=>{if(reject)throw Error('Synthetic progress write failure');return next;}});t.after(()=>ui.restore());await ui.openReview(key);
 ui.input(key,'context','Fictional context awaiting retry');await ui.progress(key);
 assert.equal(Model.getReviewDraft(ui.app.getStore(),key),null);assert.deepEqual(ui.app.getStore().reviews,before);
 assert.equal(ui.app.hasPendingReviewDrafts(),true);assert.match(ui.host.innerHTML,/Synthetic progress write failure/);
 assert.match(reviewForm(ui.host.innerHTML,key),/>Fictional context awaiting retry<\/textarea>/);
 reject=false;await ui.progress(key);
 assert.equal(Model.getReviewDraft(ui.app.getStore(),key).context,'Fictional context awaiting retry');assert.deepEqual(ui.app.getStore().reviews,before);
});

for(const guard of ['readOnly','busy'])test(`${guard} prevents both save actions and leaves a restored draft and completed-review cutoff unchanged`,async t=>{
 const {store,key}=reviewFixture();Model.setReviewDraft(store,key,{context:'Fictional restored progress',investigated:{pain:true}});
 const before=copy(store);let writes=0,signs=0;
 const ui=mountReview(store,{status:{sample:false,fileName:'Test Behaviors.json',[guard]:true},onEnsureUser:async()=>{signs++;return 'Test User';},onChange:async next=>{writes++;return next;}});t.after(()=>ui.restore());
 await ui.openReview(key);const actions=reviewActions(ui.host.innerHTML,key);
 assert.match(actions.progress,/ disabled/);assert.match(actions.complete,/ disabled/);
 ui.input(key,'context','Fictional ignored edit');await ui.progress(key);await ui.complete(key);
 assert.deepEqual(ui.app.getStore(),before);assert.equal(writes,0);assert.equal(signs,0);
 assert.match(reviewForm(ui.host.innerHTML,key),/>Fictional restored progress<\/textarea>/);
});

test('canceling completion signing keeps a new unsaved draft and the earlier review available for retry',async t=>{
 const {store,key}=reviewFixture(),before=copy(store.reviews);
 const ui=mountReview(store,{onEnsureUser:async()=>{throw Object.assign(Error('Synthetic signing canceled'),{name:'AbortError'});}});t.after(()=>ui.restore());await ui.openReview(key);
 ui.input(key,'context','Fictional unsigned context');await ui.check(key,'pain');await ui.complete(key);
 assert.deepEqual(ui.app.getStore().reviews,before);assert.equal(Model.getReviewDraft(ui.app.getStore(),key),null);
 assert.equal(ui.app.hasPendingReviewDrafts(),true);assert.match(ui.host.innerHTML,/Synthetic signing canceled/);
 assert.match(reviewForm(ui.host.innerHTML,key),/>Fictional unsigned context<\/textarea>/);
 await ui.app.flushReviewDrafts();
 const draft=Model.getReviewDraft(ui.app.getStore(),key);assert.equal(draft.context,'Fictional unsigned context');assert.equal(draft.investigated.pain,true);
 await ui.closeReview(key);await ui.openReview(key);assert.match(reviewForm(ui.host.innerHTML,key),/>Fictional unsigned context<\/textarea>/);
 assert.deepEqual(ui.app.getStore().reviews,before);
});

test('a completion write rejection leaves the saved review and draft intact while retaining newer form content',async t=>{
 const {store,key}=reviewFixture();Model.setReviewDraft(store,key,{context:'Fictional previously saved progress',investigated:{pain:true}});
 const before=copy(store.reviews),savedDraft=Model.getReviewDraft(store,key);let completionWrites=0;
 const ui=mountReview(store,{onChange:async(next,reason)=>{if(reason==='review'){completionWrites++;throw Error('Synthetic completion write failure');}return next;}});t.after(()=>ui.restore());await ui.openReview(key);
 ui.input(key,'context','Fictional newest unsaved context');await ui.complete(key);
 assert.equal(completionWrites,1);assert.deepEqual(ui.app.getStore().reviews,before);assert.deepEqual(Model.getReviewDraft(ui.app.getStore(),key),savedDraft);
 assert.match(reviewForm(ui.host.innerHTML,key),/>Fictional newest unsaved context<\/textarea>/);assert.match(ui.host.innerHTML,/Synthetic completion write failure/);
 assert.equal(ui.app.hasPendingReviewDrafts(),true);await ui.app.flushReviewDrafts();
 assert.equal(Model.getReviewDraft(ui.app.getStore(),key).context,'Fictional newest unsaved context');assert.deepEqual(ui.app.getStore().reviews,before);
});

test('an in-flight progress write prevents a concurrent completion from clearing the unfinished review',async t=>{
 const {store,key}=reviewFixture(),before=copy(store.reviews);let release,entered,writes=0,signs=0;
 const started=new Promise(resolve=>{entered=resolve;}),pending=new Promise(resolve=>{release=resolve;});
 const ui=mountReview(store,{onEnsureUser:async()=>{signs++;return 'Test User';},onChange:async next=>{writes++;entered();await pending;return next;}});t.after(()=>ui.restore());await ui.openReview(key);
 ui.input(key,'context','Fictional in-flight progress');await ui.check(key,'pain');const saving=ui.progress(key);await started;
 await ui.complete(key);assert.equal(signs,0);assert.deepEqual(ui.app.getStore().reviews,before);
 release();await saving;assert.equal(writes,1);assert.equal(Model.getReviewDraft(ui.app.getStore(),key).context,'Fictional in-flight progress');
 assert.deepEqual(ui.app.getStore().reviews,before);reviewForm(ui.host.innerHTML,key);
});

test('Improved suppresses its comparison arrow and hover when the prior value is unavailable',t=>{
 for(const priorCoverage of [true,false]){
  const {store}=reviewFixture({priorCoverage}),ui=mountReview(store);
  try{
   const tile=improvedTile(ui.host.innerHTML);assert.ok(tile);assert.match(tile,/tile-number">100%/);
   assert.doesNotMatch(tile,/metric-comparison|comparison-tip|was -|not fully covered|no intervention outcomes were recorded/);
  }finally{ui.restore();}
 }
});

test('the Improved comparison arrow retains a value-only hover when prior outcomes exist',t=>{
 const {store}=reviewFixture({priorOutcome:true}),ui=mountReview(store);t.after(()=>ui.restore());
 const tile=improvedTile(ui.host.innerHTML);assert.match(tile,/aria-label="Up, was 0%"/);assert.match(tile,/role="tooltip">Was 0%<\/span>/);
 assert.doesNotMatch(tile,/not fully covered|no intervention outcomes were recorded/);
});

test('Section E item and support citations open the verified direct 2026 manual at their relevant pages',async t=>{
 const {store}=reviewFixture(),ui=mountReview(store,{view:'section-e'});t.after(()=>ui.restore());
 await ui.listeners.get('change')({target:{dataset:{control:'prior-ard'},value:'2026-12-11'}});
 const html=ui.host.innerHTML,section=html.slice(html.indexOf('<section class="card" id="section-e">'));
 assert.ok(section.includes(`href="${RAI}#page=217"`),'generic Section E guidance opens E-1');
 for(const [code,page]of [['E0100A',218],['E0100B',218],['E0200A',221],['E0200B',221],['E0200C',221],['E0800',232],['E0900',235]]){
  const row=section.match(new RegExp(`<tr><td class="item"><b>${code}</b>[\\s\\S]*?</tr>`))?.[0];
  assert.ok(row,`${code} is rendered`);const citations=[...row.matchAll(/href="([^"]+)"/g)].map(match=>match[1]);
  assert.ok(citations.length,`${code} has a citation`);assert.ok(citations.every(href=>href===`${RAI}#page=${page}`),`${code} citations use page ${page}`);
 }
 const changeRow=section.match(/<tr><td colspan="\d+"><b>E1100<\/b>[\s\S]*?<\/tr>/)?.[0];
 assert.ok(changeRow);assert.ok(changeRow.includes(`href="${RAI}#page=238"`),'change guidance opens the E1100 page');
 assert.doesNotMatch(section,/href="https:\/\/www\.cms\.gov\/medicare\/quality\/nursing-home-improvement\/resident-assessment-instrument-manual/);
});

test('the refusal-goals review tooltip uses the direct 2026 E0800 coding page',async t=>{
 const {store,key}=reviewFixture(),ui=mountReview(store);t.after(()=>ui.restore());await ui.openReview(key);
 const form=reviewForm(ui.host.innerHTML,key),tooltip=form.match(/Refusal against their own goals\?<span class="hint-text"[\s\S]*?<\/span><\/span>/)?.[0];
 assert.ok(tooltip);assert.ok(tooltip.includes(`href="${RAI}#page=232"`));assert.match(tooltip,/RAI E0800 counts a refusal only when/);
});

test('explicit Started and Stopped controls are available before collapsed history and require entered dates',async t=>{
 const {store,key}=reviewFixture(),orders=copy(store.orders),ui=mountReview(store);t.after(()=>ui.restore());await ui.openReview(key);
 let form=reviewForm(ui.host.innerHTML,key),dates=form.match(/<section class="mini-section manual-gdr-dates">[\s\S]*?<\/section>/)?.[0];
 assert.ok(dates);assert.match(dates,/data-mark-date-type="started"/);assert.match(dates,/Set Started first/);
 assert.ok(form.indexOf(dates)<form.indexOf('<details class="resident-history"'));assert.match(form,/<details class="resident-history"[^>]*>/);
 assert.doesNotMatch(form.match(/<details class="resident-history"[^>]*>/)[0],/ open/);
 await ui.click({markResident:key,markDrug:'sertraline',markDateType:'started',markStarted:''});
 assert.equal(ui.node('mark-type').value,'started');assert.equal(ui.node('mark-date').value,'');
 await ui.submit('mark-form');assert.equal(ui.app.getStore().marks.length,0);assert.equal(ui.node('mark-dialog').open,true);
 ui.node('mark-date').value='2026-09-19';await ui.submit('mark-form');assert.equal(ui.node('mark-dialog').open,false);
 form=reviewForm(ui.host.innerHTML,key);assert.match(form,/data-mark-date-type="stopped"/);
 await ui.click({markResident:key,markDrug:'sertraline',markDateType:'stopped'});
 assert.equal(ui.node('mark-type').value,'stopped');assert.equal(ui.node('mark-date').value,'');
 await ui.submit('mark-form');assert.equal(ui.app.getStore().marks.length,1);assert.equal(ui.node('mark-dialog').open,true);
 ui.node('mark-date').value='2026-12-10';await ui.submit('mark-form');
 assert.deepEqual(ui.app.getStore().marks.map(mark=>[mark.type,mark.date]),[['started','2026-09-19'],['stopped','2026-12-10']]);
 assert.deepEqual(ui.app.getStore().orders,orders);assert.match(reviewForm(ui.host.innerHTML,key),/Manual GDR course stopped/);
});

for(const type of ['started','stopped'])test(`editing an explicit ${type} date changes that mark in place and preserves every other mark`,async t=>{
 const {store,key}=reviewFixture();
 const started=Model.addMark(store,{residentKey:key,drugKey:'sertraline',type:'started',date:'2026-09-19',author:'Test User'});
 Model.addMark(store,{residentKey:key,drugKey:'sertraline',type:'gdr-attempt',date:'2026-10-20',author:'Test User'});
 const stopped=Model.addMark(store,{residentKey:key,drugKey:'sertraline',type:'stopped',date:'2026-12-10',author:'Test User'});
 const secondKey=Object.keys(store.residents)[1];Model.addMark(store,{residentKey:secondKey,drugKey:'quetiapine',type:'started',date:'2026-09-19',author:'Test User'});
 const target=type==='started'?started:stopped,before=copy(store.marks),orders=copy(store.orders),newDate=type==='started'?'2026-09-18':'2026-12-11';
 const ui=mountReview(store);t.after(()=>ui.restore());await ui.openReview(key);
 const form=reviewForm(ui.host.innerHTML,key);assert.ok(form.includes(`data-edit-mark="${target.id}"`));
 await ui.click({markResident:key,markDrug:'sertraline',markDateType:type,editMark:target.id});
 assert.equal(ui.node('mark-title').textContent,`Edit ${type==='started'?'Started':'Stopped'} date`);
 assert.equal(ui.node('mark-type').value,type);assert.equal(ui.node('mark-type').disabled,true);assert.equal(ui.node('mark-date').value,target.date);
 ui.node('mark-date').value=newDate;await ui.submit('mark-form');
 const after=ui.app.getStore().marks;assert.equal(after.length,before.length);assert.deepEqual(after.filter(mark=>mark.id!==target.id),before.filter(mark=>mark.id!==target.id));
 assert.deepEqual(after.find(mark=>mark.id===target.id),{...target,date:newDate});assert.deepEqual(ui.app.getStore().orders,orders);
 assert.equal(ui.node('mark-dialog').open,false);
});

test('manual date button accessible names include their visible add labels and entered dates',async()=>{
 for(const phase of ['not-started','started','stopped']){
  const {store,key}=reviewFixture();
  if(phase!=='not-started')Model.addMark(store,{residentKey:key,drugKey:'sertraline',type:'started',date:'2026-09-19',author:'Test User'});
  if(phase==='stopped')Model.addMark(store,{residentKey:key,drugKey:'sertraline',type:'stopped',date:'2026-12-10',author:'Test User'});
  const ui=mountReview(store);
  try{
   await ui.openReview(key);
   const buttons=[...reviewForm(ui.host.innerHTML,key).matchAll(/<button\b([^>]*data-mark-date-type="(?:started|stopped)"[^>]*)>([\s\S]*?)<\/button>/g)];
   assert.equal(buttons.length,phase==='not-started'?1:2);
   for(const [,attributes,content]of buttons){
    const visible=content.replace(/<[^>]*>/g,'').trim();
    const name=attributes.match(/aria-label="([^"]+)"/)?.[1];
    assert.ok(name,'the date control has an accessible name');assert.ok(visible.trim(),'the date control has visible text');assert.doesNotMatch(content,/role="tooltip"/,'the tooltip is a description outside the button label');
    assert.ok(name.toLowerCase().includes(visible.trim().toLowerCase()),`${phase}: accessible name "${name}" includes visible "${visible}"`);
   }
  }finally{ui.restore();}
 }
});

test('saving Stopped clears the last GDR flag while keeping the opened dashboard resident and its editable dates until Close',async t=>{
 const store=manualUiStore(),key=Object.keys(store.residents)[0];store.facility.name='Lodestone Commons';
 Model.addMark(store,{residentKey:key,drugKey:'sertraline',type:'started',date:'2023-01-01',author:'Test User'});
 const before=Model.psychotropics(store,key).rows.find(row=>row.drugKey==='sertraline');
 assert.equal(before.flags.length,1,'the resident begins with only a GDR reminder');assert.match(before.flags[0].type,/gdr/);
 const ui=mountReview(store);t.after(()=>ui.restore());
 const medsOnly=()=>ui.host.innerHTML.match(new RegExp(`<div class="resident-review resident-meds-only" data-meds-only="${key}">[\\s\\S]*?<div class="review-actions">[\\s\\S]*?</div></div>`))?.[0];
 await ui.click({resident:key,surface:'psychotropics',medicationDrug:'sertraline'});assert.ok(medsOnly(),'the medication detail remains open without an unnecessary DICE form');
 await ui.click({markResident:key,markDrug:'sertraline',markDateType:'stopped'});
 ui.node('mark-date').value='2026-12-10';await ui.submit('mark-form');
 const saved=ui.app.getStore(),row=Model.psychotropics(saved,key).rows.find(item=>item.drugKey==='sertraline'),stop=saved.marks.find(mark=>mark.type==='stopped'&&mark.residentKey===key);
 assert.equal(row.gdrStopped,true);assert.equal(row.gdr,null);assert.deepEqual(row.flags,[]);
 const retained=medsOnly();assert.ok(retained);
 assert.match(retained,/data-mark-date-type="started"/);assert.match(retained,/data-mark-date-type="stopped"/);
 assert.ok(retained.includes(`data-edit-mark="${stop.id}"`));assert.match(retained,/Manual GDR course stopped/);
 assert.ok(ui.host.innerHTML.includes(`data-resident="${key}" data-surface="psychotropics"`),'the expanded resident remains in the dashboard table');
 await ui.closeReview(key);
 assert.ok(!ui.host.innerHTML.includes(`data-review-form="${key}"`));assert.ok(!ui.host.innerHTML.includes(`data-meds-only="${key}"`));
 assert.ok(!ui.host.innerHTML.includes(`data-resident="${key}" data-surface="psychotropics"`),'the flag-free row leaves the dashboard after Close');
});
