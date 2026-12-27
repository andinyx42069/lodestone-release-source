import type { BehaviorPdfGeometryDocument, BehaviorPdfGeometryPage, PdfPositionedTextItem, PdfGeometrySegment } from './behaviorGeometry.js';
import type { OrderListingRow } from './orders.js';
import { parseOrderMedicationDetails } from '../data/psychotropics.js';
import { collapseWhitespace } from './normalize.js';
import { parseReportMetadata, type ReportMetadata } from './reportMetadata.js';

export interface OrderListingGeometryDiagnostic {
  code: string;
  severity: 'error';
  pageNumber: number;
}

export interface OrderListingGeometryRow extends OrderListingRow {
  source: { pageNumber: number; cells: Record<string, string[]>; residentAnchor?: { pageNumber: number; itemIds: string[] } };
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
type ResidentSourceContext = { name: string; key: string; pageNumber: number; items: Item[]; unowned: boolean };
type OrderCycleState = { pageNumber?: number; row?: OrderListingGeometryRow; summaryItems?: Item[]; resident?: ResidentSourceContext };
type SourceOrderPartition = { items: Item[]; cells: Map<ColumnKey, Item[]>; values: Partial<Record<ColumnKey, string>>; summaryItems: Item[] };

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
  const cycleState: OrderCycleState = {};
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
        else pageRows = readRows(page, header, document.pageCount, code => fail(page.pageNumber, code), cycleState);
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
  return { columns, top, bottom, ids, metadata: { facility, facilityId: id, ...(code ? { facilityCode: clean(code.text).replace(/^Facility\s+Code\s*:\s*/i, '') } : {}), runDate: parsed.runDate, coverage: parsed.coverage }, dateText: dateValue, time: clean(time.text), ...(user ? { user: clean(user.text) } : {}), ...(code ? { facilityCode: clean(code.text) } : {}), variant };
}

function readRows(page: OrderListingPdfGeometryPage, header: Header, pageCount: number, fail: Fail, cycleState: OrderCycleState): OrderListingGeometryRow[] {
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
  if (page.orderDrawingText && (header.variant === 'with-id' || header.variant === 'with-order-date')) {
    return readSourceTrackRows(page, header, body, footerTop, shaded, cycleState, fail);
  }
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
    const idColumn = header.columns.findIndex(column => column.key === 'orderId');
    if (idColumn >= 0) values.orderId = band.cells[idColumn].map(item => item.text).join('').trim();
    const required: ColumnKey[] = ['residentName', 'orderSummary', 'orderCategory', 'orderStatus', 'revisionDate', ...(header.columns.some(column => column.key === 'orderDate') ? ['orderDate' as const] : [])];
    if (required.some(key => !values[key])) { fail('incomplete-row'); return []; }
    const firstBaselines = required.map(key => band.cells[header.columns.findIndex(column => column.key === key)][0].y);
    if (Math.max(...firstBaselines) - Math.min(...firstBaselines) > TOLERANCE) { fail('row-baseline-conflict'); return []; }
    if (!CATEGORIES.has(values.orderCategory!.toLowerCase()) || !STATUSES.has(values.orderStatus!.toLowerCase())) { fail('row-state-unresolved'); return []; }
    const resident = sourceResident(band.cells[header.columns.findIndex(column => column.key === 'residentName')]);
    if (!resident || values.orderId && !/^\S+$/u.test(values.orderId) || !printedDateTime(values.revisionDate!) || values.orderDate && !printedDateTime(values.orderDate) || values.supplyLastOrderDate && !printedDateTime(values.supplyLastOrderDate)) { fail('row-fields-unresolved'); return []; }
    rows.push({ residentName: resident.name, residentKey: resident.key, orderSummary: values.orderSummary!, ...(values.orderId ? { orderId: values.orderId } : {}), orderCategory: values.orderCategory!, orderStatus: values.orderStatus!, revisionDate: values.revisionDate!, ...(values.orderDate ? { orderDate: values.orderDate } : {}), supplyLastOrderDate: values.supplyLastOrderDate ?? '', supplyReorder: values.supplyReorder ?? '', rowIndex: 0,
      ...parseOrderMedicationDetails(values.orderSummary!, values.orderCategory!), source: { pageNumber: page.pageNumber, cells: Object.fromEntries(header.columns.map((column, index) => [column.key, band.cells[index].map(item => item.id)])) } });
  }
  if (!rows.length || ownership.size !== body.length) { fail('rows-unresolved'); return []; }
  return rows;
}

