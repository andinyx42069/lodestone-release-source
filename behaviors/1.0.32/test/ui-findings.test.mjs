import assert from 'node:assert/strict';
import {test} from 'node:test';
import {mountApp} from '../src/ui.mjs';
import * as Model from '../src/model.mjs';
import {createSample} from '../src/sample.mjs';

function mount(store=createSample(),{view='dashboard',status={},...options}={}){
  const listeners=new Map(),nodes=new Map(),saveButtons=new Map();
  const element={innerHTML:'',contains:()=>true,querySelectorAll:selector=>selector==='[data-review-save]'?[...saveButtons.values()]:[],querySelector:()=>null,addEventListener(type,fn){listeners.set(type,fn);},removeEventListener(){}};
  globalThis.location={hash:'#'+view};globalThis.window={addEventListener(){},removeEventListener(){}};
  globalThis.document={getElementById:id=>nodes.get(id)??null};globalThis.requestAnimationFrame=()=>{};
  const app=mountApp({store,element,status:{sample:true,...status},onEnsureUser:()=> 'Test User',...options});
  const click=dataset=>listeners.get('click')({target:{closest:()=>({dataset,disabled:false})}});
  const change=(control,value)=>listeners.get('change')({target:{dataset:{control},value}});
  return {app,element,listeners,nodes,saveButtons,click,change,open:key=>click({resident:key,surface:'dashboard'}),input:(key,value)=>listeners.get('input')({target:{dataset:{reviewKey:key,reviewField:'context'},value}}),check:(key,checked)=>listeners.get('change')({target:{dataset:{reviewKey:key,investigate:'pain'},checked}}),submit:key=>listeners.get('submit')({target:{dataset:{reviewForm:key}},preventDefault(){}})};
}
const fact=html=>html.split('id="behaviors-over-time"')[1].match(/<p class="trend-facts">([\s\S]*?)<\/p>/)?.[1]??'';
const residentByNumber=(store,number)=>Object.values(store.residents).find(r=>r.name===`Test, Resident ${String(number).padStart(2,'0')}`);

