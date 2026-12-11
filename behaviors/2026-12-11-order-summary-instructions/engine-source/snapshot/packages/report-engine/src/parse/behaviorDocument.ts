import type { BehaviorPdfGeometryDocument, BehaviorPdfGeometryPage, PdfPositionedTextItem } from './behaviorGeometry.js';
import { collapseWhitespace } from './normalize.js';
import { parseReportMetadata } from './reportMetadata.js';

export interface PreparedBehaviorGeometryDocument {
  /** Full source text and physical page count/numbering remain unchanged. */
  document: BehaviorPdfGeometryDocument;
  /** Positively recognized, non-clinical trailing parameter pages only. */
  metadataPageNumbers: number[];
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
  if (!isParameterPage(last, first, document.pageCount)) return unchanged();
  return {
    document: { ...document, pages: document.pages.filter((page) => page !== last) },
    metadataPageNumbers: [last.pageNumber],
  };
}

function isParameterPage(page: BehaviorPdfGeometryPage, first: BehaviorPdfGeometryPage, physicalPageCount: number): boolean {
  if (!near(page.width, 792) || !near(page.height, 612) || page.images.length !== 0 || page.segments.length !== 1) return false;
  const line = page.segments[0];
  if (!line.stroked || !near(Math.min(line.x1, line.x2), 20) || !near(Math.max(line.x1, line.x2), 772)
    || !near(line.y1, 57) || !near(line.y2, 57) || Math.abs(line.y2 - line.y1) > 0.75) return false;
  const items = page.textItems.filter((item) => collapseWhitespace(item.text));
  if (items.length !== 4 && items.length !== 7) return false;
  if (items.some((item) => !withinPage(item, page))) return false;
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
  if (!title || !user || !facility || !footer) return false;
  const firstText = new Set(first.textItems.map((item) => collapseWhitespace(item.text)));
  if (!firstText.has(TITLE) || !firstText.has(collapseWhitespace(user.text)) || !firstText.has(collapseWhitespace(facility.text))) return false;
  const consumed = [title, user, facility, footer];
  if (items.length === 7) {
    const filters = one(20, 81, (value) => value === 'Filters');
    const label = one(20, 103, (value) => value === 'Date Range:');
    const range = one(20, 125, (value) => !!parseReportMetadata(`Date Range:\n${value}`, { family: 'behavior-monitoring' }).coverage);
    if (!filters || !label || !range) return false;
    consumed.push(filters, label, range);
  }
  return new Set(consumed).size === items.length && items.every((item) => consumed.includes(item));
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