type SourceTrack = { items: Item[]; text: string; first: number; center: number };
type TrackOrder = SourceOrderPartition & { resident: ResidentSourceContext; residentItems: Item[] };

/** Independent scalar origin tracks permit source commands from cells to interleave. */
function readSourceTrackRows(page: OrderListingPdfGeometryPage, header: Header, body: Item[], footerTop: number, shaded: Rectangle[], state: OrderCycleState, fail: Fail): OrderListingGeometryRow[] {
  if (state.resident && state.pageNumber !== page.pageNumber - 1) { fail('source-track-orphan'); return []; }
  if (!state.resident && !body.some(item => item.x >= header.columns[0].x - TOLERANCE && item.x < header.columns[1].x - TOLERANCE)) { fail('source-track-orphan'); return []; }
  const boundaries = [...new Set([header.bottom + TOLERANCE, ...shaded.flatMap(value => [value.top, value.bottom]), footerTop])].sort((a, b) => a - b);
  const bands: Item[][] = boundaries.slice(0, -1).map((top, index) => body.filter(item => item.y > top + PATH_TOLERANCE && item.y < boundaries[index + 1] - PATH_TOLERANCE)).filter(items => items.length);
  if (bands.flat().length !== body.length) { fail('source-track-coverage'); return []; }
  type Solution = { orders: TrackOrder[]; continuation: Item[]; resident?: ResidentSourceContext };
  const memo = new Map<string, Solution[]>(); let attempts = 0;
  const fingerprint = (value: Solution): string => JSON.stringify([value.continuation.map(item => item.id), value.orders.map(order => [...order.cells].map(([key, items]) => [key, items.map(item => item.id)]))]);
  const visit = (index: number, resident: ResidentSourceContext | undefined): Solution[] => {
    if (index === bands.length) return [{ orders: [], continuation: [], resident }];
    const memoKey = index + ':' + (resident?.items[0]?.id ?? ''); const cached = memo.get(memoKey); if (cached) return cached;
    const found = new Map<string, Solution>();
    const add = (value: Solution): void => { found.set(fingerprint(value), value); };
    let completePrefix: TrackOrder | undefined;
    for (let end = index + 1; end <= bands.length && found.size < 2; end++) {
      if (++attempts > 32768) break;
      if (completePrefix && !sourceSummaryExtensionBand(bands[end - 1], header, page)) break;
      const ids = new Set(bands.slice(index, end).flat().map(item => item.id));
      const items = body.filter(item => ids.has(item.id));
      let orders = sourceTrackOrders(items, page, header, resident);
      if (completePrefix) {
        const fixed = sourceFixedCells(completePrefix), summaryIds = completePrefix.summaryItems.map(item => item.id);
        orders = orders.filter(order => sourceFixedCells(order) === fixed && summaryIds.every((id, ordinal) => order.summaryItems[ordinal]?.id === id));
        if (orders.length !== 1) break;
      }
      for (const order of orders) {
        for (const tail of visit(end, order.resident)) { add({ orders: [order, ...tail.orders], continuation: tail.continuation, resident: tail.resident }); if (found.size > 1) break; }
        if (found.size > 1) break;
      }
      if (index === 0 && state.pageNumber === page.pageNumber - 1 && state.row && state.summaryItems && resident) {
        const right = header.columns[2].x;
        const onlySummary = !!sourceReadingSummary(items,header) && items.every(item => item.x > header.columns[0].x + TOLERANCE && item.x + item.width <= right + TOLERANCE);
        if (onlySummary) for (const tail of visit(end, resident)) { add({ orders: tail.orders, continuation: [...items, ...tail.continuation], resident: tail.resident }); if (found.size > 1) break; }
      }
      // A complete prefix may add only physically witnessed outdent detail;
      // new bounded fields or a changed source identity cannot be absorbed.
      if (!completePrefix && orders.length) {
        if (orders.length !== 1) break;
        completePrefix = orders[0];
      }
    }
    const value = [...found.values()].slice(0, 2); memo.set(memoKey, value); return value;
  };
  if (bands.length > 256) { fail('source-track-unresolved'); return []; }
  const fenced = sourceNameFenceSolution(body, page, header, state, bands);
  const solutions = fenced ? [fenced] : visit(0, state.resident);
  if (attempts > 32768 || solutions.length !== 1) { fail(solutions.length > 1 ? 'source-track-ambiguous' : 'source-track-unresolved'); return []; }
  const chosen = solutions[0], owned = new Set<string>(), rows: OrderListingGeometryRow[] = [];
  const claim = (items: Item[]): boolean => { for (const item of items) { if (owned.has(item.id)) return false; owned.add(item.id); } return true; };
  if (chosen.continuation.length) {
    if (!state.row || !state.summaryItems || !claim(chosen.continuation)) { fail('source-track-coverage'); return []; }
    state.summaryItems.push(...chosen.continuation); state.row.orderSummary = cellText(state.summaryItems);
    state.row.source.cells.orderSummary.push(...chosen.continuation.map(item => item.id));
    Object.assign(state.row, parseOrderMedicationDetails(state.row.orderSummary, state.row.orderCategory));
  }
  let previousBottom: number | undefined;
  for (const order of chosen.orders) {
    const top = Math.min(...order.items.map(item => item.y - item.height)), bottom = Math.max(...order.items.map(item => item.y));
    if (top < header.bottom - TOLERANCE || bottom >= footerTop || previousBottom !== undefined && top < previousBottom - TOLERANCE || !claim(order.items)) { fail('source-track-coverage'); return []; }
    previousBottom = bottom;
    const summary = cellText(order.summaryItems), values = order.values, resident = order.resident;
    const row: OrderListingGeometryRow = { residentName: resident.name, residentKey: resident.key, orderSummary: summary, ...(values.orderId ? { orderId: values.orderId } : {}), orderCategory: values.orderCategory!, orderStatus: values.orderStatus!, revisionDate: values.revisionDate!, ...(values.orderDate ? { orderDate: values.orderDate } : {}), supplyLastOrderDate: values.supplyLastOrderDate ?? '', supplyReorder: values.supplyReorder ?? '', rowIndex: 0,
      ...parseOrderMedicationDetails(summary, values.orderCategory!), source: { pageNumber: page.pageNumber, cells: Object.fromEntries(header.columns.map(column => [column.key, (order.cells.get(column.key) ?? []).map(item => item.id)])), residentAnchor: { pageNumber: resident.pageNumber, itemIds: resident.items.map(item => item.id) } } };
    rows.push(row); state.resident = resident; state.row = row; state.summaryItems = [...order.summaryItems];
  }
  if (owned.size !== body.length) { fail('source-track-coverage'); return []; }
  state.pageNumber = page.pageNumber; return rows;
}

