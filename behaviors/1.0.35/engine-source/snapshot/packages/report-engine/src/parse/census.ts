/**
 * Detailed Census parser (domain: census).
 *
 * Source: PCC Detailed Census export. This parser keeps to neutral ADT and
 * care-context observations only. Grid date columns are the source of truth for
 * hospital/out-of-building and discharge statuses; action codes identify
 * admission/readmission event rows when printed ADT date columns are absent.
 */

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

export const DETAILED_CENSUS_RECOGNITION: FamilyRecognition = {
  reportFamily: 'detailed-census',
  filenameHints: ['detailed census', 'detailed-census', 'detailed_census', 'census report'],
  columnAnchors: ['resident name', 'resident number', 'room', 'action code', 'payer code', 'care level'],
  textAnchors: ['detailed census'],
};

const CENSUS_ADMISSION_DATA_POINT_ID = 'census.admission' satisfies DataPointId;
const CENSUS_READMISSION_DATA_POINT_ID = 'census.readmission' satisfies DataPointId;
const CENSUS_DISCHARGE_DATA_POINT_ID = 'census.discharge' satisfies DataPointId;
const CENSUS_DEATH_DATA_POINT_ID = 'census.death' satisfies DataPointId;
const CENSUS_HOSPITAL_TRANSFER_DATA_POINT_ID = 'census.hospital_transfer' satisfies DataPointId;
const CENSUS_ED_VISIT_DATA_POINT_ID = 'census.ed_visit' satisfies DataPointId;
const CENSUS_CARE_CONTEXT_DATA_POINT_ID = 'census.care_context' satisfies DataPointId;
const DETAILED_CENSUS_SOURCE_REPORT = 'Detailed Census';

const COLUMNS: ColumnAliasMap = {
  resident: ['Resident Name', 'Resident', 'Name'],
  residentKey: ['Resident Number', 'Resident #', 'Resident ID', 'MRN', 'Medical Record #'],
  admissionDate: ['Admission Date', 'Admit Date'],
  dischargeDate: ['Discharge Date', 'Disch Date'],
  ytdDays: ['YTD', 'YTD Days'],
  room: ['Room', 'Room #', 'Unit/Room', 'Location'],
  roomRate: ['Room Rate', 'Level of Care'],
  numberOfDays: ['# of Days', 'Number of Days', 'Days'],
  actionCode: ['Action Code', 'Action'],
  payerCode: ['Payer Code', 'Payor Code'],
  payerName: ['Payer Name', 'Payor Name'],
  pdpmHipps: ['PDPM HIPPS', 'PDPM HIP'],
  careLevel: ['Care Level'],
  altCareLevel: ['Alt. Care Level', 'Alt Care Level', 'Alternate Care Level'],
};

type CensusDateCell = {
  column: string;
  date: string;
  value: string;
};

type CensusRowContext = {
  row: Record<string, string>;
  rowIndex: number;
  rowIdBase: string;
  resident: string;
  residentKey: string;
  location: string;
  admissionDate: string;
  dischargeDate: string;
  actionCode: string;
  activeDates: CensusDateCell[];
  baseFields: Record<string, string>;
};

type CensusEventArgs = {
  dataPointId: DataPointId;
  subtype: string;
  sourceRowSuffix: string;
  sourceField: string;
  sourceDate: string;
  summary: string;
  value: Record<string, unknown>;
  fields?: Record<string, string>;
};

