import assert from 'node:assert/strict';
import {pathToFileURL} from 'node:url';
import {prepareBehaviorGeometryDocument,resolveBehaviorGeometry,parseReportMetadata} from '../dist/index.js';
import {buildGeometryDocument,behaviorPdfBytes} from './synthetic-behavior-v1.mjs';

const HEADER_USER='User: Test User',HEADER_FACILITY='Facility Code: COMMONS';
function text(pageNumber,index,value,x,y){return {id:`p${pageNumber}:metadata:${index}`,pageNumber,text:value,x,y,width:value.length*2.3,height:6,rotation:0,transform:[1,0,0,1,x,y]};}
function build(mode='filters'){
  const document=buildGeometryDocument();
  document.pages[0].textItems.push(text(1,1000,HEADER_USER,20,16),text(1,1001,HEADER_FACILITY,590,16));
  const page={pageNumber:4,width:792,height:612,rotation:0,textItems:[],segments:[{id:'p4:separator',pageNumber:4,opIndex:1,pathIndex:1,x1:20,y1:57,x2:772,y2:57,lineWidth:.5,stroked:true}],images:[]};
  const add=(value,x,y)=>page.textItems.push(text(4,page.textItems.length,value,x,y));
  add('Behavior Monitoring and Interventions Report',20,33);add(HEADER_USER,20,49);add(HEADER_FACILITY,590,32);
  if(mode==='filters'){add('Filters',20,81);add('Date Range:',20,103);add('January 2, 2026 to January 4, 2026',20,125);}
  add('Page 4 of 4',699,587);document.pages.push(page);document.pageCount=4;
  document.text=document.pages.flatMap(p=>p.textItems.map(i=>i.text)).join('\n');return document;
}
const baseline=resolveBehaviorGeometry(buildGeometryDocument());
for(const mode of ['filters','header-only']){
  const original=build(mode),snapshot=JSON.stringify(original),prepared=prepareBehaviorGeometryDocument(original);
  assert.deepEqual(prepared.metadataPageNumbers,[4]);assert.equal(prepared.document.text,original.text);assert.equal(prepared.document.pageCount,4);
  assert.deepEqual(prepared.document.pages.map(page=>page.pageNumber),[1,2,3]);
  assert(prepared.document.pages.every((page,index)=>page===original.pages[index]));assert.equal(JSON.stringify(original),snapshot);
  const actual=resolveBehaviorGeometry(prepared.document);assert.deepEqual(actual,baseline);
  if(mode==='filters')assert.deepEqual(parseReportMetadata(prepared.document.text).coverage,{from:'2026-01-02',to:'2026-01-04'});
  assert.equal(prepareBehaviorGeometryDocument(prepared.document).document,prepared.document,'physical provenance prevents another page from being skipped');
}
const negatives=[
  ['extra text',d=>d.pages.at(-1).textItems.push(text(4,90,'Test, Resident 03 (3003)',20,170))],
  ['unknown blank',d=>{d.pages.at(-1).textItems=[];d.pages.at(-1).segments=[];}],
  ['partial grid',d=>d.pages.at(-1).segments.push({...d.pages.at(-1).segments[0],id:'partial',x1:100,x2:100,y1:100,y2:400})],
  ['extra image',d=>d.pages.at(-1).images.push({id:'extra',pageNumber:4,opIndex:1,resourceId:'tick',x:50,y:100,width:8,height:8,transform:[8,0,0,8,50,100]})],
  ['invalid range',d=>d.pages.at(-1).textItems.find(i=>i.y===125).text='January 32, 2026 to February 4, 2026'],
  ['reversed range',d=>d.pages.at(-1).textItems.find(i=>i.y===125).text='January 4, 2026 to January 2, 2026'],
  ['missing range',d=>d.pages.at(-1).textItems=d.pages.at(-1).textItems.filter(i=>i.y!==125)],
  ['unknown paragraph',d=>d.pages.at(-1).textItems.find(i=>i.text==='Filters').text='Unrecognized paragraph'],
  ['user mismatch',d=>d.pages.at(-1).textItems.find(i=>i.text===HEADER_USER).text='User: Test User 02'],
  ['facility mismatch',d=>d.pages.at(-1).textItems.find(i=>i.text===HEADER_FACILITY).text='Facility Code: OTHER'],
  ['empty identity',d=>d.pages.at(-1).textItems.find(i=>i.text===HEADER_USER).text='User:'],
  ['wrong footer',d=>d.pages.at(-1).textItems.find(i=>i.text==='Page 4 of 4').text='Page 3 of 4'],
  ['moved value',d=>d.pages.at(-1).textItems.find(i=>i.y===125).x=70],
  ['no separator',d=>d.pages.at(-1).segments=[]],
  ['middle metadata page',d=>{const last=d.pages.at(-1);const continuation=structuredClone(d.pages[2]);continuation.pageNumber=5;continuation.textItems=continuation.textItems.map(i=>({...i,pageNumber:5}));d.pages.push(continuation);d.pageCount=5;last.textItems.find(i=>i.text==='Page 4 of 4').text='Page 4 of 5';}],
  ['metadata-only document',d=>{d.pages=[d.pages.at(-1)];d.pages[0].pageNumber=1;d.pages[0].textItems.find(i=>i.text==='Page 4 of 4').text='Page 1 of 1';d.pageCount=1;}],
];
for(const [label,mutate]of negatives){const document=build();mutate(document);const actual=prepareBehaviorGeometryDocument(document);assert.equal(actual.document,document,label);assert.deepEqual(actual.metadataPageNumbers,[],label);}
const malformed=build();malformed.pages[1].segments=[];
const invalidData=resolveBehaviorGeometry(prepareBehaviorGeometryDocument(malformed).document);
assert(invalidData.diagnostics.some(d=>d.pageNumber===2&&d.code==='behavior-geometry.column-count'),'metadata handling does not relax malformed table pages');

const readerUrl=process.env.BEHAVIORS_PDF_READER?pathToFileURL(process.env.BEHAVIORS_PDF_READER).href:new URL('../../pdf-reader/dist/index.js',import.meta.url).href;
const {extractBehaviorPdfGeometry}=await import(readerUrl);
for(const mode of ['filters','header-only']){
  const extracted=await extractBehaviorPdfGeometry(behaviorPdfBytes(build(mode)));
  const prepared=prepareBehaviorGeometryDocument(extracted);
  assert.deepEqual(prepared.metadataPageNumbers,[4],`actual PDF ${mode}`);
  const actual=resolveBehaviorGeometry(prepared.document);
  assert.deepEqual(actual.observations,baseline.observations);assert.deepEqual(actual.diagnostics,[]);assert.deepEqual(actual.pages.map(p=>p.detectedColumnCount),[65,65,65]);
  if(mode==='filters')assert.deepEqual(parseReportMetadata(prepared.document.text).coverage,{from:'2026-01-02',to:'2026-01-04'});
}
for(const negative of ['extra text','invalid range','partial grid']){
  const document=build();negatives.find(([label])=>label===negative)[1](document);
  const extracted=await extractBehaviorPdfGeometry(behaviorPdfBytes(document));
  assert.deepEqual(prepareBehaviorGeometryDocument(extracted).metadataPageNumbers,[],`actual PDF ${negative}`);
}
console.log(JSON.stringify({passed:true,pdfjs:process.env.BEHAVIORS_PDFJS_VERSION||'engine-pinned',strictTrailingSchemas:2,negativeCases:negatives.length,originalResolverUnchanged:true}));
