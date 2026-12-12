import assert from 'node:assert/strict';
import { resolveOrderListingGeometry } from '../dist/index.js';
import { buildOrderListingGeometryDocument as fixture, refreshOrderDocument } from './synthetic-orders-v15.mjs';

let positive = 0, negative = 0;
function parsed(document) {
  refreshOrderDocument(document);
  const before = structuredClone(document), result = resolveOrderListingGeometry(document);
  assert.equal(result.status, 'parsed', JSON.stringify(result.diagnostics));
  assert.deepEqual(document, before, 'Input is immutable.');
  assert.deepEqual(result.diagnostics, []);
  positive++;
  return result;
}
function rejected(document) {
  refreshOrderDocument(document);
  const before = structuredClone(document), result = resolveOrderListingGeometry(document);
  assert.equal(result.status, 'error');
  assert.deepEqual(result.rows, [], 'No partial rows.');
  assert.deepEqual(result.metadata, {}, 'No partial building identity.');
  assert.deepEqual(document, before);
  negative++;
}

{
  const result = parsed(fixture());
  assert.equal(result.metadata.facilityId, 'TEST-CODE-01');
  assert.equal(result.metadata.facilityCode, 'T01', 'Printed Code remains distinct from Facility #.');
  assert.ok(result.rows.every(row => !Object.hasOwn(row, 'orderId')), 'Basic export has no invented Order ID.');
}
for (const variant of ['with-id', 'with-order-date']) {
  const document = fixture({ variant });
  const id = document.pages[0].textItems.find(item => item.text === 'TEST-O-001');
  id.text = '000Test.order-01a';
  const result = parsed(document);
  assert.equal(result.rows[0].orderId, '000Test.order-01a', 'Opaque case/punctuation/leading zeroes are preserved.');
  assert.equal(result.rows[1].orderId, 'TEST-O-002');
  assert.ok(result.rows.every(row => row.source.cells.orderId.length > 0), 'Every emitted identifier has its own source cell.');
}
{
  const document = fixture({ variant: 'with-id' }), page = document.pages[0];
  const index = page.textItems.findIndex(item => item.text === 'TEST-O-001');
  const first = page.textItems[index]; first.text = '000Test.'; first.width = 28;
  const next = { ...structuredClone(first), id: first.id + '-wrapped', text: 'order-01a', width: 34, y: first.y + 9.2 };
  next.transform[5] = next.y; page.textItems.splice(index + 1, 0, next);
  const result = parsed(document);
  assert.equal(result.rows[0].orderId, '000Test.order-01a', 'An inferred display line separator does not become ID whitespace.');
  assert.equal(result.rows[0].source.cells.orderId.length, 2);
}
{
  const document = fixture(), page = document.pages[0];
  const index = page.textItems.findIndex(item => item.text === '(00TEST-001.A)');
  const first = page.textItems[index]; first.text = '(00Test.Res'; first.width = 40;
  const next = { ...structuredClone(first), id: first.id + '-wrapped', text: '-01)', width: 16, y: first.y + 9.2 };
  next.transform[5] = next.y; page.textItems.splice(index + 1, 0, next);
  const result = parsed(document);
  assert.equal(result.rows[0].residentKey, '00Test.Res-01', 'Opaque resident key is reconstructed from source characters.');
  assert.equal(result.rows[0].residentName, 'Test, Resident 001');
}
{
  const document = fixture();
  document.pages[0].textItems.find(item => item.text === '(00TEST-001.A)').text = '(00TEST 001.A)';
  rejected(document);
}
{
  const document = fixture({ pageCount: 2 });
  for (const page of document.pages) page.textItems = page.textItems.filter(item => !/^Facility Code:/.test(item.text));
  const result = parsed(document);
  assert.equal(result.metadata.facilityId, 'TEST-CODE-01');
  assert.ok(!Object.hasOwn(result.metadata, 'facilityCode'), 'A missing Code is not synthesized from the number.');
}
for (const value of ['TEST TWO', 'TEST\tTWO', 'TEST\nTWO']) {
  const document = fixture({ variant: 'with-id' });
  document.pages[0].textItems.find(item => item.text === 'TEST-O-001').text = value;
  rejected(document);
}
{
  const document = fixture({ variant: 'with-id' });
  document.pages[0].textItems = document.pages[0].textItems.filter(item => item.text !== 'TEST-O-001');
  const result = parsed(document);
  assert.ok(!Object.hasOwn(result.rows[0], 'orderId'), 'An explicitly empty owned ID cell remains absent.');
  assert.deepEqual(result.rows[0].source.cells.orderId, []);
}
for (const prefix of ['Facility #:', 'Facility Code:']) {
  const document = fixture({ pageCount: 2 });
  document.pages[1].textItems.find(item => item.text.startsWith(prefix)).text = prefix + ' DIFFERENT-TEST';
  rejected(document);
}
{
  const document = fixture({ variant: 'with-id' }), page = document.pages[0];
  // Separate explicit source orders remain separate, even if downstream
  // applications could otherwise consider their clinical description alike.
  const first = page.textItems.filter(item => item.y > 126 && item.y < 174);
  const second = page.textItems.filter(item => item.y > 174 && item.y < 222);
  for (const item of second) {
    const source = first.find(candidate => candidate.x === item.x && Math.abs(candidate.y + 48 - item.y) < 0.01);
    if (source && !['TEST-O-002', 'On hold'].includes(item.text)) item.text = source.text;
  }
  const result = parsed(document);
  assert.equal(result.rows.length, 2);
  assert.deepEqual(result.rows.map(row => row.orderId), ['TEST-O-001', 'TEST-O-002']);
  assert.deepEqual(result.rows.map(row => row.orderStatus), ['Active', 'On hold']);
}

process.stdout.write(JSON.stringify({ runner: 'order-v16-source-identity', positive, negative }) + '\n');
