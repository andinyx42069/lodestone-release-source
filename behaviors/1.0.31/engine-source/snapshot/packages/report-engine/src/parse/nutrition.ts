/**
 * Nutrition + Weight/Vitals parser (domain: nutrition plus source context).
 *
 * The Nutrition Report branch emits resident nutrition-risk observations from
 * source-provided report rows. The Weight & Vitals branch emits only the
 * measurement values PCC printed. Vital thresholds/warnings remain source
 * fields; this parser does not interpret them or create workflow decisions.
 */

import { dataPointById } from '../schema/dataPointCatalog.js';
import { pccProfile } from '../profiles/pcc.profile.js';
import { toGrid, readAlias, normalizeHeader } from './csv.js';
import { collapseWhitespace, normalizeDate, slug } from './normalize.js';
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

export const NUTRITION_RECOGNITION: FamilyRecognition = {
  reportFamily: 'nutrition',
  filenameHints: [
    'nutrition report',
    'nutrition-report',
    'nutrition_report',
    'dietary report',
    'weight intake',
    'weights vitals summary',
    'weights and vitals summary',
    'weight vitals summary',
  ],
  columnAnchors: ['resident name', 'decreased intake', 'avg meal intake', 'weight change', 'tf'],
  textAnchors: [
    'nutrition report',
    'report for the week ending',
    'risk level',
    'weights and vitals summary',
    'effective date range',
    'blood pressure summary',
    'weight summary',
  ],
};

const NUTRITION_AT_RISK_DATA_POINT_ID = 'nutrition.at_risk' satisfies DataPointId;
const NUTRITION_WEIGHT_DATA_POINT_ID = 'nutrition.weight' satisfies DataPointId;
const SIGNIFICANT_WEIGHT_LOSS_DATA_POINT_ID = 'event.weight_loss_significant' satisfies DataPointId;
const VITAL_TEMPERATURE_DATA_POINT_ID = 'vital.temperature' satisfies DataPointId;
const VITAL_PULSE_DATA_POINT_ID = 'vital.pulse' satisfies DataPointId;
const VITAL_RESPIRATIONS_DATA_POINT_ID = 'vital.respirations' satisfies DataPointId;
const VITAL_BP_SYSTOLIC_DATA_POINT_ID = 'vital.blood_pressure_systolic' satisfies DataPointId;
const VITAL_BP_DIASTOLIC_DATA_POINT_ID = 'vital.blood_pressure_diastolic' satisfies DataPointId;
const O2_SAT_DATA_POINT_ID = 'respiratory.o2_sat' satisfies DataPointId;

const NUTRITION_SOURCE_REPORT = 'Nutrition';
const WEIGHT_VITALS_SOURCE_REPORT = 'Weight & Vitals Summary';
const WEIGHT_VITALS_SOURCE_SECTION = 'Weight & Vitals Summary';

const NUTRITION_COLUMNS: ColumnAliasMap = {
  resident: ['Resident Name', 'Resident', 'Name'],
  room: ['Room', 'Resident Location', 'Location'],
  decreasedIntakeDate: ['Decreased Intake', 'Decreased Intake Date', 'Date Decreased Intake', 'Intake Concern Date'],
  tubeFeedingFlag: ['TF', 'Tube Feeding', 'Tube Feeding Flag', 'Enteral Feeding'],
  weightChange: ['Weight Change lbs', 'Weight Change (lbs)', 'Weight Change lb', 'Weight Change'],
};

type ParsedResident = {
  name: string;
  key: string;
};

type NutritionMealIntake = {
  rawValues: string[];
  numericValues: number[];
  hasMissingOrDashValues: boolean;
  valuesByWeek: Record<string, string>;
};

type NutritionReportRow = {
  residentName: string;
  residentKey: string;
  room: string;
  decreasedIntakeDate: string;
  tubeFeedingFlag: string;
  weightChange: string;
  mealIntake: NutritionMealIntake;
  sourceSection: string;
  sourceDate: string;
  weekEndingDate: string;
  riskLevel: string;
  reportCode: string;
  parserType: CanonicalParsedObservation['source']['parserType'];
  rowIndex: number;
};

type NutritionClassificationInput = Pick<
  NutritionReportRow,
  'decreasedIntakeDate' | 'tubeFeedingFlag' | 'weightChange' | 'mealIntake'
>;

type WeightVitalsSection =
  | 'Blood Pressure'
  | 'O2 sats'
  | 'Pulse'
  | 'Respiration'
  | 'Temperature'
  | 'Weight';

type WeightVitalsDataPointId =
  | typeof NUTRITION_WEIGHT_DATA_POINT_ID
  | typeof SIGNIFICANT_WEIGHT_LOSS_DATA_POINT_ID
  | typeof VITAL_TEMPERATURE_DATA_POINT_ID
  | typeof VITAL_PULSE_DATA_POINT_ID
  | typeof VITAL_RESPIRATIONS_DATA_POINT_ID
  | typeof VITAL_BP_SYSTOLIC_DATA_POINT_ID
  | typeof VITAL_BP_DIASTOLIC_DATA_POINT_ID
  | typeof O2_SAT_DATA_POINT_ID;

type WeightVitalsResident = {
  residentName: string;
  residentKey: string;
  residentLocation: string;
  height: string;
  doa: string;
};

type WeightVitalsRawMeasurement = WeightVitalsResident & {
  section: WeightVitalsSection;
  measurementDate: string;
  valueText: string;
  warningText: string;
  dateRange: string;
  rowIndex: number;
};

type WeightVitalsMeasurementRow = WeightVitalsRawMeasurement & {
  measurementLabel: string;
  sourceValue: string;
  numericValue: string;
  unit: string;
  detail: string;
  dataPointId: WeightVitalsDataPointId;
};

type CanonicalObservationInput = {
  dataPointId: DataPointId;
  residentName: string;
  residentKey: string;
  sourceRowRef: string;
  sourceReport: string;
  sourceField: string;
  parserType: CanonicalParsedObservation['source']['parserType'];
  cadence: CanonicalParsedObservation['source']['cadence'];
  sourceDate: string;
  section?: string;
  value: Record<string, unknown>;
  confidence: string;
};

