import { parseCsv, readAlias, normalizeHeader } from './csv.js';
import { collapseWhitespace, normalizeDate, slug } from './normalize.js';
import { pccProfile } from '../profiles/pcc.profile.js';
import { dataPointById } from '../schema/dataPointCatalog.js';
import type { DataPointId } from '../schema/dataPointCatalog.js';
import type { ParserType } from '../schema/DataPoint.js';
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

const PRESSURE_ULCER_DATA_POINT_ID = 'skin.pressure_ulcer' satisfies DataPointId;
const WOUND_TRACKED_DATA_POINT_ID = 'skin.wound_tracked' satisfies DataPointId;

const SKIN_WOUND_BY_RESIDENT_REPORT = 'Skin & Wound by resident';
const SKIN_WOUND_BY_TYPE_REPORT = 'Skin & Wound by type';

type SkinWoundVariant = 'by-resident' | 'by-type';

type ParsedResident = {
  name: string;
  key: string;
};

type ParsedMeasurements = {
  raw: string;
  length: string;
  width: string;
  depth: string;
};

type SkinWoundSourceRow = {
  sourceVariant: SkinWoundVariant;
  sourceReport: string;
  sourceSection: string;
  rowIndex: number;
  residentName: string;
  residentKey: string;
  residentLocation: string;
  lastEvaluationDate: string;
  residentDischargedDate: string;
  woundType: string;
  woundStage: string;
  acquired: string;
  onsetDate: string;
  progress: string;
  lookbackProgress: string;
  bodySite: string;
  surfaceArea: string;
  measurements: string;
  cleansingSolution: string;
  primaryDressing: string;
};

type CanonicalObservationInput = {
  dataPointId: DataPointId;
  row: SkinWoundSourceRow;
  sourceRowRef: string;
  sourceField: string;
  value: Record<string, unknown>;
  parserType: ParserType;
};

const SKIN_WOUND_COLUMNS: ColumnAliasMap = {
  resident: ['Resident Name', 'Resident'],
  residentLocation: ['Resident Location', 'Location'],
  lastEvaluationDate: ['Last Evaluation in Selected Date Range', 'Last Evaluation'],
  residentDischargedDate: ['Resident Discharged Date', 'Discharged Date'],
  woundType: ['Wound Type, Subtype', 'Wound Type', 'Subtype'],
  acquired: ['Acquired'],
  onsetDate: ['Onset Date'],
  progress: ['Current Progress', 'Progress'],
  lookbackProgress: ['Lookback Progress'],
  bodySite: ['Body Location', 'Location / Body Site', 'Body Site'],
  surfaceArea: ['Surface Area'],
  measurements: ['Measurements'],
  cleansingSolution: ['Cleansing Solution'],
  primaryDressing: ['Primary Dressing'],
};

export const SKIN_WOUND_RECOGNITION: FamilyRecognition = {
  reportFamily: 'skin-wound',
  filenameHints: [
    'skin wound byresident',
    'skin wound bytype',
    'skin wound by resident',
    'skin wound by type',
    'skin wounds',
    'wound by resident',
    'wound by type',
  ],
  columnAnchors: [
    'Resident Name',
    'Last Evaluation in Selected Date Range',
    'Wound Type, Subtype',
    'Acquired',
    'Progress',
    'Body Location',
    'Measurements',
  ],
  textAnchors: [
    'Resident Name',
    'Wound Type, Subtype',
    'Body Location',
    'Primary Dressing',
  ],
};

export function recognizesSkinWound(text: string, options: ParseOptions = {}): boolean {
  const fileName = normalizeHeader(options.fileName || '');
  if (SKIN_WOUND_RECOGNITION.filenameHints.some((hint) => fileName.includes(normalizeHeader(hint)))) {
    return true;
  }

  const { header } = parseCsv(text);
  const normalizedHeaders = header.map(normalizeHeader);
  const columnHits = SKIN_WOUND_RECOGNITION.columnAnchors.filter((anchor) =>
    normalizedHeaders.some((column) => column === normalizeHeader(anchor))
  ).length;
  if (columnHits >= 5) return true;

  const normalizedText = normalizeHeader(text.slice(0, 4000));
  const textHits = SKIN_WOUND_RECOGNITION.textAnchors.filter((anchor) =>
    normalizedText.includes(normalizeHeader(anchor))
  ).length;
  return textHits >= 3;
}