/** Explicit Resident name emission cycles independently fence complete rows. */
function sourceNameFenceSolution(body: Item[], page: OrderListingPdfGeometryPage, header: Header, state: OrderCycleState, bands: Item[][]): { orders: TrackOrder[]; continuation: Item[]; resident?: ResidentSourceContext } | undefined {
  const starts = body.flatMap((item, index) => near(item.x, header.columns[0].x) && /^[^()]*,/.test(clean(item.text)) ? [index] : []);
  if (!starts.length) return undefined;
  const prefix = body.slice(0, starts[0]);
  const continuation = sourceReadingSummary(prefix, header);
  if (!continuation) return undefined;
  if (prefix.length && (state.pageNumber !== page.pageNumber - 1 || !state.row || !state.summaryItems || !state.resident || prefix.some(item => {
    if (item.x <= header.columns[0].x + TOLERANCE) return true;
    const column = header.columns.reduce((found, definition, index) => item.x >= definition.x - TOLERANCE ? index : found, -1);
    const right = header.columns[column + 1]?.x ?? page.width - header.columns[0].x;
    return column >= 2 && item.x + item.width <= right + TOLERANCE;
  }))) return undefined;
  const orders: TrackOrder[] = [];
  let previousBottom = prefix.length ? Math.max(...prefix.map(item => item.y)) : undefined;
  for (const [ordinal, start] of starts.entries()) {
    const items = body.slice(start, starts[ordinal + 1] ?? body.length);
    if (!items.some(item => near(item.x, header.columns[1].x))) return undefined;
    const candidates = sourceTrackOrders(items, page, header, undefined, true);
    if (candidates.length !== 1 || !candidates[0].residentItems.length || !sourceFencedPrefixConserved(items, page, header, bands, candidates[0])) return undefined;
    const top = Math.min(...items.map(item => item.y - item.height)), bottom = Math.max(...items.map(item => item.y));
    if (previousBottom !== undefined && top < previousBottom - TOLERANCE) return undefined;
    previousBottom = bottom; orders.push(candidates[0]);
  }
  const owned = [...prefix, ...orders.flatMap(order => order.items)];
  if (owned.length !== body.length || new Set(owned.map(item => item.id)).size !== body.length) return undefined;
  return { orders, continuation, resident: orders[orders.length - 1].resident };
}

