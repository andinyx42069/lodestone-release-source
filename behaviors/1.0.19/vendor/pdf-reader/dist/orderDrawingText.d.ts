import type { OrderDrawingTextResult, PdfMatrix, PdfPositionedTextItem } from '@andinyx42069/report-engine';
export interface OrderDrawingFont {
    fontMatrix: readonly number[];
    vertical?: boolean;
    isType3Font?: boolean;
}
export interface OrderDrawingTextInput {
    operatorList: {
        fnArray: readonly number[];
        argsArray: readonly unknown[];
    };
    viewportMatrix: PdfMatrix;
    pageNumber: number;
    fonts: ReadonlyMap<string, OrderDrawingFont>;
    referenceTextItems: readonly PdfPositionedTextItem[];
}
/**
 * Orders-only source evidence for a bounded PDF.js operator subset. A showText
 * operator remains one whole item, even when its Unicode contains cell-like
 * words. No sorting, content-based split or repair is performed.
 */
export declare function extractOrderDrawingText(input: OrderDrawingTextInput): OrderDrawingTextResult;
