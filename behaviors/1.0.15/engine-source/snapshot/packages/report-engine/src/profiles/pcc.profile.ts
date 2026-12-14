/**
 * QAPI Compass — PCC profile (the FIRST adapter).
 *
 * Maps PointClickCare reports → the universal catalog, per docs/pcc-source-map.md.
 * Mappings are listed in the §8 BUILD ORDER (cadence != build order):
 *   1. CSV          (easy, first):   Care Profile, Diagnosis
 *   2. PDF-table    (middle):        most clinical reports
 *   3. PDF-coordinate (last/hardest): Behavior Monitoring grid
 *   +  verbatim:                     targeted QAPI context notes (lift, never parse for meaning)
 *
 * Current Morning Review cadence posture:
 *   - daily baseline: Clinical Alerts, Orders, PRN Medication Audit,
 *     Assessment History, Detailed Census, targeted QAPI context notes
 *   - daily only when active/reliable: Behavior Monitoring & Interventions
 *   - manual: incidents as event discovery, complaints/grievances, audits,
 *     and ADT fallback/override when Detailed Census is not available
 *   - triggered/weekly context: Care Profile, Diagnosis, Weight & Vitals,
 *     Labs, Skin/Wound, Infection, Nutrition; hydration comes through
 *     Clinical Alerts / configured POC/UDA thresholds, not a raw intake report
 *
 * Intentionally UNMAPPED catalog data points (by design, not omission):
 *   - event.skin_new        narrativeOnly — new skin issue is caught in PCC (Lane 3)
 *   - device.alarm          waypointe is alarm-free (CMS-preferred)
 *   - device.wanderguard    only if entered as a standardized "other" string / discrete
 *                           field; do NOT fuzzy-match free text
 *   - function.section_gg   DEFERRED — ADL/functional decline is covered by the iQIES
 *                           QM layer (long-stay ADL measure + Section GG SNF QRP
 *                           measures, monthly, already done); standalone ADL reports
 *                           were cut. Revisit if POC docs fill the ADL grid in.
 *
 * Manual review (Lane 3 — no parse mapping): diagnostic follow-through
 *   ("right test ordered? results reviewed?"). The Labs report parses only when
 *   labs are entered structurally and the report is available/configured. The
 *   Clinical Alerts EXPORT also parses as the critical-value feed. Diagnoses
 *   (problem list) parse as med-justification context, not as a diagnostics-review
 *   workflow.
 *
 * Out of scope here (other features, not parse mappings): the Lane-2 widget
 * attestations (Not Administered, POC Assignment Status), MISSING-lite, iQIES
 * monthly QMs, and the 5-Star quarterly reference metric.
 */
import type { EHRProfile } from '../schema/EHRProfile.js';

const ASSESS_HISTORY = {
  report: 'Assessment History (Multi)',
  reportId: 'assesshist.jsp',
  parserType: 'pdf-table',
  cadence: 'daily',
  // keep Complete + Accepted (MDS) only; drop all SO-* (Struck Out) + In Progress.
  statusFilter: { keep: ['Complete', 'Accepted'], drop: ['SO-*', 'In Progress'] },
} as const;

const NURSING_ASSESSMENT_COMPLETION_ALIASES = [
  'Initial Nursing Assessment',
  'Nursing Assessment',
  'Nursing Reassessment',
  'Readmission Nursing Reassessment',
  'N Adv - Daily Skilled',
  'N Adv Daily Skilled',
  'N Adv - Daily Skilled Evaluation',
  'N Adv - Skilled Nursing Evaluation',
  'N Adv - Skilled Nursing Eval',
  'N Adv - Skilled Eval',
  'N Adv Skilled Nursing Evaluation',
  'N Adv Skilled Eval',
  'N Adv - Long Term Care Evaluation',
  'N Adv Long Term Care Evaluation',
  'N Adv - LTC Nursing Evaluation',
  'N Adv - LTC Eval',
  'N Adv LTC Nursing Evaluation',
  'N Adv LTC Eval',
  'N Adv - Long Term Care Nursing Evaluation',
  'Nursing Advantage Daily Skilled',
  'Nursing Advantage Long Term Care Evaluation',
  'Nursing Advantage Skilled Nursing Evaluation',
  'Nursing Advantage LTC Nursing Evaluation',
] as const;

