import type { BehaviorPdfGeometryDocument, BehaviorPdfGeometryPage, PdfPositionedTextItem, PdfGeometrySegment } from './behaviorGeometry.js';
import type { OrderListingRow } from './orders.js';
import { parseMedicationDetails } from '../data/psychotropics.js';
import { collapseWhitespace } from './normalize.js';
import { parseReportMetadata, type ReportMetadata } from './reportMetadata.js';

export interface OrderListingGeometryDiagnostic {
  code: string;
  severity: 'error';
  pageNumber: number;
}

export interface OrderListingGeometryRow extends OrderListingRow {
  source: { pageNumber: number; cells: Record<string, string[]> };
}

/** Additive source drawing evidence; ordinary PDF geometry is unchanged. */
export interface OrderDrawingTextResult {
  status: 'parsed' | 'unsupported';
  items: PdfPositionedTextItem[];
  diagnostics: Array<{ code: string }>;
}

export interface OrderListingPdfGeometryPage extends BehaviorPdfGeometryPage {
  orderDrawingText?: OrderDrawingTextResult;
}

export interface OrderListingPdfGeometryDocument extends Omit<BehaviorPdfGeometryDocument, 'pages'> {
  pages: OrderListingPdfGeometryPage[];
}

export interface OrderListingGeometryResult {
  status: 'parsed' | 'error' | 'not-applicable';
  metadata: ReportMetadata;
  rows: OrderListingGeometryRow[];
  diagnostics: OrderListingGeometryDiagnostic[];
  pages: Array<{ pageNumber: number; layout: 'pcc-order-columns' | 'unresolved'; rowCount: number; status: 'parsed' | 'error' }>;
}

type Item = PdfPositionedTextItem;
type ColumnKey = 'residentName' | 'orderSummary' | 'orderId' | 'orderCategory' | 'orderStatus' | 'orderDate' | 'revisionDate' | 'supplyLastOrderDate' | 'supplyReorder' | 'startDate' | 'endDate' | 'discontinuedDate' | 'holdDate' | 'resumeDate';
type Column = { key: ColumnKey; label: string; x: number; top: number; bottom: number; items: Item[] };
type Header = { columns: Column[]; top: number; bottom: number; ids: Set<string>; metadata: ReportMetadata; dateText: string; time: string; user?: string; facilityCode?: string; filters?: string[]; variant: string };
type Fail = (code: string) => void;
type Rectangle = { left: number; right: number; top: number; bottom: number };
type Band = { top: number; bottom: number; cells: Item[][] };

