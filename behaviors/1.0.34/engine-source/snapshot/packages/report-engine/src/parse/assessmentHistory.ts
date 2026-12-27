import { dataPointById } from '../schema/dataPointCatalog.js';
import type { DataPointId } from '../schema/dataPointCatalog.js';
import { pccProfile } from '../profiles/pcc.profile.js';
import { normalizeHeader } from './csv.js';
import { collapseWhitespace, normalizeDate, slug, truncate } from './normalize.js';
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

const ASSESSMENT_HISTORY_REPORT = 'Assessment History (Multi)';

export interface AssessmentHistorySourceRow {
  residentName: string;
  residentKey: string;
  location: string;
  assessmentDate: string;
  assessmentType: string;
  status: string;
  reason: string;
  category: string;
  score: string;
  sourceRowRef: string;
}

export interface AssessmentHistorySourceParseResult {
  rows: AssessmentHistorySourceRow[];
  warnings: ParseWarning[];
}

type AssessmentMapping = {
  dataPointId: DataPointId;
  subtype: string;
  toolProfileId: string;
  sentinelValues: readonly number[];
};

export const ASSESSMENT_HISTORY_RECOGNITION: FamilyRecognition = {
  reportFamily: 'assessment-history',
  filenameHints: ['assessment history'],
  columnAnchors: ['Date', 'Type', 'Status', 'Reason', 'Category', 'Score'],
  textAnchors: ['Assessment History', 'Multi', 'Date Range'],
};

/**
 * Structural recognition only. This module is deliberately not registered in
 * the shared dispatcher yet; callers must import it directly while the parser
 * remains parser-only.
 */
export function recognizesAssessmentHistory(text: string, options: ParseOptions = {}): boolean {
  const normalized = normalizeHeader(text.slice(0, 12_000));
  const hasTitle = normalized.includes(normalizeHeader('Assessment History'));
  const hasVariant = normalized.includes(normalizeHeader('Multi'));
  const hasColumns = ['Date', 'Type', 'Status', 'Reason', 'Category', 'Score']
    .filter((anchor) => normalized.includes(normalizeHeader(anchor)))
    .length >= 5;
  if (hasTitle && hasVariant && hasColumns) return true;

  const fileName = normalizeHeader(options.fileName || '');
  return fileName.includes('assessment history') && hasTitle && hasColumns;
}

/**
 * Lift every printed Assessment History row without assigning canonical data
 * points. This is the lossless source-table boundary used to verify projection
 * counts and fields before the configured neutral mapping is applied.
 */
export function parseAssessmentHistorySourceRows(text: string): AssessmentHistorySourceParseResult {
  const warnings: ParseWarning[] = [];
  const rows: AssessmentHistorySourceRow[] = [];
  const duplicateCounts = new Map<string, number>();
  const lines = text
    .split(/\r?\n/)
    .map(repairExtractedLine)
    .filter(Boolean);
  let resident: { name: string; key: string; location: string } | undefined;

  for (let index = 0; index < lines.length;) {
    const line = lines[index];
    const residentHeader = parseResidentHeader(line);
    if (residentHeader) {
      resident = residentHeader;
      index += 1;
      continue;
    }

    if (!isAssessmentDate(line)) {
      index += 1;
      continue;
    }

    let statusIndex = index + 2;
    let statusWidth = 1;
    let status = '';
    while (statusIndex < lines.length && statusIndex <= index + 5) {
      if (isAssessmentStatus(lines[statusIndex])) {
        status = lines[statusIndex];
        break;
      }
      const wrappedStatus = `${lines[statusIndex]} ${lines[statusIndex + 1] || ''}`.trim();
      if (isAssessmentStatus(wrappedStatus)) {
        status = wrappedStatus;
        statusWidth = 2;
        break;
      }
      if (isAssessmentDate(lines[statusIndex]) || parseResidentHeader(lines[statusIndex]) || isReportChrome(lines[statusIndex])) break;
      statusIndex += 1;
    }
    const assessmentType = lines.slice(index + 1, statusIndex).join(' ');
    if (!resident || !assessmentType || !isAssessmentStatus(status)) {
      warnings.push({
        code: 'assessment-history.row-incomplete',
        message: 'A date-led Assessment History row did not have resident, type, and status context.',
        rowRef: `line-${index + 1}`,
      });
      index += 1;
      continue;
    }

    let cursor = statusIndex + statusWidth;
    const extras: string[] = [];
    while (cursor < lines.length && !isAssessmentDate(lines[cursor]) && !parseResidentHeader(lines[cursor])) {
      if (isReportChrome(lines[cursor])) break;
      extras.push(lines[cursor]);
      cursor += 1;
    }
    const fields = assignOptionalColumns(assessmentType, extras);
    const identity = JSON.stringify([
      resident.key,
      normalizeDate(line),
      assessmentType,
      fields.reason,
      fields.category,
      fields.score,
    ]);
    const duplicateOrdinal = (duplicateCounts.get(identity) || 0) + 1;
    duplicateCounts.set(identity, duplicateOrdinal);
    const sourceRowRef = buildSourceRowRef(
      resident.key,
      line,
      assessmentType,
      duplicateOrdinal,
    );

    rows.push({
      residentName: resident.name,
      residentKey: resident.key,
      location: resident.location,
      assessmentDate: line,
      assessmentType,
      status,
      reason: fields.reason,
      category: fields.category,
      score: fields.score,
      sourceRowRef,
    });
    index = cursor;
  }

  if (rows.length === 0) {
    warnings.push({
      code: 'assessment-history.rows-unrecognized',
      message: 'No Assessment History table rows were recognized.',
    });
  }

  return { rows, warnings };
}

