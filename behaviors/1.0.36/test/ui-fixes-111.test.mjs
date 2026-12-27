import test from 'node:test';
import assert from 'node:assert/strict';
import {mountApp} from '../src/ui.mjs';
import {createSample} from '../src/sample.mjs';
import * as Model from '../src/model.mjs';

const wait=ms=>new Promise(resolve=>setTimeout(resolve,ms));
function mounted(store,{view='dashboard',status={},onChange,contentOnly=false}={}){
  const descriptors=Object.fromEntries(['window','location','document','requestAnimationFrame'].map(key=>[key,Object.getOwnPropertyDescriptor(globalThis,key)]));
  const listeners=new Map(),nodes=new Map();let rendered='',renders=0,viewRenders=0,restored=false;const content={querySelector:()=>null,set innerHTML(value){this.value=value;viewRenders++;}};
  const node=id=>{if(!nodes.has(id))nodes.set(id,{id,open:false,textContent:'',showModal(){this.open=true;},close(){this.open=false;},focus(){},setSelectionRange(...selection){this.selection=selection;},classList:{add(){},remove(){},toggle(){}}});return nodes.get(id);};
  const element={get innerHTML(){return rendered;},set innerHTML(value){rendered=value;renders++;},contains:()=>true,querySelector:selector=>contentOnly&&selector==='#view-content'?content:null,querySelectorAll:selector=>selector==='dialog[open]'?[...nodes.values()].filter(item=>item.open):[],addEventListener(type,listener){listeners.set(type,listener);},removeEventListener(){}};
  globalThis.location={hash:'#'+view};globalThis.window={addEventListener(){},removeEventListener(){},scrollTo(){}};
  globalThis.document={getElementById:node,querySelector:()=>null,activeElement:null};globalThis.requestAnimationFrame=()=>{};
  const ui=mountApp({store,element,status:{sample:true,...status},onChange,onEnsureUser:async()=> 'Test User'});
  return {ui,element,node,listeners,get renders(){return renders;},get viewRenders(){return viewRenders;},content,click:dataset=>listeners.get('click')({target:{closest:()=>({dataset,disabled:false})}}),submit:form=>listeners.get('submit')({target:form,preventDefault(){}}),open:key=>listeners.get('click')({target:{closest:()=>({dataset:{resident:key,surface:'dashboard'},disabled:false})}}),restore(){if(restored)return;restored=true;ui.destroy();for(const[key,descriptor]of Object.entries(descriptors)){if(descriptor)Object.defineProperty(globalThis,key,descriptor);else delete globalThis[key];}}};
}

test('quality card names its report denominator and preserves the rest of its explanation',t=>{
 const store=createSample(),before=Model.qualityMeasure(store),m=mounted(store);t.after(()=>m.restore());
 assert.match(m.element.innerHTML,/long-stay on this report ·/);
 assert.match(m.element.innerHTML,/Counts only residents on this report\. CMS counts every long-stay resident in the building\. Long-stay residents with charting supporting/);
 assert.deepEqual(Model.qualityMeasure(store),before);
});

test('question 3 asks to check the care plan for the supported intervention, with a plain fallback',async t=>{
 const store=createSample(),key=Object.keys(store.residents)[0],best=Model.residentSummary(store,key).workedBest,m=mounted(store);t.after(()=>m.restore());await m.open(key);
 assert.ok(best);assert.ok(m.element.innerHTML.includes('Check care plan for '+best.name));assert.ok(!m.element.innerHTML.includes('not on care plan yet'));
 m.listeners.get('change')({target:{dataset:{reviewKey:key,reviewCheck:'carePlanKardex'},checked:true}});await m.ui.flushReviewDrafts();await m.open(key);await m.open(key);assert.match(m.element.innerHTML,/On care plan/);
 const empty=createSample();for(const row of empty.behaviors)row.interventions=[];m.ui.updateStore(empty,{resetDrafts:true});await m.open(key);
 assert.match(m.element.innerHTML,/>Check care plan</);assert.ok(!m.element.innerHTML.includes('Check care plan for Intervention'));
});

test('saving a review uses the report cutoff while retaining the actual save timestamp',async t=>{
 const store=createSample(),key=Object.keys(store.residents)[0],m=mounted(store);t.after(()=>m.restore());await m.open(key);
 m.listeners.get('change')({target:{dataset:{reviewKey:key,investigate:'pain'},checked:true}});
 const before=Date.now();await m.submit({dataset:{reviewForm:key}});const saved=Model.latestReview(m.ui.getStore(),key);
 assert.equal(saved.reviewedThrough,Model.throughDate(store,'behaviors')+'T23:59:59');assert.ok(Date.parse(saved.savedAt)>=before);assert.equal(saved.author,'Test User');
});

