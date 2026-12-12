/**
 * QAPI Compass — seed DataPoint registry (EHR-neutral).
 *
 * Every clinical fact the engine recognizes, defined in neutral terms. Seeded
 * from docs/pcc-source-map.md §1–§5. No PCC specifics here — report→field
 * mappings live in profiles/pcc.profile.ts.
 *
 * `as const satisfies` keeps each `id` a string literal (so DataPointId is a
 * precise union) while still type-checking every entry against
 * DataPointDefinition. If your tsconfig finds this too strict, fall back to
 * `: DataPointDefinition[]` and declare DataPointId by hand.
 */
import type { DataPointDefinition } from './DataPoint.js';
export declare const dataPointCatalog: readonly [{
    readonly id: "assessment.braden";
    readonly domain: "skin";
    readonly mode: "score";
    readonly valueType: {
        readonly kind: "score";
        readonly rangeMin: 0;
        readonly rangeMax: 23;
        readonly direction: "higherBetter";
        readonly sentinelValues: readonly [];
        readonly versionSuffixStrip: true;
    };
    readonly cadence: "daily";
    readonly boundary: "consistency";
    readonly qmAnchor: {
        readonly qm: "pressure-ulcer";
        readonly fTag: "F686";
    };
    readonly narrativeOnly: false;
    readonly dedupStrategy: readonly ["residentId", "dataPointId", "effectiveDate", "rawType"];
    readonly confidenceTierable: true;
    readonly note: "Assessment History (Multi). Nursing Advantage reports a 0 floor; higher = lower risk.";
}, {
    readonly id: "skin.pressure_ulcer";
    readonly domain: "skin";
    readonly mode: "standing";
    readonly valueType: {
        readonly kind: "presence";
    };
    readonly cadence: "weekly";
    readonly boundary: "presence";
    readonly qmAnchor: {
        readonly qm: "pressure-ulcer";
        readonly fTag: "F686";
    };
    readonly narrativeOnly: false;
    readonly dedupStrategy: readonly ["residentId", "dataPointId", "effectiveDate"];
    readonly confidenceTierable: true;
    readonly note: "Skin & Wound by resident (weekly). Pairs with assessment.braden for the PARKED low-Braden+active-PU consistency check.";
}, {
    readonly id: "skin.wound_tracked";
    readonly domain: "skin";
    readonly mode: "standing";
    readonly valueType: {
        readonly kind: "count";
        readonly unit: "wound";
    };
    readonly cadence: "weekly";
    readonly boundary: "consistency";
    readonly qmAnchor: {
        readonly fTag: "F686";
    };
    readonly narrativeOnly: false;
    readonly dedupStrategy: readonly ["residentId", "dataPointId", "effectiveDate"];
    readonly confidenceTierable: true;
    readonly note: "Skin & Wound by resident (weekly). Active-wound count for trend; staging is composite context.";
}, {
    readonly id: "event.skin_new";
    readonly domain: "skin";
    readonly mode: "event";
    readonly valueType: {
        readonly kind: "presence";
    };
    readonly cadence: "daily";
    readonly boundary: "presence";
    readonly qmAnchor: {
        readonly fTag: "F686";
    };
    readonly narrativeOnly: true;
    readonly dedupStrategy: readonly ["residentId", "dataPointId", "effectiveDate"];
    readonly confidenceTierable: false;
    readonly note: "Canonical narrativeOnly: a new skin issue has no structured trigger — the human catches it in PCC (Lane 3). Do NOT fabricate a flag. No PCC parse mapping.";
}, {
    readonly id: "event.fall";
    readonly domain: "falls";
    readonly mode: "event";
    readonly valueType: {
        readonly kind: "presence";
    };
    readonly cadence: "daily";
    readonly boundary: "presence";
    readonly qmAnchor: {
        readonly qm: "falls-with-major-injury";
        readonly fTag: "F689";
    };
    readonly narrativeOnly: false;
    readonly dedupStrategy: readonly ["residentId", "dataPointId", "effectiveDate", "sourceIncidentId"];
    readonly confidenceTierable: true;
    readonly note: "Incident Analysis. The composite engine already has fall-dedup logic — this declares the idempotency inputs; reuse it.";
}, {
    readonly id: "assessment.fall_risk";
    readonly domain: "falls";
    readonly mode: "score";
    readonly valueType: {
        readonly kind: "score";
        readonly rangeMin: 0;
        readonly direction: "higherWorse";
        readonly sentinelValues: readonly [];
        readonly requiresToolProfile: true;
        readonly versionSuffixStrip: true;
    };
    readonly cadence: "daily";
    readonly boundary: "consistency";
    readonly qmAnchor: {
        readonly qm: "falls";
        readonly fTag: "F689";
    };
    readonly narrativeOnly: false;
    readonly dedupStrategy: readonly ["residentId", "dataPointId", "effectiveDate", "rawType"];
    readonly confidenceTierable: true;
    readonly note: "Assessment History. Tool-specific fall-risk score; bounds must come from assessmentToolProfile/FacilityDataPointSourceConfig, not catalog fallback.";
}, {
    readonly id: "med.antibiotic.new";
    readonly domain: "infection";
    readonly mode: "event";
    readonly valueType: {
        readonly kind: "presence";
    };
    readonly cadence: "daily";
    readonly boundary: "presence";
    readonly qmAnchor: {
        readonly qm: "UTI";
        readonly fTag: "F880/F881";
    };
    readonly narrativeOnly: false;
    readonly dedupStrategy: readonly ["residentId", "dataPointId", "effectiveDate", "orderRef"];
    readonly confidenceTierable: true;
    readonly note: "Orders — PRIMARY infection signal. McGeer/NHSN never re-applied (presence only).";
}, {
    readonly id: "med.antibiotic.active";
    readonly domain: "infection";
    readonly mode: "standing";
    readonly valueType: {
        readonly kind: "presence";
    };
    readonly cadence: "weekly";
    readonly boundary: "presence";
    readonly qmAnchor: {
        readonly fTag: "F881";
    };
    readonly narrativeOnly: false;
    readonly dedupStrategy: readonly ["residentId", "dataPointId", "effectiveDate"];
    readonly confidenceTierable: true;
    readonly note: "Orders roster for DOT / stewardship review. Days-of-therapy judgment is the clinician’s.";
}, {
    readonly id: "infection.screen_score";
    readonly domain: "infection";
    readonly mode: "score";
    readonly valueType: {
        readonly kind: "score";
        readonly rangeMin: 0;
        readonly direction: "higherWorse";
        readonly sentinelValues: readonly [];
        readonly requiresToolProfile: true;
        readonly versionSuffixStrip: true;
    };
    readonly cadence: "daily";
    readonly boundary: "presence";
    readonly qmAnchor: {
        readonly qm: "UTI";
        readonly fTag: "F880";
    };
    readonly narrativeOnly: false;
    readonly dedupStrategy: readonly ["residentId", "dataPointId", "effectiveDate", "rawType"];
    readonly confidenceTierable: true;
    readonly note: "boundary=presence on a SCORE: the engine confirms the screen was DONE and carries the number for context/trend; it NEVER re-applies infection criteria. Infection screen scores are tool-specific; any configured positive value is a presence signal only, and the app does not interpret magnitude.";
}, {
    readonly id: "infection.surveillance";
    readonly domain: "infection";
    readonly mode: "standing";
    readonly valueType: {
        readonly kind: "status";
        readonly values: readonly ["active", "resolved", "under_surveillance"];
    };
    readonly cadence: "weekly";
    readonly boundary: "presence";
    readonly qmAnchor: {
        readonly qm: "NHSN/McGeer";
        readonly fTag: "F880/F881";
    };
    readonly narrativeOnly: false;
    readonly dedupStrategy: readonly ["residentId", "dataPointId", "effectiveDate"];
    readonly confidenceTierable: true;
    readonly note: "Enterprise infection line-list (weekly). Presence-check only — PCC applies the criteria.";
}, {
    readonly id: "infection.isolation_precautions";
    readonly domain: "infection";
    readonly mode: "standing";
    readonly valueType: {
        readonly kind: "presence";
    };
    readonly cadence: "daily";
    readonly boundary: "presence";
    readonly qmAnchor: {
        readonly fTag: "F880";
    };
    readonly narrativeOnly: false;
    readonly dedupStrategy: readonly ["residentId", "dataPointId", "effectiveDate"];
    readonly confidenceTierable: false;
    readonly note: "Care Profile (CSV). Trans-based precautions / isolation — CONFIRMED on Care Profile.";
}, {
    readonly id: "infection.tst";
    readonly domain: "infection";
    readonly mode: "standing";
    readonly valueType: {
        readonly kind: "status";
        readonly values: readonly ["positive", "negative", "indeterminate", "not_done"];
    };
    readonly cadence: "daily";
    readonly boundary: "presence";
    readonly qmAnchor: {};
    readonly narrativeOnly: false;
    readonly dedupStrategy: readonly ["residentId", "dataPointId", "effectiveDate", "rawType"];
    readonly confidenceTierable: true;
    readonly note: "TST result rides the Assessment History daily sweep (presence). \"TST due\" (admission + annual) scheduling is MISSING-lite, NOT Care Profile.";
}, {
    readonly id: "assessment.mna";
    readonly domain: "nutrition";
    readonly mode: "score";
    readonly valueType: {
        readonly kind: "score";
        readonly rangeMin: 0;
        readonly rangeMax: 14;
        readonly direction: "higherBetter";
        readonly sentinelValues: readonly [];
        readonly versionSuffixStrip: true;
    };
    readonly cadence: "daily";
    readonly boundary: "consistency";
    readonly qmAnchor: {
        readonly fTag: "F692";
    };
    readonly narrativeOnly: false;
    readonly dedupStrategy: readonly ["residentId", "dataPointId", "effectiveDate", "rawType"];
    readonly confidenceTierable: true;
    readonly note: "Assessment History. MNA-SF 0–14; higher = better nutrition status.";
}, {
    readonly id: "nutrition.weight";
    readonly domain: "nutrition";
    readonly mode: "score";
    readonly valueType: {
        readonly kind: "count";
        readonly unit: "lb";
    };
    readonly cadence: "daily";
    readonly boundary: "consistency";
    readonly qmAnchor: {
        readonly qm: "weight-loss";
        readonly fTag: "F692";
    };
    readonly narrativeOnly: false;
    readonly dedupStrategy: readonly ["residentId", "dataPointId", "effectiveDate"];
    readonly confidenceTierable: true;
    readonly note: "Weight & Vitals Summary. mode=score (trended) with valueType=count (unbounded) — raw weight for trend; the flag is event.weight_loss_significant.";
}, {
    readonly id: "event.weight_loss_significant";
    readonly domain: "nutrition";
    readonly mode: "event";
    readonly valueType: {
        readonly kind: "presence";
    };
    readonly cadence: "daily";
    readonly boundary: "consistency";
    readonly qmAnchor: {
        readonly qm: "weight-loss";
        readonly fTag: "F692";
    };
    readonly narrativeOnly: false;
    readonly dedupStrategy: readonly ["residentId", "dataPointId", "effectiveDate"];
    readonly confidenceTierable: true;
    readonly note: "CMS thresholds (e.g. ≥5%/30d, ≥10%/180d) are deterministic arithmetic = a consistency check, NOT an adequacy judgment. Thresholds live in config.";
}, {
    readonly id: "nutrition.at_risk";
    readonly domain: "nutrition";
    readonly mode: "standing";
    readonly valueType: {
        readonly kind: "status";
        readonly values: readonly ["medium", "high"];
    };
    readonly cadence: "weekly";
    readonly boundary: "presence";
    readonly qmAnchor: {
        readonly fTag: "F692";
    };
    readonly narrativeOnly: false;
    readonly dedupStrategy: readonly ["residentId", "dataPointId", "effectiveDate"];
    readonly confidenceTierable: true;
    readonly note: "Weekly Nutrition medium+high risk report. Pairs with MNA + weight loss.";
}, {
    readonly id: "hydration.fluid_intake";
    readonly domain: "hydration";
    readonly mode: "score";
    readonly valueType: {
        readonly kind: "count";
        readonly unit: "mL";
    };
    readonly cadence: "daily";
    readonly boundary: "consistency";
    readonly thresholdPolicy: {
        readonly mode: "configured-range";
        readonly flags: readonly ["below-min"];
        readonly configurable: true;
        readonly scopes: readonly ["facility-default", "resident-specific"];
        readonly note: "QAPI Compass default threshold config. PCC profiles usually surface this through configured POC/UDA Clinical Alerts; resident-specific overrides remain explicit configuration.";
    };
    readonly qmAnchor: {};
    readonly narrativeOnly: false;
    readonly dedupStrategy: readonly ["residentId", "dataPointId", "effectiveDate"];
    readonly confidenceTierable: true;
    readonly note: "Low-intake threshold from configured Clinical Alerts/POC/UDA source, not a routine raw Fluid Intake report. Pairs with a dehydration-risk assessment if the facility documents one. (Hydration/dehydration added from Critical Element Pathways.)";
}, {
    readonly id: "vital.temperature";
    readonly domain: "vitals";
    readonly mode: "score";
    readonly valueType: {
        readonly kind: "count";
        readonly unit: "F";
    };
    readonly cadence: "daily";
    readonly boundary: "consistency";
    readonly thresholdPolicy: {
        readonly mode: "configured-range";
        readonly flags: readonly ["outside-range"];
        readonly configurable: true;
        readonly scopes: readonly ["facility-default", "resident-specific"];
        readonly note: "Acceptable range is configured in QAPI Compass because PCC is not a reliable configurable threshold source.";
    };
    readonly qmAnchor: {};
    readonly narrativeOnly: false;
    readonly dedupStrategy: readonly ["residentId", "dataPointId", "effectiveDate"];
    readonly confidenceTierable: true;
    readonly note: "Temperature from Weight & Vitals Summary. Out-of-range is a deterministic configured-range flag, not clinical interpretation.";
}, {
    readonly id: "vital.pulse";
    readonly domain: "vitals";
    readonly mode: "score";
    readonly valueType: {
        readonly kind: "count";
        readonly unit: "bpm";
    };
    readonly cadence: "daily";
    readonly boundary: "consistency";
    readonly thresholdPolicy: {
        readonly mode: "configured-range";
        readonly flags: readonly ["outside-range"];
        readonly configurable: true;
        readonly scopes: readonly ["facility-default", "resident-specific"];
        readonly note: "Acceptable range is configured in QAPI Compass because PCC is not a reliable configurable threshold source.";
    };
    readonly qmAnchor: {};
    readonly narrativeOnly: false;
    readonly dedupStrategy: readonly ["residentId", "dataPointId", "effectiveDate"];
    readonly confidenceTierable: true;
    readonly note: "Pulse from Weight & Vitals Summary. Out-of-range is a deterministic configured-range flag, not clinical interpretation.";
}, {
    readonly id: "vital.respirations";
    readonly domain: "vitals";
    readonly mode: "score";
    readonly valueType: {
        readonly kind: "count";
        readonly unit: "breaths/min";
    };
    readonly cadence: "daily";
    readonly boundary: "consistency";
    readonly thresholdPolicy: {
        readonly mode: "configured-range";
        readonly flags: readonly ["outside-range"];
        readonly configurable: true;
        readonly scopes: readonly ["facility-default", "resident-specific"];
        readonly note: "Acceptable range is configured in QAPI Compass because PCC is not a reliable configurable threshold source.";
    };
    readonly qmAnchor: {};
    readonly narrativeOnly: false;
    readonly dedupStrategy: readonly ["residentId", "dataPointId", "effectiveDate"];
    readonly confidenceTierable: true;
    readonly note: "Respirations from Weight & Vitals Summary. Out-of-range is a deterministic configured-range flag, not clinical interpretation.";
}, {
    readonly id: "vital.blood_pressure_systolic";
    readonly domain: "vitals";
    readonly mode: "score";
    readonly valueType: {
        readonly kind: "count";
        readonly unit: "mmHg";
    };
    readonly cadence: "daily";
    readonly boundary: "consistency";
    readonly thresholdPolicy: {
        readonly mode: "configured-range";
        readonly flags: readonly ["outside-range"];
        readonly configurable: true;
        readonly scopes: readonly ["facility-default", "resident-specific"];
        readonly note: "Acceptable range is configured in QAPI Compass because PCC is not a reliable configurable threshold source.";
    };
    readonly qmAnchor: {};
    readonly narrativeOnly: false;
    readonly dedupStrategy: readonly ["residentId", "dataPointId", "effectiveDate"];
    readonly confidenceTierable: true;
    readonly note: "Systolic blood pressure from Weight & Vitals Summary. Out-of-range is a deterministic configured-range flag, not clinical interpretation.";
}, {
    readonly id: "vital.blood_pressure_diastolic";
    readonly domain: "vitals";
    readonly mode: "score";
    readonly valueType: {
        readonly kind: "count";
        readonly unit: "mmHg";
    };
    readonly cadence: "daily";
    readonly boundary: "consistency";
    readonly thresholdPolicy: {
        readonly mode: "configured-range";
        readonly flags: readonly ["outside-range"];
        readonly configurable: true;
        readonly scopes: readonly ["facility-default", "resident-specific"];
        readonly note: "Acceptable range is configured in QAPI Compass because PCC is not a reliable configurable threshold source.";
    };
    readonly qmAnchor: {};
    readonly narrativeOnly: false;
    readonly dedupStrategy: readonly ["residentId", "dataPointId", "effectiveDate"];
    readonly confidenceTierable: true;
    readonly note: "Diastolic blood pressure from Weight & Vitals Summary. Out-of-range is a deterministic configured-range flag, not clinical interpretation.";
}, {
    readonly id: "cognition.bims";
    readonly domain: "cognition";
    readonly mode: "score";
    readonly valueType: {
        readonly kind: "score";
        readonly rangeMin: 0;
        readonly rangeMax: 15;
        readonly direction: "higherBetter";
        readonly sentinelValues: readonly [99];
        readonly versionSuffixStrip: true;
    };
    readonly cadence: "daily";
    readonly boundary: "consistency";
    readonly qmAnchor: {};
    readonly narrativeOnly: false;
    readonly dedupStrategy: readonly ["residentId", "dataPointId", "effectiveDate", "rawType"];
    readonly confidenceTierable: true;
    readonly note: "Assessment History. 99 = interview unable / staff-assessed → sentinel, excluded from the series (false delirium signal). Higher = better cognition.";
}, {
    readonly id: "mood.phq";
    readonly domain: "mood";
    readonly mode: "score";
    readonly valueType: {
        readonly kind: "score";
        readonly rangeMin: 0;
        readonly rangeMax: 27;
        readonly direction: "higherWorse";
        readonly sentinelValues: readonly [];
        readonly versionSuffixStrip: true;
    };
    readonly cadence: "daily";
    readonly boundary: "consistency";
    readonly qmAnchor: {
        readonly qm: "depressive-symptoms";
    };
    readonly narrativeOnly: false;
    readonly dedupStrategy: readonly ["residentId", "dataPointId", "effectiveDate", "rawType"];
    readonly confidenceTierable: true;
    readonly note: "Assessment History. PHQ-9 0–27, higher = more symptoms. If this facility uses a staff \"unable to interview\" code, add it to sentinelValues.";
}, {
    readonly id: "pain.score";
    readonly domain: "pain";
    readonly mode: "score";
    readonly valueType: {
        readonly kind: "score";
        readonly rangeMin: 0;
        readonly rangeMax: 10;
        readonly direction: "higherWorse";
        readonly sentinelValues: readonly [];
        readonly versionSuffixStrip: true;
    };
    readonly cadence: "daily";
    readonly boundary: "consistency";
    readonly qmAnchor: {
        readonly qm: "pain";
        readonly fTag: "F697";
    };
    readonly narrativeOnly: false;
    readonly dedupStrategy: readonly ["residentId", "dataPointId", "effectiveDate", "rawType"];
    readonly confidenceTierable: true;
    readonly note: "CONFIG-DEPENDENT: present only if the facility documents a structured pain score in Assessment History (like labs). Else pain is narrative → PCC + the PRN signal.";
}, {
    readonly id: "med.prn_followup";
    readonly domain: "pain";
    readonly mode: "event";
    readonly valueType: {
        readonly kind: "status";
        readonly values: readonly ["Effective", "Ineffective", "Unknown"];
    };
    readonly cadence: "daily";
    readonly boundary: "presence";
    readonly qmAnchor: {
        readonly qm: "pain";
        readonly fTag: "F697";
    };
    readonly narrativeOnly: false;
    readonly dedupStrategy: readonly ["residentId", "dataPointId", "effectiveDate", "medRef"];
    readonly confidenceTierable: true;
    readonly note: "PRN Medication Audit. boundary=presence: Unknown = absent follow-up = the gap; the app NEVER judges whether the med worked. Observation retains status, isolated medication name, psychotropic class and opaque medRef only; never note text or staff names (anti-AI). Ineffective surfaced as signal. Domain=pain is primary; PRN audit also covers behavioral PRN.";
}, {
    readonly id: "function.section_gg";
    readonly domain: "function";
    readonly mode: "score";
    readonly valueType: {
        readonly kind: "score";
        readonly rangeMin: 1;
        readonly rangeMax: 6;
        readonly direction: "higherBetter";
        readonly sentinelValues: readonly [];
        readonly versionSuffixStrip: false;
    };
    readonly cadence: "quarterly";
    readonly boundary: "consistency";
    readonly qmAnchor: {
        readonly qm: "function/mobility";
    };
    readonly narrativeOnly: false;
    readonly dedupStrategy: readonly ["residentId", "dataPointId", "effectiveDate"];
    readonly confidenceTierable: true;
    readonly note: "DEFERRED. ADL/functional decline is already covered by the iQIES QM layer (the long-stay \"need for help with ADLs increased\" measure + the Section GG-based SNF QRP self-care/mobility measures) — the monthly QM layer counted as done. The standalone ADL reports were cut (ADL Significant Change = PDF/narrow signal; ADL Index = empty). No parse target; vocabulary retained for when GG representation is confirmed. Revisit only if POC documentation fills the ADL grid in.";
}, {
    readonly id: "med.antipsychotic.new";
    readonly domain: "medication";
    readonly mode: "event";
    readonly valueType: {
        readonly kind: "presence";
    };
    readonly cadence: "daily";
    readonly boundary: "presence";
    readonly qmAnchor: {
        readonly qm: "antipsychotic";
        readonly fTag: "F758/F757";
    };
    readonly narrativeOnly: false;
    readonly dedupStrategy: readonly ["residentId", "dataPointId", "effectiveDate", "orderRef"];
    readonly confidenceTierable: true;
    readonly note: "Orders.";
}, {
    readonly id: "med.antipsychotic.active";
    readonly domain: "medication";
    readonly mode: "standing";
    readonly valueType: {
        readonly kind: "presence";
    };
    readonly cadence: "weekly";
    readonly boundary: "presence";
    readonly qmAnchor: {
        readonly qm: "antipsychotic";
        readonly fTag: "F758";
    };
    readonly narrativeOnly: false;
    readonly dedupStrategy: readonly ["residentId", "dataPointId", "effectiveDate"];
    readonly confidenceTierable: true;
    readonly note: "Weekly Orders sweep for the chemical-restraint picture. GDR appropriateness is clinical → PCC.";
}, {
    readonly id: "order.new";
    readonly domain: "order";
    readonly mode: "event";
    readonly valueType: {
        readonly kind: "status";
        readonly values: readonly ["medication", "monitoring", "diet", "diagnostic", "treatment", "other"];
    };
    readonly cadence: "daily";
    readonly boundary: "timeliness";
    readonly qmAnchor: {
        readonly fTag: "F580/F656";
    };
    readonly narrativeOnly: false;
    readonly dedupStrategy: readonly ["residentId", "dataPointId", "effectiveDate", "orderRef"];
    readonly confidenceTierable: true;
    readonly note: "New orders, broken out by order TYPE (the status value) so the morning review groups them. High-signal subtypes that drive their own QM/workflow stay separate (med.antipsychotic.new, med.antibiotic.new). A diagnostic/lab ORDER (e.g. a chest X-ray) lands here as type=diagnostic — the orderable is captured; reviewing the RESULTS is manual (Lane 3). Categories adjustable per facility.";
}, {
    readonly id: "device.indwelling_catheter";
    readonly domain: "device";
    readonly mode: "standing";
    readonly valueType: {
        readonly kind: "presence";
    };
    readonly cadence: "daily";
    readonly boundary: "presence";
    readonly qmAnchor: {
        readonly qm: "catheter/CAUTI";
        readonly fTag: "F690";
    };
    readonly narrativeOnly: false;
    readonly dedupStrategy: readonly ["residentId", "dataPointId", "effectiveDate"];
    readonly confidenceTierable: false;
    readonly note: "Care Profile (CSV).";
}, {
    readonly id: "device.iv";
    readonly domain: "device";
    readonly mode: "standing";
    readonly valueType: {
        readonly kind: "presence";
    };
    readonly cadence: "daily";
    readonly boundary: "presence";
    readonly qmAnchor: {};
    readonly narrativeOnly: false;
    readonly dedupStrategy: readonly ["residentId", "dataPointId", "effectiveDate"];
    readonly confidenceTierable: false;
    readonly note: "Care Profile (CSV).";
}, {
    readonly id: "device.enteral_feeding";
    readonly domain: "device";
    readonly mode: "standing";
    readonly valueType: {
        readonly kind: "presence";
    };
    readonly cadence: "daily";
    readonly boundary: "presence";
    readonly qmAnchor: {};
    readonly narrativeOnly: false;
    readonly dedupStrategy: readonly ["residentId", "dataPointId", "effectiveDate"];
    readonly confidenceTierable: false;
    readonly note: "Care Profile (CSV).";
}, {
    readonly id: "device.dialysis";
    readonly domain: "device";
    readonly mode: "standing";
    readonly valueType: {
        readonly kind: "presence";
    };
    readonly cadence: "daily";
    readonly boundary: "presence";
    readonly qmAnchor: {};
    readonly narrativeOnly: false;
    readonly dedupStrategy: readonly ["residentId", "dataPointId", "effectiveDate"];
    readonly confidenceTierable: false;
    readonly note: "Care Profile (CSV).";
}, {
    readonly id: "device.ostomy";
    readonly domain: "device";
    readonly mode: "standing";
    readonly valueType: {
        readonly kind: "presence";
    };
    readonly cadence: "daily";
    readonly boundary: "presence";
    readonly qmAnchor: {};
    readonly narrativeOnly: false;
    readonly dedupStrategy: readonly ["residentId", "dataPointId", "effectiveDate"];
    readonly confidenceTierable: false;
    readonly note: "Care Profile (CSV).";
}, {
    readonly id: "device.alarm";
    readonly domain: "device";
    readonly mode: "standing";
    readonly valueType: {
        readonly kind: "presence";
    };
    readonly cadence: "daily";
    readonly boundary: "presence";
    readonly qmAnchor: {};
    readonly narrativeOnly: false;
    readonly dedupStrategy: readonly ["residentId", "dataPointId", "effectiveDate"];
    readonly confidenceTierable: false;
    readonly note: "UNIVERSAL-ONLY: waypointe is alarm-free (CMS-preferred), so the PCC profile does NOT map this. Demonstrates a catalog data point with no profile mapping — other EHR profiles may use it.";
}, {
    readonly id: "device.wanderguard";
    readonly domain: "device";
    readonly mode: "standing";
    readonly valueType: {
        readonly kind: "presence";
    };
    readonly cadence: "daily";
    readonly boundary: "presence";
    readonly qmAnchor: {};
    readonly narrativeOnly: false;
    readonly dedupStrategy: readonly ["residentId", "dataPointId", "effectiveDate"];
    readonly confidenceTierable: false;
    readonly note: "PCC maps this ONLY if entered as a standardized \"other\" string or a discrete field — do NOT fuzzy-match free text. Elopement signal is the wander/elopement-risk assessment if one exists.";
}, {
    readonly id: "census.admission";
    readonly domain: "census";
    readonly mode: "event";
    readonly valueType: {
        readonly kind: "presence";
    };
    readonly cadence: "daily";
    readonly boundary: "timeliness";
    readonly qmAnchor: {
        readonly fTag: "F655/F656";
    };
    readonly narrativeOnly: false;
    readonly dedupStrategy: readonly ["residentId", "dataPointId", "effectiveDate", "adtEventId"];
    readonly confidenceTierable: true;
    readonly note: "ADT event. Detailed Census daily import is the primary report source when available; manual ADT widget remains fallback/override. Triggers MISSING-lite + admit audit (baseline + comprehensive CP timeliness).";
}, {
    readonly id: "census.readmission";
    readonly domain: "census";
    readonly mode: "event";
    readonly valueType: {
        readonly kind: "presence";
    };
    readonly cadence: "daily";
    readonly boundary: "timeliness";
    readonly qmAnchor: {
        readonly fTag: "F655/F656";
    };
    readonly narrativeOnly: false;
    readonly dedupStrategy: readonly ["residentId", "dataPointId", "effectiveDate", "adtEventId"];
    readonly confidenceTierable: true;
    readonly note: "ADT event. Detailed Census daily import is the primary report source when available; manual ADT widget remains fallback/override. May trigger a DIFFERENT required-assessment set than initial admit — MISSING-lite config distinguishes by event TYPE.";
}, {
    readonly id: "census.discharge";
    readonly domain: "census";
    readonly mode: "event";
    readonly valueType: {
        readonly kind: "presence";
    };
    readonly cadence: "daily";
    readonly boundary: "timeliness";
    readonly qmAnchor: {};
    readonly narrativeOnly: false;
    readonly dedupStrategy: readonly ["residentId", "dataPointId", "effectiveDate", "adtEventId"];
    readonly confidenceTierable: true;
    readonly note: "ADT event. Detailed Census daily import is the primary report source when available; manual ADT widget remains fallback/override. STOPS the open MISSING-lite clock when unsatisfied.";
}, {
    readonly id: "census.death";
    readonly domain: "census";
    readonly mode: "event";
    readonly valueType: {
        readonly kind: "presence";
    };
    readonly cadence: "daily";
    readonly boundary: "timeliness";
    readonly qmAnchor: {};
    readonly narrativeOnly: false;
    readonly dedupStrategy: readonly ["residentId", "dataPointId", "effectiveDate", "adtEventId"];
    readonly confidenceTierable: true;
    readonly note: "ADT event. Detailed Census daily import is the primary report source when available; manual ADT widget remains fallback/override. Like discharge — stops the clock.";
}, {
    readonly id: "census.hospital_transfer";
    readonly domain: "census";
    readonly mode: "event";
    readonly valueType: {
        readonly kind: "presence";
    };
    readonly cadence: "daily";
    readonly boundary: "presence";
    readonly qmAnchor: {
        readonly qm: "QRP-rehospitalization";
    };
    readonly narrativeOnly: false;
    readonly dedupStrategy: readonly ["residentId", "dataPointId", "effectiveDate", "adtEventId"];
    readonly confidenceTierable: true;
    readonly note: "ADT event. Detailed Census daily import is the primary report source when available; manual ADT widget remains fallback/override. Clinical change-of-condition detail is narrative → PCC (not modeled; MISSING-lite excludes change-of-condition).";
}, {
    readonly id: "census.ed_visit";
    readonly domain: "census";
    readonly mode: "event";
    readonly valueType: {
        readonly kind: "presence";
    };
    readonly cadence: "daily";
    readonly boundary: "presence";
    readonly qmAnchor: {
        readonly qm: "QRP-ED";
    };
    readonly narrativeOnly: false;
    readonly dedupStrategy: readonly ["residentId", "dataPointId", "effectiveDate", "adtEventId"];
    readonly confidenceTierable: true;
    readonly note: "ADT event. Detailed Census daily import is the primary report source when available; manual ADT widget remains fallback/override. Clinical detail → PCC.";
}, {
    readonly id: "census.care_context";
    readonly domain: "census";
    readonly mode: "standing";
    readonly valueType: {
        readonly kind: "status";
        readonly values: readonly ["skilled", "long_term_care", "hospice", "other", "needs_mapping"];
    };
    readonly cadence: "daily";
    readonly boundary: "presence";
    readonly qmAnchor: {};
    readonly narrativeOnly: false;
    readonly dedupStrategy: readonly ["residentId", "dataPointId", "effectiveDate", "payerCode", "careLevel"];
    readonly confidenceTierable: true;
    readonly note: "Detailed Census payer/care-level context for ops scheduling. Source fields classify the resident setting only after facility mapping; PCC starter guesses are configurable and not clinical rules.";
}, {
    readonly id: "census.hospice";
    readonly domain: "census";
    readonly mode: "standing";
    readonly valueType: {
        readonly kind: "presence";
    };
    readonly cadence: "daily";
    readonly boundary: "presence";
    readonly qmAnchor: {};
    readonly narrativeOnly: false;
    readonly dedupStrategy: readonly ["residentId", "dataPointId", "effectiveDate"];
    readonly confidenceTierable: false;
    readonly note: "Care Profile (CSV) — hospice level-of-care status.";
}, {
    readonly id: "care_plan.baseline_completed";
    readonly domain: "care_plan";
    readonly mode: "event";
    readonly valueType: {
        readonly kind: "presence";
    };
    readonly cadence: "daily";
    readonly boundary: "timeliness";
    readonly qmAnchor: {};
    readonly narrativeOnly: false;
    readonly dedupStrategy: readonly ["residentId", "dataPointId", "effectiveDate", "rawType"];
    readonly confidenceTierable: true;
    readonly note: "MISSING-lite documentation proof. Usually a PCC UDA/assessment visible in Assessment History; manual evidence is the fallback when a facility does not map it.";
}, {
    readonly id: "care_plan.discharge_summary_completed";
    readonly domain: "care_plan";
    readonly mode: "event";
    readonly valueType: {
        readonly kind: "presence";
    };
    readonly cadence: "daily";
    readonly boundary: "timeliness";
    readonly qmAnchor: {};
    readonly narrativeOnly: false;
    readonly dedupStrategy: readonly ["residentId", "dataPointId", "effectiveDate", "rawType"];
    readonly confidenceTierable: true;
    readonly note: "MISSING-lite documentation proof for discharge recap/summary. Usually a PCC UDA/assessment visible in Assessment History; manual evidence is the fallback.";
}, {
    readonly id: "mds.obra_admission_completed";
    readonly domain: "mds";
    readonly mode: "event";
    readonly valueType: {
        readonly kind: "presence";
    };
    readonly cadence: "daily";
    readonly boundary: "timeliness";
    readonly qmAnchor: {};
    readonly narrativeOnly: false;
    readonly dedupStrategy: readonly ["residentId", "dataPointId", "effectiveDate", "rawType"];
    readonly confidenceTierable: true;
    readonly note: "MISSING-lite documentation proof for OBRA Admission MDS completion. Map from Assessment History/UDA when present; exact authority/citation lives on the due rule, not this catalog row.";
}, {
    readonly id: "mds.obra_discharge_completed";
    readonly domain: "mds";
    readonly mode: "event";
    readonly valueType: {
        readonly kind: "presence";
    };
    readonly cadence: "daily";
    readonly boundary: "timeliness";
    readonly qmAnchor: {};
    readonly narrativeOnly: false;
    readonly dedupStrategy: readonly ["residentId", "dataPointId", "effectiveDate", "rawType"];
    readonly confidenceTierable: true;
    readonly note: "MISSING-lite documentation proof for OBRA Discharge MDS completion. Map from Assessment History/UDA when present; exact authority/citation lives on the due rule.";
}, {
    readonly id: "mds.reentry_tracking_completed";
    readonly domain: "mds";
    readonly mode: "event";
    readonly valueType: {
        readonly kind: "presence";
    };
    readonly cadence: "daily";
    readonly boundary: "timeliness";
    readonly qmAnchor: {};
    readonly narrativeOnly: false;
    readonly dedupStrategy: readonly ["residentId", "dataPointId", "effectiveDate", "rawType"];
    readonly confidenceTierable: true;
    readonly note: "MISSING-lite documentation proof for reentry tracking. Reentry rules are separate from admission MDS rules.";
}, {
    readonly id: "med.reconciliation_completed";
    readonly domain: "medication";
    readonly mode: "event";
    readonly valueType: {
        readonly kind: "presence";
    };
    readonly cadence: "daily";
    readonly boundary: "timeliness";
    readonly qmAnchor: {};
    readonly narrativeOnly: false;
    readonly dedupStrategy: readonly ["residentId", "dataPointId", "effectiveDate", "rawType"];
    readonly confidenceTierable: true;
    readonly note: "MISSING-lite documentation proof for medication reconciliation after transition. Usually a PCC UDA/assessment visible in Assessment History; manual evidence is the fallback.";
}, {
    readonly id: "nursing.initial_assessment_completed";
    readonly domain: "nursing";
    readonly mode: "event";
    readonly valueType: {
        readonly kind: "presence";
    };
    readonly cadence: "daily";
    readonly boundary: "timeliness";
    readonly qmAnchor: {};
    readonly narrativeOnly: false;
    readonly dedupStrategy: readonly ["residentId", "dataPointId", "effectiveDate", "rawType"];
    readonly confidenceTierable: true;
    readonly note: "MISSING-lite documentation proof for initial nursing assessment. Usually a PCC UDA/assessment visible in Assessment History; manual evidence is the fallback.";
}, {
    readonly id: "nursing.reassessment_completed";
    readonly domain: "nursing";
    readonly mode: "event";
    readonly valueType: {
        readonly kind: "presence";
    };
    readonly cadence: "daily";
    readonly boundary: "timeliness";
    readonly qmAnchor: {};
    readonly narrativeOnly: false;
    readonly dedupStrategy: readonly ["residentId", "dataPointId", "effectiveDate", "rawType"];
    readonly confidenceTierable: true;
    readonly note: "MISSING-lite documentation proof for post-reentry nursing reassessment. Usually a PCC UDA/assessment visible in Assessment History; manual evidence is the fallback.";
}, {
    readonly id: "behavior.episode";
    readonly domain: "behavior";
    readonly mode: "event";
    readonly valueType: {
        readonly kind: "presence";
    };
    readonly cadence: "daily";
    readonly boundary: "consistency";
    readonly qmAnchor: {
        readonly qm: "depressive-symptoms";
    };
    readonly narrativeOnly: false;
    readonly dedupStrategy: readonly ["residentId", "dataPointId", "effectiveDate", "rowRef"];
    readonly confidenceTierable: true;
    readonly note: "Behavior Monitoring grid (image/vector geometry parser). Carries 4 behavior families + interventions + outcome (Same/Better) in payload. boundary=consistency: every row must resolve to ≥1 behavior + ≥1 intervention + outcome (per-row validation); anomalies flagged, nothing silently blank. App NEVER judges intervention appropriateness. Pairs with antipsychotic + diagnosis = the chemical-restraint assembly.";
}, {
    readonly id: "behavior.note";
    readonly domain: "behavior";
    readonly mode: "event";
    readonly valueType: {
        readonly kind: "presence";
    };
    readonly cadence: "daily";
    readonly boundary: "presence";
    readonly qmAnchor: {};
    readonly narrativeOnly: false;
    readonly dedupStrategy: readonly ["residentId", "dataPointId", "effectiveDate"];
    readonly confidenceTierable: false;
    readonly note: "Verbatim lift + attach (parserType=verbatim); NEVER parsed for meaning (anti-AI). The text rides as an attached payload, not a typed value (see valueType FLAG in DataPoint.ts). Distinct from the behavior grid.";
}, {
    readonly id: "med.o2_order";
    readonly domain: "respiratory";
    readonly mode: "standing";
    readonly valueType: {
        readonly kind: "presence";
    };
    readonly cadence: "daily";
    readonly boundary: "presence";
    readonly qmAnchor: {};
    readonly narrativeOnly: false;
    readonly dedupStrategy: readonly ["residentId", "dataPointId", "effectiveDate", "orderRef"];
    readonly confidenceTierable: true;
    readonly note: "O2 orders from Orders. New-O2 is caught by order.new / event detection. (Respiratory/O2 added from Critical Element Pathways.)";
}, {
    readonly id: "respiratory.o2_sat";
    readonly domain: "respiratory";
    readonly mode: "score";
    readonly valueType: {
        readonly kind: "score";
        readonly rangeMin: 70;
        readonly rangeMax: 100;
        readonly direction: "higherBetter";
        readonly sentinelValues: readonly [];
        readonly versionSuffixStrip: false;
    };
    readonly cadence: "daily";
    readonly boundary: "consistency";
    readonly thresholdPolicy: {
        readonly mode: "configured-range";
        readonly flags: readonly ["outside-range"];
        readonly configurable: true;
        readonly scopes: readonly ["facility-default", "resident-specific"];
        readonly note: "Acceptable O2 saturation range is configured in QAPI Compass because PCC is not a reliable configurable threshold source.";
    };
    readonly qmAnchor: {};
    readonly narrativeOnly: false;
    readonly dedupStrategy: readonly ["residentId", "dataPointId", "effectiveDate"];
    readonly confidenceTierable: true;
    readonly note: "O2 sat from Weight & Vitals. A vital, not a versioned assessment (versionSuffixStrip=false). Low-sat threshold in config (consistency, not clinical judgment).";
}, {
    readonly id: "restraint.bed_rails";
    readonly domain: "restraint";
    readonly mode: "standing";
    readonly valueType: {
        readonly kind: "presence";
    };
    readonly cadence: "daily";
    readonly boundary: "presence";
    readonly qmAnchor: {
        readonly qm: "physical-restraint";
        readonly fTag: "F604/F605";
    };
    readonly narrativeOnly: false;
    readonly dedupStrategy: readonly ["residentId", "dataPointId", "effectiveDate"];
    readonly confidenceTierable: false;
    readonly note: "Care Profile (CSV) restraint item. (Physical restraints added from Critical Element Pathways.)";
}, {
    readonly id: "restraint.physical";
    readonly domain: "restraint";
    readonly mode: "standing";
    readonly valueType: {
        readonly kind: "presence";
    };
    readonly cadence: "daily";
    readonly boundary: "presence";
    readonly qmAnchor: {
        readonly qm: "physical-restraint";
        readonly fTag: "F604/F605";
    };
    readonly narrativeOnly: false;
    readonly dedupStrategy: readonly ["residentId", "dataPointId", "effectiveDate"];
    readonly confidenceTierable: false;
    readonly note: "Care Profile (CSV) + Orders. A vest restraint sitting in Care Profile \"other\" is a restraint under-capture worth fixing.";
}, {
    readonly id: "diagnosis.active";
    readonly domain: "diagnostics";
    readonly mode: "standing";
    readonly valueType: {
        readonly kind: "presence";
    };
    readonly cadence: "daily";
    readonly boundary: "presence";
    readonly qmAnchor: {};
    readonly narrativeOnly: false;
    readonly dedupStrategy: readonly ["residentId", "dataPointId", "effectiveDate", "icdCode"];
    readonly confidenceTierable: false;
    readonly note: "Diagnosis report (CSV — cleanest). Parsed as med-justification CONTEXT, not as a diagnostics-review feature (that loop is manual). Paired with Detailed Census (new admits bring new dx).";
}, {
    readonly id: "diagnosis.resolved";
    readonly domain: "diagnostics";
    readonly mode: "standing";
    readonly valueType: {
        readonly kind: "presence";
    };
    readonly cadence: "weekly";
    readonly boundary: "consistency";
    readonly qmAnchor: {};
    readonly narrativeOnly: false;
    readonly dedupStrategy: readonly ["residentId", "dataPointId", "effectiveDate", "icdCode"];
    readonly confidenceTierable: false;
    readonly note: "Diagnosis report. Resolved dx + still-running med = unnecessary-med consistency flag. Cross-check runs on a periodic pass, not every morning (cadence=weekly).";
}, {
    readonly id: "lab.result";
    readonly domain: "diagnostics";
    readonly mode: "event";
    readonly valueType: {
        readonly kind: "status";
        readonly values: readonly ["normal", "abnormal", "critical", "pending", "unknown"];
    };
    readonly cadence: "daily";
    readonly boundary: "timeliness";
    readonly thresholdPolicy: {
        readonly mode: "source-provided";
        readonly flags: readonly ["source-abnormal", "source-critical", "source-pending"];
        readonly configurable: false;
        readonly scopes: readonly ["source-report"];
        readonly note: "Flag source-provided abnormal/critical/pending status or source reference-range markers. Do not interpret raw lab values in app logic.";
    };
    readonly qmAnchor: {
        readonly qm: "physician-services-follow-up";
    };
    readonly narrativeOnly: false;
    readonly dedupStrategy: readonly ["residentId", "dataPointId", "effectiveDate", "labRef"];
    readonly confidenceTierable: true;
    readonly note: "Labs report, when labs are entered structurally and the report is available/configured. Parse source-provided result/status only; the app never interprets lab values or decides clinical significance.";
}, {
    readonly id: "alert.clinical";
    readonly domain: "diagnostics";
    readonly mode: "event";
    readonly valueType: {
        readonly kind: "presence";
    };
    readonly cadence: "daily";
    readonly boundary: "timeliness";
    readonly thresholdPolicy: {
        readonly mode: "source-provided";
        readonly flags: readonly ["source-abnormal", "source-critical"];
        readonly configurable: false;
        readonly scopes: readonly ["source-report"];
        readonly note: "Flag because the source export raised the alert. Do not interpret raw values in app logic.";
    };
    readonly qmAnchor: {
        readonly qm: "physician-services-follow-up";
    };
    readonly narrativeOnly: false;
    readonly dedupStrategy: readonly ["residentId", "dataPointId", "effectiveDate", "alertRef"];
    readonly confidenceTierable: true;
    readonly note: "Clinical Alerts EXPORT (PDF, not the live dashboard) — the critical-value / system-raised-alert feed. Pairs with lab.result when the structured Labs report is available. Presence/timeliness only: a critical value fired → acknowledge / follow up. The app NEVER interprets the value.";
}];
/** Precise literal union of every catalog id. Profiles reference this. */
export type DataPointId = (typeof dataPointCatalog)[number]['id'];
export declare const DATA_POINT_IDS: readonly DataPointId[];
/** O(1) lookup by id. */
export declare const dataPointById: Readonly<Record<DataPointId, DataPointDefinition>>;