function sourceFencedPrefixConserved(items: Item[], page: OrderListingPdfGeometryPage, header: Header, bands: Item[][], complete: TrackOrder): boolean {
  const ownIds = new Set(items.map(item => item.id));
  const ownBands = bands.map(band => band.filter(item => ownIds.has(item.id))).filter(band => band.length);
  for (let end = 1; end < ownBands.length; end++) {
    const ids = new Set(ownBands.slice(0, end).flat().map(item => item.id));
    const prefix = sourceTrackOrders(items.filter(item => ids.has(item.id)), page, header, undefined, true);
    if (!prefix.length) continue;
    if (prefix.length !== 1 || sourceFixedCells(prefix[0]) !== sourceFixedCells(complete)) return false;
    if (!prefix[0].summaryItems.every((item, index) => complete.summaryItems[index]?.id === item.id)) return false;
    return ownBands.slice(end).every(band => sourceSummaryExtensionBand(band, header, page));
  }
  return true;
}

function sourceFixedCells(order: TrackOrder): string {
  return JSON.stringify([...order.cells].filter(([key]) => key !== 'orderSummary').map(([key, own]) => [key, own.map(item => item.id)]));
}

function sourceReadingSummary(items: Item[], header: Header): Item[] | undefined {
  if (sourceItemsOrdered(items)) return [...items];
  if (!items.some(item => item.x > header.columns[0].x + TOLERANCE && item.x < header.columns[1].x - TOLERANCE)) return undefined;
  const lines: Array<{ y: number; items: Item[] }> = [];
  for (const item of [...items].sort((a,b) => a.y-b.y || a.x-b.x)) {
    let line = lines.find(value => near(value.y,item.y));
    if (!line) { line={y:item.y,items:[]}; lines.push(line); }
    line.items.push(item);
  }
  const ordered=lines.flatMap(line=>line.items.sort((a,b)=>a.x-b.x));
  return sourceItemsOrdered(ordered) ? ordered : undefined;
}

function sourceSummaryExtensionBand(items: Item[], header: Header, page: OrderListingPdfGeometryPage): boolean {
  if (!sourceReadingSummary(items,header) || !items.some(item => item.x > header.columns[0].x + TOLERANCE && item.x < header.columns[1].x - TOLERANCE)) return false;
  return items.every(item => {
    if (item.x <= header.columns[0].x + TOLERANCE) return false;
    const column = header.columns.reduce((found, definition, index) => item.x >= definition.x - TOLERANCE ? index : found, -1);
    const right = header.columns[column + 1]?.x ?? page.width - header.columns[0].x;
    return column < 2 || item.x + item.width > right + TOLERANCE;
  });
}

function sourceItemsOrdered(own: Item[]): boolean {
  return own.every((item, index) => index === 0 || item.y >= own[index - 1].y - TOLERANCE && (!near(item.y, own[index - 1].y) || item.x >= own[index - 1].x + own[index - 1].width - TOLERANCE));
}

