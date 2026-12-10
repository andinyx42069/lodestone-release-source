import { normalizeHeader, parseCsv, readAlias } from './csv.js';
import { collapseWhitespace, normalizeDate, slug } from './normalize.js';
import { pccProfile } from '../profiles/pcc.profile.js';
import { dataPointById } from '../schema/dataPointCatalog.js';
import type { DataPointId } from '../schema/dataPointCatalog.js';
import type {
  CanonicalParsedObservation,
  ColumnAliasMap,
  FamilyRecognition,
  NeutralRow,
  ParsedReport,
  ParsedReportSummary,
  ParseOptions,
  ParseWarning,
} from './types.js';

const ACTIVE_DIAGNOSIS_ID = 'diagnosis.active' satisfies DataPointId;
const RESOLVED_DIAGNOSIS_ID = 'diagnosis.resolved' satisfies DataPointId;
const DIAGNOSIS_REPORT = 'Diagnosis';
const DIAGNOSIS_SECTION = 'Diagnosis Details';

type DiagnosisDataPointId = typeof ACTIVE_DIAGNOSIS_ID | typeof RESOLVED_DIAGNOSIS_ID;

type ParsedResident = {
  name: string;
  key: string;
};

type DiagnosisSourceRow = {
  rowIndex: number;
  facilityName: string;
  residentName: string;
  residentKey: string;
  diagnosis: string;
  diagnosisDate: string;
  rank: string;
  resolvedByDate: string;
  classification: string;
  comments: string;
  location: string;
  icdCode: string;
  dataPointId: DiagnosisDataPointId;
};

const DIAGNOSIS_COLUMNS: ColumnAliasMap = {
  facilityName: ['Facility Name', 'Community Name', 'Facility'],
  resident: ['Resident Name', 'Resident', 'Name'],
  residentKey: ['Resident Number', 'Resident #', 'Resident ID', 'MRN', 'Medical Record Number'],
  diagnosis: ['Diagnosis', 'Diagnosis Description', 'Problem', 'Problem/Diagnosis'],
  diagnosisDate: ['Date', 'Diagnosis Date', 'Onset Date', 'Effective Date'],
  rank: ['Rank', 'Diagnosis Rank'],
  resolvedByDate: ['Resolved By/ Date', 'Resolved By Date', 'Resolved Date'],
  classification: ['Classification', 'Diagnosis Classification'],
  comments: ['Comments', 'Notes'],
  location: ['Location', 'Resident Location', 'Room', 'Unit'],
};

export const DIAGNOSIS_RECOGNITION: FamilyRecognition = {
  reportFamily: 'diagnosis',
  filenameHints: ['diagnosis details', 'diagnosis'],
  columnAnchors: [
    'Facility Name',
    'Resident Name',
    'Diagnosis',
    'Date',
    'Rank',
    'Resolved By/ Date',
    'Classification',
    'Comments',
  ],
  textAnchors: ['Resident Name', 'Diagnosis', 'Resolved By/ Date', 'Classification'],
};

/**
 * Diagnose by source structure, not by a convenient file name alone. This lets
 * renamed PCC exports route correctly without allowing arbitrary files named
 * "diagnosis" to bypass the column contract.
 */
export function recognizesDiagnosis(text: string, options: ParseOptions = {}): boolean {
  const { header } = parseCsv(text);
  const normalizedHeaders = header.map(normalizeHeader);
  const hasResident = hasHeaderAlias(normalizedHeaders, DIAGNOSIS_COLUMNS.resident);
  const hasDiagnosis = hasHeaderAlias(normalizedHeaders, DIAGNOSIS_COLUMNS.diagnosis);
  if (!hasResident || !hasDiagnosis) return false;

  const supportingAliases = [
    DIAGNOSIS_COLUMNS.facilityName,
    DIAGNOSIS_COLUMNS.diagnosisDate,
    DIAGNOSIS_COLUMNS.rank,
    DIAGNOSIS_COLUMNS.resolvedByDate,
    DIAGNOSIS_COLUMNS.classification,
    DIAGNOSIS_COLUMNS.comments,
  ];
  const supportingHits = supportingAliases.filter((aliases) => hasHeaderAlias(normalizedHeaders, aliases)).length;
  if (supportingHits >= 2) return true;

  const normalizedFileName = normalizeHeader(options.fileName || '');
  return supportingHits >= 1 && DIAGNOSIS_RECOGNITION.filenameHints.some((hint) =>
    normalizedFileName.includes(normalizeHeader(hint))
  );
}

