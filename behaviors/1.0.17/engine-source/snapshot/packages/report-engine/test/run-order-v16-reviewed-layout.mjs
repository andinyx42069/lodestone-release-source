import assert from 'node:assert/strict';
import { resolveOrderListingGeometry } from '../dist/index.js';
import { buildOrderListingGeometryDocument as fixture, refreshOrderDocument, addOrderText } from './synthetic-orders-v15.mjs';

let positive = 0, negative = 0;
function resolve(document) {
  refreshOrderDocument(document);
  for (const page of document.pages) page.orderDrawingText = {
    status: 'parsed', diagnostics: [],
    items: structuredClone(page.textItems).map(item => ({ ...item, id: 'reviewed-' + item.id })),
  };
  const before = structuredClone(document), result = resolveOrderListingGeometry(document);
  assert.deepEqual(document, before, 'Authored input remains immutable.');
  return result;
}
function parsed(document) {
  const result = resolve(document);
  assert.equal(result.status, 'parsed', JSON.stringify(result.diagnostics));
  assert.deepEqual(result.diagnostics, []);
  const expected = document.pages.flatMap(page => {
    const bottom = page.textItems.find(item => item.text === 'Name').y + 2;
    return page.orderDrawingText.items.filter(item => item.text.trim() && item.y > bottom && item.y < 580).map(item => item.id);
  });
  const actual = result.rows.flatMap(row => Object.values(row.source.cells).flat());
  assert.equal(new Set(actual).size, actual.length, 'Each whole command has one cell owner.');
  assert.deepEqual([...actual].sort(), expected.sort(), 'The complete body is retained.');
  positive++; return result;
}
function rejected(document) {
  const result = resolve(document);
  assert.equal(result.status, 'error');
  assert.deepEqual(result.rows, []); assert.deepEqual(result.metadata, {});
  negative++;
}
function move(item, x, y) {
  item.x = x; item.y = y; item.transform[4] = x; item.transform[5] = y;
}
function richFence() {
  const document = fixture({ variant: 'with-id', rowsPerPage: 1 }), page = document.pages[0];
  const first = page.textItems.find(item => item.text === 'Risperidone 0.25 mg tablet');
  const last = page.textItems.find(item => item.text === 'twice per day. Active Pharmacy are source words.');
  move(first, 214, 170); move(last, 100, 179.2);
  page.textItems.splice(page.textItems.indexOf(last), 1);
  page.textItems.splice(page.textItems.indexOf(first), 0, last);
  const key = page.textItems.find(item => item.text === '(00TEST-001.A)');
  page.textItems.splice(page.textItems.indexOf(key), 1);
  page.textItems.splice(page.textItems.findIndex(item => item.text === 'N') + 1, 0, key);
  return document;
}

{
  const document = fixture({ variant: 'with-id' }), page = document.pages[0];
  const summary = page.textItems.find(item => item.text === 'Risperidone 0.25 mg tablet');
  const rest = page.textItems.find(item => item.text === 'twice per day. Active Pharmacy are source words.');
  summary.text = 'Test'; summary.width = 15; move(summary, 100, summary.y); move(rest, rest.x, summary.y);
  page.textItems.splice(page.textItems.indexOf(summary), 1);
  page.textItems.splice(page.textItems.findIndex(item => item.text === '(00TEST-001.A)'), 0, summary);
  const result = parsed(document);
  assert.equal(result.rows[0].residentName, 'Test, Resident 001');
  assert.equal(result.rows[0].residentKey, '00TEST-001.A');
  assert.equal(result.rows[0].orderSummary, 'Test twice per day. Active Pharmacy are source words.');
  assert.ok(result.rows[0].source.cells.orderSummary.includes('reviewed-' + summary.id));
  assert.ok(!result.rows[0].source.cells.residentName.includes('reviewed-' + summary.id));
}
for (const keepId of [false, true]) {
  const document = fixture({ variant: 'with-id' }), page = document.pages[0];
  const first = page.textItems.find(item => item.text === 'TEST-O-001').y;
  page.textItems = page.textItems.filter(item => !(item.y >= first + 48 && item.y < first + 88 &&
    (item.x === 20 || item.x >= 400 && (!keepId || item.x !== 400))));
  rejected(document);
}
{
  const result = parsed(richFence());
  assert.equal(result.rows.length, 1);
  assert.equal(result.rows[0].residentName, 'Test, Resident 001');
  assert.equal(result.rows[0].residentKey, '00TEST-001.A');
  assert.equal(result.rows[0].orderId, 'TEST-O-001');
  assert.equal(result.rows[0].orderStatus, 'Active');
  assert.equal(result.rows[0].revisionDate, '03/04/2027');
  assert.equal(result.rows[0].orderSummary, 'Risperidone 0.25 mg tablet twice per day. Active Pharmacy are source words.');
}
{
  const document = richFence();
  document.pages[0].textItems = document.pages[0].textItems.filter(item => item.text !== '(00TEST-001.A)');
  rejected(document);
}
{
  const document = richFence(), name = document.pages[0].textItems.find(item => item.text === 'Test, Resident 001');
  move(name, 25, name.y); rejected(document);
}
for (const [text, x] of [['TEST-INCOMPLETE', 400], ['Active', 524]]) {
  const document = richFence();
  addOrderText(document.pages[0], text, x, 189, { width: 45 });
  rejected(document);
}
{
  const document = richFence(), page = document.pages[0];
  const first = page.textItems.find(item => item.text === 'Risperidone 0.25 mg tablet');
  const last = page.textItems.find(item => item.text === 'twice per day. Active Pharmacy are source words.');
  move(last, 210, first.y); rejected(document);
}
for (const sameCoordinates of [false, true]) {
  const document = fixture({ variant: 'with-id', pageCount: 2 });
  const oldPage = document.pages[0], newPage = document.pages[1];
  const oldLast = oldPage.textItems.find(item => item.text === 'every 6 hours PRN');
  if (!sameCoordinates) move(oldLast, oldLast.x, 500);
  const prefixY = sameCoordinates ? oldLast.y : 124;
  if (sameCoordinates) {
    for (const item of newPage.textItems.filter(item => item.y > 120 && item.y < 580)) move(item, item.x, item.y + 100);
    for (const segment of newPage.segments) { segment.y1 += 100; segment.y2 += 100; }
  }
  const index = newPage.textItems.findIndex(item => item.text === 'Test, Resident 003');
  const added = addOrderText(newPage, 'Test continuation.', sameCoordinates ? oldLast.x : 100, prefixY);
  newPage.textItems.pop(); newPage.textItems.splice(index, 0, added);
  const result = parsed(document);
  assert.equal(result.rows[1].orderSummary, 'Lorazepam 0.5 mg every 6 hours PRN Test continuation.');
  assert.deepEqual(result.rows[1].source.cells.orderSummary.slice(-1), ['reviewed-' + added.id]);
}
{
  const document = fixture({ variant: 'with-id', pageCount: 2 }), page = document.pages[1];
  const index = page.textItems.findIndex(item => item.text === 'Test, Resident 003');
  const added = addOrderText(page, 'Active', 524, 124, { width: 20 });
  page.textItems.pop(); page.textItems.splice(index, 0, added); rejected(document);
}

process.stdout.write(JSON.stringify({ runner: 'order-v16-reviewed-layout', positive, negative }) + '\n');
