/**
 * Infection Line List parser (domain: infection).
 *
 * Source: PCC "Infection (enterprise surveillance)" / McGeer-NHSN line list.
 * Presence-check only (per the facility mapping baseline): one review candidate
 * per surveilled infection. We lift resident / onset / site / organism /
 * antibiotic as printed and classify the site to a coarse, non-diagnostic
 * bucket. We never assert a diagnosis or infer clinical meaning.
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
import type { ParserType } from '../schema/DataPoint.js';

export const INFECTION_RECOGNITION: FamilyRecognition = {
  reportFamily: 'infection-line-list',
  filenameHints: ['infection', 'line list', 'linelist', 'surveillance'],
  columnAnchors: ['infection type', 'infection site', 'site type', 'source row id', 'organism', 'onset date', 'mcgeer', 'nhsn'],
  textAnchors: ['infection line list', 'surveillance line list', 'infection surveillance report', 'hai incidence rate', 'mcgeer', 'nhsn'],
};

const INFECTION_SURVEILLANCE_DATA_POINT_ID = 'infection.surveillance' satisfies DataPointId;
const ANTIBIOTIC_ACTIVE_DATA_POINT_ID = 'med.antibiotic.active' satisfies DataPointId;
const ISOLATION_PRECAUTIONS_DATA_POINT_ID = 'infection.isolation_precautions' satisfies DataPointId;
const INFECTION_SURVEILLANCE_DOMAIN = dataPointById[INFECTION_SURVEILLANCE_DATA_POINT_ID].domain;
const INFECTION_SOURCE_REPORT = 'Enterprise Infection';
const INFECTION_PDF_SOURCE_REPORT = 'Infection Surveillance';

type PdfSummaryMetrics = {
  totalInfection?: number;
  cai?: number;
  hai?: number;
  haiIncidenceRate?: number;
  numberOfMdro?: number;
  haiPointPrevalence?: number;
  reportDateRange?: string;
  reportStartDate?: string;
  reportEndDate?: string;
};

type PdfCategoryMetric = {
  category: string;
  total: number;
  hai: number;
  haiIncidenceRate: number;
};

type PdfInfectionRow = {
  resident: string;
  residentKey: string;
  location: string;
  onsetDate: string;
  category: string;
  categoryHaiIncidenceRate?: number;
  infection: string;
  symptoms: string;
  status: string;
  pharmacyOrder: string;
  antibiotic: string;
  prescriber: string;
  comments: string;
  sourceRowRef: string;
};

const COLUMNS: ColumnAliasMap = {
  sourceRowRef: ['Source Row ID', 'Source Row Ref', 'Source Row Reference', 'Source Row', 'Row ID', 'Candidate ID'],
  facility: ['Facility Name', 'Building Name'],
  caseNo: ['Case No.', 'Case No', 'Case Number'],
  etiology: ['Etiology'],
  resident: ['Resident Name', 'Resident', 'Name', 'Patient Name'],
  residentKey: ['Resident #', 'Resident Number', 'Resident ID', 'Resident Key', 'MR#', 'MRN', 'Medical Record #', 'Medical Record Number'],
  location: ['Room #', 'Room', 'RM', 'Unit/Room', 'Unit', 'Location'],
  unit: ['Unit'],
  room: ['Room #', 'Room', 'RM'],
  onsetDate: ['Onset Date', 'Onset Dt', 'Date of Onset', 'Onset', 'Infection Date', 'Date Identified', 'Event Date'],
  site: ['Infection Site', 'Subcategory of Infection', 'Infection', 'Infection Name', 'Site', 'Site / Type', 'Type', 'Category', 'Infection Type'],
  infectionType: ['Infection Type'],
  infection: ['Infection', 'Infection Name'],
  subcategory: ['Subcategory of Infection'],
  infectionSite: ['Infection Site'],
  organism: ['Organism', 'Pathogen', 'Culture Result', 'Organism/Culture', 'Culture / Organism'],
  antibiotic: ['Antibiotic', 'Antibiotic Ordered', 'Treatment', 'Antimicrobial', 'Current Prescription', 'Current Antibiotic', 'Prescription', 'Medication'],
  diagnosticOrder: ['Diagnostic Order'],
  diagnosticResult: ['Diagnostic Result'],
  culture: ['Culture/Lab Follow-up', 'Culture Follow-up', 'Lab Follow-up', 'Lab Result'],
  isolationRequired: ['Isolation Required', 'Isolation Required?', 'Isolation Required Y/N'],
  isolationPrecaution: ['Isolation Precaution', 'Isolation Precautions', 'Precautions', 'Isolation'],
  isolationStartDate: ['Isolation Start Date'],
  expectedEndDate: ['Expected End Date'],
  isolationEndDate: ['Isolation End Date'],
  isolationComments: ['Additional Isolation Comments', 'Isolation Comments'],
  catheter: ['Catheter Present', 'Foley', 'Device', 'Urinary Catheter', 'Indwelling Catheter'],
  criteria: ['Criteria', 'Criteria Met', 'Surveillance Criteria', 'McGeer', 'NHSN Criteria'],
  status: ['Status', 'Active', 'Resolved'],
  notes: ['Notes', 'Source Notes', 'Comments', 'Comment', 'Signs and Symptoms', 'Closed Reason'],
  symptoms: ['Signs and Symptoms'],
  closedReason: ['Closed Reason'],
  maintenanceNotes: ['Maintenance Notes', 'Building Notes', 'Facility Notes', 'Follow-up Notes'],
  flagged: ['Flagged', 'Review Flag', 'Needs Review'],
};

/** Coarse, non-diagnostic site buckets keyed by substring signals. */
const SITE_BUCKETS: ReadonlyArray<{ key: string; signals: readonly string[] }> = [
  { key: 'uti', signals: ['uti', 'urinary', 'bladder', 'catheter-associated urinary', 'cauti'] },
  { key: 'device-catheter', signals: ['catheter', 'foley'] },
  { key: 'respiratory', signals: ['respiratory', 'pneumonia', 'lrti', 'uri', 'influenza', 'covid', 'bronchitis'] },
  { key: 'skin-soft-tissue', signals: ['skin', 'soft tissue', 'cellulitis', 'wound', 'ssti', 'leg', 'arm', 'forearm', 'foot', 'toe', 'heel', 'sacrum', 'buttock'] },
  { key: 'gastrointestinal', signals: ['gi', 'gastro', 'c. diff', 'c diff', 'cdiff', 'clostridi', 'norovirus', 'diarrhea'] },
  { key: 'bloodstream', signals: ['bloodstream', 'bacteremia', 'sepsis', 'clabsi'] },
  { key: 'eye-ent', signals: ['conjunctivitis', 'eye', 'ear', 'sinusitis'] },
];

const PDF_INFECTION_CATEGORIES = [
  'Blood/Systemic',
  'Bone & Joint',
  'Cardiovascular',
  'Ear Nose, Mouth & Throat',
  'Eye',
  'Gastrointestinal',
  'Genital',
  'MDRO',
  'Neurologic',
  'Other',
  'Parasitic',
  'Respiratory',
  'Skin & Soft Tissue',
  'Urinary Tract/Kidney',
] as const;

