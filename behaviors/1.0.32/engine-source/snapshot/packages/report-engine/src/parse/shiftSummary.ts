/**
 * Governed 24/72-hour summary projection.
 *
 * This module owns the deterministic extraction and review-bucket rules used by
 * the Shift Report workspace. It has no DOM, authentication, network, logging,
 * persistence, or product-route dependencies. Source text and note bodies stay
 * in the caller's memory and can be discarded by releasing the returned model.
 */

import { parseOrderListingRows } from './orders.js';

export type ShiftSeverity = 'high' | 'moderate' | 'low';
export type ShiftDisposition = 'exception' | 'flagged' | 'read' | 'routine';

export interface ShiftSummaryThresholds {
  tempHigh: number;
  tempHighUrgent: number;
  tempLowUrgent: number;
  sbpHigh: number;
  sbpLow: number;
  sbpLowUrgent: number;
  dbpHigh: number;
  dbpLow: number;
  hrHigh: number;
  hrHighUrgent: number;
  hrLow: number;
  hrLowUrgent: number;
  rrHigh: number;
  rrHighUrgent: number;
  rrLow: number;
  spo2Low: number;
  spo2LowUrgent: number;
  gluLow: number;
  gluLowUrgent: number;
  gluHigh: number;
  gluHighUrgent: number;
  painNumeric: number;
  painPAINAD: number;
  fallRiskAtRisk: number;
  inrCrit: number;
}

export interface ShiftSummaryConfig {
  thresholds: ShiftSummaryThresholds;
  exceptionNoteTypes: Record<string, string>;
  routineTypes: readonly string[];
  phrases: readonly string[];
  pendingStatuses: readonly string[];
  antibioticLexicon: readonly string[];
}

export type ShiftSummaryConfigOverride = Partial<Omit<ShiftSummaryConfig, 'thresholds'>> & {
  thresholds?: Partial<ShiftSummaryThresholds>;
};

export interface ShiftException {
  category: string;
  categoryLabel: string;
  severity: ShiftSeverity;
  detail: string;
  source: string;
  count?: number;
  cluster?: string;
  noteBody?: string;
  noteAuthor?: string;
  noteType?: string;
  noteTimestamp?: string;
}

export interface ShiftNote {
  timestamp: string;
  author: string;
  type: string;
  body: string;
  disposition: ShiftDisposition;
  phrases?: string[];
  reason?: string;
}

export interface ShiftOrder {
  text: string;
  category: string;
  status: string;
  revisionDate: string;
  supplyLastOrderDate: string;
  supplyReorder: string;
}

export interface ShiftResident {
  unit: string;
  room: string;
  bed: string;
  name: string;
  residentId: string;
  tags: Set<string>;
  exceptions: ShiftException[];
  advisoryFlags: string[];
  reads: ShiftNote[];
  flaggedReads: ShiftNote[];
  routine: ShiftNote[];
  noteCount: number;
  vitals: Record<string, string>;
  allNotes: ShiftNote[];
  orders?: ShiftOrder[];
  orderChanges?: ShiftOrder[];
  inOrdersFeed?: boolean;
}

export interface ShiftMovement {
  name: string;
  residentId: string;
  date: string;
  location: string;
}

export interface ShiftEmptyLocation {
  unit: string;
  location: string;
}

export interface ShiftOrdersMeta {
  asOfDate?: string;
  asOfTime?: string;
  asOfIso?: string;
  range?: string;
  statusFilter?: string;
  total: number;
  statusCounts: Record<string, number>;
}

export interface ShiftOrdersModel {
  meta: ShiftOrdersMeta;
  byResidentId: Record<string, { name: string; orders: ShiftOrder[] }>;
  unparsedLineCount: number;
}

export interface ShiftSummaryModel {
  meta: { facility: string; type: string; window: string };
  partial: boolean;
  admissions: ShiftMovement[];
  discharges: ShiftMovement[];
  leaves: ShiftMovement[];
  returns: ShiftMovement[];
  residents: ShiftResident[];
  emptyLocations: ShiftEmptyLocation[];
  emptyLocationsSeen: boolean;
  emptyLocationsDate: string;
  inventory: Record<string, number>;
  advisoryFlagCounts: Record<string, number>;
  unparsedLineCount: number;
  notesTotal: number;
  ordersMeta?: ShiftOrdersMeta;
  ordersStale?: boolean;
  ordersMatched?: number;
  ordersChanges?: number;
  ordersUnmatchedFeed?: number;
}

type WorkingResident = ShiftResident & {
  refusalDays: Record<string, number>;
  atRiskSeen: Set<string>;
};

type WorkingNote = {
  date: string;
  time: string;
  author: string;
  type: string;
  body: string[];
  late: boolean;
  consumed?: boolean;
};

type ExceptionHit = {
  category: string;
  severity: ShiftSeverity;
  detail: string;
  categoryLabel?: string;
  cluster?: string;
};

