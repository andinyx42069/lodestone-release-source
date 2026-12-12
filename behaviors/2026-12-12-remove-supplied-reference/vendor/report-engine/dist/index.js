export * from './data/psychotropics.js';
export * from './schema/DataPoint.js';
export * from './schema/dataPointCatalog.js';
export * from './schema/EHRProfile.js';
export * from './profiles/pcc.profile.js';
export * from './parse/index.js';
export * from './reportMapping.js';
export const defaultFacilityIdentity = {
    source: 'unknown'
};
export function formatBytes(bytes) {
    if (bytes < 1024)
        return `${bytes} B`;
    if (bytes < 1024 * 1024)
        return `${(bytes / 1024).toFixed(1)} KB`;
    return `${(bytes / 1024 / 1024).toFixed(1)} MB`;
}
export function getFileExtension(fileName) {
    const parts = fileName.split('.');
    return parts.length > 1 ? parts[parts.length - 1].toLowerCase() : 'unknown';
}
export function canReadReportText(fileName) {
    return ['csv', 'txt'].includes(getFileExtension(fileName));
}
export async function readReportFileText(file) {
    const extension = getFileExtension(file.name);
    if (canReadReportText(file.name)) {
        return {
            status: 'ready',
            text: await file.text(),
            extension,
            warnings: [],
        };
    }
    return {
        status: 'unsupported',
        text: '',
        extension,
        warnings: [
            `${extension.toUpperCase()} files are recognized for intake, but this build only parses CSV/TXT text in-browser.`,
        ],
    };
}
export function toHex(buffer) {
    return Array.from(new Uint8Array(buffer))
        .map((value) => value.toString(16).padStart(2, '0'))
        .join('');
}
export async function summarizeReportFile(file) {
    const bytes = await file.arrayBuffer();
    const digest = await crypto.subtle.digest('SHA-256', bytes);
    return {
        name: file.name,
        size: file.size,
        type: file.type || 'Unknown',
        lastModifiedIso: new Date(file.lastModified).toISOString(),
        sha256: toHex(digest),
        extension: getFileExtension(file.name)
    };
}
export function buildReportManifest(file, facility = defaultFacilityIdentity) {
    return {
        tool: 'Lodestone Reports local file intake',
        generatedAt: new Date().toISOString(),
        facility,
        file,
        dataHandling: 'File was read in the browser. The engine does not authenticate, upload, fetch, or persist report contents.'
    };
}
export function downloadTextFile(fileName, contents, mimeType = 'text/plain') {
    const blob = new Blob([contents], { type: mimeType });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = fileName;
    link.click();
    URL.revokeObjectURL(url);
}
export * from './parse/reportMetadata.js';
export * from './parse/behaviorLocations.js';
export * from './parse/behaviorCategories.js';
export * from './parse/behaviorDocument.js';
export * from './parse/prnGeometry.js';
export * from './parse/orderGeometry.js';
