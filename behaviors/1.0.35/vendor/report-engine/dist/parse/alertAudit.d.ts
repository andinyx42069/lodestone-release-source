/** PCC Alert Audit workbook adapter. All values remain local source facts. */
export declare const ALERT_AUDIT_HEADERS: readonly ["Resident Names", "Facility", "Unit", "Floor", "Effective Date", "Created Date", "Created by", "Alert Category", "Alert Description", "Alert Details", "Actions", "Actioned by", "Actioned Date", "Cleared by", "Cleared Date"];
export type AlertAuditSheets = Record<string, unknown[][]>;
export type AlertAuditAction = {
    code: string;
    name: string;
    text: string;
    raw?: string;
};
export type AlertAuditRow = {
    residentPccId: string;
    residentName: string;
    unit: string;
    floor: string;
    effectiveAt: string;
    createdAt: string;
    createdBy: string;
    category: string;
    description: string;
    followUpQuestion: string;
    responsePickList: string[];
    actions: AlertAuditAction[];
    actionedBy: string;
    actionedAt: string;
    clearedBy: string;
    clearedAt: string;
};
export type AlertAuditResult = {
    status: 'not-applicable' | 'parsed' | 'error';
    metadata: {
        facility: string;
        facilityId: string;
        facilityCode: string;
        coverage?: {
            from: string;
            to: string;
        };
    };
    rows: AlertAuditRow[];
    diagnostics: {
        code: string;
        severity: 'error';
    }[];
};
/** Parse printed timestamps without converting the report's wall clock to UTC. */
export declare function alertAuditDateTime(value: unknown): string;
/** Unknown action text is retained without promoting it to a Progress Note. */
export declare function parseAlertAuditActions(value: unknown, legend?: Record<string, string>): AlertAuditAction[];
export declare function recognizesAlertAuditWorkbook(sheets: AlertAuditSheets): boolean;
export declare function parseAlertAuditWorkbook(sheets: AlertAuditSheets): AlertAuditResult;
