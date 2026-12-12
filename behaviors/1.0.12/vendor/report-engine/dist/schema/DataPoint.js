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
export {};