/**
 * Project configured, status-eligible scored assessments to canonical neutral
 * observations. Unmapped source rows stay available from
 * parseAssessmentHistorySourceRows; this function does not invent generic
 * clinical identities for them.
 */
export function parseAssessmentHistory(text: string, options: ParseOptions = {}): ParsedReport {
  const source = parseAssessmentHistorySourceRows(text);
  const rows: NeutralRow[] = [];
  let statusFilteredRows = 0;
  let sentinelRows = 0;
  let unmappedRows = 0;

  for (const sourceRow of source.rows) {
    if (!isKeptStatus(sourceRow.status)) {
      statusFilteredRows += 1;
      continue;
    }

    const mapping = assessmentMapping(sourceRow.assessmentType);
    if (!mapping || !sourceRow.score) {
      unmappedRows += 1;
      continue;
    }

    const score = Number(sourceRow.score);
    if (!Number.isFinite(score)) {
      unmappedRows += 1;
      continue;
    }
    if (mapping.sentinelValues.includes(score)) {
      sentinelRows += 1;
      continue;
    }

    rows.push(buildNeutralRow(sourceRow, mapping, score, options.fileName));
  }

  return {
    family: 'assessment-history',
    // Assessment History is intentionally multi-domain; there is no single
    // primary domain until a consumer chooses a mapped observation.
    domain: null,
    rowCount: rows.length,
    rows,
    observations: rows.flatMap((row) => row.observations),
    warnings: source.warnings,
    summary: buildSummary(source.rows.length, rows, statusFilteredRows, sentinelRows, unmappedRows),
  };
}

function parseResidentHeader(line: string): { name: string; key: string; location: string } | undefined {
  const match = /^(.+?,\s*.+?)\s+\(([^)]+)\)\s+(.+)$/.exec(line);
  if (!match) return undefined;
  const key = collapseWhitespace(match[2]);
  if (!/^\d+$/.test(key)) return undefined;
  return {
    name: collapseWhitespace(match[1]),
    key,
    location: collapseWhitespace(match[3]),
  };
}

function assignOptionalColumns(assessmentType: string, values: string[]): { reason: string; category: string; score: string } {
  const remaining = [...values];
  const score = remaining.length > 0 && isNumericScore(remaining[remaining.length - 1])
    ? remaining.pop() || ''
    : '';

  if (remaining.length >= 2) {
    return {
      reason: remaining[0],
      category: remaining.slice(1).join(' '),
      score,
    };
  }
  if (remaining.length === 1) {
    if (!score || singleScoredTextIsReason(assessmentType)) {
      return { reason: remaining[0], category: '', score };
    }
    return { reason: '', category: remaining[0], score };
  }
  return { reason: '', category: '', score };
}