/** True when text / filename looks like Nutrition or Weight & Vitals. */
export function recognizesNutrition(text: string, options: ParseOptions = {}): boolean {
  const fileName = normalizeHeader(options.fileName || '');
  if (NUTRITION_RECOGNITION.filenameHints.some((hint) => fileName.includes(normalizeHeader(hint)))) {
    return true;
  }

  const normalizedText = normalizeHeader(text.slice(0, 8000));
  if (looksLikeWeightsVitalsText(normalizedText)) return true;

  const nutritionTextHits = ['nutrition report', 'report for the week ending', 'risk level'].filter((anchor) =>
    normalizedText.includes(normalizeHeader(anchor))
  ).length;
  if (nutritionTextHits >= 2) return true;

  const { header } = parseCsvFromHeaderAliases(text, [
    ['Resident Name', 'Resident', 'Name'],
    ['Avg Meal Intake', 'Average Meal Intake', 'Meal Intake'],
    ['Decreased Intake', 'Weight Change', 'Tube Feeding', 'TF'],
  ]);
  const normalizedHeaders = header.map(normalizeHeader);
  const columnHits = NUTRITION_RECOGNITION.columnAnchors.filter((anchor) =>
    normalizedHeaders.some((column) => column.includes(normalizeHeader(anchor)))
  ).length;

  return columnHits >= 3;
}

/** Parse Nutrition Report CSV or Weight & Vitals extracted text. */
export function parseNutrition(text: string): ParsedReport {
  const warnings: ParseWarning[] = [];
  const neutralRows = isWeightsVitalsReport(text)
    ? parseWeightsVitalsRows(text).flatMap(buildWeightVitalsNeutralRows)
    : parseNutritionRows(text).map(buildNutritionNeutralRow);

  if (neutralRows.length === 0) {
    warnings.push({
      code: 'nutrition.rows-unrecognized',
      message: 'No Nutrition or Weight & Vitals rows were recognized.',
    });
  }

  return {
    family: 'nutrition',
    domain: dataPointById[NUTRITION_AT_RISK_DATA_POINT_ID].domain,
    rowCount: neutralRows.length,
    rows: neutralRows,
    observations: neutralRows.flatMap((row) => row.observations),
    warnings,
    summary: buildNutritionSummary(neutralRows),
  };
}

function parseNutritionRows(text: string): NutritionReportRow[] {
  const csvRows = parseNutritionCsvRows(text);
  return csvRows.length > 0 ? csvRows : parseNutritionPdfRows(text);
}

function parseNutritionCsvRows(text: string): NutritionReportRow[] {
  const { rows } = parseCsvFromHeaderAliases(text, [
    ['Resident Name', 'Resident', 'Name'],
    ['Avg Meal Intake', 'Average Meal Intake', 'Meal Intake'],
    ['Decreased Intake', 'Weight Change', 'Tube Feeding', 'TF'],
  ]);
  const sourceDate = parseHeaderValue(text, /Date:\s*([^,\r\n]+)/i);
  const weekEndingDate = parseHeaderValue(text, /Report for the Week Ending:\s*([^,\r\n]+)/i);
  const riskLevel = parseHeaderValue(text, /Risk Level:\s*([^,\r\n]+)/i);
  const reportCode = inferNutritionReportCode(text, riskLevel);
  const parsedRows: NutritionReportRow[] = [];
  let currentSection = 'Nutrition Report';
  let pendingResidentRow: { row: Record<string, string>; index: number } | undefined;

  rows.forEach((row, index) => {
    const residentValue = readNutritionAlias(row, ['Resident Name', 'Resident']);
    const hasDetailValues = hasNutritionDetailValues(row);

    if (/^UNIT:/i.test(residentValue) && !hasDetailValues) {
      currentSection = residentValue;
      pendingResidentRow = undefined;
      return;
    }
    if (/DISCHARGED/i.test(residentValue) && !hasDetailValues) {
      currentSection = '--DISCHARGED--';
      pendingResidentRow = undefined;
      return;
    }

    if (pendingResidentRow && hasDetailValues) {
      const mergedRow = mergeNutritionResidentDetailRows(pendingResidentRow.row, row, residentValue);
      const parsed = parseNutritionReportRow(mergedRow, {
        sourceSection: currentSection,
        sourceDate,
        weekEndingDate,
        riskLevel,
        reportCode,
        rowIndex: pendingResidentRow.index,
      });
      if (parsed) parsedRows.push(parsed);
      pendingResidentRow = undefined;
      return;
    }

    if (!hasDetailValues && parseResidentValue(residentValue).name) {
      pendingResidentRow = { row, index };
      return;
    }

    const parsed = parseNutritionReportRow(row, {
      sourceSection: currentSection,
      sourceDate,
      weekEndingDate,
      riskLevel,
      reportCode,
      rowIndex: index,
    });
    if (parsed) parsedRows.push(parsed);
  });

  return parsedRows;
}

