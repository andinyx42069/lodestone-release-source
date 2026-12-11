import type { BehaviorPdfGeometryDocument, BehaviorPdfGeometryPage, PdfPositionedTextItem } from './behaviorGeometry.js';
import type { OrderListingRow } from './orders.js';
import { type ReportMetadata } from './reportMetadata.js';
export interface OrderListingGeometryDiagnostic {
    code: string;
    severity: 'error';
    pageNumber: number;
}
export interface OrderListingGeometryRow extends OrderListingRow {
    source: {
        pageNumber: number;
        cells: Record<string, string[]>;
        residentAnchor?: {
            pageNumber: number;
            itemIds: string[];
        };
    };
}
/** Additive source drawing evidence; ordinary PDF geometry is unchanged. */
export interface OrderDrawingTextResult {
    status: 'parsed' | 'unsupported';
    items: PdfPositionedTextItem[];
    diagnostics: Array<{
        code: string;
    }>;
}
export interface OrderListingPdfGeometryPage extends BehaviorPdfGeometryPage {
    orderDrawingText?: OrderDrawingTextResult;
}
export interface OrderListingPdfGeometryDocument extends Omit<BehaviorPdfGeometryDocument, 'pages'> {
    pages: OrderListingPdfGeometryPage[];
}
export interface OrderListingGeometryResult {
    status: 'parsed' | 'error' | 'not-applicable';
    metadata: ReportMetadata;
    rows: OrderListingGeometryRow[];
    diagnostics: OrderListingGeometryDiagnostic[];
    pages: Array<{
        pageNumber: number;
        layout: 'pcc-order-columns' | 'unresolved';
        rowCount: number;
        status: 'parsed' | 'error';
    }>;
}
/**
 * Strict, source-owned PCC Order Listing intake. All physical pages must resolve
 * before any resident, order or building metadata is returned. Filename hints,
 * order words and medication dictionaries never establish table boundaries.
 * Diagnostics contain fixed codes and physical page numbers only.
 */
export declare function resolveOrderListingGeometry(document: OrderListingPdfGeometryDocument): OrderListingGeometryResult;