const ASSESSMENT_TOOL_PROFILES = [
  {
    profileId: 'pcc-nursing-advantage-braden',
    dataPointId: 'assessment.braden',
    toolName: 'Nursing Advantage Braden',
    rangeMin: 0,
    rangeMax: 23,
    direction: 'higherBetter',
    sentinelValues: [],
    versionSuffixStrip: true,
    assessmentTypeAliases: ['Braden', 'Braden Reassessment', 'Skin / Braden Reassessment'],
  },
  {
    profileId: 'pcc-nursing-advantage-fall-risk',
    dataPointId: 'assessment.fall_risk',
    toolName: 'Nursing Advantage Fall Risk',
    rangeMin: 10,
    rangeMax: 99,
    direction: 'higherWorse',
    sentinelValues: [],
    versionSuffixStrip: true,
    assessmentTypeAliases: ['Fall Risk', 'Fall Risk Reassessment'],
  },
  {
    profileId: 'pcc-mna-sf',
    dataPointId: 'assessment.mna',
    toolName: 'MNA-SF',
    rangeMin: 0,
    rangeMax: 14,
    direction: 'higherBetter',
    sentinelValues: [],
    versionSuffixStrip: true,
    assessmentTypeAliases: ['MNA', 'Mini Nutritional Assessment'],
  },
  {
    profileId: 'pcc-bims',
    dataPointId: 'cognition.bims',
    toolName: 'BIMS',
    rangeMin: 0,
    rangeMax: 15,
    direction: 'higherBetter',
    sentinelValues: [99],
    versionSuffixStrip: true,
    assessmentTypeAliases: ['BIMS'],
  },
  {
    profileId: 'pcc-phq-9',
    dataPointId: 'mood.phq',
    toolName: 'PHQ-9',
    rangeMin: 0,
    rangeMax: 27,
    direction: 'higherWorse',
    sentinelValues: [],
    versionSuffixStrip: true,
    assessmentTypeAliases: ['PHQ', 'PHQ-9'],
  },
  {
    profileId: 'pcc-pain-score',
    dataPointId: 'pain.score',
    toolName: 'Structured pain score / PAINAD-compatible',
    rangeMin: 0,
    rangeMax: 10,
    direction: 'higherWorse',
    sentinelValues: [],
    versionSuffixStrip: true,
    assessmentTypeAliases: ['Pain', 'PAINAD'],
  },
  {
    profileId: 'pcc-infection-screen-score',
    dataPointId: 'infection.screen_score',
    toolName: 'Infection screen symptom count',
    rangeMin: 0,
    direction: 'higherWorse',
    sentinelValues: [],
    versionSuffixStrip: true,
    assessmentTypeAliases: ['Infection Screen', 'Infection Screening'],
  },
] as const;

