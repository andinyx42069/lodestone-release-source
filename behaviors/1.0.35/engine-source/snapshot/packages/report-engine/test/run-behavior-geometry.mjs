import assert from 'node:assert/strict';
import {
  BEHAVIOR_COLUMN_LABELS,
  INTERVENTION_COLUMN_LABELS,
  detectVectorTickMarks,
  multiplyPdfMatrices,
  parseReport,
  resolveBehaviorGeometry,
  transformPdfPoint,
} from '../dist/index.js';

const pageRotation = [0, 1, 1, 0, 0, 0];
const contentRotation = [0, 1, -1, 0, 612, 0];
const composed = multiplyPdfMatrices(pageRotation, contentRotation);
assert.deepEqual(composed, [1, 0, 0, -1, 0, 612], 'matrix multiplication must preserve the PDF CTM order');
assert.deepEqual(transformPdfPoint(composed, 25, 200), { x: 25, y: 412 }, 'page-space point transform must apply the composed CTM');

const tickSegments = vectorTickSegments(1, 205, 330, 1_000);
const negativeSegments = [
  segment(1, 1_100, 20, 300, 730, 300, 0.5),
  segment(1, 1_101, 20, 300, 20, 430, 0.5),
  segment(1, 1_102, 100, 80, 150, 80, 0.7),
  segment(1, 1_103, 160, 90, 162, 92, 0.7),
];
const classifiedTicks = detectVectorTickMarks([...tickSegments, ...negativeSegments]);
assert.equal(classifiedTicks.length, 1, 'grid lines, borders, underlines, separators, and unpaired diagonals must not become ticks');
assert.ok(Math.abs(classifiedTicks[0].x - 205) < 0.01 && Math.abs(classifiedTicks[0].y - 330) < 0.01);

const document = buildGeometryDocument();
const first = resolveBehaviorGeometry(document);
const second = resolveBehaviorGeometry(document);

assert.equal(first.observations.length, 4, 'each observation row must remain a separate normalized record');
assert.equal(first.diagnostics.length, 0, 'the known-answer geometry document must resolve without diagnostics');
assert.deepEqual(first.pages.map((page) => page.detectedColumnCount), [65, 65, 65], 'all 65 logical columns must be derived on every page');
assert.deepEqual(first.pages.map((page) => page.assignedMarkCount), [5, 2, 2], 'each mark must be assigned exactly once');
assert.deepEqual(first.observations.map((row) => row.observationKey), second.observations.map((row) => row.observationKey), 'deduplication keys must not depend on import order or process state');

assert.deepEqual(first.observations[0].behaviors, ['No Behaviors Observed']);
assert.deepEqual(first.observations[0].interventions, [{ intervention: 'No Interventions Attempted', outcome: '' }]);
assert.equal(first.observations[0].effectiveDate, '1/2/2026 08:00');
assert.equal(first.observations[0].residentName, 'Test, Resident 01');

assert.deepEqual(first.observations[1].behaviors, ['Agitated', 'Pacing'], 'behavior marks must map by exact canonical column order');
assert.deepEqual(first.observations[1].interventions, [
  { intervention: 'Redirect', outcome: 'Better (improved)' },
  { intervention: 'Toilet', outcome: '' },
], 'outcomes must remain attached to their intervention cell while blank outcomes remain blank');
assert.equal(first.observations[1].effectiveDate, '1/2/2026 12:00', 'marks and outcomes must stay in their own row');

assert.equal(first.observations[2].residentName, 'Test, Resident 02', 'a new resident header must replace the prior resident');
assert.equal(first.observations[2].residentMrn, '2002');
assert.equal(first.observations[3].residentName, 'Test, Resident 02', 'a continuation page may inherit only the most recent resident header');
assert.equal(first.observations[3].residentMrn, '2002');

const parsed = parseReport(document.text, { fileName: document.fileName, behaviorGeometry: document });
assert.equal(parsed.family, 'behavior-monitoring', 'Behavior Monitoring geometry must route to the geometry parser');
assert.equal(parsed.rowCount, 4);
assert.deepEqual(parsed.observations[1].value.interventionOutcomes, [
  { intervention: 'Redirect', outcome: 'Better (improved)' },
  { intervention: 'Toilet', outcome: '' },
]);

