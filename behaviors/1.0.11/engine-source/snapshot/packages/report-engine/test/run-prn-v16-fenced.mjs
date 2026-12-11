import assert from 'node:assert/strict';
import {resolvePrnGeometry} from '../dist/index.js';
import {buildPrnReport} from '../dist/parse/prnMedicationAudit.js';
import {extractBehaviorPdfGeometry} from '../../pdf-reader/dist/index.js';
import {addPrnText,buildPrnGeometryDocument,buildPrnSharedOrderDocument,refreshPrnDocument,syntheticPrnRow} from './synthetic-prn-v14.mjs';
import {addPrnRectangle,buildPrnFencedDocument,buildPrnMergedScheduleDocument,buildPrnEndSerializedDocument,prnFencedPdfBytes} from './synthetic-prn-v16.mjs';

let positiveGroups=0,negativeGroups=0,actualPdfReads=0;
function valid(document,expected){const before=JSON.stringify(document),result=resolvePrnGeometry(document);assert.equal(result.status,'parsed',JSON.stringify(result.diagnostics));assert.deepEqual(result.diagnostics,[]);assert.equal(JSON.stringify(document),before);if(expected)assert.deepEqual(result.report.rows,expected);positiveGroups++;return result;}
function invalid(document){const before=JSON.stringify(document),result=resolvePrnGeometry(document);assert.equal(result.status,'rejected');assert.deepEqual(result.metadata,{});assert.deepEqual(result.report.rows,[]);assert.deepEqual(result.report.observations,[]);assert.equal(JSON.stringify(document),before);negativeGroups++;}
function baseline(pageCount=1){const document=buildPrnGeometryDocument({pageCount,rowsPerPage:2});for(const page of document.pages)page.textItems.filter(item=>/^Test, Resident/.test(item.text)).forEach((item,index)=>{item.text=item.text.replace(/\([^()]+\)$/u,`(TEST-FENCED-${page.pageNumber}-${index})`);item.width=item.text.length*4;});return refreshPrnDocument(document);}
for(const pageCount of [1,2]){
  const document=buildPrnFencedDocument({pageCount}),expected=valid(baseline(pageCount)).report.rows;
  valid(document,expected);
  const geometry=await extractBehaviorPdfGeometry(prnFencedPdfBytes(document));actualPdfReads++;
  valid(geometry,expected);
}
// All cells are still owned by their source rectangle/gap when source emission
// interleaves centered cells. Changing array order does not change ownership.
const interleaved=buildPrnFencedDocument();
const own=interleaved.pages[0].textItems,first=own.find(item=>item.text===syntheticPrnRow().effective),dose=own.find(item=>item.text===syntheticPrnRow().administered);
own.splice(own.indexOf(first),1);own.splice(own.indexOf(dose)+1,0,first);
valid(refreshPrnDocument(interleaved),valid(baseline()).report.rows);
valid(await extractBehaviorPdfGeometry(prnFencedPdfBytes(interleaved)),valid(interleaved).report.rows);actualPdfReads++;
const absentOutcome=buildPrnFencedDocument();absentOutcome.pages[0].textItems=absentOutcome.pages[0].textItems.filter(item=>item.x!==765||item.y<145);
assert.ok(valid(refreshPrnDocument(absentOutcome)).report.rows.every(row=>row.fields.followUpStatus==='Unknown'&&row.fields.followUpStatusSource==='absent'));
const shared=buildPrnFencedDocument();
addPrnText(shared.pages[0],'03/03/2027 11:25',500,180);addPrnText(shared.pages[0],'Test User',645,180);addPrnText(shared.pages[0],'Ineffective',765,180);
const multiple=valid(refreshPrnDocument(shared));assert.equal(multiple.report.rows.length,3);
assert.equal(multiple.report.rows[0].fields.medRef,multiple.report.rows[1].fields.medRef);
assert.equal(multiple.report.rows[1].fields.followUpStatus,'Ineffective');
valid(await extractBehaviorPdfGeometry(prnFencedPdfBytes(shared)),multiple.report.rows);actualPdfReads++;
const merged=buildPrnMergedScheduleDocument(),sharedBaseline=buildPrnSharedOrderDocument();
sharedBaseline.pages[0].textItems.find(item=>/^Test, Resident/.test(item.text)).text='Test, Resident 001 (TEST-FENCED-1-0)';refreshPrnDocument(sharedBaseline);
const mergedResult=valid(merged,valid(sharedBaseline).report.rows);
valid(await extractBehaviorPdfGeometry(prnFencedPdfBytes(merged)),mergedResult.report.rows);actualPdfReads++;
const tailCell=buildPrnFencedDocument(),tailBaseline=baseline();
addPrnText(tailCell.pages[0],'Give with Test meal.',235,228);
const initialSchedule=tailBaseline.pages[0].textItems.find(item=>item.text===syntheticPrnRow().schedule);
initialSchedule.text+=' Give with Test meal.';initialSchedule.width=initialSchedule.text.length*4;
const tailResult=valid(refreshPrnDocument(tailCell),valid(refreshPrnDocument(tailBaseline)).report.rows);
valid(await extractBehaviorPdfGeometry(prnFencedPdfBytes(tailCell)),tailResult.report.rows);actualPdfReads++;
for(const text of ['Effective Start','Effective Start Date: TEST-FOREIGN']){const document=buildPrnFencedDocument();addPrnText(document.pages[0],text,235,228);invalid(refreshPrnDocument(document));}
const endDocument=buildPrnEndSerializedDocument();
const endExpected=buildPrnReport(['03/02/2027 10:15','03/02/2027 11:15','03/04/2027 21:05','03/04/2027 22:05'].map((stamp,index)=>({residentName:'Test, Resident 001',residentKey:'TEST-END-001',schedule:syntheticPrnRow(index<2?0:1).schedule,orderEffectiveStart:'02/20/2027 08:00',administeredDateTime:stamp,administeredDateTimeIso:index<2?`2027-03-02T${index?'11':'10'}:15`:`2027-03-04T${index===2?'21':'22'}:05`,followUpStatus:index%2?'Ineffective':'Effective',followUpStatusSource:'printed',rowIndex:index+1}))).rows;
valid(endDocument,endExpected);
valid(await extractBehaviorPdfGeometry(prnFencedPdfBytes(endDocument)),endExpected);actualPdfReads++;
for(const mutate of [
  page=>{page.segments=[];},
  page=>{page.textItems=page.textItems.filter(item=>!(item.x===235&&item.y>445));},
  page=>{page.textItems=page.textItems.filter(item=>!(item.x===235&&item.y<345&&/^Effective Start Date:/.test(item.text)));},
  page=>{page.textItems.find(item=>item.text==='(TEST-END-001)'&&item.y<245).text='(TEST-FOREIGN-001)';},
  page=>{addPrnText(page,'Effective Start',235,190);},
  page=>{addPrnText(page,'Effective Start Date: TEST-FOREIGN',235,320);},
  page=>{const field=page.textItems.find(item=>item.x===235&&/^Effective Start Date:/.test(item.text));page.textItems.splice(page.textItems.indexOf(field),1);page.textItems.push(field);},
  page=>{addPrnText(page,'UNASSIGNED AUTHOR',645,150);},
  page=>{page.textItems.find(item=>item.x===765&&item.y>145).text='UNTYPED OUTCOME';},
  page=>{const field=page.textItems.find(item=>item.x===235&&/^Effective Start Date:/.test(item.text));field.y+=100;field.transform[5]+=100;},
]){const document=buildPrnEndSerializedDocument();mutate(document.pages[0]);invalid(refreshPrnDocument(document));}
for(const mutate of [
  page=>{page.segments=[];},
  page=>{page.textItems.find(item=>item.x===24&&item.y>245&&/^Test, Resident/.test(item.text)).text='Test, Resident 999';},
  page=>{const field=page.textItems.find(item=>/^Effective Start Date:/.test(item.text));page.textItems.splice(page.textItems.indexOf(field),1);page.textItems.push(field);},
  page=>{const field=page.textItems.find(item=>/^Effective Start Date:/.test(item.text));page.textItems=page.textItems.filter(item=>item!==field);},
  page=>{addPrnText(page,'ORPHAN SCHEDULE',235,185);},
  page=>{page.textItems=page.textItems.filter(item=>item.x!==645||item.y>245||item.y<145);},
]){const document=buildPrnMergedScheduleDocument();mutate(document.pages[0]);invalid(refreshPrnDocument(document));}