const TOLERANCE = 2;
const PATH_TOLERANCE = 0.05;
const TITLE = 'Order Listing Report';
const PRINTED_DATE = '(\\d{1,2}/\\d{1,2}/\\d{4})';
// Same explicit date forms as reportMetadata, with the entire printed header
// value anchored here before that unchanged neutral parser projects the date.
const HEADER_DATE = '((?:\\d{1,2}/\\d{1,2}/\\d{4}|\\d{4}-\\d{2}-\\d{2}|(?:Jan(?:uary)?|Feb(?:ruary)?|Mar(?:ch)?|Apr(?:il)?|May|Jun(?:e)?|Jul(?:y)?|Aug(?:ust)?|Sep(?:tember)?|Oct(?:ober)?|Nov(?:ember)?|Dec(?:ember)?)\\.?\\s+\\d{1,2},?\\s+\\d{4}))';
const PRINTED_CLOCK = '(?:\\s+(\\d{1,2}):(\\d{2})(?::(\\d{2}))?(?:\\s*([AP]M))?)?';
// The unchanged text parser's declared PCC field vocabulary. These validate
// typed source cells; they do not infer medication status from summary words.
const CATEGORIES = new Set(['Other', 'Pharmacy', 'Laboratory', 'Diagnostic', 'Dietary - Diet', 'Dietary - Supplements', 'Enteral - Feed'].map(value => value.toLowerCase()));
const STATUSES = new Set(['Pending Clinical Review', 'Pending Confirmation', 'Discontinued', 'Completed', 'Struck out', 'Active', 'On hold'].map(value => value.toLowerCase()));
const LABELS: Record<ColumnKey, string> = {
  residentName: 'Resident Name', orderSummary: 'Order Summary', orderId: 'Order ID', orderCategory: 'Order Category',
  orderStatus: 'Order Status', orderDate: 'Order Date', revisionDate: 'Revision Date', supplyLastOrderDate: 'Supply Last Order Date',
  supplyReorder: 'Supply Reorder', startDate: 'Start Date', endDate: 'End Date', discontinuedDate: 'Discontinued Date',
  holdDate: 'Hold Date', resumeDate: 'Resume Date',
};
const VARIANTS: Record<string, ColumnKey[]> = {
  basic: ['residentName', 'orderSummary', 'orderCategory', 'orderStatus', 'revisionDate', 'supplyLastOrderDate', 'supplyReorder'],
  'with-id': ['residentName', 'orderSummary', 'orderId', 'orderCategory', 'orderStatus', 'revisionDate', 'supplyLastOrderDate', 'supplyReorder'],
  'with-order-date': ['residentName', 'orderSummary', 'orderId', 'orderCategory', 'orderStatus', 'orderDate', 'revisionDate', 'supplyReorder'],
  'id-only': ['residentName', 'orderId', 'orderStatus', 'orderDate', 'startDate', 'endDate', 'discontinuedDate', 'holdDate', 'resumeDate', 'revisionDate'],
};

/**
 * Strict, source-owned PCC Order Listing intake. All physical pages must resolve
 * before any resident, order or building metadata is returned. Filename hints,
 * order words and medication dictionaries never establish table boundaries.
 * Diagnostics contain fixed codes and physical page numbers only.
 */
export function resolveOrderListingGeometry(document: OrderListingPdfGeometryDocument): OrderListingGeometryResult {
  const empty = (status: OrderListingGeometryResult['status']): OrderListingGeometryResult => ({ status, metadata: {}, rows: [], diagnostics: [], pages: [] });
  const titlePresent = document.pages.some(page => page.textItems.some(item => clean(item.text).toLowerCase() === TITLE.toLowerCase()));
  if (!titlePresent && !/\border\s+listing\s+report\b/i.test(clean(document.text))) return empty('not-applicable');
  const result = empty('error');
  const headers: Header[] = [];
  const rows: OrderListingGeometryRow[] = [];
  const fail = (pageNumber: number, code: string): void => { result.diagnostics.push({ code: 'orders-geometry.' + code, severity: 'error', pageNumber }); };
  if (!Number.isInteger(document.pageCount) || document.pageCount < 1 || document.pageCount !== document.pages.length) fail(0, 'page-count');
  const allIds = new Set<string>();
  for (const [index, page] of document.pages.entries()) {
    const start = result.diagnostics.length;
    let header: Header | undefined;
    let pageRows: OrderListingGeometryRow[] = [];
    const drawingItems = page.orderDrawingText?.items ?? [];
    if (page.pageNumber !== index + 1 || !validPage(page) || !validDrawingPage(page) || [...page.textItems, ...drawingItems].some(item => allIds.has(item.id))) fail(index + 1, 'invalid-page');
    else {
      [...page.textItems, ...drawingItems].forEach(item => allIds.add(item.id));
      header = readHeader(page, code => fail(page.pageNumber, code));
      if (header) {
        headers.push(header);
        if (header.variant === 'id-only') fail(page.pageNumber, 'order-summary-required');
        else pageRows = readRows(page, header, document.pageCount, code => fail(page.pageNumber, code));
      }
    }
    result.pages.push({ pageNumber: page.pageNumber, layout: header ? 'pcc-order-columns' : 'unresolved', rowCount: pageRows.length, status: start === result.diagnostics.length ? 'parsed' : 'error' });
    rows.push(...pageRows);
  }
  if (headers.length !== document.pages.length) fail(0, 'incomplete-document');
  const first = headers[0];
  if (first && headers.some(header => JSON.stringify(header.metadata) !== JSON.stringify(first.metadata) || header.dateText !== first.dateText || header.time !== first.time || header.user !== first.user || header.facilityCode !== first.facilityCode || JSON.stringify(header.filters) !== JSON.stringify(first.filters) || header.variant !== first.variant || header.columns.some((column, index) => !near(column.x, first.columns[index]?.x)))) fail(0, 'header-conflict');
  if (!rows.length && !result.diagnostics.length) fail(0, 'rows-unresolved');
  const residents = new Map<string, string>();
  for (const row of rows) {
    const name = row.residentName.normalize('NFKC').toLocaleLowerCase('en-US');
    if (residents.has(row.residentKey) && residents.get(row.residentKey) !== name) fail(0, 'resident-identity-conflict');
    residents.set(row.residentKey, name);
  }
  if (result.diagnostics.length || !first) return result;
  rows.forEach((row, index) => { row.rowIndex = index + 1; });
  return { ...result, status: 'parsed', metadata: first.metadata, rows };
}

