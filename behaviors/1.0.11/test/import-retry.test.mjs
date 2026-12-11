import assert from 'node:assert/strict';
import {test} from 'node:test';
import {mountApp} from '../src/ui.mjs';
import {createStore} from '../src/model.mjs';

test('reopening Add reports clears native file values and stale selected-file labels for same-path retry',async t=>{
  const listeners=new Map(),nodes=new Map();let opened=0;
  const host={innerHTML:'',contains:()=>true,querySelectorAll:()=>[],querySelector:()=>null,addEventListener(name,fn){listeners.set(name,fn);},removeEventListener(){}};
  for(const family of ['behaviors','orders','prn']){
    nodes.set('report-'+family,{value:'Test previously selected.pdf'});
    nodes.set('selected-'+family,{textContent:'1 file selected',dataset:{reportDefault:family+' report detail'}});
  }
  nodes.set('add-reports-dialog',{showModal(){opened++;}});
  globalThis.location={hash:'#dashboard'};globalThis.window={addEventListener(){},removeEventListener(){}};
  globalThis.document={getElementById:id=>nodes.get(id)??null,activeElement:null};globalThis.requestAnimationFrame=()=>{};
  const app=mountApp({store:createStore(),element:host});t.after(()=>app.destroy());
  await listeners.get('click')({target:{closest:()=>({dataset:{action:'add-reports'},disabled:false})}});
  assert.equal(opened,1);
  for(const family of ['behaviors','orders','prn']){
    assert.equal(nodes.get('report-'+family).value,'',family+' must allow the same native path to trigger change again');
    assert.equal(nodes.get('selected-'+family).textContent,family+' report detail',family+' must not imply stale files remain selected');
  }
});