const categoryDocument = buildGeometryDocument();
categoryDocument.pages[0].images.push(image(1, 99, behaviorCenter('Physical Behaviors Directed At Others'), 330));
const categoryResult = resolveBehaviorGeometry(categoryDocument);
assert.ok(categoryResult.diagnostics.some((diagnostic) => diagnostic.code === 'behavior-geometry.category-column-selected'), 'category heading columns must never become clinical behavior selections');

const emptyReportDocument = {
  fileName: 'Behavior Monitoring and Interventions Report - Empty.pdf',
  pageCount: 1,
  text: '',
  pages: [buildPage(1, undefined, [])],
};
const emptyReportResult = resolveBehaviorGeometry(emptyReportDocument);
assert.equal(emptyReportResult.observations.length, 0, 'a recognized empty report page must yield no observations');
assert.deepEqual(emptyReportResult.diagnostics, [], 'a recognized empty report page must not be treated as malformed');
assert.equal(emptyReportResult.pages[0].detectedColumnCount, 65, 'empty-page handling requires the complete report grid');

const malformedEmptyDocument = {
  ...emptyReportDocument,
  fileName: 'Not a Behavior Report.pdf',
  pages: [{ ...emptyReportDocument.pages[0], textItems: [], segments: [] }],
};
const malformedEmptyResult = resolveBehaviorGeometry(malformedEmptyDocument);
assert.ok(malformedEmptyResult.diagnostics.some((diagnostic) => diagnostic.code === 'behavior-geometry.column-count'), 'an unrecognized blank page must remain a parser error');
assert.ok(malformedEmptyResult.diagnostics.some((diagnostic) => diagnostic.code === 'behavior-geometry.rows-unresolved'), 'an unrecognized blank page must not receive empty-report treatment');

console.log('Behavior geometry unit tests passed.');

function buildGeometryDocument() {
  const pages = [
    buildPage(1, { name: 'Test, Resident 01', mrn: '1001', location: ['North', '101-A'] }, [
      {
        effective: '1/2/2026 08:00', documented: '1/2/2026 08:05', by: 'Test User', top: 300, bottom: 360,
        behaviorImages: ['No Behaviors Observed'], interventionImages: ['No Interventions Attempted'], vectorBehaviors: [], vectorInterventions: [], outcomes: [],
      },
      {
        effective: '1/2/2026 12:00', documented: '1/2/2026 12:06', by: 'Test User', top: 370, bottom: 430,
        behaviorImages: ['Pacing'], interventionImages: ['Toilet'], vectorBehaviors: ['Agitated'], vectorInterventions: [], outcomes: [{ intervention: 'Redirect', outcome: 'Better (improved)' }],
      },
    ]),
    buildPage(2, { name: 'Test, Resident 02', mrn: '2002', location: ['South', '202-B'] }, [
      {
        effective: '1/3/2026 09:00', documented: '1/3/2026 09:10', by: 'Test User', top: 300, bottom: 360,
        behaviorImages: [], interventionImages: [], vectorBehaviors: ['Refusing Care'], vectorInterventions: ['Reapproach'], outcomes: [{ intervention: 'Reapproach', outcome: 'Same (unchanged)' }],
      },
    ]),
    buildPage(3, undefined, [
      {
        effective: '1/4/2026 10:00', documented: '1/4/2026 10:09', by: 'Test User', top: 300, bottom: 360,
        behaviorImages: ['No Behaviors Observed'], interventionImages: ['No Interventions Attempted'], vectorBehaviors: [], vectorInterventions: [], outcomes: [],
      },
    ], true),
  ];
  return {
    fileName: 'Behavior Monitoring and Interventions Report.pdf',
    pageCount: pages.length,
    text: pages.flatMap((page) => page.textItems.map((item) => item.text)).join('\n'),
    pages,
  };
}

