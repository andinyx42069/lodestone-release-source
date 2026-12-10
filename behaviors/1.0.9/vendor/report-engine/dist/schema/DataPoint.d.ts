/**
 * QAPI Compass — Universal, EHR-neutral data-point TYPE VOCABULARY.
 *
 * This is the type catalog every EHR adapter maps to, and that resident facts
 * are INSTANCES of. For universal facts, the resident ledger `factType` is the
 * `DataPointId` from this catalog (see dataPointCatalog.ts), plus a value whose
 * shape matches that data point's `valueType`. PCC is the FIRST profile, not a
 * dependency — no PCC specifics live here (they live in profiles/pcc.profile.ts).
 *
 * ──────────────────────────────────────────────────────────────────────────
 * RECONCILE WITH THE v2 ENGINE — DO NOT FORK. This module is ADDITIVE
 * vocabulary on top of the existing v2 structures (verify exact names in-repo):
 *   1. factType ↔ DataPointId. The fact schema (IQapiRecords.ts) already keys
 *      facts by `factType`. `DataPointId` (dataPointCatalog.ts) IS that key —
 *      extend the existing factType union with the new ids; do NOT stand up a
 *      parallel id system.
 *   2. Ledger key. ResidentCompositeFacts.ts already dedups on
 *      residentId + factType + effectiveDate + sourceReportId + value (with the
 *      same-day / richer-source fall rule in ResidentCompositeFactExtraction.ts).
 *      `dedupStrategy` below is DESCRIPTIVE — where it names a field not in that
 *      key (orderRef, adtEventId, sourceIncidentId), first check whether
 *      sourceReportId + value already covers it; extend the key only with a
 *      documented reason. Do NOT reimplement the ledger or the fall dedup.
 *   3. Confidence. Extraction already tags LowFreeText vs HighTypedCell.
 *      `confidenceTierable: true` = carries that tag; CSV sources are always
 *      HighTypedCell. Do NOT add a third confidence system.
 *   4. Snapshot reuse. ResidentCompositeSnapshot already exposes census/identity,
 *      active infection/antibiotic/isolation/catheter (currentAntibiotic + history),
 *      wound + nutrition/weight trends, recent falls + 90-day count, weekly-risk.
 *      Map data points in those domains onto the EXISTING snapshot fields; extend
 *      it only for genuinely new points (behavior, restraints, hydration,
 *      respiratory, mood, cognition, pain, devices beyond catheter, census ADT,
 *      diagnoses, clinical alerts, new orders). Keep the 5 QM rule adapters'
 *      inputs intact (qualityMeasureFalls / NutritionWeight / UtiSurveillance /
 *      CatheterNecessity / SkinIntegrity).
 * ──────────────────────────────────────────────────────────────────────────
 */
export type Domain = 'skin' | 'falls' | 'infection' | 'nutrition' | 'hydration' | 'cognition' | 'mood' | 'pain' | 'function' | 'medication' | 'device' | 'census' | 'behavior' | 'respiratory' | 'restraint' | 'diagnostics' | 'vitals' | 'order' | 'care_plan' | 'mds' | 'nursing';
export type Mode = 'event' | 'standing' | 'score';
export type Cadence = 'daily' | 'weekly' | 'monthly' | 'quarterly';
export type Boundary = 'presence' | 'consistency' | 'timeliness';
export type ParserType = 'csv' | 'pdf-table' | 'pdf-coordinate' | 'verbatim';
export type ScoreDirection = 'higherBetter' | 'higherWorse';
export interface ScoreValueType {
    kind: 'score';
    /**
     * Instrument/math bounds only; flag thresholds live in thresholdPolicy.
     * Omit `rangeMax` when the tool is open-ended (for example, a symptom-count
     * screener where the presence of any point matters, not the magnitude).
     */
    rangeMin: number;
    rangeMax?: number;
    direction: ScoreDirection;
    /**
     * Out-of-range codes that are NOT points on the scale (e.g. BIMS 99 =
     * "interview unable / staff-assessed"). Parsers MUST exclude these from the
     * numeric series so they don't create false spikes / misfire the signal.
     */
    sentinelValues: readonly number[];
    /**
     * True when the score's meaningful bounds come from the configured instrument,
     * not from a universal scale. If no profile/facility tool profile is mapped,
     * readiness must treat the source as needing mapping instead of falling back
     * to vendor-specific seed values.
     */
    requiresToolProfile?: boolean;
    /**
     * When true, strip the PCC-style version suffix "- V N" from the assessment
     * Type before trending, or the series fragments per version.
     */
    versionSuffixStrip: boolean;
}
export interface PresenceValueType {
    kind: 'presence';
}
export interface StatusValueType {
    kind: 'status';
    values: readonly string[];
}
export interface CountValueType {
    kind: 'count';
    unit?: string;
}
export interface DateValueType {
    kind: 'date';
}
export type ValueType = ScoreValueType | PresenceValueType | StatusValueType | CountValueType | DateValueType;
export type ThresholdPolicyMode = 'source-provided' | 'configured-range';
export type ThresholdFlag = 'below-min' | 'above-max' | 'outside-range' | 'source-abnormal' | 'source-critical' | 'source-pending';
export type ThresholdScope = 'source-report' | 'facility-default' | 'resident-specific';
export interface ThresholdPolicy {
    /**
     * source-provided: flag from source status/reference-range markers only.
     * configured-range: compare against QAPI Compass config, never PCC's alert config.
     */
    mode: ThresholdPolicyMode;
    flags: readonly ThresholdFlag[];
    configurable: boolean;
    scopes: readonly ThresholdScope[];
    note?: string;
}
export interface QmAnchor {
    /**
     * CONFIG, facility-verified, ILLUSTRATIVE. Never hard-asserted in logic.
     * A pointer for the workflow layer, validated against current Appendix PP
     * per facility — not a clinical rule.
     */
    qm?: string;
    fTag?: string;
}
export interface DataPointDefinition {
    /** Stable, neutral key. The literal union DataPointId is derived from the registry. */
    id: string;
    domain: Domain;
    mode: Mode;
    valueType: ValueType;
    cadence: Cadence;
    /** The strongest check the engine performs here. NEVER quality/adequacy. */
    boundary: Boundary;
    /**
     * Deterministic flag policy. This is separate from score range bounds:
     * ranges define valid scale/input space; thresholds decide when a value lights
     * up for review. Threshold checks still stay inside presence/consistency/
     * timeliness and never become clinical judgment.
     */
    thresholdPolicy?: ThresholdPolicy;
    /** Illustrative, facility-verified config — never hard logic. */
    qmAnchor?: QmAnchor;
    /**
     * Event with no structured trigger — caught in PCC by the human, by design
     * (Lane 3). Do NOT fabricate a flag for these.
     */
    narrativeOnly: boolean;
    /**
     * Fact fields composing this data point's contribution to the EXISTING ledger
     * idempotency key. Inputs only — the ledger policy is unchanged.
     */
    dedupStrategy: readonly string[];
    confidenceTierable: boolean;
    /** Optional modeling rationale / source caveat. */
    note?: string;
}
