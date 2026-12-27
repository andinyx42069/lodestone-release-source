/**
 * Governed 24/72-hour summary projection.
 *
 * This module owns the deterministic extraction and review-bucket rules used by
 * the Shift Report workspace. It has no DOM, authentication, network, logging,
 * persistence, or product-route dependencies. Source text and note bodies stay
 * in the caller's memory and can be discarded by releasing the returned model.
 */
export type ShiftSeverity = 'high' | 'moderate' | 'low';
export type ShiftDisposition = 'exception' | 'flagged' | 'read' | 'routine';
export interface ShiftSummaryThresholds {
    tempHigh: number;
    tempHighUrgent: number;
    tempLowUrgent: number;
    sbpHigh: number;
    sbpLow: number;
    sbpLowUrgent: number;
    dbpHigh: number;
    dbpLow: number;
    hrHigh: number;
    hrHighUrgent: number;
    hrLow: number;
    hrLowUrgent: number;
    rrHigh: number;
    rrHighUrgent: number;
    rrLow: number;
    spo2Low: number;
    spo2LowUrgent: number;
    gluLow: number;
    gluLowUrgent: number;
    gluHigh: number;
    gluHighUrgent: number;
    painNumeric: number;
    painPAINAD: number;
    fallRiskAtRisk: number;
    inrCrit: number;
}
export interface ShiftSummaryConfig {
    thresholds: ShiftSummaryThresholds;
    exceptionNoteTypes: Record<string, string>;
    routineTypes: readonly string[];
    phrases: readonly string[];
    pendingStatuses: readonly string[];
    antibioticLexicon: readonly string[];
}
export type ShiftSummaryConfigOverride = Partial<Omit<ShiftSummaryConfig, 'thresholds'>> & {
    thresholds?: Partial<ShiftSummaryThresholds>;
};
export interface ShiftException {
    category: string;
    categoryLabel: string;
    severity: ShiftSeverity;
    detail: string;
    source: string;
    count?: number;
    cluster?: string;
    noteBody?: string;
    noteAuthor?: string;
    noteType?: string;
    noteTimestamp?: string;
}
export interface ShiftNote {
    timestamp: string;
    author: string;
    type: string;
    body: string;
    disposition: ShiftDisposition;
    phrases?: string[];
    reason?: string;
}
export interface ShiftOrder {
    text: string;
    category: string;
    status: string;
    revisionDate: string;
    supplyLastOrderDate: string;
    supplyReorder: string;
}
export interface ShiftResident {
    unit: string;
    room: string;
    bed: string;
    name: string;
    residentId: string;
    tags: Set<string>;
    exceptions: ShiftException[];
    advisoryFlags: string[];
    reads: ShiftNote[];
    flaggedReads: ShiftNote[];
    routine: ShiftNote[];
    noteCount: number;
    vitals: Record<string, string>;
    allNotes: ShiftNote[];
    orders?: ShiftOrder[];
    orderChanges?: ShiftOrder[];
    inOrdersFeed?: boolean;
}
export interface ShiftMovement {
    name: string;
    residentId: string;
    date: string;
    location: string;
}
export interface ShiftEmptyLocation {
    unit: string;
    location: string;
}
export interface ShiftOrdersMeta {
    asOfDate?: string;
    asOfTime?: string;
    asOfIso?: string;
    range?: string;
    statusFilter?: string;
    total: number;
    statusCounts: Record<string, number>;
}
export interface ShiftOrdersModel {
    meta: ShiftOrdersMeta;
    byResidentId: Record<string, {
        name: string;
        orders: ShiftOrder[];
    }>;
    unparsedLineCount: number;
}
export interface ShiftSummaryModel {
    meta: {
        facility: string;
        type: string;
        window: string;
    };
    partial: boolean;
    admissions: ShiftMovement[];
    discharges: ShiftMovement[];
    leaves: ShiftMovement[];
    returns: ShiftMovement[];
    residents: ShiftResident[];
    emptyLocations: ShiftEmptyLocation[];
    emptyLocationsSeen: boolean;
    emptyLocationsDate: string;
    inventory: Record<string, number>;
    advisoryFlagCounts: Record<string, number>;
    unparsedLineCount: number;
    notesTotal: number;
    ordersMeta?: ShiftOrdersMeta;
    ordersStale?: boolean;
    ordersMatched?: number;
    ordersChanges?: number;
    ordersUnmatchedFeed?: number;
}
export declare const DEFAULT_SHIFT_SUMMARY_CONFIG: Readonly<ShiftSummaryConfig>;
export declare function recognizesShiftSummary(text: string): boolean;
export declare function normalizeShiftSummaryLines(input: string | readonly string[]): string[];
export declare function parseShiftSummary(input: string | readonly string[], override?: ShiftSummaryConfigOverride): ShiftSummaryModel;
export declare function parseShiftOrders(input: string | readonly string[]): ShiftOrdersModel;
export declare function mergeShiftOrders(source: ShiftSummaryModel, orders: ShiftOrdersModel, override?: ShiftSummaryConfigOverride): ShiftSummaryModel;
export declare function summarizeShiftDispositions(model: ShiftSummaryModel): Record<ShiftDisposition, number>;
export declare function cleanShiftLocationLabel(value: string): string;
