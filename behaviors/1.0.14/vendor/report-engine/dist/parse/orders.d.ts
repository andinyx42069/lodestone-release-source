/**
 * Order Listing parser (source: PCC Orders / Order Listing Report).
 *
 * The parser emits neutral canonical order/medication/respiratory observations
 * from source-provided rows. It does not infer clinical follow-up, agenda
 * routing, missing documentation, or ActionItem behavior.
 */
import type { MedicationDetails } from '../data/psychotropics.js';
import type { FamilyRecognition, ParsedReport, ParseOptions } from './types.js';
export declare const ORDERS_RECOGNITION: FamilyRecognition;
type OrderListingSourceRow = {
    residentName: string;
    residentKey: string;
    orderSummary: string;
    /** Exact opaque printed identifier when an owned PDF Order ID cell exists. */
    orderId?: string;
    orderCategory: string;
    orderStatus: string;
    revisionDate: string;
    /** Printed Order Date, kept separate from the revision date when supplied. */
    orderDate?: string;
    supplyLastOrderDate: string;
    supplyReorder: string;
    rowIndex: number;
};
export type OrderListingRow = OrderListingSourceRow & MedicationDetails;
/** True when text / filename looks like a PCC Order Listing export. */
export declare function recognizesOrders(text: string, options?: ParseOptions): boolean;
/** Parse an Order Listing export into neutral canonical observations. */
export declare function parseOrders(text: string): ParsedReport;
export declare function parseOrderListingRows(text: string): OrderListingRow[];
/**
 * Snapshot intake requires every source row to resolve. Existing best-effort
 * consumers keep parseOrderListingRows; callers of this API get all rows or a
 * generic failure that contains no source names, identifiers or order text.
 */
export declare function parseOrderListingStrict(text: string): OrderListingRow[];
export {};
