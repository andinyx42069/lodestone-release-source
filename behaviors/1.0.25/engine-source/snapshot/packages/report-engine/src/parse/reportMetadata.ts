import { normalizeDate, collapseWhitespace } from './normalize.js';
import { parseCsv, normalizeHeader } from './csv.js';

export interface ReportMetadata {
  facility?: string;
  facilityId?: string;
  /** Facility Code is a separate printed namespace from Facility #/Number/ID. */
  facilityCode?: string;
  facilityIdentifiersConflict?: true;
  runDate?: string;
  /** An explicit printed Order Status selection includes closed history. */
  orderHistoryIncluded?: true;
  /** Present beside history intent only; false excludes an Active snapshot. */
  orderActiveIncluded?: boolean;
  coverage?: { from: string; to: string };
}
export interface ReportMetadataOptions {
  family?: 'behavior-monitoring' | 'orders' | 'prn-med-audit';
}

const DATE = '(?:\\d{1,2}/\\d{1,2}/\\d{4}|\\d{4}-\\d{2}-\\d{2}|(?:Jan(?:uary)?|Feb(?:ruary)?|Mar(?:ch)?|Apr(?:il)?|May|Jun(?:e)?|Jul(?:y)?|Aug(?:ust)?|Sep(?:tember)?|Oct(?:ober)?|Nov(?:ember)?|Dec(?:ember)?)\\.?\\s+\\d{1,2},?\\s+\\d{4})';

/**
 * Neutral metadata only from explicitly labelled report header fields or CSV
 * metadata columns. It never derives coverage from observation dates, revision
 * dates, filenames or the current clock. Conflicting metadata fails closed.
 * Behavior geometry already exposes the printed facility and generated time;
 * callers may use that authoritative geometry identity beside this function.
 */
