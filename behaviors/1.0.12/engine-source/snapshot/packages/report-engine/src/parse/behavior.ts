/**
 * Behavior parsers.
 *
 * Behavior Monitoring needs coordinate-derived checkmark selections; plain PDF
 * text alone does not carry enough source truth. Progress Notes behavior notes
 * are lifted as bounded verbatim context only and are never semantically parsed.
 */

import { dataPointById } from '../schema/dataPointCatalog.js';
import { pccProfile } from '../profiles/pcc.profile.js';
import { toGrid, readAlias, normalizeHeader } from './csv.js';
import { collapseWhitespace, normalizeDate, slug, truncate } from './normalize.js';
import { resolveBehaviorGeometry } from './behaviorGeometry.js';
import type { DataPointId } from '../schema/dataPointCatalog.js';
import type {
  BehaviorInterventionSelection,
  BehaviorPdfGeometryDocument,
} from './behaviorGeometry.js';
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

const BEHAVIOR_EPISODE_DATA_POINT_ID = 'behavior.episode' satisfies DataPointId;
const BEHAVIOR_NOTE_DATA_POINT_ID = 'behavior.note' satisfies DataPointId;
const BEHAVIOR_MONITORING_REPORT = 'Behavior Monitoring & Interventions';
const BEHAVIOR_MONITORING_SECTION = 'Behavior Monitoring & Interventions';
const PROGRESS_NOTES_REPORT = 'QAPI Context Notes';
const PROGRESS_NOTES_SECTION = 'Progress Notes / Behavior Note';

type ParsedResident = {
  name: string;
  key: string;
};

type BehaviorMonitoringRow = {
  sourceReport: string;
  rowIndex: number;
  pageNumber: string;
  sourcePageNumber?: number;
  facility?: string;
  reportGeneratedAt?: string;
  residentName: string;
  residentKey: string;
  residentLocation: string;
  effectiveDate: string;
  documentedDate: string;
  documentedBy: string;
  behaviors: string[];
  interventions: string[];
  outcomes: string[];
  interventionOutcomes?: BehaviorInterventionSelection[];
  anomalies: string[];
  stableKey?: string;
};

type ProgressNoteRow = {
  rowIndex: number;
  pageNumber: number;
  residentName: string;
  residentKey: string;
  residentLocation: string;
  admissionDate: string;
  effectiveDate: string;
  noteType: string;
  noteText: string;
  author: string;
};

const BEHAVIOR_MONITORING_COLUMNS: ColumnAliasMap = {
  sourceReport: ['Source Report', 'Report'],
  resident: ['Resident Name', 'Resident'],
  residentKey: ['Resident #', 'Resident Number', 'Resident ID'],
  residentLocation: ['Location', 'Resident Location'],
  effectiveDate: ['Effective Date', 'Source Date', 'Observed Date'],
  documentedDate: ['Documented Date'],
  documentedBy: ['Documented By'],
  behaviors: ['Behaviors', 'Observed Behaviors', 'Behavior Selections'],
  interventions: ['Interventions', 'Intervention Selections'],
  outcomes: ['Outcomes', 'Outcome', 'Outcome Selections'],
  anomalies: ['Row Validation Issues', 'Validation Issues', 'Anomalies'],
  pageNumber: ['Page Number', 'Page'],
};

export const BEHAVIOR_MONITORING_RECOGNITION: FamilyRecognition = {
  reportFamily: 'behavior-monitoring',
  filenameHints: [
    'behavior monitoring interventions',
    'behavior monitoring and interventions',
    'behavior-monitoring-interventions',
    'behavior_monitoring_interventions',
    'behavior monitoring',
  ],
  columnAnchors: [
    'Resident Name',
    'Effective Date',
    'Documented Date',
    'Behaviors',
    'Interventions',
    'Outcomes',
  ],
  textAnchors: [
    'behavior monitoring and interventions report',
    'what behavior s was observed',
    'what behavior was observed',
    'what intervention s was attempted',
    'what intervention was attempted',
    'what was the outcome',
    'behavior monitoring coordinate rows',
  ],
};

