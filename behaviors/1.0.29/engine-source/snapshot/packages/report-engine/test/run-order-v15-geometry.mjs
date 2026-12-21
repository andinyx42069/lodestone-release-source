import assert from 'node:assert/strict';
import { resolveOrderListingGeometry } from '../dist/index.js';
import { buildOrderListingGeometryDocument as fixture, addOrderText, refreshOrderDocument } from './synthetic-orders-v15.mjs';

let positive = 0, negative = 0;
const metadata = { facility: 'Test Facility 01', facilityId: 'TEST-CODE-01', facilityCode: 'T01', runDate: '2027-03-05', coverage: { from: '2027-03-05', to: '2027-03-05' } };
export const expectedOrders = [
  { residentName: 'Test, Resident 001', residentKey: '00TEST-001.A', orderSummary: 'Risperidone 0.25 mg tablet twice per day. Active Pharmacy are source words.', orderCategory: 'Pharmacy', orderStatus: 'Active', revisionDate: '03/04/2027', supplyLastOrderDate: '', supplyReorder: 'N', rowIndex: 1, medicationName: 'Risperidone', medicationKey: 'risperidone', psychotropicClass: 'antipsychotic', strength: '0.25 mg', frequency: 'twice per day', isPrn: false },
  { residentName: 'Test, Resident 002', residentKey: '00test-001.a', orderSummary: 'Lorazepam 0.5 mg every 6 hours PRN', orderCategory: 'Pharmacy', orderStatus: 'On hold', revisionDate: '03/05/2027 08:00', supplyLastOrderDate: '03/01/2027', supplyReorder: 'N', rowIndex: 2, medicationName: 'Lorazepam', medicationKey: 'lorazepam', psychotropicClass: 'antianxiety', strength: '0.5 mg', frequency: 'every 6 hours', isPrn: true },
];
const expectedOrdersWithId = expectedOrders.map((row, index) => ({ ...row, orderId: ['TEST-O-001', 'TEST-O-002'][index] }));
const plain = rows => rows.map(({ source, ...row }) => row);
function parsed(document, label, known = false) {
  const before = structuredClone(document), result = resolveOrderListingGeometry(document);
  assert.equal(result.status, 'parsed', label + JSON.stringify(result.diagnostics));
  assert.deepEqual(result.metadata, metadata, label);
  assert.deepEqual(result.diagnostics, [], label);
  assert.deepEqual(document, before, label + ': immutable input');
  if (known) assert.deepEqual(plain(result.rows), known === 'with-id' ? expectedOrdersWithId : expectedOrders, label + ': independent known answer');
  for (const page of document.pages) {
    const bodyStart = page.textItems.find(item => item.text === 'Name').y + 2;
    const body = (page.orderDrawingText?.items ?? page.textItems).filter(item => item.y > bodyStart && item.y < 580).map(item => item.id).sort();
    const owned = result.rows.filter(row => row.source.pageNumber === page.pageNumber).flatMap(row => Object.values(row.source.cells).flat());
    assert.equal(new Set(owned).size, owned.length, label + ': once-only source IDs');
    assert.deepEqual([...owned].sort(), body, label + ': exact complete body source ledger');
  }
  positive++; return result;
}
function rejected(document, label, code) {
  refreshOrderDocument(document);
  const before = structuredClone(document), result = resolveOrderListingGeometry(document);
  assert.equal(result.status, 'error', label);
  assert.deepEqual(result.rows, [], label + ': no partial rows');
  assert.deepEqual(result.metadata, {}, label + ': no partial metadata');
  assert.deepEqual(document, before, label + ': immutable input');
  assert.ok(result.diagnostics.length, label);
  if (code) assert.ok(result.diagnostics.some(item => item.code === 'orders-geometry.' + code), label + JSON.stringify(result.diagnostics));
  for (const item of result.diagnostics) {
    assert.deepEqual(Object.keys(item).sort(), ['code', 'pageNumber', 'severity']);
    assert.match(item.code, /^orders-geometry\.[a-z-]+$/);
  }
  negative++;
}
function cell(document, x, row = 0, pageIndex = 0) {
  const page = document.pages[pageIndex], start = page.textItems.find(item => item.text === 'Name').y + 10 + row * 48;
  return page.textItems.filter(item => item.x === x && item.y > start && item.y < start + 48);
}
function drop(document, items, pageIndex = 0) {
  const ids = new Set(items.map(item => item.id));
  document.pages[pageIndex].textItems = document.pages[pageIndex].textItems.filter(item => !ids.has(item.id));
}
function mutateItem(document, pattern, text, pageIndex = 0) {
  const item = document.pages[pageIndex].textItems.find(item => pattern.test(item.text));
  assert.ok(item); item.text = text; return item;
}
function withDrawing(document) {
  for (const page of document.pages) page.orderDrawingText = { status: 'parsed', diagnostics: [], items: structuredClone(page.textItems).map(item => ({ ...item, id: 'drawing-' + item.id })) };
  return document;
}

