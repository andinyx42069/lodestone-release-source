import { collapseWhitespace, slug } from './normalize.js';

export type PdfMatrix = readonly [number, number, number, number, number, number];

export interface PdfPositionedTextItem {
  id: string;
  pageNumber: number;
  text: string;
  x: number;
  y: number;
  width: number;
  height: number;
  transform: PdfMatrix;
  rotation: number;
}

export interface PdfGeometrySegment {
  id: string;
  pageNumber: number;
  opIndex: number;
  pathIndex: number;
  x1: number;
  y1: number;
  x2: number;
  y2: number;
  lineWidth: number;
  stroked: boolean;
}

export interface PdfGeometryImagePlacement {
  id: string;
  pageNumber: number;
  opIndex: number;
  resourceId: string;
  x: number;
  y: number;
  width: number;
  height: number;
  transform: PdfMatrix;
}

export interface BehaviorPdfGeometryPage {
  pageNumber: number;
  width: number;
  height: number;
  rotation: number;
  textItems: PdfPositionedTextItem[];
  segments: PdfGeometrySegment[];
  images: PdfGeometryImagePlacement[];
}

export interface BehaviorPdfGeometryDocument {
  fileName?: string;
  pageCount: number;
  text: string;
  pages: BehaviorPdfGeometryPage[];
}

export interface BehaviorInterventionSelection {
  intervention: string;
  outcome: string;
}

export interface BehaviorGeometryObservation {
  facility: string;
  reportGeneratedAt: string;
  residentName: string;
  residentMrn: string;
  location: string;
  effectiveDate: string;
  documentedDate: string;
  documentedBy: string;
  behaviors: string[];
  interventions: BehaviorInterventionSelection[];
  sourcePage: number;
  rowIndex: number;
  observationKey: string;
  diagnosticCodes: string[];
}

export type BehaviorGeometryDiagnosticSeverity = 'info' | 'warning' | 'error';

export interface BehaviorGeometryDiagnostic {
  code: string;
  severity: BehaviorGeometryDiagnosticSeverity;
  message: string;
  fileName?: string;
  pageNumber: number;
  residentName?: string;
  residentMrn?: string;
  rowIndex?: number;
  rowBounds?: { top: number; bottom: number };
  mark?: { id: string; kind: 'image' | 'vector-tick'; x: number; y: number };
  candidateColumn?: string;
  reason?: string;
}

export interface BehaviorGeometryPageDiagnostic {
  pageNumber: number;
  residentName?: string;
  residentMrn?: string;
  rowCount: number;
  detectedColumnCount: number;
  markCandidateCount: number;
  assignedMarkCount: number;
  outcomeTextCount: number;
  status: 'parsed' | 'warning' | 'error';
  diagnosticCodes: string[];
}

export interface BehaviorGeometryParseResult {
  facility: string;
  reportGeneratedAt: string;
  observations: BehaviorGeometryObservation[];
  diagnostics: BehaviorGeometryDiagnostic[];
  pages: BehaviorGeometryPageDiagnostic[];
}

type GridColumnKind = 'documentation' | 'behavior' | 'intervention';

interface GridColumn {
  index: number;
  kind: GridColumnKind;
  label: string;
  left: number;
  right: number;
  selectable: boolean;
}

interface ObservationBand {
  rowIndex: number;
  top: number;
  bottom: number;
  effectiveAnchor: PdfPositionedTextItem;
}

interface ResidentContext {
  name: string;
  mrn: string;
  location: string;
}

interface MarkCandidate {
  id: string;
  kind: 'image' | 'vector-tick';
  x: number;
  y: number;
  width: number;
  height: number;
}

const DOCUMENTATION_LABELS = ['Effective Date', 'Documented Date', 'Documented By'] as const;