export const PROGRESS_NOTES_RECOGNITION: FamilyRecognition = {
  reportFamily: 'progress-notes',
  filenameHints: [
    'progress notes',
    'progress-notes',
    'progress_notes',
    'qapi context notes',
    'behavior note',
  ],
  columnAnchors: [],
  textAnchors: [
    'progress notes',
    'progress note type',
    'effective date range',
    'type: behavior note',
    'note text',
  ],
};

export function recognizesBehaviorMonitoring(text: string, options: ParseOptions = {}): boolean {
  const fileName = normalizeHeader(options.fileName || '');
  if (BEHAVIOR_MONITORING_RECOGNITION.filenameHints.some((hint) => fileName.includes(normalizeHeader(hint)))) {
    return true;
  }

  const { header } = parseCsvFromHeaderAliases(text, [
    ['Resident Name', 'Resident'],
    ['Effective Date', 'Source Date'],
    ['Behaviors', 'Observed Behaviors', 'Behavior Selections'],
    ['Interventions', 'Intervention Selections'],
    ['Outcome', 'Outcomes', 'Outcome Selections'],
  ]);
  if (header.length > 0) return true;

  const normalizedText = normalizeHeader(text.slice(0, 5000));
  const textHits = BEHAVIOR_MONITORING_RECOGNITION.textAnchors.filter((anchor) =>
    normalizedText.includes(normalizeHeader(anchor))
  ).length;
  return textHits >= 3;
}

export function recognizesProgressNotes(text: string, options: ParseOptions = {}): boolean {
  const fileName = normalizeHeader(options.fileName || '');
  if (PROGRESS_NOTES_RECOGNITION.filenameHints.some((hint) => fileName.includes(normalizeHeader(hint)))) {
    return true;
  }

  const normalizedText = normalizeHeader(text.slice(0, 5000));
  const textHits = PROGRESS_NOTES_RECOGNITION.textAnchors.filter((anchor) =>
    normalizedText.includes(normalizeHeader(anchor))
  ).length;
  return textHits >= 3;
}

export function parseBehaviorMonitoring(text: string): ParsedReport {
  const warnings: ParseWarning[] = [];
  const neutralRows = parseBehaviorMonitoringRows(text).map(buildBehaviorMonitoringNeutralRow);

  if (neutralRows.length === 0) {
    warnings.push({
      code: 'behavior-monitoring.coordinate-rows-unrecognized',
      message: 'Behavior Monitoring was recognized, but no coordinate-derived behavior/intervention/outcome rows were found.',
    });
  }

  return {
    family: 'behavior-monitoring',
    domain: dataPointById[BEHAVIOR_EPISODE_DATA_POINT_ID].domain,
    rowCount: neutralRows.length,
    rows: neutralRows,
    observations: neutralRows.flatMap((row) => row.observations),
    warnings,
    summary: buildBehaviorMonitoringSummary(neutralRows),
  };
}

export function parseBehaviorMonitoringGeometry(document: BehaviorPdfGeometryDocument): ParsedReport {
  const geometry = resolveBehaviorGeometry(document);
  const neutralRows = geometry.observations.map((observation) => buildBehaviorMonitoringNeutralRow({
    sourceReport: BEHAVIOR_MONITORING_REPORT,
    rowIndex: observation.rowIndex,
    pageNumber: String(observation.sourcePage),
    sourcePageNumber: observation.sourcePage,
    facility: observation.facility,
    reportGeneratedAt: observation.reportGeneratedAt,
    residentName: observation.residentName,
    residentKey: observation.residentMrn,
    residentLocation: observation.location,
    effectiveDate: observation.effectiveDate,
    documentedDate: observation.documentedDate,
    documentedBy: observation.documentedBy,
    behaviors: observation.behaviors,
    interventions: observation.interventions.map((selection) => selection.intervention),
    outcomes: observation.interventions.map((selection) => selection.outcome).filter(Boolean),
    interventionOutcomes: observation.interventions,
    anomalies: observation.diagnosticCodes,
    stableKey: observation.observationKey,
  }));
  const warnings = geometry.diagnostics
    .filter((diagnostic) => diagnostic.severity !== 'info')
    .map((diagnostic): ParseWarning => ({
      code: diagnostic.code,
      message: `Page ${diagnostic.pageNumber}${diagnostic.rowIndex ? ` row ${diagnostic.rowIndex}` : ''}: ${diagnostic.message}`,
      rowRef: diagnostic.rowIndex
        ? geometry.observations.find((observation) => observation.sourcePage === diagnostic.pageNumber && observation.rowIndex === diagnostic.rowIndex)?.observationKey
        : undefined,
    }));

  return {
    family: 'behavior-monitoring',
    domain: dataPointById[BEHAVIOR_EPISODE_DATA_POINT_ID].domain,
    rowCount: neutralRows.length,
    rows: neutralRows,
    observations: neutralRows.flatMap((row) => row.observations),
    warnings,
    summary: buildBehaviorMonitoringSummary(neutralRows),
  };
}

