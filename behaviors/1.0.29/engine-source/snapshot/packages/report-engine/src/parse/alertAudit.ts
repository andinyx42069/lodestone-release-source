/** PCC Alert Audit workbook adapter. All values remain local source facts. */
export const ALERT_AUDIT_HEADERS = ['Resident Names','Facility','Unit','Floor','Effective Date','Created Date','Created by','Alert Category','Alert Description','Alert Details','Actions','Actioned by','Actioned Date','Cleared by','Cleared Date'] as const;
export type AlertAuditSheets = Record<string, unknown[][]>;
export type AlertAuditAction = {code: string; name: string; text: string; raw?: string};
export type AlertAuditRow = {
  residentPccId: string; residentName: string; unit: string; floor: string;
  effectiveAt: string; createdAt: string; createdBy: string; category: string;
  description: string; followUpQuestion: string; responsePickList: string[];
  actions: AlertAuditAction[]; actionedBy: string; actionedAt: string; clearedBy: string; clearedAt: string;
};
export type AlertAuditResult = {
  status: 'not-applicable' | 'parsed' | 'error';
  metadata: {facility: string; facilityId: string; facilityCode: string; coverage?: {from: string; to: string}};
  rows: AlertAuditRow[];
  diagnostics: {code: string; severity: 'error'}[];
};
const text = (value: unknown): string => value == null ? '' : String(value);
const clean = (value: unknown): string => text(value).trim();
const key = (value: unknown): string => clean(value).toLowerCase().replace(/\s+/g, ' ');
const months = ['jan','feb','mar','apr','may','jun','jul','aug','sep','oct','nov','dec'];
const fullMonths = ['january','february','march','april','may','june','july','august','september','october','november','december'];
const actionNames: Record<string,string> = {PN:'Progress Note',F:'Focus',G:'Goal',I:'Intervention',T:'Task',A:'Assessment'};
const validDate = (value: string): boolean => /^\d{4}-\d{2}-\d{2}$/.test(value) && Number.isFinite(Date.parse(value+'T12:00:00Z')) && new Date(value+'T12:00:00Z').toISOString().slice(0,10) === value;

/** Parse printed timestamps without converting the report's wall clock to UTC. */
export function alertAuditDateTime(value: unknown): string {
  const source = clean(value);
  if (!source) return '';
  let date = '', hour = 0, minute = 0, second = 0, meridiem = '';
  const named = source.match(/^([A-Za-z]{3,9})\s+(\d{1,2}),\s*(\d{4})\s+(\d{1,2}):(\d{2})(?::(\d{2}))?\s*([AP]M)$/i);
  const iso = source.match(/^(\d{4}-\d{2}-\d{2})[ T](\d{1,2}):(\d{2})(?::(\d{2}))?$/);
  if (named) {
    const label = named[1].toLowerCase();
    const month = months.findIndex((abbreviation,index)=>label===abbreviation || label===fullMonths[index]) + 1;
    if (!month) throw new Error('ALERT_AUDIT_DATE_INVALID');
    date = named[3]+'-'+String(month).padStart(2,'0')+'-'+named[2].padStart(2,'0');
    hour = Number(named[4]); minute = Number(named[5]); second = Number(named[6] || 0); meridiem = named[7].toUpperCase();
  } else if (iso) {
    date = iso[1]; hour = Number(iso[2]); minute = Number(iso[3]); second = Number(iso[4] || 0);
  } else throw new Error('ALERT_AUDIT_DATE_INVALID');
  if (!validDate(date) || minute > 59 || second > 59 || (meridiem ? hour < 1 || hour > 12 : hour > 23)) throw new Error('ALERT_AUDIT_DATE_INVALID');
  if (meridiem) hour = hour % 12 + (meridiem === 'PM' ? 12 : 0);
  return date+'T'+[hour,minute,second].map(n=>String(n).padStart(2,'0')).join(':');
}

function detailValue(details: string, label: string, rest = false): string {
  const expression = new RegExp('(?:^|;)\\s*'+label+'\\s*:\\s*'+(rest?'([\\s\\S]*)':'([^;]*)'), 'i');
  return details.match(expression)?.[1]?.trim() || '';
}

/** Unknown action text is retained without promoting it to a Progress Note. */
export function parseAlertAuditActions(value: unknown, legend: Record<string,string> = actionNames): AlertAuditAction[] {
  const source = text(value);
  if (!source.trim()) return [];
  const matches = [...source.matchAll(/(?:^|[\r\n;])\s*(PN|F|G|I|T|A)\s*:/g)];
  if (!matches.length) return [{code:'',name:'',text:source,raw:source}];
  const result: AlertAuditAction[] = [];
  const prefix = source.slice(0,matches[0].index).trim();
  if (prefix) result.push({code:'',name:'',text:prefix,raw:prefix});
  matches.forEach((match,index)=>{
    const end = index+1 < matches.length ? matches[index+1].index! : source.length;
    const raw = source.slice(match.index!,end).replace(/^[\r\n;]+/,'').trim();
    const content = raw.replace(/^(?:PN|F|G|I|T|A)\s*:\s*/, '');
    const code = match[1];
    if (code === 'PN') {
      const note = content.match(/^Note\s+Text\s*:\s*([\s\S]*)$/i);
      if (note && note[1].trim()) result.push({code,name:'Progress Note',text:note[1].replace(/\s+/g,' ').trim()});
      else result.push({code:'',name:'',text:raw,raw});
    } else result.push({code,name:legend[code] || actionNames[code],text:content.trim()});
  });
  return result;
}

