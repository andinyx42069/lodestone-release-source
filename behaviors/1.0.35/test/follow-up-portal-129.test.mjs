import test from 'node:test';
import assert from 'node:assert/strict';
import {mountFollowUpPopovers} from '../src/follow-up-popover.mjs';

function fixture({width=1333,height=745,table={left:190,right:1190},line={left:1080,top:180,width:100,height:20},tipHeight=140,landmark='main'}={}){
 const saved=Object.fromEntries(['window','document','requestAnimationFrame'].map(name=>[name,Object.getOwnPropertyDescriptor(globalThis,name)]));
 const listeners=new Map();
 const events=()=>({addEventListener(type,fn){if(!listeners.has(type))listeners.set(type,new Set());listeners.get(type).add(fn);},removeEventListener(type,fn){listeners.get(type)?.delete(fn);}});
 class Node{
  constructor(className='',bounds={}){this.nodeType=1;this.tagName='DIV';this.className=className;this.bounds=bounds;this.children=[];this.parentElement=null;this.style={};this.id='';Object.assign(this,events());}
  appendChild(node){node.remove();node.parentElement=this;this.children.push(node);return node;}
  remove(){if(this.parentElement)this.parentElement.children=this.parentElement.children.filter(n=>n!==this);this.parentElement=null;}
  contains(node){if(node!=null&&typeof node.nodeType!=='number')throw new TypeError('Node.contains requires a Node');for(let n=node;n;n=n.parentElement)if(n===this)return true;return false;}
  matches(selector){return selector.split(',').some(value=>{value=value.trim();return value.startsWith('.')?this.className.split(' ').includes(value.slice(1)):value==='main'?this.tagName==='MAIN':value==='[role="main"]'?this.role==='main':false;});}
  closest(selector){for(let n=this;n;n=n.parentElement)if(n.matches(selector))return n;return null;}
  querySelector(selector){return selector===':scope > .hint-text'?this.children.find(n=>n.matches('.hint-text'))??null:null;}
  removeAttribute(name){if(name==='style')this.style={};}
  get isConnected(){return body.contains(this);}
  getBoundingClientRect(){const left=parseFloat(this.style.left) || this.bounds.left || 0,top=parseFloat(this.style.top) || this.bounds.top || 0,width=parseFloat(this.style.width) || this.bounds.width || ((this.bounds.right??0)-left),max=parseFloat(this.style.maxHeight),height=Math.min(this.bounds.height??0,Number.isFinite(max)?max:Infinity);return {left,top,width,height,right:left+width,bottom:top+height};}
 }
 const body=new Node(),host=new Node(),main=landmark?new Node():null,area=new Node('table-scroll',{...table,top:90,height:500}),cell=new Node('follow-up-cell'),hint=new Node('hint follow-up-hint',line),tip=new Node('hint-text',{width:330,height:tipHeight});
 if(main){if(landmark==='main')main.tagName='MAIN';else main.role='main';host.appendChild(main);}
 tip.id='Test-tooltip-129';hint.appendChild(tip);cell.appendChild(hint);area.appendChild(cell);(main??host).appendChild(area);body.appendChild(host);
 let scrollCalls=0;globalThis.document={body,activeElement:hint,createElement:()=>new Node()};globalThis.window={innerWidth:width,innerHeight:height,...events(),scrollBy(){scrollCalls++;}};globalThis.requestAnimationFrame=fn=>fn();
 const app=mountFollowUpPopovers(host),dispatch=(type,event={})=>{for(const fn of [...listeners.get(type)??[]])fn({type,...event});};
 return {app,host,main,area,cell,hint,tip,body,listeners,dispatch,get scrollCalls(){return scrollCalls;},open(type='focusin'){return app.handle({type,target:hint,clientX:line.left+2,clientY:line.top+2});},restore(){app.destroy();for(const[name,descriptor]of Object.entries(saved)){if(descriptor)Object.defineProperty(globalThis,name,descriptor);else delete globalThis[name];}}};
}

