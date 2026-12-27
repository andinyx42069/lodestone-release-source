import assert from 'node:assert/strict';
import { OPS } from 'pdfjs-dist/legacy/build/pdf.mjs';
import { extractOrderDrawingText } from '../dist/orderDrawingText.js';
import { extractBehaviorPdfGeometry, extractOrderListingPdfGeometry } from '../dist/index.js';
import { resolveOrderListingGeometry } from '../../report-engine/dist/index.js';
import { buildOrderListingMergedGeometryDocument, orderListingPdfBytes } from '../../report-engine/test/synthetic-orders-v15.mjs';
import { behaviorPdfBytes } from '../../report-engine/test/synthetic-behavior-v1.mjs';
import { prnGeometryPdfBytes } from '../../report-engine/test/synthetic-prn-v14.mjs';

let positive = 0, negative = 0, actualPdfReads = 0;
const glyphs = text => [...text].map(unicode => ({ unicode, width: 500, isSpace: unicode === ' ' }));
const reference = text => [{ text }];
const font = { fontMatrix: [0.001, 0, 0, 0.001, 0, 0], vertical: false, isType3Font: false };
function source() {
  return {
    operatorList: {
      fnArray: [OPS.beginText, OPS.setFont, OPS.setTextMatrix, OPS.showText, OPS.showText, OPS.moveText, OPS.showText, OPS.endText],
      argsArray: [null, ['test-font-01', 10], [new Float32Array([1, 0, 0, 1, 20, 100])], [glyphs('Test')], [glyphs(' 001')], [50, -20], [glyphs('Test 002')], null],
    },
    viewportMatrix: [1, 0, 0, -1, 0, 200], pageNumber: 1,
    fonts: new Map([['test-font-01', structuredClone(font)]]),
    referenceTextItems: reference('Test 001 Test 002'),
  };
}
function run(input = source()) {
  const before = structuredClone(input), result = extractOrderDrawingText(input);
  assert.deepEqual(input, before, 'Source arrays, glyphs, fonts, typed matrices and references stay exact.');
  return result;
}
function fail(label, mutate, code) {
  const input = source(); mutate(input);
  const result = run(input);
  assert.equal(result.status, 'unsupported', label);
  assert.deepEqual(result.items, [], label + ': whole-page atomic rejection');
  assert.deepEqual(result.diagnostics, [{ code }], label + ': fixed source-free diagnostic'); negative++;
}

{
  const result = run();
  assert.equal(result.status, 'parsed'); assert.deepEqual(result.diagnostics, []);
  assert.deepEqual(result.items.map(({ id, text, x, y, width, height, rotation }) => ({ id, text, x, y, width, height, rotation })), [
    { id: 'p1:orders-op:3:chunk:0', text: 'Test', x: 20, y: 100, width: 20, height: 10, rotation: 0 },
    { id: 'p1:orders-op:4:chunk:0', text: ' 001', x: 40, y: 100, width: 20, height: 10, rotation: 0 },
    { id: 'p1:orders-op:6:chunk:0', text: 'Test 002', x: 70, y: 120, width: 40, height: 10, rotation: 0 },
  ], 'Current advance affects the next Tj; Td uses the original line matrix rather than the advanced cursor.'); positive++;
}
for (const mode of [0, 2]) {
  const input = source();
  input.operatorList.fnArray.splice(3, 0, OPS.setTextRenderingMode);
  input.operatorList.argsArray.splice(3, 0, [mode]);
  assert.equal(run(input).status, 'parsed'); positive++;
}
{
  const input = source(); input.pageNumber = 2;
  input.viewportMatrix = [0, 1, 1, 0, 0, 0];
  input.operatorList.argsArray[2] = [[0, 1, -1, 0, 100, 20]];
  const result = run(input);
  assert.equal(result.status, 'parsed');
  assert.deepEqual(result.items.map(item => [item.x, item.y, item.width, item.height, item.rotation]), [
    [20, 100, 20, 10, 0], [40, 100, 20, 10, 0], [70, 120, 40, 10, 0],
  ], 'A portrait raw page rotated90 is upright after its viewport; no extra rotation is applied.');
  assert.ok(result.items.every(item => item.id.startsWith('p2:'))); positive++;
}
{
  const input = source();
  input.operatorList.fnArray.unshift(OPS.save, OPS.transform);
  input.operatorList.argsArray.unshift([], [2, 0, 0, 2, 5, 7]);
  input.operatorList.fnArray.push(OPS.restore); input.operatorList.argsArray.push([]);
  const result = run(input); assert.equal(result.status, 'parsed');
  assert.deepEqual(result.items.map(item => [item.x, item.y, item.width, item.height]), [
    [45, -7, 40, 20], [85, -7, 40, 20], [145, 33, 80, 20],
  ], 'Graphics CTM composes before the viewport and text transform.'); positive++;
}
{
  const input = source();
  input.operatorList.argsArray[3] = [glyphs('Test Pharmacy Active')];
  input.referenceTextItems = reference('Test Pharmacy Active 001 Test 002');
  const result = run(input); assert.equal(result.status, 'parsed');
  assert.equal(result.items.length, 3); assert.equal(result.items[0].text, 'Test Pharmacy Active');
  assert.equal(result.items[0].width, 100, 'A whole source Tj stays whole despite clinical-looking suffix words.'); positive++;
}