test('Behavior log search coalesces typing and does no immediate full render',async t=>{
 const m=mounted(createSample(),{view:'behavior-log'});t.after(()=>m.restore());const before=m.renders;
 const input=value=>m.listeners.get('input')({target:{id:'behavior-search',dataset:{},value,selectionStart:value.length,selectionEnd:value.length}});
 const began=performance.now();input('T');input('Te');input('Test, Resident 01');assert.ok(performance.now()-began<100);assert.equal(m.renders,before);
 await wait(120);assert.equal(m.renders,before);await wait(130);assert.equal(m.renders,before+1);assert.match(m.element.innerHTML,/value="Test, Resident 01"/);
 input('Test, Resident 02');m.restore();const destroyed=m.renders;await wait(230);assert.equal(m.renders,destroyed);
});

test('resident medication table lists all marks and confirms removal with a full date',async t=>{
 const store=createSample(),key=Object.keys(store.residents)[0],row=Model.psychotropics(store,key).rows[0];
 const mark=Model.addMark(store,{residentKey:key,drugKey:row.drugKey,type:'gdr-attempt',date:'2026-11-14',author:'Test User'});
 Model.addMark(store,{residentKey:key,drugKey:row.drugKey,type:'gdr-contraindicated',date:'2026-11-13',author:'Test User'});
 const m=mounted(store);t.after(()=>m.restore());await m.open(key);
 assert.ok(m.element.innerHTML.includes('PRN doses by week'));assert.ok(m.element.innerHTML.includes('data-prn-check="quetiapine"'));assert.ok(m.element.innerHTML.includes('Check for earlier intervention'));assert.ok(m.element.innerHTML.includes('CMS Appendix PP: non-drug approaches are considered first unless contraindicated. Check for an earlier intervention on the same shift. Review eMAR and notes for timing or additional documentation. Sleep medications are not checked.'));assert.ok(!m.element.innerHTML.includes('charted first'));assert.match(m.element.innerHTML,/GDR attempted Nov 14/);assert.match(m.element.innerHTML,/GDR contraindicated Nov 13/);assert.ok(m.element.innerHTML.includes('data-remove-mark="'+mark.id+'"'));
 await m.click({removeMark:mark.id});assert.equal(m.node('remove-mark-dialog').open,true);assert.equal(m.node('remove-mark-detail').innerHTML,'<strong>GDR attempted</strong> · Nov 14'+(new Date().getFullYear()===2026?'':', 2026'));assert.match(m.node('remove-mark-medication').textContent,/Test, Resident 01/);
 await m.click({action:'close-remove-mark'});assert.equal(m.ui.getStore().marks.some(item=>item.id===mark.id),true);
 await m.click({removeMark:mark.id});await m.submit({id:'remove-mark-form',dataset:{}});assert.equal(m.ui.getStore().marks.some(item=>item.id===mark.id),false);assert.equal(m.node('remove-mark-dialog').open,false);assert.match(m.element.innerHTML,/Mark removed\./);
});

test('mark removal observes both read-only and busy changes, including an already open confirmation',async t=>{
 const store=createSample(),mark=store.marks[0],m=mounted(store);t.after(()=>m.restore());await m.click({removeMark:mark.id});assert.equal(m.node('remove-mark-dialog').open,true);
 m.ui.updateStatus({readOnly:true});await m.submit({id:'remove-mark-form',dataset:{}});assert.equal(m.ui.getStore().marks.length,store.marks.length);
 await m.click({action:'close-remove-mark'});await m.click({removeMark:mark.id});assert.equal(m.node('remove-mark-dialog').open,false);
 m.ui.updateStatus({readOnly:false,busy:true});await m.click({removeMark:mark.id});assert.equal(m.node('remove-mark-dialog').open,false);
 m.ui.updateStatus({busy:false});await m.click({removeMark:mark.id});m.ui.updateStatus({busy:true});await m.submit({id:'remove-mark-form',dataset:{}});assert.equal(m.ui.getStore().marks.length,store.marks.length);
});

test('new psychotropic classes have their requested resident table labels',async t=>{
 const store=createSample(),key=Object.keys(store.residents)[0];for(const order of store.orders)if(order.residentKey===key)order.psychotropicClass='mood stabilizer';
 const m=mounted(store);t.after(()=>m.restore());await m.open(key);assert.match(m.element.innerHTML,/Mood stabilizer/);
 const changed=structuredClone(store);for(const order of changed.orders)if(order.residentKey===key)order.psychotropicClass='other psychotropic';m.ui.updateStore(changed);assert.match(m.element.innerHTML,/Other psychotropic/);
});


