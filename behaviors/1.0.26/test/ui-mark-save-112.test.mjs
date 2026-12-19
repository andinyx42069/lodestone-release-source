import test from 'node:test';
import assert from 'node:assert/strict';
import {mountApp} from '../src/ui.mjs';
import {createSample} from '../src/sample.mjs';
import * as Model from '../src/model.mjs';

function deferred(){let resolve;const promise=new Promise(done=>resolve=done);return {promise,resolve};}
function mounted({resident=4,onChange}={}){
 const store=createSample(),key=Object.keys(store.residents).find(value=>store.residents[value].pccId==='TESTRES'+String(resident).padStart(2,'0')),row=Model.psychotropics(store,key).rows[0];
 const globals=Object.fromEntries(['window','location','document','requestAnimationFrame'].map(name=>[name,Object.getOwnPropertyDescriptor(globalThis,name)]));
 const listeners=new Map();let nodes=new Map(),caller,app,restored=false,changes=0;
 const node=id=>{if(!nodes.has(id))nodes.set(id,{id,open:false,textContent:'',value:id==='mark-type'?'gdr-attempt':'',hidden:false,disabled:false,required:false,showModal(){this.open=true;},close(){this.open=false;},focus(){document.activeElement=this;},classList:{toggle(){},add(){},remove(){}}});return nodes.get(id);};
 const element={html:'',contains:()=>true,get innerHTML(){return this.html;},set innerHTML(value){this.html=value;nodes=new Map();caller={dataset:{markResident:key,markDrug:row.drugKey},focus(){document.activeElement=this;}};},querySelector:()=>null,querySelectorAll(selector){if(selector==='dialog[open]')return [...nodes.values()].filter(item=>item.open);if(selector==='[data-mark-resident]')return [caller];return [];},addEventListener(name,handler){listeners.set(name,handler);},removeEventListener(){}};
 globalThis.location={hash:'#dashboard'};globalThis.window={addEventListener(){},removeEventListener(){}};globalThis.document={getElementById:node,querySelector:selector=>selector==='#mark-type option[value=extension]'?node('extension-option'):selector==='#mark-type option[value=started]'?node('started-option'):selector==='#mark-type option[value=stopped]'?node('stopped-option'):null,activeElement:null};globalThis.requestAnimationFrame=()=>{};
 app=mountApp({store,element,status:{sample:true},onEnsureUser:async()=> 'Test User',onChange:async(next,reason)=>{changes++;if(onChange)return onChange(next,reason,app);app.updateStore(next);return next;}});
 const click=dataset=>listeners.get('click')({target:{closest:()=>({dataset,disabled:false})}}),submit=()=>listeners.get('submit')({target:{id:'mark-form',dataset:{}},preventDefault(){}});
 return {app,element,node,row,key,submit,click,get changes(){return changes;},get caller(){return caller;},async open(){document.activeElement=caller;await click({markResident:key,markDrug:row.drugKey});},setMark({type='gdr-contraindicated',date='2026-11-14',until=''}={}){node('mark-type').value=type;node('mark-date').value=date;node('mark-until').value=until;node('mark-until').required=type==='extension';node('mark-until-field').hidden=type!=='extension';},restore(){if(restored)return;restored=true;app.destroy();for(const[name,descriptor]of Object.entries(globals)){if(descriptor)Object.defineProperty(globalThis,name,descriptor);else delete globalThis[name];}}};
}

test('successful Mark save closes after callback renders, clears selection and focuses the replacement caller',async t=>{
 const m=mounted();t.after(()=>m.restore());await m.open();const original=m.caller,marks=m.app.getStore().marks.length;m.setMark();await m.submit();
 assert.equal(m.app.getStore().marks.length,marks+1);assert.equal(m.node('mark-dialog').open,false);assert.match(m.element.innerHTML,/Mark saved\./);assert.notEqual(m.caller,original);assert.equal(document.activeElement,m.caller);
 await m.submit();assert.equal(m.changes,1,'a stale closed form cannot save the cleared selection twice');
});

test('failed write preserves the open Mark dialog and every entered extension field across full rerenders',async t=>{
 const m=mounted({resident:2,onChange:async(next,reason,app)=>{app.updateStore(next);throw Error('Test file write refused');}});t.after(()=>m.restore());await m.open();m.setMark({type:'extension',date:'2026-11-14',until:'2026-12-31'});const medication=m.node('mark-medication').textContent;await m.submit();
 assert.equal(m.node('mark-dialog').open,true);assert.equal(m.node('mark-type').value,'extension');assert.equal(m.node('mark-date').value,'2026-11-14');assert.equal(m.node('mark-until').value,'2026-12-31');assert.equal(m.node('mark-until-field').hidden,false);assert.equal(m.node('mark-until').required,true);assert.equal(m.node('mark-medication').textContent,medication);assert.equal(m.node('extension-option').disabled,false);assert.equal(m.node('mark-status').textContent,'Test file write refused');
});

test('Cancel closes the Mark dialog without saving and rejects a stale form submission',async t=>{
 const m=mounted();t.after(()=>m.restore());const before=m.app.getStore().marks.length;await m.open();m.setMark();await m.click({action:'close-mark'});assert.equal(m.node('mark-dialog').open,false);await m.submit();assert.equal(m.changes,0);assert.equal(m.app.getStore().marks.length,before);
});

test('read-only and busy status changes block a Mark form that was already open',async t=>{
 const m=mounted();t.after(()=>m.restore());await m.open();m.setMark();m.app.updateStatus({readOnly:true});await m.submit();assert.equal(m.changes,0);assert.equal(m.node('mark-dialog').open,true);assert.equal(m.node('mark-date').value,'2026-11-14');m.app.updateStatus({readOnly:false,busy:true});await m.submit();assert.equal(m.changes,0);assert.equal(m.node('mark-dialog').open,true);
});

test('one in-flight Mark save keeps fields visible and ignores repeated submit until success',async t=>{
 const entered=deferred(),release=deferred(),m=mounted({onChange:async(next,reason,app)=>{app.updateStore(next);entered.resolve();await release.promise;return next;}});t.after(()=>m.restore());await m.open();m.setMark();const first=m.submit();await entered.promise;assert.equal(m.node('mark-dialog').open,true);assert.equal(m.node('mark-date').value,'2026-11-14');await m.submit();assert.equal(m.changes,1);release.resolve();await first;assert.equal(m.node('mark-dialog').open,false);assert.equal(document.activeElement,m.caller);
});
