import type { FamilyRecognition, ParsedReport, ParseOptions } from './types.js';
export declare const SKIN_WOUND_RECOGNITION: FamilyRecognition;
export declare function recognizesSkinWound(text: string, options?: ParseOptions): boolean;
export declare function parseSkinWound(text: string, options?: ParseOptions): ParsedReport;