/**
 * Source values printed in the Infection column by the PCC report shapes we
 * have verified. The PDF text stream does not retain x coordinates, so a
 * wrapped Infection value and the adjacent Signs & Symptoms value otherwise
 * become one undifferentiated sequence of lines. Matching the complete source
 * value gives us a deterministic cell boundary; the fallback below remains
 * for older/unknown exports.
 */
const PDF_INFECTION_VALUES = [
  'Bronchitis',
  'Candidiasis',
  'Cellulitis',
  'Covid 19',
  'Influenza A',
  'Lower Respiratory Tract Infection',
  'Multidrug Resistant Pseudomonas aeruginosa',
  'Osteomyelitis',
  'Pneumonia',
  'Sepsis, unspecified',
  'Unknown',
  'Urinary Tract Infection',
  'Wound Infection',
] as const;

const ANTIBIOTIC_SIGNALS = [
  'amoxicillin',
  'ampicillin',
  'azithromycin',
  'bacitracin',
  'bactrim',
  'cefazolin',
  'cefepime',
  'cefdinir',
  'cefixime',
  'ceftriaxone',
  'cephalexin',
  'ciprofloxacin',
  'clindamycin',
  'doxycycline',
  'ertapenem',
  'erythromycin',
  'gentamicin',
  'levofloxacin',
  'linezolid',
  'macrobid',
  'metronidazole',
  'nitrofurantoin',
  'piperacillin',
  'sulfamethoxazole',
  'tobramycin',
  'trimethoprim',
  'vancomycin',
] as const;

type IsolationPrecautionBucket = {
  key: string;
  label: string;
  signals: readonly string[];
  countsAsRequiredFallback: boolean;
};

const ISOLATION_PRECAUTION_BUCKETS: ReadonlyArray<IsolationPrecautionBucket> = [
  { key: 'airborne', label: 'Airborne', signals: ['airborne'], countsAsRequiredFallback: true },
  { key: 'droplet', label: 'Droplet', signals: ['droplet'], countsAsRequiredFallback: true },
  {
    key: 'contact-enteric',
    label: 'Contact / Enteric',
    signals: ['contact enteric', 'enteric contact', 'enteric', 'c diff', 'c difficile', 'cdiff', 'clostridioides', 'clostridium'],
    countsAsRequiredFallback: true,
  },
  { key: 'contact', label: 'Contact', signals: ['contact'], countsAsRequiredFallback: true },
  { key: 'enhanced-barrier', label: 'Enhanced Barrier', signals: ['enhanced barrier', 'ebp'], countsAsRequiredFallback: true },
  { key: 'protective', label: 'Protective', signals: ['protective', 'neutropenic'], countsAsRequiredFallback: true },
  { key: 'standard-universal', label: 'Standard / Universal', signals: ['standard', 'universal'], countsAsRequiredFallback: false },
];

/** True when the given CSV text / filename looks like an infection line list. */
export function recognizesInfection(text: string, options: ParseOptions = {}): boolean {
  const fileName = normalizeHeader(options.fileName || '');
  if (INFECTION_RECOGNITION.filenameHints.some((hint) => fileName.includes(normalizeHeader(hint)))) {
    return true;
  }

  const normalizedText = normalizeHeader(text.slice(0, 4000));
  if (INFECTION_RECOGNITION.textAnchors.some((anchor) => normalizedText.includes(normalizeHeader(anchor)))) {
    return true;
  }

  const { header } = parseCsv(text);
  const normalizedHeaders = header.map(normalizeHeader);
  return INFECTION_RECOGNITION.columnAnchors.some((anchor) =>
    normalizedHeaders.some((column) => column.includes(normalizeHeader(anchor)))
  );
}