for (const variant of ['basic', 'with-id', 'with-order-date']) {
  parsed(fixture({ variant }), variant, variant === 'with-id' ? 'with-id' : variant === 'basic');
  parsed(fixture({ variant, pageCount: 2, rowsPerPage: 3 }), variant + ': multipage');
}
parsed(fixture({ rotation: 0 }), 'unrotated', true);
parsed(fixture({ wrapped: false }), 'single-line cells');
parsed(withDrawing(fixture()), 'witnessed drawing body with retained header', true);
{
  const document = withDrawing(fixture()), summary = cell(document, 214).at(-1), category = cell(document, 400)[0];
  summary.text += ' ' + category.text; summary.width += category.width + 3; drop(document, [category]);
  parsed(document, 'retained merged text item backed by distinct source drawing cells', true);
}
{
  const document = fixture(); document.pages[0].orderDrawingText = { status: 'unsupported', items: [], diagnostics: [{ code: 'orders-drawing.unsupported-test' }] };
  rejected(document, 'recognized unsupported drawing source is atomic', 'drawing-source-unresolved');
}
{
  const document = withDrawing(fixture({ pageCount: 2 })); document.pages[1].orderDrawingText.status = 'unsupported';
  rejected(document, 'late-page unsupported drawing source is whole-document atomic', 'drawing-source-unresolved');
}
{
  const document = withDrawing(fixture()); document.pages[0].orderDrawingText.items = document.pages[0].orderDrawingText.items.filter(item => item.x !== 214);
  rejected(document, 'source drawing text cannot lose retained characters', 'drawing-source-coverage-conflict');
}
{
  const document = withDrawing(fixture()); document.pages[0].orderDrawingText.items.find(item => item.x === 214 && item.y > 140).y = 588;
  rejected(document, 'full-page witness cannot move body characters into footer', 'drawing-source-coverage-conflict');
}
{
  const document = withDrawing(fixture()); document.pages[0].orderDrawingText.items[0].id = document.pages[0].textItems[0].id;
  rejected(document, 'default and drawing source ID namespaces must be disjoint', 'invalid-page');
}
for (const date of ['March 5, 2027', 'Mar. 5 2027', '2027-03-05', 'March 5, 2027 08:15:09 AM']) {
  const document = fixture(); mutateItem(document, /^Date:/, 'Date: ' + date); parsed(document, 'whole labelled Date ' + date, true);
}
{
  const document = fixture(); cell(document, 524).forEach(item => { item.y += 2; }); parsed(document, 'grounded two-point alignment bound');
}
{
  const document = fixture(); cell(document, 214)[1].text = 'Facility #: Test instruction'; parsed(document, 'label-like summary remains own body text');
}
{
  const document = fixture(); mutateItem(document, /^Order Listing Report$/, 'Unrelated Authored Report'); refreshOrderDocument(document);
  assert.equal(resolveOrderListingGeometry(document).status, 'not-applicable'); positive++;
}
for (const pageCount of [1, 2]) rejected(fixture({ variant: 'id-only', pageCount }), 'ID-only recognized without actionable summary', 'order-summary-required');
for (const x of [20, 214, 400, 462, 524]) {
  const document = fixture(); drop(document, cell(document, x)); rejected(document, 'missing required own cell ' + x, 'incomplete-row');
}
for (const [variant, x] of [['with-order-date', 586]]) {
  const document = fixture({ variant }); drop(document, cell(document, x)); rejected(document, 'missing own declared ID/date ' + variant + ':' + x, 'incomplete-row');
}
for (const variant of ['with-id', 'with-order-date']) {
  const document = fixture({ variant }); drop(document, cell(document, 400));
  const result = parsed(document, 'explicit blank ID cell under complete own row fences ' + variant);
  assert.ok(!Object.hasOwn(result.rows[0], 'orderId'));
  assert.deepEqual(result.rows[0].source.cells.orderId, []);
}
{
  const document = fixture({ pageCount: 2 }); drop(document, cell(document, 214, 1, 1), 1); rejected(document, 'late-page own Summary absent is whole-document atomic', 'incomplete-row');
}
{
  const document = fixture(); document.pages[0].segments = []; rejected(document, 'absent source row candidate paths', 'row-boundary-unresolved');
}
{
  const document = fixture(), page = document.pages[0];
  page.segments.push(...structuredClone(page.segments).map(segment => ({ ...segment, id: segment.id + '-overlap', opIndex: segment.opIndex + 100, pathIndex: segment.pathIndex + 100, y1: segment.y1 + 4, y2: segment.y2 + 4 })));
  rejected(document, 'overlapping source row candidate paths', 'row-boundary-unresolved');
}
{
  const document = fixture(); addOrderText(document.pages[0], 'Unit: Test duplicate', 180, 88); rejected(document, 'duplicate declared filter source', 'header-filter-conflict');
}
{
  const document = fixture(); document.pages[0].textItems.find(item => item.text === 'Summary').text = 'Unrecognized'; rejected(document, 'unknown declared column', 'columns-unresolved');
}
{
  const document = fixture(); drop(document, cell(document, 20).slice(1)); rejected(document, 'resident own identifier missing', 'row-fields-unresolved');
}
for (const [x, text] of [[400, 'Unknown'], [462, 'Unknown']]) {
  const document = fixture(); cell(document, x)[0].text = text; rejected(document, 'unknown declared state vocabulary', 'row-state-unresolved');
}
{
  const document = fixture({ variant: 'with-order-date' }); drop(document, cell(document, 648)); rejected(document, 'revision cannot borrow own Order Date', 'incomplete-row');
}
{
  const document = fixture(); cell(document, 524).forEach(item => { item.y += 2.01; }); rejected(document, 'outside source alignment bound', 'row-baseline-conflict');
}
{
  const document = fixture(), page = document.pages[0], first = cell(document, 214), second = cell(document, 462)[0];
  page.textItems.splice(page.textItems.indexOf(first[1]), 1); page.textItems.splice(page.textItems.indexOf(second) + 1, 0, first[1]);
  rejected(document, 'interleaved wrapped own cell', 'cell-serialization-conflict');
}
{
  const document = fixture(), page = document.pages[0], first = cell(document, 214)[0], second = cell(document, 400)[0];
  const a = page.textItems.indexOf(first), b = page.textItems.indexOf(second); [page.textItems[a], page.textItems[b]] = [second, first];
  rejected(document, 'reordered source cells', 'cell-serialization-conflict');
}
// Removing a shading boundary must never borrow complementary fields across
// adjacent orders, including the symmetric direction and compact spacing.
for (const reverse of [false, true]) for (const compact of [false, true]) {
  const document = fixture({ rowsPerPage: 4 }), page = document.pages[0];
  const firstPath = page.segments[0].opIndex; page.segments = page.segments.filter(segment => segment.opIndex !== firstPath);
  const identity = [20, 214], state = [400, 462, 524];
  for (const x of reverse ? identity : state) drop(document, cell(document, x, 0));
  for (const x of reverse ? state : identity) drop(document, cell(document, x, 1));
  if (compact) {
    const top = page.textItems.find(item => item.text === 'Name').y + 10 + 48;
    page.textItems.filter(item => item.y > top && item.y < top + 48).forEach(item => { item.y -= 30; });
  }
  rejected(document, 'removed boundary borrowing ' + reverse + ':' + compact);
}
for (const value of ['03/05/2027 - 03/10/2027', 'March 5, 2027 - March 10, 2027', 'March 5, 2027 garbage', 'February 30, 2027', '03/05/2027 24:00', 'Marjunk 5, 2027']) {
  const document = fixture(); mutateItem(document, /^Date:/, 'Date: ' + value); rejected(document, 'unowned/invalid whole printed Date', 'metadata-unresolved');
}
for (const [pattern, replacement] of [[/^Test Facility 01$/, 'Test Facility 02'], [/^Facility #:/, 'Facility #: TEST-CODE-02'], [/^Facility Code:/, 'Facility Code: T02'], [/^User:/, 'User: Test User Two'], [/^Unit:/, 'Unit: Other'], [/^02\/01\/2027/, '02/02/2027 00:00 - 03/05/2027 23:59']]) {
  const document = fixture({ pageCount: 2 }); mutateItem(document, pattern, replacement, 1); rejected(document, 'cross-page header conflict', 'header-conflict');
}
{
  const document = fixture(); mutateItem(document, /^Page /, 'Page 2 of 2'); rejected(document, 'wrong footer physical marker', 'page-marker-conflict');
}
{
  const document = fixture(); addOrderText(document.pages[0], 'Test unexplained header', 150, 65); rejected(document, 'unknown header source', 'unowned-header');
}
{
  const document = fixture(); addOrderText(document.pages[0], 'Test unexplained footer', 20, 588); rejected(document, 'unknown footer source', 'unowned-header-or-footer');
}
{
  const document = fixture(); document.pages[0].textItems[1].id = document.pages[0].textItems[0].id; rejected(document, 'duplicate source ID', 'invalid-page');
}
{
  const document = fixture({ pageCount: 2 }); document.pages[1].textItems[0].id = document.pages[0].textItems[0].id; rejected(document, 'cross-page duplicate source ID', 'invalid-page');
}
{
  const document = fixture(); document.pages[0].images.push({ id: 'test-image' }); rejected(document, 'image-only hidden content', 'invalid-page');
}
{
  const document = fixture(); document.pages[0].rotation = 45; rejected(document, 'unsupported page rotation', 'invalid-page');
}
console.log(JSON.stringify({ suite: 'order-v15-geometry', passed: true, positive, negative }));
