import { normalizeHeader } from './parse/csv.js';
import { detectReportFamily } from './parse/index.js';
import { dataPointById } from './schema/dataPointCatalog.js';
import { pccProfile } from './profiles/pcc.profile.js';
import type { Domain, ParserType } from './schema/DataPoint.js';
import type { DataPointId } from './schema/dataPointCatalog.js';
import type { EHRProfile, ProfileMapping } from './schema/EHRProfile.js';
import type { ReportFamily } from './parse/types.js';

export type ReportDomainKind = 'clinical' | 'support';
export type ReportSuiteDomainId = Domain;

export interface ReportDomainDef {
  id: ReportSuiteDomainId;
  kind: ReportDomainKind;
  index: string;
  name: string;
  accent: string;
  dataPointIds: readonly DataPointId[];
}

export interface ReportSignature {
  domain: ReportSuiteDomainId;
  dataPointIds: readonly DataPointId[];
  mappings: readonly ProfileMapping[];
  reportLabel: string;
  reportNames: readonly string[];
  sourceSystem: string;
  profileVersion: string;
  expectedExtensions: readonly string[];
  engineFamily?: ReportFamily;
}

export interface ReportRecognitionInput {
  fileName: string;
  contentText?: string;
}

export interface ReportRecognition {
  signature: ReportSignature;
  family: ReportFamily | null;
  reason: 'mapping-file-name' | 'mapping-content-family';
}

const STANDARD_REPORT_SUITE_SCOPE: readonly DataPointId[] = [
  'event.fall',
  'infection.surveillance',
  'skin.pressure_ulcer',
  'skin.wound_tracked',
  'behavior.episode',
  'nutrition.weight',
  'event.weight_loss_significant',
  'nutrition.at_risk',
  'census.admission',
  'census.readmission',
  'census.discharge',
  'census.death',
  'census.hospital_transfer',
  'census.ed_visit',
  'census.care_context',
  'diagnosis.active',
  'diagnosis.resolved',
] as const;

const DOMAIN_DISPLAY: Partial<Record<Domain, Pick<ReportDomainDef, 'name' | 'accent'>>> = {
  falls: { name: 'Falls', accent: '#ec4899' },
  infection: { name: 'Infections', accent: '#f59e0b' },
  skin: { name: 'Skin & Wound', accent: '#16a34a' },
  behavior: { name: 'Behaviors', accent: '#0891b2' },
  nutrition: { name: 'Nutrition / Weights', accent: '#4f63e0' },
  census: { name: 'Census & Admissions', accent: '#64748b' },
  diagnostics: { name: 'Diagnoses', accent: '#7c3aed' },
};

const PARSER_EXTENSIONS: Record<ParserType, readonly string[]> = {
  csv: ['csv', 'txt', 'xlsx', 'xls'],
  'pdf-table': ['pdf', 'txt'],
  'pdf-coordinate': ['pdf'],
  verbatim: ['txt', 'csv', 'pdf'],
};

export const DEFAULT_EHR_PROFILE: EHRProfile = pccProfile;
export const WAYPOINTE_PROFILE: EHRProfile = pccProfile;

export function buildReportSuiteDomains(
  profile: EHRProfile = DEFAULT_EHR_PROFILE,
  scope: readonly DataPointId[] = STANDARD_REPORT_SUITE_SCOPE
): readonly ReportDomainDef[] {
  const scopedMappings = mappingsInScope(profile, scope);
  const orderedDomains: Domain[] = [];
  const idsByDomain = new Map<Domain, DataPointId[]>();

  for (const dataPointId of scope) {
    const hasProfileMapping = scopedMappings.some((mapping) => mapping.dataPointId === dataPointId);
    if (!hasProfileMapping) continue;

    const domain = dataPointById[dataPointId].domain;
    if (!idsByDomain.has(domain)) {
      orderedDomains.push(domain);
      idsByDomain.set(domain, []);
    }

    const ids = idsByDomain.get(domain);
    if (ids && !ids.includes(dataPointId)) ids.push(dataPointId);
  }

  return orderedDomains.map((domain, index) => {
    const display = DOMAIN_DISPLAY[domain] || { name: titleCase(domain), accent: '#94a3b8' };
    return {
      id: domain,
      kind: domain === 'census' ? 'support' : 'clinical',
      index: String(index + 1).padStart(2, '0'),
      name: display.name,
      accent: display.accent,
      dataPointIds: idsByDomain.get(domain) || [],
    };
  });
}

