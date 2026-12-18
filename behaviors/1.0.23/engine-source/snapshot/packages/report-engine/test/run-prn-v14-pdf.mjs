import assert from 'node:assert/strict';
import {pathToFileURL} from 'node:url';
import {parsePrn,resolvePrnGeometry} from '../dist/index.js';
import {buildPrnComprehensiveDocument,buildPrnInlineWrappedEffectiveDocument,buildPrnSecondaryCaptionDocument,buildPrnSharedHeaderIntervalDocument,buildPrnWrappedEffectiveDocument,buildPrnWrappedResidentDocument,changePrnText} from './synthetic-prn-v14.mjs';
import {buildPrnEarlierAdministrationLaterFieldDocument,buildPrnLoneLaterAdministrationDocument,buildPrnLongSharedOrderDocument} from './synthetic-prn-v14.mjs';
import {buildPrnColumnMajorSharedOrderDocument} from './synthetic-prn-v14.mjs';
import {addPrnText,buildPrnBlankNumberSlotDocument,buildPrnContinuationDocument,buildPrnGeometryDocument,buildPrnSharedOrderDocument,buildPrnStatusColumnDocument,buildPrnTerminalMedicationDocument,LEGACY_APP_PRN_LINES,legacyAppPrnPdfBytes,prnGeometryPdfBytes,refreshPrnDocument} from './synthetic-prn-v14.mjs';

const readerUrl=process.env.BEHAVIORS_PDF_READER?pathToFileURL(process.env.BEHAVIORS_PDF_READER).href:new URL('../../pdf-reader/dist/index.js',import.meta.url).href;
const {extractBehaviorPdfGeometry,extractPdfTextLines}=await import(readerUrl);
let actualPdfReads=0;
for(const options of [{},{pageCount:2},{rowsPerPage:3},{layout:'labelled-vertical'}]){
  const authored=buildPrnGeometryDocument(options),bytes=prnGeometryPdfBytes(authored);
  const extracted=await extractBehaviorPdfGeometry(bytes);actualPdfReads++;
  const result=resolvePrnGeometry(extracted),expected=resolvePrnGeometry(authored);
  assert.equal(result.status,'parsed',JSON.stringify(result.diagnostics));assert.equal(expected.status,'parsed',JSON.stringify(expected.diagnostics));
  assert.deepEqual(result.metadata,expected.metadata);assert.equal(result.report.rowCount,expected.report.rowCount);
  assert.deepEqual(result.report.rows,expected.report.rows);assert.deepEqual(result.report.observations,expected.report.observations);
}
for(const options of [{samePage:true},{}]){
  const authored=buildPrnContinuationDocument(options),extracted=await extractBehaviorPdfGeometry(prnGeometryPdfBytes(authored));actualPdfReads++;
  const result=resolvePrnGeometry(extracted);assert.equal(result.status,'parsed',JSON.stringify(result.diagnostics));
  assert.deepEqual(result.report.rows,resolvePrnGeometry(authored).report.rows);assert.deepEqual(result.report.rows.map(row=>row.residentKey),['00TEST-001.A','00TEST-001.A']);
}
const authoredSharedOrder=buildPrnSharedOrderDocument(),sharedOrderPdf=await extractBehaviorPdfGeometry(prnGeometryPdfBytes(authoredSharedOrder));actualPdfReads++;
const sharedOrderResult=resolvePrnGeometry(sharedOrderPdf);assert.equal(sharedOrderResult.status,'parsed',JSON.stringify(sharedOrderResult.diagnostics));
assert.deepEqual(sharedOrderResult.report.rows,resolvePrnGeometry(authoredSharedOrder).report.rows);
assert.deepEqual(sharedOrderResult.report.observations.map(row=>row.value.medicationName),['Lorazepam','Lorazepam']);
assert.equal(sharedOrderResult.report.observations[0].value.medRef,sharedOrderResult.report.observations[1].value.medRef);

