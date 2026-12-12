/**
 * Incident Analysis parser (Falls slice).
 *
 * This parser only lifts source fall rows into neutral event.fall observations.
 * Other incident types stay out of scope until their canonical migrations land.
 */

import { dataPointById } from '../schema/dataPointCatalog.js';
import { pccProfile } from '../profiles/pcc.profile.js';
import { toGrid, readAlias, normalizeHeader } from './csv.js';
import { collapseWhitespace, normalizeDate, slug } from './normalize.js';
import type { DataPointId } from '../schema/dataPointCatalog.js';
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

const FALL_DATA_POINT_ID = 'event.fall' satisfies DataPointId;
const INCIDENT_ANALYSIS_REPORT = 'Incident Analysis';
const DEFAULT_INCIDENT_SECTION = 'Incident By Incident Type';

type ParsedResident = {
  name: string;
  key: string;
};

type IncidentMetadata = Record<string, string>;

type IncidentSourceRow = {
  rowIndex: number;
  parserType: 'csv' | 'pdf-table';
  metadata: IncidentMetadata;
  sourceSection: string;
  reportRunDate: string;
  dateRange: string;
  facilityName: string;
  incidentNumber: string;
  incidentType: string;
  residentName: string;
  residentKey: string;
  incidentDateTime: string;
  incidentStatus: string;
  injury: string;
  location: string;
  witnessed: string;
  room: string;
  sentToHospital: string;
  admissionDate: string;
  predisposingFactors: string;
  immediateActionTaken: string;
  nursingDescription: string;
  notes: string;
};

const INCIDENT_COLUMNS: ColumnAliasMap = {
  incidentNumber: ['Incident #', 'Incident Number', 'Incident No'],
  incidentType: ['Incident Type'],
  resident: ['Resident Name', 'Resident'],
  residentKey: ['Resident #', 'Resident Number', 'Resident ID'],
  incidentDateTime: ['Incident Date/Time', 'Incident Date Time', 'Incident Date'],
  incidentStatus: ['Incident Status', 'Status'],
  injury: ['Injury'],
  location: ['Location'],
  witnessed: ['Witnessed'],
  room: ['Room #', 'Room Number', 'Room'],
  sentToHospital: ['Sent to Hospital', 'Sent Hospital', 'Hospital Transfer'],
  admissionDate: ['Admission Date'],
  predisposingFactors: ['Predisposing Factors'],
  immediateActionTaken: ['Immediate Action Taken'],
  nursingDescription: ['Nursing Description'],
  notes: ['Notes'],
};

export const INCIDENT_ANALYSIS_RECOGNITION: FamilyRecognition = {
  reportFamily: 'incident-analysis',
  filenameHints: [
    'incident analysis',
    'incident by incident type',
    'incidents by incident type',
    'incident report',
    'incidents structured',
    'falls incident',
  ],
  columnAnchors: [
    'Incident #',
    'Incident Type',
    'Resident Name',
    'Incident Date/Time',
    'Incident Status',
  ],
  textAnchors: [
    'Incidents By Incident Type',
    'Resident Status',
    'Incident Status',
    'Date Range',
  ],
};

export function recognizesIncidentAnalysis(text: string, options: ParseOptions = {}): boolean {
  const fileName = normalizeHeader(options.fileName || '');
  const fileNameHit = INCIDENT_ANALYSIS_RECOGNITION.filenameHints.some((hint) =>
    fileName.includes(normalizeHeader(hint))
  );

  const header = findIncidentHeader(toGrid(text));
  if (header) return true;

  // A PDF filename is not enough: generic exports are commonly renamed, and
  // an incident-like name must not route unrelated PDF content into this
  // parser. Require the exact printed report title plus the surrounding PCC
  // filter/table anchors. Non-PDF structured exports retain the established
  // filename fallback for legacy text/CSV callers.
  const pdfContentHit = recognizesPdfIncidentContent(text);
  if (/\.pdf$/i.test(options.fileName || '')) return pdfContentHit;
  return fileNameHit || pdfContentHit;
}

