import type { BehaviorPdfGeometryDocument } from './behaviorGeometry.js';
export interface BehaviorLocation {
    pageNumber: number;
    residentMrn: string;
    unit: string;
    room: string;
}
/**
 * Preserve the distinct positioned unit/room cells next to the resident header.
 * A flattened Location string is never divided by guessing a unit vocabulary.
 * Only a continuation page without a new resident header inherits identity.
 */
export declare function resolveBehaviorLocations(document: BehaviorPdfGeometryDocument): BehaviorLocation[];
