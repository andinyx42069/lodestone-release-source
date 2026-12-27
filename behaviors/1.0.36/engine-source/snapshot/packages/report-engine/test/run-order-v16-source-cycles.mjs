import assert from 'node:assert/strict';
import { resolveOrderListingGeometry } from '../dist/index.js';
import { buildOrderListingGeometryDocument as fixture, refreshOrderDocument, addOrderText } from './synthetic-orders-v15.mjs';

let positive = 0, negative = 0;
const copy = value => structuredClone(value);
function drawing(document) {
  refreshOrderDocument(document);
  for (const page of document.pages) page.orderDrawingText = { status: 'parsed', diagnostics: [], items: page.textItems.map(item => ({ ...copy(item), id: 'drawing-' + item.id })) };
  return document;
}
function source(document) { return document.pages[0].textItems; }
function firstCell(document, x) {
  const page = document.pages[0], first = page.textItems.find(item => item.text === 'TEST-O-001').y;
  return page.textItems.filter(item => item.x === x && item.y >= first && item.y < first + 40);
}
function run(document, expected) {
  drawing(document);
  const before = copy(document), result = resolveOrderListingGeometry(document);
  assert.deepEqual(document, before, 'No source mutation.');
  if (!expected) {
    assert.equal(result.status, 'error', 'Unsafe cycle must fail atomically.');
    assert.deepEqual(result.rows, []); assert.deepEqual(result.metadata, {});
    assert.ok(result.diagnostics.length); negative++; return result;
  }
  assert.equal(result.status, 'parsed', JSON.stringify(result.diagnostics));
  assert.deepEqual(result.diagnostics, []);
  const all = document.pages.flatMap(page => {
    const bottom = page.textItems.find(item => item.text === 'Name').y + 2;
    return page.orderDrawingText.items.filter(item => item.text.trim() && item.y > bottom && item.y < 580).map(item => item.id);
  });
  const own = result.rows.flatMap(row => Object.values(row.source.cells).flat());
  assert.equal(new Set(own).size, own.length, 'Every drawing command is owned once.');
  assert.deepEqual([...own].sort(), all.sort(), 'Complete whole-document source ledger.');
  positive++; return result;
}

