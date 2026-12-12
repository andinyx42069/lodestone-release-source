import type { FamilyRecognition, ParsedReport, ParseOptions } from './types.js';
export declare const DIAGNOSIS_RECOGNITION: FamilyRecognition;
/**
 * Diagnose by source structure, not by a convenient file name alone. This lets
 * renamed PCC exports route correctly without allowing arbitrary files named
 * "diagnosis" to bypass the column contract.
 */
export declare function recognizesDiagnosis(text: string, options?: ParseOptions): boolean;
export declare function parseDiagnosis(text: string): ParsedReport;