function parseNutritionPdfRows(text: string): NutritionReportRow[] {
  const lines = nutritionPdfLines(text);
  if (!lines.some((line) => normalizeHeader(line).includes('nutrition report'))) return [];

  const sourceDate = parseNutritionPdfHeaderValue(lines, 'date');
  const weekEndingDate = parseNutritionPdfWeekEnding(lines);
  const riskLevel = parseNutritionPdfHeaderValue(lines, 'risk level');
  const reportCode = inferNutritionReportCode(text, riskLevel);
  const headerDates = nutritionPdfHeaderDates(lines);
  const parsedRows: NutritionReportRow[] = [];
  let currentSection = 'Nutrition Report';
  let index = 0;

  while (index < lines.length) {
    const token = lines[index];
    const normalized = normalizeHeader(token);

    if (normalized === 'unit') {
      const parsedUnit = readNutritionPdfUnit(lines, index);
      currentSection = parsedUnit.section;
      index = parsedUnit.nextIndex;
      continue;
    }
    if (/^UNIT:/i.test(token)) {
      currentSection = token;
      index += 1;
      continue;
    }
    if (/DISCHARGED/i.test(token)) {
      currentSection = '--DISCHARGED--';
      index += 1;
      continue;
    }
    if (isNutritionPdfHeaderToken(token) || !token.includes(')')) {
      index += 1;
      continue;
    }

    const resident = readNutritionPdfResident(lines, index);
    index = resident.nextIndex;

    const locationParts: string[] = [];
    while (index < lines.length && !looksLikeNutritionPdfDate(lines[index])) {
      const isDischargedLocation = currentSection === '--DISCHARGED--' && /DISCHARGED/i.test(lines[index]);
      if (!isDischargedLocation && isNutritionPdfRowBoundary(lines[index])) break;
      locationParts.push(lines[index]);
      index += 1;
    }

    if (!looksLikeNutritionPdfDate(lines[index] || '')) continue;

    const decreasedIntake = readNutritionPdfDate(lines, index);
    index = decreasedIntake.nextIndex;

    const mealValues: string[] = [];
    while (mealValues.length < 4 && index < lines.length) {
      const value = collapseWhitespace(lines[index]);
      index += 1;
      if (!value && mealValues.length === 0) continue;
      mealValues.push(value);
    }

    let tubeFeedingFlag = '';
    if (index < lines.length) {
      const value = collapseWhitespace(lines[index]);
      if (!isNutritionPdfWeightValue(value)) {
        tubeFeedingFlag = value;
        index += 1;
      }
    }

    while (index < lines.length && !collapseWhitespace(lines[index])) index += 1;
    const weightChange = collapseWhitespace(lines[index] || '');
    if (index < lines.length) index += 1;

    const parsedResident = parseResidentValue(resident.value);
    if (!parsedResident.name || mealValues.length !== 4) continue;

    parsedRows.push({
      residentName: parsedResident.name,
      residentKey: parsedResident.key,
      room: collapseWhitespace(locationParts.join(' ')),
      decreasedIntakeDate: decreasedIntake.value,
      tubeFeedingFlag,
      weightChange,
      mealIntake: buildNutritionPdfMealIntake(mealValues, headerDates),
      sourceSection: currentSection,
      sourceDate,
      weekEndingDate,
      riskLevel,
      reportCode,
      parserType: 'pdf-table',
      rowIndex: parsedRows.length,
    });
  }

  return parsedRows;
}

function parseNutritionReportRow(
  row: Record<string, string>,
  context: Pick<NutritionReportRow, 'sourceSection' | 'sourceDate' | 'weekEndingDate' | 'riskLevel' | 'reportCode' | 'rowIndex'>
): NutritionReportRow | undefined {
  const resident = parseResidentValue(readNutritionAlias(row, NUTRITION_COLUMNS.resident));
  if (!resident.name) return undefined;

  return {
    ...context,
    parserType: 'csv',
    residentName: resident.name,
    residentKey: resident.key,
    room: readNutritionAlias(row, NUTRITION_COLUMNS.room),
    decreasedIntakeDate: readNutritionAlias(row, NUTRITION_COLUMNS.decreasedIntakeDate),
    tubeFeedingFlag: readNutritionAlias(row, NUTRITION_COLUMNS.tubeFeedingFlag),
    weightChange: readNutritionAlias(row, NUTRITION_COLUMNS.weightChange),
    mealIntake: getNutritionMealIntake(row),
  };
}

function nutritionPdfLines(text: string): string[] {
  return text
    .split(/\r?\n/)
    .map((line) => collapseWhitespace(line.replace(/\u0000/g, '')))
    .filter((line) => line.length > 0);
}

function parseNutritionPdfHeaderValue(lines: readonly string[], label: string): string {
  const normalizedLabel = normalizeHeader(label);
  for (let index = 0; index < lines.length; index += 1) {
    const line = lines[index];
    const normalized = normalizeHeader(line);
    if (normalized === normalizedLabel) return collapseWhitespace(lines[index + 1] || '');
    if (normalized.startsWith(`${normalizedLabel} `)) return collapseWhitespace(line.replace(new RegExp(`^${label}:?\\s*`, 'i'), ''));
  }
  return '';
}

function parseNutritionPdfWeekEnding(lines: readonly string[]): string {
  const joined = collapseWhitespace(lines.slice(0, 80).join(' '));
  return getFirstRegex(joined, /Report for the W\s*eek Ending:\s*(\d{1,2}\/\d{1,2}\/\d{4})/i) ||
    getFirstRegex(joined, /Report for the Week Ending:\s*(\d{1,2}\/\d{1,2}\/\d{4})/i);
}

function nutritionPdfHeaderDates(lines: readonly string[]): string[] {
  const headerEnd = lines.findIndex((line) => /^UNIT:/i.test(line) || normalizeHeader(line) === 'unit' || /DISCHARGED/i.test(line));
  const headerLines = lines.slice(0, headerEnd >= 0 ? headerEnd : Math.min(lines.length, 100));
  return headerLines
    .map((line) => getFirstRegex(line, /(\d{1,2}\/\d{1,2}\/\d{4})/))
    .filter(Boolean)
    .slice(-4);
}

function readNutritionPdfUnit(lines: readonly string[], index: number): { section: string; nextIndex: number } {
  let nextIndex = index + 1;
  const parts: string[] = [];

  while (nextIndex < lines.length && parts.length < 4) {
    const token = lines[nextIndex];
    const normalized = normalizeHeader(token);
    if (!token || normalized === 'unit' || isNutritionPdfHeaderToken(token)) {
      nextIndex += 1;
      continue;
    }
    if (token.includes(')') || /DISCHARGED/i.test(token)) break;
    parts.push(token.replace(/^:\s*/, ''));
    nextIndex += 1;
    if (parts.join('').trim().length > 2 && !['T'].includes(parts.join('').trim())) break;
  }

  const unit = collapseWhitespace(parts.join(''));
  return {
    section: unit ? `UNIT: ${unit}` : 'Nutrition Report',
    nextIndex,
  };
}

function readNutritionPdfResident(lines: readonly string[], index: number): { value: string; nextIndex: number } {
  const parts: string[] = [];
  let nextIndex = index;

  while (nextIndex < lines.length) {
    parts.push(lines[nextIndex]);
    if (lines[nextIndex].includes(')')) {
      nextIndex += 1;
      break;
    }
    nextIndex += 1;
  }

  return {
    value: collapseWhitespace(parts.join('').replace(/\s+,/g, ',').replace(/,\s*/g, ', ')),
    nextIndex,
  };
}

