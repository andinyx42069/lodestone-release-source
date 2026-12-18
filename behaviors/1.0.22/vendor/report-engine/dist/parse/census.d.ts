/**
 * Detailed Census parser (domain: census).
 *
 * Source: PCC Detailed Census export. This parser keeps to neutral ADT and
 * care-context observations only. Grid date columns are the source of truth for
 * hospital/out-of-building and discharge statuses; action codes identify
 * admission/readmission event rows when printed ADT date columns are absent.
 */
import type { FamilyRecognition, ParsedReport, ParseOptions } from './types.js';
export declare const DETAILED_CENSUS_RECOGNITION: FamilyRecognition;
/** True when the text / filename looks like a PCC Detailed Census export. */
export declare function recognizesDetailedCensus(text: string, options?: ParseOptions): boolean;
/** Parse a PCC Detailed Census CSV/text export into neutral census candidates. */
export declare function parseDetailedCensus(text: string): ParsedReport;
