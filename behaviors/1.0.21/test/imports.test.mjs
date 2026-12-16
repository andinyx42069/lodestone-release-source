import assert from 'node:assert/strict';
import {test} from 'node:test';
import {File} from 'node:buffer';
import {write,utils} from '../vendor/xlsx.mjs';
import {createStore,residentKey} from '../src/model.mjs';
import {importReports,normalizeBehaviorDocument,normalizeOrdersText,normalizePrnText,sourceDateTime,MAX_REPORT_BYTES} from '../src/imports.mjs';
import {buildGeometryDocument,buildSplitCoverageDocument,buildTrailingMetadataDocument,behaviorPdfBytes,textPdfBytes} from './helpers/import-fixtures.mjs';

// Import presentation is friendly; retain every previous technical-reason assertion in the support detail.
const importReason=pattern=>error=>{assert.equal(typeof error.detail,'string');assert.match(error.detail,pattern);assert.match(error.message,/(?:report|file|50 MB)/);return true;};

const FAMILY_META=['Facility: Lodestone Commons','Facility #: COMMONS'];
const CSV_HEADER='Resident Name,Resident Number,Order Summary,Order Category,Order Status,Revision Date';
const textFile=(text,name='synthetic-report.txt')=>new File([text],name,{type:'text/plain'});
const pdfFile=(bytes,name='synthetic-report.pdf')=>new File([bytes],name,{type:'application/pdf'});
function ordersText({run='01/05/2026',facility='Lodestone Commons',facilityId='COMMONS',rows}={}){
  return [`Facility: ${facility}`,`Facility #: ${facilityId}`,...(run?[`Run Date: ${run}`]:[]),CSV_HEADER,...(rows??[
    '"Test, Resident 01",1001,Lorazepam 0.5 mg every 6 hours PRN,Pharmacy,Active,01/02/2026',
    '"Test, Resident 02",2002,Quetiapine 25 mg at bedtime,Pharmacy,On hold,01/03/2026',
  ])].join('\n');
}
function prnLines({status='Effective',coverage=true,medications=['Lorazepam 0.5 mg every 6 hours as needed']}={}){
  return ['PRN Medication Audit Report',...FAMILY_META,...(coverage?['Date Range: 01/02/2026 - 01/04/2026']:[]),
    'Resident Name','Administered PRN Schedule','Administered Date','Administered By','Follow-up Status',
    ...medications.flatMap(medication=>['Test, Resident 01 (1001)',medication,'Effective Start Date: 01/01/2026 08:00','Active','01/03/2026 12:10','Test User',status,'SYNTHETIC_NOTE_DO_NOT_IMPORT'])];
}
function workbookBytes({bookType='xlsx',includeMetadata=true,injection=false,extraReport=false}={}){
  const serial=date=>(Date.parse(`${date}T00:00:00Z`)-Date.parse('1899-12-30T00:00:00Z'))/86400000;
  const rows=[...(includeMetadata?[
    ['Facility: Lodestone Commons'],['Facility #: COMMONS'],['Run Date:',serial('2026-01-05')],
  ]:[]),CSV_HEADER.split(','),['Test, Resident 01','1001',injection?'Lorazepam 0.5 mg daily <script>globalThis.IMPORT_INJECTION_SENTINEL=true</script>':'Lorazepam 0.5 mg every 6 hours PRN','Pharmacy','Active',serial('2026-01-02')]];
  const sheet=utils.aoa_to_sheet(rows),header=includeMetadata?3:0;
  if(includeMetadata)sheet.B3.z='m/d/yyyy';
  sheet[`F${header+2}`].z='m/d/yyyy';
  if(injection){sheet[`C${header+2}`].f='WEBSERVICE("https://example.invalid/synthetic-test")';}
  const book=utils.book_new();utils.book_append_sheet(book,sheet,'Order Listing');
  if(extraReport)utils.book_append_sheet(book,utils.aoa_to_sheet(rows),'Second Listing');
  return new Uint8Array(write(book,{type:'array',bookType}));
}

