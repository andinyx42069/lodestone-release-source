import assert from 'node:assert/strict';
import {pathToFileURL} from 'node:url';
import {parseReportMetadata, resolveBehaviorGeometry} from '../dist/index.js';
import {buildGeometryDocument, behaviorPdfBytes} from './synthetic-behavior-v1.mjs';

const expected={from:'2026-01-02',to:'2026-01-04'};
for(const label of ['Date Range','Effective Date Range','Report Date Range','Report Period','Period']) {
  assert.deepEqual(parseReportMetadata(`${label}:\n\n01/02/2026 to 01/04/2026`).coverage,expected);
}
assert.deepEqual(parseReportMetadata('Date Range:\r\n \r\nJanuary 2, 2026 through January 4, 2026').coverage,expected);
assert.deepEqual(parseReportMetadata('Date Range:\n2026-01-02 - 2026-01-04\nDate Range: 01/02/2026 to 01/04/2026').coverage,expected);
for(const invalid of [
  'Date Range:',
  'Date Range:\n01/02/2026',
  'Date Range:\n01/32/2026 to 02/02/2026',
  'Date Range:\n01/04/2026 to 01/02/2026',
  'Date Range:\n01/02/26 to 01/04/26',
  'Date Range:\nTest, Resident 01\n01/02/2026 to 01/04/2026',
  'Date Range:\n01/02/2026 to 01/04/2026 unrelated text',
  'Date Range:\n01/02/2026 to 01/04/2026\nDate Range: 01/03/2026 to 01/04/2026',
  'Date Range: 01/02/2026 to 01/04/2026\nDate Range:\n01/32/2026 to 02/02/2026',
  'Date Range: 01/02/2026 to 01/04/2026\nDate Range:',
  'Run Date: 01/05/2026\nEffective Date\n01/02/2026\n01/04/2026',
  '01/02/2026 to 01/04/2026\nDate Range:',
])assert.equal(parseReportMetadata(invalid).coverage,undefined);
assert.deepEqual(parseReportMetadata('Run Date: 01/05/2026\nDate Range:\n01/02/2026 to 01/04/2026',{family:'orders'}).coverage,{from:'2026-01-05',to:'2026-01-05'});

const readerUrl=process.env.BEHAVIORS_PDF_READER?pathToFileURL(process.env.BEHAVIORS_PDF_READER).href:new URL('../../pdf-reader/dist/index.js',import.meta.url).href;
const {extractBehaviorPdfGeometry}=await import(readerUrl);
function documentWithFooter(value='01/02/2026 to 01/04/2026',extra) {
  const document=buildGeometryDocument(),page=document.pages.at(-1);
  const add=(text,y)=>page.textItems.push({id:`p3:coverage:${page.textItems.length}`,pageNumber:3,text,x:30,y,width:text.length*4,height:8,transform:[1,0,0,1,30,y],rotation:0});
  add('Date Range:',535);add('',545);add(value,555);add('',565);add('Page 3 of 3',580);
  if(extra)add(extra,595);
  document.text=document.pages.flatMap(p=>p.textItems.map(item=>item.text)).join('\n');
  return document;
}
const bytes=behaviorPdfBytes(documentWithFooter());
const extracted=await extractBehaviorPdfGeometry(bytes);
assert(!extracted.pages[0].textItems.some(item=>item.text.includes('Date Range')));
assert(extracted.pages.at(-1).textItems.some(item=>item.text==='Date Range:'));
assert(extracted.text.includes('Date Range:\n'),'PDF reader retains split label/value items');
assert.deepEqual(parseReportMetadata(extracted.text,{family:'behavior-monitoring'}).coverage,expected);
const geometry=resolveBehaviorGeometry(extracted);
assert.deepEqual(geometry.pages.map(page=>page.detectedColumnCount),[65,65,65]);
assert.equal(geometry.observations.length,4);assert.deepEqual(geometry.diagnostics,[]);
for(const [value,extra] of [
  ['01/32/2026 to 02/02/2026',undefined],
  ['01/04/2026 to 01/02/2026',undefined],
  ['01/02/2026 to 01/04/2026','Date Range: 01/03/2026 to 01/04/2026'],
]) {
  const invalid=await extractBehaviorPdfGeometry(behaviorPdfBytes(documentWithFooter(value,extra)));
  assert.equal(parseReportMetadata(invalid.text,{family:'behavior-monitoring'}).coverage,undefined);
}
console.log(JSON.stringify({passed:true,pdfjs:process.env.BEHAVIORS_PDFJS_VERSION||'engine-pinned',syntheticLaterPageSplitRange:true,unchangedGeometry:true,invalidAndConflictingCoverageRejected:true}));
