import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import * as M from '../src/model.mjs';
import {mountApp} from '../src/ui.mjs';
import {createSample} from '../src/sample.mjs';

// Authored numbered Test residents only. This fixture does not import reports.
function fixture(){
 const store=M.createStore({facility:{id:'TEST-GLANCE-UI-126',name:'Lodestone Commons'}}),keys=[1,2].map(n=>M.residentKey(store.facility.id,`TESTRES0${n}`));
 keys.forEach((key,i)=>store.residents[key]={key,pccId:`TESTRES0${i+1}`,name:`Test, Resident 0${i+1}`,unit:'Unit C',room:'01',longStay:false});
 store.coverage.behaviors=[{from:'2026-10-20',to:'2026-12-18'}];
 const add=(date,time,behaviors,unit,missing=false,key=keys[0])=>store.behaviors.push({key:`Test-glance-${store.behaviors.length}`,residentKey:key,date,time,behaviors,unit,room:'01',interventions:missing?[{name:'No Interventions Attempted',outcome:null}]:[{name:'Provide Comfort',outcome:date>='2026-11-19'?'Better':'Same'}]});
 add('2026-11-19','09:00',['Hitting Others','Pacing'],'Unit B',true);
 add('2026-11-20','17:00',['Cursing at Others'],'Unit A');
 add('2026-11-21','01:00',['Disrobing in Public'],'Unit B',true);
 add('2026-12-18','23:00',['Agitated','Wandering'],'');
 add('2026-10-20','09:00',['Hitting Others'],'Unit A',true,keys[1]);
 add('2026-10-21','17:00',['Cursing at Others','Pacing'],'Unit D',true);
 add('2026-10-22','01:00',['Rummaging'],'Unit D');
 return store;
}
function mount(store=fixture()){
 const names=['window','document','location','requestAnimationFrame'],old=new Map(names.map(name=>[name,Object.getOwnPropertyDescriptor(globalThis,name)])),listeners=new Map(),focusCalls=[];
 const selectNode={focus:options=>focusCalls.push(options)},host={innerHTML:'',contains:()=>true,querySelector:selector=>selector==='[data-control="behaviors-by"]'?selectNode:null,querySelectorAll:()=>[],addEventListener:(name,fn)=>listeners.set(name,fn),removeEventListener(){}};
 globalThis.location={hash:'#dashboard'};globalThis.document={activeElement:null,getElementById:()=>null};globalThis.window={innerWidth:1333,innerHeight:745,addEventListener(){},removeEventListener(){}};globalThis.requestAnimationFrame=fn=>fn();
 const app=mountApp({store,element:host,status:{sample:true}});
 return {app,host,listeners,focusCalls,change:(control,value)=>listeners.get('change')({target:{dataset:{control},value}}),period:value=>listeners.get('click')({target:{closest:()=>({dataset:{periodScope:'glance',period:value},disabled:false})}}),restore(){app.destroy();for(const [name,descriptor]of old){if(descriptor)Object.defineProperty(globalThis,name,descriptor);else delete globalThis[name];}}};
}
const card=(html,id)=>html.split(`id="${id}"`)[1]?.split('</section>')[0]??'';
const tiles=html=>card(html,'at-a-glance').split('<div class="tile">').slice(1).map(part=>part.split('<div class="tile-label">')[0]);
const rows=html=>[...card(html,'behaviors-by').matchAll(/<tr><th scope="row">([^<]+)<\/th>([\s\S]*?)<\/tr>/g)].map(match=>({name:match[1],html:match[2]}));
const counts=(html,which)=>rows(html).map(row=>Number(row.html.match(new RegExp(`class="num ${which}-count[^\"]*">(\\d+)`))?.[1]));