function singleScoredTextIsReason(assessmentType: string): boolean {
  const normalized = normalizeHeader(assessmentType);
  return normalized.includes('cognition and decision making status') ||
    normalized.includes('trauma informed care assessment');
}

function assessmentMapping(value: string): AssessmentMapping | undefined {
  const type = normalizeAssessmentType(value);
  if (type.includes('braden scale')) {
    return mapping('assessment.braden', 'braden', 'pcc-nursing-advantage-braden');
  }
  if (type.includes('fall risk evaluation')) {
    return mapping('assessment.fall_risk', 'fall-risk', 'pcc-nursing-advantage-fall-risk');
  }
  if (type.includes('mini nutritional assessment') || /\bmna\b/.test(type)) {
    return mapping('assessment.mna', 'mna', 'pcc-mna-sf');
  }
  if (type.includes('brief interview for mental status') || /\bbims\b/.test(type)) {
    return mapping('cognition.bims', 'bims', 'pcc-bims', [99]);
  }
  if (type.includes('phq')) {
    return mapping('mood.phq', 'phq', 'pcc-phq-9');
  }
  if (type.includes('infection screening')) {
    return mapping('infection.screen_score', 'infection-screen', 'pcc-infection-screen-score');
  }
  if ((type.includes('pain score') || type.includes('painad')) && !type.includes('vitals and pain only')) {
    return mapping('pain.score', 'pain-score', 'pcc-pain-score');
  }
  return undefined;
}

function mapping(
  dataPointId: DataPointId,
  subtype: string,
  toolProfileId: string,
  sentinelValues: readonly number[] = [],
): AssessmentMapping {
  return { dataPointId, subtype, toolProfileId, sentinelValues };
}

function buildNeutralRow(
  sourceRow: AssessmentHistorySourceRow,
  mapping: AssessmentMapping,
  score: number,
  fileName = '',
): NeutralRow {
  const eventDate = normalizeDate(sourceRow.assessmentDate);
  const value = compactUnknown({
    score,
    rawScore: sourceRow.score,
    assessmentType: sourceRow.assessmentType,
    status: sourceRow.status,
    reason: sourceRow.reason,
    category: sourceRow.category,
    toolProfileId: mapping.toolProfileId,
  });
  const observation = buildObservation(sourceRow, mapping, value, eventDate, fileName);

  return {
    dataPointId: mapping.dataPointId,
    domain: dataPointById[mapping.dataPointId].domain,
    subtype: mapping.subtype,
    resident: sourceRow.residentName,
    residentKey: sourceRow.residentKey,
    eventDate: eventDate || undefined,
    location: sourceRow.location || undefined,
    summary: truncate(buildSummaryLine(sourceRow, mapping.subtype)),
    fields: compactStrings({
      sourceKind: 'assessment-history',
      assessmentType: sourceRow.assessmentType,
      status: sourceRow.status,
      reason: sourceRow.reason,
      category: sourceRow.category,
      score: sourceRow.score,
      toolProfileId: mapping.toolProfileId,
      residentLocation: sourceRow.location,
    }),
    sourceRowRef: sourceRow.sourceRowRef,
    observations: [observation],
  };
}

function buildObservation(
  sourceRow: AssessmentHistorySourceRow,
  mapping: AssessmentMapping,
  value: Record<string, unknown>,
  effectiveDate: string,
  fileName: string,
): CanonicalParsedObservation {
  return {
    dataPointId: mapping.dataPointId,
    ehrId: pccProfile.ehrId,
    profileVersion: pccProfile.profileVersion,
    source: {
      report: ASSESSMENT_HISTORY_REPORT,
      reportId: 'assesshist.jsp',
      sourceField: 'Score',
      parserType: 'pdf-table',
      cadence: 'daily',
      section: 'Assessment History',
      rowId: sourceRow.sourceRowRef,
      ...(fileName ? { fileName } : {}),
      ...(effectiveDate ? { effectiveDate } : {}),
    },
    resident: {
      residentName: sourceRow.residentName,
      sourceResidentKey: sourceRow.residentKey,
    },
    value,
    confidence: 'HighTypedCell',
  };
}

