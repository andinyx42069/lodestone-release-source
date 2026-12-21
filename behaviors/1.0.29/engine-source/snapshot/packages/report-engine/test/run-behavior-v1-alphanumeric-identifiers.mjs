import assert from 'node:assert/strict';
import {resolveBehaviorGeometry,resolveBehaviorLocations,parseBehaviorMonitoringGeometry,parseBehaviorMonitoring} from '../dist/index.js';
import {extractBehaviorPdfGeometry} from '../../pdf-reader/dist/index.js';
import {buildGeometryDocument,behaviorPdfBytes} from './synthetic-behavior-v1.mjs';

function documentFor(first='TESTRES01',second='TESTRES02'){
 const document=buildGeometryDocument();
 for(const page of document.pages)for(const item of page.textItems){
  item.text=item.text.replace('Test, Resident 01 (1001)',`Test, Resident 01 (${first})`).replace('Test, Resident 02 (2002)',`Test, Resident 02 (${second})`);
 }
 document.text=document.pages.flatMap(page=>page.textItems.map(item=>item.text)).join('\n');return document;
}
let cases=0;
for(const id of['1001','TESTRES01','00test-001.A','A_B-9','000003']){
 const document=documentFor(id,'TESTRES02'),parsed=resolveBehaviorGeometry(document);
 assert.deepEqual(parsed.diagnostics,[]);assert.deepEqual(parsed.pages.map(page=>page.detectedColumnCount),[65,65,65]);
 assert.deepEqual(parsed.observations.map(row=>row.residentMrn),[id,id,'TESTRES02','TESTRES02']);
 assert.deepEqual(resolveBehaviorLocations(document),[
  {pageNumber:1,residentMrn:id,unit:'North',room:'101-A'},
  {pageNumber:2,residentMrn:'TESTRES02',unit:'South',room:'202-B'},
  {pageNumber:3,residentMrn:'TESTRES02',unit:'South',room:'202-B'}]);
 const neutral=parseBehaviorMonitoringGeometry(document);assert.equal(neutral.rowCount,4);assert.deepEqual(neutral.warnings,[]);cases++;
}
for(const id of['','TEST RES01','TEST/01','_TEST01','-TEST01']){
 const document=documentFor(id);document.pages=document.pages.slice(0,1);document.pageCount=1;
 const parsed=resolveBehaviorGeometry(document);assert.equal(parsed.observations.length,0);
 assert(parsed.diagnostics.some(row=>row.code==='behavior-geometry.resident-unresolved'));
 assert.deepEqual(resolveBehaviorLocations(document),[]);cases++;
}
const source=documentFor('00TEST-001.A','00test-001.a');
const actual=resolveBehaviorGeometry(await extractBehaviorPdfGeometry(behaviorPdfBytes(source)));
assert.deepEqual(actual.observations.map(row=>row.residentMrn),['00TEST-001.A','00TEST-001.A','00test-001.a','00test-001.a']);
assert.deepEqual(actual.diagnostics,[]);assert.equal(new Set(actual.observations.map(row=>row.observationKey)).size,4);cases++;
const extracted=await extractBehaviorPdfGeometry(behaviorPdfBytes(documentFor()));
assert.deepEqual(resolveBehaviorLocations(extracted),[
 {pageNumber:1,residentMrn:'TESTRES01',unit:'North',room:'101-A'},
 {pageNumber:2,residentMrn:'TESTRES02',unit:'South',room:'202-B'},
 {pageNumber:3,residentMrn:'TESTRES02',unit:'South',room:'202-B'}]);cases++;
const condensed=['Resident Name,Resident Number,Effective Date,Behaviors,Interventions,Outcome',
 '"Test, Resident 01",TESTRES01,11/14/2026 09:00,Pacing,Redirect,Better',
 '"Test, Resident 02",00test-001.A,11/14/2026 10:00,No Behaviors Observed,No Interventions Attempted,'].join('\n');
const projected=parseBehaviorMonitoring(condensed);assert.equal(projected.rowCount,2);
assert.deepEqual(projected.rows.map(row=>row.residentKey),['TESTRES01','00test-001.A']);cases++;
for(const id of['1001','TESTRES01','ALPHA']){
 const document=documentFor(id),name='Test, Resident 01 (Preferred)';
 document.pages[0].textItems.find(item=>item.text===`Test, Resident 01 (${id})`).text=`${name} (${id})`;
 const parsed=resolveBehaviorGeometry(document);
 assert.deepEqual(parsed.observations.slice(0,2).map(row=>[row.residentName,row.residentMrn]),[[name,id],[name,id]]);
 assert.equal(resolveBehaviorLocations(document)[0].residentMrn,id);
 if(id==='TESTRES01'){
  const actual=resolveBehaviorGeometry(await extractBehaviorPdfGeometry(behaviorPdfBytes(document)));
  assert.deepEqual(actual.observations.slice(0,2).map(row=>[row.residentName,row.residentMrn]),[[name,id],[name,id]]);
 }
 cases++;
}
for(const suffix of[' extra metadata',' Location: North']){
 const document=documentFor();document.pages=document.pages.slice(0,1);document.pageCount=1;
 document.pages[0].textItems.find(item=>item.text==='Test, Resident 01 (TESTRES01)').text+=suffix;
 assert.equal(resolveBehaviorGeometry(document).observations.length,0);
 assert.deepEqual(resolveBehaviorLocations(document),[]);cases++;
}
console.log(JSON.stringify({passed:true,syntheticIdentifierCases:cases,fullGridAndActualPdf:true,condensedProjection:true,locationsAndContinuation:true,originalReportsUsed:false}));
