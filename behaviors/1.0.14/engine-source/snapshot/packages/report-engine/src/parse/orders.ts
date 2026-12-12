/**
 * Order Listing parser (source: PCC Orders / Order Listing Report).
 *
 * The parser emits neutral canonical order/medication/respiratory observations
 * from source-provided rows. It does not infer clinical follow-up, agenda
 * routing, missing documentation, or ActionItem behavior.
 */

import { parseOrderMedicationDetails } from '../data/psychotropics.js';
import type { MedicationDetails } from '../data/psychotropics.js';
import { dataPointById } from '../schema/dataPointCatalog.js';
import { pccProfile } from '../profiles/pcc.profile.js';
import { parseCsv, readAlias, normalizeHeader } from './csv.js';
import { collapseWhitespace, normalizeDate, slug, truncate } from './normalize.js';
import type {
  CanonicalParsedObservation,
  ColumnAliasMap,
  FamilyRecognition,
  NeutralRow,
  ParsedReport,
  ParsedReportMetric,
  ParsedReportSummary,
  ParseOptions,
  ParseWarning,
} from './types.js';
import type { DataPointId } from '../schema/dataPointCatalog.js';

export const ORDERS_RECOGNITION: FamilyRecognition = {
  reportFamily: 'orders',
  filenameHints: ['orders', 'order listing', 'order-listing', 'order_listing'],
  columnAnchors: ['resident name', 'order summary', 'order category', 'order status', 'revision date'],
  textAnchors: ['order listing report', 'order status', 'order summary', 'revision date'],
};

const ORDER_NEW_DATA_POINT_ID = 'order.new' satisfies DataPointId;
const ANTIBIOTIC_NEW_DATA_POINT_ID = 'med.antibiotic.new' satisfies DataPointId;
const ANTIBIOTIC_ACTIVE_DATA_POINT_ID = 'med.antibiotic.active' satisfies DataPointId;
const ANTIPSYCHOTIC_NEW_DATA_POINT_ID = 'med.antipsychotic.new' satisfies DataPointId;
const ANTIPSYCHOTIC_ACTIVE_DATA_POINT_ID = 'med.antipsychotic.active' satisfies DataPointId;
const O2_ORDER_DATA_POINT_ID = 'med.o2_order' satisfies DataPointId;
const ORDERS_SOURCE_REPORT = 'Orders';
const ORDERS_SOURCE_SECTION = 'Order Listing Report';
const ORDER_RESIDENT_PATTERN = /(?:^|\s)([A-Z][A-Za-z'-]{1,40}(?:\s+[A-Z][A-Za-z'-]{1,40}){0,2},\s+[A-Z][A-Za-z'.-]{1,40}(?:\s+[A-Z0-9][A-Za-z0-9'.-]{0,40}){0,3})\s+\(([A-Z0-9-]+)\)/;

const COLUMNS: ColumnAliasMap = {
  resident: ['Resident Name', 'Resident', 'Name'],
  residentKey: ['Resident Number', 'Resident #', 'Resident ID', 'MRN', 'Medical Record #'],
  orderSummary: ['Order Summary', 'Order', 'Summary', 'Order Text'],
  orderCategory: ['Order Category', 'Category'],
  orderStatus: ['Order Status', 'Status'],
  revisionDate: ['Revision Date', 'Created/Revision Date', 'Created Date', 'Order Date'],
  orderDate: ['Order Date'],
  supplyLastOrderDate: ['Supply Last Order Date', 'Last Order Date'],
  supplyReorder: ['Supply Reorder', 'Reorder'],
};

type OrderListingSourceRow = {
  residentName: string;
  residentKey: string;
  orderSummary: string;
  /** Exact opaque printed identifier when an owned PDF Order ID cell exists. */
  orderId?: string;
  orderCategory: string;
  orderStatus: string;
  revisionDate: string;
  /** Printed Order Date, kept separate from the revision date when supplied. */
  orderDate?: string;
  supplyLastOrderDate: string;
  supplyReorder: string;
  rowIndex: number;
};

export type OrderListingRow = OrderListingSourceRow & MedicationDetails;

type OrderObservationArgs = {
  row: OrderListingRow;
  dataPointId: DataPointId;
  subtype: string;
  sourceField: string;
  value: Record<string, unknown>;
};

