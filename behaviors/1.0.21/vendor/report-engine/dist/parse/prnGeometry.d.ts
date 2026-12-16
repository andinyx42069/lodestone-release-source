import type { BehaviorPdfGeometryDocument } from './behaviorGeometry.js';
import { type ReportMetadata } from './reportMetadata.js';
import type { ParsedReport } from './types.js';
export interface PrnGeometryDiagnostic {
    code: string;
    severity: 'error';
    pageNumber: number;
}
export interface PrnGeometryPageDiagnostic {
    pageNumber: number;
    layout: 'pcc-columns' | 'labelled-vertical' | 'unresolved';
    rowCount: number;
    status: 'parsed' | 'rejected';
}
export interface PrnGeometryParseResult {
    status: 'parsed' | 'rejected';
    metadata: ReportMetadata;
    report: ParsedReport;
    diagnostics: PrnGeometryDiagnostic[];
    pages: PrnGeometryPageDiagnostic[];
}
/**
 * Resolve only complete, independently identified PRN pages. Coverage is a
 * printed header interval, never the span of administration/order dates.
 * Every page is validated before any canonical records or identity escape.
 * Diagnostics intentionally contain no source text, identities or filenames.
 */
export declare function resolvePrnGeometry(document: BehaviorPdfGeometryDocument): PrnGeometryParseResult;