export function parseProgressNotes(text: string): ParsedReport {
  const warnings: ParseWarning[] = [];
  const neutralRows = parseProgressNoteRows(text)
    .filter((row) => normalizeHeader(row.noteType) === 'behavior note')
    .map(buildProgressNoteNeutralRow);

  if (neutralRows.length === 0) {
    warnings.push({
      code: 'progress-notes.behavior-note-rows-unrecognized',
      message: 'Progress Notes was recognized, but no Behavior Note rows were found.',
    });
  }

  return {
    family: 'progress-notes',
    domain: dataPointById[BEHAVIOR_NOTE_DATA_POINT_ID].domain,
    rowCount: neutralRows.length,
    rows: neutralRows,
    observations: neutralRows.flatMap((row) => row.observations),
    warnings,
    summary: buildProgressNotesSummary(neutralRows),
  };
}

function parseBehaviorMonitoringRows(text: string): BehaviorMonitoringRow[] {
  const { rows } = parseCsvFromHeaderAliases(text, [
    ['Resident Name', 'Resident'],
    ['Effective Date', 'Source Date'],
    ['Behaviors', 'Observed Behaviors', 'Behavior Selections'],
    ['Interventions', 'Intervention Selections'],
    ['Outcome', 'Outcomes', 'Outcome Selections'],
  ]);

  return rows.flatMap((row, index) => {
    const resident = parseResidentValue(readAlias(row, BEHAVIOR_MONITORING_COLUMNS.resident));
    const behaviors = splitList(readAlias(row, BEHAVIOR_MONITORING_COLUMNS.behaviors));
    const interventions = splitList(readAlias(row, BEHAVIOR_MONITORING_COLUMNS.interventions));
    const outcomes = splitList(readAlias(row, BEHAVIOR_MONITORING_COLUMNS.outcomes));
    const effectiveDate = readAlias(row, BEHAVIOR_MONITORING_COLUMNS.effectiveDate);

    if (!resident.name || !effectiveDate) return [];

    return [{
      sourceReport: readAlias(row, BEHAVIOR_MONITORING_COLUMNS.sourceReport) || BEHAVIOR_MONITORING_REPORT,
      rowIndex: index + 1,
      pageNumber: readAlias(row, BEHAVIOR_MONITORING_COLUMNS.pageNumber),
      residentName: resident.name,
      residentKey: readAlias(row, BEHAVIOR_MONITORING_COLUMNS.residentKey) || resident.key,
      residentLocation: readAlias(row, BEHAVIOR_MONITORING_COLUMNS.residentLocation),
      effectiveDate,
      documentedDate: readAlias(row, BEHAVIOR_MONITORING_COLUMNS.documentedDate),
      documentedBy: readAlias(row, BEHAVIOR_MONITORING_COLUMNS.documentedBy),
      behaviors,
      interventions,
      outcomes,
      anomalies: uniqueValues([
        ...splitList(readAlias(row, BEHAVIOR_MONITORING_COLUMNS.anomalies)),
        ...validateBehaviorMonitoringSelections(behaviors, interventions, outcomes),
      ]),
    }];
  });
}