fail('flat Tm is not PDF.js6.5 source signature', d => { d.operatorList.argsArray[2] = [1, 0, 0, 1, 20, 100]; }, 'orders-drawing-unsupported-state');
fail('wrong matrix length', d => { d.operatorList.argsArray[2] = [[1, 0, 0, 1, 20]]; }, 'orders-drawing-unsupported-state');
fail('nonfinite matrix', d => { d.operatorList.argsArray[2] = [[1, 0, 0, 1, NaN, 100]]; }, 'orders-drawing-unsupported-state');
fail('singular matrix', d => { d.operatorList.argsArray[2] = [[1, 0, 0, 0, 20, 100]]; }, 'orders-drawing-unsupported-state');
fail('unknown font', d => { d.fonts.clear(); }, 'orders-drawing-unsupported-font');
fail('nondefault font matrix', d => { d.fonts.get('test-font-01').fontMatrix[0] = 0.002; }, 'orders-drawing-unsupported-font');
fail('vertical font', d => { d.fonts.get('test-font-01').vertical = true; }, 'orders-drawing-unsupported-font');
fail('Type3 font', d => { d.fonts.get('test-font-01').isType3Font = true; }, 'orders-drawing-unsupported-font');
for (const size of [0, -10, NaN]) fail('unsupported font size', d => { d.operatorList.argsArray[1][1] = size; }, 'orders-drawing-unsupported-font');
fail('missing Unicode', d => { delete d.operatorList.argsArray[3][0][0].unicode; }, 'orders-drawing-unsupported-glyphs');
fail('nonfinite glyph width', d => { d.operatorList.argsArray[3][0][0].width = NaN; }, 'orders-drawing-unsupported-glyphs');
fail('negative glyph width', d => { d.operatorList.argsArray[3][0][0].width = -1; }, 'orders-drawing-unsupported-glyphs');
fail('numeric TJ not supported', d => { d.operatorList.argsArray[3][0].splice(1, 0, -500); }, 'orders-drawing-unsupported-glyphs');
fail('accent glyph requires unsupported composition', d => { d.operatorList.argsArray[3][0][0].accent = { fontChar: 'Test' }; }, 'orders-drawing-unsupported-glyphs');
fail('rotated individual glyph', d => { d.operatorList.argsArray[3][0][0].isRotated = true; }, 'orders-drawing-unsupported-glyphs');
for (const mode of [1, 3, 4, 7, NaN]) fail('unproven text rendering mode', d => {
  d.operatorList.fnArray.splice(3, 0, OPS.setTextRenderingMode); d.operatorList.argsArray.splice(3, 0, [mode]);
}, 'orders-drawing-unsupported-rendering');
for (const op of [OPS.setCharSpacing, OPS.setWordSpacing, OPS.setHScale, OPS.setTextRise, OPS.setLeading, OPS.nextLine, OPS.setGState, OPS.paintFormXObjectBegin, OPS.beginMarkedContentProps]) fail('unsupported source operator is never skipped', d => {
  d.operatorList.fnArray.splice(5, 0, op); d.operatorList.argsArray.splice(5, 0, [1]);
}, 'orders-drawing-unsupported-operator');
fail('late source mismatch rejects earlier items too', d => { d.referenceTextItems = reference('Test 001 Test 003'); }, 'orders-drawing-text-mismatch');
fail('source reference reorder', d => { d.referenceTextItems = reference('Test 002 Test 001'); }, 'orders-drawing-text-mismatch');
fail('unclosed text scope', d => { d.operatorList.fnArray.pop(); d.operatorList.argsArray.pop(); }, 'orders-drawing-unsupported-state');
fail('nested text scope', d => { d.operatorList.fnArray[5] = OPS.beginText; d.operatorList.argsArray[5] = []; }, 'orders-drawing-unsupported-state');
fail('graphics save inside text scope', d => { d.operatorList.fnArray[5] = OPS.save; d.operatorList.argsArray[5] = []; }, 'orders-drawing-unsupported-state');
fail('unbalanced restore', d => { d.operatorList.fnArray.push(OPS.restore); d.operatorList.argsArray.push([]); }, 'orders-drawing-unsupported-state');
fail('nonfinite Td', d => { d.operatorList.argsArray[5] = [Infinity, 0]; }, 'orders-drawing-unsupported-state');
fail('missing matching argument entry', d => { d.operatorList.argsArray.pop(); }, 'orders-drawing-invalid-source');

