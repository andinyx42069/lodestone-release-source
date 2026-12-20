import assert from 'node:assert/strict';
import {test} from 'node:test';
import {mountApp} from '../src/ui.mjs';
import {createStore} from '../src/model.mjs';
import {createSample} from '../src/sample.mjs';

function render(store,view='dashboard'){
  const element={innerHTML:'',addEventListener(){},removeEventListener(){}};
  globalThis.location={hash:`#${view}`};
  globalThis.window={addEventListener(){},removeEventListener(){}};
  globalThis.document={getElementById:()=>element};
  const app=mountApp({store,element});
  const html=element.innerHTML;
  app.destroy();
  return html;
}

test('an empty long-stay quality table remains a named keyboard-reachable scroll region',()=>{
  const store=createSample();for(const resident of Object.values(store.residents))resident.longStay=false;
  const html=render(store),quality=html.split('id="quality-measure"')[1].split('</section>')[0];
  assert.match(quality,/<div class="table-scroll" tabindex="0" role="region" aria-label="Behavior quality measure charting support">/);
  assert.match(quality,/No marked long-stay residents with qualifying charting\./);
  assert.doesNotMatch(quality,/data-resident=/,'no resident records were invented to make the region reachable');
});

test('all requested pages render the canonical sample without losing source attribution',()=>{
  for(const view of ['dashboard','behavior-log','section-e','instructions','resources','settings','security','contact','about','licenses']){
    const html=render(createSample(),view);
    const uiMarkup=html.replace(/data:[^"'\s)]+/g,'[embedded asset]');
    assert.match(html,/Behavior Management System/);
    assert.match(html,/Lodestone Commons/);
    assert.match(html,/aria-current="page"/);
    assert.ok(!uiMarkup.includes('undefined'),`${view}: no undefined model values`);
    assert.ok(!uiMarkup.includes('NaN'),`${view}: no invalid numeric results`);
  }
});

test('empty, orders-only and stale-orders states render distinctly',()=>{
  assert.match(render(createStore()),/Start with a report/);
  const only=createSample();only.behaviors=[];only.coverage.behaviors=[];
  const orders=render(only);
  assert.match(orders,/No Behavior Monitoring report added/);
  assert.match(orders,/id="psychotropics"/);
  const stale=render(createSample({outdatedOrders:true}));
  assert.match(stale,/before behaviors through/);
  assert.match(stale,/on hold and do not count/);
  assert.match(stale,/0 need action/);
});

test('report-controlled strings are escaped in rendered facts and attributes',()=>{
  const sample=createSample(),resident=Object.values(sample.residents)[0];
  resident.name='<img src=x onerror=alert(1)>';
  sample.facility.name='<script>alert(1)</script>';
  sample.behaviors[0].behaviors=['<svg onload=alert(1)>'];
  for(const view of ['dashboard','behavior-log','section-e']){
    const html=render(sample,view);
    assert.ok(!html.includes('<img src=x'));
    assert.ok(!html.includes('<script>alert(1)'));
    assert.ok(!html.includes('<svg onload='));
    assert.match(html,/&lt;script&gt;alert\(1\)&lt;\/script&gt;/);
  }
});

test('Section E and review forms retain explicit coverage and review semantics',()=>{
  assert.match(render(createSample(),'section-e'),/including staff interviews/);
  const dashboard=render(createSample());
  assert.match(dashboard,/No Behaviors Observed|Residents with behaviors/);
  assert.match(dashboard,/compared with/);
  assert.match(dashboard,/Source:/);
});

test('Section E rejects malformed dates and distinguishes a cleared ARD from absent reports',async()=>{
  const listeners=new Map(),element={innerHTML:'',contains:()=>true,addEventListener(type,fn){listeners.set(type,fn);},removeEventListener(){}};
  globalThis.location={hash:'#section-e'};
  globalThis.window={addEventListener(){},removeEventListener(){}};
  globalThis.document={getElementById:()=>element};
  const app=mountApp({store:createSample(),element});
  const change=value=>listeners.get('change')({target:{dataset:{control:'ard'},value}});
  await change('2026-02-31');
  assert.match(element.innerHTML,/Choose a valid ARD/);
  assert.match(element.innerHTML,/value="2026-11-14"/);
  await change('');
  assert.match(element.innerHTML,/Choose an ARD/);
  assert.ok(!element.innerHTML.includes('No Behavior Monitoring report added.'));
  await listeners.get('change')({target:{dataset:{control:'prior-ard'},value:'not-a-date'}});
  assert.match(element.innerHTML,/Choose a valid Prior ARD/);
  app.destroy();
});
