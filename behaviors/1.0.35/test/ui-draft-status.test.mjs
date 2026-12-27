import assert from 'node:assert/strict';
import {test} from 'node:test';
import {mountApp} from '../src/ui.mjs';
import {createSample} from '../src/sample.mjs';
import * as Model from '../src/model.mjs';

function mount(store,status={},onChange){
 const key=Object.keys(store.residents)[0],listeners=new Map(),badge={textContent:'',closest:()=>({dataset:{reviewForm:key}})};
 const element={innerHTML:'',contains:()=>true,querySelectorAll:selector=>selector==='.review-draft-status'?[badge]:[],querySelector:()=>null,addEventListener(type,fn){listeners.set(type,fn);},removeEventListener(){}};
 globalThis.location={hash:'#dashboard'};globalThis.window={addEventListener(){},removeEventListener(){}};
 globalThis.document={getElementById:()=>null};globalThis.requestAnimationFrame=()=>{};
 const app=mountApp({store,element,status:{sample:false,...status},onChange});
 return {app,element,badge,key,open:()=>listeners.get('click')({target:{closest:()=>({dataset:{resident:key,surface:'dashboard'},disabled:false})}}),input:value=>listeners.get('input')({target:{dataset:{reviewKey:key,reviewField:'context'},value}})};
}

test('sample draft information stays in the Review hover without a page badge before or after editing',async t=>{
 const ui=mount(createSample(),{sample:true});t.after(()=>ui.app.destroy());await ui.open();
 assert.ok(ui.element.innerHTML.includes('Sample drafts stay in this tab.'));assert.ok(!ui.element.innerHTML.includes('class="review-draft-status"'));
 ui.input('Fictional context');await ui.app.flushReviewDrafts();
 assert.equal(ui.badge.textContent,'');assert.ok(!ui.badge.textContent.includes('Draft saved'));
});

test('draft save time appears only after a successful file save and is replaced while later changes are pending',async t=>{
 let ui;ui=mount(createSample(),{fileName:'Test Behaviors.json'},async next=>{
  ui.app.updateStore(next,{refresh:false});ui.app.updateStatus({dirty:false,busy:false,savedAt:'2026-11-15T17:00:00.000Z',message:'Saved'});return next;
 });t.after(()=>ui.app.destroy());await ui.open();ui.input('Fictional saved context');
 assert.equal(ui.badge.textContent,'Saving draft...');await ui.app.flushReviewDrafts();assert.match(ui.badge.textContent,/^Draft saved \d/);
 assert.equal(Model.getReviewDraft(ui.app.getStore(),ui.key).context,'Fictional saved context');
 ui.input('Fictional newer context');assert.equal(ui.badge.textContent,'Saving draft...');assert.ok(!ui.badge.textContent.startsWith('Draft saved'));
});

test('restored drafts, unconnected drafts and failed writes do not claim a new verified save',async t=>{
 const store=createSample(),key=Object.keys(store.residents)[0];Model.setReviewDraft(store,key,{context:'Fictional restored context'});
 const restored=mount(store,{fileName:'Test Behaviors.json'});t.after(()=>restored.app.destroy());await restored.open();assert.ok(restored.element.innerHTML.includes('Draft restored'));assert.ok(!restored.element.innerHTML.includes('Draft saved '));
 const unconnected=mount(createSample());t.after(()=>unconnected.app.destroy());await unconnected.open();unconnected.input('Fictional unconnected context');await unconnected.app.flushReviewDrafts();assert.equal(unconnected.badge.textContent,'Draft not saved to a file');
 const failed=mount(createSample(),{fileName:'Test Behaviors.json'},async()=>{failed.app.updateStatus({readOnly:true,dirty:true});throw Error('Synthetic write failure');});t.after(()=>failed.app.destroy());await failed.open();failed.input('Fictional failed context');await assert.rejects(failed.app.flushReviewDrafts(),/Synthetic write failure/);assert.equal(failed.badge.textContent,'Draft not saved');
});
