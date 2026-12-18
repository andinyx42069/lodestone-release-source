import type { BehaviorPdfGeometryDocument, BehaviorPdfGeometryPage, PdfPositionedTextItem } from './behaviorGeometry.js';
import { collapseWhitespace } from './normalize.js';
import { parseReportMetadata } from './reportMetadata.js';

export interface PreparedBehaviorGeometryDocument {
  /** Full source text and physical page count/numbering remain unchanged. */
  document: BehaviorPdfGeometryDocument;
  /** Positively recognized, non-clinical trailing parameter pages only. */
  metadataPageNumbers: number[];
  /** Fixed source-layout diagnostics; never include printed filter contents. */
  diagnostics?: Array<{ code: 'behavior-document.filtered-report'; severity: 'error'; pageNumber: number }>;
}

const TITLE = 'Behavior Monitoring and Interventions Report';
const TOLERANCE = 2;

/**
 * PCC can append one parameter-only page after its observation tables. Recognize
 * only the two observed, complete schemas. Unknown, blank, partial-table or
 * extra-content pages stay in the geometry document and therefore fail the
 * unchanged 65-column resolver. No report text or identity is logged or stored.
 */
export function prepareBehaviorGeometryDocument(document: BehaviorPdfGeometryDocument): PreparedBehaviorGeometryDocument {
  const unchanged = (): PreparedBehaviorGeometryDocument => ({ document, metadataPageNumbers: [] });
  if (!Number.isInteger(document.pageCount) || document.pageCount < 2 || document.pages.length !== document.pageCount) return unchanged();
  const ordered = [...document.pages].sort((left, right) => left.pageNumber - right.pageNumber);
  if (ordered.some((page, index) => page.pageNumber !== index + 1)) return unchanged();
  const first = ordered[0], last = ordered[ordered.length - 1];
  if (!isParameterPage(last, first, document.pageCount)) {
    return hasAdditionalFilters(last, first, document.pageCount)
      ? { ...unchanged(), diagnostics: [{ code: 'behavior-document.filtered-report', severity: 'error', pageNumber: last.pageNumber }] }
      : unchanged();
  }
  return {
    document: { ...document, pages: document.pages.filter((page) => page !== last) },
    metadataPageNumbers: [last.pageNumber],
  };
}

function parameterFrame(page: BehaviorPdfGeometryPage, first: BehaviorPdfGeometryPage, physicalPageCount: number): { items: PdfPositionedTextItem[]; core: PdfPositionedTextItem[] } | undefined {
  if (!near(page.width, 792) || !near(page.height, 612) || page.images.length !== 0 || page.segments.length !== 1) return undefined;
  const line = page.segments[0];
  if (!line.stroked || !near(Math.min(line.x1, line.x2), 20) || !near(Math.max(line.x1, line.x2), 772)
    || !near(line.y1, 57) || !near(line.y2, 57) || Math.abs(line.y2 - line.y1) > 0.75) return undefined;
  const items = page.textItems.filter((item) => collapseWhitespace(item.text));
  if (items.some((item) => !withinPage(item, page))) return undefined;
  const one = (x: number, y: number, accepts: (value: string) => boolean): PdfPositionedTextItem | undefined => {
    const matches = items.filter((item) => near(item.x, x) && near(item.y, y) && accepts(collapseWhitespace(item.text)));
    return matches.length === 1 ? matches[0] : undefined;
  };
  const title = one(20, 33, (value) => value === TITLE);
  const user = one(20, 49, (value) => /^User\s*:\s*\S(?:.*\S)?$/i.test(value));
  const facility = one(590, 32, (value) => /^Facility\s+Code\s*:\s*\S(?:.*\S)?$/i.test(value));
  const footer = one(699, 587, (value) => {
    const match = /^Page\s+(\d+)\s+of\s+(\d+)$/i.exec(value);
    return !!match && Number(match[1]) === page.pageNumber && Number(match[2]) === physicalPageCount;
  });
  if (!title || !user || !facility || !footer) return undefined;
  const firstText = new Set(first.textItems.map((item) => collapseWhitespace(item.text)));
  if (!firstText.has(TITLE) || !firstText.has(collapseWhitespace(user.text)) || !firstText.has(collapseWhitespace(facility.text))) return undefined;
  return { items, core: [title, user, facility, footer] };
}

function isParameterPage(page: BehaviorPdfGeometryPage, first: BehaviorPdfGeometryPage, physicalPageCount: number): boolean {
  const frame = parameterFrame(page, first, physicalPageCount);
  if (!frame || frame.items.length !== 4 && frame.items.length !== 7) return false;
  const { items } = frame, consumed = [...frame.core];
  const one = (x: number, y: number, accepts: (value: string) => boolean): PdfPositionedTextItem | undefined => {
    const matches = items.filter((item) => near(item.x, x) && near(item.y, y) && accepts(collapseWhitespace(item.text)));
    return matches.length === 1 ? matches[0] : undefined;
  };
  if (items.length === 7) {
    const filters = one(20, 81, (value) => value === 'Filters');
    const label = one(20, 103, (value) => value === 'Date Range:');
    const range = one(20, 125, (value) => !!parseReportMetadata(`Date Range:\n${value}`, { family: 'behavior-monitoring' }).coverage);
    if (!filters || !label || !range) return false;
    consumed.push(filters, label, range);
  }
  return new Set(consumed).size === items.length && items.every((item) => consumed.includes(item));
}

function hasAdditionalFilters(page: BehaviorPdfGeometryPage, first: BehaviorPdfGeometryPage, physicalPageCount: number): boolean {
  const frame = parameterFrame(page, first, physicalPageCount);
  if (!frame) return false;
  const headings = frame.items.filter(item => near(item.x, 20) && near(item.y, 81) && collapseWhitespace(item.text) === 'Filters');
  if (headings.length !== 1) return false;
  const body = frame.items.filter(item => !frame.core.includes(item) && item !== headings[0]);
  const labels = body.filter(item => near(item.x, 20) && near(item.y, 103) && collapseWhitespace(item.text) === 'Date Range:');
  // The date-value slot remains a date slot even when malformed: that is a
  // layout/range error, not evidence of an extra filter. Extra source ink below
  // the validated Filters heading is never stripped or silently imported.
  const dateItems = labels.length === 1 ? body.filter(item => near(item.x, 20) && near(item.y, 125) && !/\b[A-Za-z][A-Za-z ]{0,50}:/.test(item.text)) : [];
  return body.some(item => !labels.includes(item) && !dateItems.includes(item) && item.y > 83 && item.y < 580);
}

function near(actual: number, expected: number): boolean {
  return Number.isFinite(actual) && Math.abs(actual - expected) <= TOLERANCE;
}

function withinPage(item: PdfPositionedTextItem, page: BehaviorPdfGeometryPage): boolean {
  return [item.x, item.y, item.width, item.height, item.rotation].every(Number.isFinite)
    && item.x >= 0 && item.y >= 0 && item.width >= 0 && item.height > 0
    && item.x + item.width <= page.width + TOLERANCE && item.y + item.height <= page.height + TOLERANCE
    && Math.abs(item.rotation) <= 1;
}