test('search preserves the existing log DOM when the matching observations do not change',async t=>{
 const m=mounted(createSample(),{view:'behavior-log'});t.after(()=>m.restore());
 const type=value=>m.listeners.get('input')({target:{id:'behavior-search',dataset:{},value,selectionStart:value.length,selectionEnd:value.length}});
 const initial=m.renders;type('T');type('Te');type('Test');await wait(240);assert.equal(m.renders,initial,'all Test resident observations still match');
 type('Test, Resident 01');await wait(240);assert.equal(m.renders,initial+1,'narrowing the observations refreshes the result');
 type('TEST, RESIDENT 01');await wait(240);assert.equal(m.renders,initial+1,'case-only edits keep identical results');
 type('Test, Resident 02');await wait(240);assert.equal(m.renders,initial+2,'a different equal-length result still refreshes');
 type('zzzz');await wait(240);assert.equal(m.renders,initial+3);type('zzzzz');await wait(240);assert.equal(m.renders,initial+3,'the same empty result needs no replacement');
 type('');await wait(240);assert.equal(m.renders,initial+4);
 await m.listeners.get('change')({target:{dataset:{control:'log-unit'},value:'Unit 2'}});const unitRender=m.renders;type('Test');await wait(240);assert.equal(m.renders,unitRender,'the normal unit-filter render refreshes the reusable result');
});

test('shared short dates and weekday log labels keep exact UTC report days across years and daylight-saving boundaries',()=>{
 const prior=process.env.TZ;
 try{for(const tz of ['America/New_York','Pacific/Honolulu','Pacific/Kiritimati']){
  process.env.TZ=tz;
  for(const [date,full,weekday]of [['2024-02-29','Feb 29, 2024','Thu'],['2026-03-08','Mar 8, 2026','Sun'],['2026-11-01','Nov 1, 2026','Sun'],['2026-12-31','Dec 31, 2026','Thu'],['2027-01-01','Jan 1, 2027','Fri']]){
   const expected=date.slice(0,4)===String(new Date().getFullYear())?full.replace(/, \d{4}$/,''):full;
   const store=Model.createStore({facility:{id:'TEST-BUILDING',name:'Test Building'}}),key=Model.residentKey(store.facility.id,'1001');
   store.residents[key]={key,pccId:'1001',name:'Test, Resident 01',longStay:false};store.coverage.behaviors=[{from:date,to:date}];store.behaviors=[{key:'Test-observation-01',residentKey:key,date,time:'08:00',behaviors:['Pacing'],interventions:[]}];
   const m=mounted(store,{view:'behavior-log'});try{assert.ok(m.element.innerHTML.includes('<span class="small">'+weekday+', '+expected+'</span>'),tz+' '+date);assert.ok(m.element.innerHTML.includes('Test Building · '+expected));}finally{m.restore();}
  }
 }}finally{if(prior===undefined)delete process.env.TZ;else process.env.TZ=prior;}
});


test('a changed debounced search replaces only the existing view and restores the input selection',async t=>{
 const m=mounted(createSample(),{view:'behavior-log',contentOnly:true});t.after(()=>m.restore());const shellRenders=m.renders;
 m.listeners.get('input')({target:{id:'behavior-search',dataset:{},value:'Test, Resident 01',selectionStart:6,selectionEnd:14}});
 await wait(240);assert.equal(m.renders,shellRenders);assert.equal(m.viewRenders,1);assert.ok(m.content.value.includes('value="Test, Resident 01"'));assert.deepEqual(m.node('behavior-search').selection,[6,14]);
 m.listeners.get('input')({target:{id:'behavior-search',dataset:{},value:'TEST, RESIDENT 01',selectionStart:17,selectionEnd:17}});await wait(240);assert.equal(m.viewRenders,1,'unchanged matches preserve the current native input');
});


test('Rising tooltip matches the exact mock text while other hint citations remain',t=>{
 const store=createSample(),m=mounted(store);t.after(()=>m.restore());const rising=Model.residentReviewList(store).filter(summary=>summary.rising);assert.equal(rising.length,6);
 for(const summary of rising)assert.ok(m.element.innerHTML.includes('role="tooltip">'+summary.rising.hover+'</span></span>'),summary.resident.name);
 assert.ok(m.element.innerHTML.includes('Source: PCC Behavior Monitoring and Interventions.</span>'),'existing PCC citations remain');
 assert.ok(m.element.innerHTML.includes('CMS Appendix PP'),'existing medication CMS explanations remain');
});