/** Parse an infection line list (CSV text) into neutral review candidates. */
export function parseInfectionLineList(text: string, options: ParseOptions = {}): ParsedReport {
  if (isInfectionSurveillancePdfText(text)) {
    return parseInfectionSurveillancePdf(text);
  }

  const { header, rows } = parseCsv(text);
  const warnings: ParseWarning[] = [];

  const residentAliases = COLUMNS.resident.map(normalizeHeader);
  const hasResidentColumn = header.some((column) => residentAliases.includes(normalizeHeader(column)));
  const caseNoAliases = COLUMNS.caseNo.map(normalizeHeader);
  const facilityAliases = COLUMNS.facility.map(normalizeHeader);
  const isEnterpriseSource = header.some((column) => caseNoAliases.includes(normalizeHeader(column)))
    && header.some((column) => facilityAliases.includes(normalizeHeader(column)));
  if (!hasResidentColumn) {
    // Soft warning only — some exports label the resident column oddly; we
    // still try, and drop rows that end up without a resident.
    warnings.push({
      code: 'infection.resident-column-unrecognized',
      message: 'No recognized resident-name column; rows without a resident were skipped.',
    });
  }

  const neutralRows: NeutralRow[] = [];

  rows.forEach((row, index) => {
    const resident = readAlias(row, COLUMNS.resident);
    if (!resident) {
      return;
    }

    const rawSite = readAlias(row, COLUMNS.site);
    const organism = readAlias(row, COLUMNS.organism);
    const antibiotic = readAlias(row, COLUMNS.antibiotic);
    const culture = readAlias(row, COLUMNS.culture);
    const isolationRequired = readAlias(row, COLUMNS.isolationRequired);
    const isolationPrecaution = readAlias(row, COLUMNS.isolationPrecaution);
    const isolationPrecautionTypes = classifyIsolationPrecautions(isolationPrecaution);
    const catheter = readAlias(row, COLUMNS.catheter);
    const criteria = readAlias(row, COLUMNS.criteria);
    const status = readAlias(row, COLUMNS.status);
    const notes = readAlias(row, COLUMNS.notes);
    const maintenanceNotes = readAlias(row, COLUMNS.maintenanceNotes);
    const flagged = readAlias(row, COLUMNS.flagged);
    const rawOnset = readAlias(row, COLUMNS.onsetDate);
    const onsetDate = normalizeDate(rawOnset);
    const residentKey = readAlias(row, COLUMNS.residentKey);
    const location = readAlias(row, COLUMNS.location);
    const caseNo = readAlias(row, COLUMNS.caseNo);
    const printedSourceRowRef = readAlias(row, COLUMNS.sourceRowRef) || (isEnterpriseSource ? caseNo : '');
    const sourceFile = isEnterpriseSource ? collapseWhitespace(options.fileName || '') : '';

    const siteBucket = classifySite(rawSite);
    const sourceRowRef = printedSourceRowRef
      ? collapseWhitespace(printedSourceRowRef)
      : residentKey
      ? `INF-${slug(residentKey)}-${index + 1}`
      : `INF-${index + 1}`;

    const fields: Record<string, string> = {};
    if (isEnterpriseSource) {
      preservePrintedField(fields, 'facility', readAlias(row, COLUMNS.facility));
      preservePrintedField(fields, 'caseNo', caseNo);
      preservePrintedField(fields, 'etiology', readAlias(row, COLUMNS.etiology));
      preservePrintedField(fields, 'unit', readAlias(row, COLUMNS.unit));
      preservePrintedField(fields, 'room', readAlias(row, COLUMNS.room));
      preservePrintedField(fields, 'infectionType', readAlias(row, COLUMNS.infectionType));
      preservePrintedField(fields, 'infection', readAlias(row, COLUMNS.infection));
      preservePrintedField(fields, 'subcategory', readAlias(row, COLUMNS.subcategory));
      preservePrintedField(fields, 'infectionSite', readAlias(row, COLUMNS.infectionSite));
      preservePrintedField(fields, 'diagnosticOrder', readAlias(row, COLUMNS.diagnosticOrder));
      preservePrintedField(fields, 'diagnosticResult', readAlias(row, COLUMNS.diagnosticResult));
      preservePrintedField(fields, 'symptoms', readAlias(row, COLUMNS.symptoms));
      preservePrintedField(fields, 'closedReason', readAlias(row, COLUMNS.closedReason));
      preservePrintedField(fields, 'isolationStartDate', readAlias(row, COLUMNS.isolationStartDate));
      preservePrintedField(fields, 'expectedEndDate', readAlias(row, COLUMNS.expectedEndDate));
      preservePrintedField(fields, 'isolationEndDate', readAlias(row, COLUMNS.isolationEndDate));
      preservePrintedField(fields, 'isolationComments', readAlias(row, COLUMNS.isolationComments));
    }
    if (rawSite) fields.site = collapseWhitespace(rawSite);
    if (organism) fields.organism = collapseWhitespace(organism);
    if (antibiotic) fields.antibiotic = collapseWhitespace(antibiotic);
    if (culture) fields.culture = collapseWhitespace(culture);
    if (isolationRequired) fields.isolationRequired = collapseWhitespace(isolationRequired);
    if (isolationPrecaution) fields.isolationPrecaution = collapseWhitespace(isolationPrecaution);
    if (isolationPrecautionTypes.length) fields.isolationPrecautionType = isolationPrecautionTypes.map((bucket) => bucket.label).join(' / ');
    else if (hasMeaningfulValue(isolationPrecaution)) fields.isolationPrecautionType = 'Other / unrecognized';
    if (catheter) fields.catheter = collapseWhitespace(catheter);
    if (criteria) fields.criteria = collapseWhitespace(criteria);
    if (status) fields.status = collapseWhitespace(status);
    if (notes) fields.notes = collapseWhitespace(notes);
    if (maintenanceNotes) fields.maintenanceNotes = collapseWhitespace(maintenanceNotes);
    if (flagged) fields.flagged = collapseWhitespace(flagged);

    const observations = buildInfectionObservations({
      sourceRowRef,
      resident,
      residentKey,
      onsetDate,
      rawSite,
      siteBucket,
      organism,
      antibiotic,
      culture,
      isolationRequired,
      isolationPrecaution,
      isolationPrecautionTypes,
      catheter,
      criteria,
      status,
      notes,
      pharmacyOrder: '',
      sourceReport: INFECTION_SOURCE_REPORT,
      sourceFile,
      parserType: 'csv',
      confidence: 'HighTypedCell',
    });

    neutralRows.push({
      dataPointId: INFECTION_SURVEILLANCE_DATA_POINT_ID,
      domain: INFECTION_SURVEILLANCE_DOMAIN,
      subtype: siteBucket,
      resident,
      residentKey: residentKey || undefined,
      eventDate: onsetDate || undefined,
      location: location || undefined,
      summary: buildSummary(resident, rawSite, organism, onsetDate),
      fields,
      sourceRowRef,
      observations,
    });
  });

  addUnrecognizedIsolationPrecautionWarning(neutralRows, warnings);

  return {
    family: 'infection-line-list',
    domain: INFECTION_SURVEILLANCE_DOMAIN,
    rowCount: neutralRows.length,
    rows: neutralRows,
    observations: neutralRows.flatMap((row) => row.observations),
    warnings,
    summary: buildInfectionSummary(neutralRows),
  };
}

function parseInfectionSurveillancePdf(text: string): ParsedReport {
  const lines = getPdfTextLines(text);
  const reportMetrics = parsePdfSummaryMetrics(lines);
  const categoryMetrics = parsePdfCategoryMetrics(lines);
  const pdfRows = parsePdfInfectionRows(lines);
  const summaryBlockCount = countPdfSummaryBlocks(lines);
  const warnings: ParseWarning[] = [];

  if (pdfRows.length === 0) {
    warnings.push({
      code: 'infection.pdf-no-detail-rows',
      message: 'Infection Surveillance PDF was recognized, but no resident detail rows were parsed.',
    });
  }

  const neutralRows = pdfRows.map((row): NeutralRow => {
    const siteBucket = classifySite(row.category || row.infection);
    const fields: Record<string, string> = {};
    if (row.category) fields.category = row.category;
    if (row.categoryHaiIncidenceRate !== undefined) fields.categoryHaiIncidenceRate = formatMetricValue(row.categoryHaiIncidenceRate);
    if (row.infection) fields.site = collapseWhitespace(row.infection);
    if (row.symptoms) fields.symptoms = collapseWhitespace(row.symptoms);
    if (row.status) fields.status = collapseWhitespace(row.status);
    if (row.pharmacyOrder) fields.pharmacyOrder = collapseWhitespace(row.pharmacyOrder);
    if (row.antibiotic) fields.antibiotic = collapseWhitespace(row.antibiotic);
    if (row.prescriber) fields.prescriber = collapseWhitespace(row.prescriber);
    if (row.comments) fields.notes = collapseWhitespace(row.comments);

    const observations = buildInfectionObservations({
      sourceRowRef: row.sourceRowRef,
      resident: row.resident,
      residentKey: row.residentKey,
      onsetDate: row.onsetDate,
      rawSite: row.infection || row.category,
      siteBucket,
      organism: '',
      antibiotic: row.antibiotic,
      culture: '',
      isolationRequired: '',
      isolationPrecaution: '',
      isolationPrecautionTypes: [],
      catheter: '',
      criteria: '',
      status: row.status,
      notes: row.comments || row.symptoms,
      pharmacyOrder: row.pharmacyOrder,
      sourceReport: INFECTION_PDF_SOURCE_REPORT,
      parserType: 'pdf-table',
      confidence: 'PdfText',
    });

    return {
      dataPointId: INFECTION_SURVEILLANCE_DATA_POINT_ID,
      domain: INFECTION_SURVEILLANCE_DOMAIN,
      subtype: siteBucket,
      resident: row.resident,
      residentKey: row.residentKey || undefined,
      eventDate: row.onsetDate || undefined,
      location: row.location || undefined,
      summary: buildSummary(row.resident, row.infection || row.category, '', row.onsetDate),
      fields,
      sourceRowRef: row.sourceRowRef,
      observations,
    };
  });

  addPdfReconciliationWarnings(reportMetrics, categoryMetrics, neutralRows.length, summaryBlockCount, warnings);

  return {
    family: 'infection-line-list',
    domain: INFECTION_SURVEILLANCE_DOMAIN,
    rowCount: neutralRows.length,
    rows: neutralRows,
    observations: neutralRows.flatMap((row) => row.observations),
    warnings,
    summary: buildInfectionSummary(neutralRows, reportMetrics, categoryMetrics),
  };
}