for (const variant of ['with-id', 'with-order-date']) run(fixture({ variant, pageCount: 2 }), true);
{
  const document = fixture({ variant: 'with-id' }), page = document.pages[0], resident = firstCell(document, 20);
  const ids = new Set(resident.map(item => item.id)); page.textItems = page.textItems.filter(item => !ids.has(item.id));
  const beforeSecond = page.textItems.findIndex(item => item.text === 'Test, Resident 002');
  page.textItems.splice(beforeSecond, 0, ...resident);
  const result = run(document, true);
  assert.equal(result.rows[0].residentName, 'Test, Resident 001', 'Physical identity ownership does not depend on another cell being emitted first.');
  assert.equal(result.rows[0].residentKey, '00TEST-001.A');
}
for (const line of [0, 1]) {
  const document = fixture({ variant: 'with-id' }), summary = firstCell(document, 214), expected = summary.map(item => item.text).join(' ');
  summary[line].x = 100; summary[line].transform[4] = 100;
  const result = run(document, true);
  assert.equal(result.rows[0].residentName, 'Test, Resident 001');
  assert.equal(result.rows[0].residentKey, '00TEST-001.A');
  assert.equal(result.rows[0].orderSummary, expected, 'Interior paragraph outdent is retained as whole Summary commands.');
}
{
  const document = fixture({ variant: 'with-id' }), summary = firstCell(document, 214)[1];
  summary.x = 20; summary.transform[4] = 20;
  run(document, false); // Unknown ink on the true Resident origin cannot be hidden as Summary.
}
{
  const document = fixture({ variant: 'with-id', rowsPerPage: 3 }), page = document.pages[0], firstY = firstCell(document, 400)[0].y;
  page.textItems = page.textItems.filter(item => !(item.x === 20 && item.y >= firstY + 40 && item.y < 580));
  const wrapped = page.textItems.find(item => item.text === 'TEST-O-002');
  wrapped.text = '000Test.Order.'; wrapped.width = 50;
  const rest = { ...copy(wrapped), id: wrapped.id + '-tail', text: '002', width: 12, y: wrapped.y + 9.2 };
  rest.transform[5] = rest.y; page.textItems.splice(page.textItems.indexOf(wrapped) + 1, 0, rest);
  const result = run(document, true);
  assert.deepEqual(result.rows.map(row => row.residentKey), ['00TEST-001.A', '00TEST-001.A', '00TEST-001.A']);
  assert.deepEqual(result.rows.map(row => row.orderId), ['TEST-O-001', '000Test.Order.002', 'TEST-O-003']);
  assert.deepEqual(result.rows.map(row => row.orderStatus), ['Active', 'On hold', 'Active']);
  assert.equal(result.rows[1].source.cells.residentName.length, 0);
  assert.deepEqual(result.rows[1].source.residentAnchor, result.rows[0].source.residentAnchor);
  assert.deepEqual(result.rows[2].source.residentAnchor.itemIds, result.rows[0].source.cells.residentName);
}
{
  const document = fixture({ variant: 'with-id', pageCount: 2 }), page = document.pages[1];
  page.textItems = page.textItems.filter(item => !(item.x === 20 && item.y > 120 && item.y < 580));
  const result = run(document, true);
  assert.deepEqual(result.rows.slice(2).map(row => row.residentKey), ['00test-001.a', '00test-001.a']);
  assert.ok(result.rows.slice(2).every(row => row.source.cells.residentName.length === 0 && row.source.residentAnchor.pageNumber === 1));
  assert.deepEqual(result.rows[2].source.residentAnchor.itemIds, result.rows[1].source.cells.residentName);
}
{
  const document = fixture({ variant: 'with-id' }), page = document.pages[0];
  page.textItems = page.textItems.filter(item => !(item.x === 20 && item.y > 120 && item.y < 580));
  const result = run(document, false);
  assert.ok(result.diagnostics.some(item => item.code === 'orders-geometry.source-track-orphan'));
}
{
  const document = fixture({ variant: 'with-id' }), second = firstCell(document, 214)[1], expected = firstCell(document, 214).map(item => item.text).join(' ');
  second.x = 470; second.transform[4] = second.x;
  const result = run(document, true);
  assert.equal(result.rows[0].orderSummary, expected, 'Indented whole drawing command remains in its source Summary interval.');
  assert.equal(result.rows[0].orderCategory, 'Pharmacy');
}
{
  const document = fixture({ variant: 'with-id' }), page = document.pages[0], first = firstCell(document, 400)[0];
  first.text = '000Test.'; first.width = 28;
  const second = { ...copy(first), id: first.id + '-part2', text: 'order-01a', width: 34, y: first.y + 9.2 };
  second.transform[5] = second.y; page.textItems.splice(page.textItems.indexOf(first) + 1, 0, second);
  const result = run(document, true);
  assert.equal(result.rows[0].orderId, '000Test.order-01a', 'The ID source track closes across both wrapped commands.');
  assert.equal(result.rows[0].source.cells.orderId.length, 2);
}
{
  const document = fixture({ variant: 'with-id' });
  const shifted = [400, 462, 524, 586, 710].flatMap(x => firstCell(document, x));
  for (const item of shifted) { item.y += 4.6; item.transform[5] = item.y; }
  run(document, true); // Two-line Name/Summary and single-line fields share the same source center.
}
{
  const document = fixture({ variant: 'with-id' });
  const ids = new Set(firstCell(document, 400).map(item => item.id));
  document.pages[0].textItems = source(document).filter(item => !ids.has(item.id));
  const result = run(document, true);
  assert.ok(!Object.hasOwn(result.rows[0], 'orderId'));
}
{
  const document = fixture({ variant: 'with-id', pageCount: 2 }), page = document.pages[1];
  const first = page.textItems.findIndex(item => item.text === 'Test, Resident 003');
  const added = addOrderText(page, 'Test continuation.', 214, 124);
  page.textItems.pop(); page.textItems.splice(first, 0, added);
  const result = run(document, true);
  assert.equal(result.rows[1].orderSummary, 'Lorazepam 0.5 mg every 6 hours PRN Test continuation.');
  assert.equal(result.rows[1].source.cells.orderSummary.length, 3);
}

