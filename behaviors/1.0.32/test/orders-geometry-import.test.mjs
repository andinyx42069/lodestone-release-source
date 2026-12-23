import assert from 'node:assert/strict';
import {test} from 'node:test';
import {File} from 'node:buffer';
import {readFileSync} from 'node:fs';
import {createStore,residentKey} from '../src/model.mjs';
import {importReports,normalizeOrdersDocument,normalizeOrdersText} from '../src/imports.mjs';
import {extractBehaviorPdfGeometry} from '../vendor/pdf-reader/dist/index.js';
import {
  addOrderText,buildOrderListingGeometryDocument,buildOrderListingMergedGeometryDocument,orderListingPdfBytes,refreshOrderDocument,
} from './helpers/orders-fixtures-v15.mjs';
import {textPdfBytes} from './helpers/import-fixtures.mjs';

// The self-contained, entirely authored PDF builder is byte-exact preferred
// engine source. Expectations below are independent app canonical facts.
assert.deepEqual(
  readFileSync(new URL('./helpers/orders-fixtures-v15.mjs',import.meta.url)),
  readFileSync(new URL('../engine-source/snapshot/packages/report-engine/test/synthetic-orders-v15.mjs',import.meta.url)),
);
const FACILITY={id:'pcc:T01',name:'Test Facility 01',sourceId:'T01',sourceIdentifiers:{number:'TEST-CODE-01',code:'T01'}};
const KEY_1=residentKey(FACILITY.id,'00TEST-001.A'),KEY_2=residentKey(FACILITY.id,'00test-001.a');
const MERGED_SUMMARY='Risperidone 0.25 mg tablet. Test directions twice per day.';
const EXPECTED={
  facility:FACILITY,
  residents:[
    {key:KEY_1,pccId:'00TEST-001.A',name:'Test, Resident 001'},
    {key:KEY_2,pccId:'00test-001.a',name:'Test, Resident 002'},
  ],
  orders:[
    {residentKey:KEY_1,orderText:'Risperidone 0.25 mg tablet twice per day. Active Pharmacy are source words.',drugName:'Risperidone',medicationKey:'risperidone',strength:'0.25 mg',frequency:'twice per day',psychotropicClass:'antipsychotic',prn:false,revisionDate:'2027-03-04',status:'Active',snapshotDate:'2027-03-05',seenOn:['2027-03-05']},
    {residentKey:KEY_2,orderText:'Lorazepam 0.5 mg every 6 hours PRN',drugName:'Lorazepam',medicationKey:'lorazepam',strength:'0.5 mg',frequency:'every 6 hours',psychotropicClass:'antianxiety',prn:true,revisionDate:'2027-03-05',status:'On hold',snapshotDate:'2027-03-05',seenOn:['2027-03-05']},
  ],
  coverage:{orders:[{from:'2027-03-05',to:'2027-03-05'}]},
};
const file=(document,name='Test Order Listing.pdf')=>new File([orderListingPdfBytes(document)],name,{type:'application/pdf'});
const freeze=value=>{
  if(value&&typeof value==='object'&&!Object.isFrozen(value)){
    Object.values(value).forEach(freeze);Object.freeze(value);
  }
  return value;
};
function change(document,from,to,pageNumber=1){
  const page=document.pages.find(item=>item.pageNumber===pageNumber);
  const item=page.textItems.find(item=>item.text===from);
  assert.ok(item,`Authored source control: ${from}`);item.text=to;
  return refreshOrderDocument(document);
}
function remove(document,text,pageNumber=1){
  const page=document.pages.find(item=>item.pageNumber===pageNumber);
  const matches=page.textItems.filter(item=>item.text===text);
  assert.equal(matches.length,1,`Authored unique source control: ${text}`);
  page.textItems=page.textItems.filter(item=>item!==matches[0]);
  return refreshOrderDocument(document);
}
function expectedStore({merged=false,variant='basic'}={}){
  const result=createStore({facility:FACILITY});
  result.residents=Object.fromEntries(EXPECTED.residents.map(row=>[row.key,{...row,longStay:false,orderListingDates:['2027-03-05'],detailSources:{name:{date:'2027-03-05',family:'orders'}}}]));
  result.orders=EXPECTED.orders.map((row,index)=>{
    const orderText=merged&&index===0?MERGED_SUMMARY:row.orderText;
    const pccOrderId=variant==='with-id'?`TEST-O-00${index+1}`:undefined;
    return {...row,orderText,...(pccOrderId?{pccOrderId}:{}),seenOn:[...row.seenOn],orderDates:{'2027-03-05':null},key:`${row.residentKey}|${orderText}|${row.revisionDate}|${JSON.stringify(row.status)}${pccOrderId?'|id:'+JSON.stringify(pccOrderId):''}`};
  });
  result.coverage.orders=[{from:'2027-03-05',to:'2027-03-05'}];
  return result;
}
const incomplete=error=>{
  assert.equal(error.code,'ORDER_LISTING_PDF_INCOMPLETE');
  assert.equal(error.message,'Test incomplete Order Listing.pdf is an Order Listing, but it could not be read completely. No orders were added.');
  assert.match(error.detail,/could not be read completely/);return true;
};