export const BEHAVIOR_COLUMN_LABELS = [
  'No Behaviors Observed',
  'Physical Behaviors Directed At Others',
  'Grabbing Others',
  'Hitting Others',
  'Kicking Others',
  'Pushing Others',
  'Physically Aggressive Towards Others',
  'Scratching Others',
  'Verbal Behaviors Directed At Others',
  'Accusing of Others',
  'Cursing at Others',
  'Express Frustration/Anger at Others',
  'Screaming at Others',
  'Threatening Others',
  'Socially Inappropriate Behaviors',
  'Disruptive Sounds',
  'Disrobing in Public',
  "Entering Other Resident's Room/Personal Space",
  'Public Sexual Acts',
  'Repetitive Motions',
  'Rummaging',
  'Spitting',
  'Throwing/Smearing Food',
  'Throwing/Smearing Bodily Waste',
  'Other Behaviors Not Directed At Others',
  'Agitated',
  'Anxious, Restless',
  'Delusions',
  'Elopement, Exit Seeking',
  'Experiencing Something Not There (Hear, See, Smell, Taste, Touch)',
  'Hallucinations',
  'Hitting Self',
  'Hoarding',
  'Insomnia, Not Sleeping',
  'Neglecting Self Care',
  'Pacing',
  'Panic',
  'Picking At Self',
  'Refusing Care',
  'Sad, Tearful',
  'Scratching Self',
  'Screaming Not At Others',
  'Self Injury',
  'Verbalizing Persistent Beliefs That Are Not True',
  'Wandering',
  'Withdrawn/Isolating',
  'Resident Not Available',
  'Resident Refused',
  'Not Applicable',
] as const;

export const BEHAVIOR_CATEGORY_LABELS = [
  'Physical Behaviors Directed At Others',
  'Verbal Behaviors Directed At Others',
  'Socially Inappropriate Behaviors',
  'Other Behaviors Not Directed At Others',
] as const;

export const INTERVENTION_COLUMN_LABELS = [
  'No Interventions Attempted',
  'Redirect',
  'Remove from Situation/Ensure Resident Safety',
  'Provide Calm Environment (low lighting, quiet)',
  'Meaningful Activity',
  'Reapproach',
  '1:1',
  'Offer Food/Drink',
  'Toilet',
  'Provide Comfort(massage, reposition, heat/cold)',
  'Resident Not Available',
  'Resident Refused',
  'Not Applicable',
] as const;

export const BEHAVIOR_OUTCOME_LABELS = [
  'Same (unchanged)',
  'Better (improved)',
  'Worsened',
  'Unable to Determine',
] as const;

const BEHAVIOR_CATEGORIES = new Set<string>(BEHAVIOR_CATEGORY_LABELS);
const OUTCOME_BY_NORMALIZED_LABEL = new Map(BEHAVIOR_OUTCOME_LABELS.map((label) => [normalizeLabel(label), label]));

export function multiplyPdfMatrices(left: PdfMatrix, right: PdfMatrix): PdfMatrix {
  return [
    left[0] * right[0] + left[2] * right[1],
    left[1] * right[0] + left[3] * right[1],
    left[0] * right[2] + left[2] * right[3],
    left[1] * right[2] + left[3] * right[3],
    left[0] * right[4] + left[2] * right[5] + left[4],
    left[1] * right[4] + left[3] * right[5] + left[5],
  ];
}

export function transformPdfPoint(matrix: PdfMatrix, x: number, y: number): { x: number; y: number } {
  return {
    x: matrix[0] * x + matrix[2] * y + matrix[4],
    y: matrix[1] * x + matrix[3] * y + matrix[5],
  };
}