function looksLikeNutritionPdfDate(value: string): boolean {
  const text = collapseWhitespace(value);
  return text === '-' ||
    /^\d{1,2}\/\d{1,2}\/\d{4}$/.test(text) ||
    /^\d{1,2}\/\d{1,2}$/.test(text) ||
    /^\/\d{4}$/.test(text);
}

function readNutritionPdfDate(lines: readonly string[], index: number): { value: string; nextIndex: number } {
  let value = collapseWhitespace(lines[index] || '');
  let nextIndex = index + 1;
  if (value === '-') return { value, nextIndex };

  while (!/^\d{1,2}\/\d{1,2}\/\d{4}$/.test(value) && nextIndex < lines.length) {
    const next = collapseWhitespace(lines[nextIndex]);
    if (!/^\/?\d/.test(next)) break;
    value += next;
    nextIndex += 1;
  }

  return { value, nextIndex };
}

function isNutritionPdfWeightValue(value: string): boolean {
  return value === '-' || /^-?\d+(?:\.\d+)?$/.test(value);
}

function isNutritionPdfRowBoundary(value: string | undefined): boolean {
  if (!value) return true;
  return /^UNIT:/i.test(value) || normalizeHeader(value) === 'unit' || /DISCHARGED/i.test(value) || /^Date:/i.test(value);
}

function isNutritionPdfHeaderToken(value: string): boolean {
  const normalized = normalizeHeader(value);
  return [
    'resident name',
    'decreased',
    'intake',
    'avg meal',
    'intake wk',
    'intake percent wk',
    'tf',
    'weight',
    'change',
    'lbs',
    'facility number',
    'page number',
    'resident status',
    'all',
  ].includes(normalized) || normalized.startsWith('avg meal intake');
}

function buildNutritionPdfMealIntake(rawValues: readonly string[], headerDates: readonly string[]): NutritionMealIntake {
  const valuesByWeek: Record<string, string> = {};
  rawValues.forEach((rawValue, index) => {
    const value = collapseWhitespace(rawValue);
    const week = headerDates[index] || `week-${index + 1}`;
    if (value) valuesByWeek[week] = value;
  });
  const numericValues = rawValues
    .filter(Boolean)
    .map((value) => Number(String(value).replace('%', '')))
    .filter((value) => !Number.isNaN(value));

  return {
    rawValues: rawValues.map(collapseWhitespace),
    numericValues,
    hasMissingOrDashValues: rawValues.some((value) => !collapseWhitespace(value) || /^[-—]+$/.test(collapseWhitespace(value))),
    valuesByWeek,
  };
}

function buildNutritionNeutralRow(row: NutritionReportRow): NeutralRow {
  const findingType = classifyNutritionFindingType(row);
  const sourceRowRef = [
    'NUTR',
    row.reportCode,
    slug(normalizeDate(row.sourceDate || row.weekEndingDate) || row.sourceDate || row.weekEndingDate || 'undated'),
    slug(row.sourceSection.replace(/^UNIT:\s*/i, '') || 'nutrition-report'),
    slug(row.residentKey || row.residentName || String(row.rowIndex + 1)),
  ].join('-').toUpperCase();
  const summary = buildNutritionSourceSummary(findingType, row);
  const value = buildNutritionObservationValue(row, findingType);
  const observations = [
    buildCanonicalObservation({
      dataPointId: NUTRITION_AT_RISK_DATA_POINT_ID,
      residentName: row.residentName,
      residentKey: row.residentKey,
      sourceRowRef,
      sourceReport: NUTRITION_SOURCE_REPORT,
      sourceField: 'Risk Level',
      parserType: row.parserType,
      cadence: 'weekly',
      sourceDate: normalizeDate(row.sourceDate || row.weekEndingDate),
      section: row.sourceSection,
      value,
      confidence: 'source-reported',
    }),
  ];

  return {
    dataPointId: NUTRITION_AT_RISK_DATA_POINT_ID,
    domain: dataPointById[NUTRITION_AT_RISK_DATA_POINT_ID].domain,
    subtype: subtypeForNutritionFindingType(findingType),
    resident: row.residentName,
    residentKey: row.residentKey || undefined,
    eventDate: normalizeDate(row.sourceDate || row.weekEndingDate) || undefined,
    location: row.room || undefined,
    summary,
    fields: stripEmptyFields({
      sourceKind: 'nutrition-report',
      sourceSection: row.sourceSection,
      sourceDate: row.sourceDate,
      weekEndingDate: row.weekEndingDate,
      nutritionRiskLevel: row.riskLevel,
      decreasedIntakeDate: row.decreasedIntakeDate,
      mealIntakeRawValues: row.mealIntake.rawValues.join('|'),
      mealIntakeValuesByWeek: JSON.stringify(row.mealIntake.valuesByWeek),
      tubeFeedingFlag: row.tubeFeedingFlag,
      weightChange: row.weightChange,
    }),
    sourceRowRef,
    observations,
  };
}

function parseWeightsVitalsRows(text: string): WeightVitalsMeasurementRow[] {
  const collapsed = collapseWhitespace(text);
  const dateRange = getFirstRegex(collapsed, /Effective Date Range:\s*([^]*?)\s+Date Value Warnings Struck Out Information/i);
  const normalized = collapsed.replace(/Date Value Warnings Struck Out Information\s+/g, ' ');
  const residentMatches = Array.from(normalized.matchAll(/([A-Z][A-Za-z'.-]+(?:\s+[A-Z][A-Za-z'.-]+){0,2},\s*[A-Z][A-Za-z'.-]+(?:\s+[A-Z][A-Za-z'.-]+){0,3}\s*\(([A-Z0-9-]+)\))\s+Location:\s*(.*?),\s*Height:\s*(.*?),\s*DOA:\s*([^]*?)(?=\s+(?:Blood Pressure|Blood Sugar|BMI Percentile|Head CIR Percentile|Head Circumference|Height|O2 sats|Pain Level|Pulse|Respiration|Temperature|Weight|WeightForLength)\s+Summary)/g));
  const rows: WeightVitalsMeasurementRow[] = [];

  residentMatches.forEach((match, index) => {
    const next = residentMatches[index + 1];
    const residentTextStart = match.index || 0;
    const blockStart = residentTextStart + match[0].length;
    const blockEnd = next?.index ?? normalized.length;
    const resident = parseResidentValue(match[1]);
    const residentContext: WeightVitalsResident = {
      residentName: resident.name,
      residentKey: resident.key || match[2],
      residentLocation: collapseWhitespace(match[3]),
      height: collapseWhitespace(match[4]),
      doa: collapseWhitespace(match[5]),
    };
    const block = cleanWeightsVitalsBlock(normalized.slice(blockStart, blockEnd));

    rows.push(...parseWeightsVitalsSections(block, residentContext, dateRange, rows.length));
  });

  return rows;
}