function buildBehaviorMonitoringNeutralRow(row: BehaviorMonitoringRow): NeutralRow {
  const sourceRowRef = buildBehaviorMonitoringSourceRowId(row);
  const value = buildBehaviorMonitoringObservationValue(row);
  const neutralRow: NeutralRow = {
    dataPointId: BEHAVIOR_EPISODE_DATA_POINT_ID,
    domain: dataPointById[BEHAVIOR_EPISODE_DATA_POINT_ID].domain,
    subtype: row.anomalies.length > 0 ? 'behavior-charting' : 'behavior-episode',
    resident: row.residentName,
    summary: buildBehaviorMonitoringSummaryLine(row),
    fields: stripEmptyFields({
      sourceKind: 'behavior-monitoring',
      sourceSection: BEHAVIOR_MONITORING_SECTION,
      sourceReport: row.sourceReport,
      facility: row.facility || '',
      reportGeneratedAt: row.reportGeneratedAt || '',
      sourceField: 'Behavior / Intervention / Outcome checkmarks',
      effectiveDate: row.effectiveDate,
      documentedDate: row.documentedDate,
      documentedBy: row.documentedBy,
      behaviors: row.behaviors.join('; '),
      interventions: row.interventions.join('; '),
      outcomes: row.outcomes.join('; '),
      interventionOutcomes: row.interventionOutcomes
        ?.map((selection) => `${selection.intervention} => ${selection.outcome || '[blank]'}`)
        .join('; ') || '',
      rowValidationStatus: row.anomalies.length > 0 ? 'anomaly' : 'valid',
      rowValidationIssues: row.anomalies.join('; '),
      pageNumber: row.pageNumber,
    }),
    sourceRowRef,
    observations: [
      buildCanonicalObservation({
        dataPointId: BEHAVIOR_EPISODE_DATA_POINT_ID,
        sourceReport: BEHAVIOR_MONITORING_REPORT,
        sourceSection: BEHAVIOR_MONITORING_SECTION,
        sourceField: 'Behavior / Intervention / Outcome checkmarks',
        parserType: 'pdf-coordinate',
        cadence: 'daily',
        sourceRowRef,
        sourceDate: normalizeDate(row.effectiveDate),
        residentName: row.residentName,
        residentKey: row.residentKey,
        value,
        pageNumber: row.sourcePageNumber,
        confidence: row.anomalies.length > 0 ? 'source-reported-with-validation-warning' : 'source-reported',
      }),
    ],
  };

  if (row.residentKey) neutralRow.residentKey = row.residentKey;
  const eventDate = normalizeDate(row.effectiveDate);
  if (eventDate) neutralRow.eventDate = eventDate;
  if (row.residentLocation) neutralRow.location = row.residentLocation;

  return neutralRow;
}

function parseProgressNoteRows(text: string): ProgressNoteRow[] {
  const rows: ProgressNoteRow[] = [];
  const lines = text.split(/\r?\n/).map(collapseWhitespace);
  let currentResident: Pick<ProgressNoteRow, 'residentName' | 'residentKey' | 'residentLocation' | 'admissionDate'> | undefined;
  let currentNote: ProgressNoteRow | undefined;
  let currentNoteText: string[] = [];
  let pageNumber = 1;

  const finishCurrentNote = (): void => {
    if (!currentNote) return;
    currentNote.noteText = collapseWhitespace(currentNoteText.join(' '));
    rows.push(currentNote);
    currentNote = undefined;
    currentNoteText = [];
  };

  for (const line of lines) {
    if (!line) continue;

    const pageMatch = /^Page\s+(\d+)\s+of\s+\d+/i.exec(line);
    if (pageMatch) {
      pageNumber = Number(pageMatch[1]);
      continue;
    }

    const resident = parseProgressNoteResidentHeader(line);
    if (resident) {
      finishCurrentNote();
      currentResident = resident;
      continue;
    }

    const noteHeader = parseProgressNoteHeader(line);
    if (noteHeader && currentResident) {
      finishCurrentNote();
      currentNote = {
        ...currentResident,
        effectiveDate: noteHeader.effectiveDate,
        noteType: noteHeader.noteType,
        noteText: '',
        author: '',
        pageNumber,
        rowIndex: rows.length + 1,
      };
      currentNoteText = [];
      continue;
    }

    const author = parseProgressNoteAuthor(line);
    if (author && currentNote) {
      currentNote.author = author;
      continue;
    }

    if (currentNote && !isProgressNotesReportHeaderLine(line)) {
      currentNoteText.push(line);
    }
  }

  finishCurrentNote();
  return rows;
}