export function detectVectorTickMarks(segments: readonly PdfGeometrySegment[]): MarkCandidate[] {
  const diagonal = segments.filter((segment) => {
    if (!segment.stroked || segment.lineWidth < 0.35 || segment.lineWidth > 1.5) return false;
    const dx = segment.x2 - segment.x1;
    const dy = segment.y2 - segment.y1;
    const length = Math.hypot(dx, dy);
    return length >= 1.2 && length <= 8 && Math.abs(dx) >= 0.6 && Math.abs(dy) >= 0.6;
  });
  const used = new Set<string>();
  const marks: MarkCandidate[] = [];

  for (const first of diagonal) {
    if (used.has(first.id)) continue;
    let best: { second: PdfGeometrySegment; joinDistance: number } | undefined;
    for (const second of diagonal) {
      if (second.id === first.id || used.has(second.id)) continue;
      const joinDistance = minimumEndpointDistance(first, second);
      if (joinDistance > 1) continue;
      const firstSlope = Math.sign((first.x2 - first.x1) * (first.y2 - first.y1));
      const secondSlope = Math.sign((second.x2 - second.x1) * (second.y2 - second.y1));
      if (firstSlope === secondSlope) continue;
      if (!best || joinDistance < best.joinDistance) best = { second, joinDistance };
    }
    if (!best) continue;

    const second = best.second;
    const xs = [first.x1, first.x2, second.x1, second.x2];
    const ys = [first.y1, first.y2, second.y1, second.y2];
    const left = Math.min(...xs);
    const right = Math.max(...xs);
    const top = Math.min(...ys);
    const bottom = Math.max(...ys);
    if (right - left > 10 || bottom - top > 10) continue;

    used.add(first.id);
    used.add(second.id);
    marks.push({
      id: `vector:${first.id}+${second.id}`,
      kind: 'vector-tick',
      x: (left + right) / 2,
      y: (top + bottom) / 2,
      width: right - left,
      height: bottom - top,
    });
  }

  return marks;
}

