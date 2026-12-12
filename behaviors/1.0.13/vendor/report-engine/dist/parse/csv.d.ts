/**
 * Pure CSV tokenizer. Ported from the QAPI Compass config-driven parser
 * (RFC-4180-ish: quoted fields, escaped double-quotes, CR/LF/CRLF rows).
 * No dependencies, no I/O — safe for the offline standalone survivor.
 */
export interface CsvTable {
    header: string[];
    rows: Array<Record<string, string>>;
}
/** Split raw CSV text into a header row + record objects keyed by header. */
export declare function parseCsv(value: string): CsvTable;
/** Tokenize CSV text into a 2-D grid of raw cell strings. */
export declare function toGrid(value: string): string[][];
/** Read a value from a row by any of the given header aliases (loose match). */
export declare function readAlias(row: Record<string, string>, aliases: readonly string[]): string;
/** Normalize a header/anchor for loose comparison. */
export declare function normalizeHeader(value: string): string;
