import assert from 'node:assert/strict';
import {test} from 'node:test';
import {mountApp} from '../src/ui.mjs';
import * as Model from '../src/model.mjs';

function mount(store){
  const listeners=new Map(),element={innerHTML:'',contains:()=>true,querySelectorAll:()=>[],querySelector:()=>null,addEventListener(type,handler){listeners.set(type,handler);},removeEventListener(){}};
  globalThis.location={hash:'#dashboard'};globalThis.window={addEventListener(){},removeEventListener(){}};
  globalThis.document={getElementById:()=>element};globalThis.requestAnimationFrame=()=>{};
  const app=mountApp({store,element,status:{sample:true}});
  return {app,element,click(dataset){return listeners.get('click')({target:{closest:()=>({dataset,disabled:false})}});},change(control,value){return listeners.get('change')({target:{dataset:{control},value}});}};
}
function fixture(){
  const store=Model.createStore({facility:{id:'COMMONS',name:'Lodestone Commons'}});
  store.coverage.behaviors=[{from:'2026-09-01',to:'2026-11-14'}];
  const resident=(n,date)=>{
    const pccId='TESTRES'+String(n).padStart(2,'0'),key=Model.residentKey(store.facility.id,pccId);
    store.residents[key]={key,pccId,name:'Test, Resident '+String(n).padStart(2,'0'),unit:'Unit 1',room:'101',longStay:false};
    Model.appendReview(store,{residentKey:key,savedAt:date+'T12:00:00.000Z',reviewedThrough:date+'T12:00:00',author:'Test User',note:'Reviewed in PCC.'});
    return key;
  };
  const keys=[resident(1,'2026-11-04'),resident(2,'2026-10-15'),resident(3,'2026-11-01'),resident(4,'2026-11-10')];
  const row=(key,date,n)=>store.behaviors.push({key:'test-behavior-'+store.behaviors.length,residentKey:key,date,time:'09:00',behaviors:Array(n).fill('Pacing'),interventions:[{name:'Provide Comfort',outcome:'Better'}]});
  row(keys[0],'2026-11-03',1);row(keys[0],'2026-11-05',2);
  row(keys[1],'2026-10-14',2);row(keys[1],'2026-10-16',1);
  row(keys[2],'2026-10-31',1);row(keys[2],'2026-11-02',1);
  return {store,keys};
}
const card=html=>html.slice(html.indexOf('<section class="card" id="outcomes">'),html.indexOf('<section class="card" id="behaviors-over-time">'));
const stableCard=html=>card(html).replace(/bms-tip-\d+/g,'bms-tip-ID');