export function parseReportMetadata(text: string, options: ReportMetadataOptions = {}): ReportMetadata {
  const facilities: string[] = [], facilityIds: string[] = [], facilityCodes: string[] = [], runDates: string[] = [];
  const ranges: Array<{ from: string; to: string }> = [];
  const lines = text.split(/\r?\n/).map(collapseWhitespace).filter(Boolean);
  for (const [index, line] of lines.entries()) {
    const facility = /^(?:Facility(?: Name)?|Building)\s*:\s*(.+?)(?=\s+Facility\s*(?:#|ID|Number|Code)\s*:|$)/i.exec(line);
    if (facility?.[1]) facilities.push(facility[1]);
    const facilityId = /\bFacility\s*(?:#|ID|Number)\s*:\s*((?!Facility\s*(?:Code|#|ID|Number)\s*:|User\s*:|Page\s+\d+\s+of\s+\d+\b)[A-Za-z0-9._-]+)/i.exec(line);
    if (facilityId?.[1]) facilityIds.push(facilityId[1]);
    if (/^(?:Facility(?: Name)?|Building|Facility\s*(?:Code|#|ID|Number)|User)\s*:/i.test(line))
      for (const code of line.matchAll(/\bFacility\s*Code\s*:\s*((?!Facility\s*(?:Code|#|ID|Number)\s*:|User\s*:|Page\s+\d+\s+of\s+\d+\b)[A-Za-z0-9._-]+)/gi)) facilityCodes.push(code[1]);
    const run = new RegExp(`^(?:Run Date(?:/Time)?|Report Date(?:/Time)?|Report Generated(?: At)?|Generated(?: At| On)?|Run On)\\s*:\\s*(${DATE})`, 'i').exec(line);
    if (run?.[1]) runDates.push(isoDate(run[1]));
    const range = new RegExp(`^(?:Date Range|Effective Date Range|Report Date Range|Report Period|Period)\\s*:\\s*(${DATE})\\s*(?:-|\\u2013|to|through)\\s*(${DATE})`, 'i').exec(line);
    if (range) ranges.push({ from: isoDate(range[1]), to: isoDate(range[2]) });
    // PCC can draw a footer's label and complete value as separate PDF text
    // items. Associate only the adjacent nonempty line with a colon-only label;
    // never search past unrelated text or derive coverage from charted dates.
    if (/^(?:Date Range|Effective Date Range|Report Date Range|Report Period|Period)\s*:\s*$/i.test(line)) {
      const value = new RegExp(`^(${DATE})\\s*(?:-|\\u2013|to|through)\\s*(${DATE})$`, 'i').exec(lines[index + 1] ?? '');
      ranges.push({ from: value ? isoDate(value[1]) : '', to: value ? isoDate(value[2]) : '' });
    }
  }
  // These paired labels may be printed on one line or on adjacent header rows.
  const joined = lines.join('\n');
  const paired = new RegExp(`(?:^|\\n)(?:From(?: Date)?|Start Date)\\s*:\\s*(${DATE})\\s*(?:\\n|\\s)*(?:To(?: Date)?|End Date)\\s*:\\s*(${DATE})`, 'gi');
  for (const match of joined.matchAll(paired)) ranges.push({ from: isoDate(match[1]), to: isoDate(match[2]) });

  const {header, rows} = parseCsv(text);
  const columns = new Map(header.map(x => [normalizeHeader(x).replace(/\s+/g,''), x]));
  const col = (...names: string[]): string | undefined => names.map(x=>columns.get(x)).find(Boolean);
  const facilityCol=col('facility','facilityname','building'), facilityIdCol=col('facilityid','facilitynumber','facility#'), facilityCodeCol=col('facilitycode');
  const runCol=col('reportdate','rundate','reportgeneratedat'), fromCol=col('coveragefrom','reportfrom','startdate'), toCol=col('coverageto','reportto','enddate');
  for (const row of rows) {
    if(facilityCol && row[facilityCol]) facilities.push(collapseWhitespace(row[facilityCol]));
    if(facilityIdCol && row[facilityIdCol]) facilityIds.push(collapseWhitespace(row[facilityIdCol]));
    if(facilityCodeCol && row[facilityCodeCol]) facilityCodes.push(collapseWhitespace(row[facilityCodeCol]));
    if(runCol && row[runCol]) runDates.push(isoDate(row[runCol]));
    if(fromCol && toCol && row[fromCol] && row[toCol]) ranges.push({from:isoDate(row[fromCol]),to:isoDate(row[toCol])});
  }
  const result: ReportMetadata={};
  const one=(values:string[])=>{ const unique=[...new Set(values)]; return unique.length===1 && unique[0] ? unique[0] : undefined; };
  const facility=one(facilities), facilityId=one(facilityIds), facilityCode=one(facilityCodes), runDate=one(runDates);
  if(facility) result.facility=facility;
  if(facilityId) result.facilityId=facilityId;
  if(facilityCode) result.facilityCode=facilityCode;
  if(new Set(facilityIds).size>1 || new Set(facilityCodes).size>1) result.facilityIdentifiersConflict=true;
  if(runDate) result.runDate=runDate;
  const uniqueRanges=[...new Set(ranges.map(x=>x.from && x.to && x.from<=x.to ? `${x.from}|${x.to}` : ''))];
  if(uniqueRanges.length===1 && uniqueRanges[0]) {
    const [from,to]=uniqueRanges[0].split('|');result.coverage={from,to};
  }
  if(options.family==='orders') {
    delete result.coverage;
    if(runDate) result.coverage={from:runDate,to:runDate};
    const selected = [...new Set(lines.flatMap(line => {
      const field = /^Order Status\s*:\s*(.+)$/i.exec(line);
      return field ? [field[1].toLowerCase()] : [];
    }))];
    if (selected.length === 1) {
      const parts = selected[0].split(/\s*(?:,|;|\/|\band\b)\s*/).filter(Boolean);
      const allowed = ['active', 'on hold', 'discontinued', 'completed', 'struck out', 'pending clinical review', 'pending confirmation'];
      const all = parts.length === 1 && parts[0] === 'all';
      if (all || parts.length > 0 && parts.every(part => allowed.includes(part)) && parts.some(part => ['discontinued', 'completed'].includes(part))) {
        result.orderHistoryIncluded = true;
        result.orderActiveIncluded = all || parts.includes('active');
      }
    }
  }
  return result;
}

function isoDate(value:string):string {
  let iso=normalizeDate(value);
  if(!/^\d{4}-\d{2}-\d{2}$/.test(iso)) {
    const named=/^([A-Za-z]+)\.?\s+(\d{1,2}),?\s+(\d{4})/.exec(value);
    const month=named ? ['jan','feb','mar','apr','may','jun','jul','aug','sep','oct','nov','dec'].indexOf(named[1].slice(0,3).toLowerCase())+1 : 0;
    if(!named || !month) return '';
    iso=`${named[3]}-${String(month).padStart(2,'0')}-${named[2].padStart(2,'0')}`;
  }
  const [year,month,day]=iso.split('-').map(Number);
  const date=new Date(Date.UTC(year,month-1,day));
  return date.getUTCFullYear()===year && date.getUTCMonth()===month-1 && date.getUTCDate()===day ? iso : '';
}