function sourceTrackOrders(items: Item[], page: OrderListingPdfGeometryPage, header: Header, previousResident: ResidentSourceContext | undefined, rowEmissionFence = false): TrackOrder[] {
  const columnOf = (item: Item): number => header.columns.reduce((found, column, index) => item.x >= column.x - TOLERANCE ? index : found, -1);
  const ordered = sourceItemsOrdered;
  // Resident identity owns only commands on its printed origin. Other cells
  // may interleave in source order; an interior outdent remains Summary ink.
  const residentItems = items.filter(item => near(item.x, header.columns[0].x));
  const identity = residentItems.length ? sourceResident(residentItems) : undefined;
  if (residentItems.length && !identity || !ordered(residentItems) || residentItems.some(item => item.x + item.width > header.columns[1].x + TOLERANCE)) return [];
  const resident: ResidentSourceContext | undefined = identity ? { ...identity, pageNumber: page.pageNumber, items: residentItems, unowned: false } : previousResident;
  if (!resident) return [];
  const candidates = new Map<ColumnKey, SourceTrack[]>();
  for (const [column, definition] of header.columns.entries()) {
    if (column < 2) continue;
    const right = header.columns[column + 1]?.x ?? page.width - header.columns[0].x;
    const inside = items.filter(item => columnOf(item) === column && item.x + item.width <= right + TOLERANCE);
    const unique = new Map<string, SourceTrack>();
    for (const seed of inside) {
      const own = inside.filter(item => near(item.x, seed.x)); if (!ordered(own)) continue;
      const text = definition.key === 'orderId' ? own.map(item => item.text).join('').trim() : cellText(own);
      const valid = definition.key === 'orderCategory' ? CATEGORIES.has(text.toLowerCase()) : definition.key === 'orderStatus' ? STATUSES.has(text.toLowerCase()) : ['revisionDate', 'orderDate', 'supplyLastOrderDate'].includes(definition.key) ? !!printedDateTime(text) : definition.key === 'orderId' ? !!text && /^\S+$/u.test(text) : !!text;
      if (!valid) continue;
      const ys = own.map(item => item.y); unique.set(own.map(item => item.id).join('|'), { items: own, text, first: own[0].y, center: (Math.min(...ys) + Math.max(...ys)) / 2 });
    }
    candidates.set(definition.key, [...unique.values()]);
  }
  const required: ColumnKey[] = ['orderCategory', 'orderStatus', 'revisionDate', ...(header.columns.some(column => column.key === 'orderDate') ? ['orderDate' as const] : [])];
  let cores: Array<Array<{ key: ColumnKey; track: SourceTrack }>> = [[]];
  for (const key of required) { cores = cores.flatMap(core => (candidates.get(key) ?? []).map(track => [...core, { key, track }])); if (!cores.length || cores.length > 128) return []; }
  const result = new Map<string, TrackOrder>();
  for (const core of cores) {
    const tracks = [...core], idCandidates = candidates.get('orderId') ?? [];
    if (idCandidates.length > 1) continue;
    if (idCandidates.length === 1) tracks.push({ key: 'orderId', track: idCandidates[0] });
    const firsts = core.map(value => value.track.first), centers = core.map(value => value.track.center);
    if (Math.max(...firsts) - Math.min(...firsts) > TOLERANCE && Math.max(...centers) - Math.min(...centers) > TOLERANCE) continue;
    const aligned = (track: SourceTrack): boolean => core.every(value => near(track.first, value.track.first)) || core.every(value => near(track.center, value.track.center));
    if (idCandidates.length && !aligned(idCandidates[0])) continue;
    if (rowEmissionFence && residentItems.length && !aligned({ items: residentItems, text: '', first: residentItems[0].y, center: (Math.min(...residentItems.map(item => item.y)) + Math.max(...residentItems.map(item => item.y))) / 2 })) continue;
    let ambiguous = false;
    for (const key of ['supplyLastOrderDate', 'supplyReorder'] as ColumnKey[]) {
      const matches = (candidates.get(key) ?? []).filter(aligned); if (matches.length > 1) { ambiguous = true; break; } if (matches.length === 1) tracks.push({ key, track: matches[0] });
    }
    if (ambiguous) continue;
    const selected = new Set([...residentItems, ...tracks.flatMap(value => value.track.items)].map(item => item.id));
    const summaryItems = sourceReadingSummary(items.filter(item => !selected.has(item.id)),header);
    if (!summaryItems) continue;
    if (!summaryItems.length || !ordered(summaryItems) || summaryItems.some(item => item.x <= header.columns[0].x + TOLERANCE)) continue;
    const metaY = core[0].track.first;
    const unclaimedScalar = summaryItems.some(item => columnOf(item) >= 2 && near(item.y, metaY) && item.x + item.width <= (header.columns[columnOf(item) + 1]?.x ?? page.width - header.columns[0].x) + TOLERANCE);
    if (unclaimedScalar) continue;
    const alignmentItems = [summaryItems, ...core.map(value => value.track.items), ...idCandidates.map(value => value.items)];
    const summaryTop = Math.min(...items.filter(item => columnOf(item) !== 0).map(item => item.y - item.height));
    if (residentItems.length && Math.max(...residentItems.map(item => item.y)) > summaryTop + TOLERANCE) alignmentItems.push(residentItems);
    const initial = alignmentItems.map(own => own[0].y), middle = alignmentItems.map(own => (Math.min(...own.map(item => item.y)) + Math.max(...own.map(item => item.y))) / 2);
    if (!rowEmissionFence && Math.max(...initial) - Math.min(...initial) > TOLERANCE && Math.max(...middle) - Math.min(...middle) > TOLERANCE) continue;
    const cells = new Map<ColumnKey, Item[]>([['residentName', residentItems], ['orderSummary', summaryItems], ...tracks.map(value => [value.key, value.track.items] as [ColumnKey, Item[]])]);
    const values = Object.fromEntries(tracks.map(value => [value.key, value.track.text])) as Partial<Record<ColumnKey, string>>;
    const signature = JSON.stringify([...cells].map(([key, own]) => [key, own.map(item => item.id)]));
    result.set(signature, { items, cells, values, summaryItems, resident, residentItems });
    if (result.size > 2) break;
  }
  return [...result.values()].slice(0, 2);
}