function parseWeightsVitalsSections(
  block: string,
  resident: WeightVitalsResident,
  dateRange: string,
  startIndex: number
): WeightVitalsMeasurementRow[] {
  const sectionPattern = /(Blood Pressure|Blood Sugar|BMI Percentile|Head CIR Percentile|Head Circumference|Height|O2 sats|Pain Level|Pulse|Respiration|Temperature|Weight|WeightForLength)\s+Summary/g;
  const sectionMatches = Array.from(block.matchAll(sectionPattern));
  const rows: WeightVitalsMeasurementRow[] = [];

  sectionMatches.forEach((match, index) => {
    const section = match[1] as WeightVitalsSection;
    const next = sectionMatches[index + 1];
    const start = (match.index || 0) + match[0].length;
    const end = next?.index ?? block.length;
    if (!isSupportedWeightVitalsSection(section)) return;

    const content = block.slice(start, end);
    const rawRows = parseWeightsVitalsRawRows(content, section, resident, dateRange, startIndex + rows.length);
    rows.push(...rawRows.flatMap(expandWeightsVitalsRawRow));
  });

  return rows;
}

function parseWeightsVitalsRawRows(
  content: string,
  section: WeightVitalsSection,
  resident: WeightVitalsResident,
  dateRange: string,
  startIndex: number
): WeightVitalsRawMeasurement[] {
  const rowPattern = /(\d{1,2}\/\d{1,2}\/\d{4}\s+\d{1,2}:\d{2})\s+([^]*?)(?=\s+\d{1,2}\/\d{1,2}\/\d{4}\s+\d{1,2}:\d{2}\s+|$)/g;
  const rows: WeightVitalsRawMeasurement[] = [];
  let match: RegExpExecArray | null;

  while ((match = rowPattern.exec(content)) !== null) {
    const parsed = parseWeightVitalsValue(section, collapseWhitespace(match[2]));
    if (!parsed) continue;

    rows.push({
      ...resident,
      section,
      measurementDate: collapseWhitespace(match[1]),
      valueText: parsed.valueText,
      warningText: parsed.warningText,
      dateRange,
      rowIndex: startIndex + rows.length + 1,
    });
  }

  return rows;
}

function parseWeightVitalsValue(
  section: WeightVitalsSection,
  text: string
): { valueText: string; warningText: string } | undefined {
  const valuePattern = weightVitalsCorePattern(section);
  const match = valuePattern.exec(text);
  if (!match) return undefined;

  const split = splitParentheticalAndWarning(match[2]);
  const valueText = `${collapseWhitespace(match[1])}${split.detail ? ` (${split.detail})` : ''}`;

  return {
    valueText,
    warningText: split.warningText,
  };
}

function weightVitalsCorePattern(section: WeightVitalsSection): RegExp {
  switch (section) {
    case 'Blood Pressure':
      return /^((?:\d+(?:\.\d+)?)\/(?:\d+(?:\.\d+)?)\s*mmHg)\s*([^]*)$/i;
    case 'O2 sats':
      return /^(\d+(?:\.\d+)?%)\s*([^]*)$/i;
    case 'Pulse':
      return /^(\d+(?:\.\d+)?\s*bpm)\s*([^]*)$/i;
    case 'Respiration':
      return /^(\d+(?:\.\d+)?\s*br\/min)\s*([^]*)$/i;
    case 'Temperature':
      return /^(\d+(?:\.\d+)?\s*(?:°)?F)\s*([^]*)$/i;
    case 'Weight':
      return /^(\d+(?:\.\d+)?\s*Lbs?)\s*([^]*)$/i;
    default:
      return /^$/;
  }
}

function expandWeightsVitalsRawRow(row: WeightVitalsRawMeasurement): WeightVitalsMeasurementRow[] {
  switch (row.section) {
    case 'Blood Pressure':
      return expandBloodPressureRow(row);
    case 'O2 sats':
      return expandSimpleWeightsVitalsRow(row, /^(\d+(?:\.\d+)?)%\s*(.*)$/i, 'O2 saturation', '%', O2_SAT_DATA_POINT_ID);
    case 'Pulse':
      return expandSimpleWeightsVitalsRow(row, /^(\d+(?:\.\d+)?)\s*bpm\s*(.*)$/i, 'Pulse', 'bpm', VITAL_PULSE_DATA_POINT_ID);
    case 'Respiration':
      return expandSimpleWeightsVitalsRow(row, /^(\d+(?:\.\d+)?)\s*br\/min\s*(.*)$/i, 'Respiration', 'br/min', VITAL_RESPIRATIONS_DATA_POINT_ID);
    case 'Temperature':
      return expandSimpleWeightsVitalsRow(row, /^(\d+(?:\.\d+)?)\s*(?:°)?F\s*(.*)$/i, 'Temperature', 'F', VITAL_TEMPERATURE_DATA_POINT_ID);
    case 'Weight':
      return expandWeightRow(row);
    default:
      return [];
  }
}

function expandBloodPressureRow(row: WeightVitalsRawMeasurement): WeightVitalsMeasurementRow[] {
  const match = /^(\d+(?:\.\d+)?)\/(\d+(?:\.\d+)?)\s*mmHg\s*(.*)$/i.exec(row.valueText);
  if (!match) return [];

  const detail = parseParentheticalDetail(match[3]);

  return [
    buildWeightsVitalsMeasurement(row, 'Blood pressure systolic', match[1], match[1], 'mmHg', detail, VITAL_BP_SYSTOLIC_DATA_POINT_ID),
    buildWeightsVitalsMeasurement(row, 'Blood pressure diastolic', match[2], match[2], 'mmHg', detail, VITAL_BP_DIASTOLIC_DATA_POINT_ID),
  ];
}