function buildInfectionSummary(
  rows: NeutralRow[],
  reportMetrics?: PdfSummaryMetrics,
  categoryMetrics: readonly PdfCategoryMetric[] = []
): ParsedReportSummary {
  const closed = rows.filter((row) => isClosedStatus(row.fields.status)).length;
  const open = rows.length - closed;
  const suspected = rows.filter((row) => hasStatusSignal(row.fields.status, ['suspected'])).length;
  const confirmed = rows.filter((row) => hasStatusSignal(row.fields.status, ['confirmed'])).length;
  const antibiotics = rows.filter((row) => hasMeaningfulValue(row.fields.antibiotic)).length;
  const isolationRequired = rows.filter(isIsolationRequired).length;
  const isolationPrecautionMetrics = countPrintedIsolationPrecautions(rows);
  const cultures = rows.filter((row) => hasMeaningfulValue(row.fields.culture) || hasMeaningfulValue(row.fields.organism)).length;
  const other = rows.filter((row) => row.subtype === 'other').length;
  const dateRange = reportMetrics?.reportDateRange || getDateRange(rows);

  const metrics: ParsedReportMetric[] = [
    { key: 'total', label: 'Total infections', value: reportMetrics?.totalInfection ?? rows.length },
    { key: 'open', label: 'Open / current', value: open, intent: open > 0 ? 'attention' : 'neutral' },
    { key: 'closed', label: 'Closed / resolved', value: closed },
    { key: 'dateRange', label: 'Date range', value: dateRange || 'Not printed' },
  ];

  if (reportMetrics?.cai !== undefined) metrics.push({ key: 'cai', label: 'CAI', value: reportMetrics.cai });
  if (reportMetrics?.hai !== undefined) metrics.push({ key: 'hai', label: 'HAI', value: reportMetrics.hai });
  if (reportMetrics?.haiIncidenceRate !== undefined) {
    metrics.push({
      key: 'haiIncidenceRate',
      label: 'HAI incidence rate',
      value: reportMetrics.haiIncidenceRate,
      intent: reportMetrics.haiIncidenceRate > 0 ? 'attention' : 'neutral',
    });
  }
  if (reportMetrics?.numberOfMdro !== undefined) metrics.push({ key: 'numberOfMdro', label: 'Number of MDRO', value: reportMetrics.numberOfMdro });
  if (reportMetrics?.haiPointPrevalence !== undefined) metrics.push({ key: 'haiPointPrevalence', label: 'HAI point prevalence %', value: reportMetrics.haiPointPrevalence });

  const categoryRateMetrics = categoryMetrics
    .filter((item) => item.total > 0 || item.hai > 0 || item.haiIncidenceRate > 0)
    .map((item) => ({
      key: `category:${slug(item.category)}:haiIncidenceRate`,
      label: `${item.category} HAI incidence`,
      value: item.haiIncidenceRate,
      intent: item.haiIncidenceRate > 0 ? 'attention' as const : 'neutral' as const,
    }));

  return {
    title: 'Infection Summary',
    metrics,
    sections: [
      {
        key: 'status',
        label: 'Status',
        metrics: [
          { key: 'confirmed', label: 'Confirmed', value: confirmed },
          { key: 'suspected', label: 'Suspected', value: suspected, intent: suspected > 0 ? 'attention' : 'neutral' },
        ],
      },
      {
        key: 'clinical-context',
        label: 'Clinical Context',
        metrics: [
          { key: 'antibiotics', label: 'Antibiotic present', value: antibiotics },
          { key: 'isolationRequired', label: 'Isolation required', value: isolationRequired },
          { key: 'cultures', label: 'Culture / organism', value: cultures },
        ],
      },
      ...(isolationPrecautionMetrics.length
        ? [{
            key: 'isolation-precautions',
            label: 'Isolation Precautions',
            metrics: isolationPrecautionMetrics,
          }]
        : []),
      ...(categoryRateMetrics.length
        ? [{
            key: 'hai-incidence-by-category',
            label: 'HAI Incidence By Category',
            metrics: categoryRateMetrics,
          }]
        : []),
      {
        key: 'site-buckets',
        label: 'Infection Buckets',
        metrics: [
          ...countBySubtype(rows),
          { key: 'other', label: 'Other / unknown', value: other, intent: other > 0 ? 'warning' : 'neutral' },
        ],
      },
    ],
  };
}

function isInfectionSurveillancePdfText(text: string): boolean {
  const normalized = normalizeHeader(text.slice(0, 8000));
  if (!normalized.includes('infection surveillance report')) {
    return false;
  }

  const hasSummaryBlock =
    normalized.includes('total infection') &&
    normalized.includes('cai') &&
    normalized.includes('hai incidence rate');
  const hasDetailTable =
    normalized.includes('unit room number') &&
    normalized.includes('onset') &&
    normalized.includes('signs symptoms') &&
    normalized.includes('pharmacy order order name order date');

  return hasSummaryBlock || hasDetailTable;
}

function countPdfSummaryBlocks(lines: readonly string[]): number {
  return lines.filter((line) => normalizeHeader(line).startsWith('hai point prevalence')).length;
}

function addPdfReconciliationWarnings(
  reportMetrics: PdfSummaryMetrics,
  categoryMetrics: readonly PdfCategoryMetric[],
  detailRowCount: number,
  summaryBlockCount: number,
  warnings: ParseWarning[]
): void {
  const totalInfection = reportMetrics.totalInfection;
  if (totalInfection === undefined || summaryBlockCount !== 1) {
    return;
  }

  if (totalInfection !== detailRowCount) {
    warnings.push({
      code: 'infection.pdf-count-mismatch',
      message: `Infection Surveillance PDF summary reports ${totalInfection} infection(s), but ${detailRowCount} resident detail row(s) were parsed; the PDF layout may have changed. Verify against the source before relying on these numbers.`,
    });
  }

  if (categoryMetrics.length) {
    const categoryTotal = categoryMetrics.reduce((sum, metric) => sum + metric.total, 0);
    if (categoryTotal !== totalInfection) {
      warnings.push({
        code: 'infection.pdf-category-sum-mismatch',
        message: `Infection Surveillance PDF category totals add to ${categoryTotal}, but the summary reports ${totalInfection} infection(s); the PDF summary layout may have changed.`,
      });
    }
  }
}

function getPdfTextLines(text: string): string[] {
  return text
    .split(/\r?\n/)
    .map(collapseWhitespace)
    .filter(Boolean);
}

