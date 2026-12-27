import assert from 'node:assert/strict';
import {test} from 'node:test';
import {mountApp} from '../src/ui.mjs';
import * as M from '../src/model.mjs';

function fixture({reviewed=true,medications=true}={}){
  const store=M.createStore({facility:{id:'REVIEW-TEST',name:'Lodestone Commons'}}),key=M.residentKey(store.facility.id,'TESTRES01');
  store.residents[key]={key,pccId:'TESTRES01',name:'Test, Resident 01',unit:'Unit 1',room:'102',longStay:false};
  store.coverage.behaviors=[{from:'2026-10-01',to:'2026-11-14'}];
  const add=(date,time,name,intervention='Provide Comfort',outcome='Better')=>store.behaviors.push({key:'entry-'+store.behaviors.length,residentKey:key,date,time,behaviors:[name],interventions:[{name:intervention,outcome}],documentedBy:'Test User'});
  add('2026-10-20','09:00','Pacing');add('2026-11-07','09:00','Refusing Care');
  add('2026-11-09','17:00','Hitting Others','Provide Comfort','Same');
  add('2026-11-12','09:00','Hitting Others','Redirect and Reapproach');
  add('2026-11-13','09:00','Refusing Care');add('2026-11-14','09:00','Pacing');
  add('2026-11-14','23:00','No Behaviors Observed','Not Applicable',null);
  if(reviewed)M.appendReview(store,{residentKey:key,savedAt:'2026-11-10T17:00:00.000Z',reviewedThrough:'2026-11-10T12:00:00',author:'Test User'});
  if(medications){
    store.coverage.orders=[{from:'2026-11-14',to:'2026-11-14'}];
    const order={residentKey:key,drugName:'Quetiapine',strength:'25 mg',frequency:'at bedtime',prn:true,revisionDate:'2025-01-01',snapshotDate:'2026-11-14',seenOn:['2026-11-14'],psychotropicClass:'antipsychotic',status:'Active',orderText:'Quetiapine 25 mg at bedtime PRN'};
    order.key=M.orderKey(order);store.orders.push(order);
  }
  return {store,key};
}
async function opened(store,key){
  const listeners=new Map(),nodes=new Map(),element={innerHTML:'',contains:()=>true,querySelectorAll:()=>[],querySelector:()=>null,addEventListener(type,fn){listeners.set(type,fn);},removeEventListener(){}};
  globalThis.location={hash:'#dashboard'};globalThis.window={addEventListener(){},removeEventListener(){}};
  globalThis.document={getElementById:id=>nodes.get(id)??null};globalThis.requestAnimationFrame=()=>{};
  const app=mountApp({store,element,status:{sample:true}}),click=dataset=>listeners.get('click')({target:{closest:()=>({dataset,disabled:false})}});
  await click({resident:key,surface:'dashboard'});
  return {app,element,nodes,listeners,click,form:()=>{const html=element.innerHTML,start=html.indexOf('<form class="resident-review"');return html.slice(start,html.indexOf('</form>',start));}};
}
const plain=html=>html.replace(/<span class="hint-text"[\s\S]*?<\/span><\/span>/g,'').replace(/<[^>]*>/g,' ').replace(/\s+/g,' ').trim();

