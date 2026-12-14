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
export function normalizeDate(value: string): string {
  const raw = collapseWhitespace(value);
  if (!raw) return '';

  const isoMatch = /^(\d{4})-(\d{1,2})-(\d{1,2})/.exec(raw);
  if (isoMatch) {
    return `${isoMatch[1]}-${pad2(isoMatch[2])}-${pad2(isoMatch[3])}`;
  }

  const usMatch = /^(\d{1,2})[/-](\d{1,2})[/-](\d{2,4})/.exec(raw);
  if (usMatch) {
    const year = usMatch[3].length === 2 ? `20${usMatch[3]}` : usMatch[3];
    return `${year}-${pad2(usMatch[1])}-${pad2(usMatch[2])}`;
  }

  return raw;
}

export function collapseWhitespace(value: string): string {
  return value.replace(/\s+/g, ' ').trim();
}

export function slug(value: string): string {
  return collapseWhitespace(value)
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
}

export function truncate(value: string, max = 200): string {
  const clean = collapseWhitespace(value);
  return clean.length > max ? `${clean.slice(0, max - 1)}…` : clean;
}

function pad2(value: string): string {
  return value.length === 1 ? `0${value}` : value;
}