function parsePdfSummaryMetrics(lines: readonly string[]): PdfSummaryMetrics {
  const metrics: PdfSummaryMetrics = parsePdfReportDateRange(lines);
  const pointPrevalenceLabelIndex = lines.findIndex((line) =>
    normalizeHeader(line).startsWith('hai point prevalence')
  );

  if (pointPrevalenceLabelIndex === -1) {
    return metrics;
  }

  const values: number[] = [];
  for (let index = pointPrevalenceLabelIndex + 1; index < lines.length && values.length < 6; index += 1) {
    const parsed = parseMetricNumber(lines[index]);
    if (parsed !== undefined) {
      values.push(parsed);
    }
  }

  if (values[0] !== undefined) metrics.totalInfection = values[0];
  if (values[1] !== undefined) metrics.cai = values[1];
  if (values[2] !== undefined) metrics.hai = values[2];
  if (values[3] !== undefined) metrics.haiIncidenceRate = values[3];
  if (values[4] !== undefined) metrics.numberOfMdro = values[4];
  if (values[5] !== undefined) metrics.haiPointPrevalence = values[5];

  return metrics;
}

function parsePdfReportDateRange(lines: readonly string[]): PdfSummaryMetrics {
  const dateLine = lines.find((line) => (
    !/^as of\b/i.test(line) &&
    /^[A-Z][a-z]+\s+\d{1,2},\s+\d{4}(?:\s+-\s+[A-Z][a-z]+\s+\d{1,2},\s+\d{4})?$/.test(line)
  ));

  if (!dateLine) {
    return {};
  }

  const [startRaw, endRaw] = dateLine.split(/\s+-\s+/);
  const startDate = normalizeMonthDate(startRaw);
  const endDate = normalizeMonthDate(endRaw || startRaw);

  return {
    reportDateRange: startDate && endDate && startDate !== endDate ? `${startDate} to ${endDate}` : startDate,
    reportStartDate: startDate || undefined,
    reportEndDate: endDate || undefined,
  };
}

function parsePdfCategoryMetrics(lines: readonly string[]): PdfCategoryMetric[] {
  const metricsByCategory = new Map<string, PdfCategoryMetric>();

  for (let index = 0; index < lines.length; index += 1) {
    if (normalizeHeader(lines[index]) !== 'summary by infection category') {
      continue;
    }

    for (let cursor = index + 1; cursor < lines.length; cursor += 1) {
      const normalized = normalizeHeader(lines[cursor]);
      if (normalized === 'unit room number' || parsePdfDetailCategoryHeader(lines[cursor]) || isPdfResidentLine(lines[cursor])) {
        break;
      }

      if (isPdfCategorySummaryNoiseLine(lines[cursor])) {
        continue;
      }

      const category = getKnownPdfCategory(lines[cursor]);
      if (!category) {
        continue;
      }

      const values = readPdfCategoryMetricValues(lines, cursor + 1);
      if (!values) {
        continue;
      }

      // PCC repeats the Summary By Infection Category heading when the table
      // continues on another page. A scan beginning at the first heading can
      // already cross that page break, so the later heading must not count the
      // same printed category a second time.
      metricsByCategory.set(category, {
        category,
        total: values.total,
        hai: values.hai,
        haiIncidenceRate: values.haiIncidenceRate,
      });
      cursor = values.nextIndex - 1;
    }
  }

  return Array.from(metricsByCategory.values());
}

function readPdfCategoryMetricValues(
  lines: readonly string[],
  startIndex: number
): { total: number; hai: number; haiIncidenceRate: number; nextIndex: number } | undefined {
  const values: number[] = [];
  let cursor = startIndex;

  for (; cursor < lines.length && values.length < 3; cursor += 1) {
    const normalized = normalizeHeader(lines[cursor]);
    if (
      normalized === 'unit room number' ||
      parsePdfDetailCategoryHeader(lines[cursor]) ||
      isPdfResidentLine(lines[cursor]) ||
      getKnownPdfCategory(lines[cursor])
    ) {
      break;
    }

    if (isPdfCategorySummaryNoiseLine(lines[cursor])) {
      continue;
    }

    const parsed = parseMetricNumber(lines[cursor]);
    if (parsed !== undefined) {
      values.push(parsed);
    }
  }

  if (values.length < 3) {
    return undefined;
  }

  return {
    total: values[0],
    hai: values[1],
    haiIncidenceRate: values[2],
    nextIndex: cursor,
  };
}

function parsePdfInfectionRows(lines: readonly string[]): PdfInfectionRow[] {
  const categoryRateByName = parsePdfDetailCategoryRateMap(lines);
  const rows: PdfInfectionRow[] = [];
  let currentCategory = '';

  for (let index = 0; index < lines.length; index += 1) {
    const category = parsePdfDetailCategoryHeader(lines[index]);
    if (category) {
      currentCategory = category;
      continue;
    }

    if (!isPdfResidentLine(lines[index])) {
      continue;
    }

    const blockEnd = findPdfResidentBlockEnd(lines, index + 1);
    const block = stripPdfResidentBlockChrome(lines.slice(index, blockEnd));
    const parsed = parsePdfResidentBlock(block, currentCategory, categoryRateByName.get(currentCategory));
    if (parsed) {
      const duplicateOrdinal = rows.filter((row) =>
        row.sourceRowRef === parsed.sourceRowRef || row.sourceRowRef.startsWith(`${parsed.sourceRowRef}-DUP-`)
      ).length + 1;
      if (duplicateOrdinal > 1) {
        // Identical resident/onset/category/infection composites are
        // indistinguishable in the PDF. Keep the normal case stable across
        // overlapping windows and add an ordinal only for a true collision.
        parsed.sourceRowRef = `${parsed.sourceRowRef}-DUP-${duplicateOrdinal}`;
      }
      rows.push(parsed);
    }
    index = blockEnd - 1;
  }

  return rows;
}

function parsePdfDetailCategoryRateMap(lines: readonly string[]): Map<string, number> {
  const rates = new Map<string, number>();

  for (let index = 0; index < lines.length - 2; index += 1) {
    const category = parsePdfDetailCategoryHeader(lines[index]);
    if (!category) {
      continue;
    }

    const nextLabel = normalizeHeader(lines[index + 1]);
    const rate = parseMetricNumber(lines[index + 2]);
    if (nextLabel === 'hai incidence' && rate !== undefined) {
      rates.set(category, rate);
    }
  }

  return rates;
}