test('five glance tiles use named square SVG focus targets and exact value-only tooltips',t=>{
 const ui=mount();t.after(()=>ui.restore());const glance=card(ui.host.innerHTML,'at-a-glance'),all=tiles(ui.host.innerHTML);
 assert.equal(all.length,5);assert.equal((glance.match(/class="metric-comparison"/g)||[]).length,5);
 for(const [direction,path]of Object.entries({up:'M6 15V2M1.8 6.2L6 2l4.2 4.2',down:'M6 1v13M1.8 9.8L6 14l4.2-4.2',same:'M1 8h14'})){
  assert.ok(glance.includes(`data-direction="${direction}"`));assert.ok(glance.includes(`d="${path}"`));
 }
 assert.match(glance,/tabindex="0" role="img" aria-label="Down, was 2"/);assert.match(glance,/aria-label="Up, was 0%"/);assert.match(glance,/aria-label="No change, was 0"/);
 const tips=[...glance.matchAll(/<span class="comparison-tip"[^>]*role="tooltip">([^<]*)<\/span>/g)].map(match=>match[1]);assert.deepEqual(tips,['Was 2','Was 2','Was 0%','Was 0','Was 2']);
 assert.equal((glance.match(/stroke-width="1.3" stroke-linecap="square"/g)||[]).length,5);assert.match(glance,/width="16" height="16" viewBox="0 0 16 16"/);
 const visible=glance.replace(/<span class="comparison-tip"[\s\S]*?<\/span>/g,'').replace(/<[^>]*>/g,'');assert.doesNotMatch(visible,/\bwas\b/i);assert.doesNotMatch(glance,/class="change"|glance-note|breakdowns|bar-legend/);
});