test('actual shipped PDF reader imports the 3-page 65-column known answer and preserves source-only facts',async()=>{
  const original=createStore(),before=JSON.stringify(original),file=pdfFile(behaviorPdfBytes());
  const actual=await importReports(original,{behaviors:[file]});
  assert.equal(JSON.stringify(original),before,'import is atomic and does not mutate its input');
  assert.deepEqual(actual.coverage.behaviors,[{from:'2026-01-02',to:'2026-01-04'}]);
  assert.deepEqual(actual.facility,{id:'pcc:COMMONS',name:'Lodestone Commons',sourceId:'COMMONS',sourceIdentifiers:{number:'COMMONS'}});
  assert.equal(actual.behaviors.length,4);
  assert.equal(Object.keys(actual.residents).length,2);
  assert.deepEqual(actual.behaviors.map(row=>({date:row.date,time:row.time,behaviors:row.behaviors,interventions:row.interventions})),[
    {date:'2026-01-02',time:'08:00',behaviors:['No Behaviors Observed'],interventions:[{name:'No Interventions Attempted',outcome:null}]},
    {date:'2026-01-02',time:'12:00',behaviors:['Agitated','Pacing'],interventions:[{name:'Redirect',outcome:'Better'},{name:'Toilet',outcome:null}]},
    {date:'2026-01-03',time:'09:00',behaviors:['Refusing Care'],interventions:[{name:'Reapproach',outcome:'Same'}]},
    {date:'2026-01-04',time:'10:00',behaviors:['No Behaviors Observed'],interventions:[{name:'No Interventions Attempted',outcome:null}]},
  ]);
  assert.equal(actual.behaviors[0].documentedAt,'2026-01-02T08:05');
  assert.equal(actual.behaviors[0].documentedBy,'Test User');
  assert.equal(actual.residents[residentKey('pcc:COMMONS','1001')].unit,'North');
  assert.equal(actual.residents[residentKey('pcc:COMMONS','2002')].room,'202-B');
  assert.deepEqual(await importReports(actual,{behaviors:[file]}),actual,'reimport uses the unchanged engine observation key');
});

test('actual PDF behavior import fails closed with the exact non-template page named',async()=>{
  const document=buildGeometryDocument();document.pages[1].segments=[];
  const original=createStore(),before=JSON.stringify(original);
  await assert.rejects(importReports(original,{behaviors:[pdfFile(behaviorPdfBytes(document))]}),importReason(/Page 2:.*65-column/));
  assert.equal(JSON.stringify(original),before);
});

test('actual PDF imports an explicit later-page range split across separate label and value items',async()=>{
  const document=buildSplitCoverageDocument();
  assert.ok(document.pages.slice(0,-1).every(page=>!page.textItems.some(item=>item.text.startsWith('Date Range:'))));
  const original=createStore(),snapshot=JSON.stringify(original);
  const actual=await importReports(original,{behaviors:[pdfFile(behaviorPdfBytes(document),'synthetic-split-range.pdf')]});
  assert.deepEqual(actual.coverage.behaviors,[{from:'2026-01-02',to:'2026-01-04'}]);
  assert.equal(actual.behaviors.length,4);
  assert.equal(Object.keys(actual.residents).length,2);
  assert.equal(JSON.stringify(original),snapshot,'coverage recognition does not mutate the starting file');
  assert.deepEqual(await importReports(actual,{behaviors:[pdfFile(behaviorPdfBytes(document))]}),actual,'split-header imports preserve the same engine dedupe keys');
});

test('missing invalid and conflicting later-page ranges reject the entire actual-PDF import batch',async()=>{
  const valid=pdfFile(behaviorPdfBytes(buildSplitCoverageDocument()),'synthetic-valid-range.pdf');
  for(const [name,options] of [
    ['missing-value',{range:null}],
    ['invalid-calendar-date',{range:'02/30/2026 to 03/02/2026'}],
    ['conflicting-range',{conflictingRange:'01/01/2026 to 01/04/2026'}],
  ]){
    const original=createStore(),snapshot=JSON.stringify(original);
    const invalid=pdfFile(behaviorPdfBytes(buildSplitCoverageDocument(options)),`synthetic-${name}.pdf`);
    await assert.rejects(importReports(original,{behaviors:[invalid]}),importReason(/coverage dates were not found/),name);
    assert.equal(JSON.stringify(original),snapshot,`${name} leaves the starting file unchanged`);
    await assert.rejects(importReports(original,{behaviors:[valid,invalid]}),importReason(/coverage dates were not found/),`${name} rejects a batch after a valid earlier report`);
    assert.equal(JSON.stringify(original),snapshot,`${name} never merges the valid first report from a rejected batch`);
  }
});