function recognizesPdfIncidentContent(text: string): boolean {
  const lines = text
    .split(/\r?\n/)
    .map(cleanPdfLine)
    .filter(Boolean);
  if (!lines.some(isPdfIncidentReportTitle)) return false;

  const supportingAnchors = [
    'Resident Status',
    'Incident Status',
    'Date Range',
    'Resident Name',
  ];
  const hits = supportingAnchors.filter((anchor) => {
    const normalizedAnchor = normalizeHeader(anchor);
    return lines.some((line) => normalizeHeader(line).startsWith(normalizedAnchor));
  }).length;
  return hits >= 3;
}

export function parseIncidentAnalysis(text: string): ParsedReport {
  const warnings: ParseWarning[] = [];
  const sourceRows = parseIncidentRows(text);
  const fallRows = sourceRows.filter((row) => isFallIncidentType(row.incidentType));
  const neutralRows = fallRows.map(buildIncidentFallNeutralRow);

  if (sourceRows.length === 0) {
    warnings.push({
      code: 'incident-analysis.rows-unrecognized',
      message: 'No Incident Analysis source rows were recognized.',
    });
  } else if (neutralRows.length === 0) {
    warnings.push({
      code: 'incident-analysis.fall-rows-unrecognized',
      message: 'Incident Analysis was recognized, but no source fall rows were found.',
    });
  }

  return {
    family: 'incident-analysis',
    domain: dataPointById[FALL_DATA_POINT_ID].domain,
    rowCount: neutralRows.length,
    rows: neutralRows,
    observations: neutralRows.flatMap((row) => row.observations),
    warnings,
    summary: buildIncidentSummary(neutralRows, sourceRows.length),
  };
}

function parseIncidentRows(text: string): IncidentSourceRow[] {
  const grid = toGrid(text);
  const headerIndex = grid.findIndex((row) => isIncidentHeader(row));
  if (headerIndex === -1) return parsePdfIncidentRows(text);

  const metadata = parseMetadataRows(grid.slice(0, headerIndex));
  const header = grid[headerIndex] || [];
  const sourceSection = readMetadata(metadata, ['Report']) || DEFAULT_INCIDENT_SECTION;
  const reportRunDate = readMetadata(metadata, ['Date']);
  const dateRange = readMetadata(metadata, ['Date Range']);
  const facilityName = readMetadata(metadata, ['Facility']);

  return grid.slice(headerIndex + 1).flatMap((cells, offset) => {
    if (cells.every((cell) => collapseWhitespace(cell).length === 0)) return [];

    const record: Record<string, string> = {};
    header.forEach((key, index) => {
      record[key] = cells[index] ?? '';
    });

    const incidentType = readAlias(record, INCIDENT_COLUMNS.incidentType);
    const resident = parseResidentValue(readAlias(record, INCIDENT_COLUMNS.resident));
    if (!incidentType || !resident.name) return [];

    return [{
      rowIndex: offset,
      parserType: 'csv',
      metadata,
      sourceSection,
      reportRunDate,
      dateRange,
      facilityName,
      incidentNumber: readAlias(record, INCIDENT_COLUMNS.incidentNumber),
      incidentType,
      residentName: resident.name,
      residentKey: readAlias(record, INCIDENT_COLUMNS.residentKey) || resident.key,
      incidentDateTime: readAlias(record, INCIDENT_COLUMNS.incidentDateTime),
      incidentStatus: readAlias(record, INCIDENT_COLUMNS.incidentStatus),
      injury: readAlias(record, INCIDENT_COLUMNS.injury),
      location: readAlias(record, INCIDENT_COLUMNS.location),
      witnessed: readAlias(record, INCIDENT_COLUMNS.witnessed),
      room: readAlias(record, INCIDENT_COLUMNS.room),
      sentToHospital: readAlias(record, INCIDENT_COLUMNS.sentToHospital),
      admissionDate: readAlias(record, INCIDENT_COLUMNS.admissionDate),
      predisposingFactors: readAlias(record, INCIDENT_COLUMNS.predisposingFactors),
      immediateActionTaken: readAlias(record, INCIDENT_COLUMNS.immediateActionTaken),
      nursingDescription: readAlias(record, INCIDENT_COLUMNS.nursingDescription),
      notes: readAlias(record, INCIDENT_COLUMNS.notes),
    }];
  });
}

