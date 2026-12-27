/**
 * PRN Medication Audit parser (domain: pain).
 *
 * PCC's PDF text extractor emits a flat line stream. Rows are reconstructed
 * here from resident anchors because that is text-to-meaning work owned by the
 * report engine. The canonical observation deliberately carries only the
 * printed follow-up status, isolated medication name, psychotropic class and an
 * opaque medication reference. Full schedule text, staff names and narrative
 * are not lifted into the observation.
 */

import { parseMedicationDetails } from '../data/psychotropics.js';
import { dataPointById } from '../schema/dataPointCatalog.js';
import { pccProfile } from '../profiles/pcc.profile.js';
import { normalizeHeader } from './csv.js';
import { collapseWhitespace, normalizeDate, truncate } from './normalize.js';
import type { DataPointId } from '../schema/dataPointCatalog.js';
import type {
  CanonicalParsedObservation,
  FamilyRecognition,
  NeutralRow,
  ParsedReport,
  ParsedReportMetric,
  ParsedReportSummary,
  ParseOptions,
  ParseWarning,
} from './types.js';

export const PRN_RECOGNITION: FamilyRecognition = {
  reportFamily: 'prn-med-audit',
  filenameHints: [],
  columnAnchors: ['administered prn schedule', 'follow-up status', 'administered date', 'administered by'],
  textAnchors: ['prn medication audit report', 'follow-up status', 'administered prn schedule'],
};

const PRN_DATA_POINT_ID = 'med.prn_followup' satisfies DataPointId;
const PRN_DOMAIN = dataPointById[PRN_DATA_POINT_ID].domain;
const PRN_SOURCE_REPORT = 'PRN Medication Audit Report';
const PRN_SOURCE_SECTION = 'PRN Medication Audit';
const FOLLOW_UP_STATUSES = ['Effective', 'Ineffective', 'Unknown'] as const;

type PrnFollowUpStatus = (typeof FOLLOW_UP_STATUSES)[number];

export type PrnSourceRow = {
  residentName: string;
  residentKey: string;
  administeredDateTime: string;
  administeredDateTimeIso: string;
  /** Whole printed identity scalar; hashed into medRef, never a clinical date. */
  orderEffectiveStart: string;
  schedule: string;
  followUpStatus: PrnFollowUpStatus;
  followUpStatusSource: 'printed' | 'absent';
  rowIndex: number;
};

type ParsedPrnRows = {
  rows: PrnSourceRow[];
  warnings: ParseWarning[];
};

/**
 * Recognize from report content only. Filenames are intentionally ignored:
 * source-system exports can be renamed before intake.
 */
export function recognizesPrn(text: string, _options: ParseOptions = {}): boolean {
  const normalizedText = normalizeHeader(text.slice(0, 5000));
  const hasTitle = normalizedText.includes(normalizeHeader('PRN Medication Audit Report'));
  const columnHits = PRN_RECOGNITION.columnAnchors.filter((anchor) =>
    normalizedText.includes(normalizeHeader(anchor))
  ).length;

  return hasTitle && columnHits >= 3;
}

/** Parse a PCC PRN Medication Audit PDF text stream into neutral observations. */
export function parsePrn(text: string): ParsedReport {
  const parsed = parsePrnRows(text);
  const warnings = [...parsed.warnings];

  if (parsed.rows.length === 0) {
    warnings.push({
      code: 'prn.rows-unrecognized',
      message: 'PRN Medication Audit was recognized, but no administration rows were parsed.',
    });
  }

  return buildPrnReport(parsed.rows, warnings);
}

/** Shared canonical projection; geometry validates its complete source first. */
export function buildPrnReport(rows: readonly PrnSourceRow[], warnings: ParseWarning[] = []): ParsedReport {
  const neutralRows = rows.map(buildNeutralRow);

  return {
    family: 'prn-med-audit',
    domain: PRN_DOMAIN,
    rowCount: neutralRows.length,
    rows: neutralRows,
    observations: neutralRows.flatMap((row) => row.observations),
    warnings,
    summary: buildPrnSummary(neutralRows),
  };
}

