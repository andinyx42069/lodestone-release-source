import type { Domain } from './schema/DataPoint.js';
import type { DataPointId } from './schema/dataPointCatalog.js';
import type { EHRProfile, ProfileMapping } from './schema/EHRProfile.js';
import type { ReportFamily } from './parse/types.js';
export type ReportDomainKind = 'clinical' | 'support';
export type ReportSuiteDomainId = Domain;
export interface ReportDomainDef {
    id: ReportSuiteDomainId;
    kind: ReportDomainKind;
    index: string;
    name: string;
    accent: string;
    dataPointIds: readonly DataPointId[];
}
export interface ReportSignature {
    domain: ReportSuiteDomainId;
    dataPointIds: readonly DataPointId[];
    mappings: readonly ProfileMapping[];
    reportLabel: string;
    reportNames: readonly string[];
    sourceSystem: string;
    profileVersion: string;
    expectedExtensions: readonly string[];
    engineFamily?: ReportFamily;
}
export interface ReportRecognitionInput {
    fileName: string;
    contentText?: string;
}
export interface ReportRecognition {
    signature: ReportSignature;
    family: ReportFamily | null;
    reason: 'mapping-file-name' | 'mapping-content-family';
}
export declare const DEFAULT_EHR_PROFILE: EHRProfile;
export declare const WAYPOINTE_PROFILE: EHRProfile;
export declare function buildReportSuiteDomains(profile?: EHRProfile, scope?: readonly DataPointId[]): readonly ReportDomainDef[];
export declare function buildReportSignatures(profile?: EHRProfile, scope?: readonly DataPointId[]): readonly ReportSignature[];
export declare const PROFILE_DERIVED_REPORT_DOMAINS: readonly ReportDomainDef[];
export declare const SUPPORT_REPORT_DOMAINS: readonly ReportDomainDef[];
export declare const ALL_REPORT_DOMAINS: readonly ReportDomainDef[];
export declare const PCC_REPORT_SIGNATURES: readonly ReportSignature[];
export declare function recognizeReport(input: ReportRecognitionInput, profile?: EHRProfile): ReportRecognition | undefined;
