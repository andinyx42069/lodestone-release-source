/**
 * Deterministic, timezone-safe text/date helpers shared across parsers.
 * We never use `new Date(raw)` for day resolution — timezone offsets can shift
 * the calendar day and would make golden-master output non-portable.
 */
/**
 * Resolve a printed date into ISO `yyyy-mm-dd`. Handles the common export
 * formats (M/D/YYYY, MM/DD/YYYY, YYYY-MM-DD, optionally trailing time). Returns
 * the raw trimmed string unchanged when it can't be confidently resolved, so no
 * information is lost. Two-digit years map to 2000-2099.
 */
export declare function normalizeDate(value: string): string;
export declare function collapseWhitespace(value: string): string;
export declare function slug(value: string): string;
export declare function truncate(value: string, max?: number): string;