function parsePdfResidentBlock(
  block: readonly string[],
  category: string,
  categoryHaiIncidenceRate: number | undefined
): PdfInfectionRow | undefined {
  const residentHeader = parsePdfResidentHeader(block[0] || '');
  if (!residentHeader) {
    return undefined;
  }

  const { resident, residentKey } = residentHeader;
  const onsetIndex = block.findIndex((line, index) => index > 0 && isShortDateLine(line));
  if (onsetIndex === -1) {
    return undefined;
  }

  const location = joinPdfWrappedLines(block.slice(1, onsetIndex));
  const onsetDate = normalizeDate(block[onsetIndex]);
  const afterOnset = block.slice(onsetIndex + 1);
  const statusIndex = afterOnset.findIndex(isPdfStatusStart);
  const beforeStatus = statusIndex >= 0 ? afterOnset.slice(0, statusIndex) : afterOnset;
  const infectionAndSymptoms = splitPdfInfectionAndSymptoms(beforeStatus);

  let status = '';
  let cursor = statusIndex >= 0 ? statusIndex : afterOnset.length;
  if (statusIndex >= 0) {
    const statusLines = [afterOnset[cursor]];
    cursor += 1;
    while (cursor < afterOnset.length && isPdfStatusContinuation(statusLines[statusLines.length - 1], afterOnset[cursor])) {
      statusLines.push(afterOnset[cursor]);
      cursor += 1;
    }
    status = joinPdfWrappedLines(statusLines).replace(/\s+-([A-Za-z])/g, ' - $1');
  }

  const remaining = afterOnset.slice(cursor);
  const prescriberIndex = remaining.findIndex((line) => /^Prescriber:/i.test(line));
  const pharmacyOrder = prescriberIndex >= 0
    ? joinPdfWrappedLines(remaining.slice(0, prescriberIndex))
    : '';
  const prescriber = prescriberIndex >= 0
    ? collapseWhitespace(remaining[prescriberIndex].replace(/^Prescriber:\s*/i, ''))
    : '';
  const comments = prescriberIndex >= 0
    ? joinPdfWrappedLines(remaining.slice(prescriberIndex + 1))
    : joinPdfWrappedLines(remaining);
  const antibiotic = isLikelyAntibioticOrder(pharmacyOrder) ? pharmacyOrder : '';

  return {
    resident,
    residentKey,
    location,
    onsetDate,
    category,
    categoryHaiIncidenceRate,
    infection: infectionAndSymptoms.infection || category,
    symptoms: infectionAndSymptoms.symptoms,
    status,
    pharmacyOrder,
    antibiotic,
    prescriber,
    comments,
    sourceRowRef: [
      'INF-PDF',
      slug(residentKey || resident),
      slug(onsetDate),
      slug(category || 'uncategorized'),
      slug(infectionAndSymptoms.infection || category || 'unknown'),
    ].filter(Boolean).join('-'),
  };
}

function splitPdfInfectionAndSymptoms(lines: readonly string[]): { infection: string; symptoms: string } {
  if (lines.length === 0) {
    return { infection: '', symptoms: '' };
  }

  const knownBoundary = findKnownPdfInfectionBoundary(lines);
  if (knownBoundary > 0) {
    return {
      infection: joinPdfWrappedLines(lines.slice(0, knownBoundary)),
      symptoms: joinPdfWrappedLines(lines.slice(knownBoundary)),
    };
  }

  const symptomIndex = lines.findIndex((line, index) => index > 0 && isLikelySymptomLine(line));
  if (symptomIndex > 0) {
    return {
      infection: joinPdfWrappedLines(lines.slice(0, symptomIndex)),
      symptoms: joinPdfWrappedLines(lines.slice(symptomIndex)),
    };
  }

  return {
    infection: joinPdfWrappedLines(lines),
    symptoms: '',
  };
}

function findKnownPdfInfectionBoundary(lines: readonly string[]): number {
  const knownValues = new Set(PDF_INFECTION_VALUES.map(normalizeHeader));
  for (let end = 1; end <= lines.length; end += 1) {
    const candidate = normalizeHeader(joinPdfWrappedLines(lines.slice(0, end)));
    if (knownValues.has(candidate)) {
      return end;
    }
  }
  return -1;
}

function findPdfResidentBlockEnd(lines: readonly string[], startIndex: number): number {
  for (let index = startIndex; index < lines.length; index += 1) {
    if (isPdfResidentLine(lines[index]) || parsePdfDetailCategoryHeader(lines[index])) {
      return index;
    }
  }
  return lines.length;
}

function stripPdfResidentBlockChrome(block: readonly string[]): string[] {
  const stripped: string[] = [];
  let inRepeatedColumnHeader = false;

  for (const line of block) {
    const normalized = normalizeHeader(line);
    if (normalized === 'unit room number') {
      inRepeatedColumnHeader = true;
      continue;
    }
    if (inRepeatedColumnHeader) {
      if (normalized === 'comments') {
        inRepeatedColumnHeader = false;
      }
      continue;
    }
    if (isPdfReportChromeLine(line)) {
      continue;
    }
    stripped.push(line);
  }

  return stripped;
}

function isPdfReportChromeLine(line: string): boolean {
  if (/^Facility:/i.test(line)) return true;
  if (/^Infection Surveillance Report$/i.test(line)) return true;
  if (/^Page\s+\d+\s+of\s+\d+$/i.test(line)) return true;
  if (/^As of\b/i.test(line)) return true;
  if (/^User:/i.test(line)) return true;
  if (/^[A-Z][a-z]+\s+\d{1,2},\s+\d{4}(?:\s+-\s+[A-Z][a-z]+\s+\d{1,2},\s+\d{4})?$/.test(line)) return true;
  return false;
}

function isPdfCategorySummaryNoiseLine(line: string): boolean {
  if (/^Facility:/i.test(line)) return true;
  if (/^Infection Surveillance Report$/i.test(line)) return true;
  if (/^Page\s+\d+\s+of\s+\d+$/i.test(line)) return true;
  if (/^As of\b/i.test(line)) return true;
  if (/^User:/i.test(line)) return true;
  if (/^[A-Z][a-z]+\s+\d{1,2},\s+\d{4}(?:\s+-\s+[A-Z][a-z]+\s+\d{1,2},\s+\d{4})?$/.test(line)) return true;

  const normalized = normalizeHeader(line);
  return [
    'summary',
    'summary by infection category',
    'infection category',
    'total',
    'hai',
    'hai incidence rate',
  ].includes(normalized) || normalized.startsWith('hai point prevalence');
}

function getKnownPdfCategory(value: string): string {
  const normalized = normalizeHeader(value);
  return PDF_INFECTION_CATEGORIES.find((category) => normalizeHeader(category) === normalized) || '';
}

function parsePdfDetailCategoryHeader(value: string): string {
  const match = /^(.+?)\s+Infection Category$/i.exec(value);
  if (!match) {
    return '';
  }
  return getKnownPdfCategory(match[1]);
}

function isPdfResidentLine(value: string): boolean {
  return Boolean(parsePdfResidentHeader(value));
}

function parsePdfResidentHeader(value: string): { resident: string; residentKey: string } | undefined {
  const printed = collapseWhitespace(value);
  const admitDateMatch = /^(.+?)\s+\(Admit Date\s+([^)]+)\)$/i.exec(printed);
  if (admitDateMatch) {
    const identity = collapseWhitespace(admitDateMatch[1]);
    const legacyResidentMatch = /^Resident\s+(.+)$/i.exec(identity);
    if (legacyResidentMatch) {
      const residentKey = collapseWhitespace(legacyResidentMatch[1]);
      return { resident: `Resident ${residentKey}`, residentKey };
    }

    return { resident: identity, residentKey: '' };
  }

  // Older de-identified exports can omit the admit date and print only a
  // synthetic resident key. Keep accepting that established fixture shape.
  const legacyResidentMatch = /^Resident\s+(.+)$/i.exec(printed);
  if (!legacyResidentMatch) {
    return undefined;
  }

  const residentKey = collapseWhitespace(legacyResidentMatch[1]);
  return { resident: `Resident ${residentKey}`, residentKey };
}