function parsePrnRows(text: string): ParsedPrnRows {
  const lines = text
    .split(/\r?\n/)
    .map(collapseWhitespace)
    .filter(Boolean);
  const residentAnchors = lines
    .map((line, index) => (parseResidentAnchor(line) ? index : -1))
    .filter((index) => index >= 0);
  const rows: PrnSourceRow[] = [];
  const warnings: ParseWarning[] = [];

  residentAnchors.forEach((start, anchorIndex) => {
    const end = residentAnchors[anchorIndex + 1] ?? lines.length;
    const block = lines.slice(start, end);
    const parsed = parsePrnBlock(block, anchorIndex + 1);
    if (parsed) {
      rows.push(parsed);
      return;
    }

    const resident = parseResidentAnchor(block[0]);
    warnings.push({
      code: 'prn.row-unrecognized',
      message: `PRN row ${anchorIndex + 1}${resident ? ` for ${resident.name}` : ''} was not structurally complete and was skipped.`,
      rowRef: `PRN-${String(anchorIndex + 1).padStart(4, '0')}`,
    });
  });

  return { rows, warnings };
}

function parsePrnBlock(block: readonly string[], rowIndex: number): PrnSourceRow | undefined {
  const resident = parseResidentAnchor(block[0]);
  if (!resident) return undefined;

  const effectiveStartIndex = block.findIndex((line) => /^Effective Start Date:\s*/i.test(line));
  if (effectiveStartIndex <= 1) return undefined;

  const administeredIndex = block.findIndex((line, index) =>
    index > effectiveStartIndex && isPrintedDateTime(line)
  );
  if (administeredIndex < 0) return undefined;

  const schedule = joinWrappedLines(block.slice(1, effectiveStartIndex));
  const orderEffectiveStart = collapseWhitespace(
    block[effectiveStartIndex].replace(/^Effective Start Date:\s*/i, '')
  );
  const administeredDateTime = block[administeredIndex];
  const printedFollowUp = block
    .slice(administeredIndex + 1)
    .map(toFollowUpStatus)
    .find((status): status is PrnFollowUpStatus => Boolean(status));

  return {
    residentName: resident.name,
    residentKey: resident.key,
    administeredDateTime,
    administeredDateTimeIso: normalizeDateTime(administeredDateTime),
    orderEffectiveStart,
    schedule,
    followUpStatus: printedFollowUp || 'Unknown',
    followUpStatusSource: printedFollowUp ? 'printed' : 'absent',
    rowIndex,
  };
}

function buildNeutralRow(row: PrnSourceRow): NeutralRow {
  const eventDate = normalizeDate(row.administeredDateTime);
  const medRef = buildMedicationRef(row);
  const sourceRowRef = buildSourceRowRef(row);
  const fields: Record<string, string> = {
    sourceKind: 'prn-med-audit',
    followUpStatus: row.followUpStatus,
    followUpStatusSource: row.followUpStatusSource,
    administeredDateTime: row.administeredDateTime,
    administeredDateTimeIso: row.administeredDateTimeIso,
    medRef,
    medicationName: parseMedicationDetails(row.schedule).medicationName,
    psychotropicClass: parseMedicationDetails(row.schedule).psychotropicClass,
  };
  const observations = [buildCanonicalObservation(row, sourceRowRef, medRef)];

  return {
    dataPointId: PRN_DATA_POINT_ID,
    domain: PRN_DOMAIN,
    subtype: row.followUpStatus.toLowerCase(),
    resident: row.residentName,
    residentKey: row.residentKey,
    eventDate: eventDate || row.administeredDateTime,
    summary: truncate(`PRN follow-up ${row.followUpStatus} for ${row.residentName} at ${row.administeredDateTime}.`),
    fields,
    sourceRowRef,
    observations,
  };
}

function buildCanonicalObservation(
  row: PrnSourceRow,
  sourceRowRef: string,
  medRef: string
): CanonicalParsedObservation {
  return {
    dataPointId: PRN_DATA_POINT_ID,
    ehrId: pccProfile.ehrId,
    profileVersion: pccProfile.profileVersion,
    source: {
      report: PRN_SOURCE_REPORT,
      sourceField: 'Follow-up Status',
      parserType: 'pdf-table',
      cadence: 'daily',
      section: PRN_SOURCE_SECTION,
      rowId: sourceRowRef,
      effectiveDate: row.administeredDateTimeIso || normalizeDate(row.administeredDateTime),
    },
    resident: {
      residentName: row.residentName,
      sourceResidentKey: row.residentKey,
    },
    value: {
      status: row.followUpStatus,
      medRef,
      medicationName: parseMedicationDetails(row.schedule).medicationName,
      psychotropicClass: parseMedicationDetails(row.schedule).psychotropicClass,
    },
    confidence: 'PdfText',
  };
}