/**
 * Whole PDF drawing commands establish a cell-emission cycle. An indented
 * Summary command stays between its own Summary start and the unique complete
 * scalar suffix; it is never split at a category/status/medication word.
 */
function readSourceCycles(page: OrderListingPdfGeometryPage, header: Header, body: Item[], footerTop: number, state: OrderCycleState, fail: Fail): OrderListingGeometryRow[] {
  const columnOf = (item: Item): number => header.columns.reduce((found, column, index) => item.x >= column.x - TOLERANCE ? index : found, -1);
  const anchors: Array<{ index: number; end: number; value: { name: string; key: string }; items: Item[] }> = [];
  for (let start = 0; start < body.length; start++) {
    if (columnOf(body[start]) !== 0) continue;
    const items: Item[] = [];
    for (let index = start; index < body.length && columnOf(body[index]) === 0; index++) {
      items.push(body[index]);
      const value = sourceResident(items);
      if (value) { anchors.push({ index: start, end: index + 1, value, items: [...items] }); start = index; break; }
    }
  }
  if (state.resident && state.pageNumber !== page.pageNumber - 1) { fail('source-cycle-orphan'); return []; }
  const owned = new Set<string>(), rows: OrderListingGeometryRow[] = [];
  let previousBottom: number | undefined;
  const claim = (items: Item[]): boolean => {
    for (const item of items) if (item.pageNumber === page.pageNumber) { if (owned.has(item.id)) return false; owned.add(item.id); }
    return true;
  };
  const process = (items: Item[], continuationAllowed: boolean): boolean => {
    if (!items.length) return true;
    const resident = state.resident;
    if (!resident) { fail('source-cycle-orphan'); return false; }
    const partitions = partitionSourceOrders(items, page, header, columnOf);
    if (!partitions) {
      const first = items[0];
      const typedScalar = items.some(item => (
        header.columns[columnOf(item)]?.key === 'orderCategory' && CATEGORIES.has(clean(item.text).toLowerCase()) ||
        header.columns[columnOf(item)]?.key === 'orderStatus' && STATUSES.has(clean(item.text).toLowerCase()) ||
        ['revisionDate', 'orderDate', 'supplyLastOrderDate'].includes(header.columns[columnOf(item)]?.key ?? '') && !!printedDateTime(item.text)));
      const summaryRight = header.columns[2].x;
      if (!continuationAllowed || resident.unowned || !state.row || !state.summaryItems || columnOf(first) !== 1 || typedScalar || items.some(item => columnOf(item) !== 1 || item.x < header.columns[1].x - TOLERANCE || item.x + item.width > summaryRight + TOLERANCE)) { fail('source-cycle-incomplete'); return false; }
      if (!claim(items)) { fail('source-cycle-coverage'); return false; }
      state.summaryItems.push(...items); state.row.orderSummary = cellText(state.summaryItems);
      state.row.source.cells.orderSummary.push(...items.map(item => item.id));
      Object.assign(state.row, parseOrderMedicationDetails(state.row.orderSummary, state.row.orderCategory));
      return true;
    }
    for (const part of partitions) {
      const top = Math.min(...part.items.map(item => item.y - item.height)), bottom = Math.max(...part.items.map(item => item.y));
      if (top < header.bottom - TOLERANCE || bottom >= footerTop || previousBottom !== undefined && top < previousBottom - TOLERANCE) { fail('source-cycle-overlap'); return false; }
      previousBottom = bottom;
      const residentItems = resident.unowned ? resident.items : [];
      const cells = new Map<ColumnKey, Item[]>([['residentName', residentItems], ...part.cells]);
      if (!claim([...residentItems, ...part.items])) { fail('source-cycle-coverage'); return false; }
      const summary = cellText(part.summaryItems), values = part.values;
      const row: OrderListingGeometryRow = { residentName: resident.name, residentKey: resident.key, orderSummary: summary, ...(values.orderId ? { orderId: values.orderId } : {}), orderCategory: values.orderCategory!, orderStatus: values.orderStatus!, revisionDate: values.revisionDate!, ...(values.orderDate ? { orderDate: values.orderDate } : {}), supplyLastOrderDate: values.supplyLastOrderDate ?? '', supplyReorder: values.supplyReorder ?? '', rowIndex: 0,
        ...parseOrderMedicationDetails(summary, values.orderCategory!), source: { pageNumber: page.pageNumber, cells: Object.fromEntries(header.columns.map(column => [column.key, (cells.get(column.key) ?? []).map(item => item.id)])), residentAnchor: { pageNumber: resident.pageNumber, itemIds: resident.items.map(item => item.id) } } };
      rows.push(row); resident.unowned = false; state.row = row; state.summaryItems = [...part.summaryItems];
    }
    return true;
  };
  const prefixEnd = anchors[0]?.index ?? body.length;
  if (!process(body.slice(0, prefixEnd), state.pageNumber === page.pageNumber - 1)) return [];
  for (const [ordinal, anchor] of anchors.entries()) {
    if (state.resident?.unowned || anchor.items.some(item => item.x + item.width > header.columns[1].x + TOLERANCE)) { fail('source-cycle-unresolved'); return []; }
    state.resident = { name: anchor.value.name, key: anchor.value.key, pageNumber: page.pageNumber, items: [...anchor.items], unowned: true };
    const end = anchors[ordinal + 1]?.index ?? body.length;
    if (!process(body.slice(anchor.end, end), false)) return [];
    if (state.resident.unowned) { fail('source-cycle-unresolved'); return []; }
  }
  if (owned.size !== body.length) { fail('source-cycle-coverage'); return []; }
  state.pageNumber = page.pageNumber;
  return rows;
}

