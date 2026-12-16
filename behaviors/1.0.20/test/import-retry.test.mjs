import assert from 'node:assert/strict';
import {test} from 'node:test';
import {mountApp} from '../src/ui.mjs';
import {createStore} from '../src/model.mjs';

test('reopening unified Add reports clears the native file value and stale rows for same-path retry',async t=>{
  const listeners=new Map(),nodes=new Map();let opened=0;
  const host={innerHTML:'',contains:()=>true,querySelectorAll:()=>[],querySelector:()=>null,addEventListener(name,fn){listeners.set(name,fn);},removeEventListener(){}};
  nodes.set('report-files',{value:'Test previously selected.pdf'});
  nodes.set('report-intake',{innerHTML:'Test stale report row'});
  nodes.set('add-reports-dialog',{showModal(){opened++;}});
  globalThis.location={hash:'#dashboard'};globalThis.window={addEventListener(){},removeEventListener(){}};
  globalThis.document={getElementById:id=>nodes.get(id)??null,activeElement:null};globalThis.requestAnimationFrame=()=>{};
  const app=mountApp({store:createStore(),element:host});t.after(()=>app.destroy());
  await listeners.get('click')({target:{closest:()=>({dataset:{action:'add-reports'},disabled:false})}});
  assert.equal(opened,1);
  assert.equal(nodes.get('report-files').value,'','The unified picker allows the same native path to trigger change again.');
  assert.equal(nodes.get('report-intake').innerHTML,'','Reopening does not imply stale reports remain selected.');
  assert.equal((host.innerHTML.match(/data-action="choose-reports"/g)||[]).length,1);
  assert.match(host.innerHTML,/id="report-files" multiple accept="\.pdf,\.xlsx,\.xls,\.csv,\.txt"/);
  assert.doesNotMatch(host.innerHTML,/data-choose-family/);
});