for(const mode of ['filters','header-only'])test(`actual PDF preserves exact observations and coverage with a trailing ${mode} metadata page`,async()=>{
  const expected=await importReports(createStore(),{behaviors:[pdfFile(behaviorPdfBytes())]});
  expected.facility.sourceIdentifiers.code='COMMONS';
  const document=buildTrailingMetadataDocument({mode});
  assert.equal(document.pages.length,4);
  if(mode==='filters')assert.ok(document.pages.slice(0,-1).every(page=>!page.textItems.some(item=>item.text.startsWith('Date Range:'))),'only the final metadata page supplies the explicit range');
  const original=createStore(),snapshot=JSON.stringify(original),file=pdfFile(behaviorPdfBytes(document),`synthetic-trailing-${mode}.pdf`);
  const actual=await importReports(original,{behaviors:[file]});
  assert.deepEqual(actual,expected,'metadata never adds or changes resident observations, source keys or report coverage');
  assert.deepEqual(actual.coverage.behaviors,[{from:'2026-01-02',to:'2026-01-04'}]);
  assert.equal(JSON.stringify(original),snapshot);
  assert.deepEqual(await importReports(actual,{behaviors:[file]}),expected,'a metadata-page reimport still dedupes the original observations');
});

test('unknown blank partial or altered trailing pages reject the complete actual-PDF batch',async()=>{
  const valid=pdfFile(behaviorPdfBytes(),'synthetic-valid-table.pdf');
  const variants=[
    ['unknown-blank',document=>{const page=document.pages.at(-1);page.textItems=[];page.segments=[];}],
    ['partial-grid',document=>{document.pages.at(-1).segments.push({id:'synthetic-partial-grid',pageNumber:4,opIndex:1,pathIndex:1,x1:100,y1:120,x2:100,y2:500,lineWidth:0.5,stroked:true});}],
    ['extra-content',document=>{const page=document.pages.at(-1),source=page.textItems[0];page.textItems.push({...source,id:'synthetic-extra',text:'Synthetic extra content',x:20,y:160,transform:[1,0,0,1,20,160]});}],
    ['user-mismatch',document=>{document.pages.at(-1).textItems.find(item=>item.text==='User: Test User').text='User: Test User 02';}],
    ['facility-code-mismatch',document=>{document.pages.at(-1).textItems.find(item=>item.text==='Facility Code: COMMONS').text='Facility Code: OTHER';}],
    ['missing-range',document=>{const page=document.pages.at(-1);page.textItems=page.textItems.filter(item=>item.text!=='January 2, 2026 to January 4, 2026');}],
    ['incomplete-filters-fields',document=>{const page=document.pages.at(-1);page.textItems=page.textItems.filter(item=>!['Date Range:','January 2, 2026 to January 4, 2026'].includes(item.text));}],
    ['invalid-calendar-range',document=>{document.pages.at(-1).textItems.find(item=>item.text==='January 2, 2026 to January 4, 2026').text='February 30, 2026 to March 2, 2026';}],
    ['observation-date-content',document=>{const page=document.pages.at(-1),source=page.textItems[0];page.textItems.push({...source,id:'synthetic-observation',text:'1/3/2026 09:00',x:25,y:315,transform:[1,0,0,1,25,315]});}],
    ['not-final-page',document=>{document.pages.unshift(document.pages.pop());}],
  ];
  for(const [name,change]of variants){
    const document=buildTrailingMetadataDocument();change(document);
    document.text=document.pages.flatMap(page=>page.textItems.map(item=>item.text)).join('\n');
    const invalid=pdfFile(behaviorPdfBytes(document),`synthetic-trailing-${name}.pdf`),original=createStore(),snapshot=JSON.stringify(original);
    const reason=['extra-content','observation-date-content'].includes(name)?/Page 4: behavior-document\.filtered-report/:/Page \d+:.*65-column/;
    await assert.rejects(importReports(original,{behaviors:[invalid]}),importReason(reason),name);
    assert.equal(JSON.stringify(original),snapshot,`${name} does not change the starting file`);
    await assert.rejects(importReports(original,{behaviors:[valid,invalid]}),importReason(reason),`${name} rejects a batch after a valid first report`);
    assert.equal(JSON.stringify(original),snapshot,`${name} does not retain the valid earlier report from a rejected batch`);
  }
});

test('a recognized trailing metadata page never relaxes an incomplete table page',async()=>{
  for(const pageIndex of [0,1]){
    const document=buildTrailingMetadataDocument({mode:'header-only'});document.pages[pageIndex].segments=[];
    const original=createStore(),snapshot=JSON.stringify(original);
    await assert.rejects(importReports(original,{behaviors:[pdfFile(behaviorPdfBytes(document))]}),importReason(new RegExp(`Page ${pageIndex+1}:.*65-column`)));
    assert.equal(JSON.stringify(original),snapshot);
  }
});