const CATEGORY: Record<string, readonly [string, ShiftSeverity]> = {
  fall_incident: ['Incident note', 'high'],
  resident_altercation: ['Resident-to-resident event', 'high'],
  infection_event: ['Infection note', 'moderate'],
  ipc_trigger: ['IPC case triggered', 'moderate'],
  lab_result: ['Lab result — PT/INR', 'moderate'],
  abx_start: ['Antibiotic start', 'moderate'],
  pending_order: ['Unconfirmed orders', 'moderate'],
  struck_order: ['Order struck out', 'low'],
  post_incident_review: ['IDT review', 'moderate'],
  skin_event: ['Skin/wound event', 'high'],
  new_skin_issue: ['New skin issue', 'high'],
  med_refusal: ['Medication refusals', 'moderate'],
  prn_ineffective: ['PRN ineffective', 'moderate'],
  new_order: ['New order received', 'moderate'],
  order_follow_up: ['Order-change follow-up', 'moderate'],
  severe_pain_report: ['Pain ≥7 reported', 'moderate'],
  documentation_gap: ['Documentation gap', 'moderate'],
  assessment_at_risk: ['Assessment at risk', 'low'],
  late_entry: ['Late entry', 'low'],
  vital: ['Vitals threshold', 'moderate'],
  pain_high: ['Pain threshold', 'moderate'],
  admission: ['New admission', 'low'],
};

export const DEFAULT_SHIFT_SUMMARY_CONFIG: Readonly<ShiftSummaryConfig> = Object.freeze({
  thresholds: Object.freeze({
    tempHigh: 100.4,
    tempHighUrgent: 101.5,
    tempLowUrgent: 95,
    sbpHigh: 180,
    sbpLow: 90,
    sbpLowUrgent: 80,
    dbpHigh: 110,
    dbpLow: 50,
    hrHigh: 110,
    hrHighUrgent: 130,
    hrLow: 50,
    hrLowUrgent: 40,
    rrHigh: 24,
    rrHighUrgent: 28,
    rrLow: 10,
    spo2Low: 90,
    spo2LowUrgent: 85,
    gluLow: 70,
    gluLowUrgent: 54,
    gluHigh: 300,
    gluHighUrgent: 400,
    painNumeric: 7,
    painPAINAD: 4,
    fallRiskAtRisk: 10,
    inrCrit: 4.5,
  }),
  exceptionNoteTypes: Object.freeze({
    'Incident Note': 'fall_incident',
    'IDT Note': 'post_incident_review',
    'Skin/Wound Note': 'skin_event',
    'Infection Note': 'infection_event',
    'PT/INR Result': 'lab_result',
  }),
  routineTypes: Object.freeze([
    'Orders - Administration', 'Skilled Evaluation', 'Skin Check', 'Skin Issues', 'Vitals and Pain',
    'Long Term Care Evaluation', 'OBRA', 'Braden', 'BIMS', 'Fall Risk Evaluation',
    'Transfer and Repositioning', 'Lift/Transfer', 'Bed Rail', 'Mini Nutrition', 'MINI NUTRITIONAL',
    'Restorative Nursing', 'Resident Preferences', 'Discharge GG', 'AIMS', 'PHQ', 'Social Determinants',
  ]),
  phrases: Object.freeze([
    'found on the floor', '\\bfell\\b', 'sent to (the )?(er|ed|hospital)', '\\b911\\b',
    'no notes or orders', 'hospice notified', 'new orders? received', 'non-?blanchable',
    'skin tear', 'unwitnessed', 'elopement', 'deteriorat',
    '\\b(punch|slap|kick|struck|shov\\w*|swung|lunged|spit)\\b', '\\bthreat\\w*', '\\bincident\\b',
  ]),
  pendingStatuses: Object.freeze(['Pending Confirmation', 'Pending Clinical Review']),
  antibioticLexicon: Object.freeze([
    'cephalexin', 'keflex', 'ciprofloxacin', 'cipro', 'levofloxacin', 'levaquin', 'amoxicillin',
    'augmentin', 'clavulanate', 'doxycycline', 'nitrofurantoin', 'macrobid', 'sulfamethoxazole',
    'bactrim', 'trimethoprim', 'vancomycin', 'ceftriaxone', 'rocephin', 'azithromycin',
    'zithromax', 'metronidazole', 'flagyl', 'clindamycin', 'cefpodoxime', 'cefuroxime', 'axetil',
    'cefdinir', 'linezolid', 'ertapenem', 'meropenem', 'ampicillin', 'penicillin', 'cefazolin',
  ]),
}) as Readonly<ShiftSummaryConfig>;