export const pccProfile: EHRProfile = {
  ehrId: 'pcc',
  ehrName: 'PointClickCare',
  profileVersion: 'pcc-v1.0.3',
  mappingHealthPolicy: {
    sourceIdentitySensitivity: 'balanced',
    minimumIdentityConfidence: 0.82,
  },
  assessmentToolProfiles: ASSESSMENT_TOOL_PROFILES,
  mappings: [
    // ── Tier 1 — CSV ─────────────────────────────────────────────────────────
    { dataPointId: 'device.indwelling_catheter', report: 'Care Profile', sourceField: 'Indwelling Catheter', parserType: 'csv', cadence: 'weekly', notes: 'Triggered on admission/readmission or new standing-status context; otherwise weekly/as-needed.' },
    { dataPointId: 'device.iv', report: 'Care Profile', sourceField: 'IV', parserType: 'csv', cadence: 'weekly', notes: 'Triggered on admission/readmission or new standing-status context; otherwise weekly/as-needed.' },
    { dataPointId: 'device.enteral_feeding', report: 'Care Profile', sourceField: 'Enteral Feeding', parserType: 'csv', cadence: 'weekly', notes: 'Triggered on admission/readmission or new standing-status context; otherwise weekly/as-needed.' },
    { dataPointId: 'device.dialysis', report: 'Care Profile', sourceField: 'Dialysis', parserType: 'csv', cadence: 'weekly', notes: 'Triggered on admission/readmission or new standing-status context; otherwise weekly/as-needed.' },
    { dataPointId: 'device.ostomy', report: 'Care Profile', sourceField: 'Ostomy', parserType: 'csv', cadence: 'weekly', notes: 'Triggered on admission/readmission or new standing-status context; otherwise weekly/as-needed.' },
    { dataPointId: 'census.hospice', report: 'Care Profile', sourceField: 'Hospice', parserType: 'csv', cadence: 'weekly', notes: 'Triggered on admission/readmission or new standing-status context; otherwise weekly/as-needed.' },
    { dataPointId: 'restraint.bed_rails', report: 'Care Profile', sourceField: 'Bed Rails', parserType: 'csv', cadence: 'weekly', notes: 'Restraint item — CONFIRMED on Care Profile. Triggered on admission/readmission or new standing-status context; otherwise weekly/as-needed.' },
    { dataPointId: 'restraint.physical', report: 'Care Profile', sourceField: 'Restraints', parserType: 'csv', cadence: 'weekly', notes: 'Triggered on admission/readmission or new standing-status context; otherwise weekly/as-needed.' },
    { dataPointId: 'infection.isolation_precautions', report: 'Care Profile', sourceField: 'Isolation Precautions', parserType: 'csv', cadence: 'weekly', notes: 'Trans-based precautions — CONFIRMED on Care Profile. Triggered on admission/readmission or new standing-status context; otherwise weekly/as-needed.' },

    { dataPointId: 'diagnosis.active', report: 'Diagnosis', parserType: 'csv', cadence: 'weekly', notes: 'Active = problem list (context + med justification). Required on admission/readmission/new context; otherwise weekly/as-needed.' },
    { dataPointId: 'diagnosis.resolved', report: 'Diagnosis', parserType: 'csv', cadence: 'weekly', notes: 'Resolved-dx + active-med cross-check runs on a periodic pass.' },

    // ── Tier 2 — PDF-table ─────────────────────────────────────────────────────
    // Assessment History (Multi): one report carries all the scored screens.
    { dataPointId: 'assessment.braden', sourceField: 'Score', assessmentToolProfileId: 'pcc-nursing-advantage-braden', ...ASSESS_HISTORY },
    { dataPointId: 'assessment.fall_risk', sourceField: 'Score', assessmentToolProfileId: 'pcc-nursing-advantage-fall-risk', ...ASSESS_HISTORY },
    { dataPointId: 'assessment.mna', sourceField: 'Score', assessmentToolProfileId: 'pcc-mna-sf', ...ASSESS_HISTORY },
    { dataPointId: 'cognition.bims', sourceField: 'Score', assessmentToolProfileId: 'pcc-bims', ...ASSESS_HISTORY },
    { dataPointId: 'mood.phq', sourceField: 'Score', assessmentToolProfileId: 'pcc-phq-9', ...ASSESS_HISTORY },
    { dataPointId: 'infection.screen_score', sourceField: 'Score', assessmentToolProfileId: 'pcc-infection-screen-score', ...ASSESS_HISTORY },
    { dataPointId: 'infection.tst', sourceField: 'Status', ...ASSESS_HISTORY, notes: 'TST result; "due" scheduling is MISSING-lite, not here.' },
    { dataPointId: 'pain.score', sourceField: 'Score', assessmentToolProfileId: 'pcc-pain-score', ...ASSESS_HISTORY, notes: 'Config-dependent: only if a structured pain score is documented here.' },
    { dataPointId: 'care_plan.baseline_completed', sourceField: 'Completion', assessmentTypeAliases: ['Baseline Care Plan'], ...ASSESS_HISTORY, notes: 'MISSING-lite proof only. Facility-configured UDA/assessment completion label; exact facility label may differ.' },
    { dataPointId: 'mds.obra_admission_completed', sourceField: 'Completion', assessmentTypeAliases: ['OBRA Admission MDS', 'Admission MDS'], ...ASSESS_HISTORY, notes: 'MISSING-lite proof only. Facility-configured UDA/assessment completion label; exact facility label may differ.' },
    { dataPointId: 'mds.reentry_tracking_completed', sourceField: 'Completion', assessmentTypeAliases: ['Reentry Tracking Record', 'Entry/Reentry Tracking Record', 'Reentry Tracking'], ...ASSESS_HISTORY, notes: 'MISSING-lite proof only. Facility-configured UDA/assessment completion label; exact facility label may differ.' },
    { dataPointId: 'med.reconciliation_completed', sourceField: 'Completion', sourceConfigStatus: 'Manual', assessmentTypeAliases: ['Medication Reconciliation', 'Med Reconciliation', 'Discharge Medication Reconciliation'], ...ASSESS_HISTORY, notes: 'MISSING-lite manual proof starter. Facility may switch to Configured if medication reconciliation completion is reliably exported in Assessment History.' },
    { dataPointId: 'nursing.initial_assessment_completed', sourceField: 'Completion', assessmentTypeAliases: NURSING_ASSESSMENT_COMPLETION_ALIASES, ...ASSESS_HISTORY, notes: 'MISSING-lite proof only. PCC Nursing Advantage labels include N Adv - Daily Skilled and N Adv - Long Term Care Evaluation; facility config can override exact labels.' },
    { dataPointId: 'nursing.reassessment_completed', sourceField: 'Completion', assessmentTypeAliases: NURSING_ASSESSMENT_COMPLETION_ALIASES, ...ASSESS_HISTORY, notes: 'MISSING-lite proof only. PCC Nursing Advantage labels include N Adv - Daily Skilled and N Adv - Long Term Care Evaluation; facility config can override exact labels.' },
    { dataPointId: 'mds.obra_discharge_completed', sourceField: 'Completion', assessmentTypeAliases: ['OBRA Discharge MDS', 'Discharge MDS'], ...ASSESS_HISTORY, notes: 'MISSING-lite proof only. Facility-configured UDA/assessment completion label; exact facility label may differ.' },
    { dataPointId: 'care_plan.discharge_summary_completed', sourceField: 'Completion', assessmentTypeAliases: ['Discharge Summary / Recap', 'Discharge Summary', 'Discharge Recap'], ...ASSESS_HISTORY, notes: 'MISSING-lite proof only. Facility-configured UDA/assessment completion label; exact facility label may differ.' },

    // Orders: active list (+ filtered slices).
    { dataPointId: 'med.antipsychotic.new', report: 'Orders', parserType: 'pdf-table', cadence: 'daily' },
    { dataPointId: 'med.antipsychotic.active', report: 'Orders', parserType: 'pdf-table', cadence: 'weekly', notes: 'Weekly antipsychotic sweep (a filter on Orders, not a separate report).' },
    { dataPointId: 'med.antibiotic.new', report: 'Orders', parserType: 'pdf-table', cadence: 'daily', notes: 'Primary infection signal.' },
    { dataPointId: 'med.antibiotic.active', report: 'Orders', parserType: 'pdf-table', cadence: 'weekly', notes: 'DOT / stewardship roster.' },
    { dataPointId: 'med.o2_order', report: 'Orders', parserType: 'pdf-table', cadence: 'daily' },
    { dataPointId: 'order.new', report: 'Orders', sourceField: 'Order Category', parserType: 'pdf-table', cadence: 'daily', notes: 'Tagged by order type (med/monitoring/diet/diagnostic/treatment/other). High-signal subtypes are separate. The orderable side of diagnostics lands here; results review is manual.' },

    { dataPointId: 'event.fall', report: 'Incident Analysis', sourceAliases: ['Incident By Incident Type', 'Incident Report', 'Falls & Incident Report'], parserType: 'csv', cadence: 'weekly', notes: 'Structured CSV/XLS/XLSX projection. Weekly reconciliation from Incident Analysis fall rows only. Daily event discovery is manual PCC incident check and/or Clinical Alerts/fall UDA where configured; QAPI runtime owns confirmation, dedupe, and rollup counting.' },
    { dataPointId: 'event.fall', report: 'Incident Analysis', sourceAliases: ['Incidents By Incident Type'], parserType: 'pdf-table', cadence: 'weekly', notes: 'PDF projection of the same Incident Analysis source. Uses the shared flat-PDF parser and emits the same fall observation contract; fields not printed by the PDF remain unknown.' },

    { dataPointId: 'nutrition.weight', report: 'Weight & Vitals Summary', sourceField: 'Weight', parserType: 'pdf-table', cadence: 'weekly', notes: 'Weekly/context or on-demand; urgent thresholds should come from Clinical Alerts/POC/UDA where configured.' },
    { dataPointId: 'event.weight_loss_significant', report: 'Weight & Vitals Summary', parserType: 'pdf-table', cadence: 'weekly', notes: 'Weight-loss % computed against prior weights; weekly/context unless Clinical Alerts cannot capture urgent threshold.' },
    { dataPointId: 'vital.temperature', report: 'Weight & Vitals Summary', sourceField: 'Temperature', parserType: 'pdf-table', cadence: 'weekly', notes: 'Weekly/context or on-demand; urgent thresholds should come from Clinical Alerts/POC/UDA where configured.' },
    { dataPointId: 'vital.pulse', report: 'Weight & Vitals Summary', sourceField: 'Pulse', parserType: 'pdf-table', cadence: 'weekly', notes: 'Weekly/context or on-demand; urgent thresholds should come from Clinical Alerts/POC/UDA where configured.' },
    { dataPointId: 'vital.respirations', report: 'Weight & Vitals Summary', sourceField: 'Respirations', parserType: 'pdf-table', cadence: 'weekly', notes: 'Weekly/context or on-demand; urgent thresholds should come from Clinical Alerts/POC/UDA where configured.' },
    { dataPointId: 'vital.blood_pressure_systolic', report: 'Weight & Vitals Summary', sourceField: 'Blood Pressure Systolic', parserType: 'pdf-table', cadence: 'weekly', notes: 'Weekly/context or on-demand; urgent thresholds should come from Clinical Alerts/POC/UDA where configured.' },
    { dataPointId: 'vital.blood_pressure_diastolic', report: 'Weight & Vitals Summary', sourceField: 'Blood Pressure Diastolic', parserType: 'pdf-table', cadence: 'weekly', notes: 'Weekly/context or on-demand; urgent thresholds should come from Clinical Alerts/POC/UDA where configured.' },
    { dataPointId: 'respiratory.o2_sat', report: 'Weight & Vitals Summary', sourceField: 'O2 Sat', parserType: 'pdf-table', cadence: 'weekly', notes: 'Weekly/context or on-demand; urgent thresholds should come from Clinical Alerts/POC/UDA where configured.' },

    { dataPointId: 'med.prn_followup', report: 'PRN Medication Audit Report', sourceField: 'Follow-up Status', parserType: 'pdf-table', cadence: 'daily', notes: 'Effective/Ineffective/Unknown plus isolated medication name, psychotropic class and medRef; never note text or staff names.' },

    { dataPointId: 'census.admission', report: 'Detailed Census', sourceField: 'Action Code / daily status columns', parserType: 'csv', cadence: 'daily', notes: 'Daily ADT source when available. Manual ADT widget remains fallback/override, especially when the reviewer must enter the actual EHR date/time.' },
    { dataPointId: 'census.readmission', report: 'Detailed Census', sourceField: 'Readmission action code / daily status columns', parserType: 'csv', cadence: 'daily', notes: 'Daily ADT source when available. Manual ADT widget remains fallback/override.' },
    { dataPointId: 'census.discharge', report: 'Detailed Census', sourceField: 'Daily status D / Action Code', parserType: 'csv', cadence: 'daily', notes: 'Daily ADT source when available. Manual ADT widget remains fallback/override; discharge/death stops MISSING-lite clock.' },
    { dataPointId: 'census.death', report: 'Detailed Census', sourceField: 'Daily status death/deceased / death action code', parserType: 'csv', cadence: 'daily', notes: 'Daily ADT source when available if death-specific action/status is configured; manual ADT widget remains fallback/override.' },
    { dataPointId: 'census.hospital_transfer', report: 'Detailed Census', sourceField: 'Daily status HP/HN3/HUP / Action Code', parserType: 'csv', cadence: 'daily', notes: 'Daily ADT source when available. Clinical change-of-condition detail is not inferred from census.' },
    { dataPointId: 'census.ed_visit', report: 'Detailed Census', sourceField: 'Daily status ED/ER / Action Code', parserType: 'csv', cadence: 'daily', notes: 'Daily ADT source when available if ED-specific action/status is configured.' },
    { dataPointId: 'census.care_context', report: 'Detailed Census', sourceField: 'Payer Code / Payer Name / Care Level / Alt. Care Level', parserType: 'csv', cadence: 'daily', notes: 'Resident care-context classifier for ops scheduling. Working default is Medicare A/skilled-benefit daily skilled eval; otherwise monthly LTC eval. Facility config owns the real payer/care-level mapping.' },

    { dataPointId: 'hydration.fluid_intake', report: 'Clinical Dashboard Alerts (export)', sourceField: 'Configured POC/UDA fluid threshold alert', parserType: 'pdf-table', cadence: 'daily', notes: 'No routine raw Fluid Intake report. Low-fluid review comes from configured Clinical Alerts/POC/UDA thresholds using QAPI Compass defaults unless facility-specific thresholds are approved.' },

    { dataPointId: 'skin.pressure_ulcer', report: 'Skin & Wound by resident', sourceAliases: ['Skin Wound ByResident', 'Skin & Wound by type', 'Skin Wound ByType'], parserType: 'csv', cadence: 'weekly', notes: 'CSV/XLSX companion exports sorted by resident or by skin/wound type. Do not double-count both sorts without wound-level dedupe.' },
    { dataPointId: 'skin.wound_tracked', report: 'Skin & Wound by resident', sourceAliases: ['Skin Wound ByResident', 'Skin & Wound by type', 'Skin Wound ByType'], parserType: 'csv', cadence: 'weekly', notes: 'All wound rows carry trend context; pressure-ulcer rows also emit skin.pressure_ulcer.' },

    { dataPointId: 'infection.surveillance', report: 'Infection Surveillance', parserType: 'pdf-table', cadence: 'weekly', notes: 'PCC PDF report name. McGeer/NHSN = presence-check only.' },
    { dataPointId: 'infection.surveillance', report: 'Enterprise Infection', sourceAliases: ['Enterprise Infection Prevention', 'Infection Line List'], parserType: 'csv', cadence: 'weekly', notes: 'PCC CSV/XLSX source name. Same canonical surveillance DataPointId as the PDF report.' },

    { dataPointId: 'nutrition.at_risk', report: 'Nutrition, medium + high risk', parserType: 'pdf-table', cadence: 'weekly' },

    { dataPointId: 'lab.result', report: 'Labs report', parserType: 'pdf-table', cadence: 'weekly', notes: 'Facility-configured/context source. Labs must be entered structurally and the report must be available. Parse source-provided status/value only; never clinical interpretation. Critical lab workflow remains open when the lab tab is the only source.' },
    { dataPointId: 'alert.clinical', report: 'Clinical Dashboard Alerts (export)', parserType: 'pdf-table', cadence: 'daily', notes: 'PDF export (not the live dashboard) — critical-value feed; this is how critical labs surface. Presence/timeliness only.' },

    // verbatim — the behavior NOTE (narrow-parse exception).
    { dataPointId: 'behavior.note', report: 'QAPI Context Notes', noteType: 'Behavior note', parserType: 'verbatim', cadence: 'daily', notes: 'Targeted note-type lift. Behavior Note is the strongest routine candidate; infection/incident/change-of-condition/skin notes may be added as context if the report stays small. Never parse for meaning and never use note presence as the event trigger.' },

    // ── Tier 3 — PDF-coordinate (LAST / hardest) ───────────────────────────────
    { dataPointId: 'behavior.episode', report: 'Behavior Monitoring & Interventions', reportId: 'run.xhtml', parserType: 'pdf-coordinate', cadence: 'daily', notes: 'Daily only when the facility uses this PCC workflow/report reliably. Template-aware positioned-text/grid/mark parser with per-row diagnostics. PDF-only, no Excel.' },
  ],
};