/**
 * Parse the flat text stream emitted by the hosted Report Suite PDF reader.
 *
 * PCC's PDF projection is not the spreadsheet rendered as delimited text. It
 * prints one incident-type section at a time, then emits each visible table
 * cell as a separate text operator. The stable row boundary is the resident
 * identity followed by admission date and incident date/time; the incident
 * type comes from the enclosing `<type> Incidents` section heading.
 */
function parsePdfIncidentRows(text: string): IncidentSourceRow[] {
  const lines = text
    .split(/\r?\n/)
    .map(cleanPdfLine)
    .filter(Boolean);
  if (!lines.some(isPdfIncidentReportTitle)) {
    return [];
  }

  const metadata = parsePdfMetadata(lines);
  const reportRunDate = readMetadata(metadata, ['Date']);
  const dateRange = readMetadata(metadata, ['Date Range']);
  const facilityName = readMetadata(metadata, ['Facility']);
  const sourceSection = lines.find(isPdfIncidentReportTitle) || 'Incidents By Incident Type';
  const rows: IncidentSourceRow[] = [];
  let incidentType = '';

  for (let index = 0; index < lines.length; index += 1) {
    const sectionType = pdfIncidentSectionType(lines[index]);
    if (sectionType) {
      incidentType = sectionType;
      continue;
    }

    const resident = parsePdfResidentLine(lines[index]);
    if (!resident || !incidentType) continue;

    const admissionDate = lines[index + 1] || '';
    const incidentDateTime = lines[index + 2] || '';
    if (!isPdfDate(admissionDate) || !isPdfDateTime(incidentDateTime)) continue;

    const blockEnd = findPdfIncidentBlockEnd(lines, index + 3);
    const block = lines.slice(index + 3, blockEnd);
    const tableEnd = block.findIndex((line) => normalizeHeader(line) === normalizeHeader('Nursing Description'));
    const tableCells = tableEnd >= 0 ? block.slice(0, tableEnd) : [];
    const tableFields = parsePdfTableCells(tableCells);
    const nursingDescription = readPdfLabeledValue(block, 'Nursing Description', [
      'Notes',
      'Predisposing Environmental Factors',
    ]);
    const notes = readPdfLabeledValue(block, 'Notes', [
      'Predisposing Environmental Factors',
    ]);
    const environmental = readPdfLabeledValue(block, 'Predisposing Environmental Factors', [
      'Predisposing Physiological Factors',
    ]);
    const physiological = readPdfLabeledValue(block, 'Predisposing Physiological Factors', [
      'Predisposing Situation Factors',
    ]);
    const situation = readPdfLabeledValue(block, 'Predisposing Situation Factors', []);

    rows.push({
      rowIndex: rows.length,
      parserType: 'pdf-table',
      metadata,
      sourceSection,
      reportRunDate,
      dateRange,
      facilityName,
      incidentNumber: '',
      incidentType,
      residentName: resident.name,
      residentKey: resident.key,
      incidentDateTime,
      incidentStatus: '',
      injury: tableFields.injury,
      location: tableFields.location,
      witnessed: tableFields.witnessed,
      room: tableFields.room,
      sentToHospital: tableFields.sentToHospital,
      admissionDate,
      predisposingFactors: [environmental, physiological, situation].filter(Boolean).join('; '),
      immediateActionTaken: tableFields.immediateActionTaken,
      nursingDescription,
      notes,
    });
  }

  return rows;
}

