import test from 'node:test';
import assert from 'node:assert/strict';
import * as M from '../src/model.mjs';
import {mountApp} from '../src/ui.mjs';
import {createSample} from '../src/sample.mjs';

function mount(store=createSample(),{view='dashboard',width=null,observer=false}={}){
 const old=Object.fromEntries(['window','document','location','requestAnimationFrame','ResizeObserver'].map(name=>[name,Object.getOwnPropertyDescriptor(globalThis,name)])),listeners=new Map(),windowListeners=new Map(),observers=[];let html='',charts=[];
 const host={contains:node=>node?.isConnected!==false,querySelector:()=>null,querySelectorAll:selector=>selector==='.chart-wrap[data-chart-id]'?charts:[],addEventListener:(name,fn)=>listeners.set(name,fn),removeEventListener:name=>listeners.delete(name),get innerHTML(){return html;},set innerHTML(value){for(const node of charts)node.isConnected=false;html=value;charts=[...value.matchAll(/<div class="chart-wrap" data-chart-id="([^"]+)">([\s\S]*?<\/svg>)<\/div>/g)].map(([,id,svg])=>({dataset:{chartId:id},isConnected:true,width:width??0,writes:0,svg,getBoundingClientRect(){return{width:this.width};},get innerHTML(){return this.svg;},set innerHTML(next){this.writes++;this.svg=next;}}));}};
 globalThis.document={getElementById:()=>null,activeElement:null};globalThis.location={hash:'#'+view};globalThis.window={addEventListener:(name,fn)=>windowListeners.set(name,fn),removeEventListener:name=>windowListeners.delete(name),scrollTo(){}};globalThis.requestAnimationFrame=fn=>fn();
 if(observer)globalThis.ResizeObserver=class{constructor(callback){this.callback=callback;this.nodes=[];this.disconnected=false;observers.push(this);}observe(node){this.nodes.push(node);}disconnect(){this.disconnected=true;}};else delete globalThis.ResizeObserver;
 const app=mountApp({store,element:host,status:{sample:true}});
 return{app,host,listeners,windowListeners,observers,charts:()=>charts,period:value=>listeners.get('click')({target:{closest:()=>({dataset:{periodScope:'glance',period:value},disabled:false})}}),restore(){app.destroy();for(const[name,descriptor]of Object.entries(old)){if(descriptor)Object.defineProperty(globalThis,name,descriptor);else delete globalThis[name];}}};
}
const section=(html,id)=>html.split(`id="${id}"`)[1]?.split('</section>')[0]??'';
const line=(html,id)=>section(html,id).match(/class="period-dates">([^<]*)<\/div>/)?.[1]??'';

test('period copy shares the exact arrow/table coverage gate for 30, 90 and All dates',async t=>{
 const ui=mount();t.after(()=>ui.restore());for(const value of ['30','90','all']){await ui.period(value);const a=line(ui.host.innerHTML,'at-a-glance'),b=line(ui.host.innerHTML,'behaviors-by');assert.equal(a,b);if(value==='30'){assert.match(a,/compared with/);assert.match(section(ui.host.innerHTML,'at-a-glance'),/metric-comparison/);}else{assert.doesNotMatch(a,/compared with/);assert.doesNotMatch(section(ui.host.innerHTML,'at-a-glance'),/metric-comparison/);assert.match(section(ui.host.innerHTML,'behaviors-by'),/data-comparison="false"/);}}
});

test('chart date labels use month names and a positive median is capitalized while zero medians have no line or label',t=>{
 const ui=mount();t.after(()=>ui.restore());const chart=ui.charts()[0].svg;assert.match(chart,/>Oct 16<\/text>/);assert.match(chart,/>Median 4<\/text>/);assert.doesNotMatch(chart,/>\d{1,2}\/\d{1,2}/);
 const store=createSample();store.behaviors=store.behaviors.filter(row=>row.date==='2026-11-14');const zero=mount(store);try{assert.equal(M.dailySeries(store,M.periodFor(store)).median,0);assert.doesNotMatch(zero.charts()[0].svg,/class="median"|class="median-label"/);assert.match(zero.charts()[0].svg,/class="bar"/);}finally{zero.restore();}
});

test('the Behavior log date line includes the weekday with time on its separate second line',t=>{
 const ui=mount(createSample(),{view:'behavior-log'});t.after(()=>ui.restore());assert.match(ui.host.innerHTML,/<td class="nowrap"><span class="small">Sat, Nov 14<\/span><br><b>\d{1,2}:\d{2} (?:AM|PM)<\/b>/);const visible=ui.host.innerHTML.replace(/<[^>]*>/g,'');assert.doesNotMatch(visible,/\b\d{1,2}\/\d{1,2}\/\d{2,4}\b/);
});

test('all date labels use current browser year rather than matching a historical report year',t=>{
 const RealDate=globalThis.Date;class FixedDate extends RealDate{constructor(...args){super(...(args.length?args:['2026-12-19T12:00:00Z']));}static now(){return RealDate.parse('2026-12-19T12:00:00Z');}}globalThis.Date=FixedDate;t.after(()=>{globalThis.Date=RealDate;});
 const store=M.createStore({facility:{id:'TEST-DATES-127',name:'Lodestone Commons'}}),key=M.residentKey(store.facility.id,'TESTRES01');store.residents[key]={key,pccId:'TESTRES01',name:'Test, Resident 01',longStay:false};store.coverage.behaviors=[{from:'2025-11-01',to:'2025-11-14'}];store.behaviors=[{key:'Test-date-entry',residentKey:key,date:'2025-11-14',time:'23:30',behaviors:['Pacing'],interventions:[]}];const ui=mount(store,{view:'behavior-log'});t.after(()=>ui.restore());assert.match(ui.host.innerHTML,/Fri, Nov 14, 2025/);assert.match(ui.host.innerHTML,/Lodestone Commons · Nov 14, 2025<\/p>/);assert.doesNotMatch(ui.host.innerHTML,/Nov 14, 2025, 2025/);
});

test('responsive chart viewBox uses the measured container width and changes only tick density and geometry',t=>{
 const store=createSample(),before=JSON.stringify(store),ui=mount(store,{width:324,observer:true});t.after(()=>ui.restore());const node=ui.charts()[0],source=M.dailySeries(store,M.periodFor(store)),bars=svg=>(svg.match(/class="bar"/g)||[]).length,labels=svg=>[...svg.matchAll(/class="axis-label"[^>]*>([^<]+)<\/text>/g)].map(match=>match[1]).filter(value=>/[A-Za-z]/.test(value));
 assert.match(node.svg,/viewBox="0 0 324 242"/);assert.equal(bars(node.svg),source.days.filter(day=>day.value!==null).length);assert.match(node.svg,/>Median 4<\/text>/);const narrow=labels(node.svg);node.width=860;ui.observers[0].callback([{target:node}]);assert.match(node.svg,/viewBox="0 0 860 242"/);assert.equal(bars(node.svg),source.days.filter(day=>day.value!==null).length);assert.ok(labels(node.svg).length>narrow.length);assert.match(node.svg,/>Median 4<\/text>/);const writes=node.writes;ui.observers[0].callback([{target:node}]);assert.equal(node.writes,writes,'an unchanged measurement cannot redraw or loop');assert.equal(JSON.stringify(store),before);
});

test('a rerender disconnects the old chart observer and stale-node callbacks cannot change detached charts',t=>{
 const ui=mount(createSample(),{width:324,observer:true});t.after(()=>ui.restore());const old=ui.charts()[0],observer=ui.observers[0],writes=old.writes;ui.app.updateUserName('Test User');assert.equal(observer.disconnected,true);assert.equal(old.isConnected,false);old.width=500;observer.callback([{target:old}]);assert.equal(old.writes,writes);assert.equal(ui.observers.length,2);ui.app.destroy();assert.equal(ui.observers[1].disconnected,true);assert.equal(ui.windowListeners.has('resize'),false);assert.equal(ui.listeners.has('toggle'),false);
});

test('hidden chart wrappers defer their redraw until opened and the no-observer resize fallback remains functional',t=>{
 const ui=mount(createSample(),{width:0});t.after(()=>ui.restore());const node=ui.charts()[0];assert.equal(node.writes,0);node.width=324;ui.listeners.get('toggle')({target:{}});assert.match(node.svg,/viewBox="0 0 324 242"/);node.width=430;ui.windowListeners.get('resize')();assert.match(node.svg,/viewBox="0 0 430 242"/);assert.equal(ui.app.hasPendingReviewDrafts(),false);
});
