import assert from 'node:assert/strict';
import { pathToFileURL } from 'node:url';
import { resolveOrderListingGeometry } from '../dist/index.js';
import { buildOrderListingGeometryDocument as fixture, orderListingPdfBytes, addOrderText } from './synthetic-orders-v15.mjs';

const readerUrl = process.env.BEHAVIORS_PDF_READER ? pathToFileURL(process.env.BEHAVIORS_PDF_READER).href : new URL('../../pdf-reader/dist/index.js', import.meta.url).href;
const { extractBehaviorPdfGeometry } = await import(readerUrl);
let actualPdfReads = 0, positive = 0, negative = 0;
const metadata = { facility: 'Test Facility 01', facilityId: 'TEST-CODE-01', facilityCode: 'T01', runDate: '2027-03-05', coverage: { from: '2027-03-05', to: '2027-03-05' } };
const known = [
  { residentName: 'Test, Resident 001', residentKey: '00TEST-001.A', orderSummary: 'Risperidone 0.25 mg tablet twice per day. Active Pharmacy are source words.', orderCategory: 'Pharmacy', orderStatus: 'Active', revisionDate: '03/04/2027', supplyLastOrderDate: '', supplyReorder: 'N', rowIndex: 1, medicationName: 'Risperidone', medicationKey: 'risperidone', psychotropicClass: 'antipsychotic', strength: '0.25 mg', frequency: 'twice per day', isPrn: false },
  { residentName: 'Test, Resident 002', residentKey: '00test-001.a', orderSummary: 'Lorazepam 0.5 mg every 6 hours PRN', orderCategory: 'Pharmacy', orderStatus: 'On hold', revisionDate: '03/05/2027 08:00', supplyLastOrderDate: '03/01/2027', supplyReorder: 'N', rowIndex: 2, medicationName: 'Lorazepam', medicationKey: 'lorazepam', psychotropicClass: 'antianxiety', strength: '0.5 mg', frequency: 'every 6 hours', isPrn: true },
];
const plain = rows => rows.map(({ source, ...row }) => row);
async function read(document) {
  const before = structuredClone(document), bytes = orderListingPdfBytes(document);
  if (document.pages[0].rotation === 90) {
    assert.ok(Buffer.from(bytes).includes(Buffer.from('/MediaBox [0 0 612 792] /Rotate 90')), 'Real raw portrait media box and quarter-turn, not a geometry-only mock.');
  }
  const geometry = await extractBehaviorPdfGeometry(bytes); actualPdfReads++;
  assert.deepEqual(document, before, 'PDF writer preserves source geometry');
  for (const page of geometry.pages) {
    assert.equal(page.width, 792); assert.equal(page.height, 612);
    assert.equal(page.rotation, document.pages[0].rotation);
  }
  const original = structuredClone(geometry), result = resolveOrderListingGeometry(geometry);
  assert.deepEqual(geometry, original, 'Resolver preserves actual PDF extraction');
  return { geometry, result };
}
for (const variant of ['basic', 'with-id', 'with-order-date']) for (const rotation of [0, 90]) {
  const document = fixture({ variant, rotation });
  // The actual printed source metadata uses a whole named-month Date; this
  // Test value is authored and independently expected to be March 5, 2027.
  document.pages[0].textItems.find(item => /^Date:/.test(item.text)).text = 'Date: March 5, 2027';
  const { geometry, result } = await read(document);
  assert.equal(result.status, 'parsed', JSON.stringify(result.diagnostics));
  assert.deepEqual(result.metadata, metadata);
  const expected = structuredClone(known);
  if (variant !== 'basic') expected.forEach((row, index) => { row.orderId = ['TEST-O-001', 'TEST-O-002'][index]; });
  if (variant === 'with-order-date') { expected[1].supplyLastOrderDate = ''; expected.forEach(row => { row.orderDate = '03/01/2027'; }); }
  assert.deepEqual(plain(result.rows), expected, 'Independent hardcoded canonical answer');
  const ownIds = result.rows.flatMap(row => Object.values(row.source.cells).flat());
  const start = geometry.pages[0].textItems.find(item => item.text === 'Name').y + 2;
  const bodyIds = geometry.pages[0].textItems.filter(item => item.text.trim() && item.y > start && item.y < 580).map(item => item.id);
  assert.equal(new Set(ownIds).size, ownIds.length); assert.deepEqual([...ownIds].sort(), bodyIds.sort());
  assert.ok(geometry.pages[0].segments.some(segment => segment.stroked === false), 'Actual reader retains filled shading edges');
  positive++;
}
for (const variant of ['basic', 'with-id', 'with-order-date']) {
  const { result } = await read(fixture({ variant, pageCount: 2, rowsPerPage: 3 }));
  assert.equal(result.status, 'parsed', JSON.stringify(result.diagnostics)); assert.equal(result.rows.length, 6);
  assert.deepEqual(result.rows.map(row => row.rowIndex), [1, 2, 3, 4, 5, 6]);
  assert.deepEqual(result.rows.map(row => row.source.pageNumber), [1, 1, 1, 2, 2, 2]); positive++;
}
const mutants = [
  ['ID-only explicit nonactionable export', fixture({ variant: 'id-only' }), 'order-summary-required'],
  ['ID-only repeated pages', fixture({ variant: 'id-only', pageCount: 2 }), 'order-summary-required'],
  ['own Summary missing', (() => { const d = fixture(); d.pages[0].textItems = d.pages[0].textItems.filter(item => !(item.x === 214 && item.y > 140 && item.y < 188)); return d; })(), 'incomplete-row'],
  ['unknown header', (() => { const d = fixture(); addOrderText(d.pages[0], 'Test unknown header', 150, 65); return d; })(), 'unowned-header'],
  ['ambiguous printed Date interval', (() => { const d = fixture(); d.pages[0].textItems.find(item => /^Date:/.test(item.text)).text = 'Date: March 5, 2027 - March 10, 2027'; return d; })(), 'metadata-unresolved'],
  ['source column interleaving', (() => { const d = fixture(), p = d.pages[0], a = p.textItems.findIndex(item => item.x === 214 && item.y > 140), b = p.textItems.findIndex(item => item.x === 462 && item.y > 140); [p.textItems[a], p.textItems[b]] = [p.textItems[b], p.textItems[a]]; return d; })(), 'cell-serialization-conflict'],
  ['physical page footer disagreement', (() => { const d = fixture({ pageCount: 2 }); d.pages[1].textItems.find(item => /^Page /.test(item.text)).text = 'Page 1 of 2'; return d; })(), 'page-marker-conflict'],
];
for (const [label, document, code] of mutants) {
  const { result } = await read(document);
  assert.equal(result.status, 'error', label); assert.deepEqual(result.rows, [], label); assert.deepEqual(result.metadata, {}, label);
  assert.ok(result.diagnostics.some(item => item.code === 'orders-geometry.' + code), label + JSON.stringify(result.diagnostics)); negative++;
}
console.log(JSON.stringify({ suite: 'order-v15-pdf', passed: true, positive, negative, actualPdfReads }));