function cleanPdfLine(value: string): string {
  return collapseWhitespace(value.replace(/[\u0000-\u001f\u007f]/g, ''));
}

function parsePdfMetadata(lines: readonly string[]): IncidentMetadata {
  const metadata: IncidentMetadata = {};
  for (const line of lines) {
    const match = /^(Date|Date Range)\s*:\s*(.+)$/i.exec(line);
    if (match) metadata[match[1]] = collapseWhitespace(match[2]);
  }

  const titleIndex = lines.findIndex(
    isPdfIncidentReportTitle
  );
  if (titleIndex > 0) {
    const facility = lines[titleIndex - 1] || '';
    if (facility && !/^(?:date|time|user|page)\s*:/i.test(facility)) {
      metadata.Facility = facility;
    }
  }
  metadata.Report = 'Incidents By Incident Type';
  return metadata;
}

function isPdfIncidentReportTitle(line: string): boolean {
  const normalized = normalizeHeader(line);
  return normalized === normalizeHeader('Incident By Incident Type') ||
    normalized === normalizeHeader('Incidents By Incident Type');
}

function pdfIncidentSectionType(line: string): string {
  if (/^Total for\b/i.test(line)) return '';
  const match = /^(.*?)\s+Incidents$/i.exec(line);
  return match ? collapseWhitespace(match[1]) : '';
}

function parsePdfResidentLine(line: string): ParsedResident | null {
  const match = /^(.*?,.*?)\s+\(([^)]+)\)$/.exec(line);
  if (!match) return null;
  return {
    name: collapseWhitespace(match[1]),
    key: collapseWhitespace(match[2]),
  };
}

function isPdfDate(value: string): boolean {
  return /^\d{1,2}[/-]\d{1,2}[/-]\d{4}$/.test(value);
}

function isPdfDateTime(value: string): boolean {
  return /^\d{1,2}[/-]\d{1,2}[/-]\d{4}\s+\d{1,2}:\d{2}\s*(?:AM|PM)$/i.test(value);
}

function findPdfIncidentBlockEnd(lines: readonly string[], startIndex: number): number {
  for (let index = startIndex; index < lines.length; index += 1) {
    if (/^Total for\b/i.test(lines[index])) return index;
    if (/^PRIVILEGED AND CONFIDENTIAL\b/i.test(lines[index])) return index;
    if (parsePdfResidentLine(lines[index])) return index;
    if (pdfIncidentSectionType(lines[index])) return index;
  }
  return lines.length;
}

function parsePdfTableCells(cells: readonly string[]): {
  immediateActionTaken: string;
  location: string;
  witnessed: string;
  room: string;
  sentToHospital: string;
  injury: string;
} {
  const roomIndex = cells.findIndex(isPdfRoom);
  if (roomIndex < 0) {
    return {
      immediateActionTaken: cells.join(' '),
      location: '',
      witnessed: '',
      room: '',
      sentToHospital: '',
      injury: '',
    };
  }

  const beforeRoom = [...cells.slice(0, roomIndex)];
  const afterRoom = [...cells.slice(roomIndex + 1)];
  let witnessedIndex = -1;
  for (let index = beforeRoom.length - 1; index >= 0; index -= 1) {
    if (normalizeHeader(beforeRoom[index]) === 'y') {
      witnessedIndex = index;
      break;
    }
  }
  const witnessed = witnessedIndex >= 0 ? beforeRoom.splice(witnessedIndex, 1)[0] : '';
  const sentToHospital = normalizeHeader(afterRoom[0] || '') === 'y' ? afterRoom.shift() || '' : '';
  const locationParts = takePdfLocationParts(beforeRoom);

  return {
    immediateActionTaken: beforeRoom.join(' '),
    location: locationParts.join(' '),
    witnessed,
    room: cells[roomIndex],
    sentToHospital,
    injury: normalizePdfInjuryLabel(afterRoom),
  };
}

