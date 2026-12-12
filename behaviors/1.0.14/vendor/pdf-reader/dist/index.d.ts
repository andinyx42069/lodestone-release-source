import type { BehaviorPdfGeometryDocument, OrderListingPdfGeometryDocument } from '@andinyx42069/report-engine';
type PdfInput = File | ArrayBuffer | Uint8Array;
export interface PdfReadOptions {
    signal?: AbortSignal;
}
export interface PdfTextLinesDocument {
    pageCount: number;
    lines: string[];
}
export declare function setBehaviorPdfWorkerFactory(factory: () => Worker): void;
export declare function extractBehaviorPdfGeometry(input: PdfInput, fileName?: string, options?: PdfReadOptions): Promise<BehaviorPdfGeometryDocument>;
/** Orders-only drawing evidence; ordinary text and geometry stay unchanged. */
export declare function extractOrderListingPdfGeometry(input: PdfInput, fileName?: string, options?: PdfReadOptions): Promise<OrderListingPdfGeometryDocument>;
/**
 * Extract reading-order text rows from an arbitrary local PDF using the same
 * bundled PDF.js core/worker as the geometry reader. No filename is accepted or
 * retained, and an AbortSignal lets Reset tear down an active loading task.
 */
export declare function extractPdfTextLines(input: PdfInput, options?: PdfReadOptions): Promise<PdfTextLinesDocument>;
export declare function hasBehaviorMonitoringGeometryAnchors(text: string): boolean;
export {};