for(const options of [{detail:'Authored note: follow-up pending'},{detail:'Ineffective'},{pageCount:2,detail:'Zolpidem 99 mg as needed'}]){
  const authored=buildPrnTerminalMedicationDocument(options),extracted=await extractBehaviorPdfGeometry(prnGeometryPdfBytes(authored));actualPdfReads++;
  const result=resolvePrnGeometry(extracted);assert.equal(result.status,'parsed',JSON.stringify(result.diagnostics));
  const baseline=resolvePrnGeometry(buildPrnGeometryDocument({pageCount:options.pageCount??1}));assert.deepEqual(result,baseline);
  assert.deepEqual(result.metadata,resolvePrnGeometry(authored).metadata);
  const detail=options.detail??'AUTHORED_UNEXPORTED_DETAIL';if(!JSON.stringify(baseline).includes(detail))assert.ok(!JSON.stringify(result).includes(detail));
}
for(const authored of [buildPrnStatusColumnDocument(),buildPrnStatusColumnDocument({pageCount:2,detail:'Discontinued'}),buildPrnBlankNumberSlotDocument(),buildPrnBlankNumberSlotDocument({pageCount:2})]){
  const extracted=await extractBehaviorPdfGeometry(prnGeometryPdfBytes(authored));actualPdfReads++;
  const result=resolvePrnGeometry(extracted);assert.equal(result.status,'parsed',JSON.stringify(result.diagnostics));
  assert.deepEqual(result,resolvePrnGeometry(buildPrnGeometryDocument({pageCount:authored.pageCount})),'Seven-column PDF source detail and blank slots cannot alter canonical output.');
}

const deliveredLegacy=resolvePrnGeometry(await extractBehaviorPdfGeometry(legacyAppPrnPdfBytes()));actualPdfReads++;
assert.equal(deliveredLegacy.status,'parsed',JSON.stringify(deliveredLegacy.diagnostics));
const withoutPageProvenance=value=>JSON.parse(JSON.stringify(value,(key,item)=>key==='pageNumber'?undefined:item));
assert.deepEqual(withoutPageProvenance(deliveredLegacy.report),withoutPageProvenance(parsePrn(LEGACY_APP_PRN_LINES.join('\n'))));
assert.ok(!JSON.stringify(deliveredLegacy.report).includes('SYNTHETIC_NOTE_DO_NOT_IMPORT'));
assert.ok(!JSON.stringify(deliveredLegacy.report).includes('Test User'));

const horizontal=await extractPdfTextLines(prnGeometryPdfBytes());actualPdfReads++;
assert.ok(horizontal.lines.some(line=>line.includes('Test, Resident 001')&&line.includes('Lorazepam')&&line.includes('Effective')),'The authored PDF really has horizontally joined resident and administration columns.');

