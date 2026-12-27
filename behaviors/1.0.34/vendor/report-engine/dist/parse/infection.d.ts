/**
 * Infection Line List parser (domain: infection).
 *
 * Source: PCC "Infection (enterprise surveillance)" / McGeer-NHSN line list.
 * Presence-check only (per the facility mapping baseline): one review candidate
 * per surveilled infection. We lift resident / onset / site / organism /
 * antibiotic as printed and classify the site to a coarse, non-diagnostic
 * bucket. We never assert a diagnosis or infer clinical meaning.
 */
import type { FamilyRecognition, ParsedReport, ParseOptions } from './types.js';
export declare const INFECTION_RECOGNITION: FamilyRecognition;
/** True when the given CSV text / filename looks like an infection line list. */
export declare function recognizesInfection(text: string, options?: ParseOptions): boolean;
/** Parse an infection line list (CSV text) into neutral review candidates. */
export declare function parseInfectionLineList(text: string, options?: ParseOptions): ParsedReport;
