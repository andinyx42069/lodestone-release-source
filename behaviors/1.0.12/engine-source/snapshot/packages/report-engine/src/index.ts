export * from './data/psychotropics.js';
export * from './schema/DataPoint.js';
export * from './schema/dataPointCatalog.js';
export * from './schema/EHRProfile.js';
export * from './profiles/pcc.profile.js';
export * from './parse/index.js';
export * from './reportMapping.js';

export type FacilityIdentitySource = 'hosted-token' | 'standalone-config' | 'manual' | 'unknown';

export type FacilityIdentity = {
  source: FacilityIdentitySource;
  clientName?: string;
  facilityId?: string;
  facilityName?: string;
  tenantId?: string;
  userDisplayName?: string;
};

export type ReportFileSummary = {
  name: string;
  size: number;
  type: string;
  lastModifiedIso: string;
  sha256: string;
  extension: string;
};

export type ReportManifest = {
  tool: string;
  generatedAt: string;
  facility: FacilityIdentity;
  file: ReportFileSummary;
  dataHandling: string;
};

export type ReportTextReadStatus = 'ready' | 'unsupported';

export type ReportTextReadResult = {
  status: ReportTextReadStatus;
  text: string;
  extension: string;
  warnings: string[];
  behaviorGeometry?: import('./parse/behaviorGeometry.js').BehaviorPdfGeometryDocument;
};

export const defaultFacilityIdentity: FacilityIdentity = {
  source: 'unknown'
};

export function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / 1024 / 1024).toFixed(1)} MB`;
}

export function getFileExtension(fileName: string): string {
  const parts = fileName.split('.');
  return parts.length > 1 ? parts[parts.length - 1].toLowerCase() : 'unknown';
}

export function canReadReportText(fileName: string): boolean {
  return ['csv', 'txt'].includes(getFileExtension(fileName));
}

export async function readReportFileText(file: File): Promise<ReportTextReadResult> {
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

export function toHex(buffer: ArrayBuffer): string {
  return Array.from(new Uint8Array(buffer))
    .map((value) => value.toString(16).padStart(2, '0'))
    .join('');
}

export async function summarizeReportFile(file: File): Promise<ReportFileSummary> {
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

export function buildReportManifest(file: ReportFileSummary, facility: FacilityIdentity = defaultFacilityIdentity): ReportManifest {
  return {
    tool: 'Lodestone Reports local file intake',
    generatedAt: new Date().toISOString(),
    facility,
    file,
    dataHandling: 'File was read in the browser. The engine does not authenticate, upload, fetch, or persist report contents.'
  };
}

export function downloadTextFile(fileName: string, contents: string, mimeType = 'text/plain'): void {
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