/** Accept a unique complete segmentation of a printed resident's source region. */
function partitionSourceOrders(items: Item[], page: OrderListingPdfGeometryPage, header: Header, columnOf: (item: Item) => number): SourceOrderPartition[] | undefined {
  if (!items.length || columnOf(items[0]) !== 1) return undefined;
  const starts = [0, ...items.flatMap((item, index) => index > 0 && columnOf(item) === 1 && columnOf(items[index - 1]) !== 1 ? [index] : []), items.length];
  if (starts.length > 256) return undefined;
  const memo = new Map<number, { ways: number; parts: SourceOrderPartition[] }>();
  let attempts = 0;
  const visit = (index: number): { ways: number; parts: SourceOrderPartition[] } => {
    if (index === items.length) return { ways: 1, parts: [] };
    const cached = memo.get(index); if (cached) return cached;
    let ways = 0, parts: SourceOrderPartition[] = [];
    for (const end of starts) {
      if (end <= index || ++attempts > 32768) continue;
      const part = partitionSourceOrder(items.slice(index, end), page, header, columnOf);
      if (!part) continue;
      const tail = visit(end); if (!tail.ways) continue;
      ways = Math.min(2, ways + tail.ways); parts = [part, ...tail.parts];
      if (ways > 1) break;
    }
    const value = { ways, parts }; memo.set(index, value); return value;
  };
  const result = visit(0);
  return attempts <= 32768 && result.ways === 1 ? result.parts : undefined;
}