/** True when the text / filename looks like a PCC Detailed Census export. */
export function recognizesDetailedCensus(text: string, options: ParseOptions = {}): boolean {
  const fileName = normalizeHeader(options.fileName || '');
  if (DETAILED_CENSUS_RECOGNITION.filenameHints.some((hint) => fileName.includes(normalizeHeader(hint)))) {
    return true;
  }

  const normalizedText = normalizeHeader(text.slice(0, 4000));
  if (DETAILED_CENSUS_RECOGNITION.textAnchors.some((anchor) => normalizedText.includes(normalizeHeader(anchor)))) {
    return true;
  }

  const { header } = parseCsv(text);
  const normalizedHeaders = header.map(normalizeHeader);
  const anchorHits = DETAILED_CENSUS_RECOGNITION.columnAnchors.filter((anchor) =>
    normalizedHeaders.some((column) => column === normalizeHeader(anchor))
  ).length;
  const hasResidentColumn = normalizedHeaders.some((column) => column === 'resident name' || column === 'resident');
  const hasDateGrid = header.some(isDateColumn);

  return hasResidentColumn && hasDateGrid && anchorHits >= 4;
}

/** Parse a PCC Detailed Census CSV/text export into neutral census candidates. */
export function parseDetailedCensus(text: string): ParsedReport {
  const { header, rows } = parseCsv(text);
  const warnings: ParseWarning[] = [];
  const neutralRows: NeutralRow[] = [];

  const hasResidentColumn = header.some((column) => ['resident name', 'resident'].includes(normalizeHeader(column)));
  if (!hasResidentColumn) {
    warnings.push({
      code: 'census.resident-column-unrecognized',
      message: 'No recognized resident-name column; rows without a resident were skipped.',
    });
  }

  rows.forEach((row, rowIndex) => {
    const context = buildRowContext(row, rowIndex);
    if (!context) return;

    if (hasCensusCareContext(context.row)) {
      neutralRows.push(buildCareContextRow(context));
    }

    const adtRow = buildAdtRow(context);
    if (adtRow) neutralRows.push(adtRow);
  });

  return {
    family: 'detailed-census',
    domain: dataPointById[CENSUS_CARE_CONTEXT_DATA_POINT_ID].domain,
    rowCount: neutralRows.length,
    rows: neutralRows,
    observations: neutralRows.flatMap((row) => row.observations),
    warnings,
    summary: buildCensusSummary(neutralRows, rows.length),
  };
}

function buildRowContext(row: Record<string, string>, rowIndex: number): CensusRowContext | undefined {
  const resident = readAlias(row, COLUMNS.resident);
  if (!resident) return undefined;

  const residentKey = readAlias(row, COLUMNS.residentKey);
  const activeDates = getCensusDateColumns(row);
  const actionCode = collapseWhitespace(readAlias(row, COLUMNS.actionCode)).toUpperCase();
  const admissionDate = readAlias(row, COLUMNS.admissionDate);
  const dischargeDate = readAlias(row, COLUMNS.dischargeDate);
  const location = readAlias(row, COLUMNS.room);
  const rowIdBase = `CEN-${String(rowIndex + 1).padStart(3, '0')}-${slug(residentKey || resident)}`;
  const baseFields = buildBaseFields(row, activeDates);

  return {
    row,
    rowIndex,
    rowIdBase,
    resident,
    residentKey,
    location,
    admissionDate,
    dischargeDate,
    actionCode,
    activeDates,
    baseFields,
  };
}

function buildCareContextRow(context: CensusRowContext): NeutralRow {
  const sourceDate = getCareContextDate(context);
  const value: Record<string, unknown> = {
    status: 'needs_mapping',
    ...pickCareContextValues(context.row),
  };
  if (context.actionCode) value.actionCode = context.actionCode;
  if (context.activeDates.length) value.censusStatusValues = uniqueStatusValues(context.activeDates);

  return buildNeutralRow(context, {
    dataPointId: CENSUS_CARE_CONTEXT_DATA_POINT_ID,
    subtype: 'care-context',
    sourceRowSuffix: 'CONTEXT',
    sourceField: 'Payer Code / Payer Name / Care Level / Alt. Care Level',
    sourceDate,
    summary: buildCareContextSummary(context, sourceDate),
    value,
    fields: {
      contextRowType: 'payer-care-level-snapshot',
      careContext: 'needs_mapping',
      careContextClassifier: 'facility-config-required',
    },
  });
}