function isPdfRoom(value: string): boolean {
  return /^[a-z0-9]+(?:-[a-z0-9]+){2,}$/i.test(value);
}

function takePdfLocationParts(values: string[]): string[] {
  if (values.length === 0) return [];
  const last = values[values.length - 1];
  if (/^(?:room|bathroom)$/i.test(last) && /resident'?s/i.test(values[values.length - 2] || '')) {
    return values.splice(-2);
  }
  return values.splice(-1);
}

function normalizePdfInjuryLabel(parts: readonly string[]): string {
  if (parts.length === 0) return '';
  let compact = parts.join('').replace(/\s+/g, '').toLowerCase();
  const labels: Record<string, string> = {
    abrasion: 'Abrasion',
    bruise: 'Bruise',
    burn: 'Burn',
    fracture: 'Fracture',
    hematoma: 'Hematoma',
    laceration: 'Laceration',
    'other(describe)': 'Other (Describe)',
    skintear: 'Skin Tear',
    'unabletodetermine': 'Unable to determine',
  };
  const recognized: string[] = [];
  const candidates = Object.keys(labels).sort((a, b) => b.length - a.length);
  while (compact) {
    const candidate = candidates.find((key) => compact.startsWith(key));
    if (!candidate) return parts.join(' ');
    recognized.push(labels[candidate]);
    compact = compact.slice(candidate.length);
  }
  return recognized.join('; ');
}

function readPdfLabeledValue(
  block: readonly string[],
  label: string,
  followingLabels: readonly string[]
): string {
  const labelIndex = block.findIndex((line) => normalizeHeader(line) === normalizeHeader(label));
  if (labelIndex < 0) return '';
  let endIndex = block.length;
  for (let index = labelIndex + 1; index < block.length; index += 1) {
    if (followingLabels.some((candidate) => normalizeHeader(block[index]) === normalizeHeader(candidate))) {
      endIndex = index;
      break;
    }
  }
  return block.slice(labelIndex + 1, endIndex).join(' ');
}

function buildIncidentFallNeutralRow(row: IncidentSourceRow): NeutralRow {
  const sourceRowRef = buildIncidentSourceRowId(row);
  const value = buildIncidentObservationValue(row);
  const observations = [
    buildCanonicalObservation(row, sourceRowRef, value),
  ];
  const neutralRow: NeutralRow = {
    dataPointId: FALL_DATA_POINT_ID,
    domain: dataPointById[FALL_DATA_POINT_ID].domain,
    subtype: subtypeForIncident(row),
    resident: row.residentName,
    summary: buildIncidentSummaryLine(row),
    fields: stripEmptyFields({
      sourceKind: 'incident-analysis',
      sourceSection: row.sourceSection,
      sourceReportRunDate: row.reportRunDate,
      dateRange: row.dateRange,
      facilityName: row.facilityName,
      sourceIncidentId: row.incidentNumber,
      incidentType: row.incidentType,
      incidentDateTime: row.incidentDateTime,
      incidentStatus: row.incidentStatus,
      injury: row.injury,
      location: row.location,
      witnessed: row.witnessed,
      room: row.room,
      sentToHospital: row.sentToHospital,
      admissionDate: row.admissionDate,
      predisposingFactors: row.predisposingFactors,
      immediateActionTaken: row.immediateActionTaken,
      nursingDescription: row.nursingDescription,
      notes: row.notes,
    }),
    sourceRowRef,
    observations,
  };

  if (row.residentKey) neutralRow.residentKey = row.residentKey;
  const eventDate = normalizeDate(row.incidentDateTime);
  if (eventDate) neutralRow.eventDate = eventDate;
  const location = row.location || row.room;
  if (location) neutralRow.location = location;

  return neutralRow;
}