for(const mutate of [
  page=>{page.segments=[];},
  page=>{page.segments.pop();},
  page=>{page.segments[0].stroked=true;},
  page=>{page.segments[0].id=page.segments[1].id;},
  page=>{page.segments[0].x1=NaN;},
  page=>{for(const edge of page.segments){if(edge.x1===1080)edge.x1=700;if(edge.x2===1080)edge.x2=700;}},
  page=>{addPrnRectangle(page,20,200,1080,270);},
  page=>{addPrnText(page,'UNOWNED EDGE',645,245);},
  page=>{addPrnText(page,'Test, Resident 999 (TEST-999)',24,190);},
  page=>{addPrnText(page,'Effective Start Date: TEST-OTHER',235,220);},
  page=>{page.textItems=page.textItems.filter(item=>item.text!==syntheticPrnRow().effective||item.y>245);},
  page=>{page.textItems=page.textItems.filter(item=>item.text!==syntheticPrnRow().administered);},
  page=>{page.textItems=page.textItems.filter(item=>item.x!==645||item.y>245||item.y<145);},
  page=>{page.textItems.find(item=>item.text===syntheticPrnRow().administered).text='03/99/2027 10:15';},
  page=>{page.textItems.find(item=>item.x===765&&item.y>145).text='NOT A TYPED OUTCOME';},
  page=>{page.textItems=page.textItems.filter(item=>!(item.y<245&&(item.text===syntheticPrnRow().effective||item.text===syntheticPrnRow().administered)));},
  page=>{page.textItems=page.textItems.filter(item=>!(item.y<245&&item.x<227));},
]){const document=buildPrnFencedDocument();mutate(document.pages[0]);invalid(refreshPrnDocument(document));}
// Neighboring physical rows cannot supply a missing first field or dose, even
// when both rows print the same resident and the second row remains complete.
const same=buildPrnFencedDocument(),page=same.pages[0];
const names=page.textItems.filter(item=>item.x===24&&item.y>145&&item.y<500);
names[2].text=names[0].text;names[3].text=names[1].text;
page.textItems=page.textItems.filter(item=>item.text!==syntheticPrnRow().effective||item.y>245);
invalid(refreshPrnDocument(same));
console.log(JSON.stringify({suite:'prn-v16-fenced',passed:true,positiveGroups,negativeGroups,actualPdfReads}));