function expandSimpleWeightsVitalsRow(
  row: WeightVitalsRawMeasurement,
  pattern: RegExp,
  measurementLabel: string,
  unit: string,
  dataPointId: WeightVitalsDataPointId
): WeightVitalsMeasurementRow[] {
  const match = pattern.exec(row.valueText);
  if (!match) return [];

  return [buildWeightsVitalsMeasurement(row, measurementLabel, match[1], match[1], unit, parseParentheticalDetail(match[2]), dataPointId)];
}

function expandWeightRow(row: WeightVitalsRawMeasurement): WeightVitalsMeasurementRow[] {
  const match = /^(\d+(?:\.\d+)?)\s*Lbs?\s*(.*)$/i.exec(row.valueText);
  if (!match) return [];

  const weightRow = buildWeightsVitalsMeasurement(row, 'Weight', match[1], match[1], 'lb', parseParentheticalDetail(match[2]), NUTRITION_WEIGHT_DATA_POINT_ID);
  const comparison = parseWeightComparison(row.warningText);
  if (!comparison.changePercent || Number(comparison.changePercent) > -5) return [weightRow];

  return [
    weightRow,
    {
      ...weightRow,
      measurementLabel: 'Significant weight-loss signal',
      sourceValue: comparison.changePercent,
      numericValue: comparison.changePercent,
      unit: '%',
      dataPointId: SIGNIFICANT_WEIGHT_LOSS_DATA_POINT_ID,
    },
  ];
}

function buildWeightsVitalsMeasurement(
  row: WeightVitalsRawMeasurement,
  measurementLabel: string,
  sourceValue: string,
  numericValue: string,
  unit: string,
  detail: string,
  dataPointId: WeightVitalsDataPointId
): WeightVitalsMeasurementRow {
  return {
    ...row,
    measurementLabel,
    sourceValue,
    numericValue,
    unit,
    detail,
    dataPointId,
  };
}

function buildWeightVitalsNeutralRows(row: WeightVitalsMeasurementRow): NeutralRow[] {
  const sourceRowRef = buildWeightsVitalsSourceRowId(row);
  const value = buildWeightsVitalsObservationValue(row);
  const observations = [
    buildCanonicalObservation({
      dataPointId: row.dataPointId,
      residentName: row.residentName,
      residentKey: row.residentKey,
      sourceRowRef,
      sourceReport: WEIGHT_VITALS_SOURCE_REPORT,
      sourceField: row.measurementLabel,
      parserType: 'pdf-table',
      cadence: 'weekly',
      sourceDate: normalizeDate(row.measurementDate),
      section: WEIGHT_VITALS_SOURCE_SECTION,
      value,
      confidence: 'source-reported',
    }),
  ];

  return [{
    dataPointId: row.dataPointId,
    domain: dataPointById[row.dataPointId].domain,
    subtype: subtypeForWeightVitals(row),
    resident: row.residentName,
    residentKey: row.residentKey || undefined,
    eventDate: normalizeDate(row.measurementDate) || undefined,
    location: row.residentLocation || undefined,
    summary: buildWeightsVitalsSummary(row),
    fields: stripEmptyFields({
      sourceKind: 'weight-vitals',
      measurementType: row.section,
      measurementLabel: row.measurementLabel,
      measurementDate: row.measurementDate,
      sourceValue: row.sourceValue,
      numericValue: row.numericValue,
      unit: row.unit,
      sourceRawValue: row.valueText,
      sourceWarning: row.warningText,
      detail: row.detail,
      residentLocation: row.residentLocation,
      residentHeight: row.height,
      residentDoa: row.doa,
      dateRange: row.dateRange,
      comparisonDate: parseWeightComparison(row.warningText).comparisonDate,
      comparisonWeight: parseWeightComparison(row.warningText).comparisonWeight,
      comparisonPercent: parseWeightComparison(row.warningText).changePercent,
      comparisonPounds: parseWeightComparison(row.warningText).changePounds,
    }),
    sourceRowRef,
    observations,
  }];
}

function buildCanonicalObservation(input: CanonicalObservationInput): CanonicalParsedObservation {
  const source: CanonicalParsedObservation['source'] = {
    report: input.sourceReport,
    sourceField: input.sourceField,
    parserType: input.parserType,
    cadence: input.cadence,
    rowId: input.sourceRowRef,
  };
  if (input.section) source.section = input.section;
  if (input.sourceDate) source.effectiveDate = input.sourceDate;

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
    aliases.some((alias) => normalizedCells.some((cell) => cell.includes(normalizeHeader(alias))))
  );
}

function readNutritionAlias(row: Record<string, string>, aliases: readonly string[]): string {
  const exact = readAlias(row, aliases);
  if (exact) return exact;

  const normalizedAliases = aliases.map(normalizeHeader);
  const key = Object.keys(row).find((candidate) =>
    normalizedAliases.some((alias) => normalizeHeader(candidate).includes(alias))
  );
  return key ? collapseWhitespace(row[key]) : '';
}

function getNutritionMealIntake(row: Record<string, string>): NutritionMealIntake {
  const valuesByWeek: Record<string, string> = {};
  const rawValues = Object.keys(row)
    .filter(isNutritionMealIntakeColumn)
    .map((key) => {
      const value = collapseWhitespace(row[key]);
      const week = getFirstRegex(key, /(\d{1,2}\/\d{1,2}\/\d{4})/) || key;
      if (value) valuesByWeek[week] = value;
      return value;
    });
  const numericValues = rawValues
    .filter(Boolean)
    .map((value) => Number(String(value).replace('%', '')))
    .filter((value) => !Number.isNaN(value));

  return {
    rawValues,
    numericValues,
    hasMissingOrDashValues: rawValues.some((value) => !collapseWhitespace(value) || /^[-—]+$/.test(collapseWhitespace(value))),
    valuesByWeek,
  };
}

