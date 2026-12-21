export type PdfMatrix = readonly [number, number, number, number, number, number];
export interface PdfPositionedTextItem {
    id: string;
    pageNumber: number;
    text: string;
    x: number;
    y: number;
    width: number;
    height: number;
    transform: PdfMatrix;
    rotation: number;
}
export interface PdfGeometrySegment {
    id: string;
    pageNumber: number;
    opIndex: number;
    pathIndex: number;
    x1: number;
    y1: number;
    x2: number;
    y2: number;
    lineWidth: number;
    stroked: boolean;
}
export interface PdfGeometryImagePlacement {
    id: string;
    pageNumber: number;
    opIndex: number;
    resourceId: string;
    x: number;
    y: number;
    width: number;
    height: number;
    transform: PdfMatrix;
}
export interface BehaviorPdfGeometryPage {
    pageNumber: number;
    width: number;
    height: number;
    rotation: number;
    textItems: PdfPositionedTextItem[];
    segments: PdfGeometrySegment[];
    images: PdfGeometryImagePlacement[];
}
export interface BehaviorPdfGeometryDocument {
    fileName?: string;
    pageCount: number;
    text: string;
    pages: BehaviorPdfGeometryPage[];
}
export interface BehaviorInterventionSelection {
    intervention: string;
    outcome: string;
}
export interface BehaviorGeometryObservation {
    facility: string;
    reportGeneratedAt: string;
    residentName: string;
    residentMrn: string;
    location: string;
    effectiveDate: string;
    documentedDate: string;
    documentedBy: string;
    behaviors: string[];
    interventions: BehaviorInterventionSelection[];
    sourcePage: number;
    rowIndex: number;
    observationKey: string;
    diagnosticCodes: string[];
}
export type BehaviorGeometryDiagnosticSeverity = 'info' | 'warning' | 'error';
export interface BehaviorGeometryDiagnostic {
    code: string;
    severity: BehaviorGeometryDiagnosticSeverity;
    message: string;
    fileName?: string;
    pageNumber: number;
    residentName?: string;
    residentMrn?: string;
    rowIndex?: number;
    rowBounds?: {
        top: number;
        bottom: number;
    };
    mark?: {
        id: string;
        kind: 'image' | 'vector-tick';
        x: number;
        y: number;
    };
    candidateColumn?: string;
    reason?: string;
}
export interface BehaviorGeometryPageDiagnostic {
    pageNumber: number;
    residentName?: string;
    residentMrn?: string;
    rowCount: number;
    detectedColumnCount: number;
    markCandidateCount: number;
    assignedMarkCount: number;
    outcomeTextCount: number;
    status: 'parsed' | 'warning' | 'error';
    diagnosticCodes: string[];
}
export interface BehaviorGeometryParseResult {
    facility: string;
    reportGeneratedAt: string;
    observations: BehaviorGeometryObservation[];
    diagnostics: BehaviorGeometryDiagnostic[];
    pages: BehaviorGeometryPageDiagnostic[];
}
interface MarkCandidate {
    id: string;
    kind: 'image' | 'vector-tick';
    x: number;
    y: number;
    width: number;
    height: number;
}
export declare const BEHAVIOR_COLUMN_LABELS: readonly ["No Behaviors Observed", "Physical Behaviors Directed At Others", "Grabbing Others", "Hitting Others", "Kicking Others", "Pushing Others", "Physically Aggressive Towards Others", "Scratching Others", "Verbal Behaviors Directed At Others", "Accusing of Others", "Cursing at Others", "Express Frustration/Anger at Others", "Screaming at Others", "Threatening Others", "Socially Inappropriate Behaviors", "Disruptive Sounds", "Disrobing in Public", "Entering Other Resident's Room/Personal Space", "Public Sexual Acts", "Repetitive Motions", "Rummaging", "Spitting", "Throwing/Smearing Food", "Throwing/Smearing Bodily Waste", "Other Behaviors Not Directed At Others", "Agitated", "Anxious, Restless", "Delusions", "Elopement, Exit Seeking", "Experiencing Something Not There (Hear, See, Smell, Taste, Touch)", "Hallucinations", "Hitting Self", "Hoarding", "Insomnia, Not Sleeping", "Neglecting Self Care", "Pacing", "Panic", "Picking At Self", "Refusing Care", "Sad, Tearful", "Scratching Self", "Screaming Not At Others", "Self Injury", "Verbalizing Persistent Beliefs That Are Not True", "Wandering", "Withdrawn/Isolating", "Resident Not Available", "Resident Refused", "Not Applicable"];
export declare const BEHAVIOR_CATEGORY_LABELS: readonly ["Physical Behaviors Directed At Others", "Verbal Behaviors Directed At Others", "Socially Inappropriate Behaviors", "Other Behaviors Not Directed At Others"];
export declare const INTERVENTION_COLUMN_LABELS: readonly ["No Interventions Attempted", "Redirect", "Remove from Situation/Ensure Resident Safety", "Provide Calm Environment (low lighting, quiet)", "Meaningful Activity", "Reapproach", "1:1", "Offer Food/Drink", "Toilet", "Provide Comfort(massage, reposition, heat/cold)", "Resident Not Available", "Resident Refused", "Not Applicable"];
export declare const BEHAVIOR_OUTCOME_LABELS: readonly ["Same (unchanged)", "Better (improved)", "Worsened", "Unable to Determine"];
export declare function multiplyPdfMatrices(left: PdfMatrix, right: PdfMatrix): PdfMatrix;
export declare function transformPdfPoint(matrix: PdfMatrix, x: number, y: number): {
    x: number;
    y: number;
};
export declare function detectVectorTickMarks(segments: readonly PdfGeometrySegment[]): MarkCandidate[];
export declare function resolveBehaviorGeometry(document: BehaviorPdfGeometryDocument): BehaviorGeometryParseResult;
export {};
