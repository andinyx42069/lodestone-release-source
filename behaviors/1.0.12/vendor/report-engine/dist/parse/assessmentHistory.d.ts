import type { FamilyRecognition, ParsedReport, ParseOptions, ParseWarning } from './types.js';
export interface AssessmentHistorySourceRow {
    residentName: string;
    residentKey: string;
    location: string;
    assessmentDate: string;
    assessmentType: string;
    status: string;
    reason: string;
    category: string;
    score: string;
    sourceRowRef: string;
}
export interface AssessmentHistorySourceParseResult {
    rows: AssessmentHistorySourceRow[];
    warnings: ParseWarning[];
}
export declare const ASSESSMENT_HISTORY_RECOGNITION: FamilyRecognition;
/**
 * Structural recognition only. This module is deliberately not registered in
 * the shared dispatcher yet; callers must import it directly while the parser
 * remains parser-only.
 */
export declare function recognizesAssessmentHistory(text: string, options?: ParseOptions): boolean;
/**
 * Lift every printed Assessment History row without assigning canonical data
 * points. This is the lossless source-table boundary used to verify projection
 * counts and fields before the configured neutral mapping is applied.
 */
export declare function parseAssessmentHistorySourceRows(text: string): AssessmentHistorySourceParseResult;
/**
 * Project configured, status-eligible scored assessments to canonical neutral
 * observations. Unmapped source rows stay available from
 * parseAssessmentHistorySourceRows; this function does not invent generic
 * clinical identities for them.
 */
export declare function parseAssessmentHistory(text: string, options?: ParseOptions): ParsedReport;