test('Outcomes renders between quality and trend with ordered counts, one wine After and complete rule hover',t=>{
  const {store,keys}=fixture(),ui=mount(store);t.after(()=>ui.app.destroy());
  const html=ui.element.innerHTML,outcomes=card(html);
  assert.ok(html.indexOf('id="quality-measure"')<html.indexOf('id="outcomes"'));
  assert.ok(html.indexOf('id="outcomes"')<html.indexOf('id="behaviors-over-time"'));
  assert.ok(outcomes.includes("Since each resident's last review"));
  assert.ok(outcomes.includes('<strong>1 of 3</strong> reviewed residents had fewer behaviors after review · 1 the same · 1 more'));
  assert.ok(outcomes.includes('Not counted yet: 1 reviewed in the last 7 days'));
  assert.deepEqual([...outcomes.matchAll(/data-outcome-resident="([^"]+)"/g)].map(match=>match[1]),keys.slice(0,3));
  assert.equal((outcomes.match(/class="num wine strong"/g)||[]).length,1);
  assert.ok(outcomes.includes('<th>Resident</th><th>Reviewed</th><th class="num">Days each side</th><th class="num">Before</th><th class="num">After</th>'));
  assert.match(outcomes,/role="tooltip"><strong>Outcomes<\/strong>Behaviors charted/);
  assert.ok(outcomes.includes('up to 30. The review day itself is left out.'));
  assert.ok(outcomes.includes('reports cover every date on both sides. Fewer behaviors after a review can have other causes.</span>'));
  assert.ok(!outcomes.includes('data-period='));
});

test('Outcomes is independent of both timeframe controls and trend filters',async t=>{
  const {store,keys}=fixture(),ui=mount(store);t.after(()=>ui.app.destroy());
  const before=stableCard(ui.element.innerHTML);
  await ui.click({periodScope:'glance',period:'7'});assert.equal(stableCard(ui.element.innerHTML),before);
  await ui.click({periodScope:'trend',period:'90'});assert.equal(stableCard(ui.element.innerHTML),before);
  await ui.change('trend-resident',keys[1]);await ui.change('trend-behavior','Pacing');await ui.change('trend-unit','Unit 1');
  assert.equal(stableCard(ui.element.innerHTML),before);
});

test('Outcomes chevron opens and closes the same resident review even without a flagged Residents row',async t=>{
  const {store,keys}=fixture(),key=keys[2],ui=mount(store);t.after(()=>ui.app.destroy());
  assert.ok(!Model.residentReviewList(store).some(row=>row.key===key),'The test resident has no post-review flags.');
  await ui.click({resident:key,surface:'outcomes'});
  let outcomes=card(ui.element.innerHTML);
  assert.ok(outcomes.includes(`data-review-form="${key}"`));
  assert.ok(outcomes.includes('resident-one-column'));assert.ok(outcomes.includes('What happened?'));
  assert.ok(outcomes.includes(`data-surface="outcomes" aria-label="Close Test, Resident 03" aria-expanded="true"`));
  assert.ok(outcomes.includes('class="detail-row"><td colspan="6">'));
  await ui.click({resident:key,surface:'outcomes'});outcomes=card(ui.element.innerHTML);
  assert.ok(!outcomes.includes(`data-review-form="${key}"`));
});

test('Outcomes hides with no reviews, shows pending-only buildings, and omits empty fact and pending clauses',t=>{
  const {store,keys}=fixture();store.reviews=[];
  const hidden=mount(store);t.after(()=>hidden.app.destroy());assert.ok(!hidden.element.innerHTML.includes('id="outcomes"'));
  const pending=fixture().store;pending.behaviors=[];pending.coverage.behaviors=[];
  const waiting=mount(pending);t.after(()=>waiting.app.destroy());
  assert.ok(waiting.element.innerHTML.includes('id="outcomes"'));assert.ok(waiting.element.innerHTML.includes('No reviewed residents counted yet.'));
  assert.ok(waiting.element.innerHTML.includes('Not counted yet: 4 without reports on both sides'));
  assert.ok(!waiting.element.innerHTML.includes('0 reviewed in the last 7 days'));
  const same=fixture().store;same.reviews=same.reviews.filter(review=>review.residentKey===keys[2]);
  const equal=mount(same);t.after(()=>equal.app.destroy());const outcomes=card(equal.element.innerHTML);
  assert.ok(outcomes.includes('<p class="trend-facts">1 the same</p>'));assert.ok(!outcomes.includes('0 more'));assert.ok(!outcomes.includes('0 of'));assert.ok(!outcomes.includes('Not counted yet:'));
});

test('Outcomes escapes supplied resident text and explains missing coverage alongside recent reviews',t=>{
  const {store,keys}=fixture();store.residents[keys[0]].name='<img src=x onerror=alert(1)>';
  const escaped=mount(store);t.after(()=>escaped.app.destroy());const outcomes=card(escaped.element.innerHTML);
  assert.ok(!outcomes.includes('<img src=x'));assert.ok(outcomes.includes('&lt;img src=x onerror=alert(1)&gt;'));
  const missing=fixture().store;missing.coverage.behaviors=[{from:'2026-10-20',to:'2026-11-14'}];
  const gap=mount(missing);t.after(()=>gap.app.destroy());
  assert.ok(card(gap.element.innerHTML).includes('Not counted yet: 1 reviewed in the last 7 days · 2 without reports on both sides'));
});