function partitionSourceOrder(items: Item[], page: OrderListingPdfGeometryPage, header: Header, columnOf: (item: Item) => number): SourceOrderPartition | undefined {
  if (!items.length || columnOf(items[0]) !== 1) return undefined;
  const cuts: Array<{ index: number; cells: Map<ColumnKey, Item[]>; values: Partial<Record<ColumnKey, string>> }> = [];
  for (let index = 1; index < items.length; index++) {
    const key = header.columns[columnOf(items[index])]?.key;
    if (key !== 'orderId' && key !== 'orderCategory') continue;
    const scalar = readScalarSuffix(items.slice(index), page, header); if (!scalar) continue;
    const left = items.slice(0, index);
    const closesTracks = [...scalar.cells].every(([cellKey, own]) => {
      const column = header.columns.findIndex(value => value.key === cellKey);
      return !left.some(item => columnOf(item) === column && near(item.x, own[0].x));
    });
    if (closesTracks) cuts.push({ index, ...scalar });
  }
  const withId = cuts.filter(cut => cut.cells.has('orderId')), candidates = withId.length ? withId : cuts;
  if (candidates.length !== 1) return undefined;
  const cut = candidates[0], summaryItems = items.slice(0, cut.index);
  if (!summaryItems.length || summaryItems.some(item => item.x < header.columns[1].x - TOLERANCE)) return undefined;
  const idColumn = header.columns.findIndex(column => column.key === 'orderId');
  if (!cut.cells.has('orderId') && idColumn >= 0 && summaryItems.some(item => columnOf(item) === idColumn && near(item.y, cut.cells.get('orderCategory')![0].y) && item.x + item.width <= header.columns[idColumn + 1].x + TOLERANCE)) return undefined;
  const cells = new Map<ColumnKey, Item[]>([['orderSummary', summaryItems], ...cut.cells]);
  const required: ColumnKey[] = ['orderSummary', 'orderCategory', 'orderStatus', 'revisionDate', ...(header.columns.some(column => column.key === 'orderDate') ? ['orderDate' as const] : [])];
  const first = required.map(key => cells.get(key)![0].y);
  const centers = required.map(key => { const own = cells.get(key)!; return (Math.min(...own.map(item => item.y)) + Math.max(...own.map(item => item.y))) / 2; });
  if (Math.max(...first) - Math.min(...first) > TOLERANCE && Math.max(...centers) - Math.min(...centers) > TOLERANCE) return undefined;
  return { items, cells, values: cut.values, summaryItems };
}

function readScalarSuffix(items: Item[], page: OrderListingPdfGeometryPage, header: Header): { cells: Map<ColumnKey, Item[]>; values: Partial<Record<ColumnKey, string>> } | undefined {
  const cells = new Map<ColumnKey, Item[]>();
  let previousColumn = -1, previous: Item | undefined;
  for (const item of items) {
    const column = header.columns.reduce((found, value, index) => item.x >= value.x - TOLERANCE ? index : found, -1);
    const key = header.columns[column]?.key, right = header.columns[column + 1]?.x ?? page.width - header.columns[0].x;
    if (!key || key === 'residentName' || key === 'orderSummary' || column < previousColumn || item.x + item.width > right + TOLERANCE || column === previousColumn && previous && (item.y < previous.y - TOLERANCE || near(item.y, previous.y) && item.x < previous.x + previous.width - TOLERANCE)) return undefined;
    const owned = cells.get(key) ?? []; owned.push(item); cells.set(key, owned); previousColumn = column; previous = item;
  }
  const values = Object.fromEntries([...cells].map(([key, items]) => [key, key === 'orderId' ? items.map(item => item.text).join('').trim() : cellText(items)])) as Partial<Record<ColumnKey, string>>;
  if (!CATEGORIES.has((values.orderCategory ?? '').toLowerCase()) || !STATUSES.has((values.orderStatus ?? '').toLowerCase()) || !printedDateTime(values.revisionDate ?? '') || header.columns.some(column => column.key === 'orderDate') && !printedDateTime(values.orderDate ?? '') || values.supplyLastOrderDate && !printedDateTime(values.supplyLastOrderDate) || values.orderId && !/^\S+$/u.test(values.orderId)) return undefined;
  return { cells, values };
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
  const history = parseReportMetadata('Order Status: ' + filters.get('order status'), { family: 'orders' });
  if (history.orderHistoryIncluded) {
    header.metadata.orderHistoryIncluded = true;
    header.metadata.orderActiveIncluded = history.orderActiveIncluded;
  }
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
    if (previous && (previous.pageNumber !== item.pageNumber || !near(previous.y, item.y) || /\s$/.test(previous.text) || /^\s/.test(item.text) || item.x - previous.x - previous.width > 1.2)) text += ' ';
    text += item.text; previous = item;
  }
  return clean(text);
}

/** Geometry line separators are display reconstruction, not identifier bytes. */
function sourceResident(items: Item[]): { name: string; key: string } | undefined {
  const raw = items.map(item => item.text).join('');
  const match = /^([^()]+?)\s*\(([^()\s]+)\)$/u.exec(raw);
  if (!match) return undefined;
  const displayed = cellText(items), boundary = displayed.indexOf('(');
  const name = clean(displayed.slice(0, boundary));
  return boundary > 0 && name ? { name, key: match[2] } : undefined;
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