function buildSummaryLine(row: AssessmentHistorySourceRow, subtype: string): string {
  const context = [row.category, row.reason].filter(Boolean).join('; ');
  return `Assessment History ${subtype} score ${row.score}${context ? ` (${context})` : ''} for ${row.residentName} on ${row.assessmentDate}.`;
}

function buildSummary(
  sourceRows: number,
  rows: NeutralRow[],
  statusFilteredRows: number,
  sentinelRows: number,
  unmappedRows: number,
): ParsedReportSummary {
  const counts = new Map<DataPointId, number>();
  rows.forEach((row) => counts.set(row.dataPointId, (counts.get(row.dataPointId) || 0) + 1));
  const metrics: ParsedReportMetric[] = [
    { key: 'sourceRows', label: 'Source assessment rows', value: sourceRows },
    { key: 'mappedRows', label: 'Mapped score rows', value: rows.length },
    { key: 'statusFilteredRows', label: 'Rows excluded by source status', value: statusFilteredRows },
    { key: 'sentinelRows', label: 'Sentinel scores excluded', value: sentinelRows },
    { key: 'unmappedRows', label: 'Source rows without configured score mapping', value: unmappedRows },
  ];
  return {
    title: 'Assessment History (Multi)',
    metrics,
    sections: [{
      key: 'mapped-data-points',
      label: 'Mapped canonical score observations',
      metrics: [...counts.entries()].map(([dataPointId, count]) => ({
        key: dataPointId,
        label: dataPointId,
        value: count,
      })),
    }],
  };
}

function buildSourceRowRef(mrn: string, date: string, type: string, duplicateOrdinal: number): string {
  return [
    'AH',
    slug(mrn),
    slug(normalizeDate(date) || date),
    slug(type).slice(0, 56),
    String(duplicateOrdinal).padStart(2, '0'),
  ].filter(Boolean).join('-').toUpperCase();
}

function normalizeAssessmentType(value: string): string {
  return normalizeHeader(value)
    .replace(/\bv\s+\d+(?:\s+\d+)*$/g, '')
    .replace(/\bevaluation$/g, '')
    .trim();
}

function isAssessmentDate(value: string): boolean {
  return /^\d{1,2}[/-]\d{1,2}[/-]\d{4}$/.test(value);
}

function isNumericScore(value: string): boolean {
  return /^-?\d+(?:\.\d+)?$/.test(value);
}

function isAssessmentStatus(value: string): boolean {
  return /^(?:Complete|Accepted|In Progress|Incomplete|Errors|SO\s*-\s*(?:Duplicate Order|Technical Error|Incorrect Documentation|Incomplete Documentation))$/i.test(value);
}

function isKeptStatus(value: string): boolean {
  return /^(?:Complete|Accepted)$/i.test(collapseWhitespace(value));
}

function isReportChrome(value: string): boolean {
  const normalized = normalizeHeader(value);
  return normalized === 'processing' ||
    normalized === 'waypointe snf' ||
    normalized === 'assessment history' ||
    normalized === 'multi' ||
    ['date', 'type', 'status', 'reason', 'category', 'score'].includes(normalized) ||
    /^(date|time|user|status|unit|floor|date range|facility|page)\b/.test(normalized);
}

function compactStrings(values: Record<string, string>): Record<string, string> {
  return Object.fromEntries(
    Object.entries(values)
      .map(([key, value]) => [key, collapseWhitespace(value || '')])
      .filter(([, value]) => value),
  );
}

function compactUnknown(values: Record<string, unknown>): Record<string, unknown> {
  return Object.fromEntries(
    Object.entries(values).filter(([, value]) => value !== '' && value !== undefined),
  );
}

function repairExtractedLine(value: string): string {
  return collapseWhitespace(value)
    // The production lightweight PDF reader exposes the registered-mark glyph
    // from this embedded PCC font as U+0001. Repair only the known MNA token;
    // no resident or clinical content is inferred.
    .replace(/MNA\u0001/g, 'MNA®');
}
