'use strict';
const assert=require('node:assert/strict');
const security=require('../src/security.js');
let checks=0;
function test(name,run){run();checks++;console.log('PASS '+name);}
function context(values={}){const self={};return {isSecureContext:true,self,top:self,opener:null,location:{href:'https://resident-directory.example.invalid/'},...values};}

test('security API and limits are frozen',()=>{assert(Object.isFrozen(security));assert(Object.isFrozen(security.limits));});
test('direct secure and file contexts are admitted',()=>{
  assert.deepEqual(security.assessContext(context()),{allowed:true,reason:''});
  assert(security.isContextAllowed(context({location:{href:'file:///fictional/Resident_Directory_RELEASE.html'}})));
  assert(security.isContextAllowed(context({location:{href:'http://127.0.0.1:4190/'}})));
});
test('embedded and opener-connected contexts are refused',()=>{
  assert.deepEqual(security.assessContext(context({top:{}})),{allowed:false,reason:'frame'});
  assert.deepEqual(security.assessContext(context({opener:{}})),{allowed:false,reason:'opener'});
});
test('insecure, absent and unreadable contexts fail closed',()=>{
  assert.deepEqual(security.assessContext(context({isSecureContext:false})),{allowed:false,reason:'insecure'});
  assert(!security.isContextAllowed(null));assert(!security.isContextAllowed({}));
  const blocked=context();Object.defineProperty(blocked,'top',{get(){throw new Error('Synthetic refusal');}});assert(!security.isContextAllowed(blocked));
});
test('valid JSON-shaped data retains its exact identity and values',()=>{const value={records:[{name:'<script>literal only</script>',flags:[true,false,null],amount:1.5}],warnings:[]};assert.equal(security.validateTree(value),value);});
test('all reserved property spellings are rejected at any depth',()=>{
  for(const key of ['__proto__','constructor','prototype','CONSTRUCTOR','Prototype'])assert.throws(()=>security.validateTree(JSON.parse('{"records":[{"extra":{"'+key+'":{"polluted":true}}}]}')),/reserved property/);
  assert.equal({}.polluted,undefined);
});
test('the exact supported depth is allowed and the next level is rejected',()=>{
  let valid='leaf';for(let i=0;i<16;i++)valid={child:valid};assert.equal(security.validateTree(valid),valid);
  assert.throws(()=>security.validateTree({child:valid}),/structure limits/);
});
test('wide arrays are bounded before traversing their entries',()=>{
  assert.equal(security.validateTree(Array(100000).fill(null)).length,100000);
  assert.throws(()=>security.validateTree(Array(100001).fill(null)),/oversized list/);
});
test('total node work is bounded across separate lists',()=>{
  const atLimit=Array.from({length:5},(_,i)=>Array(i===4?99994:100000).fill(null));
  assert.equal(security.validateTree(atLimit),atLimit);
  atLimit[4].push(null);assert.throws(()=>security.validateTree(atLimit),/structure limits/);
});
test('very wide objects fail within the global node budget',()=>{const value={};for(let i=0;i<500000;i++)value['field'+i]=null;assert.throws(()=>security.validateTree(value),/structure limits/);});
test('text and non-finite numeric values are bounded',()=>{
  assert.equal(security.validateTree('x'.repeat(100000)).length,100000);
  assert.throws(()=>security.validateTree('x'.repeat(100001)),/text beyond/);
  for(const number of [NaN,Infinity,-Infinity])assert.throws(()=>security.validateTree({number}),/invalid number/);
});
test('cyclic out-of-band objects terminate without recursive stack overflow',()=>{const value={};value.self=value;assert.throws(()=>security.validateTree(value),/structure limits/);});

function document(){
  function element(tag){return {tag,attributes:{},children:[],setAttribute(k,v){this.attributes[k]=v;},appendChild(child){this.children.push(child);},replaceChildren(...children){this.children=children;}};}
  return {body:element('body'),createElement:element};
}
test('refusal UI contains only safe literal DOM and a protected new-tab link',()=>{
  const doc=document(),ctx=context({opener:{},location:{href:'https://user:password@example.invalid/app?literal=%3Cscript%3E'}});
  assert.equal(security.enforceContext(ctx,doc),false);
  const main=doc.body.children[0];assert.equal(main.attributes['data-resident-security-blocked'],'true');assert.equal(main.children[0].tag,'h1');
  const link=main.children.find(x=>x.tag==='a');assert.equal(link.rel,'noopener noreferrer');assert.equal(link.target,'_blank');assert.equal(new URL(link.href).username,'');assert.equal(new URL(link.href).password,'');
  assert(main.children.every(x=>!['input','form','iframe','script'].includes(x.tag)));
});
test('insecure refusal offers no insecure reopen action and allowed startup does not rewrite the page',()=>{
  const blocked=document();assert.equal(security.enforceContext(context({isSecureContext:false}),blocked),false);assert.equal(blocked.body.children[0].children.some(x=>x.tag==='a'),false);
  const allowed=document(),original=allowed.body.children;assert.equal(security.enforceContext(context(),allowed),true);assert.equal(allowed.body.children,original);
  assert.equal(security.enforceContext(context({isSecureContext:false}),null),false);
});
console.log(checks+' security context and boundary checks passed.');