test('behavior coverage is never guessed from entry dates, run dates, or filenames',async()=>{
  const document=buildGeometryDocument();
  for(const page of document.pages)page.textItems=page.textItems.filter(item=>!item.text.startsWith('Date Range:'));
  document.text=document.pages.flatMap(page=>page.textItems.map(item=>item.text)).join('\n');
  assert.throws(()=>normalizeBehaviorDocument(document),/coverage dates were not found/);
  await assert.rejects(importReports(createStore(),{behaviors:[pdfFile(behaviorPdfBytes(document),'Date-Range-01-02-2026-through-01-04-2026.pdf')]}),importReason(/coverage dates were not found/));
});

test('actual PDF PRN import retains medication/class/outcome and excludes notes and staff',async()=>{
  const pdf=pdfFile(textPdfBytes(prnLines({medications:['Lorazepam 0.5 mg every 6 hours as needed','Quetiapine 25 mg every 6 hours as needed','Acetaminophen 325 mg every 6 hours as needed for pain']})));
  const actual=await importReports(createStore(),{prn:[pdf]});
  assert.deepEqual(actual.coverage.prn,[{from:'2026-01-02',to:'2026-01-04'}]);
  assert.equal(actual.prn.length,3,'multiple medications in the same resident/minute remain distinct');
  assert.equal(new Set(actual.prn.map(row=>row.key)).size,3);
  assert.deepEqual(actual.prn.map(row=>[row.drugName,row.psychotropicClass,row.outcome]),[
    ['Lorazepam','antianxiety','Effective'],['Quetiapine','antipsychotic','Effective'],['Acetaminophen',null,'Effective'],
  ]);
  assert.equal(actual.prn[0].date,'2026-01-03');assert.equal(actual.prn[0].time,'12:10');
  const serialized=JSON.stringify(actual);
  assert.ok(!serialized.includes('Test User'));
  assert.ok(!serialized.includes('SYNTHETIC_NOTE_DO_NOT_IMPORT'));
  assert.ok(!serialized.includes('every 6 hours'));
  assert.deepEqual(await importReports(actual,{prn:[pdf]}),actual);
});

test('PRN follow-up updates keep their stable key and replace only that administration outcome',async()=>{
  const original=await importReports(createStore(),{prn:[pdfFile(textPdfBytes(prnLines()))]}),key=original.prn[0].key;
  const updated=await importReports(original,{prn:[pdfFile(textPdfBytes(prnLines({status:'Ineffective'})))]});
  assert.equal(updated.prn.length,1);assert.equal(updated.prn[0].key,key);assert.equal(updated.prn[0].outcome,'Ineffective');
  assert.equal(original.prn[0].outcome,'Effective');
});

test('PRN coverage is explicit and administrations outside that coverage are rejected',()=>{
  assert.throws(()=>normalizePrnText(prnLines({coverage:false}).join('\n')),/coverage dates were not found/);
  assert.throws(()=>normalizePrnText(prnLines().join('\n').replaceAll('01/03/2026 12:10','01/08/2026 12:10')),/outside.*coverage/);
});

test('CSV and PDF Orders imports preserve explicit statuses, PRN, strength, frequency and revision',async()=>{
  const csv=await importReports(createStore(),{orders:[textFile(ordersText(),'synthetic-orders.csv')]});
  assert.deepEqual(csv.coverage.orders,[{from:'2026-01-05',to:'2026-01-05'}]);
  assert.equal(csv.orders.length,2);
  assert.deepEqual(csv.orders.map(row=>[row.drugName,row.strength,row.frequency,row.psychotropicClass,row.prn,row.revisionDate,row.status]),[
    ['Lorazepam','0.5 mg','every 6 hours','antianxiety',true,'2026-01-02','Active'],
    ['Quetiapine','25 mg','at bedtime','antipsychotic',false,'2026-01-03','On hold'],
  ]);
  const lines=[...FAMILY_META,'Order Listing','Run Date: 01/05/2026','Test, Resident 01 (1001) Lorazepam 0.5 mg every 6 hours PRN Pharmacy Active 01/02/2026'];
  const pdf=await importReports(createStore(),{orders:[pdfFile(textPdfBytes(lines))]});
  assert.deepEqual(pdf.orders.map(({key,...row})=>row),csv.orders.slice(0,1).map(({key,...row})=>row));
  assert.deepEqual(await importReports(csv,{orders:[textFile(ordersText())]}),csv,'resident, order text and revision dedupe');
});