function buildCanonicalObservation(
  row: IncidentSourceRow,
  sourceRowRef: string,
  value: Record<string, unknown>
): CanonicalParsedObservation {
  const source: CanonicalParsedObservation['source'] = {
    report: INCIDENT_ANALYSIS_REPORT,
    sourceField: 'Incident Type',
    parserType: row.parserType,
    cadence: 'weekly',
    rowId: sourceRowRef,
    section: row.sourceSection,
  };
  const effectiveDate = normalizeDate(row.incidentDateTime);
  if (effectiveDate) source.effectiveDate = effectiveDate;
  if (row.reportRunDate) source.runDate = normalizeDate(row.reportRunDate) || row.reportRunDate;

  const resident: NonNullable<CanonicalParsedObservation['resident']> = {
    residentName: row.residentName,
  };
  if (row.residentKey) resident.sourceResidentKey = row.residentKey;

  return {
    dataPointId: FALL_DATA_POINT_ID,
    ehrId: pccProfile.ehrId,
    profileVersion: pccProfile.profileVersion,
    source,
    resident,
    value,
    confidence: 'source-reported',
  };
}

function buildIncidentObservationValue(row: IncidentSourceRow): Record<string, unknown> {
  return stripEmptyObject({
    occurrenceDocumented: true,
    sourceIncidentId: row.incidentNumber,
    incidentType: row.incidentType,
    incidentStatus: row.incidentStatus,
    incidentDateTime: row.incidentDateTime,
    injury: row.injury,
    location: row.location,
    witnessed: row.witnessed,
    room: row.room,
    sentToHospital: row.sentToHospital,
    admissionDate: row.admissionDate,
    predisposingFactors: splitList(row.predisposingFactors),
    immediateActionTaken: row.immediateActionTaken,
    nursingDescription: row.nursingDescription,
    notes: row.notes,
    sourceSignals: stripEmptyObject({
      injuryFieldProvided: hasSourceInjuryValue(row.injury),
      witnessedValue: normalizeYesNo(row.witnessed),
      sentToHospitalValue: normalizeYesNo(row.sentToHospital),
    }),
  });
}

function buildIncidentSummaryLine(row: IncidentSourceRow): string {
  const pieces = [
    `${row.incidentType} for ${row.residentName}`,
    row.incidentDateTime ? `on ${row.incidentDateTime}` : '',
    row.incidentStatus ? `status ${row.incidentStatus}` : '',
    row.injury ? `injury ${row.injury}` : '',
    row.location ? `location ${row.location}` : '',
    row.witnessed ? `witnessed ${row.witnessed}` : '',
    row.sentToHospital ? `sent to hospital ${row.sentToHospital}` : '',
  ];
  return `${pieces.filter(Boolean).join('; ')}.`;
}

function buildIncidentSourceRowId(row: IncidentSourceRow): string {
  if (row.incidentNumber) return `INC-${slug(row.incidentNumber).toUpperCase()}`;

  return [
    'INC-PDF',
    slug(row.incidentDateTime || 'undated'),
    slug(row.residentKey || row.residentName || 'unknown-resident'),
    slug(row.incidentType || 'incident'),
  ].filter(Boolean).join('-').toUpperCase();
}

function buildIncidentSummary(rows: NeutralRow[], sourceRowCount: number): ParsedReportSummary {
  const metrics: ParsedReportMetric[] = [
    { key: 'source-rows', label: 'Source incident rows', value: sourceRowCount },
    { key: 'fall-rows', label: 'Parsed fall rows', value: rows.length },
    { key: 'injury-field', label: 'Rows with source injury value', value: rows.filter((row) => row.subtype === 'fall-with-injury').length },
    { key: 'sent-to-hospital', label: 'Rows sent to hospital', value: rows.filter((row) => normalizeYesNo(row.fields.sentToHospital) === 'yes').length },
  ];
  const bySubtype = new Map<string, number>();
  rows.forEach((row) => bySubtype.set(row.subtype || 'fall', (bySubtype.get(row.subtype || 'fall') || 0) + 1));

  return {
    title: 'Incident Analysis - Falls',
    metrics,
    sections: [
      {
        key: 'subtypes',
        label: 'Source fall buckets',
        metrics: Array.from(bySubtype.entries()).map(([key, value]) => ({
          key,
          label: key,
          value,
        })),
      },
    ],
  };
}