function hasNutritionDetailValues(row: Record<string, string>): boolean {
  const decreasedIntakeDate = readNutritionAlias(row, NUTRITION_COLUMNS.decreasedIntakeDate);
  const tubeFeedingFlag = readNutritionAlias(row, NUTRITION_COLUMNS.tubeFeedingFlag);
  const weightChange = readNutritionAlias(row, NUTRITION_COLUMNS.weightChange);
  const hasMealValue = getNutritionMealIntake(row).rawValues.some((value) => Boolean(collapseWhitespace(value)));

  return [decreasedIntakeDate, tubeFeedingFlag, weightChange].some((value) => Boolean(collapseWhitespace(value))) || hasMealValue;
}

function mergeNutritionResidentDetailRows(
  residentRow: Record<string, string>,
  detailRow: Record<string, string>,
  detailResidentValue: string
): Record<string, string> {
  const residentValue = readNutritionAlias(residentRow, ['Resident Name', 'Resident', 'Name']);
  return {
    ...detailRow,
    'Resident Name': residentValue,
    Resident: residentValue,
    Room: detailResidentValue,
  };
}

function isNutritionMealIntakeColumn(key: string): boolean {
  const normalized = normalizeHeader(key);
  return normalized.includes('avg meal intake') ||
    normalized.includes('average meal intake') ||
    normalized.includes('meal intake percent') ||
    normalized.includes('meal intake pct') ||
    normalized === 'meal intake';
}

function classifyNutritionFindingType(input: NutritionClassificationInput): string {
  const weightChange = Number(input.weightChange);
  const hasSignificantWeightLoss = !Number.isNaN(weightChange) && weightChange <= -5;
  const hasModerateWeightLoss = !Number.isNaN(weightChange) && weightChange <= -2;
  const hasDecreasedIntake = hasActiveSourceValue(input.decreasedIntakeDate);
  const hasTubeFeeding = hasActiveSourceValue(input.tubeFeedingFlag);
  const hasLowIntake = input.mealIntake.numericValues.some((value) => value < 75);
  const latestIntake = input.mealIntake.numericValues[input.mealIntake.numericValues.length - 1];
  const firstIntake = input.mealIntake.numericValues[0];
  const hasDecliningIntake = input.mealIntake.numericValues.length >= 2 &&
    latestIntake < firstIntake &&
    latestIntake < 75;

  if (hasSignificantWeightLoss) return 'WeightChangeSignal';
  if (hasTubeFeeding) return 'TubeFeedingNutritionObservation';
  if (hasDecreasedIntake || hasLowIntake || hasDecliningIntake || hasModerateWeightLoss) return 'NutritionRiskObservation';
  if (input.mealIntake.hasMissingOrDashValues && input.mealIntake.numericValues.length === 0) return 'NutritionSourceDataQualityWarning';
  return 'NutritionStableContext';
}

function buildNutritionObservationValue(row: NutritionReportRow, findingType: string): Record<string, unknown> {
  const value: Record<string, unknown> = {
    status: normalizeRiskLevel(row.riskLevel),
    printedRiskLevel: row.riskLevel,
    findingBucket: findingType,
  };
  if (row.decreasedIntakeDate) value.decreasedIntakeDate = row.decreasedIntakeDate;
  if (row.tubeFeedingFlag) value.tubeFeedingFlag = row.tubeFeedingFlag;
  if (row.weightChange) value.weightChangeLbs = row.weightChange;
  if (Object.keys(row.mealIntake.valuesByWeek).length > 0) value.averageMealIntakePercentByWeek = row.mealIntake.valuesByWeek;
  if (row.weekEndingDate) value.weekEndingDate = row.weekEndingDate;
  return value;
}

function buildNutritionSourceSummary(findingType: string, input: NutritionClassificationInput): string {
  const parts: string[] = [];
  const weeklyValues = input.mealIntake.rawValues.map(collapseWhitespace).filter(Boolean);

  if (findingType === 'NutritionStableContext') parts.push('Stable low-risk row');
  if (hasActiveSourceValue(input.decreasedIntakeDate)) parts.push(`Decreased intake ${input.decreasedIntakeDate}`);
  if (input.mealIntake.hasMissingOrDashValues && input.mealIntake.numericValues.length === 0) {
    parts.push('Meal-intake columns contain dash values');
  } else if (weeklyValues.length > 0) {
    parts.push(`weekly meal intake ${weeklyValues.join(', ')}`);
  }
  if (hasActiveSourceValue(input.tubeFeedingFlag)) parts.push(`TF is ${input.tubeFeedingFlag}`);
  if (hasActiveSourceValue(input.weightChange)) parts.push(`weight change ${input.weightChange} lb`);

  return `${parts.length > 0 ? parts.join('; ') : 'Nutrition report row'}.`;
}

function buildWeightsVitalsObservationValue(row: WeightVitalsMeasurementRow): Record<string, unknown> {
  const comparison = parseWeightComparison(row.warningText);
  const value: Record<string, unknown> = {
    measurementType: row.section,
    measurementLabel: row.measurementLabel,
    sourceValue: row.sourceValue,
    numericValue: Number(row.numericValue),
    unit: row.unit,
    rawValue: row.valueText,
  };
  if (row.detail) value.detail = row.detail;
  if (row.warningText) value.sourceWarning = row.warningText;
  if (row.dateRange) value.dateRange = row.dateRange;
  if (comparison.changePercent) {
    value.comparison = {
      date: comparison.comparisonDate,
      weight: comparison.comparisonWeight,
      changePercent: comparison.changePercent,
      changePounds: comparison.changePounds,
    };
  }
  return value;
}

function buildWeightsVitalsSummary(row: WeightVitalsMeasurementRow): string {
  const parts = [
    `Weight/Vitals for ${row.residentName} on ${row.measurementDate}`,
    `${row.measurementLabel}: ${row.sourceValue}${row.unit ? ` ${row.unit}` : ''}`,
    row.dataPointId.indexOf('blood_pressure') !== -1 ? `BP: ${row.valueText}` : '',
    row.detail ? `Detail: ${row.detail}` : '',
    row.warningText ? `Source note: ${row.warningText}` : '',
  ];
  return parts.filter(Boolean).join('; ');
}