export function parseDiagnosis(text: string): ParsedReport {
  const warnings: ParseWarning[] = [];
  const { rows } = parseCsv(text);
  const sourceRows: DiagnosisSourceRow[] = [];
  let skippedRows = 0;

  rows.forEach((row, index) => {
    const resident = parseResidentValue(readAlias(row, DIAGNOSIS_COLUMNS.resident));
    const diagnosis = collapseWhitespace(readAlias(row, DIAGNOSIS_COLUMNS.diagnosis));
    if (!resident.name || !diagnosis) {
      skippedRows += 1;
      return;
    }

    const resolvedByDate = readAlias(row, DIAGNOSIS_COLUMNS.resolvedByDate);
    sourceRows.push({
      rowIndex: index,
      facilityName: readAlias(row, DIAGNOSIS_COLUMNS.facilityName),
      residentName: resident.name,
      residentKey: resident.key || readAlias(row, DIAGNOSIS_COLUMNS.residentKey),
      diagnosis,
      diagnosisDate: readAlias(row, DIAGNOSIS_COLUMNS.diagnosisDate),
      rank: readAlias(row, DIAGNOSIS_COLUMNS.rank),
      resolvedByDate,
      classification: readAlias(row, DIAGNOSIS_COLUMNS.classification),
      comments: readAlias(row, DIAGNOSIS_COLUMNS.comments),
      location: readAlias(row, DIAGNOSIS_COLUMNS.location),
      icdCode: extractDiagnosisIcdCode(diagnosis),
      dataPointId: hasResolvedDiagnosisValue(resolvedByDate) ? RESOLVED_DIAGNOSIS_ID : ACTIVE_DIAGNOSIS_ID,
    });
  });

  const neutralRows = sourceRows.map(buildDiagnosisNeutralRow);
  if (neutralRows.length === 0) {
    warnings.push({
      code: 'diagnosis.rows-unrecognized',
      message: 'No Diagnosis Details rows were recognized.',
    });
  }
  if (skippedRows > 0) {
    warnings.push({
      code: 'diagnosis.rows-skipped',
      message: `${skippedRows} non-empty row${skippedRows === 1 ? ' was' : 's were'} skipped because Resident Name or Diagnosis was blank.`,
    });
  }

  return {
    family: 'diagnosis',
    domain: dataPointById[ACTIVE_DIAGNOSIS_ID].domain,
    rowCount: neutralRows.length,
    rows: neutralRows,
    observations: neutralRows.flatMap((row) => row.observations),
    warnings,
    summary: buildDiagnosisSummary(neutralRows),
  };
}

function buildDiagnosisNeutralRow(row: DiagnosisSourceRow): NeutralRow {
  const sourceRowRef = buildDiagnosisSourceRowId(row);
  const effectiveDate = normalizeDate(row.diagnosisDate);
  const source: CanonicalParsedObservation['source'] = {
    report: DIAGNOSIS_REPORT,
    sourceField: 'Diagnosis',
    parserType: 'csv',
    cadence: 'weekly',
    rowId: sourceRowRef,
    section: DIAGNOSIS_SECTION,
  };
  if (effectiveDate) source.effectiveDate = effectiveDate;

  const resident: NonNullable<CanonicalParsedObservation['resident']> = {
    residentName: row.residentName,
  };
  if (row.residentKey) resident.sourceResidentKey = row.residentKey;

  const diagnosisStatus = row.dataPointId === RESOLVED_DIAGNOSIS_ID ? 'resolved' : 'active';
  const observationValue = stripEmptyObject({
    present: true,
    status: diagnosisStatus,
    diagnosis: row.diagnosis,
    diagnosisDate: row.diagnosisDate,
    icdCode: row.icdCode,
    rank: row.rank,
    resolvedByDate: row.resolvedByDate,
    classification: row.classification,
    comments: row.comments,
    facilityName: row.facilityName,
    location: row.location,
  });
  const observation: CanonicalParsedObservation = {
    dataPointId: row.dataPointId,
    ehrId: pccProfile.ehrId,
    profileVersion: pccProfile.profileVersion,
    source,
    resident,
    value: observationValue,
    confidence: 'source-reported',
  };

  return {
    dataPointId: row.dataPointId,
    domain: dataPointById[row.dataPointId].domain,
    subtype: diagnosisStatus,
    resident: row.residentName,
    residentKey: row.residentKey || undefined,
    eventDate: effectiveDate || undefined,
    location: row.location || undefined,
    summary: buildDiagnosisSummaryLine(row),
    fields: stripEmptyFields({
      sourceKind: 'diagnosis-details',
      facilityName: row.facilityName,
      diagnosis: row.diagnosis,
      diagnosisDate: row.diagnosisDate,
      diagnosisStatus,
      icdCode: row.icdCode,
      rank: row.rank,
      resolvedByDate: row.resolvedByDate,
      classification: row.classification,
      comments: row.comments,
      location: row.location,
    }),
    sourceRowRef,
    observations: [observation],
  };
}

