import type {BehaviorPdfGeometryDocument} from './behaviorGeometry.js';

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
export function resolveBehaviorLocations(document:BehaviorPdfGeometryDocument):BehaviorLocation[] {
  const residentHeader=/^.+,.+\s*\(([A-Za-z0-9][A-Za-z0-9._-]*)\)\s*$/;
  const result:BehaviorLocation[]=[];
  let current:Omit<BehaviorLocation,'pageNumber'>|undefined;
  for(const page of [...document.pages].sort((a,b)=>a.pageNumber-b.pageNumber)) {
    const header=page.textItems.find(item=>residentHeader.test(item.text.trim()));
    if(header) {
      const resident=residentHeader.exec(header.text.trim());
      if(!resident) {current=undefined;continue;}
      current={residentMrn:resident[1],unit:'',room:''};
      const sameLine=page.textItems.filter(item=>item.text.trim() && item.id!==header.id && Math.abs(item.y-header.y)<=3 && item.x>header.x).sort((a,b)=>a.x-b.x);
      const locationIndex=sameLine.findIndex(item=>/^Location\s*:/i.test(item.text));
      if(locationIndex>=0) {
        const location=sameLine[locationIndex].text.replace(/^Location\s*:\s*/i,'').trim();
        const roomItems=sameLine.slice(locationIndex+1);
        if(location && roomItems.length>0 && roomItems.every(item=>item.text.trim() && !/^[A-Za-z ]+\s*:/.test(item.text))) {
          current.unit=location;
          current.room=roomItems.map(item=>item.text.trim()).join(' ');
        }
      }
    }
    if(current) result.push({pageNumber:page.pageNumber,...current});
  }
  return result;
}
