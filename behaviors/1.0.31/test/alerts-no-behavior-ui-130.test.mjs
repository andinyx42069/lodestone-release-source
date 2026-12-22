import test from 'node:test';
import assert from 'node:assert/strict';
import * as Model from '../src/model.mjs';
import {mountManual} from './helpers/ui-manual-116.mjs';

const expectedText='In PCC, add an alert to each behavior in the Behavior Monitoring task that should get a follow-up note. Write a progress note to clear the alert so it shows up. Need help setting it up? andi.nyx@lodestoneclinicalsystems.com';
const email='andi.nyx@lodestoneclinicalsystems.com';
const text=html=>html.replace(/<[^>]+>/g,'').replace(/&amp;/g,'&').replace(/&lt;/g,'<').replace(/&gt;/g,'>').replace(/&quot;/g,'"').replace(/&#39;/g,"'");
function help(html){
 const matches=[...html.matchAll(/<span class="hint alert-audit-help"([^>]*)>([^]*?)<span class="hint-text" id="([^"]+)" role="tooltip">([^]*?)<\/span><\/span>/g)];
 return matches.map(m=>({all:m[0],attributes:m[1],label:text(m[2]),id:m[3],body:m[4],text:text(m[4])}));
}
function zero(name='Test Alert Audit.xlsx'){
 return {family:'alerts',format:'xlsx',file:{name},batch:{noBehaviorAlerts:true,residents:[],alerts:[],coverage:{alerts:[]}}};
}
function positive(){return {family:'alerts',format:'xlsx',file:{name:'Test Alert Audit with behaviors.xlsx'},batch:{residents:[],alerts:[{key:'Test-alert'}],coverage:{alerts:[{from:'2026-11-08',to:'2026-11-14'}]}}};}
async function intake(reports){
 const ui=mountManual(Model.createStore(),{onInspectReports:async()=>({reports})});
 await ui.drop(reports.map(r=>r.file));return ui;
}
function assertHelp(item,label){
 assert(item);assert.equal(item.label,label);assert.equal(item.text,expectedText);
 assert.match(item.attributes,/\btabindex="0"/);assert.match(item.attributes,new RegExp('aria-describedby="'+item.id+'"'));
 assert.match(item.body,new RegExp('<a href="mailto:'+email.replace(/\./g,'\\.')+'">'+email.replace(/\./g,'\\.')+'</a>'));
 assert.doesNotMatch(item.body,/tabindex="-1"|Source:|onclick=|javascript:/);
}

test('Instructions report name has exact shared setup help and a native keyboard-reachable email; the row facts stay unchanged',t=>{
 const ui=mountManual(Model.createStore(),{view:'instructions'});t.after(()=>ui.restore());
 const items=help(ui.host.html);assert.equal(items.length,1);assertHelp(items[0],'Alert Audit Report');
 const ordinary=ui.host.html.replace(items[0].all,'Alert Audit Report');
 assert.match(ordinary,/<tr><td>Alert Audit Report<\/td><td>Last 14 days<\/td><td>Excel<\/td><\/tr>/);
 assert.match(ordinary,/<tr><td>Behavior Monitoring and Interventions<\/td><td>Last 14 days<\/td><td>PDF<\/td><\/tr>/);
 assert.match(ordinary,/<tr><td>Order Listing<\/td><td>Today<\/td><td>Order Summary and Order Date columns<\/td><\/tr>/);
 assert.match(ordinary,/<tr><td>PRN Medication Audit<\/td><td>Last 14 days<\/td><td>PDF<\/td><\/tr>/);
});

test('a recognized no-behavior intake uses the same exact rich help instead of dates without becoming a problem or disabling Add',async t=>{
 const ui=await intake([zero('Test <untrusted> & report.xlsx')]);t.after(()=>ui.restore());
 const html=ui.node('report-intake').innerHTML,items=help(html);assert.equal(items.length,1);assertHelp(items[0],'No behavior alerts');
 assert.match(html,/<b>Alert Audit<\/b>/);assert.match(html,/1 file · /);assert.doesNotMatch(html,/data-report-problem|Nov 8|Nov 14|<untrusted>|Test &lt;untrusted/);
 assert.equal(ui.node('import-add').disabled,false);assert.equal(ui.app.getStore().alerts.length,0);assert.deepEqual(ui.app.getStore().coverage.alerts,[]);
});

test('behavior-alert and mixed positive intake keep their existing dates and do not show the no-behavior help',async()=>{
 for(const reports of [[positive()],[zero(),positive()]]){
  const ui=await intake(reports);
  try{const html=ui.node('report-intake').innerHTML;assert.equal(help(html).length,0);assert.match(html,/Nov 8 to Nov 14/);assert.doesNotMatch(html,/No behavior alerts/);assert.match(html,reports.length===1?/1 file · /:/2 files · /);}
  finally{ui.restore();}
 }
});

test('multiple empty Alert Audit reports share one factual intake row and one help link',async t=>{
 const ui=await intake([zero('Test one.xlsx'),zero('Test two.xlsx')]);t.after(()=>ui.restore());const html=ui.node('report-intake').innerHTML;
 assert.equal((html.match(/data-report-family="alerts"/g)||[]).length,1);assert.equal(help(html).length,1);assert.match(html,/2 files · /);assertHelp(help(html)[0],'No behavior alerts');
});

test('the email anchor retains its native action without app mutation or click cancellation',async t=>{
 const ui=mountManual(Model.createStore(),{view:'instructions'});t.after(()=>ui.restore());let prevented=0;
 const anchor={tagName:'A',href:'mailto:'+email,dataset:{},disabled:false};
 await ui.listeners.get('click')({target:{closest:()=>anchor},preventDefault(){prevented++;}});
 assert.equal(prevented,0);assert.equal(ui.changes,0);assertHelp(help(ui.host.html)[0],'Alert Audit Report');
});

test('the rich help is pointer-contiguous and clamps above/inside the phone viewport without changing ordinary hint spacing',t=>{
 const ui=mountManual(Model.createStore(),{view:'instructions'});t.after(()=>ui.restore());globalThis.requestAnimationFrame=fn=>fn();
 function position(rich,width,height,rect){
  window.innerWidth=width;window.innerHeight=height;const tip={offsetWidth:330,offsetHeight:120,style:{}},hint={classList:{contains:name=>rich&&name==='alert-audit-help'},closest:()=>null,getBoundingClientRect:()=>rect,querySelector:()=>tip};
  const target={closest:selector=>selector==='.hint'?hint:null};ui.listeners.get('pointerover')({type:'pointerover',target});return tip.style;
 }
 assert.deepEqual(position(true,1333,745,{left:400,top:160,bottom:180}),{left:'400px',top:'180px'});
 assert.deepEqual(position(false,1333,745,{left:400,top:160,bottom:180}),{left:'400px',top:'187px'});
 const phone=position(true,390,844,{left:310,top:780,bottom:800});assert.deepEqual(phone,{left:'52px',top:'660px'});
 assert(Number.parseFloat(phone.left)>=8);assert(Number.parseFloat(phone.left)+330<=382);assert(Number.parseFloat(phone.top)+120<=780);
});

test('rich help inside Add reports opens above the label and leaves Add and Cancel reachable',t=>{
 const ui=mountManual(Model.createStore(),{view:'instructions'});t.after(()=>ui.restore());globalThis.requestAnimationFrame=fn=>fn();
 for(const width of [1333,390])for(const eventName of ['pointerover','focusin']){
  window.innerWidth=width;window.innerHeight=745;
  const label={left:width===390?260:400,top:240,bottom:260},actions=[{name:'Cancel',top:290,bottom:328},{name:'Add',top:290,bottom:328}];
  const tip={offsetWidth:330,offsetHeight:120,style:{}},dialog={id:'add-reports-dialog'};
  const hint={classList:{contains:name=>name==='alert-audit-help'},closest:selector=>selector==='dialog'?dialog:null,getBoundingClientRect:()=>label,querySelector:()=>tip};
  ui.listeners.get(eventName)({type:eventName,target:{closest:selector=>selector==='.hint'?hint:null}});
  const left=Number.parseFloat(tip.style.left),top=Number.parseFloat(tip.style.top),bottom=top+tip.offsetHeight;
  assert.equal(top,120,`${eventName} at ${width}px must choose the space above the label`);
  assert.equal(bottom,label.top,'the label and help remain pointer-contiguous');
  assert(left>=8&&left+tip.offsetWidth<=width-8,'the full help stays inside the horizontal viewport');
  for(const action of actions)assert(bottom<=action.top,`${action.name} remains outside the help rectangle`);
 }
});

test('current footer, About and Security print all identify the new dev version',async t=>{
 const ui=mountManual(Model.createStore(),{view:'about'});t.after(()=>ui.restore());
 assert.match(ui.host.html,/<span class="footer-label">Version<\/span>1\.0\.31/);assert.match(ui.host.html,/Behavior Management System 1\.0\.31/);assert.doesNotMatch(ui.host.html,/Behavior Management System 1\.0\.28/);
 let printed;document.getElementById=id=>id==='security-print'?null:ui.node(id);document.createElement=()=>({remove(){}});document.body={appendChild:n=>{printed=n;},classList:{add(){},remove(){}}};window.print=()=>{};
 await ui.click({action:'print-security'});assert.match(printed.innerHTML,/Version 1\.0\.31 · lodestoneclinicalsystems\.com/);assert.doesNotMatch(printed.innerHTML,/Version 1\.0\.28/);
});