export function buildReportSignatures(
  profile: EHRProfile = DEFAULT_EHR_PROFILE,
  scope: readonly DataPointId[] = STANDARD_REPORT_SUITE_SCOPE
): readonly ReportSignature[] {
  const grouped = new Map<string, {
    domain: Domain;
    dataPointIds: DataPointId[];
    mappings: ProfileMapping[];
    reportNames: string[];
    expectedExtensions: string[];
    engineFamily?: ReportFamily;
    reportLabel: string;
  }>();

  for (const mapping of mappingsInScope(profile, scope)) {
    const domain = dataPointById[mapping.dataPointId].domain;
    const engineFamily = engineFamilyForMapping(mapping);
    const key = `${domain}|${normalizeHeader(mapping.report)}|${engineFamily || 'manual'}`;
    const existing = grouped.get(key) || {
      domain,
      dataPointIds: [],
      mappings: [],
      reportNames: [],
      expectedExtensions: [],
      engineFamily,
      reportLabel: mapping.report,
    };

    if (!existing.dataPointIds.includes(mapping.dataPointId)) existing.dataPointIds.push(mapping.dataPointId);
    existing.mappings.push(mapping);
    pushUnique(existing.reportNames, mapping.report);
    for (const alias of mapping.sourceAliases || []) pushUnique(existing.reportNames, alias);
    for (const extension of PARSER_EXTENSIONS[mapping.parserType]) pushUnique(existing.expectedExtensions, extension);

    grouped.set(key, existing);
  }

  return Array.from(grouped.values()).map((signature) => ({
    domain: signature.domain,
    dataPointIds: signature.dataPointIds,
    mappings: signature.mappings,
    reportLabel: signature.reportLabel,
    reportNames: signature.reportNames,
    sourceSystem: profile.ehrName,
    profileVersion: profile.profileVersion,
    expectedExtensions: signature.expectedExtensions,
    engineFamily: signature.engineFamily,
  }));
}

export const PROFILE_DERIVED_REPORT_DOMAINS: readonly ReportDomainDef[] = buildReportSuiteDomains();
export const SUPPORT_REPORT_DOMAINS: readonly ReportDomainDef[] = [];
export const ALL_REPORT_DOMAINS: readonly ReportDomainDef[] = PROFILE_DERIVED_REPORT_DOMAINS;
export const PCC_REPORT_SIGNATURES: readonly ReportSignature[] = buildReportSignatures();

export function recognizeReport(
  input: ReportRecognitionInput,
  profile: EHRProfile = DEFAULT_EHR_PROFILE
): ReportRecognition | undefined {
  const extension = getExtension(input.fileName);
  const signatures = buildReportSignatures(profile);
  const byName = signatures.find((signature) =>
    extensionMatches(extension, signature.expectedExtensions) && signatureMatchesFileName(signature, input.fileName)
  );

  if (byName) {
    return {
      signature: byName,
      family: byName.engineFamily || null,
      reason: 'mapping-file-name',
    };
  }

  if (!input.contentText) {
    return undefined;
  }

  const detectedFamily = detectReportFamily(input.contentText, { fileName: input.fileName });
  if (detectedFamily === 'unknown') {
    return undefined;
  }

  const byFamily = signatures.find((signature) => signature.engineFamily === detectedFamily);
  return byFamily
    ? {
        signature: byFamily,
        family: detectedFamily,
        reason: 'mapping-content-family',
      }
    : undefined;
}

function mappingsInScope(profile: EHRProfile, scope: readonly DataPointId[]): readonly ProfileMapping[] {
  return profile.mappings.filter((mapping) => scope.includes(mapping.dataPointId));
}

function engineFamilyForMapping(mapping: ProfileMapping): ReportFamily | undefined {
  if (mapping.dataPointId === 'diagnosis.active' || mapping.dataPointId === 'diagnosis.resolved') {
    return 'diagnosis';
  }
  if (mapping.parserType === 'pdf-table' && normalizeHeader(mapping.report) === normalizeHeader('Orders')) {
    return 'orders';
  }
  if (mapping.dataPointId === 'event.fall') {
    return 'incident-analysis';
  }
  if (mapping.dataPointId === 'behavior.episode') {
    return 'behavior-monitoring';
  }
  if (mapping.dataPointId === 'behavior.note') {
    return 'progress-notes';
  }
  if (mapping.parserType === 'csv' && normalizeHeader(mapping.report) === normalizeHeader('Detailed Census')) {
    return 'detailed-census';
  }
  if (
    mapping.dataPointId === 'infection.surveillance' &&
    (mapping.parserType === 'csv' || mapping.parserType === 'pdf-table')
  ) {
    // The infection parser handles both the enterprise CSV/XLSX line list and
    // the surveillance PDF; both resolve to the same neutral family.
    return 'infection-line-list';
  }
  if (mapping.dataPointId === 'skin.pressure_ulcer' || mapping.dataPointId === 'skin.wound_tracked') {
    return 'skin-wound';
  }
  if (
    mapping.dataPointId === 'nutrition.at_risk' ||
    mapping.dataPointId === 'nutrition.weight' ||
    mapping.dataPointId === 'event.weight_loss_significant' ||
    mapping.report === 'Weight & Vitals Summary'
  ) {
    return 'nutrition';
  }
  return undefined;
}

function signatureMatchesFileName(signature: ReportSignature, fileName: string): boolean {
  const normalizedName = normalizeHeader(fileName);
  if (normalizeHeader(signature.reportLabel) === 'orders' && normalizedName.includes('order listing')) {
    return true;
  }
  return signature.reportNames.some((name) => normalizedName.includes(normalizeHeader(name)));
}

function extensionMatches(extension: string, expectedExtensions: readonly string[] | undefined): boolean {
  return !expectedExtensions || expectedExtensions.includes(extension);
}

function getExtension(fileName: string): string {
  const normalized = normalizeHeader(fileName);
  const pieces = normalized.split(' ');
  return pieces[pieces.length - 1] || 'unknown';
}

function pushUnique(values: string[], value: string): void {
  if (!values.includes(value)) values.push(value);
}

function titleCase(value: string): string {
  return value
    .split('_')
    .map((part) => part.charAt(0).toUpperCase() + part.slice(1))
    .join(' / ');
}