const RX = {
  resident: /^([A-Za-z][A-Za-z ]*?)\s+([A-Z]-\d{2,4})\s*-\s*([A-Z])\s+([^,()]+,[^()]+?)\s*\((\w+)\)\s*$/,
  note: /^(Late Entry\s*)?(\d{1,2}\/\d{1,2}\/\d{4})\s+(\d{1,2}:\d{2})\s+(.+)$/,
  flag: /((?:Systolic |Diastolic )?(?:Low|High)) of (\d+(?:\.\d+)?) exceeded;?/g,
  vital: /^(Weight|Respiration|BP|Temperature|Pulse|Blood Sugar|Height|O2 sats|Pain Level)\s+(.+)$/,
  bp: /^(\d{2,3})\s*\/\s*(\d{2,3})/,
  number: /^(\d+(?:\.\d+)?)/,
  inline: /\b(T|BP|P|R|O2)\s+(\d{2,3}(?:\/\d{2,3})?(?:\.\d+)?)\s*%?\s*-\s*(\d{1,2}\/\d{1,2}\/\d{4})\s+(\d{1,2}:\d{2})/g,
  prnIneffective: /PRN Administration was:\s*Ineffective/i,
  refusal: /\brefus(?:ed|es|ing|al)\b/i,
  newOrder: /\bnew orders? received\b/i,
  orderFollowUp: /\b(?:with|has)\s+(?:an?\s+)?order\s+to\b[\s\S]{0,300}\b(?:received|administered|given)\b[\s\S]{0,80}\b(?:dose|medication|mg|unit)s?\b/i,
  newSkin: /New skin [Ii]ssue|Progress:\s*New: new wound/,
  fallRisk: /Fall Risk Score:\s*(\d+(?:\.\d+)?)/,
  pain10: /\bpain[^.\n]{0,20}?\b(\d{1,2})\s*(?:\/\s*10|out of\s*10)\b/i,
  documentationGap: /documentation[^.\n]{0,60}incomplete|missing documentation/i,
  altercationDirect: /\baltercation\b|\bresident[- ]to[- ]resident\b/i,
  coResident: /\bco[- ]?resident\b/i,
  aggression: /\b(punch\w*|slap\w*|kick\w*|struck|swung|lunged|shov(?:e|ed|ing)|spit\w*|threat\w*|assault\w*|grabb\w*)\b/i,
  residentLetter: /\bResident ([A-Z])\b/g,
  udaAtRisk: /^\d{1,2}\/\d{1,2}\/\d{4}.*\bAt Risk\b[^0-9]*?(\d+(?:\.\d+)?)\s*$/,
  fallWatch: /72-Hour Fall Follow Up/,
  dateRange: /^Date Range\s*:\s*(.+?)\s+to\s+(.+)$/,
};

export function recognizesShiftSummary(text: string): boolean {
  const sample = text.slice(0, 12000);
  return /\b(?:24|72) Hour Summary\b/i.test(sample) &&
    /\bResident Movement\b/i.test(sample) &&
    /\bResident Summary\b/i.test(sample);
}