test('Section E explains incomplete coverage, rejects overlapping prior windows and names Agitated distinct days',async t=>{
  const store=createSample(),ui=mount(store,{view:'section-e'});t.after(()=>ui.app.destroy());
  await ui.change('ard','2026-11-16');assert.match(ui.element.innerHTML,/class="footnote quiet section-e-coverage">Reports cover Sep 1 to Nov 14\./);
  await ui.change('ard','2026-08-31');assert.match(ui.element.innerHTML,/Reports cover Sep 1 to Nov 14\./);
  await ui.change('ard','2026-11-14');
  for(const prior of ['2026-11-10','2026-11-15']){await ui.change('prior-ard',prior);assert.match(ui.element.innerHTML,/class="footnote quiet section-e-prior-warning">Prior ARD must be before Nov 8\./);assert.ok(!ui.element.innerHTML.includes('<strong>2 · Worse</strong>'));}
  await ui.change('prior-ard','2026-11-07');assert.ok(!ui.element.innerHTML.includes('section-e-prior-warning'));
  const agitated=residentByNumber(store,7);await ui.change('section-resident',agitated.key);
  assert.match(ui.element.innerHTML,/Check the note: Agitated, 4 days/);assert.match(ui.element.innerHTML,/Agitated alone isn&#39;t an E0200 behavior/);
  const e0200c=ui.element.innerHTML.split('<b>E0200C</b>')[1].split('</tr>')[0];assert.ok(!e0200c.includes('Agitated'));assert.match(e0200c,/0 · Not exhibited/);
});

test('trend facts use singular, a single empty message and no comparison for All dates',async t=>{
  const store=Model.createStore({facility:{id:'COMMONS',name:'Lodestone Commons'}}),key=Model.residentKey('COMMONS','TESTRES01');
  store.residents[key]={key,pccId:'TESTRES01',name:'Test, Resident 01',unit:'Unit 1',room:'101',longStay:false};store.coverage.behaviors=[{from:'2026-09-01',to:'2026-11-14'}];
  store.behaviors=[{key:'entry-1',residentKey:key,date:'2026-11-14',time:'12:00',behaviors:['Pacing'],interventions:[]}];
  const ui=mount(store);t.after(()=>ui.app.destroy());assert.match(fact(ui.element.innerHTML),/^1 behavior · 0 the 30 days before/);assert.ok(!fact(ui.element.innerHTML).includes('1 behaviors'));
  await ui.click({periodScope:'trend',period:'all'});assert.match(fact(ui.element.innerHTML),/^1 behavior · most on Nov 14/);assert.ok(!fact(ui.element.innerHTML).includes('days before'));
  await ui.change('trend-behavior','Wandering');assert.equal(fact(ui.element.innerHTML),'No behaviors charted');
});

test('chart x-axis labels use month names and append a year only outside the browser current year',t=>{
  const axisLabels=html=>[...html.split('id="behaviors-over-time"')[1].split('</svg>')[0].matchAll(/<text class="axis-label"[^>]*text-anchor="middle">([^<]+)<\/text>/g)].map(match=>match[1]);
  const sample=mount(createSample());t.after(()=>sample.app.destroy());
  assert.deepEqual(axisLabels(sample.element.innerHTML),['Oct 16','Oct 19','Oct 22','Oct 25','Oct 28','Oct 31','Nov 3','Nov 6','Nov 9','Nov 12']);
  const store=Model.createStore({facility:{id:'COMMONS',name:'Lodestone Commons'}}),key=Model.residentKey('COMMONS','TESTRES01');
  store.residents[key]={key,pccId:'TESTRES01',name:'Test, Resident 01',unit:'Unit 1',room:'101',longStay:false};store.coverage.behaviors=[{from:'2025-12-01',to:'2026-01-14'}];
  store.behaviors=['2025-12-31','2026-01-14'].map((date,index)=>({key:'entry-'+index,residentKey:key,date,time:'12:00',behaviors:['Pacing'],interventions:[]}));
  const crossed=mount(store);t.after(()=>crossed.app.destroy());
  assert.deepEqual(axisLabels(crossed.element.innerHTML),['Dec 16, 2025','Dec 19, 2025','Dec 22, 2025','Dec 25, 2025','Dec 28, 2025','Dec 31, 2025','Jan 3','Jan 6','Jan 9','Jan 12']);
});

test('opened resident long-stay mark is checked and can be cleared without losing the resident',async t=>{
  const store=createSample(),resident=Object.values(store.residents).find(r=>r.longStay),ui=mount(store);t.after(()=>ui.app.destroy());await ui.open(resident.key);
  assert.ok(ui.element.innerHTML.includes(`data-long-stay="${resident.key}" aria-label="Long stay: ${resident.name}" checked`));
  await ui.listeners.get('change')({target:{dataset:{longStay:resident.key},checked:false}});
  assert.equal(ui.app.getStore().residents[resident.key].longStay,false);assert.ok(ui.element.innerHTML.includes(`data-review-form="${resident.key}"`));
  assert.ok(!ui.element.innerHTML.includes(`data-long-stay="${resident.key}" aria-label="Long stay: ${resident.name}" checked`));
});

test('Save review requires a Q2 check and a busy-status update never enables an empty review',async t=>{
  const store=createSample(),key=Object.keys(store.residents)[0],before=store.reviews.length,ui=mount(store);t.after(()=>ui.app.destroy());await ui.open(key);
  assert.ok(ui.element.innerHTML.includes(`data-review-save="${key}" disabled`));assert.match(ui.element.innerHTML,/Check at least one in question 2\./);
  const save={dataset:{reviewSave:key},disabled:true,closest:()=>null};ui.saveButtons.set(key,save);
  ui.input(key,'Context alone is not a completed review.');await ui.submit(key);assert.equal(ui.app.getStore().reviews.length,before);
  ui.app.updateStatus({busy:true});ui.app.updateStatus({busy:false});assert.equal(save.disabled,true);
  await ui.check(key,true);assert.equal(save.disabled,false);await ui.check(key,false);assert.equal(save.disabled,true);
  await ui.check(key,true);await ui.submit(key);assert.equal(ui.app.getStore().reviews.length,before+1);assert.equal(ui.app.getStore().reviews.at(-1).investigated.pain,true);
});

test('review eligibility is rechecked after asynchronous signing instead of saving a newly empty draft',async t=>{
  const store=createSample(),key=Object.keys(store.residents)[0],before=store.reviews.length;let release;
  const signing=new Promise(resolve=>{release=resolve;}),ui=mount(store,{onEnsureUser:()=>signing});t.after(()=>ui.app.destroy());await ui.open(key);await ui.check(key,true);
  const saving=ui.submit(key);await Promise.resolve();await ui.check(key,false);release('Test User');await saving;
  assert.equal(ui.app.getStore().reviews.length,before);assert.ok(ui.element.innerHTML.includes(`data-review-form="${key}"`),'an ineligible draft stays open');
  await ui.app.flushReviewDrafts();assert.equal(Model.getReviewDraft(ui.app.getStore(),key).investigated.pain,false);
});

test('busy state disables existing Close and Discard controls and read-only still allows Close',async t=>{
  const ui=mount(),close={disabled:false},requestDiscard={disabled:false},confirmDiscard={disabled:false};t.after(()=>ui.app.destroy());
  ui.element.querySelectorAll=selector=>selector==='[data-action="close-review"]'?[close]:selector.includes('[data-action="request-discard-review"]')?[requestDiscard,confirmDiscard]:[];
  ui.app.updateStatus({busy:true});assert.equal(close.disabled,true);assert.equal(requestDiscard.disabled,true);assert.equal(confirmDiscard.disabled,true);
  ui.app.updateStatus({busy:false,readOnly:true});assert.equal(close.disabled,false);assert.equal(requestDiscard.disabled,true);assert.equal(confirmDiscard.disabled,true);
  ui.app.updateStatus({readOnly:false});assert.equal(close.disabled,false);assert.equal(requestDiscard.disabled,false);assert.equal(confirmDiscard.disabled,false);
});

test('Close persists the current draft, inline No keeps it and only confirmed Yes deletes it',async t=>{
  const store=createSample(),key=Object.keys(store.residents)[0],ui=mount(store);t.after(()=>ui.app.destroy());await ui.open(key);ui.input(key,'Test context to keep');await ui.check(key,true);
  await ui.click({action:'close-review',key});assert.equal(Model.getReviewDraft(ui.app.getStore(),key).context,'Test context to keep');assert.ok(!ui.element.innerHTML.includes(`data-review-form="${key}"`));
  await ui.open(key);assert.ok(ui.element.innerHTML.includes('Test context to keep'));await ui.click({action:'request-discard-review',key});assert.match(ui.element.innerHTML,/Discard\?/);
  await ui.click({action:'keep-review-draft',key});assert.equal(Model.getReviewDraft(ui.app.getStore(),key).investigated.pain,true);
  await ui.click({action:'discard-review',key});assert.ok(Model.getReviewDraft(ui.app.getStore(),key),'Yes action without an active confirmation does not discard');
  await ui.click({action:'request-discard-review',key});await ui.click({action:'discard-review',key});assert.equal(Model.getReviewDraft(ui.app.getStore(),key),null);
});

test('the first unconnected real review warns about saving, and mode changes clear messages and update the footer',async t=>{
  const store=createSample(),key=Object.keys(store.residents)[0],ui=mount(store,{status:{sample:false}});t.after(()=>ui.app.destroy());await ui.open(key);await ui.check(key,true);await ui.submit(key);
  assert.match(ui.element.innerHTML,/global-notice wine" role="alert">Start saving to keep reviews\./);assert.ok(ui.app.getStore().reviews.length>store.reviews.length);
  ui.app.updateStatus({fileName:'Test Behaviors.json'});assert.ok(!ui.element.innerHTML.includes('Start saving to keep reviews.'));
  ui.app.showNotice('Test write failed',{error:true});ui.app.updateStatus({fileName:'Test Other Behaviors.json'});assert.ok(ui.element.innerHTML.includes('Test write failed'),'connecting a file does not clear a genuine write error');
  ui.app.updateStatus({sample:true});assert.ok(!ui.element.innerHTML.includes('Start saving to keep reviews.'));assert.match(ui.element.innerHTML,/1\.0\.32 · Sample/);
  ui.app.showNotice('Review saved.');ui.app.updateStatus({sample:false});assert.ok(!ui.element.innerHTML.includes('Review saved.'));assert.match(ui.element.innerHTML,/1\.0\.32 · Private development/);
});

test('support detail stays in a hover and closing the import dialog clears transient messages',async t=>{
  const ui=mount();t.after(()=>ui.app.destroy());ui.app.showNotice('Test <bad>& file.pdf is not the expected report.',{error:true,detail:'<technical support detail>'});
  assert.match(ui.element.innerHTML,/Test &lt;bad&gt;&amp; file\.pdf is not the expected report\./);assert.match(ui.element.innerHTML,/role="tooltip">&lt;technical support detail&gt;/);assert.ok(!ui.element.innerHTML.includes('<technical support detail>'));
  const note={textContent:'Old import failure',classList:{remove(){},add(){}}};ui.nodes.set('import-status',note);ui.nodes.set('add-reports-dialog',{close(){}});ui.nodes.set('import-add',{disabled:false});
  await ui.click({action:'close-import'});assert.equal(note.textContent,'');ui.app.updateStore(ui.app.getStore());assert.ok(!ui.element.innerHTML.includes('Test &lt;bad&gt;&amp; file.pdf is not the expected report.'));
  ui.app.showNotice('Another import failure',{error:true});ui.listeners.get('close')({target:{id:'add-reports-dialog'}});ui.app.updateStore(ui.app.getStore());assert.ok(!ui.element.innerHTML.includes('Another import failure'));
});

test('sample mode hides Start saving in both entry points and blocks stale save actions',async t=>{
  let saves=0;const ui=mount(createSample(),{onSave:()=>{saves++;}});t.after(()=>ui.app.destroy());assert.ok(!ui.element.innerHTML.includes('data-action="start-saving"'));
  await ui.click({action:'start-saving'});await ui.click({action:'connect-save'});assert.equal(saves,0);
  globalThis.location.hash='#settings';ui.app.destroy();const settings=mount(createSample(),{view:'settings'});t.after(()=>settings.app.destroy());assert.ok(!settings.element.innerHTML.includes('data-action="start-saving"'));
});

test('manual medication dates replace source uncertainty and entered older starts include their year',async t=>{
  const store=createSample(),ui=mount(store);t.after(()=>ui.app.destroy());const trazodone=residentByNumber(store,4),sertraline=residentByNumber(store,3);
  await ui.open(trazodone.key);assert.match(ui.element.innerHTML,/Aug 1, 2024/);assert.doesNotMatch(ui.element.innerHTML,/Before Oct 2|Last GDR not known/);assert.ok(!ui.element.innerHTML.includes('GDR overdue since Jul 31, 2025'));
  await ui.open(sertraline.key);const lastChange=ui.element.innerHTML.split('Sertraline')[1];assert.ok(lastChange);assert.ok(!ui.element.innerHTML.includes('changed between Oct 2 and Nov 14'));
  const known=Model.createStore({facility:{id:'COMMONS',name:'Lodestone Commons'}}),key=Model.residentKey('COMMONS','TESTRES01');known.residents[key]={key,pccId:'TESTRES01',name:'Test, Resident 01',unit:'Unit 1',room:'101',longStay:false};known.coverage.orders=[{from:'2024-07-01',to:'2024-07-01'},{from:'2024-08-01',to:'2024-08-01'},{from:'2026-11-14',to:'2026-11-14'}];
  const order=(drug,snapshot,seen)=>{const row={residentKey:key,drugName:drug,strength:'25 mg',frequency:'at bedtime',prn:false,revisionDate:snapshot,snapshotDate:snapshot,seenOn:seen,psychotropicClass:'antidepressant',status:'Active',orderText:drug+' 25 mg at bedtime'};row.key=Model.orderKey(row);return row;};
  known.orders=[order('Test medication','2024-07-01',['2024-07-01']),order('Trazodone','2024-08-01',['2024-08-01','2026-11-14'])];
  Model.addMark(known,{residentKey:key,drugKey:'trazodone',type:'started',date:'2024-08-01',author:'Test User'});
  const old=mount(known);t.after(()=>old.app.destroy());await old.click({resident:key,surface:'psychotropics'});assert.ok(old.element.innerHTML.includes('Aug 1, 2024'),'entered starts outside the reports’ year include their year');
});