test('opened resident names the directed event and shows reviewed overview plus labeled source facts',async t=>{
  const {store,key}=fixture(),ui=await opened(store,key);t.after(()=>ui.app.destroy());const form=ui.form();
  assert.ok(form.includes('Last review Nov 10 · 3 behaviors since'));
  assert.ok(form.includes('Unit 1 · 102'));
  assert.ok(form.includes('Hitting Others charted Nov 12, 9:00 AM. Toward another resident?'));
  assert.ok(!form.includes('Pacing charted Nov 14'));
  const glance=form.slice(form.indexOf('<section class="resident-at-a-glance"'),form.indexOf('<details class="resident-history"'));
  assert.ok(glance.includes('<b>This week:</b> 4 behaviors · 1 last week'));
  assert.ok(glance.includes('<b>Most often:</b> 9 AM to 1 PM · 5 of 6'));
  assert.ok(glance.includes('<b>Psychotropics:</b> Quetiapine'));
  assert.match(glance,/class="hint wine strong"[^>]*>PRN past 14 days/);
  assert.match(glance,/class="hint wine strong"[^>]*>PRN past 14 days/);assert.ok(!glance.includes('>GDR overdue'),'PRN orders have no GDR flag');
  assert.ok(!form.includes('Better was charted'));
  assert.ok(!form.includes('class="review-draft-status"'));
  const history=form.match(/<details class="resident-history"[^>]*>([\s\S]*?)<\/details>/);assert.ok(history);assert.ok(!history[0].slice(0,history[0].indexOf('>')).includes(' open'));assert.ok(history[1].includes('class="earlier-review"'));assert.ok(!form.replace(history[0],'').includes('class="earlier-review"'));
});

test('first-review overview, numbered questions and semantic statuses use the exact fixes-sheet copy',async t=>{
  const {store,key}=fixture({reviewed:false}),ui=await opened(store,key);t.after(()=>ui.app.destroy());
  const form=ui.form();assert.ok(form.includes('First review · 6 behaviors since Oct 16'));
  for(const label of ['1. What happened?','2. What might be causing it?','3. What can we do to help?','4. How will we know it helped?'])assert.ok(form.includes(label),label);
  assert.ok(form.includes('No context</span>'));assert.ok(form.includes('0 of 9 checked</span>'));
  assert.ok(form.includes('Check care plan for Provide Comfort</span>'));assert.ok(form.includes('Not saved</span>'));
  assert.ok(!/>(Done|In progress|Not started)<\/span>/.test(form));
  const statusId=`review-${encodeURIComponent(key)}-status-0`,node={textContent:''};ui.nodes.set(statusId,node);
  ui.listeners.get('input')({target:{dataset:{reviewKey:key,reviewField:'context'},value:'Test context'}});
  assert.equal(node.textContent,'Context added','Typing updates the semantic status without replacing the focused form.');
});

test('question one counts real behavior names and question three names the helped intervention and need',async t=>{
  const {store,key}=fixture(),ui=await opened(store,key);t.after(()=>ui.app.destroy());let form=ui.form();
  assert.ok(form.includes('<p class="resident-behavior-counts">Hitting Others 2 · Pacing 2 · Refusing Care 2</p>'));
  assert.ok(form.includes('Provide Comfort helped 4 of 5 times.'));
  assert.ok(form.includes('Points to pain or discomfort.'));
  assert.ok(form.includes('Provide Comfort on care plan and Kardex'));
  assert.ok(!form.includes('Worked best:'));assert.ok(!form.includes('No Worsened outcome charted'));
  assert.ok(form.includes(`data-all-interventions="${key}">`),'All interventions starts closed.');
  await ui.click({reviewKey:key,reviewNext:'0'});
  await ui.listeners.get('change')({target:{dataset:{reviewKey:key,investigate:'pain'},checked:true}});
  await ui.click({reviewKey:key,reviewNext:'1'});form=ui.form();assert.ok(form.includes('1 of 9 checked</span>'));
  await ui.listeners.get('change')({target:{dataset:{reviewKey:key,reviewCheck:'carePlanKardex'},checked:true}});
  await ui.click({reviewKey:key,reviewQuestion:'2'});assert.ok(ui.form().includes('On care plan</span>'));
});

test('an intervention needs three tries and strictly more Better than Worsened outcomes',()=>{
  const result=(name,tried,better,worsened)=>({name,tried,better,worsened,betterRate:better/tried});
  const choose=(...rows)=>M.workedBest({rows})?.name??null;
  assert.equal(choose(result('Toilet',5,0,5)),null);
  assert.equal(choose(result('Toilet',4,2,2)),null);
  assert.equal(choose(result('Toilet',3,0,0)),null);
  assert.equal(choose(result('Toilet',2,2,0)),null);
  const qualifies=result('Provide Comfort',3,2,1);
  assert.equal(choose(qualifies),'Provide Comfort');
  assert.equal(choose(qualifies,result('Toilet',6,4,1)),'Toilet');
  assert.equal(choose(result('Toilet',8,2,3),result('Provide Comfort',10,1,0)),'Provide Comfort');
});

