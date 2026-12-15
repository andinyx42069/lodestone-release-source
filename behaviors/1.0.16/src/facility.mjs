// SPDX-License-Identifier: AGPL-3.0-or-later
const clean=value=>String(value??'').trim();
const nameKey=value=>clean(value).normalize('NFKC').toLocaleLowerCase('en-US').replace(/\s+/g,' ');
const fields=['number','code'];
export function validateFacilityIdentifiers(facility){
  const ids=facility?.sourceIdentifiers;if(ids===undefined)return;
  if(!ids||typeof ids!=='object'||Array.isArray(ids)||![Object.prototype,null].includes(Object.getPrototypeOf(ids))||
      !Object.keys(ids).length||Object.keys(ids).some(key=>!fields.includes(key))||
      Object.values(ids).some(value=>typeof value!=='string'||!value||value!==value.trim()||value.length>200))
    throw new Error('The building identifiers in this file are invalid.');
  if(Object.hasOwn(facility,'sourceId')&&(typeof facility.sourceId!=='string'||!facility.sourceId||facility.sourceId!==facility.sourceId.trim()||facility.sourceId.length>200||!Object.values(ids).includes(facility.sourceId)))throw new Error('The building identifier history in this file is invalid.');
}
export function bindReportFacility(metadata,geometryFacility='',known=null){
  const name=clean(metadata.facility||metadata.facilityName||geometryFacility);
  if(!name)throw new Error('The building name was not found in the report header. Add a PCC report with its header.');
  if(metadata.facilityIdentifiersConflict)throw new Error('The report contains conflicting building identifiers.');
  const incoming={};if(clean(metadata.facilityId))incoming.number=clean(metadata.facilityId);if(clean(metadata.facilityCode))incoming.code=clean(metadata.facilityCode);
  if(known?.id){
    if(nameKey(name)!==nameKey(known.name))throw new Error('These reports belong to a different building. The building name does not match this file.');
    validateFacilityIdentifiers(known);
    const prior={...(known.sourceIdentifiers??{})};
    // A legacy scalar has no declared namespace. Only an exact printed value
    // (including a source header bridging Number and Code) may type it.
    if(known.sourceId&&!Object.keys(prior).length&&Object.keys(incoming).length){
      const matching=fields.filter(field=>incoming[field]===known.sourceId);
      if(!matching.length)throw new Error('These reports belong to a different building or need a matching Order Listing header to verify the building identifiers.');
      for(const field of matching)prior[field]=known.sourceId;
    }
    for(const field of fields)if(prior[field]&&incoming[field]&&prior[field]!==incoming[field])throw new Error('These reports belong to a different building. The printed building identifiers do not match.');
    if(Object.keys(prior).length&&Object.keys(incoming).length&&!fields.some(field=>prior[field]&&incoming[field]))
      throw new Error('Add an Order Listing with the matching building Code and Number to verify these report identifiers.');
    const sourceIdentifiers={...prior,...incoming};
    const result={...known,name,...(Object.keys(sourceIdentifiers).length?{sourceIdentifiers}:{}),...(!known.sourceId&&(incoming.code||incoming.number)?{sourceId:incoming.code||incoming.number}:{})};
    validateFacilityIdentifiers(result);return result;
  }
  const sourceId=incoming.code||incoming.number,id=sourceId?'pcc:'+sourceId:nameKey(name);
  const result={id,name,...(sourceId?{sourceId,sourceIdentifiers:incoming}:{})};validateFacilityIdentifiers(result);return result;
}

// Connecting a nonempty destination must not equate Code and Number merely
// because their legacy saved IDs happen to contain the same scalar. This is
// an assertion only: all saved building/resident keys and metadata stay exact.
export function assertBuildingFileDestination(current,destination){
  const fail=()=>{throw new Error('Choose a file for this building. The building identity does not match.');};
  try{
    if(!current||!destination||current.id!==destination.id||!nameKey(current.name)||nameKey(current.name)!==nameKey(destination.name))fail();
    for(const facility of [current,destination]){
      validateFacilityIdentifiers(facility);
      if(facility.sourceId!==undefined&&(typeof facility.sourceId!=='string'||!facility.sourceId||facility.sourceId!==facility.sourceId.trim()||facility.sourceId.length>200))fail();
    }
    if(!current.sourceIdentifiers&&!destination.sourceIdentifiers&&current.sourceId&&destination.sourceId&&current.sourceId!==destination.sourceId)fail();
    const metadata=facility=>({facility:facility.name,...(facility.sourceIdentifiers?.number?{facilityId:facility.sourceIdentifiers.number}:{}),...(facility.sourceIdentifiers?.code?{facilityCode:facility.sourceIdentifiers.code}:{})});
    // Both directions retain the existing typed-namespace and exact legacy
    // bridge constraints, including upgrades from a name/id-only V1 file.
    bindReportFacility(metadata(current),'',destination);
    bindReportFacility(metadata(destination),'',current);
    return true;
  }catch{fail();}
}