export function resolveBehaviorGeometry(document: BehaviorPdfGeometryDocument): BehaviorGeometryParseResult {
  const diagnostics: BehaviorGeometryDiagnostic[] = [];
  const pageDiagnostics: BehaviorGeometryPageDiagnostic[] = [];
  const observations: BehaviorGeometryObservation[] = [];
  const firstPage = document.pages[0];
  const facility = firstPage ? findFacility(firstPage.textItems) : '';
  const reportGeneratedAt = firstPage ? findReportGeneratedAt(firstPage.textItems) : '';
  let resident: ResidentContext | undefined;

  for (const page of [...document.pages].sort((left, right) => left.pageNumber - right.pageNumber)) {
    const pageDiagnosticStart = diagnostics.length;
    const pageResident = findResident(page.textItems);
    if (pageResident) resident = pageResident;

    const columns = detectGridColumns(page);
    const documentationColumns = columns.filter((column) => column.kind === 'documentation');
    const selectionColumns = columns.filter((column) => column.kind !== 'documentation');
    if (columns.length !== 65) {
      diagnostics.push(buildDiagnostic(document, page.pageNumber, {
        code: 'behavior-geometry.column-count',
        severity: 'error',
        message: `Expected 65 report columns but resolved ${columns.length}.`,
        resident,
        reason: 'column-grid-incomplete',
      }));
    }

    const bands = detectObservationBands(page, documentationColumns[0]);
    const marks = detectPageMarks(page);
    const outcomeItems = page.textItems.filter((item) => OUTCOME_BY_NORMALIZED_LABEL.has(normalizeLabel(item.text)));
    const isEmptyReportPage = columns.length === 65 && bands.length === 0 && marks.length === 0 && outcomeItems.length === 0;
    if (!resident && !isEmptyReportPage) {
      diagnostics.push(buildDiagnostic(document, page.pageNumber, {
        code: 'behavior-geometry.resident-unresolved',
        severity: 'error',
        message: 'No resident header was available for this page or a preceding continuation page.',
        reason: 'resident-header-missing',
      }));
    }
    if (bands.length === 0 && !isEmptyReportPage) {
      diagnostics.push(buildDiagnostic(document, page.pageNumber, {
        code: 'behavior-geometry.rows-unresolved',
        severity: 'error',
        message: 'No observation row bands could be resolved from the Effective Date column.',
        resident,
        reason: 'effective-date-row-missing',
      }));
    }

    const assignedMarkIds = new Set<string>();

    for (const band of bands) {
      const rowDiagnosticStart = diagnostics.length;
      const effectiveDate = documentationColumns[0]
        ? readDocumentationCell(page.textItems, documentationColumns[0], band, true)
        : '';
      const documentedDate = documentationColumns[1]
        ? readDocumentationCell(page.textItems, documentationColumns[1], band, true)
        : '';
      const documentedBy = documentationColumns[2]
        ? readDocumentationCell(page.textItems, documentationColumns[2], band, false)
        : '';
      const selectedBehaviors: Array<{ index: number; label: string }> = [];
      const selectedInterventions = new Map<number, BehaviorInterventionSelection>();

      for (const mark of marks.filter((candidate) => pointInBand(candidate.y, band))) {
        const matches = selectionColumns.filter((column) => pointInColumn(mark.x, column));
        if (matches.length !== 1) {
          diagnostics.push(buildDiagnostic(document, page.pageNumber, {
            code: matches.length === 0 ? 'behavior-geometry.mark-outside-column' : 'behavior-geometry.mark-column-ambiguous',
            severity: 'error',
            message: matches.length === 0
              ? 'A detected mark did not fall inside a behavior or intervention column.'
              : 'A detected mark intersected more than one report column.',
            resident,
            row: band,
            mark,
            reason: matches.length === 0 ? 'no-column-match' : 'multiple-column-matches',
          }));
          continue;
        }

        const column = matches[0];
        if (!column.selectable) {
          diagnostics.push(buildDiagnostic(document, page.pageNumber, {
            code: 'behavior-geometry.category-column-selected',
            severity: 'error',
            message: `A detected mark fell in the non-selectable category heading column “${column.label}”.`,
            resident,
            row: band,
            mark,
            candidateColumn: column.label,
            reason: 'category-heading-is-not-a-clinical-selection',
          }));
          continue;
        }

        assignedMarkIds.add(mark.id);
        if (column.kind === 'behavior') {
          selectedBehaviors.push({ index: column.index, label: column.label });
        } else {
          selectedInterventions.set(column.index, {
            intervention: column.label,
            outcome: selectedInterventions.get(column.index)?.outcome || '',
          });
        }
      }

      for (const item of outcomeItems.filter((candidate) => pointInBand(candidate.y, band))) {
        const matches = selectionColumns.filter((column) => column.kind === 'intervention' && pointInColumn(item.x, column));
        if (matches.length !== 1) {
          diagnostics.push(buildDiagnostic(document, page.pageNumber, {
            code: 'behavior-geometry.outcome-unassigned',
            severity: 'error',
            message: `Outcome text “${item.text}” could not be assigned to exactly one intervention cell.`,
            resident,
            row: band,
            reason: matches.length === 0 ? 'no-intervention-column-match' : 'multiple-intervention-column-matches',
          }));
          continue;
        }
        const column = matches[0];
        const outcome = OUTCOME_BY_NORMALIZED_LABEL.get(normalizeLabel(item.text)) || item.text;
        const existing = selectedInterventions.get(column.index);
        if (existing && existing.outcome && existing.outcome !== outcome) {
          diagnostics.push(buildDiagnostic(document, page.pageNumber, {
            code: 'behavior-geometry.outcome-conflict',
            severity: 'error',
            message: `Intervention “${column.label}” carried more than one outcome in one observation row.`,
            resident,
            row: band,
            candidateColumn: column.label,
            reason: `${existing.outcome} | ${outcome}`,
          }));
          continue;
        }
        selectedInterventions.set(column.index, { intervention: column.label, outcome });
      }

      if (!effectiveDate) {
        diagnostics.push(buildDiagnostic(document, page.pageNumber, {
          code: 'behavior-geometry.effective-date-unresolved',
          severity: 'error',
          message: 'The observation row was detected but its effective date/time could not be reconstructed.',
          resident,
          row: band,
          reason: 'effective-date-cell-empty',
        }));
      }
      if (!documentedDate) {
        diagnostics.push(buildDiagnostic(document, page.pageNumber, {
          code: 'behavior-geometry.documented-date-unresolved',
          severity: 'warning',
          message: 'The observation row has no resolved documented date/time.',
          resident,
          row: band,
          reason: 'documented-date-cell-empty',
        }));
      }
      if (!documentedBy) {
        diagnostics.push(buildDiagnostic(document, page.pageNumber, {
          code: 'behavior-geometry.documented-by-unresolved',
          severity: 'warning',
          message: 'The observation row has no resolved documented-by value.',
          resident,
          row: band,
          reason: 'documented-by-cell-empty',
        }));
      }
      if (selectedBehaviors.length === 0) {
        diagnostics.push(buildDiagnostic(document, page.pageNumber, {
          code: 'behavior-geometry.behavior-selection-empty',
          severity: 'warning',
          message: 'No behavior selection was resolved for this observation row.',
          resident,
          row: band,
          reason: 'no-behavior-mark',
        }));
      }
      if (selectedInterventions.size === 0) {
        diagnostics.push(buildDiagnostic(document, page.pageNumber, {
          code: 'behavior-geometry.intervention-selection-empty',
          severity: 'warning',
          message: 'No intervention selection or intervention-cell outcome was resolved for this observation row.',
          resident,
          row: band,
          reason: 'no-intervention-mark-or-outcome',
        }));
      }

      if (resident && effectiveDate) {
        const behaviors = uniqueByIndex(selectedBehaviors).map((entry) => entry.label);
        const interventions = [...selectedInterventions.entries()]
          .sort(([left], [right]) => left - right)
          .map(([, selection]) => selection);
        const rowDiagnostics = diagnostics.slice(rowDiagnosticStart);
        observations.push({
          facility,
          reportGeneratedAt,
          residentName: resident.name,
          residentMrn: resident.mrn,
          location: resident.location,
          effectiveDate,
          documentedDate,
          documentedBy,
          behaviors,
          interventions,
          sourcePage: page.pageNumber,
          rowIndex: band.rowIndex,
          observationKey: buildObservationKey(resident.mrn, resident.name, effectiveDate, documentedDate, documentedBy, behaviors, interventions),
          diagnosticCodes: uniqueStrings(rowDiagnostics.map((diagnostic) => diagnostic.code)),
        });
      }
    }

    for (const mark of marks.filter((candidate) => !assignedMarkIds.has(candidate.id))) {
      const alreadyDiagnosed = diagnostics.slice(pageDiagnosticStart).some((diagnostic) => diagnostic.mark?.id === mark.id);
      if (alreadyDiagnosed) continue;
      diagnostics.push(buildDiagnostic(document, page.pageNumber, {
        code: 'behavior-geometry.mark-outside-row',
        severity: 'error',
        message: 'A detected mark did not fall inside any resolved observation row.',
        resident,
        mark,
        reason: 'no-row-match',
      }));
    }

    const pageDiagnosticsForPage = diagnostics.slice(pageDiagnosticStart);
    pageDiagnostics.push({
      pageNumber: page.pageNumber,
      residentName: resident?.name,
      residentMrn: resident?.mrn,
      rowCount: bands.length,
      detectedColumnCount: columns.length,
      markCandidateCount: marks.length,
      assignedMarkCount: assignedMarkIds.size,
      outcomeTextCount: outcomeItems.length,
      status: pageDiagnosticsForPage.some((diagnostic) => diagnostic.severity === 'error')
        ? 'error'
        : pageDiagnosticsForPage.some((diagnostic) => diagnostic.severity === 'warning')
          ? 'warning'
          : 'parsed',
      diagnosticCodes: uniqueStrings(pageDiagnosticsForPage.map((diagnostic) => diagnostic.code)),
    });
  }

  return { facility, reportGeneratedAt, observations, diagnostics, pages: pageDiagnostics };
}