function buildAdtRow(context: CensusRowContext): NeutralRow | undefined {
  const deathDates = context.activeDates.filter((item) => isDeathCensusStatus(item.value));
  if (deathDates.length > 0) {
    return buildEventRow(context, 'death', CENSUS_DEATH_DATA_POINT_ID, 'DEATH', 'Daily status death/deceased', deathDates);
  }

  if (isDeathAction(context.actionCode) && context.dischargeDate) {
    return buildEventRow(context, 'death', CENSUS_DEATH_DATA_POINT_ID, 'DEATH', 'Discharge Date / death action code', [], context.dischargeDate);
  }

  const edDates = context.activeDates.filter((item) => isEdVisitCensusStatus(item.value));
  if (edDates.length > 0) {
    return buildEventRow(context, 'ed-visit', CENSUS_ED_VISIT_DATA_POINT_ID, 'ED', 'Daily status ED/ER', edDates);
  }

  const hospitalDates = context.activeDates.filter((item) => isHospitalOutCensusStatus(item.value));
  if (hospitalDates.length > 0) {
    return buildEventRow(context, 'hospital-transfer', CENSUS_HOSPITAL_TRANSFER_DATA_POINT_ID, 'HOSPITAL', 'Daily status HP / HN3 / HUP', hospitalDates);
  }

  const dischargeDates = context.activeDates.filter((item) => isDischargeCensusStatus(item.value));
  if (dischargeDates.length > 0) {
    return buildEventRow(context, 'discharge', CENSUS_DISCHARGE_DATA_POINT_ID, 'DISCHARGE', 'Daily status D', dischargeDates, context.dischargeDate);
  }

  const admissionEventDate = getAdmissionEventDate(context);
  if (isReadmissionAction(context.actionCode) && admissionEventDate) {
    return buildEventRow(context, 'readmission', CENSUS_READMISSION_DATA_POINT_ID, 'READMISSION', 'Action Code / daily status A', [admissionEventDate], admissionEventDate.date);
  }

  if ((isAdmissionAction(context.actionCode) || Boolean(context.admissionDate)) && admissionEventDate) {
    return buildEventRow(context, 'admission', CENSUS_ADMISSION_DATA_POINT_ID, 'ADMISSION', 'Action Code / daily status A', [admissionEventDate], admissionEventDate.date);
  }

  return undefined;
}

function buildEventRow(
  context: CensusRowContext,
  subtype: string,
  dataPointId: DataPointId,
  sourceRowSuffix: string,
  sourceField: string,
  statusDates: CensusDateCell[],
  fallbackDate = ''
): NeutralRow {
  const sourceDate = normalizeDate(fallbackDate) || statusDates[0]?.date || '';
  const value: Record<string, unknown> = {
    present: true,
    eventType: subtype,
    adtEventId: `${context.rowIdBase}-${sourceRowSuffix}`,
  };
  if (context.actionCode) value.actionCode = context.actionCode;
  if (context.admissionDate) {
    value.admissionDate = normalizeDate(context.admissionDate) || context.admissionDate;
  } else if ((subtype === 'admission' || subtype === 'readmission') && sourceDate) {
    value.admissionDate = sourceDate;
  }
  if (context.dischargeDate) {
    value.dischargeDate = normalizeDate(context.dischargeDate) || context.dischargeDate;
  } else if ((subtype === 'discharge' || subtype === 'death') && sourceDate) {
    value.dischargeDate = sourceDate;
  }
  if (statusDates.length > 0) {
    value.statusDates = statusDates.map((item) => item.date);
    value.statusValues = uniqueStatusValues(statusDates);
  }

  return buildNeutralRow(context, {
    dataPointId,
    subtype,
    sourceRowSuffix,
    sourceField,
    sourceDate,
    summary: buildEventSummary(context, subtype, sourceDate, statusDates),
    value,
    fields: {
      eventType: subtype,
      ...(statusDates.length > 0 ? {
        eventStatusDates: statusDates.map((item) => item.date).join('|'),
        eventStatusValues: uniqueStatusValues(statusDates).join('|'),
      } : {}),
    },
  });
}