function buildPrnSummary(rows: NeutralRow[]): ParsedReportSummary {
  const counts = new Map<PrnFollowUpStatus, number>(
    FOLLOW_UP_STATUSES.map((status) => [status, 0])
  );
  rows.forEach((row) => {
    const status = toFollowUpStatus(row.fields.followUpStatus);
    if (status) counts.set(status, (counts.get(status) || 0) + 1);
  });

  return {
    title: 'PRN Medication Audit Summary',
    metrics: [
      { key: 'administrations', label: 'PRN administrations', value: rows.length },
      buildStatusMetric('effective', 'Effective', counts.get('Effective') || 0, 'neutral'),
      buildStatusMetric('ineffective', 'Ineffective', counts.get('Ineffective') || 0, 'attention'),
      buildStatusMetric('unknown', 'Unknown / absent follow-up', counts.get('Unknown') || 0, 'attention'),
    ],
  };
}

function buildStatusMetric(
  key: string,
  label: string,
  value: number,
  intent: ParsedReportMetric['intent']
): ParsedReportMetric {
  return { key, label, value, intent };
}

function parseResidentAnchor(value: string | undefined): { name: string; key: string } | undefined {
  const match = /^(.+?,\s*.+?)\s+\((\d{4,})\)$/.exec(collapseWhitespace(value || ''));
  if (!match) return undefined;
  return { name: collapseWhitespace(match[1]), key: match[2] };
}

function toFollowUpStatus(value: string | undefined): PrnFollowUpStatus | undefined {
  const normalized = normalizeHeader(value || '');
  return FOLLOW_UP_STATUSES.find((status) => normalizeHeader(status) === normalized);
}

function isPrintedDateTime(value: string): boolean {
  return /^\d{1,2}\/\d{1,2}\/\d{4}\s+\d{1,2}:\d{2}$/.test(value);
}

function normalizeDateTime(value: string): string {
  const match = /^(\d{1,2})\/(\d{1,2})\/(\d{4})\s+(\d{1,2}):(\d{2})$/.exec(value);
  if (!match) return '';
  return `${match[3]}-${match[1].padStart(2, '0')}-${match[2].padStart(2, '0')}T${match[4].padStart(2, '0')}:${match[5]}`;
}

function buildSourceRowRef(row: PrnSourceRow): string {
  const dateTimeToken = formatDateTimeToken(row.administeredDateTime);
  return [
    'PRN',
    row.residentKey,
    dateTimeToken,
    row.followUpStatus.toUpperCase(),
    'PRN',
    String(row.rowIndex).padStart(4, '0'),
  ].filter(Boolean).join('-');
}

function buildMedicationRef(row: PrnSourceRow): string {
  const stableSource = [
    row.residentKey,
    row.orderEffectiveStart,
    normalizeHeader(row.schedule),
  ].join('|');
  return `PRN-MED-${row.residentKey}-${fnv1a32(stableSource)}`;
}

function formatDateTimeToken(value: string): string {
  const match = /^(\d{1,2})\/(\d{1,2})\/(\d{4})\s+(\d{1,2}):(\d{2})$/.exec(value);
  if (!match) return '';
  return `${match[1].padStart(2, '0')}-${match[2].padStart(2, '0')}-${match[3]}-${match[4].padStart(2, '0')}-${match[5]}`;
}

function fnv1a32(value: string): string {
  let hash = 0x811c9dc5;
  for (let index = 0; index < value.length; index += 1) {
    hash ^= value.charCodeAt(index);
    hash = Math.imul(hash, 0x01000193);
  }
  return (hash >>> 0).toString(16).padStart(8, '0');
}

function joinWrappedLines(lines: readonly string[]): string {
  return lines.map(collapseWhitespace).filter(Boolean).join(' ');
}