function detectGridColumns(page: BehaviorPdfGeometryPage): GridColumn[] {
  const boundaries = clusterCoordinates(page.segments
    .filter((segment) => Math.abs(segment.x2 - segment.x1) <= 0.75 && Math.abs(segment.y2 - segment.y1) >= 15)
    .map((segment) => (segment.x1 + segment.x2) / 2), 0.75);
  const columns: GridColumn[] = [];
  const definitions: Array<{ kind: GridColumnKind; label: string; selectable: boolean }> = [
    ...DOCUMENTATION_LABELS.map((label) => ({ kind: 'documentation' as const, label, selectable: false })),
    ...BEHAVIOR_COLUMN_LABELS.map((label) => ({ kind: 'behavior' as const, label, selectable: !BEHAVIOR_CATEGORIES.has(label) })),
    ...INTERVENTION_COLUMN_LABELS.map((label) => ({ kind: 'intervention' as const, label, selectable: true })),
  ];
  let previousAnchor = Number.NEGATIVE_INFINITY;

  for (const [index, definition] of definitions.entries()) {
    const item = findColumnHeaderAnchor(page.textItems, definition, previousAnchor);
    if (!item) continue;
    previousAnchor = item.x;
    const left = [...boundaries].reverse().find((boundary) => boundary < item.x - 0.5);
    const right = boundaries.find((boundary) => boundary > item.x + 0.5);
    if (left == null || right == null || right - left < 4 || right - left > 50) continue;
    columns.push({ index, ...definition, left, right });
  }

  return columns;
}