function buildDiagnosisSourceRowId(row: DiagnosisSourceRow): string {
  return [
    'DX',
    slug(row.residentName || String(row.rowIndex + 1)),
    slug(row.icdCode || row.diagnosis || String(row.rowIndex + 1)),
    slug(row.dataPointId),
  ].join('-').toUpperCase();
}

function buildDiagnosisSummaryLine(row: DiagnosisSourceRow): string {
  const label = row.dataPointId === RESOLVED_DIAGNOSIS_ID
    ? 'Resolved diagnosis context'
    : 'Active diagnosis context';
  return [
    `${label}: ${row.diagnosis}`,
    row.rank ? `rank ${row.rank}` : '',
    row.resolvedByDate ? `resolved by/date ${row.resolvedByDate}` : '',
  ].filter(Boolean).join('; ') + '.';
}

function buildDiagnosisSummary(rows: NeutralRow[]): ParsedReportSummary {
  const active = rows.filter((row) => row.dataPointId === ACTIVE_DIAGNOSIS_ID).length;
  const resolved = rows.filter((row) => row.dataPointId === RESOLVED_DIAGNOSIS_ID).length;
  return {
    title: DIAGNOSIS_SECTION,
    metrics: [
      { key: 'rows', label: 'Parsed rows', value: rows.length },
      { key: 'active', label: 'Active diagnosis context', value: active },
      { key: 'resolved', label: 'Resolved diagnosis context', value: resolved },
      { key: 'residents', label: 'Residents', value: new Set(rows.map((row) => row.resident)).size },
      { key: 'icd-coded', label: 'Rows with ICD code', value: rows.filter((row) => Boolean(row.fields.icdCode)).length },
    ],
    sections: [
      {
        key: 'data-points',
        label: 'Canonical observations',
        metrics: [
          { key: ACTIVE_DIAGNOSIS_ID, label: ACTIVE_DIAGNOSIS_ID, value: active },
          { key: RESOLVED_DIAGNOSIS_ID, label: RESOLVED_DIAGNOSIS_ID, value: resolved },
        ],
      },
    ],
  };
}

function hasHeaderAlias(normalizedHeaders: readonly string[], aliases: readonly string[]): boolean {
  return aliases.some((alias) => normalizedHeaders.includes(normalizeHeader(alias)));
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

function hasResolvedDiagnosisValue(value: string): boolean {
  const normalized = collapseWhitespace(value);
  return Boolean(normalized && !/^(?:-|n\/a|na|none|not resolved)$/i.test(normalized));
}

/** PCC rows may carry multiple parenthesized codes; the established source-map contract uses the last ICD-like code. */
function extractDiagnosisIcdCode(diagnosis: string): string {
  let match: RegExpExecArray | null;
  let icdCode = '';
  const pattern = /\(([A-Z][A-Z0-9]*\.?[A-Z0-9.]*)\)/gi;
  while ((match = pattern.exec(diagnosis)) !== null) {
    icdCode = match[1].toUpperCase();
  }
  return icdCode;
}

function stripEmptyFields(fields: Record<string, string>): Record<string, string> {
  return Object.fromEntries(
    Object.entries(fields).filter(([, value]) => collapseWhitespace(value || '').length > 0)
  );
}

function stripEmptyObject(value: Record<string, unknown>): Record<string, unknown> {
  return Object.fromEntries(
    Object.entries(value).filter(([, item]) => typeof item !== 'string' || collapseWhitespace(item).length > 0)
  );
}