function buildWeightsVitalsSourceRowId(row: WeightVitalsMeasurementRow): string {
  return [
    'WV',
    slug(row.residentKey || row.residentName),
    slug(row.measurementDate),
    slug(row.dataPointId),
    String(row.rowIndex).padStart(4, '0'),
  ].join('-').toUpperCase();
}

function parseWeightComparison(value: string): {
  comparisonDate: string;
  comparisonWeight: string;
  changePercent: string;
  changePounds: string;
} {
  const match = /Comparison Weight\s+(\d{1,2}\/\d{1,2}\/\d{4}),\s*([\d.]+)\s*lbs,\s*(-?[\d.]+)%,\s*(-?[\d.]+)\s*lbs/i.exec(value);
  if (!match) {
    const percent = getFirstRegex(value, /(-?[\d.]+)%\s+change from last weight/i);
    return { comparisonDate: '', comparisonWeight: '', changePercent: percent, changePounds: '' };
  }
  return {
    comparisonDate: match[1],
    comparisonWeight: match[2],
    changePercent: match[3],
    changePounds: match[4],
  };
}

function cleanWeightsVitalsBlock(value: string): string {
  return collapseWhitespace(value
    .replace(/Only vitals with data are displayed/g, ' ')
    .replace(/Page\s+\d+\s+of\s+\d+/g, ' ')
    .replace(/Facility #:[^]*?Date Value Warnings Struck Out Information/g, ' '));
}

function parseParentheticalDetail(value: string | undefined): string {
  return splitParentheticalAndWarning(value || '').detail;
}

function splitParentheticalAndWarning(value: string): { detail: string; warningText: string } {
  const text = collapseWhitespace(value || '');
  if (!text.startsWith('(')) return { detail: '', warningText: text };

  let depth = 0;
  for (let index = 0; index < text.length; index += 1) {
    const char = text[index];
    if (char === '(') depth += 1;
    if (char === ')') {
      depth -= 1;
      if (depth === 0) {
        return {
          detail: collapseWhitespace(text.slice(1, index)),
          warningText: collapseWhitespace(text.slice(index + 1)),
        };
      }
    }
  }
  return {
    detail: collapseWhitespace(text.replace(/^\(|\)$/g, '')),
    warningText: '',
  };
}

function buildNutritionSummary(rows: NeutralRow[]): ParsedReportSummary {
  const metrics: ParsedReportMetric[] = [
    { key: 'rows', label: 'Parsed rows', value: rows.length },
    { key: 'nutrition-risk', label: 'Nutrition risk rows', value: rows.filter((row) => row.dataPointId === NUTRITION_AT_RISK_DATA_POINT_ID).length },
    { key: 'weight-vitals', label: 'Weight/vitals rows', value: rows.filter((row) => row.fields.sourceKind === 'weight-vitals').length },
  ];

  const byDataPoint = new Map<DataPointId, number>();
  rows.forEach((row) => byDataPoint.set(row.dataPointId, (byDataPoint.get(row.dataPointId) || 0) + 1));

  return {
    title: 'Nutrition / Weight & Vitals',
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

function subtypeForNutritionFindingType(findingType: string): string {
  switch (findingType) {
    case 'WeightChangeSignal':
      return 'weight-change-signal';
    case 'TubeFeedingNutritionObservation':
      return 'tube-feeding';
    case 'NutritionSourceDataQualityWarning':
      return 'source-data-quality';
    case 'NutritionStableContext':
      return 'stable-context';
    default:
      return 'nutrition-risk';
  }
}

function subtypeForWeightVitals(row: WeightVitalsMeasurementRow): string {
  if (row.dataPointId === SIGNIFICANT_WEIGHT_LOSS_DATA_POINT_ID) return 'significant-weight-loss';
  return slug(row.measurementLabel);
}

function isWeightsVitalsReport(text: string): boolean {
  return looksLikeWeightsVitalsText(normalizeHeader(text.slice(0, 8000)));
}

function looksLikeWeightsVitalsText(normalizedText: string): boolean {
  const hits = ['weights and vitals summary', 'effective date range', 'blood pressure summary', 'weight summary'].filter((anchor) =>
    normalizedText.includes(normalizeHeader(anchor))
  ).length;
  return hits >= 3;
}

function isSupportedWeightVitalsSection(section: string): section is WeightVitalsSection {
  return ['Blood Pressure', 'O2 sats', 'Pulse', 'Respiration', 'Temperature', 'Weight'].includes(section);
}

function parseResidentValue(value: string): ParsedResident {
  const raw = collapseWhitespace(value);
  const match = /^(.*?)\s*\(([^()]+)\)\s*$/.exec(raw);
  if (match) return { name: collapseWhitespace(match[1]), key: collapseWhitespace(match[2]) };
  return { name: raw, key: '' };
}

function parseHeaderValue(text: string, pattern: RegExp): string {
  return collapseWhitespace(getFirstRegex(text, pattern));
}

function getFirstRegex(value: string, pattern: RegExp): string {
  const match = pattern.exec(value);
  return collapseWhitespace(match?.[1] || '');
}

function hasActiveSourceValue(value: string): boolean {
  const normalized = normalizeHeader(value);
  return Boolean(normalized) && !['-', 'na', 'n a', 'none', 'no', 'false'].includes(normalized);
}

function normalizeRiskLevel(value: string): string {
  const normalized = normalizeHeader(value);
  if (normalized.includes('high')) return 'high';
  if (normalized.includes('medium')) return 'medium';
  return normalized || 'unknown';
}

function inferNutritionReportCode(text: string, riskLevel: string): string {
  const normalized = normalizeHeader(`${text.slice(0, 1200)} ${riskLevel}`);
  if (normalized.includes('high')) return 'HIGH';
  if (normalized.includes('medium') || normalized.includes(' med')) return 'MED';
  if (normalized.includes('low')) return 'LOW';
  return slug(riskLevel || 'all').toUpperCase();
}

function stripEmptyFields(fields: Record<string, string>): Record<string, string> {
  const result: Record<string, string> = {};
  Object.entries(fields).forEach(([key, value]) => {
    if (value) result[key] = value;
  });
  return result;
}