function findColumnHeaderAnchor(
  items: readonly PdfPositionedTextItem[],
  definition: { kind: GridColumnKind; label: string },
  previousAnchor: number,
): PdfPositionedTextItem | undefined {
  const eligible = items
    .filter((candidate) => candidate.x > previousAnchor + 0.5)
    .sort((left, right) => left.x - right.x);
  const exact = eligible.find((candidate) => normalizeLabel(candidate.text) === normalizeLabel(definition.label));
  if (exact || definition.kind !== 'documentation') return exact;

  // PCC can emit these compact two-line headers as one item or as
  // Effective/Date and Documented/Date|By fragments. Ordered X matching
  // disambiguates the two Documented columns.
  const firstToken = normalizeLabel(definition.label.split(' ')[0]);
  return eligible.find((candidate) => normalizeLabel(candidate.text) === firstToken);
}

function detectObservationBands(page: BehaviorPdfGeometryPage, effectiveColumn: GridColumn | undefined): ObservationBand[] {
  if (!effectiveColumn) return [];
  const horizontalBoundaries = clusterCoordinates(page.segments
    .filter((segment) => Math.abs(segment.y2 - segment.y1) <= 0.75 && Math.abs(segment.x2 - segment.x1) >= 20)
    .map((segment) => (segment.y1 + segment.y2) / 2), 0.75);
  const anchors = page.textItems
    .filter((item) => item.x > effectiveColumn.left && item.x < effectiveColumn.right)
    .filter((item) => Math.abs(normalizeAngle(item.rotation)) <= 10)
    .filter((item) => /^\d{1,2}\/\d{1,2}\/(?:\d{2,4})?/.test(collapseWhitespace(item.text)))
    .sort((left, right) => left.y - right.y);
  const bands: ObservationBand[] = [];

  for (const anchor of anchors) {
    const top = [...horizontalBoundaries].reverse().find((boundary) => boundary < anchor.y - 1);
    const bottom = horizontalBoundaries.find((boundary) => boundary > anchor.y + 1);
    if (top == null || bottom == null || bottom - top < 12 || bottom - top > 160) continue;
    if (bands.some((band) => Math.abs(band.top - top) <= 1 && Math.abs(band.bottom - bottom) <= 1)) continue;
    bands.push({ rowIndex: bands.length + 1, top, bottom, effectiveAnchor: anchor });
  }

  return bands;
}

