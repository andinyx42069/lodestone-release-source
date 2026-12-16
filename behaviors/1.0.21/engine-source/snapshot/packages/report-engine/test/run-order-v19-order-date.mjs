import assert from 'node:assert/strict';
import {parseOrderListingStrict,parseOrderListingRows,resolveOrderListingGeometry} from '../dist/index.js';
import {extractOrderListingPdfGeometry} from '../../pdf-reader/dist/index.js';
import {orderListingPdfBytes,refreshOrderDocument} from './synthetic-orders-v15.mjs';
import {orderDateDocument,restartOrderDocuments} from './synthetic-orders-v19.mjs';

let parsed=0,pdfReads=0,rejected=0;
const assertClock=row=>{
  assert.equal(row.orderDate,'11/01/2026');
  assert.equal(row.revisionDate,'11/25/2026');
  assert.equal(row.medicationKey,'lorazepam');
  assert.equal(row.isPrn,true);parsed++;
};
for(const drawing of [false,true]){
  const document=orderDateDocument({drawing}),before=structuredClone(document);
  const result=resolveOrderListingGeometry(document);
  assert.equal(result.status,'parsed',JSON.stringify(result.diagnostics));
  assert.deepEqual(document,before,'Order Date projection does not mutate input.');
  assertClock(result.rows[0]);
  assert.equal(result.rows[0].source.cells.orderDate.length,1);
  const owner=result.rows[0].source.cells.orderDate[0];
  const source=drawing?document.pages[0].orderDrawingText.items:document.pages[0].textItems;
  assert.equal(source.find(item=>item.id===owner).text,'11/01/2026','Order Date comes only from its owned printed column.');
  const basic=resolveOrderListingGeometry(orderDateDocument({withOrderDate:false,drawing}));
  assert.equal(basic.status,'parsed');assert.equal(basic.rows[0].revisionDate,'11/25/2026');
  assert.equal(Object.hasOwn(basic.rows[0],'orderDate'),false,'Absent Order Date stays absent.');parsed++;
}
for(const withOrderDate of [false,true]){
  const document=orderDateDocument({withOrderDate}),bytes=orderListingPdfBytes(document);
  const result=resolveOrderListingGeometry(await extractOrderListingPdfGeometry(bytes));pdfReads++;
  assert.equal(result.status,'parsed',JSON.stringify(result.diagnostics));
  if(withOrderDate)assertClock(result.rows[0]);
  else{assert.equal(Object.hasOwn(result.rows[0],'orderDate'),false);assert.equal(result.rows[0].revisionDate,'11/25/2026');parsed++;}
}
const csv=(printed=true)=>'Resident Name,Resident Number,Order Summary,Order Category,Order Status,'+(printed?'Order Date,':'')+'Revision Date\n'+
  '"Test, Resident 001",TEST-001,Lorazepam 0.5 mg every 6 hours PRN,Pharmacy,Active,'+(printed?'11/01/2026,':'')+'11/25/2026';
for(const parser of [parseOrderListingStrict,parseOrderListingRows]){
  assertClock(parser(csv())[0]);
  const row=parser(csv(false))[0];assert.equal(row.revisionDate,'11/25/2026');assert.equal(Object.hasOwn(row,'orderDate'),false);parsed++;
}
for(const drawing of [false,true]){
  const document=orderDateDocument({orderDate:'02/30/2026',drawing});refreshOrderDocument(document);
  const result=resolveOrderListingGeometry(document);
  assert.equal(result.status,'error');assert.deepEqual(result.rows,[]);assert.deepEqual(result.metadata,{});rejected++;
}
const snapshots=restartOrderDocuments().map(document=>resolveOrderListingGeometry(document));
assert.ok(snapshots.every(result=>result.status==='parsed'));
assert.deepEqual(snapshots.map(result=>result.metadata.runDate),['2026-01-15','2026-04-15','2026-12-10']);
assert.deepEqual(snapshots.map(result=>result.rows[0].residentKey),['00TEST-001.A','00TEST-001.A','00TEST-001.A']);
assert.deepEqual(snapshots.map(result=>result.rows[0].medicationKey),['quetiapine','acetaminophen','quetiapine']);
assert.deepEqual(snapshots.map(result=>result.rows[0].orderDate),['01/01/2026','01/01/2026','09/01/2026'],'Restart order keeps its own printed Order Date; the engine does not merge courses.');parsed+=3;
console.log(JSON.stringify({runner:'order-v19-order-date',parsed,pdfReads,rejected,syntheticOnly:true}));