export function normalizeShiftSummaryLines(input: string | readonly string[]): string[] {
  const rawLines = typeof input === 'string' ? input.split(/\r?\n/) : input;
  const output: string[] = [];
  for (let line of rawLines) {
    line = line
      .replace(/(?<=[^\s\d"“”'‘])(?=(?:Late Entry\s*)?\d{1,2}\/\d{1,2}\/\d{4}\s\d{1,2}:\d{2}\s[A-Z])/g, '\n')
      .replace(/(None Entered)(?=(?:Weight|Respiration|BP|Temperature|Pulse|Blood Sugar|Height|O2 sats|Pain Level)\b)/g, '$1\n')
      .replace(/(Skin Issues:\s*\d)(?=Skin Issue: #)/g, '$1\n');
    output.push(...line.split('\n'));
  }
  return output;
}

export function parseShiftSummary(
  input: string | readonly string[],
  override: ShiftSummaryConfigOverride = {},
): ShiftSummaryModel {
  const config = resolveConfig(override);
  const model: ShiftSummaryModel = {
    meta: { facility: '', type: '', window: '' },
    partial: false,
    admissions: [],
    discharges: [],
    leaves: [],
    returns: [],
    residents: [],
    emptyLocations: [],
    emptyLocationsSeen: false,
    emptyLocationsDate: '',
    inventory: {},
    advisoryFlagCounts: {},
    unparsedLineCount: 0,
    notesTotal: 0,
  };
  const lines = normalizeShiftSummaryLines(input);
  let state: 'PRE' | 'MOVE' | 'RES' = 'PRE';
  let subsection: 'HEAD' | 'VIT' | 'POST' | 'NOTES' | 'UDA' | null = null;
  let resident: WorkingResident | null = null;
  let note: WorkingNote | null = null;
  let movementSection: 'admissions' | 'discharges' | 'leaves' | 'returns' | 'emptyLocations' | null = null;
  let emptyUnit = '';
  let pendingLate = false;

  const addException = (
    target: WorkingResident,
    category: string,
    severity: ShiftSeverity,
    detail: string,
    source: string,
    categoryLabel?: string,
  ): void => {
    target.exceptions.push({
      category,
      categoryLabel: categoryLabel || CATEGORY[category]?.[0] || category,
      severity,
      detail,
      source,
    });
  };

  const markRefusalCluster = (target: WorkingResident, day: string): void => {
    const existing = target.exceptions.find((item) => item.category === 'med_refusal' && item.cluster === day);
    if (!existing) return;
    existing.count = target.refusalDays[day];
    existing.categoryLabel = `Medication refusals ×${existing.count}`;
  };

  const closeNote = (): void => {
    if (!note || !resident) return;
    const body = note.body.join('\n');
    const noteType = note.type;
    const hits: ExceptionHit[] = [];
    const mapped = config.exceptionNoteTypes[noteType];

    if (mapped) {
      const hit: ExceptionHit = {
        category: mapped,
        severity: CATEGORY[mapped]?.[1] || 'moderate',
        detail: excerpt(body),
      };
      const inr = body.match(/INR Value::\s*([\d.]+)/i);
      if (inr) {
        const value = Number.parseFloat(inr[1]);
        hit.detail = `INR ${value}${value >= config.thresholds.inrCrit ? ` · ≥${config.thresholds.inrCrit} critical` : ''}`;
        if (value >= config.thresholds.inrCrit) hit.severity = 'high';
      }
      hits.push(hit);
    }

    if (noteType.startsWith('Orders') && RX.refusal.test(body)) {
      const day = note.date;
      resident.refusalDays[day] = (resident.refusalDays[day] || 0) + 1;
      if (resident.refusalDays[day] === 1) {
        hits.push({ category: 'med_refusal', severity: 'moderate', detail: excerpt(body, RX.refusal), cluster: day });
      } else {
        markRefusalCluster(resident, day);
        note.consumed = true;
      }
    }
    if (RX.prnIneffective.test(body)) hits.push({ category: 'prn_ineffective', severity: 'moderate', detail: excerpt(body, RX.prnIneffective) });
    if (RX.newOrder.test(body)) hits.push({ category: 'new_order', severity: 'moderate', detail: excerpt(body, RX.newOrder) });
    if (RX.orderFollowUp.test(body)) hits.push({ category: 'order_follow_up', severity: 'moderate', detail: excerpt(body, RX.orderFollowUp) });
    if (RX.newSkin.test(body)) hits.push({ category: 'new_skin_issue', severity: 'high', detail: excerpt(body, RX.newSkin) });

    const pain = body.match(RX.pain10);
    if (pain && Number(pain[1]) >= 7) {
      hits.push({ category: 'severe_pain_report', severity: 'moderate', detail: excerpt(body, RX.pain10) });
    }
    if (RX.documentationGap.test(body)) {
      hits.push({ category: 'documentation_gap', severity: 'moderate', detail: excerpt(body, RX.documentationGap) });
    }

    RX.residentLetter.lastIndex = 0;
    const residentLetters = new Set<string>();
    let residentLetter: RegExpExecArray | null;
    while ((residentLetter = RX.residentLetter.exec(body)) !== null) residentLetters.add(residentLetter[1]);
    if (RX.altercationDirect.test(body) || (RX.aggression.test(body) && (residentLetters.size >= 2 || RX.coResident.test(body)))) {
      hits.push({
        category: 'resident_altercation',
        severity: 'high',
        detail: excerpt(body, RX.aggression.test(body) ? RX.aggression : RX.altercationDirect),
      });
    }

    const fallRisk = body.match(RX.fallRisk);
    if (fallRisk && Number(fallRisk[1]) >= config.thresholds.fallRiskAtRisk) {
      hits.push({
        category: 'assessment_at_risk',
        severity: 'low',
        detail: `Fall Risk Score ${fallRisk[1]} · ≥${config.thresholds.fallRiskAtRisk}`,
      });
      resident.atRiskSeen.add('Fall Risk');
    }

    RX.inline.lastIndex = 0;
    let inline: RegExpExecArray | null;
    while ((inline = RX.inline.exec(body)) !== null) {
      const label = ({ T: 'Temperature', BP: 'BP', P: 'Pulse', R: 'Respiration', O2: 'O2 sats' } as const)[inline[1] as 'T' | 'BP' | 'P' | 'R' | 'O2'];
      let systolic: number | null = null;
      let diastolic: number | null = null;
      let value: number | null = null;
      if (inline[2].includes('/')) {
        [systolic, diastolic] = inline[2].split('/').map(Number);
      } else {
        value = Number.parseFloat(inline[2]);
      }
      for (const threshold of thresholdHits(label, systolic, diastolic, value, config.thresholds)) {
        hits.push({
          category: 'vital',
          categoryLabel: threshold.label,
          severity: threshold.severity,
          detail: `${threshold.detail} · ${inline[3]} ${inline[4]}`,
        });
      }
    }
    if (note.late) hits.push({ category: 'late_entry', severity: 'low', detail: 'Note filed as a late entry' });

    const timestamp = `${note.date} ${note.time}`;
    const source = `${timestamp} · ${note.author} · ${noteType}`;
    let disposition: ShiftDisposition;
    if (hits.length > 0 || note.consumed) {
      disposition = 'exception';
      note.consumed = true;
      for (const hit of hits) {
        resident.exceptions.push({
          category: hit.category,
          categoryLabel: hit.categoryLabel || CATEGORY[hit.category]?.[0] || hit.category,
          severity: hit.severity,
          detail: hit.detail,
          source,
          cluster: hit.cluster,
          count: 1,
          noteBody: body,
          noteAuthor: note.author,
          noteType,
          noteTimestamp: timestamp,
        });
      }
    } else {
      const phrases = matchingPhrases(body, config.phrases);
      if (phrases.length > 0) {
        disposition = 'flagged';
        resident.flaggedReads.push({ timestamp, author: note.author, type: noteType, body, phrases, disposition });
      } else if (noteType.startsWith('Orders - Administration') || config.routineTypes.some((value) => noteType.includes(value))) {
        disposition = 'routine';
        resident.routine.push({
          timestamp,
          author: note.author,
          type: noteType,
          body,
          disposition,
          reason: noteType.startsWith('Orders')
            ? 'Routine order documentation — no exception rule hits'
            : 'Scheduled assessment — no threshold hits',
        });
      } else {
        disposition = 'read';
        resident.reads.push({ timestamp, author: note.author, type: noteType, body, disposition });
      }
    }
    resident.allNotes.push({ timestamp, author: note.author, type: noteType, body, disposition });
    note = null;
  };

  for (const raw of lines) {
    const line = raw.trim();
    if (line.includes('--PROCESSING--')) model.partial = true;

    if (state === 'PRE') {
      if (!model.meta.facility && line && !/^--|% completed|Estimating|Hour Summary|Date Range/.test(line)) {
        model.meta.facility = line;
      }
      const reportType = line.match(/^(24|72) Hour Summary/);
      if (reportType) model.meta.type = `${reportType[1]}-hour`;
      const dateRange = line.match(RX.dateRange);
      if (dateRange) model.meta.window = `${dateRange[1]} → ${dateRange[2]}`;
      if (/^Resident Movement/.test(line)) {
        state = 'MOVE';
        continue;
      }
    }

    const residentMatch = line.match(RX.resident);
    if (residentMatch) {
      closeNote();
      pendingLate = false;
      resident = createResident(residentMatch);
      model.residents.push(resident);
      state = 'RES';
      subsection = 'HEAD';
      continue;
    }

    if (state === 'MOVE') {
      if (/^Admissions/.test(line)) { movementSection = 'admissions'; continue; }
      if (/^Discharges/.test(line)) { movementSection = 'discharges'; continue; }
      if (/^Residents on Leave/.test(line)) { movementSection = 'leaves'; continue; }
      if (/^Residents Returning/.test(line)) { movementSection = 'returns'; continue; }
      const emptyHeading = line.match(/^Empty Locations(?:\s*\(([^)]+)\))?\s*:?\s*$/i);
      if (emptyHeading) {
        movementSection = 'emptyLocations';
        emptyUnit = '';
        model.emptyLocationsSeen = true;
        model.emptyLocationsDate = (emptyHeading[1] || '').trim();
        continue;
      }
      if (movementSection === 'emptyLocations') {
        const unit = line.match(/^Unit:\s*(.+)$/i);
        if (unit) { emptyUnit = unit[1].trim(); continue; }
        if (/^Resident Summary\b/i.test(line)) { movementSection = null; continue; }
        if (line) model.emptyLocations.push({ unit: emptyUnit, location: line });
        continue;
      }
      if (movementSection) {
        const movement = line.match(/^([^(]+?)\s*\((\w+)\)\s+(\d{1,2}\/\d{1,2}\/\d{4})(?:\s+(.*))?$/);
        if (movement) {
          const location = (movement[4] || '').trim().replace(/\s*\b(Admissions?|Discharges?|Leave|Returns?\w*)\s*$/i, '').trim();
          model[movementSection].push({
            name: movement[1].trim(),
            residentId: movement[2],
            date: movement[3],
            location,
          });
        }
      }
      continue;
    }

    if (state !== 'RES' || !resident) continue;
    if (/^Weights and Vitals current/.test(line)) { subsection = 'VIT'; continue; }
    if (/^No Weights and Vitals/.test(line)) { subsection = 'POST'; continue; }
    if (line === 'Progress notes') { closeNote(); subsection = 'NOTES'; continue; }
    if (/^UDA completed/.test(line)) { closeNote(); subsection = 'UDA'; continue; }

    if (subsection === 'VIT') {
      const vital = line.match(RX.vital);
      if (vital) {
        const label = vital[1];
        let valueText = vital[2];
        RX.flag.lastIndex = 0;
        let advisory: RegExpExecArray | null;
        while ((advisory = RX.flag.exec(valueText)) !== null) {
          const flag = `${advisory[1]} ${advisory[2]}`;
          resident.advisoryFlags.push(flag);
          model.advisoryFlagCounts[flag] = (model.advisoryFlagCounts[flag] || 0) + 1;
        }
        RX.flag.lastIndex = 0;
        valueText = valueText.replace(RX.flag, '');
        resident.vitals[label] = /None Entered/.test(valueText) ? '—' : valueText.trim();
        if (/None Entered/.test(valueText)) continue;

        let systolic: number | null = null;
        let diastolic: number | null = null;
        let numeric: number | null = null;
        const bloodPressure = valueText.match(RX.bp);
        if (bloodPressure) {
          systolic = Number(bloodPressure[1]);
          diastolic = Number(bloodPressure[2]);
        } else {
          const number = valueText.match(RX.number);
          if (number) numeric = Number.parseFloat(number[1]);
        }
        const parenthetical = valueText.includes('(')
          ? valueText.slice(valueText.indexOf('(') + 1, valueText.lastIndexOf(')'))
          : '';
        if (label === 'Pain Level' && numeric != null) {
          const threshold = parenthetical.includes('PAINAD') ? config.thresholds.painPAINAD : config.thresholds.painNumeric;
          if (numeric >= threshold) {
            addException(resident, 'pain_high', 'moderate', `Pain ${numeric} (${parenthetical || 'Numerical'}) · ≥${threshold}`, 'Vitals block · latest shift');
          }
          continue;
        }
        for (const threshold of thresholdHits(label, systolic, diastolic, numeric, config.thresholds)) {
          addException(
            resident,
            'vital',
            threshold.severity,
            `${threshold.detail}${parenthetical ? ` (${parenthetical})` : ''}`,
            'Vitals block · latest shift',
            threshold.label,
          );
        }
      }
      continue;
    }

    if (subsection === 'NOTES') {
      if (line === 'Late Entry') { pendingLate = true; continue; }
      const noteMatch = line.match(RX.note);
      if (noteMatch) {
        const remainder = noteMatch[4];
        const separator = remainder.indexOf(' - ');
        if (separator < 0) {
          if (note) note.body.push(raw);
          else if (line) model.unparsedLineCount += 1;
          continue;
        }
        closeNote();
        model.notesTotal += 1;
        resident.noteCount += 1;
        note = {
          date: noteMatch[2],
          time: noteMatch[3],
          author: remainder.slice(0, separator).trim(),
          type: remainder.slice(separator + 3).trim(),
          body: [],
          late: Boolean(noteMatch[1]) || pendingLate,
        };
        pendingLate = false;
        model.inventory[note.type] = (model.inventory[note.type] || 0) + 1;
        continue;
      }
      if (note) note.body.push(raw);
      else if (line) model.unparsedLineCount += 1;
      continue;
    }

    if (subsection === 'UDA') {
      if (/Infection Screening Evaluation/.test(line)) {
        const scoreMatch = line.match(/(\d+(?:\.\d+)?)\s*$/);
        const score = scoreMatch ? Number.parseFloat(scoreMatch[1]) : 0;
        if (!/No IPC Case Triggered/.test(line) && (/Auto IPC Case Triggered/.test(line) || score >= 1)) {
          addException(
            resident,
            'ipc_trigger',
            'moderate',
            `Infection screening → IPC case opened${/Auto IPC Case/.test(line) ? ' (auto)' : ''}${scoreMatch ? ` · screen score ${scoreMatch[1]}` : ''}`,
            'UDA table',
            CATEGORY.ipc_trigger[0],
          );
        }
        continue;
      }
      const atRisk = line.match(RX.udaAtRisk);
      if (atRisk && !resident.atRiskSeen.has(`uda${atRisk[1]}`)) {
        const instrument = /Braden/i.test(line) ? 'Braden' : /Fall Risk/i.test(line) ? 'Fall Risk' : /MNA|NUTRITION/i.test(line) ? 'MNA' : 'Assessment';
        if (!(instrument === 'Fall Risk' && resident.atRiskSeen.has('Fall Risk'))) {
          addException(resident, 'assessment_at_risk', 'low', `${instrument} scored At Risk (${atRisk[1]})`, 'UDA table');
          resident.atRiskSeen.add(`uda${atRisk[1]}`);
        }
      }
      if (RX.fallWatch.test(line)) resident.tags.add('72-hr fall watch');
    }
  }

  closeNote();
  return model;
}

export function parseShiftOrders(
  input: string | readonly string[],
): ShiftOrdersModel {
  const lines = typeof input === 'string' ? input.split(/\r?\n/) : Array.from(input);
  const text = lines.join('\n');
  const meta: ShiftOrdersMeta = { total: 0, statusCounts: {} };
  let unparsedLineCount = 0;

  for (const raw of lines) {
    const line = raw.replace(/\f/g, '').trim();
    if (!line) continue;
    const asOfDate = line.match(/^Date:\s*([A-Za-z]{3,9} \d{1,2}, \d{4})/);
    if (asOfDate) { meta.asOfDate = asOfDate[1]; continue; }
    const asOfTime = line.match(/^Time:\s*([\d:]{5,8})/);
    if (asOfTime) { meta.asOfTime = asOfTime[1]; continue; }
    if (/^Order Status:/.test(line)) {
      meta.statusFilter = line.replace(/^Order Status:\s*/, '').replace(/\s+Order Date Range:.*$/, '');
      continue;
    }
    const range = line.match(/^(\d{2}\/\d{2}\/\d{4}) - (\d{2}\/\d{2}\/\d{4})$/);
    if (range) { meta.range = `${range[1]} – ${range[2]}`; continue; }
  }

  const sourceRows = parseOrderListingRows(text);
  const byResidentId: ShiftOrdersModel['byResidentId'] = {};
  for (const row of sourceRows) {
    if (!row.residentKey) {
      unparsedLineCount += 1;
      continue;
    }
    const order: ShiftOrder = {
      text: row.orderSummary,
      category: row.orderCategory.split(/[\s-]/)[0] || row.orderCategory,
      status: row.orderStatus,
      revisionDate: row.revisionDate,
      supplyLastOrderDate: row.supplyLastOrderDate,
      supplyReorder: row.supplyReorder,
    };
    byResidentId[row.residentKey] ||= { name: row.residentName, orders: [] };
    byResidentId[row.residentKey].orders.push(order);
    meta.total += 1;
    meta.statusCounts[order.status] = (meta.statusCounts[order.status] || 0) + 1;
  }

  const asOf = meta.asOfDate ? parsePrintedDate(`${meta.asOfDate} ${meta.asOfTime || '00:00:00'}`) : null;
  if (asOf) meta.asOfIso = asOf.toISOString();
  return { meta, byResidentId, unparsedLineCount };
}

export function mergeShiftOrders(
  source: ShiftSummaryModel,
  orders: ShiftOrdersModel,
  override: ShiftSummaryConfigOverride = {},
): ShiftSummaryModel {
  const config = resolveConfig(override);
  const model = cloneSummary(source);
  model.ordersMeta = cloneOrdersMeta(orders.meta);
  const window = summaryWindow(model.meta.window);
  const dayStart = window ? startOfDay(window.start) : null;
  const dayEnd = window ? endOfDay(window.end) : null;
  const asOf = orders.meta.asOfIso ? new Date(orders.meta.asOfIso) : null;
  model.ordersStale = Boolean(window && asOf && Number.isFinite(asOf.valueOf()) && asOf < window.end);
  let changes = 0;
  let matched = 0;

  for (const resident of model.residents) {
    const record = orders.byResidentId[resident.residentId];
    resident.inOrdersFeed = Boolean(record);
    resident.orders = record ? record.orders.map((order) => ({ ...order })) : [];
    if (record) matched += 1;
    resident.orderChanges = dayStart && dayEnd
      ? resident.orders.filter((order) => {
          const date = parsePrintedDate(order.revisionDate);
          return Boolean(date && date >= dayStart && date <= dayEnd);
        })
      : [];
    changes += resident.orderChanges.length;

    const pending = resident.orders.filter((order) => config.pendingStatuses.includes(order.status));
    if (pending.length > 0) {
      resident.exceptions.push({
        category: 'pending_order',
        categoryLabel: `Unconfirmed orders ×${pending.length}`,
        severity: 'moderate',
        detail: pending[0].text.slice(0, 140),
        source: `Orders feed · as of ${orders.meta.asOfDate || '?'}`,
        count: pending.length,
      });
    }
    for (const order of resident.orders.filter((item) => item.status === 'Struck out')) {
      resident.exceptions.push({
        category: 'struck_order',
        categoryLabel: CATEGORY.struck_order[0],
        severity: 'low',
        detail: order.text.slice(0, 140),
        source: `Orders feed · rev ${order.revisionDate || '?'}`,
        count: 1,
      });
    }
    for (const order of resident.orderChanges.filter((item) =>
      item.category === 'Pharmacy' && item.status === 'Active' &&
      config.antibioticLexicon.some((term) => new RegExp(`\\b${escapeRegex(term)}`, 'i').test(item.text)))) {
      resident.exceptions.push({
        category: 'abx_start',
        categoryLabel: CATEGORY.abx_start[0],
        severity: 'moderate',
        detail: order.text.slice(0, 140),
        source: `Orders feed · started/revised ${order.revisionDate}`,
        count: 1,
      });
    }
  }

  model.ordersMatched = matched;
  model.ordersChanges = changes;
  model.ordersUnmatchedFeed = Object.keys(orders.byResidentId)
    .filter((residentId) => !model.residents.some((resident) => resident.residentId === residentId)).length;
  return model;
}

export function summarizeShiftDispositions(model: ShiftSummaryModel): Record<ShiftDisposition, number> {
  const result: Record<ShiftDisposition, number> = { exception: 0, flagged: 0, read: 0, routine: 0 };
  for (const resident of model.residents) {
    for (const note of resident.allNotes) result[note.disposition] += 1;
  }
  return result;
}

export function cleanShiftLocationLabel(value: string): string {
  return value.replace(/^[A-Z]{2,5}\s+(?=\S)/, '');
}

function createResident(match: RegExpMatchArray): WorkingResident {
  return {
    unit: match[1].trim(),
    room: match[2],
    bed: match[3],
    name: match[4].trim(),
    residentId: match[5],
    tags: new Set<string>(),
    exceptions: [],
    advisoryFlags: [],
    reads: [],
    flaggedReads: [],
    routine: [],
    noteCount: 0,
    vitals: {},
    allNotes: [],
    refusalDays: {},
    atRiskSeen: new Set<string>(),
  };
}

function resolveConfig(override: ShiftSummaryConfigOverride): ShiftSummaryConfig {
  return {
    thresholds: { ...DEFAULT_SHIFT_SUMMARY_CONFIG.thresholds, ...(override.thresholds || {}) },
    exceptionNoteTypes: { ...DEFAULT_SHIFT_SUMMARY_CONFIG.exceptionNoteTypes, ...(override.exceptionNoteTypes || {}) },
    routineTypes: [...(override.routineTypes || DEFAULT_SHIFT_SUMMARY_CONFIG.routineTypes)],
    phrases: [...(override.phrases || DEFAULT_SHIFT_SUMMARY_CONFIG.phrases)],
    pendingStatuses: [...(override.pendingStatuses || DEFAULT_SHIFT_SUMMARY_CONFIG.pendingStatuses)],
    antibioticLexicon: [...(override.antibioticLexicon || DEFAULT_SHIFT_SUMMARY_CONFIG.antibioticLexicon)],
  };
}

function matchingPhrases(body: string, phrases: readonly string[]): string[] {
  return phrases.filter((phrase) => {
    try { return new RegExp(phrase, 'i').test(body); }
    catch { return false; }
  });
}

function excerpt(body: string, pattern?: RegExp): string {
  const matcher = pattern ? new RegExp(pattern.source, pattern.flags.replace('g', '')) : undefined;
  let line = body.split('\n').find((candidate) => matcher ? matcher.test(candidate) : candidate.trim()) || body.slice(0, 160);
  line = line.replace(/^Note Text:\s*/, '').trim();
  return line.length > 170 ? `${line.slice(0, 167)}…` : line;
}

function thresholdHits(
  label: string,
  systolic: number | null,
  diastolic: number | null,
  value: number | null,
  thresholds: ShiftSummaryThresholds,
): Array<{ label: string; severity: ShiftSeverity; detail: string }> {
  const output: Array<{ label: string; severity: ShiftSeverity; detail: string }> = [];
  const add = (hitLabel: string, severity: ShiftSeverity, detail: string): void => {
    output.push({ label: hitLabel, severity, detail });
  };
  if (label === 'Temperature' && value != null) {
    if (value >= thresholds.tempHigh) add('Temp high', value >= thresholds.tempHighUrgent ? 'high' : 'moderate', `Temp ${value} · ≥${thresholds.tempHigh}`);
    if (value <= thresholds.tempLowUrgent) add('Temp low', 'high', `Temp ${value} · ≤${thresholds.tempLowUrgent}`);
  }
  if (label === 'BP' && systolic != null && diastolic != null) {
    if (systolic >= thresholds.sbpHigh) add('SBP high', 'high', `BP ${systolic}/${diastolic} · systolic ≥${thresholds.sbpHigh}`);
    if (systolic <= thresholds.sbpLow) add('SBP low', systolic <= thresholds.sbpLowUrgent ? 'high' : 'moderate', `BP ${systolic}/${diastolic} · systolic ≤${thresholds.sbpLow}`);
    if (diastolic >= thresholds.dbpHigh) add('DBP high', 'high', `BP ${systolic}/${diastolic} · diastolic ≥${thresholds.dbpHigh}`);
    if (diastolic <= thresholds.dbpLow) add('DBP low', 'moderate', `BP ${systolic}/${diastolic} · diastolic ≤${thresholds.dbpLow}`);
  }
  if (label === 'Pulse' && value != null) {
    if (value >= thresholds.hrHigh) add('Pulse high', value >= thresholds.hrHighUrgent ? 'high' : 'moderate', `Pulse ${value} · ≥${thresholds.hrHigh}`);
    if (value <= thresholds.hrLow) add('Pulse low', value <= thresholds.hrLowUrgent ? 'high' : 'moderate', `Pulse ${value} · ≤${thresholds.hrLow}`);
  }
  if (label === 'Respiration' && value != null) {
    if (value >= thresholds.rrHigh) add('Resp high', value >= thresholds.rrHighUrgent ? 'high' : 'moderate', `Resp ${value} · ≥${thresholds.rrHigh}`);
    if (value <= thresholds.rrLow) add('Resp low', 'high', `Resp ${value} · ≤${thresholds.rrLow}`);
  }
  if (label === 'O2 sats' && value != null && value < thresholds.spo2Low) {
    add('SpO2 low', value < thresholds.spo2LowUrgent ? 'high' : 'moderate', `SpO₂ ${value}% · <${thresholds.spo2Low}`);
  }
  if (label === 'Blood Sugar' && value != null) {
    if (value < thresholds.gluLow) add('Glucose low', value < thresholds.gluLowUrgent ? 'high' : 'moderate', `Glucose ${value} · <${thresholds.gluLow}`);
    if (value > thresholds.gluHigh) add('Glucose high', value > thresholds.gluHighUrgent ? 'high' : 'moderate', `Glucose ${value} · >${thresholds.gluHigh}`);
  }
  return output;
}

function summaryWindow(value: string): { start: Date; end: Date } | null {
  const parts = value.split('→');
  if (parts.length < 2) return null;
  const start = parsePrintedDate(parts[0].trim());
  const end = parsePrintedDate(parts[1].trim());
  return start && end ? { start, end } : null;
}

function parsePrintedDate(value: string): Date | null {
  const date = new Date(value);
  return Number.isFinite(date.valueOf()) ? date : null;
}

function startOfDay(value: Date): Date {
  return new Date(value.getFullYear(), value.getMonth(), value.getDate());
}

function endOfDay(value: Date): Date {
  return new Date(value.getFullYear(), value.getMonth(), value.getDate(), 23, 59, 59, 999);
}

function cloneOrdersMeta(meta: ShiftOrdersMeta): ShiftOrdersMeta {
  return { ...meta, statusCounts: { ...meta.statusCounts } };
}

function cloneSummary(source: ShiftSummaryModel): ShiftSummaryModel {
  return {
    ...source,
    meta: { ...source.meta },
    admissions: source.admissions.map((item) => ({ ...item })),
    discharges: source.discharges.map((item) => ({ ...item })),
    leaves: source.leaves.map((item) => ({ ...item })),
    returns: source.returns.map((item) => ({ ...item })),
    emptyLocations: source.emptyLocations.map((item) => ({ ...item })),
    inventory: { ...source.inventory },
    advisoryFlagCounts: { ...source.advisoryFlagCounts },
    residents: source.residents.map((resident) => ({
      ...resident,
      tags: new Set(resident.tags),
      exceptions: resident.exceptions.map((item) => ({ ...item })),
      advisoryFlags: [...resident.advisoryFlags],
      reads: resident.reads.map(cloneNote),
      flaggedReads: resident.flaggedReads.map(cloneNote),
      routine: resident.routine.map(cloneNote),
      vitals: { ...resident.vitals },
      allNotes: resident.allNotes.map(cloneNote),
      orders: resident.orders?.map((item) => ({ ...item })),
      orderChanges: resident.orderChanges?.map((item) => ({ ...item })),
    })),
    ordersMeta: source.ordersMeta ? cloneOrdersMeta(source.ordersMeta) : undefined,
  };
}

function cloneNote(note: ShiftNote): ShiftNote {
  return { ...note, phrases: note.phrases ? [...note.phrases] : undefined };
}

function escapeRegex(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}