test('Orders geometry projects exact source identities, summary, status, revision and printed snapshot into the existing app model',()=>{
  for(const variant of ['basic','with-id']){
    const document=freeze(buildOrderListingGeometryDocument({variant})),before=JSON.stringify(document);
    const expected=structuredClone(EXPECTED);
    if(variant==='with-id')expected.orders.forEach((row,index)=>{row.pccOrderId=`TEST-O-00${index+1}`;});
    assert.deepEqual(normalizeOrdersDocument(document),expected);
    assert.equal(JSON.stringify(document),before,'The adapter must not repair or mutate source geometry.');
  }
  assert.notEqual(KEY_1,KEY_2,'Case, leading zeros and punctuation remain part of source identity.');
  const serialized=JSON.stringify(EXPECTED);
  for(const excluded of ['Test User','TEST-O-001','Supply Last','source','rowIndex','2027-03-01'])
    assert.ok(!serialized.includes(`\"${excluded}\"`),'Only existing canonical model fields are projected.');
});

test('actual rotated basic and with-id PDFs import the independent known answer and reimport without duplication',async()=>{
  for(const variant of ['basic','with-id']){
    const original=freeze(createStore()),before=JSON.stringify(original),report=file(buildOrderListingGeometryDocument({variant}));
    const actual=await importReports(original,{orders:[report]});
    assert.deepEqual(actual,expectedStore({variant}));
    assert.deepEqual(await importReports(actual,{orders:[report]}),expectedStore({variant}));
    assert.equal(JSON.stringify(original),before);
  }
});

test('actual shared-text PDF restores a source-owned Category merged into Summary by the default reader',async()=>{
  const document=buildOrderListingMergedGeometryDocument(),bytes=orderListingPdfBytes(document,{sharedTextObject:true});
  const defaultDocument=await extractBehaviorPdfGeometry(bytes);
  assert.ok(defaultDocument.pages.some(page=>page.textItems.some(item=>item.text.includes(MERGED_SUMMARY)&&item.text.includes('Pharmacy'))),
    'The authored PDF must reproduce a real combined Summary/Category textContent item.');
  assert.throws(()=>normalizeOrdersDocument(defaultDocument),error=>error.code==='ORDER_LISTING_PDF_INCOMPLETE',
    'The unpartitioned combined item remains an atomic error.');
  const original=freeze(createStore()),before=JSON.stringify(original),report=new File([bytes],'Test merged Order Listing.pdf',{type:'application/pdf'});
  const actual=await importReports(original,{orders:[report]});
  assert.deepEqual(actual,expectedStore({merged:true}));
  assert.deepEqual(await importReports(actual,{orders:[report]}),expectedStore({merged:true}));
  assert.equal(JSON.stringify(original),before);
});

test('actual Orders PDFs preserve an existing matching building ID and reject a foreign printed name or code',async()=>{
  const original=freeze(createStore({facility:{id:'TEST-EXISTING-FILE',name:'  TEST   FACILITY 01 ',sourceId:'TEST-CODE-01'}}));
  const before=JSON.stringify(original),actual=await importReports(original,{orders:[file(buildOrderListingGeometryDocument())]});
  assert.deepEqual(actual.facility,{id:'TEST-EXISTING-FILE',name:'Test Facility 01',sourceId:'TEST-CODE-01',sourceIdentifiers:{number:'TEST-CODE-01',code:'T01'}});
  assert.deepEqual(actual.orders.map(row=>row.residentKey),[
    residentKey('TEST-EXISTING-FILE','00TEST-001.A'),residentKey('TEST-EXISTING-FILE','00test-001.a'),
  ]);
  for(const [from,to]of [['Test Facility 01','Test Facility 02'],['Facility #: TEST-CODE-01','Facility #: TEST-CODE-02']]){
    const document=change(buildOrderListingGeometryDocument(),from,to);
    await assert.rejects(importReports(original,{orders:[file(document)]}),error=>{
      assert.match(error.message,/belongs to a different building/);assert.match(error.detail,/different building/);return true;
    });
    assert.equal(JSON.stringify(original),before);
  }
});

