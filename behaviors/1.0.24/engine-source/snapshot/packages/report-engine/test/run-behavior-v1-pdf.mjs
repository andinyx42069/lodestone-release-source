import assert from 'node:assert/strict';
import { pathToFileURL } from 'node:url';
import { parsePrn, resolveBehaviorGeometry, resolveBehaviorLocations } from '../dist/index.js';
import { buildGeometryDocument, behaviorPdfBytes, textPdfBytes } from './synthetic-behavior-v1.mjs';

const readerUrl=process.env.BEHAVIORS_PDF_READER ? pathToFileURL(process.env.BEHAVIORS_PDF_READER).href : new URL('../../pdf-reader/dist/index.js',import.meta.url).href;
const {extractBehaviorPdfGeometry,extractPdfTextLines}=await import(readerUrl);
const expected=resolveBehaviorGeometry(buildGeometryDocument());
const extracted=await extractBehaviorPdfGeometry(behaviorPdfBytes(),'synthetic-behaviors.pdf');
const actual=resolveBehaviorGeometry(extracted);
assert.equal(actual.observations.length,4);
assert.deepEqual(actual.pages.map(x=>x.detectedColumnCount),[65,65,65]);
assert.deepEqual(actual.diagnostics,[]);
const projection=x=>x.observations.map(({residentName,residentMrn,effectiveDate,documentedDate,documentedBy,behaviors,interventions})=>({residentName,residentMrn,effectiveDate,documentedDate,documentedBy,behaviors,interventions}));
assert.deepEqual(projection(actual),projection(expected));
assert.deepEqual(resolveBehaviorLocations(extracted), [
  {pageNumber:1,residentMrn:'1001',unit:'North',room:'101-A'},
  {pageNumber:2,residentMrn:'2002',unit:'South',room:'202-B'},
  {pageNumber:3,residentMrn:'2002',unit:'South',room:'202-B'},
], 'actual PDF text whitespace must not hide printed unit/room cells');

const prnLines=['PRN Medication Audit Report','Resident Name','Administered PRN Schedule','Administered Date','Administered By','Follow-up Status',
'Test, Resident 01 (10001)','Lorazepam 0.5 mg every 6 hours as needed','Effective Start Date: 11/01/2026 08:00','Active','11/14/2026 15:00','Test User','Effective',
'Test, Resident 02 (10002)','Acetaminophen 325 mg every 6 hours as needed for pain','Effective Start Date: 11/01/2026 08:00','Active','11/14/2026 15:00','Test User','Ineffective',
'Test, Resident 03 (10003)','Zolpidem 5 mg at bedtime as needed','Effective Start Date: 11/01/2026 08:00','Active','11/14/2026 15:00','Test User','Unknown'];
const prnPdf=await extractPdfTextLines(textPdfBytes(prnLines));
const prn=parsePrn(prnPdf.lines.join('\n'));
assert.equal(prn.rowCount,3);
assert.deepEqual(prn.observations.map(x=>x.value.status),['Effective','Ineffective','Unknown']);
assert.deepEqual(prn.observations.map(x=>x.value.psychotropicClass),['antianxiety','','hypnotic']);
assert(!JSON.stringify(prn).includes('Test User'));
assert(!JSON.stringify(prn).includes('every 6 hours'));
console.log(JSON.stringify({passed:true,pdfjs:process.env.BEHAVIORS_PDFJS_VERSION||'engine-pinned',behaviorPages:3,behaviorObservations:4,columnsPerPage:65,prnAdministrations:3}));