export function parseSkinWound(text: string, options: ParseOptions = {}): ParsedReport {
  const warnings: ParseWarning[] = [];
  const sourceRows = parseSkinWoundRows(text, inferSkinWoundVariant(options.fileName || ''));
  const neutralRows = sourceRows.map(buildSkinWoundNeutralRow);

  if (neutralRows.length === 0) {
    warnings.push({
      code: 'skin-wound.rows-unrecognized',
      message: 'No Skin & Wound rows were recognized.',
    });
  }

  return {
    family: 'skin-wound',
    domain: dataPointById[WOUND_TRACKED_DATA_POINT_ID].domain,
    rowCount: neutralRows.length,
    rows: neutralRows,
    observations: neutralRows.flatMap((row) => row.observations),
    warnings,
    summary: buildSkinWoundSummary(neutralRows),
  };
}

function parseSkinWoundRows(text: string, sourceVariant: SkinWoundVariant): SkinWoundSourceRow[] {
  const { rows } = parseCsv(text);
  const sourceReport = sourceVariant === 'by-type' ? SKIN_WOUND_BY_TYPE_REPORT : SKIN_WOUND_BY_RESIDENT_REPORT;
  const sourceSection = sourceVariant === 'by-type' ? 'Type of Skin Issues' : 'Resident Skin Issues';
  const parsed: SkinWoundSourceRow[] = [];

  rows.forEach((row, index) => {
    const resident = parseResidentValue(readAlias(row, SKIN_WOUND_COLUMNS.resident));
    const woundType = readAlias(row, SKIN_WOUND_COLUMNS.woundType);
    if (!resident.name || !woundType) return;

    parsed.push({
      sourceVariant,
      sourceReport,
      sourceSection,
      rowIndex: index,
      residentName: resident.name,
      residentKey: resident.key,
      residentLocation: readAlias(row, SKIN_WOUND_COLUMNS.residentLocation),
      lastEvaluationDate: readAlias(row, SKIN_WOUND_COLUMNS.lastEvaluationDate),
      residentDischargedDate: readAlias(row, SKIN_WOUND_COLUMNS.residentDischargedDate),
      woundType,
      woundStage: extractWoundStage(woundType),
      acquired: readAlias(row, SKIN_WOUND_COLUMNS.acquired),
      onsetDate: readAlias(row, SKIN_WOUND_COLUMNS.onsetDate),
      progress: readAlias(row, SKIN_WOUND_COLUMNS.progress),
      lookbackProgress: readAlias(row, SKIN_WOUND_COLUMNS.lookbackProgress),
      bodySite: readAlias(row, SKIN_WOUND_COLUMNS.bodySite),
      surfaceArea: readAlias(row, SKIN_WOUND_COLUMNS.surfaceArea),
      measurements: readAlias(row, SKIN_WOUND_COLUMNS.measurements),
      cleansingSolution: readAlias(row, SKIN_WOUND_COLUMNS.cleansingSolution),
      primaryDressing: readAlias(row, SKIN_WOUND_COLUMNS.primaryDressing),
    });
  });

  return parsed;
}

function buildSkinWoundNeutralRow(row: SkinWoundSourceRow): NeutralRow {
  const primaryDataPointId = isPressureUlcerRow(row) ? PRESSURE_ULCER_DATA_POINT_ID : WOUND_TRACKED_DATA_POINT_ID;
  const sourceRowRef = buildSkinWoundSourceRowId(row);
  const value = buildSkinWoundObservationValue(row);
  const observations: CanonicalParsedObservation[] = [
    buildCanonicalObservation({
      dataPointId: primaryDataPointId,
      row,
      sourceRowRef,
      sourceField: 'Wound Type, Subtype',
      parserType: 'csv',
      value,
    }),
  ];

  if (primaryDataPointId === PRESSURE_ULCER_DATA_POINT_ID) {
    observations.push(buildCanonicalObservation({
      dataPointId: WOUND_TRACKED_DATA_POINT_ID,
      row,
      sourceRowRef: `${sourceRowRef}-TRACKED`,
      sourceField: 'Wound Type, Subtype',
      parserType: 'csv',
      value: {
        ...value,
        observationKind: 'wound-tracking-context',
      },
    }));
  }

  return {
    dataPointId: primaryDataPointId,
    domain: dataPointById[primaryDataPointId].domain,
    subtype: subtypeForSkinWound(row, primaryDataPointId),
    resident: row.residentName,
    residentKey: row.residentKey || undefined,
    eventDate: normalizeDate(row.lastEvaluationDate) || undefined,
    location: row.residentLocation || undefined,
    summary: buildSkinWoundSummaryLine(row),
    fields: stripEmptyFields({
      sourceKind: 'skin-wound',
      sourceReportVariant: row.sourceVariant,
      sourceSection: row.sourceSection,
      sourceDate: row.lastEvaluationDate,
      residentLocation: row.residentLocation,
      residentDischargedDate: row.residentDischargedDate,
      woundType: row.woundType,
      woundStage: row.woundStage,
      acquired: row.acquired,
      onsetDate: row.onsetDate,
      progress: row.progress,
      lookbackProgress: row.lookbackProgress,
      bodySite: row.bodySite,
      surfaceArea: row.surfaceArea,
      measurements: row.measurements,
      cleansingSolution: row.cleansingSolution,
      primaryDressing: row.primaryDressing,
      sourceCompletenessNotes: sourceCompletenessNotes(row).join('; '),
    }),
    sourceRowRef,
    observations,
  };
}