/** True when text / filename looks like a PCC Order Listing export. */
export function recognizesOrders(text: string, options: ParseOptions = {}): boolean {
  const fileName = normalizeHeader(options.fileName || '');
  if (ORDERS_RECOGNITION.filenameHints.some((hint) => fileName.includes(normalizeHeader(hint)))) {
    return true;
  }

  const normalizedText = normalizeHeader(text.slice(0, 5000));
  const textHits = ORDERS_RECOGNITION.textAnchors.filter((anchor) =>
    normalizedText.includes(normalizeHeader(anchor))
  ).length;
  if (textHits >= 2) {
    return true;
  }

  const { header } = parseCsv(text);
  const normalizedHeaders = header.map(normalizeHeader);
  const columnHits = ORDERS_RECOGNITION.columnAnchors.filter((anchor) =>
    normalizedHeaders.some((column) => column === normalizeHeader(anchor))
  ).length;

  return columnHits >= 4;
}

/** Parse an Order Listing export into neutral canonical observations. */
export function parseOrders(text: string): ParsedReport {
  const sourceRows = parseOrderListingRows(text);
  const warnings: ParseWarning[] = [];

  if (sourceRows.length === 0) {
    warnings.push({
      code: 'orders.rows-unrecognized',
      message: 'No Order Listing rows were recognized. Parser supports PCC extracted table text and CSV-shaped rows.',
    });
  }

  const neutralRows = sourceRows.flatMap(buildNeutralRowsForOrder);
  const skippedRows = sourceRows.length - new Set(neutralRows.map((row) => getSourceRowBase(row.sourceRowRef))).size;

  return {
    family: 'orders',
    domain: dataPointById[ORDER_NEW_DATA_POINT_ID].domain,
    rowCount: neutralRows.length,
    rows: neutralRows,
    observations: neutralRows.flatMap((row) => row.observations),
    warnings,
    summary: buildOrdersSummary(sourceRows, neutralRows, skippedRows),
  };
}

export function parseOrderListingRows(text: string): OrderListingRow[] {
  const { header } = parseCsv(text);
  const categoryPresent = !hasOrderCsvHeaders(header) || header.some(column => COLUMNS.orderCategory.map(normalizeHeader).includes(normalizeHeader(column)));
  return parseOrderListingSourceRows(text).map((row) => ({ ...row, ...parseOrderMedicationDetails(row.orderSummary, categoryPresent ? row.orderCategory : undefined) }));
}

/**
 * Snapshot intake requires every source row to resolve. Existing best-effort
 * consumers keep parseOrderListingRows; callers of this API get all rows or a
 * generic failure that contains no source names, identifiers or order text.
 */
export function parseOrderListingStrict(text: string): OrderListingRow[] {
  const csv = parseCsv(text);
  const isCsv = hasOrderCsvHeaders(csv.header);
  const sourceRowCount = isCsv
    ? csv.rows.filter((row) => Object.values(row).some((value) => value.trim())).length
    : [...collapseWhitespace(text).matchAll(new RegExp(ORDER_RESIDENT_PATTERN.source, 'g'))].length;
  const sourceRows = isCsv ? parseOrderCsvRows(text) : parseOrderListingSourceRows(text);
  if (sourceRowCount === 0 || sourceRows.length !== sourceRowCount) {
    throw new Error('The Order Listing could not be read completely. No orders were added.');
  }
  const categoryPresent = !isCsv || csv.header.some(column => COLUMNS.orderCategory.map(normalizeHeader).includes(normalizeHeader(column)));
  return sourceRows.map((row) => ({ ...row, ...parseOrderMedicationDetails(row.orderSummary, categoryPresent ? row.orderCategory : undefined) }));
}

function parseOrderListingSourceRows(text: string): OrderListingSourceRow[] {
  const csvRows = parseOrderCsvRows(text);
  if (csvRows.length > 0) return csvRows;

  const normalizedText = collapseWhitespace(text);
  const residentRegex = new RegExp(ORDER_RESIDENT_PATTERN.source, 'g');
  const matches: Array<{ index: number; residentName: string; residentKey: string; end: number }> = [];
  let match: RegExpExecArray | null;

  while ((match = residentRegex.exec(normalizedText)) !== null) {
    matches.push({
      index: match.index,
      residentName: collapseWhitespace(match[1]),
      residentKey: match[2],
      end: match.index + match[0].length,
    });
  }

  return matches.map((current, index) => {
    const next = matches[index + 1];
    const rowText = stripTrailingPageHeader(
      normalizedText.slice(current.end, next ? next.index : normalizedText.length)
    );
    const parsed = parseOrderRowText(rowText);
    if (!parsed) return undefined;

    return {
      residentName: current.residentName,
      residentKey: current.residentKey,
      rowIndex: index + 1,
      ...parsed,
    };
  }).filter((row): row is OrderListingSourceRow => Boolean(row));
}

