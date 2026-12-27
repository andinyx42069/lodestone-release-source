/**
 * Parser entry point. Detects the report family, then dispatches to the
 * matching domain parser and returns neutral review candidates.
 *
 * Implemented families plug in here one by one with golden fixtures. The
 * engine stays neutral: no agenda, ActionItem, or persistence behavior.
 */

import { recognizesDetailedCensus, parseDetailedCensus } from './census.js';
import { recognizesDiagnosis, parseDiagnosis } from './diagnosis.js';
import {
  recognizesBehaviorMonitoring,
  recognizesProgressNotes,
  parseBehaviorMonitoring,
  parseBehaviorMonitoringGeometry,
  parseProgressNotes,
} from './behavior.js';
import { recognizesIncidentAnalysis, parseIncidentAnalysis } from './incidents.js';
import { recognizesInfection, parseInfectionLineList } from './infection.js';
import { recognizesNutrition, parseNutrition } from './nutrition.js';
import { recognizesOrders, parseOrders } from './orders.js';
import { recognizesPrn, parsePrn } from './prnMedicationAudit.js';
import { recognizesSkinWound, parseSkinWound } from './skinWound.js';
import type { ParsedReport, ParseOptions, ReportFamily } from './types.js';

export * from './types.js';
export * from './alertAudit.js';
export { parseCsv, toGrid, readAlias, normalizeHeader } from './csv.js';
export { normalizeDate, slug } from './normalize.js';
export {
  parseBehaviorMonitoring,
  parseBehaviorMonitoringGeometry,
  parseProgressNotes,
  recognizesBehaviorMonitoring,
  recognizesProgressNotes,
  BEHAVIOR_MONITORING_RECOGNITION,
  PROGRESS_NOTES_RECOGNITION,
} from './behavior.js';
export * from './behaviorGeometry.js';
export {
  parseDetailedCensus,
  recognizesDetailedCensus,
  DETAILED_CENSUS_RECOGNITION,
} from './census.js';
export {
  parseDiagnosis,
  recognizesDiagnosis,
  DIAGNOSIS_RECOGNITION,
} from './diagnosis.js';
export {
  parseOrders,
  parseOrderListingRows,
  parseOrderListingStrict,
  recognizesOrders,
  ORDERS_RECOGNITION,
} from './orders.js';
export type { OrderListingRow } from './orders.js';
export * from './orderGeometry.js';
export {
  DEFAULT_SHIFT_SUMMARY_CONFIG,
  cleanShiftLocationLabel,
  mergeShiftOrders,
  normalizeShiftSummaryLines,
  parseShiftOrders,
  parseShiftSummary,
  recognizesShiftSummary,
  summarizeShiftDispositions,
} from './shiftSummary.js';
export type {
  ShiftDisposition,
  ShiftEmptyLocation,
  ShiftException,
  ShiftMovement,
  ShiftNote,
  ShiftOrder,
  ShiftOrdersMeta,
  ShiftOrdersModel,
  ShiftResident,
  ShiftSeverity,
  ShiftSummaryConfig,
  ShiftSummaryConfigOverride,
  ShiftSummaryModel,
  ShiftSummaryThresholds,
} from './shiftSummary.js';
export {
  parsePrn,
  recognizesPrn,
  PRN_RECOGNITION,
} from './prnMedicationAudit.js';
export {
  parseIncidentAnalysis,
  recognizesIncidentAnalysis,
  INCIDENT_ANALYSIS_RECOGNITION,
} from './incidents.js';
export {
  parseInfectionLineList,
  recognizesInfection,
  INFECTION_RECOGNITION,
} from './infection.js';
export {
  parseNutrition,
  recognizesNutrition,
  NUTRITION_RECOGNITION,
} from './nutrition.js';
export {
  parseSkinWound,
  recognizesSkinWound,
  SKIN_WOUND_RECOGNITION,
} from './skinWound.js';

/** The three supported intake families, recognized from content alone. */
export function classifyReportContent(text: string): 'behaviors' | 'orders' | 'prn' | null {
  if (recognizesPrn(text)) return 'prn';
  if (recognizesOrders(text)) return 'orders';
  if (recognizesBehaviorMonitoring(text)) return 'behaviors';
  return null;
}

/** Detect which report family a piece of text belongs to. */
export function detectReportFamily(text: string, options: ParseOptions = {}): ReportFamily {
  if (recognizesDetailedCensus(text, options)) {
    return 'detailed-census';
  }
  if (recognizesDiagnosis(text, options)) {
    return 'diagnosis';
  }
  if (recognizesPrn(text, options)) {
    return 'prn-med-audit';
  }
  if (recognizesOrders(text, options)) {
    return 'orders';
  }
  if (recognizesIncidentAnalysis(text, options)) {
    return 'incident-analysis';
  }
  if (recognizesBehaviorMonitoring(text, options)) {
    return 'behavior-monitoring';
  }
  if (recognizesProgressNotes(text, options)) {
    return 'progress-notes';
  }
  if (recognizesSkinWound(text, options)) {
    return 'skin-wound';
  }
  if (recognizesInfection(text, options)) {
    return 'infection-line-list';
  }
  if (recognizesNutrition(text, options)) {
    return 'nutrition';
  }
  return 'unknown';
}

/**
 * Parse report text into a neutral report. When the family can't be recognized
 * the result is an empty `unknown` report with a single warning — never a throw.
 */
export function parseReport(text: string, options: ParseOptions = {}): ParsedReport {
  const family = detectReportFamily(text, options);

  switch (family) {
    case 'detailed-census':
      return parseDetailedCensus(text);
    case 'diagnosis':
      return parseDiagnosis(text);
    case 'orders':
      return parseOrders(text);
    case 'prn-med-audit':
      return parsePrn(text);
    case 'incident-analysis':
      return parseIncidentAnalysis(text);
    case 'behavior-monitoring':
      return options.behaviorGeometry
        ? parseBehaviorMonitoringGeometry(options.behaviorGeometry)
        : parseBehaviorMonitoring(text);
    case 'progress-notes':
      return parseProgressNotes(text);
    case 'infection-line-list':
      return parseInfectionLineList(text, options);
    case 'skin-wound':
      return parseSkinWound(text, options);
    case 'nutrition':
      return parseNutrition(text);
    default:
      return {
        family: 'unknown',
        domain: null,
        rowCount: 0,
        rows: [],
        observations: [],
        warnings: [
          {
            code: 'report.family-unrecognized',
            message: 'Report family was not recognized; no domain parser ran.',
          },
        ],
      };
  }
}