function buildNeutralRow(context: CensusRowContext, args: CensusEventArgs): NeutralRow {
  const sourceRowRef = `${context.rowIdBase}-${args.sourceRowSuffix}`;
  const fields = compactStringRecord({
    ...context.baseFields,
    ...args.fields,
  });
  const observations = [buildCanonicalObservation({
    context,
    dataPointId: args.dataPointId,
    sourceField: args.sourceField,
    sourceRowRef,
    sourceDate: args.sourceDate,
    value: args.value,
  })];

  return {
    dataPointId: args.dataPointId,
    domain: dataPointById[args.dataPointId].domain,
    subtype: args.subtype,
    resident: context.resident,
    residentKey: context.residentKey || undefined,
    eventDate: args.sourceDate || undefined,
    location: context.location || undefined,
    summary: truncate(args.summary),
    fields,
    sourceRowRef,
    observations,
  };
}

function buildCanonicalObservation(input: {
  context: CensusRowContext;
  dataPointId: DataPointId;
  sourceField: string;
  sourceRowRef: string;
  sourceDate: string;
  value: Record<string, unknown>;
}): CanonicalParsedObservation {
  const source: CanonicalParsedObservation['source'] = {
    report: DETAILED_CENSUS_SOURCE_REPORT,
    sourceField: input.sourceField,
    parserType: 'csv',
    cadence: 'daily',
    section: 'Detailed Census',
    rowId: input.sourceRowRef,
  };
  if (input.sourceDate) source.effectiveDate = input.sourceDate;

  const resident: NonNullable<CanonicalParsedObservation['resident']> = {
    residentName: input.context.resident,
  };
  if (input.context.residentKey) resident.sourceResidentKey = input.context.residentKey;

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

function buildBaseFields(row: Record<string, string>, activeDates: CensusDateCell[]): Record<string, string> {
  const admissionDate = readAlias(row, COLUMNS.admissionDate);
  const dischargeDate = readAlias(row, COLUMNS.dischargeDate);
  const statusValues = uniqueStatusValues(activeDates);

  return compactStringRecord({
    residentNumber: readAlias(row, COLUMNS.residentKey),
    admissionDate,
    admissionDateIso: normalizeDate(admissionDate),
    dischargeDate,
    dischargeDateIso: normalizeDate(dischargeDate),
    ytdDays: readAlias(row, COLUMNS.ytdDays),
    room: readAlias(row, COLUMNS.room),
    roomRate: readAlias(row, COLUMNS.roomRate),
    numberOfDays: readAlias(row, COLUMNS.numberOfDays),
    actionCode: readAlias(row, COLUMNS.actionCode),
    payerCode: readAlias(row, COLUMNS.payerCode),
    payerName: readAlias(row, COLUMNS.payerName),
    pdpmHipps: readAlias(row, COLUMNS.pdpmHipps),
    careLevel: readAlias(row, COLUMNS.careLevel),
    altCareLevel: readAlias(row, COLUMNS.altCareLevel),
    firstCensusDate: activeDates[0]?.date,
    lastCensusDate: activeDates[activeDates.length - 1]?.date,
    firstCensusStatusValue: activeDates[0]?.value,
    lastCensusStatusValue: activeDates[activeDates.length - 1]?.value,
    censusDateCount: activeDates.length > 0 ? String(activeDates.length) : undefined,
    censusStatusValues: statusValues.join('|'),
  });
}

function pickCareContextValues(row: Record<string, string>): Record<string, string> {
  return compactStringRecord({
    payerCode: readAlias(row, COLUMNS.payerCode),
    payerName: readAlias(row, COLUMNS.payerName),
    careLevel: readAlias(row, COLUMNS.careLevel),
    altCareLevel: readAlias(row, COLUMNS.altCareLevel),
    pdpmHipps: readAlias(row, COLUMNS.pdpmHipps),
  });
}

function hasCensusCareContext(row: Record<string, string>): boolean {
  return Object.values(pickCareContextValues(row)).some((value) => Boolean(collapseWhitespace(value)));
}

function getCareContextDate(context: CensusRowContext): string {
  return context.activeDates[context.activeDates.length - 1]?.date ||
    normalizeDate(context.dischargeDate) ||
    normalizeDate(context.admissionDate) ||
    '';
}

function buildCareContextSummary(context: CensusRowContext, sourceDate: string): string {
  const payerCode = readAlias(context.row, COLUMNS.payerCode);
  const payerName = readAlias(context.row, COLUMNS.payerName);
  const careLevel = readAlias(context.row, COLUMNS.careLevel);
  const altCareLevel = readAlias(context.row, COLUMNS.altCareLevel);
  const payer = collapseWhitespace([payerCode, payerName ? `(${payerName})` : ''].filter(Boolean).join(' '));
  const care = collapseWhitespace([
    careLevel ? `care level ${careLevel}` : '',
    altCareLevel ? `alt ${altCareLevel}` : '',
  ].filter(Boolean).join(', '));
  const when = sourceDate ? ` as of ${sourceDate}` : '';

  return `Census care context for ${context.resident}${when}: payer ${payer || 'not listed'}${care ? `; ${care}` : ''}. Classification needs facility mapping.`;
}

function buildEventSummary(
  context: CensusRowContext,
  subtype: string,
  sourceDate: string,
  statusDates: CensusDateCell[]
): string {
  const dateText = statusDates.length > 1
    ? statusDates.map((item) => item.date).join(', ')
    : sourceDate;
  const action = context.actionCode ? ` action ${context.actionCode}` : '';

  switch (subtype) {
    case 'hospital-transfer':
      return `Hospital/out-of-building census status visible for ${context.resident}${dateText ? ` on ${dateText}` : ''}.`;
    case 'ed-visit':
      return `ED/ER census status visible for ${context.resident}${dateText ? ` on ${dateText}` : ''}.`;
    case 'discharge':
      return `Discharge status visible for ${context.resident}${sourceDate ? ` on ${sourceDate}` : ''}.`;
    case 'death':
      return `Death/deceased census status visible for ${context.resident}${sourceDate ? ` on ${sourceDate}` : ''}.`;
    case 'readmission':
      return `Readmission-like census${action} visible for ${context.resident}${sourceDate ? ` on ${sourceDate}` : ''}.`;
    case 'admission':
      return `Admission census${action} visible for ${context.resident}${sourceDate ? ` on ${sourceDate}` : ''}.`;
    default:
      return `Detailed Census ${subtype} visible for ${context.resident}${sourceDate ? ` on ${sourceDate}` : ''}.`;
  }
}

function buildCensusSummary(rows: NeutralRow[], sourceRows: number): ParsedReportSummary {
  const counts = new Map<DataPointId, number>();
  rows.forEach((row) => counts.set(row.dataPointId, (counts.get(row.dataPointId) || 0) + 1));
  const adtCount = rows.filter((row) => row.dataPointId !== CENSUS_CARE_CONTEXT_DATA_POINT_ID).length;
  const dateRange = getDateRange(rows);

  const metrics: ParsedReportMetric[] = [
    { key: 'sourceRows', label: 'Source rows', value: sourceRows },
    { key: 'candidates', label: 'Neutral candidates', value: rows.length },
    { key: 'adtEvents', label: 'ADT events', value: adtCount, intent: adtCount > 0 ? 'attention' : 'neutral' },
    { key: 'dateRange', label: 'Date range', value: dateRange || 'Not printed' },
  ];

  return {
    title: 'Detailed Census Summary',
    metrics,
    sections: [
      {
        key: 'canonical-observations',
        label: 'Canonical Observations',
        metrics: [
          buildCountMetric('careContext', 'Care context', counts.get(CENSUS_CARE_CONTEXT_DATA_POINT_ID) || 0),
          buildCountMetric('admissions', 'Admissions', counts.get(CENSUS_ADMISSION_DATA_POINT_ID) || 0),
          buildCountMetric('readmissions', 'Readmissions', counts.get(CENSUS_READMISSION_DATA_POINT_ID) || 0),
          buildCountMetric('discharges', 'Discharges', counts.get(CENSUS_DISCHARGE_DATA_POINT_ID) || 0),
          buildCountMetric('deaths', 'Deaths', counts.get(CENSUS_DEATH_DATA_POINT_ID) || 0),
          buildCountMetric('hospitalTransfers', 'Hospital transfers', counts.get(CENSUS_HOSPITAL_TRANSFER_DATA_POINT_ID) || 0),
          buildCountMetric('edVisits', 'ED visits', counts.get(CENSUS_ED_VISIT_DATA_POINT_ID) || 0),
        ],
      },
    ],
  };
}

function buildCountMetric(key: string, label: string, value: number): ParsedReportMetric {
  return { key, label, value, intent: value > 0 ? 'attention' : 'neutral' };
}

function getCensusDateColumns(row: Record<string, string>): CensusDateCell[] {
  return Object.keys(row)
    .filter((key) => isDateColumn(key) && collapseWhitespace(row[key] || ''))
    .map((key) => ({
      column: key,
      date: normalizeDate(key),
      value: collapseWhitespace(row[key] || '').toUpperCase(),
    }))
    .sort((left, right) => getDateOrdinal(left.date) - getDateOrdinal(right.date));
}

function isDateColumn(value: string): boolean {
  return /^\d{1,2}[/-]\d{1,2}[/-]\d{2,4}$/.test(collapseWhitespace(value));
}

function getDateOrdinal(value: string): number {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value);
  if (!match) return 0;
  return Date.UTC(Number(match[1]), Number(match[2]) - 1, Number(match[3]));
}

