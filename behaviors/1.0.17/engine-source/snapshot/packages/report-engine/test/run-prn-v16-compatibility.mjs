import assert from 'node:assert/strict';
import {resolvePrnGeometry} from '../dist/index.js';
import {extractBehaviorPdfGeometry} from '../../pdf-reader/dist/index.js';
import {addPrnText,buildPrnBlankNumberSlotDocument,buildPrnGeometryDocument,buildPrnSecondaryCaptionDocument,buildPrnStatusColumnDocument,changePrnText,prnGeometryPdfBytes,refreshPrnDocument} from './synthetic-prn-v14.mjs';

let positiveGroups=0,negativeGroups=0,actualPdfReads=0;
const remove=(document,text,pageNumber)=>{
  for(const page of document.pages)if(pageNumber===undefined||page.pageNumber===pageNumber)page.textItems=page.textItems.filter(item=>item.text!==text);
  return refreshPrnDocument(document);
};
function valid(document){
  const before=JSON.stringify(document),result=resolvePrnGeometry(document);
  assert.equal(result.status,'parsed',JSON.stringify(result.diagnostics));assert.deepEqual(result.diagnostics,[]);
  assert.equal(JSON.stringify(document),before);positiveGroups++;return result;
}
function invalid(document){
  const result=resolvePrnGeometry(refreshPrnDocument(document));assert.equal(result.status,'rejected');
  assert.deepEqual(result.metadata,{});assert.deepEqual(result.report.rows,[]);assert.deepEqual(result.report.observations,[]);negativeGroups++;
}
const dateOnly=pageCount=>remove(buildPrnSecondaryCaptionDocument({pageCount}),'Class');
for(const pageCount of [1,2]){
  const document=dateOnly(pageCount),result=valid(document),baseline=valid(buildPrnGeometryDocument({pageCount}));
  assert.deepEqual(result,baseline,'An independent bounded Date heading cannot add or alter medication, administration, resident or coverage fields.');
  const pdf=await extractBehaviorPdfGeometry(prnGeometryPdfBytes(document));actualPdfReads++;
  assert.deepEqual(valid(pdf).report.rows,result.report.rows);
}
const dateWithoutTerminal=dateOnly(1);
dateWithoutTerminal.pages[0].textItems=dateWithoutTerminal.pages[0].textItems.filter(item=>item.x<930);
refreshPrnDocument(dateWithoutTerminal);
const noTerminal=valid(dateWithoutTerminal);
assert.deepEqual(noTerminal.report.rows,valid(buildPrnGeometryDocument()).report.rows);
assert.deepEqual(valid(await extractBehaviorPdfGeometry(prnGeometryPdfBytes(dateWithoutTerminal))).report.rows,noTerminal.report.rows);actualPdfReads++;
for(const mutate of [
  document=>addPrnText(document.pages[0],'UNCLASSIFIED HEADING',700,134),
  document=>addPrnText(document.pages[0],'Test, Resident 099 (TEST-099)',24,126),
  document=>addPrnText(document.pages[0],'03/03/2027 11:05',500,126),
  document=>{const item=document.pages[0].textItems.find(item=>item.text==='(Test Descriptor = 37)');item.x+=5;item.transform[4]+=5;},
  document=>{const item=document.pages[0].textItems.find(item=>item.text==='(Test Descriptor = 37)');addPrnText(document.pages[0],item.text,item.x,item.y).width=item.width;},
]){const document=dateOnly(1);mutate(document);invalid(document);}
invalid(remove(buildPrnSecondaryCaptionDocument(),'(Test Descriptor = 37)'));
const changedPresence=dateOnly(2);remove(changedPresence,'(Test Descriptor = 37)',2);invalid(changedPresence);
const changedDescriptor=dateOnly(2);changePrnText(changedDescriptor,'(Test Descriptor = 37)','(Test Descriptor = 38)',{pageNumber:2});invalid(changedDescriptor);
const changedClassPresence=dateOnly(2);addPrnText(changedClassPresence.pages[1],'Class',930,134);invalid(changedClassPresence);

const distinct=buildPrnStatusColumnDocument({pageCount:2});
for(const page of distinct.pages)addPrnText(page,'Facility #: TEST-NUMBER-02',500,96);
const identified=valid(refreshPrnDocument(distinct));
assert.equal(identified.metadata.facilityId,'TEST-NUMBER-02');assert.equal(identified.metadata.facilityCode,'TEST-CODE-01');
assert.deepEqual(identified.report.rows,valid(buildPrnGeometryDocument({pageCount:2})).report.rows,'Code/number separation cannot change opaque resident or medication identity.');
for(const [from,to]of [['Facility Code: TEST-CODE-01','Facility Code: TEST-CODE-02'],['Facility #: TEST-NUMBER-02','Facility #: TEST-NUMBER-03']]){
  const document=structuredClone(distinct);changePrnText(document,from,to,{pageNumber:2});invalid(document);
}
const duplicateCode=buildPrnStatusColumnDocument();addPrnText(duplicateCode.pages[0],'Facility Code: TEST-CODE-02',500,96);invalid(duplicateCode);
const duplicateNumber=structuredClone(distinct);addPrnText(duplicateNumber.pages[0],'Facility ID: TEST-NUMBER-03',700,96);invalid(duplicateNumber);
const footerIdentity=structuredClone(distinct);
for(const page of footerIdentity.pages){addPrnText(page,`Page ${page.pageNumber} of 2`,24,606);addPrnText(page,'User: Test User',250,606);addPrnText(page,'Facility Code: TEST-CODE-01',500,606);}
assert.deepEqual(valid(refreshPrnDocument(footerIdentity)).report.rows,identified.report.rows);
const borrowedCode=structuredClone(footerIdentity);
borrowedCode.pages[1].textItems.find(item=>item.text==='Facility Code: TEST-CODE-01'&&item.y===606).text='Facility Code: TEST-NUMBER-02';
invalid(borrowedCode);

// A distant independently typed Page field on the empty Number's visual row
// cannot become Number identity through joined display text.
const blankWithPage=buildPrnBlankNumberSlotDocument({pageCount:2});
for(const page of blankWithPage.pages)addPrnText(page,`Page ${page.pageNumber} of 2`,760,96);
const blankPageResult=valid(refreshPrnDocument(blankWithPage));
assert.equal(blankPageResult.metadata.facilityId,undefined);
assert.equal(blankPageResult.metadata.facilityCode,'TEST-CODE-01');
assert.deepEqual(blankPageResult.report.rows,valid(buildPrnGeometryDocument({pageCount:2})).report.rows);
const blankPagePdf=valid(await extractBehaviorPdfGeometry(prnGeometryPdfBytes(blankWithPage)));actualPdfReads++;
assert.equal(blankPagePdf.metadata.facilityId,undefined);
assert.equal(blankPagePdf.metadata.facilityCode,'TEST-CODE-01');
assert.deepEqual(blankPagePdf.report.rows,blankPageResult.report.rows);

console.log(JSON.stringify({suite:'prn-v16-compatibility',passed:true,positiveGroups,negativeGroups,actualPdfReads}));
