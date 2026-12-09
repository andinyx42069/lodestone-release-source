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
export declare const pccProfile: EHRProfile;