function buildProgressNoteNeutralRow(row: ProgressNoteRow): NeutralRow {
  const sourceRowRef = buildProgressNoteSourceRowId(row);
  const noteExcerpt = truncate(row.noteText || `${row.noteType} present`, 240);
  const neutralRow: NeutralRow = {
    dataPointId: BEHAVIOR_NOTE_DATA_POINT_ID,
    domain: dataPointById[BEHAVIOR_NOTE_DATA_POINT_ID].domain,
    subtype: 'behavior-note-context',
    resident: row.residentName,
    summary: buildProgressNoteSummaryLine(row, noteExcerpt),
    fields: stripEmptyFields({
      sourceKind: 'progress-notes',
      sourceSection: PROGRESS_NOTES_SECTION,
      sourceField: 'Behavior Note',
      parserBoundary: 'verbatim-context-only',
      noteType: row.noteType,
      noteDate: row.effectiveDate,
      noteExcerpt,
      author: row.author,
      admissionDate: row.admissionDate,
      pageNumber: String(row.pageNumber),
    }),
    sourceRowRef,
    observations: [
      buildCanonicalObservation({
        dataPointId: BEHAVIOR_NOTE_DATA_POINT_ID,
        sourceReport: PROGRESS_NOTES_REPORT,
        sourceSection: PROGRESS_NOTES_SECTION,
        sourceField: 'Behavior Note',
        noteType: row.noteType,
        parserType: 'verbatim',
        cadence: 'daily',
        sourceRowRef,
        sourceDate: normalizeDate(row.effectiveDate),
        residentName: row.residentName,
        residentKey: row.residentKey,
        value: stripEmptyObject({
          parserBoundary: 'verbatim-context-only',
          noteType: row.noteType,
          noteExcerpt,
          author: row.author,
          admissionDate: row.admissionDate,
          pageNumber: row.pageNumber,
        }),
        confidence: 'source-reported',
      }),
    ],
  };

  if (row.residentKey) neutralRow.residentKey = row.residentKey;
  const eventDate = normalizeDate(row.effectiveDate);
  if (eventDate) neutralRow.eventDate = eventDate;
  if (row.residentLocation) neutralRow.location = row.residentLocation;

  return neutralRow;
}

type CanonicalObservationInput = {
  dataPointId: DataPointId;
  sourceReport: string;
  sourceSection: string;
  sourceField: string;
  noteType?: string;
  parserType: CanonicalParsedObservation['source']['parserType'];
  cadence: CanonicalParsedObservation['source']['cadence'];
  sourceRowRef: string;
  sourceDate: string;
  residentName: string;
  residentKey: string;
  value: Record<string, unknown>;
  confidence: string;
  pageNumber?: number;
};

function buildCanonicalObservation(input: CanonicalObservationInput): CanonicalParsedObservation {
  const source: CanonicalParsedObservation['source'] = {
    report: input.sourceReport,
    sourceField: input.sourceField,
    parserType: input.parserType,
    cadence: input.cadence,
    rowId: input.sourceRowRef,
    section: input.sourceSection,
  };
  if (input.noteType) source.noteType = input.noteType;
  if (input.sourceDate) source.effectiveDate = input.sourceDate;
  if (input.pageNumber) source.pageNumber = input.pageNumber;

  const resident: NonNullable<CanonicalParsedObservation['resident']> = {
    residentName: input.residentName,
  };
  if (input.residentKey) resident.sourceResidentKey = input.residentKey;

  return {
    dataPointId: input.dataPointId,
    ehrId: pccProfile.ehrId,
    profileVersion: pccProfile.profileVersion,
    source,
    resident,
    value: input.value,
    confidence: input.confidence,
  };
}