test('follow-up description stays in the existing main landmark outside the scroll area without a row-flow slot',t=>{
 const f=fixture();t.after(()=>f.restore());const children=f.cell.children.slice();f.open();
 assert.equal(f.cell.children.length,children.length);assert.deepEqual(f.cell.children,children);
 assert.equal(f.area.contains(f.tip),false);assert.equal(f.tip.parentElement.className,'follow-up-popup-layer');
 assert.equal(f.tip.parentElement.parentElement,f.main);assert.equal(f.tip.style.position,'fixed');
 assert.equal(f.tip.id,'Test-tooltip-129');assert.equal(document.activeElement,f.hint);assert.equal(f.scrollCalls,0);
 f.app.close();assert.equal(f.tip.parentElement,f.hint);assert.deepEqual(f.tip.style,{});
});
test('an existing explicit main role receives the fixed portal without creating another landmark',t=>{
 const f=fixture({landmark:'role'});t.after(()=>f.restore());f.open();
 assert.equal(f.tip.parentElement.parentElement,f.main);assert.equal(f.main.role,'main');assert.equal(f.area.contains(f.tip),false);assert.equal(f.host.children.length,1);
});
test('without a main ancestor the portal uses the existing app host outside the table',t=>{
 const f=fixture({landmark:null});t.after(()=>f.restore());f.open();
 assert.equal(f.tip.parentElement.parentElement,f.host);assert.equal(f.area.contains(f.tip),false);assert.equal(f.host.role,undefined);assert.equal(f.body.children.length,1);
});
test('floating description fits the table visible right edge and opens from the active line',t=>{
 const f=fixture();t.after(()=>f.restore());f.open();const tip=f.tip.getBoundingClientRect(),line=f.hint.getBoundingClientRect();
 assert.ok(tip.right<=1190&&tip.left>=190);assert.ok(tip.top>=line.bottom);assert.equal(f.scrollCalls,0);
});
test('phone description remains inside the visible table and viewport',t=>{
 const f=fixture({width:390,height:844,table:{left:16,right:374},line:{left:330,top:300,width:40,height:18}});t.after(()=>f.restore());f.open();const tip=f.tip.getBoundingClientRect();
 assert.ok(tip.left>=16&&tip.right<=374&&tip.bottom<=836);assert.ok(tip.width>=300);
});
test('description near the window bottom opens above the line without moving the page',t=>{
 const f=fixture({line:{left:1080,top:680,width:100,height:20}});t.after(()=>f.restore());f.open();
 assert.ok(f.tip.getBoundingClientRect().bottom<f.hint.getBoundingClientRect().top);assert.ok(f.tip.getBoundingClientRect().top>=8);assert.equal(f.scrollCalls,0);
});
test('Escape closes the floating description and retains the hint keyboard focus',t=>{
 const f=fixture();t.after(()=>f.restore());f.open();let prevented=0;f.dispatch('keydown',{key:'Escape',preventDefault(){prevented++;}});
 assert.equal(prevented,1);assert.equal(f.tip.parentElement,f.hint);assert.equal(document.activeElement,f.hint);assert.equal(f.body.children.length,1);
});
test('pointer-mode table or window scrolling closes the popup without changing focus',t=>{
 const f=fixture();t.after(()=>f.restore());f.open('pointerover');f.dispatch('scroll');assert.equal(f.tip.parentElement,f.hint);assert.equal(document.activeElement,f.hint);
 f.open('pointerover');f.dispatch('resize');assert.equal(f.tip.parentElement,f.hint);
});
test('scrolling within a long description preserves it while outer and visual viewport scrolling close it',t=>{
 const f=fixture({tipHeight:900});t.after(()=>f.restore());f.open('pointerover');const layer=f.tip.parentElement;
 f.dispatch('scroll',{target:f.tip});assert.equal(f.tip.parentElement,layer);assert.equal(f.tip.style.overflowY,'auto');
 const inner=new f.tip.constructor('follow-up-note');f.tip.appendChild(inner);f.dispatch('scroll',{target:inner});assert.equal(f.tip.parentElement,layer);
 f.dispatch('scroll',{target:f.area});assert.equal(f.tip.parentElement,f.hint);assert.equal(document.activeElement,f.hint);
 f.open('pointerover');assert.doesNotThrow(()=>f.dispatch('scroll',{target:{width:1333,height:745}}));assert.equal(f.tip.parentElement,f.hint);
});
test('outer scrolling repositions a keyboard-focused popup with its line and closes it only after losing focus or leaving view',t=>{
 const f=fixture({line:{left:400,top:180,width:100,height:20}});t.after(()=>f.restore());f.open();const layer=f.tip.parentElement,before=f.tip.getBoundingClientRect();
 f.hint.bounds.left=310;f.hint.bounds.top=240;f.dispatch('scroll',{target:f.area});const after=f.tip.getBoundingClientRect();
 assert.equal(f.tip.parentElement,layer);assert.equal(document.activeElement,f.hint);assert.notEqual(after.left,before.left);assert.notEqual(after.top,before.top);
 assert.ok(after.top>=f.hint.getBoundingClientRect().bottom&&after.right<=1190);assert.equal(f.area.contains(f.tip),false);assert.equal(f.scrollCalls,0);
 document.activeElement=f.cell;f.dispatch('scroll',{target:f.area});assert.equal(f.tip.parentElement,f.hint);
 document.activeElement=f.hint;f.open();f.hint.bounds.top=800;f.dispatch('scroll',{target:f.area});assert.equal(f.tip.parentElement,f.hint);assert.equal(document.activeElement,f.hint);
});
test('pointer can enter the portaled description and leaving its cell/description closes it',t=>{
 const f=fixture();t.after(()=>f.restore());f.open('pointerover');f.dispatch('pointermove',{target:f.tip,clientX:1000,clientY:250});assert.notEqual(f.tip.parentElement,f.hint);
 f.dispatch('pointermove',{target:f.body,clientX:10,clientY:10});assert.equal(f.tip.parentElement,f.hint);
});
test('opening a different hint restores the former tooltip and leaves only one portal',t=>{
 const f=fixture();t.after(()=>f.restore());f.open();
 const other=new f.hint.constructor('hint follow-up-hint',{left:1000,top:210,width:100,height:20}),tip=new f.tip.constructor('hint-text',{width:330,height:100});other.appendChild(tip);f.cell.appendChild(other);
 f.app.handle({type:'focusin',target:other});assert.equal(f.tip.parentElement,f.hint);assert.equal(tip.parentElement.className,'follow-up-popup-layer');
 assert.equal(f.main.children.filter(n=>n.className==='follow-up-popup-layer').length,1);
 f.app.destroy();assert.equal(tip.parentElement,other);assert.equal(f.body.children.length,1);assert.ok([...f.listeners.values()].every(s=>s.size===0));
});
