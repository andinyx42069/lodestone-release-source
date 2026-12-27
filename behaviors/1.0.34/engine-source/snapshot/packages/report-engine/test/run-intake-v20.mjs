import assert from 'node:assert/strict';
import {classifyReportContent,prepareBehaviorGeometryDocument,resolveBehaviorGeometry,resolveOrderListingGeometry,parseReportMetadata} from '../dist/index.js';
import {extractBehaviorPdfGeometry,extractOrderListingPdfGeometry} from '../../pdf-reader/dist/index.js';
import {behaviorPdfBytes} from './synthetic-behavior-v1.mjs';
import {orderListingPdfBytes,refreshOrderDocument} from './synthetic-orders-v15.mjs';
import {buildBehaviorIntakeDocument,buildOrderHistoryIntakeDocument,buildPrnIntakeDocument} from './synthetic-intake-v20.mjs';

let positive=0,negative=0,actualPdfReads=0;
for(const [document,family]of [[buildBehaviorIntakeDocument(),'behaviors'],[buildOrderHistoryIntakeDocument(),'orders'],[buildPrnIntakeDocument(),'prn']]){
  assert.equal(classifyReportContent(document.text),family);
  assert.equal(classifyReportContent(document.text,{fileName:'unrelated-name.bin'}),family,'No filename argument is read.');positive++;
}
assert.equal(classifyReportContent('Authored unrelated Test document',{fileName:'order-listing-prn-behavior-monitoring.pdf'}),null);negative++;
assert.equal(classifyReportContent('Resident Name,Order Summary,Order Status,Revision Date\n"Test, Resident 001",Quetiapine 25 mg daily,Active,09/01/2026'),'orders');positive++;
for(const headerOnly of [false,true]){
  const document=buildBehaviorIntakeDocument({headerOnly}),before=structuredClone(document),prepared=prepareBehaviorGeometryDocument(document);
  assert.deepEqual(prepared.metadataPageNumbers,[4]);assert.equal(prepared.diagnostics,undefined);assert.deepEqual(document,before);
  assert.equal(resolveBehaviorGeometry(prepared.document).observations.length,4);positive++;
}
{
  const document=buildBehaviorIntakeDocument({extraFilter:true}),before=structuredClone(document),prepared=prepareBehaviorGeometryDocument(document);
  assert.equal(prepared.document,document);assert.deepEqual(prepared.metadataPageNumbers,[]);assert.deepEqual(document,before);
  assert.deepEqual(prepared.diagnostics,[{code:'behavior-document.filtered-report',severity:'error',pageNumber:4}]);
  assert.ok(!JSON.stringify(prepared.diagnostics).includes('Test Unit'),'Fixed diagnostic does not leak printed filter values.');negative++;
  const extracted=await extractBehaviorPdfGeometry(behaviorPdfBytes(document));actualPdfReads++;
  assert.deepEqual(prepareBehaviorGeometryDocument(extracted).diagnostics,prepared.diagnostics);negative++;
}
for(const mutate of [
  document=>{document.pages[3].textItems.find(item=>item.text==='Page 4 of 4').text='Page 3 of 4';},
  document=>{document.pages[3].textItems.find(item=>item.text==='User: Test User').text='User: Test Other';},
  document=>{document.pages[3].textItems.find(item=>item.text==='Filters').text='Unknown heading';},
]){
  const document=buildBehaviorIntakeDocument({extraFilter:true});mutate(document);
  const prepared=prepareBehaviorGeometryDocument(document);assert.equal(prepared.document,document);assert.equal(prepared.diagnostics,undefined,'Unvalidated pages never invent a source filter diagnosis.');negative++;
}
{
  const extra=buildBehaviorIntakeDocument();extra.pages[3].textItems.find(item=>item.y===125).text='Unit: Test Unit 01';
  assert.equal(prepareBehaviorGeometryDocument(extra).diagnostics?.[0].code,'behavior-document.filtered-report');negative++;
  const invalid=buildBehaviorIntakeDocument();invalid.pages[3].textItems.find(item=>item.y===125).text='January 32, 2026 to January 4, 2026';
  const prepared=prepareBehaviorGeometryDocument(invalid);assert.equal(prepared.diagnostics,undefined);assert.equal(prepared.document,invalid);negative++;
}
for(const [selection,active]of [['All',true],['Active, Discontinued, Completed',true],['Discontinued and Completed',false]]){
  const expected={orderHistoryIncluded:true,orderActiveIncluded:active},metadata=parseReportMetadata('Order Status: '+selection,{family:'orders'});
  assert.deepEqual(metadata,expected);
  const document=buildOrderHistoryIntakeDocument({selection}),before=structuredClone(document),result=resolveOrderListingGeometry(document);
  assert.equal(result.status,'parsed',JSON.stringify(result.diagnostics));assert.deepEqual(document,before);
  assert.equal(result.metadata.orderHistoryIncluded,true);assert.equal(result.metadata.orderActiveIncluded,active);
  assert.deepEqual(result.rows.map(row=>row.orderDate),['01/05/2026','06/02/2026']);
  assert.deepEqual(result.rows.map(row=>row.orderStatus),['Discontinued',active?'Active':'Completed']);positive++;
}
for(const selection of ['Active','Struck out','Unknown value','Active, Unknown value']){
  assert.deepEqual(parseReportMetadata('Order Status: '+selection,{family:'orders'}),{});positive++;
}
assert.deepEqual(parseReportMetadata('Order Status: All\nOrder Status: Active',{family:'orders'}),{},'Conflicting filters never establish history coverage.');negative++;
assert.deepEqual(parseReportMetadata('Order Status: All',{family:'behavior-monitoring'}),{},'Orders metadata never leaks into another family.');positive++;
{
  const document=buildOrderHistoryIntakeDocument({selection:'All',course:'active-only'}),result=resolveOrderListingGeometry(document);
  assert.equal(result.status,'parsed');assert.equal(result.rows.length,1);assert.equal(result.rows[0].orderDate,'06/01/2023');assert.equal(result.metadata.orderHistoryIncluded,true);positive++;
  const ordinary=buildOrderHistoryIntakeDocument({selection:'Active',course:'active-only'}),without=resolveOrderListingGeometry(ordinary);
  assert.equal(without.status,'parsed');assert.equal(without.metadata.orderHistoryIncluded,undefined,'An old Active Order Date alone never invents history coverage.');positive++;
  const extracted=await extractOrderListingPdfGeometry(orderListingPdfBytes(document));actualPdfReads++;
  const actual=resolveOrderListingGeometry(extracted);assert.equal(actual.status,'parsed',JSON.stringify(actual.diagnostics));assert.equal(actual.metadata.orderHistoryIncluded,true);assert.equal(actual.rows[0].orderDate,'06/01/2023');positive++;
}
{
  const document=buildOrderHistoryIntakeDocument({variant:'basic',selection:'Active'}),result=resolveOrderListingGeometry(document);
  assert.equal(result.status,'parsed');assert.ok(result.rows.every(row=>!Object.hasOwn(row,'orderDate')),'Missing Order Date stays a supported report, for caller warning only.');positive++;
}
{
  const document=buildOrderHistoryIntakeDocument({variant:'id-only'}),result=resolveOrderListingGeometry(document);
  assert.equal(result.status,'error');assert.ok(result.diagnostics.some(item=>item.code==='orders-geometry.order-summary-required'));assert.deepEqual(result.rows,[]);assert.deepEqual(result.metadata,{});negative++;
}
{
  const document=buildOrderHistoryIntakeDocument({selection:'Struck out',course:'active-only'});
  document.pages[0].textItems.find(item=>item.x===524&&item.y>140).text='Struck out';refreshOrderDocument(document);
  const result=resolveOrderListingGeometry(document);assert.equal(result.status,'parsed');assert.equal(result.rows[0].orderStatus,'Struck out');assert.equal(result.metadata.orderHistoryIncluded,undefined);positive++;
}
console.log(JSON.stringify({runner:'intake-v20',positive,negative,actualPdfReads,syntheticOnly:true}));