const unknown=buildPrnGeometryDocument({pageCount:2});addPrnText(unknown.pages[1],'AUTHORED_UNCLASSIFIED_CONTENT',24,430);refreshPrnDocument(unknown);
const rejected=resolvePrnGeometry(await extractBehaviorPdfGeometry(prnGeometryPdfBytes(unknown)));actualPdfReads++;
assert.equal(rejected.status,'rejected');assert.equal(rejected.report.rowCount,0);assert.deepEqual(rejected.report.rows,[]);assert.deepEqual(rejected.metadata,{});
for(const labelled of [false,true]){
  const doc=buildPrnSharedHeaderIntervalDocument({labelled});addPrnText(doc.pages[0],'Page: 1 of 1',760,62);
  const actual=resolvePrnGeometry(await extractBehaviorPdfGeometry(prnGeometryPdfBytes(doc)));actualPdfReads++;
  assert.equal(actual.status,'parsed',JSON.stringify(actual.diagnostics));assert.deepEqual(actual,resolvePrnGeometry(buildPrnGeometryDocument()));
}
for(const [name,mutate]of [
  ['conflicting raw/labelled ranges',doc=>addPrnText(doc.pages[0],'Date Range: 03/01/2027 - 03/04/2027',24,82)],
  ['timed raw interval',doc=>changePrnText(doc,'03/01/2027 - 03/05/2027','03/01/2027 - 03/05/2027 14:00')],
  ['unknown header text',doc=>addPrnText(doc.pages[0],'UNCLASSIFIED TEST HEADER TEXT',750,96)],
  ['wrong physical page',doc=>addPrnText(doc.pages[0],'Page: 2',760,62)],
]){
  const doc=buildPrnSharedHeaderIntervalDocument();mutate(doc);refreshPrnDocument(doc);
  const actual=resolvePrnGeometry(await extractBehaviorPdfGeometry(prnGeometryPdfBytes(doc)));actualPdfReads++;
  assert.equal(actual.status,'rejected',name);assert.deepEqual(actual.metadata,{},name);assert.deepEqual(actual.report.rows,[],name);
}
const wrappedResident=resolvePrnGeometry(await extractBehaviorPdfGeometry(prnGeometryPdfBytes(buildPrnWrappedResidentDocument())));actualPdfReads++;
assert.equal(wrappedResident.status,'parsed',JSON.stringify(wrappedResident.diagnostics));assert.deepEqual(wrappedResident,resolvePrnGeometry(buildPrnGeometryDocument({rowsPerPage:2})));
for(const authored of [buildPrnSecondaryCaptionDocument(),buildPrnComprehensiveDocument()]){
  const actual=resolvePrnGeometry(await extractBehaviorPdfGeometry(prnGeometryPdfBytes(authored)));actualPdfReads++;
  assert.equal(actual.status,'parsed',JSON.stringify(actual.diagnostics));assert.deepEqual(actual,resolvePrnGeometry(buildPrnGeometryDocument({pageCount:authored.pageCount})));
}
for(const mutate of [doc=>{doc.pages[0].textItems=doc.pages[0].textItems.filter(item=>item.text!=='Class');},doc=>changePrnText(doc,'(Test Descriptor = 37)','(Test Descriptor = 38)',{pageNumber:2})]){
  const authored=buildPrnComprehensiveDocument();mutate(authored);
  const actual=resolvePrnGeometry(await extractBehaviorPdfGeometry(prnGeometryPdfBytes(authored)));actualPdfReads++;
  assert.equal(actual.status,'rejected');assert.deepEqual(actual.metadata,{});assert.deepEqual(actual.report.rows,[]);
}
for(const options of [{},{threeLines:true},{pageCount:2,comprehensive:true}]){
  const authored=buildPrnWrappedEffectiveDocument(options),actual=resolvePrnGeometry(await extractBehaviorPdfGeometry(prnGeometryPdfBytes(authored)));actualPdfReads++;
  assert.equal(actual.status,'parsed',JSON.stringify(actual.diagnostics));assert.deepEqual(actual,resolvePrnGeometry(authored));
}
for(const options of [{},{threeLines:true},{pageCount:2,comprehensive:true}]){
  const authored=buildPrnInlineWrappedEffectiveDocument(options),actual=resolvePrnGeometry(await extractBehaviorPdfGeometry(prnGeometryPdfBytes(authored)));actualPdfReads++;
  assert.equal(actual.status,'parsed',JSON.stringify(actual.diagnostics));assert.deepEqual(actual,resolvePrnGeometry(authored));
}
const longSharedAuthored=buildPrnLongSharedOrderDocument(),longSharedActual=resolvePrnGeometry(await extractBehaviorPdfGeometry(prnGeometryPdfBytes(longSharedAuthored)));actualPdfReads++;assert.equal(longSharedActual.status,'parsed',JSON.stringify(longSharedActual.diagnostics));assert.deepEqual(longSharedActual,resolvePrnGeometry(longSharedAuthored));
for(const gap of [90,18]){
  const actual=resolvePrnGeometry(await extractBehaviorPdfGeometry(prnGeometryPdfBytes(buildPrnLoneLaterAdministrationDocument({gap}))));actualPdfReads++;
  assert.equal(actual.status,'rejected','A lone later administration cannot borrow earlier unowned Schedule text.');assert.deepEqual(actual.metadata,{});assert.deepEqual(actual.report.rows,[]);
}
const borrowedLaterField=resolvePrnGeometry(await extractBehaviorPdfGeometry(prnGeometryPdfBytes(buildPrnEarlierAdministrationLaterFieldDocument({gap:18}))));actualPdfReads++;assert.equal(borrowedLaterField.status,'rejected','An unadministered later block cannot lend its identity field to an earlier dose.');assert.deepEqual(borrowedLaterField.report.rows,[]);
const cellMajorAuthored=buildPrnColumnMajorSharedOrderDocument(),cellMajorActual=resolvePrnGeometry(await extractBehaviorPdfGeometry(prnGeometryPdfBytes(cellMajorAuthored)));actualPdfReads++;assert.equal(cellMajorActual.status,'parsed',JSON.stringify(cellMajorActual.diagnostics));assert.deepEqual(cellMajorActual,resolvePrnGeometry(buildPrnSharedOrderDocument()));
const resumedField=buildPrnGeometryDocument(),resumedPage=resumedField.pages[0],resumedMarker=resumedPage.textItems.find(item=>item.text==='Effective Start Date: 02/20/2027 08:00');resumedPage.textItems.splice(resumedPage.textItems.indexOf(resumedMarker),1);resumedPage.textItems.splice(resumedPage.textItems.findIndex(item=>item.text==='03/02/2027 10:15')+1,0,resumedMarker);const resumedActual=resolvePrnGeometry(await extractBehaviorPdfGeometry(prnGeometryPdfBytes(resumedField)));actualPdfReads++;assert.equal(resumedActual.status,'rejected');assert.deepEqual(resumedActual.report.rows,[]);
console.log(JSON.stringify({passed:true,pdfjs:process.env.BEHAVIORS_PDFJS_VERSION||'engine-pinned',actualPdfReads,fixtureOrigin:'authored Test-only in-memory PDFs'}));