test('Orders dates and doses are never inferred when absent',()=>{
  assert.throws(()=>normalizeOrdersText(ordersText({run:null})),/run date was not found/);
  const actual=normalizeOrdersText(ordersText({rows:['"Test, Resident 01",1001,Lorazepam as needed,Pharmacy,Active,01/02/2026']}));
  assert.equal(actual.orders[0].strength,'');assert.equal(actual.orders[0].frequency,'');
  assert.equal(actual.orders[0].orderText,'Lorazepam as needed');
  assert.throws(()=>normalizeOrdersText(ordersText({rows:['"Test, Resident 01",1001,Lorazepam 0.5 mg PRN,Pharmacy,Active,01/08/2026']})),/revision is after/);
  assert.throws(()=>normalizeOrdersText(ordersText().replace('Facility: Lodestone Commons\n','')),/building name was not found/);
});

test('mixed valid and incomplete CSV Orders fail atomically instead of saving a partial snapshot',async()=>{
  const valid='"Test, Resident 01",1001,Lorazepam 0.5 mg every 6 hours PRN,Pharmacy,Active,01/02/2026';
  const incomplete=[
    '"Test, Resident 02",2002,Quetiapine 25 mg at bedtime,Pharmacy,Active,',
    '"",2002,Quetiapine 25 mg at bedtime,Pharmacy,Active,01/03/2026',
    '"Test, Resident 02",2002,,Pharmacy,Active,01/03/2026',
  ];
  for(const row of incomplete){
    const original=createStore(),snapshot=JSON.stringify(original);
    await assert.rejects(importReports(original,{orders:[textFile(ordersText({rows:[valid,row]}),'synthetic-incomplete-orders.csv')]}),importReason(/(?:unrecognized|could not be read|incomplete|No Order Listing rows)/i));
    assert.equal(JSON.stringify(original),snapshot);
  }
});

for(const bookType of ['xlsx','biff8'])test(`actual ${bookType==='xlsx'?'XLSX':'XLS'} Orders import reads labelled workbook metadata and formatted numeric dates`,async()=>{
  const bytes=workbookBytes({bookType}),actual=await importReports(createStore(),{orders:[new File([bytes],`synthetic-orders.${bookType==='xlsx'?'xlsx':'xls'}`)]});
  assert.deepEqual(actual.coverage.orders,[{from:'2026-01-05',to:'2026-01-05'}]);
  assert.equal(actual.facility.name,'Lodestone Commons');assert.equal(actual.orders[0].revisionDate,'2026-01-02');
  assert.equal(actual.orders[0].strength,'0.5 mg');assert.equal(actual.orders[0].prn,true);
});

test('spreadsheet report metadata is required and ambiguous report tables are rejected',async()=>{
  await assert.rejects(importReports(createStore(),{orders:[new File([workbookBytes({includeMetadata:false})],'Lodestone-Commons-01-05-2026.xlsx')]}),importReason(/building name was not found/));
  await assert.rejects(importReports(createStore(),{orders:[new File([workbookBytes({extraReport:true})],'synthetic.xlsx')]}),importReason(/one report table/));
});

test('spreadsheet formulas and HTML are inert source text; no network or script is executed',async()=>{
  let requests=0;const previousFetch=globalThis.fetch,previousSentinel=globalThis.IMPORT_INJECTION_SENTINEL;
  globalThis.fetch=async()=>{requests++;throw new Error('Unexpected network request');};globalThis.IMPORT_INJECTION_SENTINEL=false;
  try{const actual=await importReports(createStore(),{orders:[new File([workbookBytes({injection:true})],'synthetic-injection.xlsx')]});
    assert.equal(actual.orders.length,1);assert.match(actual.orders[0].orderText,/<script>/);
    assert.equal(globalThis.IMPORT_INJECTION_SENTINEL,false);assert.equal(requests,0);
  }finally{globalThis.fetch=previousFetch;if(previousSentinel===undefined)delete globalThis.IMPORT_INJECTION_SENTINEL;else globalThis.IMPORT_INJECTION_SENTINEL=previousSentinel;}
});