function buildPage(pageNumber, resident, rows, splitDocumentationHeaders = false) {
  const textItems = [];
  const segments = [];
  const images = [];
  let textIndex = 0;
  let segmentIndex = 0;
  const addText = (text, x, y, rotation = 0) => textItems.push(textItem(pageNumber, textIndex++, text, x, y, rotation));
  addText('Lodestone Commons', 20, 30);
  addText('Behavior Monitoring and Interventions Report', 20, 50);
  addText('Jan 5, 2026 11:00 AM', 20, 70);
  addText('What behavior(s) was observed?', 300, 120);
  addText('What intervention(s) was attempted and what was the outcome(s)?', 600, 120);
  if (resident) {
    addText(`${resident.name} (${resident.mrn})`, 20, 100);
    addText(`Location: ${resident.location[0]}`, 200, 100);
    addText(resident.location[1], 300, 100);
  }

  if (splitDocumentationHeaders) {
    [['Effective', 'Date'], ['Documented', 'Date'], ['Documented', 'By']].forEach((parts, index) => {
      parts.forEach((part, partIndex) => addText(part, 35 + index * 30, 245 + partIndex * 8, -90));
    });
  } else {
    ['Effective Date', 'Documented Date', 'Documented By'].forEach((label, index) => addText(label, 35 + index * 30, 250, -90));
  }
  BEHAVIOR_COLUMN_LABELS.forEach((label, index) => addText(label, 115 + index * 10, 250, -90));
  INTERVENTION_COLUMN_LABELS.forEach((label, index) => addText(label, 605 + index * 10, 250, -90));

  const verticalBoundaries = [20, 50, 80, 110, ...Array.from({ length: 63 }, (_, index) => 120 + index * 10)];
  verticalBoundaries.forEach((x) => segments.push(segment(pageNumber, segmentIndex++, x, 100, x, 500, 0.5)));

  rows.forEach((row, rowIndex) => {
    segments.push(segment(pageNumber, segmentIndex++, 20, row.top, 730, row.top, 0.5));
    segments.push(segment(pageNumber, segmentIndex++, 20, row.bottom, 730, row.bottom, 0.5));
    const y = row.top + 15;
    addText(row.effective, 25, y);
    addText(row.documented, 55, y);
    addText(row.by, 85, y);
    row.behaviorImages.forEach((label, index) => images.push(image(pageNumber, rowIndex * 20 + index, behaviorCenter(label), (row.top + row.bottom) / 2)));
    row.interventionImages.forEach((label, index) => images.push(image(pageNumber, rowIndex * 20 + 10 + index, interventionCenter(label), (row.top + row.bottom) / 2)));
    row.vectorBehaviors.forEach((label) => {
      const tick = vectorTickSegments(pageNumber, behaviorCenter(label), (row.top + row.bottom) / 2, 2_000 + segmentIndex);
      segments.push(...tick);
      segmentIndex += tick.length;
    });
    row.vectorInterventions.forEach((label) => {
      const tick = vectorTickSegments(pageNumber, interventionCenter(label), (row.top + row.bottom) / 2, 2_000 + segmentIndex);
      segments.push(...tick);
      segmentIndex += tick.length;
    });
    row.outcomes.forEach(({ intervention, outcome }) => addText(outcome, interventionCenter(intervention), row.bottom - 8, -90));
  });

  segments.push(segment(pageNumber, segmentIndex++, 10, 85, 780, 85, 1));
  segments.push(segment(pageNumber, segmentIndex++, 10, 95, 10, 500, 1));
  return { pageNumber, width: 792, height: 612, rotation: 90, textItems, segments, images };
}

function behaviorCenter(label) {
  const index = BEHAVIOR_COLUMN_LABELS.indexOf(label);
  assert.notEqual(index, -1, `unknown behavior label ${label}`);
  return 115 + index * 10;
}

function interventionCenter(label) {
  const index = INTERVENTION_COLUMN_LABELS.indexOf(label);
  assert.notEqual(index, -1, `unknown intervention label ${label}`);
  return 605 + index * 10;
}

function textItem(pageNumber, index, text, x, y, rotation = 0) {
  return { id: `p${pageNumber}:text:${index}`, pageNumber, text, x, y, width: text.length * 4, height: 8, transform: [1, 0, 0, 1, x, y], rotation };
}

function segment(pageNumber, index, x1, y1, x2, y2, lineWidth) {
  return { id: `p${pageNumber}:segment:${index}`, pageNumber, opIndex: index, pathIndex: index, x1, y1, x2, y2, lineWidth, stroked: true };
}

function vectorTickSegments(pageNumber, x, y, startIndex) {
  return [
    segment(pageNumber, startIndex, x - 2.2, y + 0.5, x - 0.8, y + 2.3, 0.7),
    segment(pageNumber, startIndex + 1, x - 0.8, y + 2.3, x + 2.2, y - 2.3, 0.7),
  ];
}

function image(pageNumber, index, x, y) {
  return { id: `p${pageNumber}:image:${index}`, pageNumber, opIndex: index, resourceId: 'tick', x: x - 4, y: y - 4, width: 8, height: 8, transform: [8, 0, 0, 8, x - 4, y - 4] };
}
