import assert from 'node:assert/strict';
import {resolveBehaviorLocations} from '../dist/index.js';
import {buildGeometryDocument} from './synthetic-behavior-v1.mjs';
const document=buildGeometryDocument();
assert.deepEqual(resolveBehaviorLocations(document),[
  {pageNumber:1,residentMrn:'1001',unit:'North',room:'101-A'},
  {pageNumber:2,residentMrn:'2002',unit:'South',room:'202-B'},
  {pageNumber:3,residentMrn:'2002',unit:'South',room:'202-B'},
]);
const page=document.pages[0];
page.textItems.push({...page.textItems.find(x=>x.text==='Location: North'),id:'whitespace-between-header-cells',text:'  ',x:290,height:0});
assert.deepEqual(resolveBehaviorLocations(document)[0],{pageNumber:1,residentMrn:'1001',unit:'North',room:'101-A'});
page.textItems.find(x=>x.text==='Location: North').text='Location: Test Unit A';
page.textItems.find(x=>x.text==='101-A').text='Room 101 / A';
assert.deepEqual(resolveBehaviorLocations(document)[0],{pageNumber:1,residentMrn:'1001',unit:'Test Unit A',room:'Room 101 / A'});
page.textItems=page.textItems.filter(x=>x.text!=='Room 101 / A');
page.textItems.find(x=>x.text==='Location: Test Unit A').text='Location: Test Unit A Room 101 / A';
assert.deepEqual(resolveBehaviorLocations(document)[0],{pageNumber:1,residentMrn:'1001',unit:'',room:''});
assert.equal(resolveBehaviorLocations({...document,pages:[document.pages[2]]}).length,0,'continuation cannot inherit an absent earlier header');
console.log('Behavior V1 unit/room regression passed: positioned fields, continuation, exact characters and ambiguous flattened cell.');
