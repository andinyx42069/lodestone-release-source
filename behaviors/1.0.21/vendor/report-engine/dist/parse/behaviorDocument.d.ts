import type { BehaviorPdfGeometryDocument } from './behaviorGeometry.js';
export interface PreparedBehaviorGeometryDocument {
    /** Full source text and physical page count/numbering remain unchanged. */
    document: BehaviorPdfGeometryDocument;
    /** Positively recognized, non-clinical trailing parameter pages only. */
    metadataPageNumbers: number[];
    /** Fixed source-layout diagnostics; never include printed filter contents. */
    diagnostics?: Array<{
        code: 'behavior-document.filtered-report';
        severity: 'error';
        pageNumber: number;
    }>;
}
/**
 * PCC can append one parameter-only page after its observation tables. Recognize
 * only the two observed, complete schemas. Unknown, blank, partial-table or
 * extra-content pages stay in the geometry document and therefore fail the
 * unchanged 65-column resolver. No report text or identity is logged or stored.
 */
export declare function prepareBehaviorGeometryDocument(document: BehaviorPdfGeometryDocument): PreparedBehaviorGeometryDocument;
