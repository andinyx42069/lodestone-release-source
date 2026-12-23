/**
 * Parser entry point. Detects the report family, then dispatches to the
 * matching domain parser and returns neutral review candidates.
 *
 * Implemented families plug in here one by one with golden fixtures. The
 * engine stays neutral: no agenda, ActionItem, or persistence behavior.
 */
import type { ParsedReport, ParseOptions, ReportFamily } from './types.js';
export * from './types.js';
export * from './alertAudit.js';
export { parseCsv, toGrid, readAlias, normalizeHeader } from './csv.js';
export { normalizeDate, slug } from './normalize.js';
export { parseBehaviorMonitoring, parseBehaviorMonitoringGeometry, parseProgressNotes, recognizesBehaviorMonitoring, recognizesProgressNotes, BEHAVIOR_MONITORING_RECOGNITION, PROGRESS_NOTES_RECOGNITION, } from './behavior.js';
export * from './behaviorGeometry.js';
export { parseDetailedCensus, recognizesDetailedCensus, DETAILED_CENSUS_RECOGNITION, } from './census.js';
export { parseDiagnosis, recognizesDiagnosis, DIAGNOSIS_RECOGNITION, } from './diagnosis.js';
export { parseOrders, parseOrderListingRows, parseOrderListingStrict, recognizesOrders, ORDERS_RECOGNITION, } from './orders.js';
export type { OrderListingRow } from './orders.js';
export * from './orderGeometry.js';
export { DEFAULT_SHIFT_SUMMARY_CONFIG, cleanShiftLocationLabel, mergeShiftOrders, normalizeShiftSummaryLines, parseShiftOrders, parseShiftSummary, recognizesShiftSummary, summarizeShiftDispositions, } from './shiftSummary.js';
export type { ShiftDisposition, ShiftEmptyLocation, ShiftException, ShiftMovement, ShiftNote, ShiftOrder, ShiftOrdersMeta, ShiftOrdersModel, ShiftResident, ShiftSeverity, ShiftSummaryConfig, ShiftSummaryConfigOverride, ShiftSummaryModel, ShiftSummaryThresholds, } from './shiftSummary.js';
export { parsePrn, recognizesPrn, PRN_RECOGNITION, } from './prnMedicationAudit.js';
export { parseIncidentAnalysis, recognizesIncidentAnalysis, INCIDENT_ANALYSIS_RECOGNITION, } from './incidents.js';
export { parseInfectionLineList, recognizesInfection, INFECTION_RECOGNITION, } from './infection.js';
export { parseNutrition, recognizesNutrition, NUTRITION_RECOGNITION, } from './nutrition.js';
export { parseSkinWound, recognizesSkinWound, SKIN_WOUND_RECOGNITION, } from './skinWound.js';
/** The three supported intake families, recognized from content alone. */
export declare function classifyReportContent(text: string): 'behaviors' | 'orders' | 'prn' | null;
/** Detect which report family a piece of text belongs to. */
export declare function detectReportFamily(text: string, options?: ParseOptions): ReportFamily;
/**
 * Parse report text into a neutral report. When the family can't be recognized
 * the result is an empty `unknown` report with a single warning — never a throw.
 */
export declare function parseReport(text: string, options?: ParseOptions): ParsedReport;