function isShortDateLine(value: string): boolean {
  return /^\d{1,2}\/\d{1,2}\/\d{2,4}$/.test(value);
}

function isPdfStatusStart(value: string): boolean {
  return /^(Open|Closed)\b/i.test(value);
}

function isPdfStatusContinuation(previous: string, value: string): boolean {
  return /-\s*$/.test(previous) || /^(Criteria|Resolved|Confirmed|Suspected|Not Met|Met)\b/i.test(value);
}

function isLikelySymptomLine(value: string): boolean {
  const normalized = normalizeHeader(value);
  return value.includes(',') || [
    'abdominal',
    'appetite',
    'blister',
    'constipation',
    'conjunctivitis',
    'cough',
    'decline',
    'diarrhea',
    'drainage',
    'eye drainage',
    'eye redness',
    'fever',
    'functional',
    'general complaints',
    'loss of',
    'pain',
    'pulse oximetry',
    'redness',
    's s of infection',
    'skin redness',
    'vomiting',
    'warmth',
    'weakness',
    'wound',
  ].some((signal) => normalized.includes(normalizeHeader(signal)));
}

function joinPdfWrappedLines(lines: readonly string[]): string {
  const joined = lines.reduce((value, line) => {
    const clean = collapseWhitespace(line);
    if (!clean) return value;
    if (!value) return clean;
    return /-\s*$/.test(value) ? `${value}${clean}` : `${value} ${clean}`;
  }, '');

  // PCC can split the printed "</=" comparison operator across glyph runs,
  // and the hosted text reader consequently exposes it as "< /=". Rejoin
  // that documented operator artifact without otherwise changing cell text.
  return joined
    .replace(/<\s+\/=\s*/g, '</= ')
    .replace(/\bCXR\s*-\s*positive\b/gi, 'CXR - positive')
    .trim();
}

function isLikelyAntibioticOrder(value: string): boolean {
  const normalized = normalizeHeader(value);
  return ANTIBIOTIC_SIGNALS.some((signal) => normalized.includes(normalizeHeader(signal)));
}

function normalizeMonthDate(value: string | undefined): string {
  const raw = collapseWhitespace(value || '');
  const match = /^([A-Z][a-z]+)\s+(\d{1,2}),\s+(\d{4})$/.exec(raw);
  if (!match) {
    return '';
  }

  const month = [
    'january',
    'february',
    'march',
    'april',
    'may',
    'june',
    'july',
    'august',
    'september',
    'october',
    'november',
    'december',
  ].indexOf(match[1].toLowerCase()) + 1;

  if (month <= 0) {
    return '';
  }

  return `${match[3]}-${String(month).padStart(2, '0')}-${match[2].padStart(2, '0')}`;
}

function parseMetricNumber(value: string | undefined): number | undefined {
  const cleaned = collapseWhitespace(value || '').replace(/%$/, '').trim();
  if (!/^-?\d+(?:\.\d+)?$/.test(cleaned)) {
    return undefined;
  }
  return Number(cleaned);
}

function formatMetricValue(value: number): string {
  return Number.isInteger(value) ? String(value) : String(value);
}

function countPrintedIsolationPrecautions(rows: NeutralRow[]): ParsedReportMetric[] {
  const counts = new Map<string, number>();
  rows.forEach((row) => {
    if (!hasMeaningfulValue(row.fields.isolationPrecaution)) return;
    const printedValue = collapseWhitespace(row.fields.isolationPrecaution || '');
    counts.set(printedValue, (counts.get(printedValue) || 0) + 1);
  });

  return Array.from(counts.entries())
    .sort(([leftLabel, leftCount], [rightLabel, rightCount]) =>
      rightCount - leftCount || leftLabel.localeCompare(rightLabel)
    )
    .map(([label, value]) => {
      const metric: ParsedReportMetric = {
        key: `isolation-precaution:${slug(label) || 'unknown'}`,
        label,
        value,
      };
      if (classifyIsolationPrecautions(label).length === 0) {
        metric.intent = 'warning';
      }
      return metric;
    });
}

function countBySubtype(rows: NeutralRow[]): ParsedReportMetric[] {
  const counts = new Map<string, number>();
  rows.forEach((row) => {
    const subtype = row.subtype || 'unspecified';
    if (subtype === 'other') return;
    counts.set(subtype, (counts.get(subtype) || 0) + 1);
  });

  return Array.from(counts.entries())
    .sort(([left], [right]) => left.localeCompare(right))
    .map(([key, value]) => ({
      key: `site-bucket:${key}`,
      label: formatSubtype(key),
      value,
    }));
}

function formatSubtype(value: string): string {
  return value
    .split('-')
    .map((part) => part.charAt(0).toUpperCase() + part.slice(1))
    .join(' / ');
}


type InfectionObservationInput = {
  sourceRowRef: string;
  resident: string;
  residentKey: string;
  onsetDate: string;
  rawSite: string;
  siteBucket: string;
  organism: string;
  antibiotic: string;
  culture: string;
  isolationRequired: string;
  isolationPrecaution: string;
  isolationPrecautionTypes: readonly IsolationPrecautionBucket[];
  catheter: string;
  criteria: string;
  status: string;
  notes: string;
  pharmacyOrder: string;
  sourceReport: string;
  sourceFile?: string;
  parserType: ParserType;
  confidence: string;
};

function buildInfectionObservations(input: InfectionObservationInput): CanonicalParsedObservation[] {
  const observations: CanonicalParsedObservation[] = [
    buildCanonicalObservation(
      INFECTION_SURVEILLANCE_DATA_POINT_ID,
      'Infection Site',
      buildSurveillanceValue(input),
      input
    ),
  ];

  if (hasMeaningfulValue(input.antibiotic)) {
    const value: Record<string, string> = {
      medication: collapseWhitespace(input.antibiotic),
    };
    if (input.rawSite) value.site = collapseWhitespace(input.rawSite);
    if (input.onsetDate) value.onsetDate = input.onsetDate;

    observations.push(buildCanonicalObservation(
      ANTIBIOTIC_ACTIVE_DATA_POINT_ID,
      'Antibiotic',
      value,
      input
    ));
  }

  if (isRequiredSignal(input.isolationRequired) || hasMeaningfulValue(input.isolationPrecaution)) {
    const value: Record<string, boolean | string | string[]> = { required: true };
    if (input.isolationRequired) value.printedRequired = collapseWhitespace(input.isolationRequired);
    if (input.isolationPrecaution) value.precaution = collapseWhitespace(input.isolationPrecaution);
    if (input.isolationPrecautionTypes.length) {
      value.precautionTypes = input.isolationPrecautionTypes.map((bucket) => bucket.label);
    }

    observations.push(buildCanonicalObservation(
      ISOLATION_PRECAUTIONS_DATA_POINT_ID,
      'Isolation Precautions',
      value,
      input
    ));
  }

  return observations;
}