function readHeader(page: BehaviorPdfGeometryPage, fail: Fail): Header | undefined {
  const items = page.textItems.filter(item => clean(item.text));
  const titles = items.filter(item => clean(item.text).toLowerCase() === TITLE.toLowerCase());
  if (titles.length !== 1) { fail('title-unresolved'); return undefined; }
  const title = titles[0];
  const residentCandidates = items.filter(item => /^Resident(?: Name)?$/i.test(clean(item.text)) && item.y > title.y + TOLERANCE);
  if (residentCandidates.length !== 1) { fail('columns-unresolved'); return undefined; }
  const top = residentCandidates[0].y;
  const headerItems = items.filter(item => item.y >= top - TOLERANCE && item.y <= top + 12);
  const groups: Item[][] = [];
  for (const item of headerItems) {
    let group = groups.find(candidate => near(candidate[0].x, item.x));
    if (!group) { group = []; groups.push(group); }
    group.push(item);
  }
  const columns: Column[] = [];
  for (const group of groups.sort((left, right) => left[0].x - right[0].x)) {
    const ordered = [...group].sort((left, right) => left.y - right.y || left.x - right.x);
    if (ordered.some((item, index) => index > 0 && item.y <= ordered[index - 1].y + TOLERANCE)) { fail('columns-ambiguous'); return undefined; }
    const label = ordered.map(item => clean(item.text)).join(' ');
    const key = (Object.keys(LABELS) as ColumnKey[]).find(candidate => LABELS[candidate].toLowerCase() === label.toLowerCase());
    if (!key) { fail('columns-unresolved'); return undefined; }
    columns.push({ key, label, x: ordered[0].x, top: ordered[0].y, bottom: ordered[ordered.length - 1].y, items: ordered });
  }
  const variant = Object.keys(VARIANTS).find(name => JSON.stringify(VARIANTS[name]) === JSON.stringify(columns.map(column => column.key)));
  if (!variant || columns.some((column, index) => index > 0 && column.x <= columns[index - 1].x + 8)) { fail('columns-unresolved'); return undefined; }
  const bottom = Math.max(...columns.map(column => column.bottom));
  const ids = new Set(headerItems.map(item => item.id));
  ids.add(title.id);
  const above = items.filter(item => item.y < top - TOLERANCE);
  const atLeft = (pattern: RegExp): Item | undefined => {
    const matches = above.filter(item => near(item.x, columns[0].x) && pattern.test(clean(item.text)));
    return matches.length === 1 ? matches[0] : undefined;
  };
  const facilityId = atLeft(/^Facility\s*#\s*:\s*\S/i);
  const date = atLeft(/^Date\s*:\s*\S/i);
  const time = atLeft(/^Time\s*:\s*\S/i);
  if (!facilityId || !date || !time || !near(date.y, title.y) || !near(time.y - date.y, date.y - facilityId.y)) { fail('metadata-unresolved'); return undefined; }
  const users = above.filter(item => /^User\s*:\s*\S/i.test(clean(item.text)) && near(item.y, title.y) && item.x > title.x + title.width + 8);
  const codes = above.filter(item => /^Facility\s+Code\s*:\s*\S/i.test(clean(item.text)) && near(item.y, facilityId.y) && item.x > title.x + title.width + 8);
  if (users.length > 1 || codes.length > 1) { fail('metadata-unresolved'); return undefined; }
  const user = users[0];
  const code = codes[0];
  const centerRight = Math.min(user?.x ?? page.width * 0.8, code?.x ?? page.width * 0.8);
  const centers = above.filter(item => ![facilityId, date, time, title, user, code].includes(item) && near(item.y, facilityId.y) && item.x > columns[1].x && item.x + item.width < centerRight - 8);
  if (centers.length !== 1) { fail('facility-unresolved'); return undefined; }
  const facility = clean(centers[0].text), id = clean(facilityId.text).replace(/^Facility\s*#\s*:\s*/i, ''), dateValue = clean(date.text).replace(/^Date\s*:\s*/i, '');
  const parsed = parseReportMetadata('Run Date: ' + dateValue, { family: 'orders' });
  if (!facility || !id || /\s/.test(id) || !printedDateTime(dateValue, HEADER_DATE) || !parsed.runDate || !parsed.coverage) { fail('metadata-unresolved'); return undefined; }
  [facilityId, date, time, centers[0], ...(user ? [user] : []), ...(code ? [code] : [])].forEach(item => ids.add(item.id));
  return { columns, top, bottom, ids, metadata: { facility, facilityId: id, runDate: parsed.runDate, coverage: parsed.coverage }, dateText: dateValue, time: clean(time.text), ...(user ? { user: clean(user.text) } : {}), ...(code ? { facilityCode: clean(code.text) } : {}), variant };
}

function readRows(page: OrderListingPdfGeometryPage, header: Header, pageCount: number, fail: Fail): OrderListingGeometryRow[] {
  const items = page.textItems.filter(item => clean(item.text));
  if (!readFilters(items, header, fail)) return [];
  const footers = items.filter(item => item.y >= page.height - 40 && /^Page\s+\d+\s+of\s+\d+$/i.test(clean(item.text)));
  if (footers.length !== 1) { fail('page-marker-unresolved'); return []; }
  const footer = footers[0], marker = /^Page\s+(\d+)\s+of\s+(\d+)$/i.exec(clean(footer.text))!;
  if (Number(marker[1]) !== page.pageNumber || Number(marker[2]) !== pageCount) { fail('page-marker-conflict'); return []; }
  const footerTop = footer.y - footer.height;
  const retainedBody = items.filter(item => !header.ids.has(item.id) && item.id !== footer.id);
  if (retainedBody.some(item => item.y <= header.bottom + TOLERANCE || item.y >= footerTop)) { fail('unowned-header-or-footer'); return []; }
  let body = retainedBody;
  if (page.orderDrawingText) {
    if (page.orderDrawingText.status !== 'parsed') { fail('drawing-source-unresolved'); return []; }
    const drawing = page.orderDrawingText.items;
    body = drawing.filter(item => clean(item.text) && item.y > header.bottom + TOLERANCE && item.y < footerTop);
    if (characters(drawing) !== characters(page.textItems) || characters(body) !== characters(retainedBody)) { fail('drawing-source-coverage-conflict'); return []; }
  }
  if (!body.length) { fail('rows-unresolved'); return []; }
  const rectangles = closedRectangles(page, fail);
  if (!rectangles) return [];
  // Shading is not intrinsically a row boundary. These closed-path edges are
  // candidate bands only: every nonempty band must independently own a complete
  // order and the raw cell serialization must agree with that physical ledger.
  const shaded = rectangles.filter(rectangle => near(rectangle.left, header.columns[0].x) &&
    near(rectangle.right, page.width - header.columns[0].x) && rectangle.bottom - rectangle.top > TOLERANCE * 2 &&
    rectangle.top > header.bottom + TOLERANCE && rectangle.bottom < footerTop);
  if (!shaded.length || shaded.some((rectangle, index) => shaded.some((other, otherIndex) => otherIndex !== index &&
    Math.max(rectangle.top, other.top) < Math.min(rectangle.bottom, other.bottom) - PATH_TOLERANCE))) { fail('row-boundary-unresolved'); return []; }
  const boundaries = [...new Set([header.bottom + TOLERANCE, ...shaded.flatMap(rectangle => [rectangle.top, rectangle.bottom]), footerTop])].sort((left, right) => left - right);
  const bands: Band[] = boundaries.slice(0, -1).map((top, index) => ({ top, bottom: boundaries[index + 1], cells: header.columns.map(() => []) }));
  const ownership = new Map<string, { band: number; column: number }>();
  for (const item of body) {
    const candidates = bands.map((band, index) => ({ band, index })).filter(({ band }) => item.y > band.top + PATH_TOLERANCE && item.y < band.bottom - PATH_TOLERANCE);
    if (candidates.length !== 1) { fail('cell-boundary-unresolved'); return []; }
    const { band, index } = candidates[0];
    const column = header.columns.reduce((found, current, currentIndex) => item.x >= current.x - TOLERANCE ? currentIndex : found, -1);
    const right = header.columns[column + 1]?.x ?? page.width - header.columns[0].x;
    if (column < 0 || item.x + item.width > right + TOLERANCE || item.y - item.height < band.top - TOLERANCE) { fail('cell-boundary-unresolved'); return []; }
    band.cells[column].push(item); ownership.set(item.id, { band: index, column });
  }
  let previous: { band: number; column: number; item: Item } | undefined;
  for (const item of body) {
    const current = ownership.get(item.id)!;
    if (previous && (current.band < previous.band || current.band === previous.band && current.column < previous.column ||
      current.band === previous.band && current.column === previous.column &&
      (item.y < previous.item.y - TOLERANCE || near(item.y, previous.item.y) && item.x < previous.item.x + previous.item.width - TOLERANCE))) {
      fail('cell-serialization-conflict'); return [];
    }
    previous = { ...current, item };
  }
  const rows: OrderListingGeometryRow[] = [];
  for (const band of bands) {
    if (band.cells.every(cell => cell.length === 0)) continue;
    const values = Object.fromEntries(header.columns.map((column, index) => [column.key, cellText(band.cells[index])])) as Partial<Record<ColumnKey, string>>;
    const required: ColumnKey[] = ['residentName', 'orderSummary', 'orderCategory', 'orderStatus', 'revisionDate', ...(header.columns.some(column => column.key === 'orderId') ? ['orderId' as const] : []), ...(header.columns.some(column => column.key === 'orderDate') ? ['orderDate' as const] : [])];
    if (required.some(key => !values[key])) { fail('incomplete-row'); return []; }
    const firstBaselines = required.map(key => band.cells[header.columns.findIndex(column => column.key === key)][0].y);
    if (Math.max(...firstBaselines) - Math.min(...firstBaselines) > TOLERANCE) { fail('row-baseline-conflict'); return []; }
    if (!CATEGORIES.has(values.orderCategory!.toLowerCase()) || !STATUSES.has(values.orderStatus!.toLowerCase())) { fail('row-state-unresolved'); return []; }
    const resident = /^([^()]+?)\s+\(([^()\s]+)\)$/.exec(values.residentName!);
    if (!resident || !printedDateTime(values.revisionDate!) || values.orderDate && !printedDateTime(values.orderDate) || values.supplyLastOrderDate && !printedDateTime(values.supplyLastOrderDate)) { fail('row-fields-unresolved'); return []; }
    rows.push({ residentName: clean(resident[1]), residentKey: resident[2], orderSummary: values.orderSummary!, orderCategory: values.orderCategory!, orderStatus: values.orderStatus!, revisionDate: values.revisionDate!, supplyLastOrderDate: values.supplyLastOrderDate ?? '', supplyReorder: values.supplyReorder ?? '', rowIndex: 0,
      ...parseMedicationDetails(values.orderSummary!), source: { pageNumber: page.pageNumber, cells: Object.fromEntries(header.columns.map((column, index) => [column.key, band.cells[index].map(item => item.id)])) } });
  }
  if (!rows.length || ownership.size !== body.length) { fail('rows-unresolved'); return []; }
  return rows;
}

function readFilters(items: Item[], header: Header, fail: Fail): boolean {
  const filters = new Map<string, string>();
  const candidates = items.filter(item => item.y < header.top - TOLERANCE && !header.ids.has(item.id));
  for (const item of candidates) {
    if (header.ids.has(item.id)) continue;
    const value = clean(item.text);
    const generic = /^(Resident|Unit|Floor|Order Status|Status)\s*:\s*(\S(?:.*\S)?)$/i.exec(value);
    if (generic) {
      const role = generic[1].toLowerCase();
      if (filters.has(role)) { fail('header-filter-conflict'); return false; }
      filters.set(role, clean(generic[2])); header.ids.add(item.id); continue;
    }
    const range = /^Order Date Range\s*:\s*(.*)$/i.exec(value);
    if (range) {
      let printed = clean(range[1]);
      if (!printed) {
        const next = items[items.indexOf(item) + 1];
        if (!next || header.ids.has(next.id) || !near(next.x, header.columns[0].x) || next.y <= item.y + TOLERANCE || next.y >= header.top - TOLERANCE || next.y - item.y > item.height * 2.5 + TOLERANCE) { fail('header-filter-unresolved'); return false; }
        printed = clean(next.text); header.ids.add(next.id);
      }
      const halves = printed.split(/\s+-\s+/);
      if (filters.has('order date range') || halves.length !== 2 || !printedDateTime(halves[0]) || !printedDateTime(halves[1])) { fail('header-filter-unresolved'); return false; }
      filters.set('order date range', printed); header.ids.add(item.id); continue;
    }
    fail('unowned-header'); return false;
  }
  if (['resident', 'unit', 'floor', 'status', 'order status', 'order date range'].some(role => !filters.has(role))) { fail('header-filter-unresolved'); return false; }
  header.filters = [...filters].sort(([left], [right]) => left.localeCompare(right)).map(([key, value]) => key + ':' + value);
  return true;
}

function closedRectangles(page: BehaviorPdfGeometryPage, fail: Fail): Rectangle[] | undefined {
  const groups = new Map<string, PdfGeometrySegment[]>();
  const ids = new Set<string>();
  for (const segment of page.segments) {
    if (typeof segment.id !== 'string' || !segment.id.trim() || ids.has(segment.id) || segment.pageNumber !== page.pageNumber ||
      ![segment.opIndex, segment.pathIndex, segment.x1, segment.y1, segment.x2, segment.y2, segment.lineWidth].every(Number.isFinite) || !Number.isInteger(segment.opIndex) || !Number.isInteger(segment.pathIndex) || segment.lineWidth < 0) { fail('invalid-path'); return undefined; }
    ids.add(segment.id);
    const key = segment.opIndex + ':' + segment.pathIndex, group = groups.get(key) ?? [];
    group.push(segment); groups.set(key, group);
  }
  const rectangles: Rectangle[] = [];
  for (const group of groups.values()) {
    for (let offset = 0; offset < group.length; offset += 4) {
      const edges = group.slice(offset, offset + 4);
      if (edges.length !== 4) continue;
      const points = edges.flatMap(edge => [[edge.x1, edge.y1], [edge.x2, edge.y2]]);
      const left = Math.min(...points.map(point => point[0])), right = Math.max(...points.map(point => point[0]));
      const top = Math.min(...points.map(point => point[1])), bottom = Math.max(...points.map(point => point[1]));
      if (right - left <= PATH_TOLERANCE || bottom - top <= PATH_TOLERANCE) continue;
      const valid = edges.every((edge, index) => {
        const next = edges[(index + 1) % 4];
        return Math.abs(edge.x2 - next.x1) <= PATH_TOLERANCE && Math.abs(edge.y2 - next.y1) <= PATH_TOLERANCE &&
          ((Math.abs(edge.y1 - edge.y2) <= PATH_TOLERANCE && (Math.abs(edge.y1 - top) <= PATH_TOLERANCE || Math.abs(edge.y1 - bottom) <= PATH_TOLERANCE) && Math.abs(Math.abs(edge.x2 - edge.x1) - (right - left)) <= PATH_TOLERANCE) ||
          (Math.abs(edge.x1 - edge.x2) <= PATH_TOLERANCE && (Math.abs(edge.x1 - left) <= PATH_TOLERANCE || Math.abs(edge.x1 - right) <= PATH_TOLERANCE) && Math.abs(Math.abs(edge.y2 - edge.y1) - (bottom - top)) <= PATH_TOLERANCE));
      });
      if (valid) rectangles.push({ left, right, top, bottom });
    }
  }
  return rectangles;
}

function printedDateTime(value: string, datePattern = PRINTED_DATE): string | undefined {
  const match = new RegExp('^' + datePattern + PRINTED_CLOCK + '$', 'i').exec(clean(value));
  if (!match) return undefined;
  const date = parseReportMetadata('Run Date: ' + match[1], { family: 'orders' }).runDate;
  if (!date) return undefined;
  if (match[2] && (Number(match[2]) > (match[5] ? 12 : 23) || match[5] && Number(match[2]) < 1 || Number(match[3]) > 59 || match[4] && Number(match[4]) > 59)) return undefined;
  return date;
}

function cellText(items: Item[]): string {
  let text = '', previous: Item | undefined;
  for (const item of items) {
    if (previous && (!near(previous.y, item.y) || /\s$/.test(previous.text) || /^\s/.test(item.text) || item.x - previous.x - previous.width > 1.2)) text += ' ';
    text += item.text; previous = item;
  }
  return clean(text);
}

function validPage(page: BehaviorPdfGeometryPage): boolean {
  return Number.isFinite(page.width) && Number.isFinite(page.height) && page.width > 0 && page.height > 0 &&
    Number.isFinite(page.rotation) && page.rotation % 90 === 0 && page.images.length === 0 &&
    new Set(page.textItems.map(item => item.id)).size === page.textItems.length &&
    page.textItems.every(item => typeof item.id === 'string' && item.id.trim().length > 0 && item.pageNumber === page.pageNumber && typeof item.text === 'string' &&
      item.transform.length === 6 && [item.x, item.y, item.width, item.height, item.rotation, ...item.transform].every(Number.isFinite) && item.width >= 0 && (clean(item.text) ? item.height > 0 : item.height >= 0) &&
      item.x >= -TOLERANCE && item.y >= -TOLERANCE && item.x + item.width <= page.width + TOLERANCE && item.y <= page.height + TOLERANCE && Math.abs(item.rotation % 360) <= TOLERANCE);
}

function validDrawingPage(page: OrderListingPdfGeometryPage): boolean {
  const drawing = page.orderDrawingText;
  return !drawing || (drawing.status === 'parsed' || drawing.status === 'unsupported') && Array.isArray(drawing.items) &&
    Array.isArray(drawing.diagnostics) && validPage({ ...page, textItems: drawing.items }) &&
    !drawing.items.some(item => page.textItems.some(retained => retained.id === item.id));
}

function characters(items: Item[]): string {
  return items.map(item => item.text).join('').replace(/\s/g, '');
}

function near(actual: number, expected: number): boolean {
  return Number.isFinite(actual) && Number.isFinite(expected) && Math.abs(actual - expected) <= TOLERANCE;
}

function clean(value: string): string {
  return collapseWhitespace(value);
}
