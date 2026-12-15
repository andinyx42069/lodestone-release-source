/**
 * Behavior parsers.
 *
 * Behavior Monitoring needs coordinate-derived checkmark selections; plain PDF
 * text alone does not carry enough source truth. Progress Notes behavior notes
 * are lifted as bounded verbatim context only and are never semantically parsed.
 */
import type { BehaviorPdfGeometryDocument } from './behaviorGeometry.js';
import type { FamilyRecognition, ParsedReport, ParseOptions } from './types.js';
export declare const BEHAVIOR_MONITORING_RECOGNITION: FamilyRecognition;
export declare const PROGRESS_NOTES_RECOGNITION: FamilyRecognition;
export declare function recognizesBehaviorMonitoring(text: string, options?: ParseOptions): boolean;
export declare function recognizesProgressNotes(text: string, options?: ParseOptions): boolean;
export declare function parseBehaviorMonitoring(text: string): ParsedReport;
export declare function parseBehaviorMonitoringGeometry(document: BehaviorPdfGeometryDocument): ParsedReport;
export declare function parseProgressNotes(text: string): ParsedReport;