function detectPageMarks(page: BehaviorPdfGeometryPage): MarkCandidate[] {
  const imageMarks = page.images
    .filter((image) => image.width >= 2 && image.height >= 2 && image.width <= 14 && image.height <= 14)
    .map((image) => ({
      id: `image:${image.id}`,
      kind: 'image' as const,
      x: image.x + image.width / 2,
      y: image.y + image.height / 2,
      width: image.width,
      height: image.height,
    }));
  const vectorMarks = detectVectorTickMarks(page.segments);
  const marks: MarkCandidate[] = [];
  for (const candidate of [...imageMarks, ...vectorMarks]) {
    if (marks.some((mark) => Math.hypot(mark.x - candidate.x, mark.y - candidate.y) <= 2)) continue;
    marks.push(candidate);
  }
  return marks;
}

function findResident(items: readonly PdfPositionedTextItem[]): ResidentContext | undefined {
  const residentHeader = /^(.+,.+)\s*\(([A-Za-z0-9][A-Za-z0-9._-]*)\)\s*$/;
  const header = items.find((item) => residentHeader.test(collapseWhitespace(item.text)));
  if (!header) return undefined;
  const match = residentHeader.exec(collapseWhitespace(header.text));
  if (!match) return undefined;
  const sameLine = items
    .filter((item) => item.id !== header.id && Math.abs(item.y - header.y) <= 3 && item.x > header.x)
    .sort((left, right) => left.x - right.x);
  const locationStart = sameLine.findIndex((item) => /^Location\s*:/i.test(item.text));
  const location = locationStart >= 0
    ? collapseWhitespace(sameLine.slice(locationStart).map((item) => item.text.replace(/^Location\s*:\s*/i, '')).join(' '))
    : '';
  return { name: collapseWhitespace(match[1]), mrn: match[2], location };
}

function findFacility(items: readonly PdfPositionedTextItem[]): string {
  const title = items.find((item) => normalizeLabel(item.text) === normalizeLabel('Behavior Monitoring and Interventions Report'));
  if (!title) return '';
  return items
    .filter((item) => item.y < title.y && item.x < title.x + 20 && !/^User\s*:/i.test(item.text))
    .sort((left, right) => right.y - left.y)[0]?.text || '';
}

function findReportGeneratedAt(items: readonly PdfPositionedTextItem[]): string {
  return items.find((item) => /^(Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sep|Oct|Nov|Dec)\s+\d{1,2},\s+\d{4}\s+\d{1,2}:\d{2}\s+(?:AM|PM)$/i.test(collapseWhitespace(item.text)))?.text || '';
}

function readDocumentationCell(
  items: readonly PdfPositionedTextItem[],
  column: GridColumn,
  band: ObservationBand,
  isDate: boolean,
): string {
  const pieces = items
    .filter((item) => item.x > column.left + 1 && item.x < column.right - 1)
    .filter((item) => pointInBand(item.y, band))
    .filter((item) => Math.abs(normalizeAngle(item.rotation)) <= 10)
    .sort((left, right) => left.y - right.y || left.x - right.x)
    .map((item) => collapseWhitespace(item.text))
    .filter(Boolean);
  if (!isDate) return collapseWhitespace(pieces.join(' '));
  return collapseWhitespace(pieces.join(' '))
    .replace(/(\d{1,2}\/\d{1,2}\/)[ ]+(\d{2,4})/, '$1$2')
    .replace(/(\d{2,4})[ ]+(\d{1,2}:\d{2})/, '$1 $2');
}

