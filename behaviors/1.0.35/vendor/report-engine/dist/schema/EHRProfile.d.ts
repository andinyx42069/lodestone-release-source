import type { Cadence, ParserType, ScoreDirection } from './DataPoint.js';
import type { DataPointId } from './dataPointCatalog.js';
export interface ParseStatusFilter {
    keep?: readonly string[];
    drop?: readonly string[];
}
export type SourceIdentitySensitivity = 'strict' | 'balanced' | 'lenient';
export type MappingHealthStatus = 'Unknown' | 'Passing' | 'Needs Review' | 'Broken';
export type ProfileMappingSourceConfigStatus = 'Configured' | 'Needs Mapping' | 'Unavailable' | 'Manual' | 'Retired';
export interface MappingHealthPolicy {
    /**
     * Strict catches smaller source changes; lenient avoids noise for cosmetic
     * exports. Balanced is the default DON-facing readiness posture.
     */
    sourceIdentitySensitivity: SourceIdentitySensitivity;
    minimumIdentityConfidence: number;
}
export interface AssessmentToolProfile {
    profileId: string;
    dataPointId: DataPointId;
    toolName: string;
    rangeMin: number;
    rangeMax?: number;
    direction: ScoreDirection;
    sentinelValues: readonly number[];
    versionSuffixStrip: boolean;
    sourceAliases?: readonly string[];
    assessmentTypeAliases?: readonly string[];
}
export interface ProfileMapping {
    dataPointId: DataPointId;
    report: string;
    reportId?: string;
    sourceField?: string;
    noteType?: string;
    parserType: ParserType;
    cadence: Cadence;
    statusFilter?: ParseStatusFilter;
    assessmentToolProfileId?: string;
    sourceAliases?: readonly string[];
    assessmentTypeAliases?: readonly string[];
    sourceConfigStatus?: ProfileMappingSourceConfigStatus;
    fixtureIds?: readonly string[];
    mappingHealthStatus?: MappingHealthStatus;
    notes?: string;
}
export interface EHRProfile {
    ehrId: string;
    ehrName: string;
    profileVersion: string;
    mappingHealthPolicy?: MappingHealthPolicy;
    assessmentToolProfiles?: readonly AssessmentToolProfile[];
    mappings: readonly ProfileMapping[];
}