function buildCanonicalObservation(input: CanonicalObservationInput): CanonicalParsedObservation {
  const source: CanonicalParsedObservation['source'] = {
    report: input.row.sourceReport,
    sourceField: input.sourceField,
    parserType: input.parserType,
    cadence: 'weekly',
    rowId: input.sourceRowRef,
    section: input.row.sourceSection,
  };
  const effectiveDate = normalizeDate(input.row.lastEvaluationDate);
  if (effectiveDate) source.effectiveDate = effectiveDate;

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
    confidence: 'source-reported',
  };
}

function buildSkinWoundObservationValue(row: SkinWoundSourceRow): Record<string, unknown> {
  const measurements = parseMeasurements(row.measurements);
  const notes = sourceCompletenessNotes(row);
  const value: Record<string, unknown> = {
    sourceReportVariant: row.sourceVariant,
    woundType: row.woundType,
    acquiredStatus: row.acquired,
    onsetDate: row.onsetDate,
    progress: row.progress,
    bodySite: row.bodySite,
  };

  if (row.lookbackProgress) value.lookbackProgress = row.lookbackProgress;
  if (row.woundStage) value.woundStage = row.woundStage;
  if (row.residentLocation) value.residentLocation = row.residentLocation;
  if (row.residentDischargedDate) value.residentDischargedDate = row.residentDischargedDate;
  if (row.surfaceArea) value.surfaceArea = row.surfaceArea;
  if (measurements.raw) {
    value.measurements = stripEmptyObject({
      raw: measurements.raw,
      length: measurements.length,
      width: measurements.width,
      depth: measurements.depth,
    });
  }
  if (row.cleansingSolution || row.primaryDressing) {
    value.treatmentContext = stripEmptyObject({
      cleansingSolution: row.cleansingSolution,
      primaryDressing: row.primaryDressing,
    });
  }
  if (notes.length > 0) value.sourceCompletenessNotes = notes;

  return value;
}

function buildSkinWoundSummaryLine(row: SkinWoundSourceRow): string {
  const notes = sourceCompletenessNotes(row);
  const progress = collapseWhitespace(row.progress.split(':')[0] || row.progress);
  const parts = [
    row.woundType,
    row.acquired,
    row.onsetDate,
    progress,
    row.bodySite,
    row.residentDischargedDate ? `discharged ${row.residentDischargedDate}` : '',
    row.surfaceArea ? `surface area ${row.surfaceArea}` : '',
    hasMeasurementValues(row.measurements) ? `measurements ${formatMeasurements(row.measurements)}` : '',
    row.primaryDressing ? `primary dressing ${row.primaryDressing}` : '',
    notes.length > 0 ? `source notes: ${notes.join(', ')}` : '',
  ];

  return `${parts.map(collapseWhitespace).filter(Boolean).join('; ')}.`;
}

function buildSkinWoundSourceRowId(row: SkinWoundSourceRow): string {
  const prefix = row.sourceVariant === 'by-type' ? 'SKIN-TYPE' : 'SKIN-RES';
  const date = normalizeDate(row.lastEvaluationDate) || row.lastEvaluationDate || 'undated';
  const stageOrType = row.woundStage || row.woundType;
  return [
    prefix,
    slug(date),
    slug(row.residentKey || row.residentName || String(row.rowIndex + 1)),
    slug(row.bodySite || 'unknown-site'),
    slug(stageOrType || 'skin-wound'),
    slug(row.onsetDate || 'unknown-onset'),
    String(row.rowIndex + 1).padStart(4, '0'),
  ].filter(Boolean).join('-').toUpperCase();
}

