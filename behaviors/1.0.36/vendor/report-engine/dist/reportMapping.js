import { normalizeHeader } from './parse/csv.js';
import { detectReportFamily } from './parse/index.js';
import { dataPointById } from './schema/dataPointCatalog.js';
import { pccProfile } from './profiles/pcc.profile.js';
const STANDARD_REPORT_SUITE_SCOPE = [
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
];
const DOMAIN_DISPLAY = {
    falls: { name: 'Falls', accent: '#ec4899' },
    infection: { name: 'Infections', accent: '#f59e0b' },
    skin: { name: 'Skin & Wound', accent: '#16a34a' },
    behavior: { name: 'Behaviors', accent: '#0891b2' },
    nutrition: { name: 'Nutrition / Weights', accent: '#4f63e0' },
    census: { name: 'Census & Admissions', accent: '#64748b' },
    diagnostics: { name: 'Diagnoses', accent: '#7c3aed' },
};
const PARSER_EXTENSIONS = {
    csv: ['csv', 'txt', 'xlsx', 'xls'],
    'pdf-table': ['pdf', 'txt'],
    'pdf-coordinate': ['pdf'],
    verbatim: ['txt', 'csv', 'pdf'],
};
export const DEFAULT_EHR_PROFILE = pccProfile;
export const WAYPOINTE_PROFILE = pccProfile;
export function buildReportSuiteDomains(profile = DEFAULT_EHR_PROFILE, scope = STANDARD_REPORT_SUITE_SCOPE) {
    const scopedMappings = mappingsInScope(profile, scope);
    const orderedDomains = [];
    const idsByDomain = new Map();
    for (const dataPointId of scope) {
        const hasProfileMapping = scopedMappings.some((mapping) => mapping.dataPointId === dataPointId);
        if (!hasProfileMapping)
            continue;
        const domain = dataPointById[dataPointId].domain;
        if (!idsByDomain.has(domain)) {
            orderedDomains.push(domain);
            idsByDomain.set(domain, []);
        }
        const ids = idsByDomain.get(domain);
        if (ids && !ids.includes(dataPointId))
            ids.push(dataPointId);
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
export function buildReportSignatures(profile = DEFAULT_EHR_PROFILE, scope = STANDARD_REPORT_SUITE_SCOPE) {
    const grouped = new Map();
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
        if (!existing.dataPointIds.includes(mapping.dataPointId))
            existing.dataPointIds.push(mapping.dataPointId);
        existing.mappings.push(mapping);
        pushUnique(existing.reportNames, mapping.report);
        for (const alias of mapping.sourceAliases || [])
            pushUnique(existing.reportNames, alias);
        for (const extension of PARSER_EXTENSIONS[mapping.parserType])
            pushUnique(existing.expectedExtensions, extension);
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
export const PROFILE_DERIVED_REPORT_DOMAINS = buildReportSuiteDomains();
export const SUPPORT_REPORT_DOMAINS = [];
export const ALL_REPORT_DOMAINS = PROFILE_DERIVED_REPORT_DOMAINS;
export const PCC_REPORT_SIGNATURES = buildReportSignatures();
export function recognizeReport(input, profile = DEFAULT_EHR_PROFILE) {
    const extension = getExtension(input.fileName);
    const signatures = buildReportSignatures(profile);
    const byName = signatures.find((signature) => extensionMatches(extension, signature.expectedExtensions) && signatureMatchesFileName(signature, input.fileName));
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
function mappingsInScope(profile, scope) {
    return profile.mappings.filter((mapping) => scope.includes(mapping.dataPointId));
}
function engineFamilyForMapping(mapping) {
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
    if (mapping.dataPointId === 'infection.surveillance' &&
        (mapping.parserType === 'csv' || mapping.parserType === 'pdf-table')) {
        // The infection parser handles both the enterprise CSV/XLSX line list and
        // the surveillance PDF; both resolve to the same neutral family.
        return 'infection-line-list';
    }
    if (mapping.dataPointId === 'skin.pressure_ulcer' || mapping.dataPointId === 'skin.wound_tracked') {
        return 'skin-wound';
    }
    if (mapping.dataPointId === 'nutrition.at_risk' ||
        mapping.dataPointId === 'nutrition.weight' ||
        mapping.dataPointId === 'event.weight_loss_significant' ||
        mapping.report === 'Weight & Vitals Summary') {
        return 'nutrition';
    }
    return undefined;
}
function signatureMatchesFileName(signature, fileName) {
    const normalizedName = normalizeHeader(fileName);
    if (normalizeHeader(signature.reportLabel) === 'orders' && normalizedName.includes('order listing')) {
        return true;
    }
    return signature.reportNames.some((name) => normalizedName.includes(normalizeHeader(name)));
}
function extensionMatches(extension, expectedExtensions) {
    return !expectedExtensions || expectedExtensions.includes(extension);
}
function getExtension(fileName) {
    const normalized = normalizeHeader(fileName);
    const pieces = normalized.split(' ');
    return pieces[pieces.length - 1] || 'unknown';
}
function pushUnique(values, value) {
    if (!values.includes(value))
        values.push(value);
}
function titleCase(value) {
    return value
        .split('_')
        .map((part) => part.charAt(0).toUpperCase() + part.slice(1))
        .join(' / ');
}
