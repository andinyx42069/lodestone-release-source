/**
 * Nutrition + Weight/Vitals parser (domain: nutrition plus source context).
 *
 * The Nutrition Report branch emits resident nutrition-risk observations from
 * source-provided report rows. The Weight & Vitals branch emits only the
 * measurement values PCC printed. Vital thresholds/warnings remain source
 * fields; this parser does not interpret them or create workflow decisions.
 */
import type { FamilyRecognition, ParsedReport, ParseOptions } from './types.js';
export declare const NUTRITION_RECOGNITION: FamilyRecognition;
/** True when text / filename looks like Nutrition or Weight & Vitals. */
export declare function recognizesNutrition(text: string, options?: ParseOptions): boolean;
/** Parse Nutrition Report CSV or Weight & Vitals extracted text. */
export declare function parseNutrition(text: string): ParsedReport;