function buildCanonicalObservation(
  dataPointId: DataPointId,
  sourceField: string,
  value: Record<string, unknown>,
  input: InfectionObservationInput
): CanonicalParsedObservation {
  const source: CanonicalParsedObservation['source'] = {
    report: input.sourceReport,
    sourceField,
    parserType: input.parserType,
    cadence: 'weekly',
    rowId: input.sourceRowRef,
  };
  if (input.sourceFile) source.fileName = input.sourceFile;
  if (input.onsetDate) source.effectiveDate = input.onsetDate;

  const resident: NonNullable<CanonicalParsedObservation['resident']> = {
    residentName: input.resident,
  };
  if (input.residentKey) resident.sourceResidentKey = input.residentKey;

  return {
    dataPointId,
    ehrId: pccProfile.ehrId,
    profileVersion: pccProfile.profileVersion,
    source,
    resident,
    value,
    confidence: input.confidence,
  };
}

function buildSurveillanceValue(input: InfectionObservationInput): Record<string, unknown> {
  const value: Record<string, unknown> = {
    status: normalizeSurveillanceStatus(input.status),
    siteBucket: input.siteBucket,
  };

  if (input.status) value.printedStatus = collapseWhitespace(input.status);
  if (input.rawSite) value.site = collapseWhitespace(input.rawSite);
  if (input.organism) value.organism = collapseWhitespace(input.organism);
  if (input.culture) value.culture = collapseWhitespace(input.culture);
  if (input.criteria) value.criteria = collapseWhitespace(input.criteria);
  if (input.catheter) value.catheter = collapseWhitespace(input.catheter);
  if (input.notes) value.notes = collapseWhitespace(input.notes);
  if (input.pharmacyOrder) value.pharmacyOrder = collapseWhitespace(input.pharmacyOrder);

  return value;
}

function normalizeSurveillanceStatus(status: string | undefined): 'active' | 'resolved' | 'under_surveillance' {
  if (isClosedStatus(status)) return 'resolved';
  if (hasStatusSignal(status, ['suspected'])) return 'under_surveillance';
  if (hasMeaningfulValue(status)) return 'active';
  return 'under_surveillance';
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

function isClosedStatus(status: string | undefined): boolean {
  return hasStatusSignal(status, ['closed', 'resolved', 'discharged', 'deceased']);
}

function addUnrecognizedIsolationPrecautionWarning(
  rows: NeutralRow[],
  warnings: ParseWarning[]
): void {
  const values = Array.from(new Set(
    rows
      .map((row) => row.fields.isolationPrecaution)
      .filter((value): value is string => hasMeaningfulValue(value))
      .map(collapseWhitespace)
      .filter((value) => classifyIsolationPrecautions(value).length === 0)
  )).sort((left, right) => left.localeCompare(right));

  if (values.length === 0) return;

  const printed = values.slice(0, 5).join(', ');
  const suffix = values.length > 5 ? `, plus ${values.length - 5} more` : '';
  warnings.push({
    code: 'infection.isolation-precaution-unrecognized',
    message: `Unrecognized isolation precaution value${values.length === 1 ? '' : 's'}: ${printed}${suffix}. Printed values were preserved.`,
  });
}

function hasStatusSignal(status: string | undefined, signals: readonly string[]): boolean {
  const normalized = normalizeHeader(status || '');
  return signals.some((signal) => normalized.includes(normalizeHeader(signal)));
}

function hasMeaningfulValue(value: string | undefined): boolean {
  const normalized = normalizeHeader(value || '');
  return Boolean(normalized && !['n a', 'na', 'none', 'no', 'unknown'].includes(normalized));
}

function preservePrintedField(fields: Record<string, string>, key: string, value: string): void {
  if (value) fields[key] = collapseWhitespace(value);
}

function isIsolationRequired(row: NeutralRow): boolean {
  if (hasPrintedRequiredValue(row.fields.isolationRequired)) {
    return isRequiredSignal(row.fields.isolationRequired);
  }
  return hasExtraIsolationPrecaution(row.fields.isolationPrecaution);
}

function hasPrintedRequiredValue(value: string | undefined): boolean {
  const normalized = normalizeHeader(value || '');
  return Boolean(normalized && !['n a', 'na', 'unknown'].includes(normalized));
}

function isRequiredSignal(value: string | undefined): boolean {
  const normalized = normalizeHeader(value || '');
  return Boolean(normalized && !['n a', 'na', 'none', 'no', 'n', 'false', '0', 'unknown', 'not required'].includes(normalized));
}

function hasExtraIsolationPrecaution(value: string | undefined): boolean {
  if (!hasMeaningfulValue(value)) return false;

  const buckets = classifyIsolationPrecautions(value);
  if (buckets.length === 0) return true;

  return buckets.some((bucket) => bucket.countsAsRequiredFallback);
}

function classifyIsolationPrecautions(value: string | undefined): IsolationPrecautionBucket[] {
  const normalized = normalizeHeader(value || '');
  if (!normalized || !hasMeaningfulValue(value)) return [];

  let matches = ISOLATION_PRECAUTION_BUCKETS.filter((bucket) =>
    bucket.signals.some((signal) => normalized.includes(normalizeHeader(signal)))
  );

  if (matches.some((bucket) => bucket.key === 'contact-enteric')) {
    matches = matches.filter((bucket) => bucket.key !== 'contact');
  }

  return matches.sort((left, right) =>
    firstSignalIndex(normalized, left) - firstSignalIndex(normalized, right)
  );
}

function firstSignalIndex(normalizedValue: string, bucket: IsolationPrecautionBucket): number {
  const indexes = bucket.signals
    .map((signal) => normalizedValue.indexOf(normalizeHeader(signal)))
    .filter((index) => index >= 0);

  return indexes.length ? Math.min(...indexes) : Number.MAX_SAFE_INTEGER;
}

function classifySite(rawSite: string): string {
  const normalized = normalizeHeader(rawSite);
  if (!normalized) return 'unspecified';

  for (const bucket of SITE_BUCKETS) {
    if (bucket.signals.some((signal) => siteSignalMatches(normalized, signal))) {
      return bucket.key;
    }
  }
  return 'other';
}

function siteSignalMatches(normalizedValue: string, signal: string): boolean {
  const normalizedSignal = normalizeHeader(signal);
  if (!normalizedSignal) return false;
  if (normalizedSignal.length <= 2) {
    return new RegExp(`(^|\\s)${normalizedSignal}(\\s|$)`).test(normalizedValue);
  }
  return normalizedValue.includes(normalizedSignal);
}

function buildSummary(
  resident: string,
  rawSite: string,
  organism: string,
  onsetDate: string
): string {
  const head = [resident, rawSite ? collapseWhitespace(rawSite) : '']
    .filter(Boolean)
    .join(' — ');
  const detail: string[] = [];
  if (organism) detail.push(collapseWhitespace(organism));
  if (onsetDate) detail.push(`onset ${onsetDate}`);
  return truncate(detail.length ? `${head} (${detail.join(', ')})` : head);
}