test('cross-family import binds the same PCC building/resident and rejects source building mismatch atomically',async()=>{
  const original=createStore(),snapshot=JSON.stringify(original);
  const selection={behaviors:[pdfFile(behaviorPdfBytes())],orders:[textFile(ordersText())],prn:[pdfFile(textPdfBytes(prnLines()))]};
  const actual=await importReports(original,selection);
  assert.equal(Object.keys(actual.residents).length,2);assert.equal(actual.orders[0].residentKey,actual.prn[0].residentKey);
  assert.equal(JSON.stringify(original),snapshot);
  await assert.rejects(importReports(original,{orders:[textFile(ordersText()),textFile(ordersText({facilityId:'OTHER'}))]}),importReason(/different building/));
  assert.equal(JSON.stringify(original),snapshot);
});

test('reused facility number cannot merge a differently named building, while normalized matching labels remain compatible',async()=>{
  const behavior=pdfFile(behaviorPdfBytes());
  const baseline=await importReports(createStore(),{behaviors:[behavior]}),snapshot=JSON.stringify(baseline);
  const collision=textFile(ordersText({facility:'Test Building 02',facilityId:'COMMONS'}),'synthetic-other-building.csv');
  await assert.rejects(importReports(baseline,{orders:[collision]}),importReason(/different building/i));
  assert.equal(JSON.stringify(baseline),snapshot,'rejecting a collision leaves the saved building untouched');
  const empty=createStore(),emptySnapshot=JSON.stringify(empty);
  await assert.rejects(importReports(empty,{behaviors:[behavior],orders:[collision]}),importReason(/different building/i));
  assert.equal(JSON.stringify(empty),emptySnapshot,'a later family collision also rejects the entire batch');
  const matching=await importReports(baseline,{orders:[textFile(ordersText({facility:'  LODESTONE   Commons  ',facilityId:'COMMONS'}))]});
  assert.equal(matching.facility.id,baseline.facility.id);
  assert.equal(matching.facility.sourceId,'COMMONS');
  assert.deepEqual(Object.keys(matching.residents).sort(),Object.keys(baseline.residents).sort());
  assert.equal(matching.orders.length,2);
  assert.equal(matching.behaviors.length,4);
  assert.equal(JSON.stringify(baseline),snapshot,'accepted normalized labels merge into a new store');
});

test('pre-canceled and mid-batch canceled imports never mutate the input store',async()=>{
  const original=createStore(),snapshot=JSON.stringify(original),already=new AbortController();already.abort();let reads=0;
  await assert.rejects(importReports(original,{orders:[{size:10,arrayBuffer:async()=>{reads++;return new ArrayBuffer(0);}}]},{signal:already.signal}),error=>error.name==='AbortError');
  assert.equal(reads,0);
  const during=new AbortController(),progress=[];
  await assert.rejects(importReports(original,{orders:[textFile(ordersText()),textFile(ordersText({run:'01/06/2026'}))]},{signal:during.signal,onProgress(message){progress.push(message);if(progress.length===2)during.abort();}}),error=>error.name==='AbortError');
  assert.equal(progress.length,2);assert.equal(JSON.stringify(original),snapshot);
});

test('failed later reports, wrong families and bounded inputs leave the original unchanged',async()=>{
  const original=createStore(),snapshot=JSON.stringify(original);
  await assert.rejects(importReports(original,{orders:[textFile(ordersText()),textFile('not a report')]}),importReason(/building name was not found/));
  await assert.rejects(importReports(original,{behaviors:[textFile(ordersText())]}),importReason(/Choose Behavior Monitoring/));
  await assert.rejects(importReports(original,{prn:[textFile(prnLines().join('\n'))]}),importReason(/Choose PRN/));
  await assert.rejects(importReports(original,{orders:Array.from({length:101},()=>textFile(ordersText()))}),/up to 100/);
  await assert.rejects(importReports(original,{orders:[{size:MAX_REPORT_BYTES+1,arrayBuffer:async()=>{throw new Error('Oversized data was read');}}]}),importReason(/exceeds 50 MB/));
  assert.equal(JSON.stringify(original),snapshot);
});

test('printed date/time parsing accepts only valid source dates and clock values',()=>{
  assert.deepEqual(sourceDateTime('1/3/2026 12:10 PM'),{date:'2026-01-03',time:'12:10'});
  assert.deepEqual(sourceDateTime('2026-01-03T00:10'),{date:'2026-01-03',time:'00:10'});
  assert.deepEqual(sourceDateTime('01/03/2026'),{date:'2026-01-03',time:''});
  for(const value of ['02/31/2026','01/03/2026 25:00','01/03/2026 10:90','2026-01-03T12:70','unknown'])assert.throws(()=>sourceDateTime(value),/could not be read/);
});