const chars = items => items.map(item => item.text).join('').replace(/\s+/gu, '');
const stripDrawing = document => {
  const result = structuredClone(document);
  for (const page of result.pages) delete page.orderDrawingText;
  return result;
};
const rowAnswer = [
  { residentName: 'Test, Resident 001', residentKey: '00TEST-001.A', orderSummary: 'Risperidone 0.25 mg tablet. Test directions twice per day.', orderCategory: 'Pharmacy', orderStatus: 'Active', revisionDate: '03/04/2027', supplyLastOrderDate: '', supplyReorder: 'N', rowIndex: 1, medicationName: 'Risperidone', medicationKey: 'risperidone', psychotropicClass: 'antipsychotic', strength: '0.25 mg', frequency: 'twice per day', isPrn: false },
  { residentName: 'Test, Resident 002', residentKey: '00test-001.a', orderSummary: 'Lorazepam 0.5 mg every 6 hours PRN', orderCategory: 'Pharmacy', orderStatus: 'On hold', revisionDate: '03/05/2027 08:00', supplyLastOrderDate: '03/01/2027', supplyReorder: 'N', rowIndex: 2, medicationName: 'Lorazepam', medicationKey: 'lorazepam', psychotropicClass: 'antianxiety', strength: '0.5 mg', frequency: 'every 6 hours', isPrn: true },
];
for (const rotation of [0, 90]) {
  const bytes = orderListingPdfBytes(buildOrderListingMergedGeometryDocument({ rotation }), { sharedTextObject: true });
  const original = bytes.slice();
  const baseline = await extractBehaviorPdfGeometry(bytes); actualPdfReads++;
  const document = await extractOrderListingPdfGeometry(bytes); actualPdfReads++;
  assert.deepEqual(bytes, original, 'PDF input bytes stay exact.');
  assert.deepEqual(stripDrawing(document), baseline, 'Additive API preserves the complete default reader output.');
  const page = document.pages[0], drawing = page.orderDrawingText;
  assert.equal(drawing.status, 'parsed'); assert.deepEqual(drawing.diagnostics, []);
  assert.ok(page.textItems.some(item => item.text.includes('per day. Pharmacy')), 'Pinned PDF.js demonstrably merged adjacent whole source cells.');
  assert.equal(chars(drawing.items), chars(page.textItems), 'Every full-page nonwhitespace source character is retained in order.');
  const body = items => items.filter(item => item.y > 139 && item.y < 580);
  assert.equal(chars(body(drawing.items)), chars(body(page.textItems)), 'Bounded body source equality too.');
  const ownSummary = drawing.items.find(item => item.text === rowAnswer[0].orderSummary);
  assert.equal(ownSummary.x, 214); assert.equal(ownSummary.width, 183.276); assert.ok(ownSummary.x + ownSummary.width < 400);
  assert.ok(drawing.items.some(item => item.text === 'Pharmacy' && item.x === 400 && item.y === ownSummary.y));
  const before = structuredClone(document), resolved = resolveOrderListingGeometry(document);
  assert.deepEqual(document, before); assert.equal(resolved.status, 'parsed', JSON.stringify(resolved.diagnostics));
  assert.deepEqual(resolved.rows.map(({ source, ...row }) => row), rowAnswer, 'Hardcoded whole-row answer, independent of resolver output.');
  const owned = resolved.rows.flatMap(row => Object.values(row.source.cells).flat());
  const bodyIds = body(drawing.items).filter(item => item.text.trim()).map(item => item.id);
  assert.equal(new Set(owned).size, owned.length); assert.deepEqual([...owned].sort(), bodyIds.sort());
  for (const mutation of ['unsupported', 'missing-source-category', 'shift-source-category', 'duplicate-source-id', 'reordered-source', 'whole-run-category-borrow']) {
    const bad = structuredClone(document), evidence = bad.pages[0].orderDrawingText;
    if (mutation === 'unsupported') { evidence.status = 'unsupported'; evidence.items = []; evidence.diagnostics = [{ code: 'orders-drawing-unsupported-operator' }]; }
    if (mutation === 'missing-source-category') evidence.items.splice(evidence.items.findIndex(item => item.text === 'Pharmacy' && item.x === 400), 1);
    if (mutation === 'shift-source-category') evidence.items.find(item => item.text === 'Pharmacy' && item.x === 400).x = 214;
    if (mutation === 'duplicate-source-id') evidence.items[1].id = evidence.items[0].id;
    if (mutation === 'reordered-source') [evidence.items[30], evidence.items[31]] = [evidence.items[31], evidence.items[30]];
    if (mutation === 'whole-run-category-borrow') {
      const index = evidence.items.findIndex(item => item.text === 'Pharmacy' && item.x === 400);
      evidence.items[index - 1].text += ' Pharmacy'; evidence.items[index - 1].width += 40;
      evidence.items.splice(index, 1);
    }
    const rejected = resolveOrderListingGeometry(bad);
    assert.equal(rejected.status, 'error', mutation); assert.deepEqual(rejected.rows, []); assert.deepEqual(rejected.metadata, {}); negative++;
  }
  positive++;
}
for (const [label, bytes] of [['Behavior', behaviorPdfBytes()], ['PRN', prnGeometryPdfBytes()]]) {
  const baseline = await extractBehaviorPdfGeometry(bytes); actualPdfReads++;
  const withDrawing = await extractOrderListingPdfGeometry(bytes); actualPdfReads++;
  assert.deepEqual(stripDrawing(withDrawing), baseline, label + ' default text/graphics/metadata bytes are unchanged.');
  assert.equal(resolveOrderListingGeometry(withDrawing).status, 'not-applicable', label + ' still reaches its unrelated parser even when drawing extraction is unsupported.'); positive++;
}
console.log(JSON.stringify({ suite: 'orders-drawing-text', passed: true, positive, negative, actualPdfReads }));
