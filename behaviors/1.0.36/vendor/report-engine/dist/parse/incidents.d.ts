/**
 * Incident Analysis parser (Falls slice).
 *
 * This parser only lifts source fall rows into neutral event.fall observations.
 * Other incident types stay out of scope until their canonical migrations land.
 */
import type { FamilyRecognition, ParsedReport, ParseOptions } from './types.js';
export declare const INCIDENT_ANALYSIS_RECOGNITION: FamilyRecognition;
export declare function recognizesIncidentAnalysis(text: string, options?: ParseOptions): boolean;
export declare function parseIncidentAnalysis(text: string): ParsedReport;
