import test from 'node:test';
import assert from 'node:assert/strict';
import {mountApp} from '../src/ui.mjs';
import {createStore} from '../src/model.mjs';

function mount(options={}){
 const saved=Object.fromEntries(['document','window','location','requestAnimationFrame'].map(key=>[key,Object.getOwnPropertyDescriptor(globalThis,key)])),listeners=new Map(),windowListeners=new Map(),nodes=new Map();
 const node=id=>{if(!nodes.has(id))nodes.set(id,{id,value:'Test stale value',innerHTML:'',textContent:'',open:false,disabled:false,classList:{add(){},remove(){},toggle(){}},showModal(){this.open=true;},close(){this.open=false;},focus(){},click(){this.clicked=(this.clicked??0)+1;}});return nodes.get(id);};
 const host={innerHTML:'',contains:()=>true,querySelectorAll:()=>[],querySelector(selector){if(selector==='[data-action=choose-reports]')return node('choose-reports');if(selector==='#add-reports-dialog[open]')return node('add-reports-dialog').open?node('add-reports-dialog'):null;return null;},addEventListener(type,fn){listeners.set(type,fn);},removeEventListener(type){listeners.delete(type);}};
 globalThis.document={getElementById:node,activeElement:null};globalThis.location={hash:'#dashboard'};globalThis.window={addEventListener(type,fn){windowListeners.set(type,fn);},removeEventListener(type){windowListeners.delete(type);}};globalThis.requestAnimationFrame=()=>{};
 const app=mountApp({store:createStore(),element:host,status:{fileName:'Test.json'},...options});
 return {app,host,node,listeners,windowListeners,click:dataset=>listeners.get('click')({target:{closest:()=>({dataset,disabled:false})}}),destroy(){app.destroy();for(const[key,value]of Object.entries(saved)){if(value)Object.defineProperty(globalThis,key,value);else delete globalThis[key];}}};
}
const good={family:'behaviors',format:'pdf',file:{name:'Test renamed.csv'},batch:{coverage:{behaviors:[{from:'2026-11-30',to:'2026-12-13'}]},behaviors:[]}};

test('body-targeted drops open the unified dialog once, preview content rows and Add the prepared selection',async t=>{
 let inspections=0,imports=0;const files=[{name:'Test renamed.csv'}],problem={family:'orders',file:{name:'Test <bad>.pdf'},problem:{message:'No Order Summary column. Run it again with Order Summary.',detail:'Test <bad>.pdf\nPage 3: test-internal-code'}};
 const ui=mount({onInspectReports:async received=>{inspections++;assert.deepEqual(received,files);return {reports:[good,problem]};},onImport:async intake=>{imports++;assert.equal(intake.reports[0],good);return {store:createStore(),reports:intake.reports,added:1};}});t.after(()=>ui.destroy());
 assert(!ui.listeners.has('drop'));assert.equal(typeof ui.windowListeners.get('drop'),'function');
 let prevented=0;await ui.windowListeners.get('drop')({target:{tagName:'BODY'},dataTransfer:{files,types:['Files']},preventDefault(){prevented++;}});
 assert.equal(prevented,1);assert.equal(inspections,1);assert(ui.node('add-reports-dialog').open);assert.equal(ui.node('choose-reports').disabled,false);assert.equal(ui.node('import-add').disabled,false);
 const rows=ui.node('report-intake').innerHTML;assert.match(rows,/1 PDF · Nov 30 to Dec 13/);assert.match(rows,/data-report-problem/);assert.match(rows,/No Order Summary column\. Run it again with Order Summary\./);assert.match(rows,/Test &lt;bad&gt;\.pdf/);assert.doesNotMatch(rows,/<bad>/);
 await ui.listeners.get('submit')({target:{id:'add-reports-form'},preventDefault(){}});assert.equal(imports,1);assert.equal(ui.node('add-reports-dialog').open,false);
});

test('Cancel discards late preview results and repeated Choose is guarded while reading',async t=>{
 let resolve,announce,cancels=0;const ready=new Promise(r=>announce=r),gate=new Promise(r=>resolve=r),ui=mount({onInspectReports:async()=>{announce();return gate;},onCancelImport:()=>cancels++});t.after(()=>ui.destroy());
 const drop=ui.windowListeners.get('drop')({dataTransfer:{files:[{name:'Test pending.pdf'}]},preventDefault(){}});await ready;
 assert.equal(ui.node('choose-reports').disabled,true);await ui.click({action:'choose-reports'});assert.equal(ui.node('report-files').clicked,undefined);
 await ui.click({action:'close-import'});assert.equal(cancels,1);assert.equal(ui.node('add-reports-dialog').open,false);resolve({reports:[good]});await drop;assert.equal(ui.node('report-intake').innerHTML,'');
 await ui.click({action:'add-reports'});assert.equal(ui.node('report-files').value,'');assert.equal(ui.node('choose-reports').disabled,false);assert.equal(ui.node('import-add').disabled,true);
});

test('read-only and busy drops prevent browser navigation but never start report inspection',async()=>{
 for(const status of[{readOnly:true},{busy:true}]){
  let calls=0;const ui=mount({status,onInspectReports:async()=>{calls++;return {reports:[good]};}});
  try{let prevented=0;await ui.windowListeners.get('drop')({dataTransfer:{files:[{name:'Test report.pdf'}]},preventDefault(){prevented++;}});assert.equal(prevented,1);assert.equal(calls,0);assert.equal(ui.node('add-reports-dialog').open,false);}
  finally{ui.destroy();assert(!ui.windowListeners.has('drop'));assert(!ui.windowListeners.has('dragover'));}
 }
});