function buildBehaviorMonitoringObservationValue(row: BehaviorMonitoringRow): Record<string, unknown> {
  return stripEmptyObject({
    occurrenceDocumented: true,
    behaviors: row.behaviors,
    interventions: row.interventions,
    outcomes: row.outcomes,
    interventionOutcomes: row.interventionOutcomes,
    facility: row.facility,
    reportGeneratedAt: row.reportGeneratedAt,
    documentedDate: row.documentedDate,
    documentedBy: row.documentedBy,
    rowValidationStatus: row.anomalies.length > 0 ? 'anomaly' : 'valid',
    rowValidationIssues: row.anomalies,
    pageNumber: row.pageNumber,
  });
}

function buildBehaviorMonitoringSummaryLine(row: BehaviorMonitoringRow): string {
  const parts = [
    `Behavior Monitoring row for ${row.residentName} on ${row.effectiveDate}`,
    row.behaviors.length > 0 ? `Behaviors: ${row.behaviors.join('; ')}` : 'Behaviors: none resolved',
    row.interventions.length > 0 ? `Interventions: ${row.interventions.join('; ')}` : 'Interventions: none resolved',
    row.outcomes.length > 0 ? `Outcome: ${row.outcomes.join('; ')}` : 'Outcome: none resolved',
    row.documentedDate ? `Documented: ${row.documentedDate}` : '',
    row.documentedBy ? `By: ${row.documentedBy}` : '',
    row.anomalies.length > 0 ? `Review needed: ${row.anomalies.join('; ')}` : '',
  ];
  return `${parts.filter(Boolean).join('. ')}.`;
}

function buildProgressNoteSummaryLine(row: ProgressNoteRow, noteExcerpt: string): string {
  const author = row.author ? ` Author: ${row.author}.` : '';
  return `Verbatim context only; Behavior Note ${row.effectiveDate}: ${noteExcerpt}${author}`;
}

function buildBehaviorMonitoringSourceRowId(row: BehaviorMonitoringRow): string {
  if (row.stableKey) return row.stableKey;
  return [
    'BEH',
    slug(row.residentKey || row.residentName),
    slug(row.effectiveDate),
    String(row.rowIndex).padStart(3, '0'),
  ].join('-').toUpperCase();
}

function buildProgressNoteSourceRowId(row: ProgressNoteRow): string {
  return [
    'PN',
    'BEH',
    slug(row.residentKey || row.residentName),
    slug(row.effectiveDate),
    String(row.rowIndex).padStart(4, '0'),
  ].join('-').toUpperCase();
}

function buildBehaviorMonitoringSummary(rows: NeutralRow[]): ParsedReportSummary {
  const metrics: ParsedReportMetric[] = [
    { key: 'rows', label: 'Parsed rows', value: rows.length },
    { key: 'valid', label: 'Valid rows', value: rows.filter((row) => row.fields.rowValidationStatus === 'valid').length },
    { key: 'anomaly', label: 'Rows needing review', value: rows.filter((row) => row.fields.rowValidationStatus === 'anomaly').length },
  ];

  return {
    title: 'Behavior Monitoring & Interventions',
    metrics,
    sections: [{
      key: 'data-points',
      label: 'Canonical observations',
      metrics: [{ key: BEHAVIOR_EPISODE_DATA_POINT_ID, label: BEHAVIOR_EPISODE_DATA_POINT_ID, value: rows.length }],
    }],
  };
}

function buildProgressNotesSummary(rows: NeutralRow[]): ParsedReportSummary {
  return {
    title: 'Progress Notes / Behavior Note',
    metrics: [
      { key: 'rows', label: 'Behavior Note rows', value: rows.length },
    ],
    sections: [{
      key: 'data-points',
      label: 'Canonical observations',
      metrics: [{ key: BEHAVIOR_NOTE_DATA_POINT_ID, label: BEHAVIOR_NOTE_DATA_POINT_ID, value: rows.length }],
    }],
  };
}