test('the fifth tile retains the old entry counting, label guidance and source without adding them to arrow tips',t=>{
 const store=fixture(),data=M.dashboard(store),ui=mount(store);t.after(()=>ui.restore());const fifth=card(ui.host.innerHTML,'at-a-glance').split('<div class="tile">')[5];
 assert.match(fifth,new RegExp(`tile-number">${data.noIntervention.count}<span class="denom">of ${data.noIntervention.total}`));assert.match(fifth,/data-comparison-last/);
 assert.match(fifth,/tile-label"><span class="hint [^"]*"[^>]*>No intervention charted/);assert.match(fifth,/Entries with a real behavior and No Interventions Attempted charted/);assert.match(fifth,/Source: PCC Behavior Monitoring and Interventions\./);
 const tip=fifth.match(/<span class="comparison-tip"[^>]*>(.*?)<\/span>/)?.[1];assert.equal(tip,'Was 2');
});

test('all comparison arrows are suppressed for incomplete shared coverage even when daily comparison exists',t=>{
 const store=fixture();store.coverage.behaviors=[{from:'2026-11-19',to:'2026-12-18'}];assert.equal(M.dashboard(store).chartedDaily.previous,0);
 const ui=mount(store);t.after(()=>ui.restore());assert.doesNotMatch(card(ui.host.innerHTML,'at-a-glance'),/metric-comparison|comparison-tip/);assert.match(card(ui.host.innerHTML,'behaviors-by'),/data-comparison="false"/);
});

test('All dates suppresses every arrow and previous table component while retaining current facts',async t=>{
 const ui=mount();t.after(()=>ui.restore());await ui.period('all');const glance=card(ui.host.innerHTML,'at-a-glance'),table=card(ui.host.innerHTML,'behaviors-by');
 assert.doesNotMatch(glance,/metric-comparison|comparison-tip/);assert.match(table,/>All dates<\/th>/);assert.doesNotMatch(table,/previous-count|behavior-bar previous|behaviors-by-change|>Change<\/th>/);assert.equal(counts(ui.host.innerHTML,'current').reduce((a,b)=>a+b),10);
});

test('a fully covered prior period without outcomes suppresses only the Improved arrow',t=>{
 const store=fixture();for(const row of store.behaviors)if(row.date<'2026-11-19')for(const intervention of row.interventions)intervention.outcome=null;
 const ui=mount(store);t.after(()=>ui.restore());const all=tiles(ui.host.innerHTML);assert.doesNotMatch(all[2],/metric-comparison|comparison-tip/);assert.match(all[2],/tile-number">100%/);assert.equal(all.filter(tile=>tile.includes('metric-comparison')).length,4);
});

test('the category table is the last dashboard card with known counts, shares, signed changes and shared scaling',t=>{
 const ui=mount();t.after(()=>ui.restore());const html=ui.host.innerHTML,table=card(html,'behaviors-by'),body=rows(html);
 assert.ok(html.indexOf('id="behaviors-by"')>html.indexOf('id="behaviors-over-time"'));assert.equal([...html.matchAll(/<section class="card" id="([^"]+)"/g)].at(-1)[1],'behaviors-by');
 assert.match(table,/<select data-control="behaviors-by" aria-label="Behaviors by"/);assert.match(table,/<div class="table-scroll" tabindex="0" role="region" aria-label="Behaviors by category">/);assert.match(table,/<span class="visually-hidden">Bars<\/span>/);
 assert.deepEqual(body.map(row=>row.name),['Physical toward others','Verbal toward others','Socially inappropriate','Other']);assert.deepEqual(counts(html,'current'),[1,1,1,3]);assert.deepEqual(counts(html,'previous'),[1,1,1,1]);
 assert.deepEqual(body.map(row=>row.html.match(/behavior-share">([^<]+)/)[1]),['17%','17%','17%','50%']);assert.match(body[3].html,/>\+2<\/span>/);assert.match(body[0].html,/>Same<\/span>/);
 assert.match(body[3].html,/aria-hidden="true"><div class="behavior-bars"><span class="behavior-bar current" style="width:100%"><\/span><span class="behavior-bar previous" style="width:33\.33333333333333%">/);assert.match(table,/>Last 30 days<\/th>/);assert.match(table,/>Oct 20 to Nov 18<\/th>/);
});

test('changing category, shift and unit keeps focus on the replacement select and preserves prior-only units',async t=>{
 const ui=mount();t.after(()=>ui.restore());await ui.change('behaviors-by','shift');assert.deepEqual(rows(ui.host.innerHTML).map(row=>row.name),['Day','Evening','Night']);assert.deepEqual(counts(ui.host.innerHTML,'current'),[2,1,3]);assert.deepEqual(counts(ui.host.innerHTML,'previous'),[1,2,1]);
 await ui.change('behaviors-by','unit');assert.deepEqual(rows(ui.host.innerHTML).map(row=>row.name),['Unit A','Unit B','Unit C','Unit D']);assert.deepEqual(counts(ui.host.innerHTML,'current'),[1,3,2,0]);assert.deepEqual(counts(ui.host.innerHTML,'previous'),[1,0,0,3]);
 const priorOnly=rows(ui.host.innerHTML).at(-1).html;assert.match(priorOnly,/behavior-bar current" style="width:0%/);assert.match(priorOnly,/behavior-bar previous" style="width:100%/);assert.match(priorOnly,/>-3<\/span>/);assert.match(priorOnly,/data-direction="down"/);assert.deepEqual(ui.focusCalls,[{preventScroll:true},{preventScroll:true}]);
});

test('the selected breakdown follows shared month controls and labels while keeping its selected view',async t=>{
 const store=fixture();store.coverage.behaviors[0].from='2026-10-02';const ui=mount(store);t.after(()=>ui.restore());await ui.change('behaviors-by','unit');await ui.change('month-trend','2026-11');const table=card(ui.host.innerHTML,'behaviors-by');
 assert.match(table,/value="unit" selected/);assert.match(table,/>November 2026<\/th>/);assert.match(table,/Nov 1 to Nov 30/);assert.match(table,/>Oct 2 to Oct 31<\/th>/);assert.equal(counts(ui.host.innerHTML,'current').reduce((a,b)=>a+b),4);
});

test('a covered period with zero current behaviors shows only the exact empty table message',t=>{
 const store=fixture();store.behaviors=store.behaviors.filter(row=>row.date<'2026-11-19');const ui=mount(store);t.after(()=>ui.restore());const table=card(ui.host.innerHTML,'behaviors-by');assert.match(table,/<p class="empty">No behaviors in this period\.<\/p>/);assert.doesNotMatch(table,/<table/);
});

test('sample category, shift and unit table totals match the current and complete prior model periods',async t=>{
 const store=createSample(),data=M.dashboard(store),ui=mount(store);t.after(()=>ui.restore());const old=M.dashboard(store,data.previousPeriod);
 for(const view of ['category','shift','unit']){await ui.change('behaviors-by',view);assert.equal(counts(ui.host.innerHTML,'current').reduce((a,b)=>a+b),data.behaviors);assert.equal(counts(ui.host.innerHTML,'previous').reduce((a,b)=>a+b),old.behaviors);}
});

function tipTarget({left=100,top=100,arrowRight=160,width=80,last=false}={}){
 const tip={offsetWidth:width,offsetHeight:37,style:{}},line={getBoundingClientRect:()=>({left,top})},comparison={querySelector:()=>tip,closest:selector=>selector==='.tile-number'?line:null,getBoundingClientRect:()=>({right:arrowRight}),hasAttribute:()=>last};
 return {tip,target:{closest:selector=>selector==='.metric-comparison'?comparison:null}};
}
test('comparison tooltips align to the number line, flip left for the fifth tile or overflow, and stay within viewport',t=>{
 const ui=mount();t.after(()=>ui.restore());
 for(const [options,expected]of [[{},'172px'],[{left:500,last:true},'408px'],[{left:1100,arrowRight:1270,width:100},'988px'],[{left:32,arrowRight:94,width:60,last:true},'106px'],[{left:2,arrowRight:10,width:1317,last:true},'8px']]){
  const {tip,target}=tipTarget(options);ui.listeners.get('focusin')({target});assert.equal(tip.style.left,expected);assert.equal(tip.style.top,'100px');
 }
 const {tip,target}=tipTarget({top:800});ui.listeners.get('pointerover')({target});assert.equal(tip.style.top,'700px');
});

test('comparison placement avoids adjacent numeric text and denominators while ignoring empty number-line block space',t=>{
 const ui=mount();t.after(()=>ui.restore());const tip={offsetWidth:60.234,offsetHeight:37,style:{}},rect=(left,right)=>({left,right,top:100,bottom:132});
 const ownText={nodeType:3,rect:rect(480,500)},otherText={nodeType:3,rect:rect(619.25,650)},denom={getBoundingClientRect:()=>rect(700,720)};
 const number={firstChild:ownText,getBoundingClientRect:()=>({left:480,right:700,top:100,bottom:132}),querySelector:()=>null},other={firstChild:otherText,getBoundingClientRect:()=>({left:600,right:900,top:100,bottom:132}),querySelector:()=>denom};
 const selected=[];document.createRange=()=>{let node;return{selectNodeContents(value){node=value;selected.push(value);},getBoundingClientRect:()=>node.rect,detach(){}};};
 const comparison={querySelector:()=>tip,closest:selector=>selector==='.tile-number'?number:selector==='.tiles'?{querySelectorAll:()=>[number,other]}:null,getBoundingClientRect:()=>({right:550.125}),hasAttribute:()=>false},target={closest:selector=>selector==='.metric-comparison'?comparison:null};
 ui.listeners.get('focusin')({target});assert.ok(Math.abs(parseFloat(tip.style.left)-407.766)<.001,'the right-side collision with the next number chooses the clear left side');assert.equal(tip.style.top,'100px');assert.deepEqual(selected,[ownText,otherText]);
 otherText.rect=rect(800,830);denom.getBoundingClientRect=()=>rect(619.25,650);ui.listeners.get('pointerover')({target});assert.ok(Math.abs(parseFloat(tip.style.left)-407.766)<.001,'a neighboring denominator also blocks the right side');
 denom.getBoundingClientRect=()=>rect(700,720);ui.listeners.get('focusin')({target});assert.equal(tip.style.left,'562.125px','the wide neighboring block does not block clear text space');
});

test('regular source hints retain their existing below-or-above placement',t=>{
 const ui=mount();t.after(()=>ui.restore());const tip={offsetWidth:100,offsetHeight:80,style:{}},hint={classList:{contains:()=>false},querySelector:()=>tip,getBoundingClientRect:()=>({left:200,top:100,bottom:120})},target={closest:selector=>selector==='.hint'?hint:null};
 ui.listeners.get('focusin')({target});assert.deepEqual(tip.style,{left:'200px',top:'127px'});
});

test('comparison and table styles retain square quiet marks, the ink focus ring, five desktop and two mobile columns',()=>{
 const css=readFileSync(new URL('../src/styles.css',import.meta.url),'utf8');
 assert.match(css,/grid-template-columns:repeat\(5,auto\);justify-content:space-between;gap:16px;margin:16px 0 14px/);assert.match(css,/@media\(max-width:950px\)\{[^\n]*grid-template-columns:repeat\(2,minmax\(0,1fr\)\)/);assert.match(css,/\.metric-comparison:focus\{outline:3px solid var\(--ink\);outline-offset:4px\}/);
 assert.match(css,/\.comparison-tip\{[^}]*padding:8px 12px[^}]*12\.5px\/1\.5/);assert.match(css,/\.behavior-bar.current\{height:9px;background:#45616d\}/);assert.match(css,/\.behavior-bar.previous\{height:4px;background:#b9c4c8\}/);assert.match(css,/\.behavior-bars\{[^}]*gap:3px/);assert.doesNotMatch(css,/\.bar-legend|\.bar-piece|\.breakdowns/);
});
