export interface ReportMetadata {
    facility?: string;
    facilityId?: string;
    /** Facility Code is a separate printed namespace from Facility #/Number/ID. */
    facilityCode?: string;
    facilityIdentifiersConflict?: true;
    runDate?: string;
    /** An explicit printed Order Status selection includes closed history. */
    orderHistoryIncluded?: true;
    /** Present beside history intent only; false excludes an Active snapshot. */
    orderActiveIncluded?: boolean;
    coverage?: {
        from: string;
        to: string;
    };
}
export interface ReportMetadataOptions {
    family?: 'behavior-monitoring' | 'orders' | 'prn-med-audit';
}
/**
 * Neutral metadata only from explicitly labelled report header fields or CSV
 * metadata columns. It never derives coverage from observation dates, revision
 * dates, filenames or the current clock. Conflicting metadata fails closed.
 * Behavior geometry already exposes the printed facility and generated time;
 * callers may use that authoritative geometry identity beside this function.
 */
export declare function parseReportMetadata(text: string, options?: ReportMetadataOptions): ReportMetadata;
