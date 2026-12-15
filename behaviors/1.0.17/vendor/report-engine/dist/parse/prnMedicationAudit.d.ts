/**
 * PRN Medication Audit parser (domain: pain).
 *
 * PCC's PDF text extractor emits a flat line stream. Rows are reconstructed
 * here from resident anchors because that is text-to-meaning work owned by the
 * report engine. The canonical observation deliberately carries only the
 * printed follow-up status, isolated medication name, psychotropic class and an
 * opaque medication reference. Full schedule text, staff names and narrative
 * are not lifted into the observation.
 */
import type { FamilyRecognition, ParsedReport, ParseOptions, ParseWarning } from './types.js';
export declare const PRN_RECOGNITION: FamilyRecognition;
declare const FOLLOW_UP_STATUSES: readonly ["Effective", "Ineffective", "Unknown"];
type PrnFollowUpStatus = (typeof FOLLOW_UP_STATUSES)[number];
export type PrnSourceRow = {
    residentName: string;
    residentKey: string;
    administeredDateTime: string;
    administeredDateTimeIso: string;
    /** Whole printed identity scalar; hashed into medRef, never a clinical date. */
    orderEffectiveStart: string;
    schedule: string;
    followUpStatus: PrnFollowUpStatus;
    followUpStatusSource: 'printed' | 'absent';
    rowIndex: number;
};
/**
 * Recognize from report content only. Filenames are intentionally ignored:
 * source-system exports can be renamed before intake.
 */
export declare function recognizesPrn(text: string, _options?: ParseOptions): boolean;
/** Parse a PCC PRN Medication Audit PDF text stream into neutral observations. */
export declare function parsePrn(text: string): ParsedReport;
/** Shared canonical projection; geometry validates its complete source first. */
export declare function buildPrnReport(rows: readonly PrnSourceRow[], warnings?: ParseWarning[]): ParsedReport;
export {};