function detailsMap(sheets: AlertAuditSheets): Map<string,string[]> {
  const values = new Map<string,string[]>();
  for (const row of sheets['Report Details'] || []) {
    const label = key(row[0]);
    if (!label) continue;
    const value = row.slice(1).map(text).filter(v=>v.trim()).join(' ').trim();
    values.set(label,[...(values.get(label)||[]),value]);
  }
  return values;
}
export function recognizesAlertAuditWorkbook(sheets: AlertAuditSheets): boolean {
  return (detailsMap(sheets).get('report name') || []).some(value=>key(value)==='alert audit report');
}

export function parseAlertAuditWorkbook(sheets: AlertAuditSheets): AlertAuditResult {
  const result: AlertAuditResult = {status:'not-applicable',metadata:{facility:'',facilityId:'',facilityCode:''},rows:[],diagnostics:[]};
  if (!recognizesAlertAuditWorkbook(sheets)) return result;
  const fail = (code: string): AlertAuditResult => ({...result,status:'error',rows:[],diagnostics:[{code,severity:'error'}]});
  const metadata = detailsMap(sheets);
  if (new Set((metadata.get('report name') || []).map(key).filter(Boolean)).size > 1) return fail('ALERT_AUDIT_REPORT_CONFLICT');
  const get = (label: string): string => (metadata.get(label)||[]).find(Boolean) || '';
  const conflicting = ['facility name','facility #','facility code'].some(label=>new Set((metadata.get(label)||[]).filter(Boolean)).size>1);
  if (conflicting) return fail('ALERT_AUDIT_FACILITY_CONFLICT');
  result.metadata = {facility:get('facility name'),facilityId:get('facility #'),facilityCode:get('facility code')};
  const table = sheets.Data;
  if (!table?.length || !ALERT_AUDIT_HEADERS.every((label,index)=>key(table[0]?.[index])===key(label)) || table[0].slice(15).some(v=>clean(v))) return fail('ALERT_AUDIT_HEADERS_REQUIRED');
  const filters = (metadata.get('filters') || []).join('\n');
  const ranges = [...filters.matchAll(/Date\s+range\s*:\s*(\d{4}-\d{2}-\d{2})\s+to\s+(\d{4}-\d{2}-\d{2})/gi)];
  if (!ranges.length || ranges.some(range=>!validDate(range[1]) || !validDate(range[2]) || range[1]>range[2]) || new Set(ranges.map(range=>range[1]+'|'+range[2])).size!==1) return fail('ALERT_AUDIT_COVERAGE_REQUIRED');
  result.metadata.coverage = {from:ranges[0][1],to:ranges[0][2]};
  if (!result.metadata.facility) return fail('ALERT_AUDIT_FACILITY_REQUIRED');
  const legend = {...actionNames};
  for (const row of sheets.Legend || []) {
    const code = clean(row[1]);
    if (Object.prototype.hasOwnProperty.call(actionNames,code) && key(row[0])===key(actionNames[code])) legend[code]=clean(row[0]);
  }
  for (const values of table.slice(1)) {
    const details = text(values[9]);
    if (!/Task\s+Description\s*:\s*Behavior\s+Monitoring\b/i.test(details)) continue;
    const resident = clean(values[0]).match(/^(.*?)\s*\(([A-Za-z0-9][A-Za-z0-9._-]*)\)\s*$/);
    if (!resident || !resident[1].trim()) return fail('ALERT_AUDIT_RESIDENT_INVALID');
    let effectiveAt, createdAt, actionedAt, clearedAt;
    try {
      effectiveAt=alertAuditDateTime(values[4]); createdAt=alertAuditDateTime(values[5]);
      actionedAt=alertAuditDateTime(values[12]); clearedAt=alertAuditDateTime(values[14]);
    } catch { return fail('ALERT_AUDIT_DATE_INVALID'); }
    if (!effectiveAt || !createdAt) return fail('ALERT_AUDIT_DATE_INVALID');
    if (effectiveAt.slice(0,10)<result.metadata.coverage.from || effectiveAt.slice(0,10)>result.metadata.coverage.to) return fail('ALERT_AUDIT_COVERAGE_CONFLICT');
    if (!clean(values[8])) return fail('ALERT_AUDIT_DESCRIPTION_REQUIRED');
    result.rows.push({residentPccId:resident[2],residentName:resident[1].trim(),unit:text(values[2]),floor:text(values[3]),
      effectiveAt,createdAt,createdBy:text(values[6]),category:text(values[7]),description:text(values[8]),
      followUpQuestion:detailValue(details,'Follow\\s+Up\\s+Question'),
      responsePickList:detailValue(details,'Response\\s+Pick\\s+List',true).split(';').map(v=>v.trim()).filter(Boolean),
      actions:parseAlertAuditActions(values[10],legend),actionedBy:text(values[11]),actionedAt,clearedBy:text(values[13]),clearedAt});
  }
  result.status='parsed';
  return result;
}
