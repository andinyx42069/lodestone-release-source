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
export function parseCsv(value: string): CsvTable {
  const grid = toGrid(value);
  const header = grid[0] || [];

  const rows = grid.slice(1).map((cells) => {
    const record: Record<string, string> = {};
    header.forEach((key, index) => {
      record[key] = cells[index] ?? '';
    });
    return record;
  });

  return { header, rows };
}

/** Tokenize CSV text into a 2-D grid of raw cell strings. */
export function toGrid(value: string): string[][] {
  const grid: string[][] = [];
  let field = '';
  let row: string[] = [];
  let inQuotes = false;

  for (let index = 0; index < value.length; index += 1) {
    const char = value[index];
    const next = value[index + 1];

    if (char === '"' && inQuotes && next === '"') {
      field += '"';
      index += 1;
      continue;
    }

    if (char === '"') {
      inQuotes = !inQuotes;
      continue;
    }

    if (char === ',' && !inQuotes) {
      row.push(field);
      field = '';
      continue;
    }

    if ((char === '\n' || char === '\r') && !inQuotes) {
      if (char === '\r' && next === '\n') {
        index += 1;
      }
      row.push(field);
      field = '';
      if (row.some((cell) => cell.length > 0)) {
        grid.push(row);
      }
      row = [];
      continue;
    }

    field += char;
  }

  if (field.length > 0 || row.length > 0) {
    row.push(field);
    if (row.some((cell) => cell.length > 0)) {
      grid.push(row);
    }
  }

  return grid;
}

/** Read a value from a row by any of the given header aliases (loose match). */
export function readAlias(
  row: Record<string, string>,
  aliases: readonly string[]
): string {
  for (const alias of aliases) {
    if (row[alias] != null && row[alias] !== '') {
      return row[alias].trim();
    }
    const normalizedAlias = normalizeHeader(alias);
    const key = Object.keys(row).find(
      (candidate) => normalizeHeader(candidate) === normalizedAlias
    );
    if (key && row[key]) {
      return row[key].trim();
    }
  }
  return '';
}

/** Normalize a header/anchor for loose comparison. */
export function normalizeHeader(value: string): string {
  return value.toLowerCase().replace(/#/g, ' number ').replace(/[^a-z0-9]+/g, ' ').trim();
}