function buildObservationKey(
  residentMrn: string,
  residentName: string,
  effectiveDate: string,
  documentedDate: string,
  documentedBy: string,
  behaviors: readonly string[],
  interventions: readonly BehaviorInterventionSelection[],
): string {
  const identity = [
    residentMrn || residentName,
    effectiveDate,
    documentedDate,
    documentedBy,
    behaviors.join('|'),
    interventions.map((selection) => `${selection.intervention}=${selection.outcome}`).join('|'),
  ].join('~');
  return `BEH-${slug(residentMrn || residentName)}-${slug(effectiveDate)}-${fnv1a(identity)}`.toUpperCase();
}

function fnv1a(value: string): string {
  let hash = 0x811c9dc5;
  for (let index = 0; index < value.length; index += 1) {
    hash ^= value.charCodeAt(index);
    hash = Math.imul(hash, 0x01000193);
  }
  return (hash >>> 0).toString(16).padStart(8, '0');
}

function buildDiagnostic(
  document: BehaviorPdfGeometryDocument,
  pageNumber: number,
  input: {
    code: string;
    severity: BehaviorGeometryDiagnosticSeverity;
    message: string;
    resident?: ResidentContext;
    row?: ObservationBand;
    mark?: MarkCandidate;
    candidateColumn?: string;
    reason?: string;
  },
): BehaviorGeometryDiagnostic {
  return {
    code: input.code,
    severity: input.severity,
    message: input.message,
    fileName: document.fileName,
    pageNumber,
    residentName: input.resident?.name,
    residentMrn: input.resident?.mrn,
    rowIndex: input.row?.rowIndex,
    rowBounds: input.row ? { top: input.row.top, bottom: input.row.bottom } : undefined,
    mark: input.mark ? { id: input.mark.id, kind: input.mark.kind, x: input.mark.x, y: input.mark.y } : undefined,
    candidateColumn: input.candidateColumn,
    reason: input.reason,
  };
}

function clusterCoordinates(values: readonly number[], tolerance: number): number[] {
  const groups: number[][] = [];
  for (const value of [...values].sort((left, right) => left - right)) {
    const group = groups[groups.length - 1];
    const center = group ? group.reduce((sum, item) => sum + item, 0) / group.length : Number.NaN;
    if (!group || Math.abs(value - center) > tolerance) groups.push([value]);
    else group.push(value);
  }
  return groups.map((group) => group.reduce((sum, item) => sum + item, 0) / group.length);
}

function normalizeLabel(value: string): string {
  return collapseWhitespace(value)
    .replace(/[’‘]/g, "'")
    .replace(/[“”]/g, '"')
    .toLocaleLowerCase();
}

function normalizeAngle(angle: number): number {
  let normalized = angle % 360;
  if (normalized > 180) normalized -= 360;
  if (normalized <= -180) normalized += 360;
  return normalized;
}

function pointInBand(y: number, band: ObservationBand): boolean {
  return y > band.top + 0.5 && y < band.bottom - 0.5;
}

function pointInColumn(x: number, column: GridColumn): boolean {
  return x > column.left + 0.25 && x < column.right - 0.25;
}

function minimumEndpointDistance(first: PdfGeometrySegment, second: PdfGeometrySegment): number {
  return Math.min(
    Math.hypot(first.x1 - second.x1, first.y1 - second.y1),
    Math.hypot(first.x1 - second.x2, first.y1 - second.y2),
    Math.hypot(first.x2 - second.x1, first.y2 - second.y1),
    Math.hypot(first.x2 - second.x2, first.y2 - second.y2),
  );
}

function uniqueByIndex(values: Array<{ index: number; label: string }>): Array<{ index: number; label: string }> {
  const byIndex = new Map(values.map((value) => [value.index, value]));
  return [...byIndex.values()].sort((left, right) => left.index - right.index);
}

function uniqueStrings(values: readonly string[]): string[] {
  return [...new Set(values.filter(Boolean))];
}
