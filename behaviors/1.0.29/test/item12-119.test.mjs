import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import * as Model from '../src/model.mjs';
import {manualUiStore,mountManual} from './helpers/ui-manual-116.mjs';

const identity=row=>JSON.stringify([row.residentKey??row.dataset.markResident??row.dataset.resident,row.drugKey??row.dataset.markDrug??row.dataset.medicationDrug]);
function naturalGroupedOrder(store){
 const groups=new Map();for(const row of Model.psychotropics(store).rows){if(!groups.has(row.residentKey))groups.set(row.residentKey,[]);groups.get(row.residentKey).push(row);}
 const main=[],quiet=[];for(const rows of groups.values()){const flags=rows.flatMap(row=>row.flags);if(flags.length&&flags.every(flag=>flag.type==='no-start-date'))quiet.push(rows);else if(flags.some(flag=>flag.counted!==false))main.push(rows);}
 return [...main,...quiet].map(rows=>identity(rows[0]));
}
function entryStore(){
 const store=manualUiStore(),original=store.orders[0],order={...original,drugName:'Quetiapine',medicationKey:'quetiapine',psychotropicClass:'antipsychotic',orderText:'Quetiapine 25 mg daily'};
 order.key=Model.orderKey(order);store.orders.push(order);return store;
}
function mountEntry(options={}){
 const h=mountManual(entryStore(),options),original=h.host.querySelectorAll.bind(h.host);let html=null,buttons=[];
 function currentButtons(){
  if(html===h.host.html)return buttons;html=h.host.html;
  buttons=[...html.matchAll(/<button\b([^>]*)>([\s\S]*?)<\/button>/g)].map(([,attributes,content])=>{
   const attrs=Object.fromEntries([...attributes.matchAll(/([^\s=]+)(?:="([^"]*)")?/g)].map(([,key,value])=>[key,value??'']));
   const dataset=Object.fromEntries(Object.entries(attrs).filter(([key])=>key.startsWith('data-')).map(([key,value])=>[key.slice(5).replace(/-([a-z])/g,(_,letter)=>letter.toUpperCase()),value]));
   const events=new Map();
   return {dataset,attrs,content,disabled:Object.hasOwn(attrs,'disabled'),scrolls:[],setAttribute(name,value){attrs[name]=String(value);},removeAttribute(name){delete attrs[name];},hasAttribute(name){return Object.hasOwn(attrs,name);},addEventListener(type,listener,options={}){const handlers=events.get(type)??[];handlers.push({listener,once:options.once});events.set(type,handlers);},dispatchEvent(event){for(const handler of [...(events.get(event.type)??[])]){if(handler.once)events.set(event.type,events.get(event.type).filter(item=>item!==handler));handler.listener.call(this,event);}},focus(){this.focusRingWhenFocused=this.hasAttribute('data-focus-ring');document.activeElement=this;},scrollIntoView(value){this.scrolls.push(value);}};
  });return buttons;
 }
 h.host.querySelectorAll=selector=>selector==='.dashboard-started'?currentButtons().filter(button=>button.attrs.class?.split(' ').includes('dashboard-started')):selector==='[data-resident]'?currentButtons().filter(button=>button.dataset.resident):selector==='[data-mark-resident]'?currentButtons().filter(button=>button.dataset.markResident):original(selector);
 window.scrollTo=()=>{};
 return {...h,get changes(){return h.changes;},buttons:currentButtons,quiet:()=>h.host.querySelectorAll('.dashboard-started'),order:()=>currentButtons().filter(button=>button.attrs.class?.split(' ').includes('resident-name')&&button.dataset.surface==='psychotropics').map(identity),clickButton:button=>{document.activeElement=button;return h.listeners.get('click')({target:{closest:()=>button}});},date(value='2026-09-19'){h.node('mark-date').value=value;},navigate(view){location.hash='#'+view;h.windowListeners.get('hashchange')();}};
}
function deferred(){let resolve;const promise=new Promise(done=>resolve=done);return {promise,resolve};}

test('item 12: dashboard quiet control opens Started blank for the exact medication without expanding the resident',async()=>{
 const h=mountEntry();try{
  const quiet=h.quiet();assert.equal(quiet.length,4);const target=quiet[1];
  assert.ok(target.attrs.class.includes('quiet'));assert.ok(!target.attrs.class.includes('wine'));assert.match(target.attrs['aria-label'],/No start date for Test, Resident 01/);assert.ok(target.attrs['aria-label'].includes('No start date'));
  await h.clickButton(target);assert.equal(h.node('mark-dialog').open,true);assert.equal(h.node('mark-type').value,'started');assert.equal(h.node('mark-date').value,'');assert.match(h.node('mark-medication').textContent,/Test, Resident 01.*Sertraline/);assert.doesNotMatch(h.host.html,/data-review-form=/);
  assert.equal(h.changes,0);
 }finally{h.restore();}
});

test('item 12: successful Started retains dashboard row positions through callback rerenders and advances to the next quiet medication',async()=>{
 const h=mountEntry({onChange:async(next,reason,app)=>{app.updateStore(next);app.updateStatus({busy:true});app.updateStatus({busy:false});return next;}});try{
  const before=h.order(),quietKeys=h.quiet().map(identity),target=h.quiet()[1],key=identity(target);await h.clickButton(target);h.date();await h.submit('mark-form');
  assert.equal(h.changes,1);assert.equal(h.node('mark-dialog').open,false);assert.deepEqual(h.order(),before);assert.match(h.host.html,/GDR 1 of 2 due by/);
  const saved=h.app.getStore().marks.at(-1);assert.equal(JSON.stringify([saved.residentKey,saved.drugKey]),key);
  const next=h.quiet().find(button=>identity(button)===quietKeys[2]);assert.equal(document.activeElement,next);assert.deepEqual(next.scrolls,[{block:'nearest',inline:'nearest'}]);
  const natural=naturalGroupedOrder(h.app.getStore());assert.notDeepEqual(natural,before,'the saved row would move without the dashboard entry order');
  await h.submit('mark-form');assert.equal(h.changes,1,'the closed form cannot save twice');
 }finally{h.restore();}
});

test('item 12: the next control distinguishes two medications for the same resident and wraps to earlier remaining quiet rows',async()=>{
 const h=mountEntry();try{
  const initial=h.order(),quietKeys=h.quiet().map(identity);await h.clickButton(h.quiet()[0]);h.date();await h.submit('mark-form');assert.equal(identity(document.activeElement),quietKeys[1]);
  await h.clickButton(h.quiet().at(-1));h.date();await h.submit('mark-form');assert.equal(identity(document.activeElement),quietKeys[1],'starting at the bottom continues with the first remaining quiet row');
  assert.equal(h.order().length,initial.length);assert.deepEqual(new Set(h.order().map(value=>JSON.parse(value)[0])),new Set(initial.map(value=>JSON.parse(value)[0])),'newly counted resident groups leave the quiet fold while their captured drug focus sequence is retained');
 }finally{h.restore();}
});

test('item 12: the final saved row retains a connected normal caller rather than focusing a removed quiet flag',async()=>{
 const h=mountEntry();try{
  let last;const originalRows=h.order().length;
  while(h.quiet().length){const target=h.quiet()[0];last=identity(target);await h.clickButton(target);h.date();await h.submit('mark-form');}
  assert.equal(h.changes,4);assert.equal(h.node('mark-dialog').open,false);const active=document.activeElement;
  assert.ok(h.buttons().includes(active));assert.equal(identity(active),last);assert.ok(active.attrs.class.includes('resident-name'));assert.equal(active.dataset.surface,'psychotropics');assert.equal(active.scrolls.length,1);assert.equal(h.order().length,originalRows);
 }finally{h.restore();}
});

test('item 12: blank and rejected dates never advance, prompt the author unnecessarily, or write',async()=>{
 let authors=0;const h=mountEntry({onEnsureUser:async()=>{authors++;return 'Test Nurse 01';}});try{
  await h.clickButton(h.quiet()[0]);const before=JSON.stringify(h.app.getStore());await h.submit('mark-form');assert.equal(h.node('mark-status').textContent,'Choose a date.');assert.equal(authors,0);assert.equal(document.activeElement,h.node('mark-date'));
  h.date('2026-99-99');await h.submit('mark-form');assert.equal(h.node('mark-dialog').open,true);assert.equal(h.node('mark-date').value,'2026-99-99');assert.equal(h.changes,0);assert.equal(JSON.stringify(h.app.getStore()),before);assert.equal(h.quiet().length,4);assert.ok(h.quiet().every(button=>button.scrolls.length===0));
 }finally{h.restore();}
});

test('item 12: failed writes preserve the dialog, fields, stored marks and current entry position',async()=>{
 const h=mountEntry({onChange:async()=>{throw Error('Test write refused');}});try{
  const before=JSON.stringify(h.app.getStore()),order=h.order();await h.clickButton(h.quiet()[1]);h.date();await h.submit('mark-form');
  assert.equal(h.changes,1);assert.equal(h.node('mark-dialog').open,true);assert.equal(h.node('mark-type').value,'started');assert.equal(h.node('mark-date').value,'2026-09-19');assert.equal(h.node('mark-status').textContent,'Test write refused');assert.equal(JSON.stringify(h.app.getStore()),before);assert.deepEqual(h.order(),order);assert.ok(h.quiet().every(button=>button.scrolls.length===0));
 }finally{h.restore();}
});

test('item 12: Cancel and native Escape discard selection without writing or advancing',async()=>{
 const h=mountEntry();try{
  await h.clickButton(h.quiet()[0]);h.date();await h.click({action:'close-mark'});await h.submit('mark-form');assert.equal(h.changes,0);assert.equal(h.node('mark-dialog').open,false);
  await h.clickButton(h.quiet()[0]);h.date();h.listeners.get('cancel')({target:h.node('mark-dialog')});h.node('mark-dialog').close();await h.submit('mark-form');assert.equal(h.changes,0);assert.ok(h.quiet().every(button=>button.scrolls.length===0));
 }finally{h.restore();}
});

test('item 12: read-only and busy state block direct opening and an already open form',async()=>{
 const h=mountEntry();try{
  const target=h.quiet()[0];h.app.updateStatus({readOnly:true});await h.clickButton(target);assert.equal(h.node('mark-dialog').open,false);
  h.app.updateStatus({readOnly:false,busy:true});await h.clickButton(target);assert.equal(h.node('mark-dialog').open,false);
  h.app.updateStatus({busy:false});await h.clickButton(target);h.date();h.app.updateStatus({busy:true});await h.submit('mark-form');assert.equal(h.changes,0);assert.equal(h.node('mark-dialog').open,true);h.app.updateStatus({busy:false,readOnly:true});await h.submit('mark-form');assert.equal(h.changes,0);assert.equal(h.node('mark-date').value,'2026-09-19');
 }finally{h.restore();}
});

test('item 12: one pending save ignores repeated submit and another opener, then advances once',async()=>{
 const entered=deferred(),release=deferred(),h=mountEntry({onChange:async(next,reason,app)=>{app.updateStore(next);entered.resolve();await release.promise;return next;}});try{
  const target=h.quiet()[0],nextKey=identity(h.quiet()[1]);await h.clickButton(target);h.date();const first=h.submit('mark-form');await entered.promise;
  await h.submit('mark-form');await h.clickButton(h.quiet().at(-1));assert.equal(h.changes,1);assert.match(h.node('mark-medication').textContent,/Test, Resident 01.*Quetiapine/);assert.equal(h.node('mark-date').value,'2026-09-19');release.resolve();await first;assert.equal(identity(document.activeElement),nextKey);assert.equal(h.app.getStore().marks.length,1);
 }finally{release.resolve();h.restore();}
});

test('item 12: Escape during a pending callback does not advance into a stale dashboard flow after success',async()=>{
 const entered=deferred(),release=deferred(),h=mountEntry({onChange:async(next,reason,app)=>{app.updateStore(next);entered.resolve();await release.promise;return next;}});try{
  await h.clickButton(h.quiet()[0]);h.date();const first=h.submit('mark-form');await entered.promise;h.listeners.get('cancel')({target:h.node('mark-dialog')});h.node('mark-dialog').close();release.resolve();await first;
  assert.equal(h.changes,1);assert.equal(h.app.getStore().marks.length,1);assert.ok(h.quiet().every(button=>button.scrolls.length===0));assert.ok(!h.quiet().includes(document.activeElement));
 }finally{release.resolve();h.restore();}
});

test('item 12: changing the mark type and opening the existing resident Mark control preserve normal caller focus',async()=>{
 const h=mountEntry();try{
  await h.clickButton(h.quiet()[0]);h.node('mark-type').value='gdr-contraindicated';h.date('2026-12-13');await h.submit('mark-form');assert.equal(h.app.getStore().marks.at(-1).type,'gdr-contraindicated');assert.ok(h.quiet().every(button=>button.scrolls.length===0));
  const row=Model.psychotropics(h.app.getStore()).rows.find(row=>row.noStartDate&&!row.prnOnly);await h.click({markResident:row.residentKey,markDrug:row.drugKey});h.date();await h.submit('mark-form');assert.equal(h.app.getStore().marks.at(-1).type,'started');assert.ok(h.quiet().every(button=>button.scrolls.length===0));
 }finally{h.restore();}
});

test('item 12: navigation and opening another store restore natural model order',async()=>{
 const h=mountEntry();try{
  const before=h.order();await h.clickButton(h.quiet()[1]);h.date();await h.submit('mark-form');assert.deepEqual(h.order(),before);
  h.navigate('resources');h.navigate('dashboard');const natural=naturalGroupedOrder(h.app.getStore());assert.deepEqual(h.order(),natural);assert.notDeepEqual(natural,before);
  await h.clickButton(h.quiet().at(-1));h.date();await h.submit('mark-form');h.app.updateStore(structuredClone(h.app.getStore()),{resetDrafts:true});assert.deepEqual(h.order(),naturalGroupedOrder(h.app.getStore()));
 }finally{h.restore();}
});

test('item 12: pointer-focused dashboard entry uses the existing 3px ink outline rather than wine',()=>{
 const css=readFileSync(new URL('../src/styles.css',import.meta.url),'utf8'),rule=css.match(/\.dashboard-started:focus\s*\{([^}]+)\}/g);assert.equal(rule?.length,1);assert.match(rule[0],/outline:3px solid var\(--ink\)/);assert.match(rule[0],/outline-offset:4px/);assert.doesNotMatch(rule[0],/wine|#b8355a/);
});

for(const type of ['gdr-attempt','gdr-contraindicated'])test(`item 12: ordinary ${type} save returns to history Add when a dashboard quiet control precedes it`,async()=>{
 const h=mountEntry();try{
  const quiet=h.quiet()[0],key=identity(quiet);await h.open(quiet.dataset.markResident);
  const matching=()=>h.buttons().filter(button=>button.dataset.markResident===quiet.dataset.markResident&&button.dataset.markDrug===quiet.dataset.markDrug);
  assert.ok(Object.hasOwn(matching()[0].dataset,'dashboardStarted'),'dashboard control precedes the expanded history for this first medication');
  const mark=matching().find(button=>!Object.hasOwn(button.dataset,'dashboardStarted')&&button.content==='Mark');assert.ok(mark);await h.clickButton(mark);h.node('mark-type').value=type;h.date('2026-12-13');await h.submit('mark-form');
  assert.equal(h.changes,1);assert.equal(h.app.getStore().marks.at(-1).type,type);assert.equal(h.node('mark-dialog').open,false);
  const add=matching().find(button=>!Object.hasOwn(button.dataset,'dashboardStarted')&&button.content==='Add start date');
  assert.ok(add);assert.equal(document.activeElement,add);assert.equal(identity(add),key);assert.ok(h.quiet().some(button=>identity(button)===key),'the dashboard quiet control still exists but does not steal ordinary-route focus');
 }finally{h.restore();}
});

test('item 12: direct non-Started save returns to its grouped dashboard caller even when caller lookup encounters history Add first',async()=>{
 const h=mountEntry();try{
  const quiet=h.quiet()[1],key=identity(quiet);await h.open(quiet.dataset.markResident);
  const originalQuery=h.host.querySelectorAll.bind(h.host);h.host.querySelectorAll=selector=>selector==='[data-mark-resident]'?[...originalQuery(selector)].sort((a,b)=>Number(Object.hasOwn(a.dataset,'dashboardStarted'))-Number(Object.hasOwn(b.dataset,'dashboardStarted'))):originalQuery(selector);
  const matching=h.host.querySelectorAll('[data-mark-resident]').filter(button=>button.dataset.markResident===quiet.dataset.markResident&&button.dataset.markDrug===quiet.dataset.markDrug);assert.equal(Object.hasOwn(matching[0].dataset,'dashboardStarted'),false,'the source caller lookup can encounter history Add before its grouped dashboard caller');
  const direct=h.quiet().find(button=>identity(button)===key);await h.clickButton(direct);h.node('mark-type').value='gdr-contraindicated';h.date('2026-12-13');await h.submit('mark-form');
  assert.equal(h.changes,1);assert.equal(h.node('mark-dialog').open,false);assert.equal(h.app.getStore().marks.at(-1).type,'gdr-contraindicated');const replacement=h.quiet().find(button=>identity(button)===key);assert.ok(replacement);assert.equal(document.activeElement,replacement);assert.equal(replacement.scrolls.length,0,'non-Started save returns to its caller without advancing');
 }finally{h.restore();}
});

test('1.0.21: the last Started save marks its connected resident fallback before focus and clears the mark on blur',async()=>{
 const h=mountEntry();try{
  let last;
  while(h.quiet().length){const target=h.quiet()[0];last=identity(target);await h.clickButton(target);h.date();await h.submit('mark-form');}
  const active=document.activeElement;
  assert.ok(h.buttons().includes(active));assert.equal(identity(active),last);assert.equal(active.dataset.surface,'psychotropics');assert.ok(active.attrs.class.includes('resident-name'));
  assert.equal(active.attrs['data-focus-ring'],'');assert.equal(active.focusRingWhenFocused,true,'the ring attribute must be present when focus is moved');assert.equal(h.buttons().filter(button=>button.hasAttribute('data-focus-ring')).length,1);
  active.dispatchEvent({type:'blur'});assert.equal(h.buttons().some(button=>button.hasAttribute('data-focus-ring')),false);
 }finally{h.restore();}
});

test('1.0.21: a remaining dashboard Started control receives focus without the fallback ring attribute',async()=>{
 const h=mountEntry();try{
  const nextKey=identity(h.quiet()[1]);await h.clickButton(h.quiet()[0]);h.date();await h.submit('mark-form');
  const active=document.activeElement;
  assert.equal(identity(active),nextKey);assert.ok(h.quiet().includes(active));assert.equal(active.focusRingWhenFocused,false);assert.equal(h.buttons().some(button=>button.hasAttribute('data-focus-ring')),false);
 }finally{h.restore();}
});

test('1.0.21: the fallback focus rule is one separate 3px ink rule immediately after dashboard Started focus',()=>{
 const css=readFileSync(new URL('../src/styles.css',import.meta.url),'utf8'),rules=css.match(/\[data-focus-ring\]:focus\s*\{[^}]+\}/g);
 assert.equal(rules?.length,1);assert.equal(rules[0],'[data-focus-ring]:focus{outline:3px solid var(--ink);outline-offset:4px}');assert.doesNotMatch(rules[0],/wine|#b8355a/);
 assert.match(css,/\.dashboard-started:focus\{outline:3px solid var\(--ink\);outline-offset:4px\}\r?\n\[data-focus-ring\]:focus\{/);
});
