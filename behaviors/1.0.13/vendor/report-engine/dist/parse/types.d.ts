/**
 * Neutral parser contract for the Lodestone report engine.
 *
 * The engine's one job (SHARED-ENGINE-SAFETY.md, Rule 5): read a report ->
 * produce neutral data points. Nothing product-specific lives here: no agenda,
 * no action items, no trending, no PHI persistence. Every recognized
 * observation is keyed to the shared canonical DataPoint catalog.
 */
import type { Cadence, Domain, ParserType } from '../schema/DataPoint.js';
import type { DataPointId } from '../schema/dataPointCatalog.js';
import type { BehaviorPdfGeometryDocument } from './behaviorGeometry.js';
/** Recognized report families. Support/context reports are layered in as parsers land. */
export type ReportFamily = 'infection-line-list' | 'detailed-census' | 'diagnosis' | 'orders' | 'prn-med-audit' | 'incident-analysis' | 'skin-wound' | 'nutrition' | 'assessment-history' | 'behavior-monitoring' | 'progress-notes' | 'unknown';
export interface CanonicalObservationSource {
    report: string;
    reportId?: string;
    sourceField?: string;
    noteType?: string;
    parserType: ParserType;
    cadence?: Cadence;
    fileName?: string;
    rowId?: string;
    pageNumber?: number;
    section?: string;
    runDate?: string;
    effectiveDate?: string;
}
export interface CanonicalParsedObservation {
    dataPointId: DataPointId;
    ehrId: string;
    profileVersion: string;
    source: CanonicalObservationSource;
    resident?: {
        sourceResidentKey?: string;
        residentName?: string;
        facilityResidentId?: string;
    };
    value?: unknown;
    confidence?: string;
    warnings?: readonly string[];
}
/**
 * One neutral, product-agnostic parsed row: a review candidate, never a
 * finalized finding. Presence-check semantics only: we lift what the report
 * printed, and we never infer clinical meaning.
 */
export interface NeutralRow {
    /** Canonical ID for the row's primary observation. */
    dataPointId: DataPointId;
    /** Convenience only, derived from dataPointById[dataPointId].domain. */
    domain: Domain;
    /** Non-semantic display bucket, for example 'uti'. Never a canonical ID. */
    subtype?: string;
    /** Resident display name exactly as printed. */
    resident: string;
    /** Resident # / MRN when the report carries one. */
    residentKey?: string;
    /** ISO yyyy-mm-dd when resolvable; otherwise the raw printed value. */
    eventDate?: string;
    /** Room / unit when printed. */
    location?: string;
    /** Short human-readable one-liner for the candidate list. */
    summary: string;
    /** Domain-specific extracted fields (organism, site, antibiotic, ...). */
    fields: Record<string, string>;
    /** Stable-ish per-row id for dedup / traceability. */
    sourceRowRef: string;
    /** Canonical observations represented by this source row. */
    observations: CanonicalParsedObservation[];
}
export interface ParseWarning {
    code: string;
    message: string;
    rowRef?: string;
}
export interface ParsedReport {
    family: ReportFamily;
    /** The primary canonical domain this report feeds, or null if unrecognized. */
    domain: Domain | null;
    rowCount: number;
    rows: NeutralRow[];
    /** Flattened canonical observations emitted by all parsed rows. */
    observations: CanonicalParsedObservation[];
    warnings: ParseWarning[];
    summary?: ParsedReportSummary;
}
export interface ParsedReportMetric {
    key: string;
    label: string;
    value: number | string;
    intent?: 'neutral' | 'good' | 'warning' | 'attention';
}
export interface ParsedReportSummarySection {
    key: string;
    label: string;
    metrics: ParsedReportMetric[];
}
export interface ParsedReportSummary {
    title: string;
    metrics: ParsedReportMetric[];
    sections?: ParsedReportSummarySection[];
}
/** Field name -> accepted column header aliases (case/space-insensitive). */
export interface ColumnAliasMap {
    readonly [field: string]: readonly string[];
}
/** How a family recognizes its own report before parsing rows. */
export interface FamilyRecognition {
    readonly reportFamily: ReportFamily;
    readonly filenameHints: readonly string[];
    readonly columnAnchors: readonly string[];
    readonly textAnchors: readonly string[];
}
export interface ParseOptions {
    /** Original file name, used for family recognition by filename hint. */
    fileName?: string;
    /** Positioned PDF geometry for Behavior Monitoring reports. */
    behaviorGeometry?: BehaviorPdfGeometryDocument;
}