function parseCsvFromHeaderAliases(
  text: string,
  requiredHeaderAliases: readonly (readonly string[])[]
): { header: string[]; rows: Record<string, string>[] } {
  const grid = toGrid(text);
  const headerIndex = grid.findIndex((row) => hasAllHeaderAliasGroups(row, requiredHeaderAliases));
  if (headerIndex === -1) return { header: [], rows: [] };

  const header = grid[headerIndex] || [];
  const rows = grid.slice(headerIndex + 1).map((cells) => {
    const record: Record<string, string> = {};
    header.forEach((key, index) => {
      record[key] = cells[index] ?? '';
    });
    return record;
  });

  return { header, rows };
}

function hasAllHeaderAliasGroups(row: readonly string[], requiredHeaderAliases: readonly (readonly string[])[]): boolean {
  const normalizedCells = row.map(normalizeHeader);
  return requiredHeaderAliases.every((aliases) =>
    aliases.some((alias) => normalizedCells.some((cell) => cell === normalizeHeader(alias)))
  );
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

function parseProgressNoteResidentHeader(value: string): Pick<ProgressNoteRow, 'residentName' | 'residentKey' | 'residentLocation' | 'admissionDate'> | undefined {
  const match = /^(.+?)\s+\(([^)]+)\)\s+-\s+(.+?);\s+Admission Date:\s*(.+)$/.exec(collapseWhitespace(value));
  if (!match) return undefined;

  return {
    residentName: collapseWhitespace(match[1]),
    residentKey: collapseWhitespace(match[2]),
    residentLocation: collapseWhitespace(match[3]),
    admissionDate: collapseWhitespace(match[4]),
  };
}

function parseProgressNoteHeader(value: string): { effectiveDate: string; noteType: string } | undefined {
  const match = /^Effective Date:\s*(.+?)\s+Type:\s*(.+)$/.exec(collapseWhitespace(value));
  if (!match) return undefined;
  return {
    effectiveDate: collapseWhitespace(match[1]),
    noteType: collapseWhitespace(match[2]),
  };
}

function parseProgressNoteAuthor(value: string): string {
  const match = /^Author:\s*(.+?)(?:\s+Signature:|$)/i.exec(collapseWhitespace(value));
  return collapseWhitespace(match?.[1] || '');
}

function isProgressNotesReportHeaderLine(value: string): boolean {
  const cleaned = collapseWhitespace(value);
  const normalized = normalizeHeader(cleaned);

  if (!cleaned) return true;
  if (/^Page\s+\d+\s+of\s+\d+/i.test(cleaned)) return true;
  if (/^(Facility #:|Date:|Time:|[A-Za-z][\w .&'/-]*\s+-\s+SNF\b|Progress Notes \*NEW\*|Facility Code:|User:|Primary Physician:)/i.test(cleaned)) {
    return true;
  }
  if (normalized.includes('progress note type') || normalized.includes('effective date range') || normalized.includes('created date range')) {
    return true;
  }
  return /^(Behavior Note, Chaplain Note|Resident, Discharge Summary)/i.test(cleaned);
}

function validateBehaviorMonitoringSelections(
  behaviors: readonly string[],
  interventions: readonly string[],
  outcomes: readonly string[]
): string[] {
  const anomalies: string[] = [];

  if (behaviors.length === 0) anomalies.push('missing behavior selection');
  if (interventions.length === 0) anomalies.push('missing intervention selection');
  if (outcomes.length === 0) anomalies.push('missing outcome selection');
  if (outcomes.length > 1) anomalies.push('multiple outcome selections');
  if (behaviors.length > 1 && behaviors.includes('No Behaviors Observed')) {
    anomalies.push('no-behavior selected with behavior selections');
  }
  if (interventions.length > 1 && interventions.includes('No Interventions Attempted')) {
    anomalies.push('no-intervention selected with intervention selections');
  }

  return anomalies;
}

function splitList(value: string): string[] {
  return collapseWhitespace(value)
    .split(/\s*;\s*/)
    .map(collapseWhitespace)
    .filter(Boolean);
}

function uniqueValues(values: string[]): string[] {
  return values.filter((value, index) => values.indexOf(value) === index);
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