function stripTrailingPageHeader(rowText: string): string {
  const nextPageHeader = rowText.search(/\bFacility\s*#\s*:/i);
  return collapseWhitespace(nextPageHeader >= 0 ? rowText.slice(0, nextPageHeader) : rowText);
}

function parseOrderCsvRows(text: string): OrderListingSourceRow[] {
  const { header, rows } = parseCsv(text);
  if (!hasOrderCsvHeaders(header)) return [];

  return rows.map((row, index) => {
    const parsedResident = parseResidentValue(readAlias(row, COLUMNS.resident));
    const orderSummary = readAlias(row, COLUMNS.orderSummary);
    const revisionDate = readAlias(row, COLUMNS.revisionDate);
    const orderDate = readAlias(row, COLUMNS.orderDate);
    if (!parsedResident.name || !orderSummary || !revisionDate) return undefined;

    return {
      residentName: parsedResident.name,
      residentKey: parsedResident.key || readAlias(row, COLUMNS.residentKey),
      orderSummary,
      orderCategory: readAlias(row, COLUMNS.orderCategory),
      orderStatus: readAlias(row, COLUMNS.orderStatus),
      revisionDate,
      ...(orderDate ? { orderDate } : {}),
      supplyLastOrderDate: readAlias(row, COLUMNS.supplyLastOrderDate),
      supplyReorder: readAlias(row, COLUMNS.supplyReorder),
      rowIndex: index + 1,
    };
  }).filter((row): row is OrderListingSourceRow => Boolean(row));
}

function hasOrderCsvHeaders(header: string[]): boolean {
  const normalizedHeaders = header.map(normalizeHeader);
  return ['resident name', 'order summary', 'order status', 'revision date'].every((anchor) => normalizedHeaders.includes(anchor));
}

function parseOrderRowText(rowText: string): Omit<OrderListingSourceRow, 'residentName' | 'residentKey' | 'rowIndex'> | undefined {
  const statusPattern = '(Pending Clinical Review|Pending Confirmation|Discontinued|Completed|Struck out|Active|On hold)';
  const categoryPattern = '(Other|Pharmacy|Laboratory|Diagnostic|Dietary - Diet|Dietary - Supplements|Enteral - Feed)';
  const match = new RegExp(`^(.*?)\\s+${categoryPattern}\\s+${statusPattern}\\s+(\\d{1,2}/\\d{1,2}/\\d{4})(?:\\s+(\\d{1,2}/\\d{1,2}/\\d{4}))?(?:\\s+([YN]))?\\s*$`, 'i').exec(rowText);
  if (!match) return undefined;

  return {
    orderSummary: normalizePdfOrderSummary(match[1]),
    orderCategory: collapseWhitespace(match[2]),
    orderStatus: collapseWhitespace(match[3]),
    revisionDate: collapseWhitespace(match[4]),
    supplyLastOrderDate: collapseWhitespace(match[5] || ''),
    supplyReorder: collapseWhitespace(match[6] || ''),
  };
}

function normalizePdfOrderSummary(value: string): string {
  const summary = collapseWhitespace(value);
  if (!/Interventions attempted\/offered for behavior:/i.test(summary)) return summary;
  return summary.replace(/\b([A-J])=\s+(?=[A-Za-z])/g, '$1=');
}

function buildNeutralRowsForOrder(row: OrderListingRow): NeutralRow[] {
  if (isVoidedOrDiscontinued(row.orderStatus)) return [];

  const rows: NeutralRow[] = [];
  const normalizedSummary = normalizeHeader(row.orderSummary);
  const orderType = classifyOrderType(row, normalizedSummary);

  if (isAntibioticOrder(normalizedSummary)) {
    if (isNewOrderEventStatus(row.orderStatus)) {
      rows.push(buildNeutralRow({
        row,
        dataPointId: ANTIBIOTIC_NEW_DATA_POINT_ID,
        subtype: 'antibiotic-new',
        sourceField: 'Order Summary',
        value: buildPresenceOrderValue(row, { orderType, medicationClass: 'antibiotic', eventType: 'new-order' }),
      }));
    }
    if (isActiveMedicationStatus(row.orderStatus)) {
      rows.push(buildNeutralRow({
        row,
        dataPointId: ANTIBIOTIC_ACTIVE_DATA_POINT_ID,
        subtype: 'antibiotic-active',
        sourceField: 'Order Summary',
        value: buildPresenceOrderValue(row, { orderType, medicationClass: 'antibiotic', rosterStatus: 'active-or-held' }),
      }));
    }
    return rows;
  }

  if (row.psychotropicClass === 'antipsychotic') {
    if (isNewOrderEventStatus(row.orderStatus)) {
      rows.push(buildNeutralRow({
        row,
        dataPointId: ANTIPSYCHOTIC_NEW_DATA_POINT_ID,
        subtype: 'antipsychotic-new',
        sourceField: 'Order Summary',
        value: buildPresenceOrderValue(row, { orderType, medicationClass: 'antipsychotic', eventType: 'new-order' }),
      }));
    }
    if (isActiveMedicationStatus(row.orderStatus)) {
      rows.push(buildNeutralRow({
        row,
        dataPointId: ANTIPSYCHOTIC_ACTIVE_DATA_POINT_ID,
        subtype: 'antipsychotic-active',
        sourceField: 'Order Summary',
        value: buildPresenceOrderValue(row, { orderType, medicationClass: 'antipsychotic', rosterStatus: 'active-or-held' }),
      }));
    }
    return rows;
  }

  if (isOxygenOrder(normalizedSummary) && isStandingOrderStatus(row.orderStatus)) {
    rows.push(buildNeutralRow({
      row,
      dataPointId: O2_ORDER_DATA_POINT_ID,
      subtype: 'oxygen-order',
      sourceField: 'Order Summary',
      value: buildPresenceOrderValue(row, { orderType, deviceType: 'oxygen' }),
    }));
  }

  if (isNewOrderEventStatus(row.orderStatus)) {
    rows.push(buildNeutralRow({
      row,
      dataPointId: ORDER_NEW_DATA_POINT_ID,
      subtype: orderType,
      sourceField: 'Order Category',
      value: {
        status: orderType,
        ...buildOrderValue(row),
      },
    }));
  }

  return rows;
}

function buildNeutralRow(args: OrderObservationArgs): NeutralRow {
  const sourceRowBase = buildSourceRowBase(args.row);
  const sourceRowRef = `${sourceRowBase}-${slug(args.dataPointId)}-${args.subtype}`;
  const effectiveDate = normalizeDate(args.row.revisionDate);
  const fields = compactStringRecord({
    orderSummary: args.row.orderSummary,
    medicationName: args.row.medicationName,
    medicationKey: args.row.medicationKey,
    psychotropicClass: args.row.psychotropicClass,
    strength: args.row.strength,
    frequency: args.row.frequency,
    isPrn: String(args.row.isPrn),
    orderCategory: args.row.orderCategory,
    orderStatus: args.row.orderStatus,
    revisionDate: args.row.revisionDate,
    revisionDateIso: effectiveDate,
    supplyLastOrderDate: args.row.supplyLastOrderDate,
    supplyReorder: args.row.supplyReorder,
    orderType: classifyOrderType(args.row, normalizeHeader(args.row.orderSummary)),
    dataPointId: args.dataPointId,
  });
  const observations = [buildCanonicalObservation({
    row: args.row,
    dataPointId: args.dataPointId,
    sourceField: args.sourceField,
    sourceRowRef,
    effectiveDate,
    value: args.value,
  })];

  return {
    dataPointId: args.dataPointId,
    domain: dataPointById[args.dataPointId].domain,
    subtype: args.subtype,
    resident: args.row.residentName,
    residentKey: args.row.residentKey || undefined,
    eventDate: effectiveDate || args.row.revisionDate || undefined,
    summary: truncate(buildOrderSummary(args.row, args.subtype)),
    fields,
    sourceRowRef,
    observations,
  };
}

function buildCanonicalObservation(input: {
  row: OrderListingRow;
  dataPointId: DataPointId;
  sourceField: string;
  sourceRowRef: string;
  effectiveDate: string;
  value: Record<string, unknown>;
}): CanonicalParsedObservation {
  const source: CanonicalParsedObservation['source'] = {
    report: ORDERS_SOURCE_REPORT,
    sourceField: input.sourceField,
    parserType: 'pdf-table',
    cadence: dataPointById[input.dataPointId].cadence,
    section: ORDERS_SOURCE_SECTION,
    rowId: input.sourceRowRef,
  };
  if (input.effectiveDate) source.effectiveDate = input.effectiveDate;

  const resident: NonNullable<CanonicalParsedObservation['resident']> = {
    residentName: input.row.residentName,
  };
  if (input.row.residentKey) resident.sourceResidentKey = input.row.residentKey;

  return {
    dataPointId: input.dataPointId,
    ehrId: pccProfile.ehrId,
    profileVersion: pccProfile.profileVersion,
    source,
    resident,
    value: input.value,
    confidence: 'HighTypedCell',
  };
}

function buildPresenceOrderValue(row: OrderListingRow, extras: Record<string, unknown>): Record<string, unknown> {
  return {
    present: true,
    ...buildOrderValue(row),
    ...extras,
  };
}

function buildOrderValue(row: OrderListingRow): Record<string, unknown> {
  return { ...compactUnknownRecord({
    orderRef: buildSourceRowBase(row),
    orderSummary: row.orderSummary,
    medicationName: row.medicationName,
    medicationKey: row.medicationKey,
    psychotropicClass: row.psychotropicClass,
    strength: row.strength,
    frequency: row.frequency,
    isPrn: row.isPrn,
    orderCategory: row.orderCategory,
    orderStatus: row.orderStatus,
    revisionDate: normalizeDate(row.revisionDate) || row.revisionDate,
    printedRevisionDate: row.revisionDate,
    supplyLastOrderDate: normalizeDate(row.supplyLastOrderDate) || row.supplyLastOrderDate,
    supplyReorder: row.supplyReorder,
  }), strength: row.strength };
}

function buildOrdersSummary(sourceRows: OrderListingRow[], rows: NeutralRow[], skippedRows: number): ParsedReportSummary {
  const counts = new Map<DataPointId, number>();
  rows.forEach((row) => counts.set(row.dataPointId, (counts.get(row.dataPointId) || 0) + 1));
  const dateRange = getDateRange(rows);

  return {
    title: 'Orders Summary',
    metrics: [
      { key: 'sourceRows', label: 'Source rows', value: sourceRows.length },
      { key: 'observations', label: 'Canonical observations', value: rows.length },
      { key: 'skippedRows', label: 'Skipped void/discontinued rows', value: skippedRows },
      { key: 'dateRange', label: 'Date range', value: dateRange || 'Not printed' },
    ],
    sections: [
      {
        key: 'canonical-observations',
        label: 'Canonical Observations',
        metrics: [
          buildCountMetric('orderNew', 'Generic new orders', counts.get(ORDER_NEW_DATA_POINT_ID) || 0),
          buildCountMetric('antibioticNew', 'New antibiotics', counts.get(ANTIBIOTIC_NEW_DATA_POINT_ID) || 0),
          buildCountMetric('antibioticActive', 'Active antibiotics', counts.get(ANTIBIOTIC_ACTIVE_DATA_POINT_ID) || 0),
          buildCountMetric('antipsychoticNew', 'New antipsychotics', counts.get(ANTIPSYCHOTIC_NEW_DATA_POINT_ID) || 0),
          buildCountMetric('antipsychoticActive', 'Active antipsychotics', counts.get(ANTIPSYCHOTIC_ACTIVE_DATA_POINT_ID) || 0),
          buildCountMetric('oxygenOrders', 'O2 orders', counts.get(O2_ORDER_DATA_POINT_ID) || 0),
        ],
      },
    ],
  };
}

function buildCountMetric(key: string, label: string, value: number): ParsedReportMetric {
  return { key, label, value, intent: value > 0 ? 'attention' : 'neutral' };
}

function buildOrderSummary(row: OrderListingRow, subtype: string): string {
  return `${formatSubtype(subtype)} for ${row.residentName}: ${row.orderSummary} (${row.orderStatus}${row.revisionDate ? `, ${normalizeDate(row.revisionDate) || row.revisionDate}` : ''}).`;
}

function buildSourceRowBase(row: OrderListingRow): string {
  return `ORD-${String(row.rowIndex).padStart(3, '0')}-${slug(row.residentKey || row.residentName)}`;
}

function getSourceRowBase(sourceRowRef: string): string {
  const parts = sourceRowRef.split('-');
  return parts.slice(0, 3).join('-');
}

function classifyOrderType(row: OrderListingRow, normalizedSummary: string): 'medication' | 'monitoring' | 'diet' | 'diagnostic' | 'treatment' | 'other' {
  const category = normalizeHeader(row.orderCategory);
  if (category === 'laboratory') return 'diagnostic';
  if (hasAny(normalizedSummary, ['cbc', 'cmp', 'bmp', 'x ray', 'xray', 'x-ray', 'lab', 'culture', 'urinalysis'])) return 'diagnostic';
  if (hasAny(normalizedSummary, ['diet', 'supplement', 'nutrition', 'enteral', 'intake', 'tube feeding'])) return 'diet';
  if (hasAny(normalizedSummary, ['monitor', 'vital signs', 'blood glucose', 'accucheck', 'neuro checks', 'oxygen saturation'])) return 'monitoring';
  if (hasAny(normalizedSummary, ['wound', 'dressing', 'skin prep', 'reposition', 'therapy', 'evaluate and treat', 'treatment'])) return 'treatment';
  if (category === 'pharmacy') return 'medication';
  return 'other';
}

function isAntibioticOrder(normalizedSummary: string): boolean {
  return hasAny(normalizedSummary, [
    'antibiotic',
    'ceftriaxone',
    'azithromycin',
    'vancomycin',
    'doxycycline',
    'ciprofloxacin',
    'amoxicillin',
    'cephalexin',
    'nitrofurantoin',
    'levofloxacin',
    'bactrim',
    'sulfamethoxazole',
    'trimethoprim',
    'metronidazole',
  ]);
}

function isOxygenOrder(normalizedSummary: string): boolean {
  return hasAny(normalizedSummary, ['oxygen', 'o2', 'nasal cannula', 'sats', 'spo2']);
}

function isVoidedOrDiscontinued(status: string): boolean {
  const normalized = normalizeHeader(status);
  return normalized === 'discontinued' || normalized === 'struck out';
}

function isNewOrderEventStatus(status: string): boolean {
  return ['active', 'completed', 'pending clinical review', 'pending confirmation'].includes(normalizeHeader(status));
}

function isActiveMedicationStatus(status: string): boolean {
  return ['active', 'on hold'].includes(normalizeHeader(status));
}

function isStandingOrderStatus(status: string): boolean {
  return ['active', 'on hold', 'pending clinical review', 'pending confirmation'].includes(normalizeHeader(status));
}

function hasAny(value: string, signals: readonly string[]): boolean {
  return signals.some((signal) => value.includes(normalizeHeader(signal)));
}

function parseResidentValue(value: string): { name: string; key: string } {
  const match = /^(.*?)\s*\(([^()]+)\)\s*$/.exec(collapseWhitespace(value));
  return match
    ? { name: collapseWhitespace(match[1]), key: collapseWhitespace(match[2]) }
    : { name: collapseWhitespace(value), key: '' };
}

function compactStringRecord(values: Record<string, string | undefined>): Record<string, string> {
  const compacted: Record<string, string> = {};
  Object.keys(values).forEach((key) => {
    const value = collapseWhitespace(values[key] || '');
    if (value) compacted[key] = value;
  });
  return compacted;
}

function compactUnknownRecord(values: Record<string, unknown>): Record<string, unknown> {
  const compacted: Record<string, unknown> = {};
  Object.keys(values).forEach((key) => {
    const value = values[key];
    if (typeof value === 'string') {
      const clean = collapseWhitespace(value);
      if (clean) compacted[key] = clean;
    } else if (value != null) {
      compacted[key] = value;
    }
  });
  return compacted;
}

function getDateRange(rows: NeutralRow[]): string {
  const dates = rows
    .map((row) => row.eventDate)
    .filter((value): value is string => Boolean(value))
    .sort();

  if (dates.length === 0) return '';
  const first = dates[0];
  const last = dates[dates.length - 1];
  return first === last ? first : `${first} to ${last}`;
}

function formatSubtype(value: string): string {
  return value
    .split('-')
    .map((part) => part.charAt(0).toUpperCase() + part.slice(1))
    .join(' ');
}