for (const value of ['TEST TWO', 'TEST\tTWO']) {
  const document = fixture({ variant: 'with-id' }); firstCell(document, 400)[0].text = value; run(document, false);
}
{
  const document = fixture({ variant: 'with-id' }), page = document.pages[0], item = firstCell(document, 214)[1];
  item.x = 470; item.transform[4] = item.x;
  page.textItems.splice(page.textItems.indexOf(item), 1);
  const status = firstCell(document, 524)[0]; page.textItems.splice(page.textItems.indexOf(status) + 1, 0, item);
  const result = run(document, true); // Independent own scalar tracks allow another cell's source command between them.
  assert.equal(result.rows[0].orderSummary, 'Risperidone 0.25 mg tablet twice per day. Active Pharmacy are source words.');
}
{
  const document = fixture({ variant: 'with-id' }), item = firstCell(document, 214)[1];
  item.x = 400; item.transform[4] = item.x;
  run(document, true); // Its full width excludes it from the bounded ID field even at the same origin.
}
{
  const document = fixture({ variant: 'with-id' }), item = firstCell(document, 214)[1];
  item.x = 400; item.transform[4] = item.x; item.text = 'Test-note'; item.width = 34;
  run(document, false); // A bounded ID-like command on the own origin track has ambiguous source ordering.
}
{
  const document = fixture({ variant: 'with-id' }), page = document.pages[0], first = firstCell(document, 400)[0];
  first.text = 'TEST-'; first.width = 20;
  const second = { ...copy(first), id: first.id + '-different-track', text: 'ORDER', width: 20, x: first.x + 8, y: first.y + 9.2 };
  second.transform[4] = second.x; second.transform[5] = second.y;
  page.textItems.splice(page.textItems.indexOf(first) + 1, 0, second); run(document, false);
}
for (const compact of [false, true]) {
  const document = fixture({ variant: 'with-id' }), page = document.pages[0], y = firstCell(document, 400)[0].y;
  const remove = new Set([400, 462, 524, 586, 648, 710].flatMap(x => firstCell(document, x)).map(item => item.id));
  for (const item of page.textItems.filter(item => item.x === 20 && item.y >= y + 48 && item.y < y + 88)) remove.add(item.id);
  page.textItems = page.textItems.filter(item => !remove.has(item.id));
  if (compact) for (const item of page.textItems.filter(item => item.y >= y + 48 && item.y < y + 88)) { item.y -= 30; item.transform[5] = item.y; }
  run(document, false); // Complementary missing fields cannot join two orders.
}
{
  const document = fixture({ variant: 'with-id', pageCount: 2 });
  document.pages[1].textItems.find(item => item.text === 'TEST-O-003').text = 'TEST WRONG ID'; run(document, false);
}
{
  const document = fixture({ variant: 'with-id', pageCount: 2 }), page = document.pages[1];
  const first = page.textItems.findIndex(item => item.text === 'Test, Resident 003');
  const added = addOrderText(page, 'Discontinued', 524, 124);
  page.textItems.pop(); page.textItems.splice(first, 0, added); run(document, false);
}
for (const withCore of [false, true]) {
  const document = fixture({ variant: 'with-id', pageCount: 2 }), page = document.pages[1];
  const first = page.textItems.findIndex(item => item.text === 'Test, Resident 003');
  const additions = [];
  for (const [text, x, y] of [['Test continuation.', 214, 124], ['TEST-INCOMPLETE', 400, 131.5], ...(withCore ? [['Pharmacy', 462, 131.5], ['Active', 524, 131.5]] : [])]) {
    const item = addOrderText(page, text, x, y); page.textItems.pop(); additions.push(item);
  }
  page.textItems.splice(first, 0, ...additions);
  run(document, false); // A Summary prefix must not swallow a later incomplete new order or ID.
}
{
  const document = fixture({ variant: 'id-only' });
  const result = run(document, false);
  assert.ok(result.diagnostics.some(diagnostic => diagnostic.code === 'orders-geometry.order-summary-required'));
}

process.stdout.write(JSON.stringify({ runner: 'order-v16-source-cycles', positive, negative }) + '\n');