function buildSkinWoundSummary(rows: NeutralRow[]): ParsedReportSummary {
  const byDataPoint = new Map<DataPointId, number>();
  rows.forEach((row) => {
    for (const observation of row.observations) {
      byDataPoint.set(observation.dataPointId, (byDataPoint.get(observation.dataPointId) || 0) + 1);
    }
  });

  const metrics: ParsedReportMetric[] = [
    { key: 'rows', label: 'Parsed rows', value: rows.length },
    { key: 'pressure-ulcer', label: 'Pressure ulcer/injury rows', value: rows.filter((row) => row.dataPointId === PRESSURE_ULCER_DATA_POINT_ID).length },
    { key: 'wound-tracked', label: 'Wound tracking observations', value: byDataPoint.get(WOUND_TRACKED_DATA_POINT_ID) || 0 },
    { key: 'source-context', label: 'Context/history rows', value: rows.filter((row) => row.subtype === 'source-context').length },
  ];

  return {
    title: 'Skin & Wound',
    metrics,
    sections: [
      {
        key: 'data-points',
        label: 'Canonical observations',
        metrics: Array.from(byDataPoint.entries()).map(([key, value]) => ({
          key,
          label: key,
          value,
        })),
      },
    ],
  };
}

function subtypeForSkinWound(row: SkinWoundSourceRow, dataPointId: DataPointId): string {
  if (isContextHistoryRow(row)) return 'source-context';
  if (sourceCompletenessNotes(row).length > 0) return 'source-data-quality';
  if (dataPointId === PRESSURE_ULCER_DATA_POINT_ID) return 'pressure-ulcer';
  return 'wound-tracked';
}

function isPressureUlcerRow(row: SkinWoundSourceRow): boolean {
  const normalized = normalizeHeader(row.woundType);
  return normalized.includes('pressure ulcer') ||
    normalized.includes('pressure injury') ||
    normalized.includes('deep tissue injury');
}

function isContextHistoryRow(row: SkinWoundSourceRow): boolean {
  const progress = normalizeHeader(row.progress);
  return hasActiveSourceValue(row.residentDischargedDate) ||
    progress.includes('resolved') ||
    progress.includes('healed') ||
    progress.includes('closed');
}

function sourceCompletenessNotes(row: SkinWoundSourceRow): string[] {
  const notes: string[] = [];
  if (normalizeHeader(row.onsetDate) === 'unknown') notes.push('onset unknown');
  if (!hasMeasurementValues(row.measurements)) notes.push('measurements missing');
  if (!hasProvidedSourceValue(row.cleansingSolution) && !hasProvidedSourceValue(row.primaryDressing)) {
    notes.push('treatment context missing');
  }
  return notes;
}

function extractWoundStage(value: string): string {
  const text = collapseWhitespace(value);
  const stageMatch = /\bStage\s*([1-4])\b/i.exec(text);
  if (stageMatch) return `Stage ${stageMatch[1]}`;
  if (/Unstageable/i.test(text)) return 'Unstageable';
  if (/Deep Tissue Injury/i.test(text)) return 'Deep Tissue Injury';
  return '';
}

function parseMeasurements(value: string): ParsedMeasurements {
  const raw = collapseWhitespace(value);
  if (!raw) return { raw: '', length: '', width: '', depth: '' };

  return {
    raw,
    length: getFirstRegex(raw, /Length:\s*([\d.]+)/i),
    width: getFirstRegex(raw, /Width:\s*([\d.]+)/i),
    depth: getFirstRegex(raw, /Depth:\s*([\d.]+)/i),
  };
}

function formatMeasurements(value: string): string {
  const measurements = parseMeasurements(value);
  const pieces = [
    measurements.length,
    measurements.width,
    measurements.depth,
  ].filter(Boolean);
  return pieces.length > 0 ? pieces.join(' x ') : collapseWhitespace(value);
}

function hasMeasurementValues(value: string): boolean {
  const measurements = parseMeasurements(value);
  return Boolean(measurements.length || measurements.width || measurements.depth);
}

function inferSkinWoundVariant(fileName: string): SkinWoundVariant {
  const normalized = normalizeHeader(fileName);
  return normalized.includes('bytype') || normalized.includes('by type') ? 'by-type' : 'by-resident';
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

function getFirstRegex(value: string, pattern: RegExp): string {
  const match = pattern.exec(value);
  return match?.[1]?.trim() || '';
}

function hasActiveSourceValue(value: string): boolean {
  const normalized = normalizeHeader(value || '');
  return Boolean(
    normalized &&
    normalized !== 'n a' &&
    normalized !== 'na' &&
    normalized !== 'none' &&
    normalized !== 'unknown' &&
    collapseWhitespace(value || '') !== '-'
  );
}

function hasProvidedSourceValue(value: string): boolean {
  return collapseWhitespace(value || '').length > 0;
}

function stripEmptyFields(fields: Record<string, string>): Record<string, string> {
  return Object.fromEntries(Object.entries(fields).filter(([, value]) => collapseWhitespace(value || '').length > 0));
}

function stripEmptyObject<T extends Record<string, unknown>>(value: T): Record<string, unknown> {
  return Object.fromEntries(
    Object.entries(value).filter(([, item]) => {
      if (typeof item === 'string') return item.length > 0;
      return item != null;
    })
  );
}