function uniqueStatusValues(cells: CensusDateCell[]): string[] {
  return Array.from(new Set(cells.map((item) => item.value).filter(Boolean)));
}

function isHospitalOutCensusStatus(value: string): boolean {
  return /^(HP|HN3|HUP)$/.test(collapseWhitespace(value).toUpperCase());
}

function isDischargeCensusStatus(value: string): boolean {
  return collapseWhitespace(value).toUpperCase() === 'D';
}

function isDeathCensusStatus(value: string): boolean {
  return /^(DEATH|DECEASED|EXPIRED|EX)$/.test(collapseWhitespace(value).toUpperCase());
}

function isEdVisitCensusStatus(value: string): boolean {
  return /^(ED|ER)$/.test(collapseWhitespace(value).toUpperCase());
}

function isReadmissionAction(actionCode: string): boolean {
  return /^(RA|RSNF|RALF|TSH)$/.test(collapseWhitespace(actionCode).toUpperCase());
}

function isAdmissionAction(actionCode: string): boolean {
  return /^AA$/.test(collapseWhitespace(actionCode).toUpperCase());
}

function isDeathAction(actionCode: string): boolean {
  return /^(EX|EXP|DEATH|DECEASED)$/.test(collapseWhitespace(actionCode).toUpperCase());
}

function getAdmissionEventDate(context: CensusRowContext): CensusDateCell | undefined {
  const admittedOn = normalizeDate(context.admissionDate);
  if (admittedOn) {
    return context.activeDates.find((item) => item.date === admittedOn && item.value === 'A');
  }

  if (!isAdmissionAction(context.actionCode) && !isReadmissionAction(context.actionCode)) {
    return undefined;
  }

  return context.activeDates.find((item) => item.value === 'A');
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

function compactStringRecord(values: Record<string, string | undefined>): Record<string, string> {
  const compacted: Record<string, string> = {};

  Object.keys(values).forEach((key) => {
    const value = collapseWhitespace(values[key] || '');
    if (value) compacted[key] = value;
  });

  return compacted;
}