test('question three keeps the outcomes visible without recommending a tied intervention',async t=>{
  const {store,key}=fixture();
  const outcomes=['Better','Better','Same','Worsened','Worsened'];
  for(const row of store.behaviors)for(const intervention of row.interventions){
    if(intervention.name==='Provide Comfort')intervention.outcome=outcomes.shift();
  }
  assert.equal(outcomes.length,0);
  const ui=await opened(store,key);t.after(()=>ui.app.destroy());
  const form=ui.form();
  assert.ok(form.includes('None yet'));
  assert.ok(form.includes('at least 3 tries and more Better than Worsened outcomes'));
  assert.ok(form.includes('Check care plan</span>'));
  assert.ok(form.includes('On care plan and Kardex'));
  assert.ok(form.includes('Provide Comfort was followed by Worsened 2 of 5 times.'));
  assert.ok(form.includes('<td>Provide Comfort</td>'));
  assert.doesNotMatch(form,/worked-best|Provide Comfort helped|Points to pain or discomfort|Check care plan for/);
});

test('refusal and bathing branches remain conditional and evaluation body contains only Note',async t=>{
  const {store,key}=fixture(),ui=await opened(store,key);t.after(()=>ui.app.destroy());
  assert.ok(ui.form().includes('Refusal against their own goals?'));
  assert.ok(!ui.form().includes('>At bathing?</span>'));
  await ui.click({reviewKey:key,reviewAnswer:'refusalAgainstGoals',answer:'yes'});
  assert.ok(ui.form().includes('>At bathing?</span>'));
  await ui.click({reviewKey:key,reviewAnswer:'atBathing',answer:'yes'});
  assert.ok(ui.form().includes('Bathing Without a Battle'));
  await ui.click({reviewKey:key,reviewQuestion:'3'});
  const form=ui.form(),id=`review-${encodeURIComponent(key)}-question-3`,part=form.slice(form.indexOf(`id="${id}"`),form.indexOf('<div class="review-actions"'));
  assert.ok(part.includes('<span>Note</span>'));assert.ok(!part.includes('Since Nov 10:'));assert.ok(!part.includes('Not reviewed yet'));
  assert.ok(form.includes('Since Nov 10: 3 behaviors · Better 3 of 3</span>'));
});

test('missing medication reports hide their line and incomplete weeks stay unknown',async t=>{
  const {store,key}=fixture({medications:false});store.coverage.behaviors=[{from:'2026-10-01',to:'2026-11-05'},{from:'2026-11-07',to:'2026-11-11'},{from:'2026-11-13',to:'2026-11-14'}];
  const ui=await opened(store,key);t.after(()=>ui.app.destroy());const form=ui.form(),glance=form.slice(form.indexOf('<section class="resident-at-a-glance"'),form.indexOf('<details class="resident-history"'));
  assert.ok(!glance.includes('Psychotropics:'));assert.ok(glance.includes('PCC Behavior Monitoring report coverage'));
  assert.ok(!plain(glance).includes('0 behaviors'));
});

test('stale medication flags retain existing grey tones in the resident summary',async t=>{
  const {store,key}=fixture();store.coverage.orders=[{from:'2026-11-01',to:'2026-11-01'}];store.orders[0].snapshotDate='2026-11-01';store.orders[0].seenOn=['2026-11-01'];
  const ui=await opened(store,key);t.after(()=>ui.app.destroy());const form=ui.form(),glance=form.slice(form.indexOf('<section class="resident-at-a-glance"'),form.indexOf('<details class="resident-history"'));
  assert.match(glance,/class="hint quiet"[^>]*>PRN past 14 days/);assert.ok(!glance.includes('hint wine'));
});