test('a valid ID-only Order Listing receives specific Order Summary guidance and leaves the store unchanged',async()=>{
  const original=freeze(expectedStore()),before=JSON.stringify(original),document=buildOrderListingGeometryDocument({variant:'id-only'});
  assert.throws(()=>normalizeOrdersDocument(document),error=>{
    assert.equal(error.code,'ORDER_SUMMARY_REQUIRED');assert.match(error.message,/include Order Summary/);return true;
  });
  await assert.rejects(importReports(original,{orders:[file(document,'Test ID-only Order Listing.pdf')]}),error=>{
    assert.equal(error.code,'ORDER_SUMMARY_REQUIRED');
    assert.equal(error.message,'Test ID-only Order Listing.pdf is an Order Listing without Order Summary. Export the report with Order Summary, then try again.');
    assert.ok(!error.message.includes("isn't an Order Listing"));assert.match(error.detail,/include Order Summary/);return true;
  });
  assert.equal(JSON.stringify(original),before);
});

test('recognized incomplete Orders PDFs never fall back to legacy text or retain an earlier file from the failed batch',async t=>{
  const cases=[
    ['missing own status',()=>remove(buildOrderListingGeometryDocument(),'On hold')],
    ['foreign later-page header',()=>change(buildOrderListingGeometryDocument({pageCount:2}),'Test Facility 01','Test Facility 02',2)],
    ['incomplete with-order-date row',()=>remove(buildOrderListingGeometryDocument({variant:'with-order-date'}),'On hold')],
    ['recognized error with legacy-looking text',()=>{
      const document=remove(buildOrderListingGeometryDocument(),'On hold');
      addOrderText(document.pages[0],'Facility: Test Facility 01',20,400);
      addOrderText(document.pages[0],'Run Date: 03/05/2027',20,412);
      addOrderText(document.pages[0],'Test, Resident 999 (9999) Lorazepam 0.5 mg every 6 hours PRN Pharmacy Active 03/01/2027',20,424);
      return refreshOrderDocument(document);
    }],
  ];
  for(const [name,build]of cases)await t.test(name,async()=>{
    const document=build(),original=freeze(expectedStore()),before=JSON.stringify(original),progress=[];
    assert.throws(()=>normalizeOrdersDocument(document),error=>error.code==='ORDER_LISTING_PDF_INCOMPLETE');
    await assert.rejects(importReports(original,{orders:[
      file(buildOrderListingGeometryDocument({rowsPerPage:3}),'Test valid Order Listing.pdf'),
      file(document,'Test incomplete Order Listing.pdf'),
    ]},{onProgress:message=>progress.push(message)}),incomplete);
    assert.deepEqual(progress,['Reading report 1 of 2','Reading report 2 of 2']);
    assert.equal(JSON.stringify(original),before,'No orders, residents, facility or coverage escape the rejected batch.');
  });
});

test('non-column legacy PDF fallback retains its exact existing Orders text contract',async()=>{
  const lines=['Facility: Lodestone Commons','Facility #: COMMONS','Order Listing','Run Date: 01/05/2026',
    'Test, Resident 01 (1001) Lorazepam 0.5 mg every 6 hours PRN Pharmacy Active 01/02/2026'];
  const document=buildOrderListingGeometryDocument();
  for(const page of document.pages)page.textItems=[];
  refreshOrderDocument(document);
  assert.equal(normalizeOrdersDocument(document),null,'Only not-applicable geometry enters the legacy path.');
  const original=freeze(createStore()),before=JSON.stringify(original);
  const actual=await importReports(original,{orders:[new File([textPdfBytes(lines)],'Test legacy Order Listing.pdf',{type:'application/pdf'})]});
  const normalized=normalizeOrdersText(lines.join('\n'));
  assert.deepEqual(actual.facility,normalized.facility);
  assert.deepEqual(actual.orders.map(({key,orderDates,...row})=>{assert.deepEqual(orderDates,{'2026-01-05':null});return row;}),normalized.orders);
  assert.deepEqual(actual.residents,Object.fromEntries(normalized.residents.map(row=>[row.key,{...row,longStay:false,orderListingDates:['2026-01-05'],detailSources:{name:{date:'2026-01-05',family:'orders'}}}])));
  assert.deepEqual(actual.coverage.orders,normalized.coverage.orders);
  assert.equal(JSON.stringify(original),before);
});