function findIncidentHeader(grid: string[][]): string[] | undefined {
  return grid.find((row) => isIncidentHeader(row));
}

function isIncidentHeader(row: readonly string[]): boolean {
  const normalizedCells = row.map(normalizeHeader);
  const requiredGroups = [
    INCIDENT_COLUMNS.incidentNumber,
    INCIDENT_COLUMNS.incidentType,
    INCIDENT_COLUMNS.resident,
    INCIDENT_COLUMNS.incidentDateTime,
  ];

  return requiredGroups.every((aliases) =>
    aliases.some((alias) => normalizedCells.some((cell) => cell === normalizeHeader(alias)))
  );
}

function parseMetadataRows(rows: string[][]): IncidentMetadata {
  const metadata: IncidentMetadata = {};
  rows.forEach((cells) => {
    const key = normalizeMetadataKey(cells[0] || '');
    const value = collapseWhitespace(cells.slice(1).find((cell) => collapseWhitespace(cell).length > 0) || '');
    if (key && value) metadata[key] = value;
  });
  return metadata;
}

function readMetadata(metadata: IncidentMetadata, aliases: readonly string[]): string {
  const normalizedAliases = aliases.map(normalizeHeader);
  const key = Object.keys(metadata).find((candidate) =>
    normalizedAliases.includes(normalizeHeader(candidate))
  );
  return key ? metadata[key] : '';
}

function normalizeMetadataKey(value: string): string {
  return collapseWhitespace(value).replace(/\s*:$/, '');
}

function parseResidentValue(value: string): ParsedResident {
  const raw = collapseWhitespace(value);
  const match = /^(.*?)\s*\(([^)]+)\)\s*$/.exec(raw);
  if (!match) return { name: raw, key: '' };
  return {
    name: collapseWhitespace(match[1]),
    key: collapseWhitespace(match[2]),
  };
}

function isFallIncidentType(value: string): boolean {
  return normalizeHeader(value).includes('fall');
}

function subtypeForIncident(row: IncidentSourceRow): string {
  if (normalizeYesNo(row.sentToHospital) === 'yes') return 'fall-sent-to-hospital';
  if (hasSourceInjuryValue(row.injury)) return 'fall-with-injury';

  const normalizedType = normalizeHeader(row.incidentType);
  if (normalizedType.includes('unwitnessed') || normalizeYesNo(row.witnessed) === 'no') {
    return 'unwitnessed-fall';
  }

  return 'fall';
}

function hasSourceInjuryValue(value: string): boolean {
  const normalized = normalizeHeader(value || '');
  return Boolean(normalized) &&
    !['no', 'none', 'no injury', 'n a', 'na', 'unknown', 'unable to determine'].includes(normalized);
}

function normalizeYesNo(value: string): string {
  const normalized = normalizeHeader(value || '');
  if (['yes', 'y', 'true'].includes(normalized)) return 'yes';
  if (['no', 'n', 'false'].includes(normalized)) return 'no';
  return normalized || '';
}

function splitList(value: string): string[] {
  return collapseWhitespace(value)
    .split(/\s*;\s*/)
    .map(collapseWhitespace)
    .filter(Boolean);
}

function stripEmptyFields(fields: Record<string, string>): Record<string, string> {
  return Object.fromEntries(Object.entries(fields).filter(([, value]) => collapseWhitespace(value || '').length > 0));
}

function stripEmptyObject<T extends Record<string, unknown>>(value: T): Record<string, unknown> {
  return Object.fromEntries(
    Object.entries(value).filter(([, item]) => {
      if (typeof item === 'string') return item.length > 0;
      if (Array.isArray(item)) return item.length > 0;
      if (item && typeof item === 'object') return Object.keys(item).length > 0;
      return item != null;
    })
  );
}
