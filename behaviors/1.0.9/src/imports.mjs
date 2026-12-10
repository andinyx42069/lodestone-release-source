// SPDX-License-Identifier: AGPL-3.0-or-later
import {resolveBehaviorGeometry,prepareBehaviorGeometryDocument,parseOrderListingStrict,parsePrn,parseReportMetadata,resolveBehaviorLocations,resolvePrnGeometry,resolveOrderListingGeometry} from '../vendor/report-engine/dist/index.js';
import {extractBehaviorPdfGeometry,extractOrderListingPdfGeometry,extractPdfTextLines,setBehaviorPdfWorkerFactory} from '../vendor/pdf-reader/dist/index.js';
import {residentKey,mergeReports,validDate} from './model.mjs';
import {validateFile} from './persistence.mjs';
import {withReportDeadline,ownPdfWorker,cancelReportReads} from './report-read.mjs';
import {read as readWorkbook,utils as workbookUtils} from '../vendor/xlsx.mjs';
export const MAX_REPORT_BYTES=50*1024*1024;
const clean=value=>String(value??'').trim();
export function canonicalOutcome(value){
  const outcome=clean(value).toLowerCase();
  if(!outcome)return null;
  if(['better','better (improved)'].includes(outcome))return 'Better';
  if(['same','same (unchanged)'].includes(outcome))return 'Same';
  if(outcome==='worsened')return 'Worsened';
  if(outcome==='unable to determine')return 'Unable to determine';
  throw new Error('A charted intervention outcome was not recognized.');
}
export function configurePdfWorker(source) {
  const workerUrl=URL.createObjectURL(new Blob([source],{type:'text/javascript'}));
  setBehaviorPdfWorkerFactory(()=>ownPdfWorker(new Worker(workerUrl,{type:'classic',name:'Behaviors PDF reader'})));
  return ()=>{cancelReportReads();URL.revokeObjectURL(workerUrl);};
}
export function sourceDateTime(value) {
  const s=clean(value);
  let m=s.match(/^(\d{4}-\d{2}-\d{2})(?:T|\s)(\d{1,2}):(\d{2})(?::\d{2})?(?:\s*(AM|PM))?/i);
  if(!m){const n=s.match(/^(\d{1,2})\/(\d{1,2})\/(\d{4})(?:\s+(\d{1,2}):(\d{2})(?:\s*(AM|PM))?)?/i);if(n)m=[n[0],`${n[3]}-${n[1].padStart(2,'0')}-${n[2].padStart(2,'0')}`,n[4]??'',n[5]??'',n[6]];}
  if(!m&&validDate(s))return {date:s,time:''};
  if(!m||!validDate(m[1]))throw new Error('A printed report date could not be read.');
  if(!m[2])return {date:m[1],time:''};
  let hour=Number(m[2]);const minute=Number(m[3]);
  if(m[4]){if(hour<1||hour>12)throw new Error('A printed report time could not be read.');hour=hour%12+(/PM/i.test(m[4])?12:0);}
  if(hour>23||minute>59)throw new Error('A printed report time could not be read.');
  return {date:m[1],time:`${String(hour).padStart(2,'0')}:${String(minute).padStart(2,'0')}`};
}
function facilityFor(metadata,geometryFacility='',knownFacility=null) {
  const name=clean(metadata.facility||metadata.facilityName||geometryFacility);
  if(!name)throw new Error('The building name was not found in the report header. Add a PCC report with its header.');
  // The same printed building label binds report families without user-entered PCC facts.
  const normalizedName=value=>value.normalize('NFKC').toLocaleLowerCase('en-US').replace(/\s+/g,' ').trim();
  const sourceId=clean(metadata.facilityId);
  if(knownFacility?.id&&normalizedName(name)===normalizedName(knownFacility.name)){
    if(sourceId&&knownFacility.sourceId&&sourceId!==knownFacility.sourceId)throw new Error('These reports belong to a different building.');
    return {...knownFacility,name,...(sourceId?{sourceId}:{})};
  }
  if(knownFacility?.id)
    throw new Error('These reports belong to a different building. The building name does not match this file.');
  const id=sourceId?'pcc:'+sourceId:normalizedName(name);
  return {id,name,...(sourceId?{sourceId}:{})};
}
function coverageFor(metadata,family){
  const range=family==='orders'?{from:metadata.runDate,to:metadata.runDate}:metadata.coverage;
  if(!range||!validDate(range.from)||!validDate(range.to)||range.from>range.to)
    throw new Error(family==='orders'?'The Order Listing run date was not found. Add the report with its dated header.':'The report coverage dates were not found. Add the report with its date-range header.');
  return range;
}
export function normalizeBehaviorDocument(document,knownFacility=null) {
  const prepared=prepareBehaviorGeometryDocument(document);
  const result=resolveBehaviorGeometry(prepared.document);
  const failed=result.pages.find(page=>page.detectedColumnCount!==65||page.status==='error');
  const diagnostic=result.diagnostics.find(d=>d.severity==='error');
  if(failed||diagnostic)throw new Error(`Page ${failed?.pageNumber??diagnostic.pageNumber}: the 65-column PCC behavior template could not be resolved.`);
  if(!result.pages.length)throw new Error('The PCC behavior template was not found.');
  const metadata=parseReportMetadata(document.text,{family:'behavior-monitoring'}),facility=facilityFor(metadata,result.facility,knownFacility);
  const coverage=coverageFor(metadata,'behaviors'),locations=resolveBehaviorLocations(document);
  const residents=new Map(),behaviors=[];
  for(const row of result.observations){
    if(!row.residentMrn)throw new Error(`Page ${row.sourcePage}: the PCC resident number was not found.`);
    const key=residentKey(facility.id,row.residentMrn),dt=sourceDateTime(row.effectiveDate);
    if(dt.date<coverage.from||dt.date>coverage.to)throw new Error(`Page ${row.sourcePage}: an entry falls outside the printed report coverage.`);
    const loc=locations.find(l=>String(l.residentMrn)===String(row.residentMrn)&&l.pageNumber===row.sourcePage)??locations.find(l=>String(l.residentMrn)===String(row.residentMrn));
    const resident={key,pccId:row.residentMrn,name:row.residentName,unit:loc?.unit??'',room:loc?.room??''};residents.set(key,resident);
    let documentedAt='';if(row.documentedDate){const t=sourceDateTime(row.documentedDate);documentedAt=t.date+(t.time?'T'+t.time:'');}
    behaviors.push({key:row.observationKey,residentKey:key,...dt,behaviors:row.behaviors.slice(),interventions:row.interventions.map(i=>({name:i.intervention,outcome:canonicalOutcome(i.outcome)})),documentedAt,documentedBy:row.documentedBy,unit:resident.unit,room:resident.room});
  }
  return {facility,residents:[...residents.values()],behaviors,coverage:{behaviors:[coverage]}};
}
export function normalizeOrdersText(text,knownFacility=null,metadataText=text) {
  const metadata=parseReportMetadata(metadataText,{family:'orders'}),facility=facilityFor(metadata,'',knownFacility),coverage=coverageFor(metadata,'orders');
  // CSV exports can include labelled report metadata before their actual table.
  // Preserve those source lines for metadata while giving the engine its table.
  const lines=text.split(/\r?\n/),tableStart=lines.findIndex(line=>
    ['resident name','order summary','order status','revision date'].every(label=>
      line.split(',').some(cell=>cell.replace(/^"|"$/g,'').trim().toLowerCase()===label)));
  const tableText=tableStart>0?lines.slice(tableStart).join('\n'):text;
  const rows=parseOrderListingStrict(tableText);if(!rows.length)throw new Error('No Order Listing rows were recognized.');
  return projectOrderRows(rows,facility,coverage);
}
export function normalizeOrdersDocument(document,knownFacility=null) {
  const resolved=resolveOrderListingGeometry(document);
  // A printed PCC column report owns its recognition result. An incomplete or
  // ID-only document must never fall through to the legacy text reader.
  if(resolved.status==='not-applicable')return null;
  const diagnostic=resolved.diagnostics.find(item=>item.severity==='error');
  if(resolved.status!=='parsed'||diagnostic||!resolved.rows.length){
    const summaryRequired=resolved.diagnostics.some(item=>item.code==='orders-geometry.order-summary-required');
    const error=new Error(summaryRequired
      ?'This Order Listing does not include Order Summary. Export the report with Order Summary.'
      :'The Order Listing PDF could not be read completely. No orders were added.');
    error.code=summaryRequired?'ORDER_SUMMARY_REQUIRED':'ORDER_LISTING_PDF_INCOMPLETE';
    throw error;
  }
  const facility=facilityFor(resolved.metadata,'',knownFacility),coverage=coverageFor(resolved.metadata,'orders');
  return projectOrderRows(resolved.rows,facility,coverage);
}
function projectOrderRows(rows,facility,coverage) {
  const residents=new Map(),orders=[];
  for(const row of rows){
    if(!row.residentKey)throw new Error('A PCC resident number was not found in the Order Listing.');
    const key=residentKey(facility.id,row.residentKey);residents.set(key,{key,pccId:row.residentKey,name:row.residentName});
    const revisionDate=sourceDateTime(row.revisionDate).date;
    if(revisionDate>coverage.to)throw new Error('An order revision is after the printed Order Listing run date.');
    orders.push({residentKey:key,orderText:row.orderSummary,drugName:row.medicationName,strength:row.strength||'',frequency:row.frequency||'',psychotropicClass:row.psychotropicClass||null,prn:!!row.isPrn,revisionDate,status:row.orderStatus,snapshotDate:coverage.to,seenOn:[coverage.to]});
  }
  return {facility,residents:[...residents.values()],orders,coverage:{orders:[coverage]}};
}
export function normalizePrnText(text,knownFacility=null) {
  return normalizePrnReport(parsePrn(text),parseReportMetadata(text,{family:'prn-med-audit'}),knownFacility);
}
export function normalizePrnDocument(document,knownFacility=null) {
  const resolved=resolvePrnGeometry(document);
  const diagnostic=resolved.diagnostics.find(item=>item.severity==='error');
  if(resolved.status!=='parsed'||diagnostic){
    const page=Number.isInteger(diagnostic?.pageNumber)&&diagnostic.pageNumber>0?`Page ${diagnostic.pageNumber}: `:'';
    throw new Error(`${page}The PCC PRN Medication Audit template could not be resolved.`);
  }
  return normalizePrnReport(resolved.report,resolved.metadata,knownFacility);
}
function normalizePrnReport(result,metadata,knownFacility) {
  const facility=facilityFor(metadata,'',knownFacility),coverage=coverageFor(metadata,'prn');
  if(result.warnings.some(w=>w.code==='prn.row-unrecognized'))throw new Error('A PRN administration row could not be read. No rows were imported.');
  if(!result.rows.length)throw new Error('No PRN Medication Audit rows were recognized.');
  const residents=new Map(),prn=[];
  for(const row of result.rows){
    if(!row.residentKey)throw new Error('A PCC resident number was not found in the PRN audit.');
    const key=residentKey(facility.id,row.residentKey),dt=sourceDateTime(row.fields.administeredDateTimeIso||row.fields.administeredDateTime);
    if(dt.date<coverage.from||dt.date>coverage.to)throw new Error('A PRN administration is outside the printed report coverage.');
    const medRef=row.fields.medRef;if(!medRef)throw new Error('The PRN medication identity could not be read.');
    residents.set(key,{key,pccId:row.residentKey,name:row.resident});
    // Catalog med.prn_followup dedupStrategy: resident, point, effectiveDate, medRef.
    prn.push({key:[key,'med.prn_followup',row.fields.administeredDateTimeIso||dt.date+'T'+dt.time,medRef].join('|'),residentKey:key,...dt,medRef,drugName:row.fields.medicationName||'',psychotropicClass:row.fields.psychotropicClass||null,outcome:row.fields.followUpStatus});
  }
  return {facility,residents:[...residents.values()],prn,coverage:{prn:[coverage]}};
}
export function spreadsheetOrders(bytes) {
  const book=readWorkbook(bytes,{type:'array',cellDates:false,cellFormula:false,cellHTML:false,cellStyles:false,sheetRows:100001});
  const candidates=[];
  for(const name of book.SheetNames){
    const sheet=book.Sheets[name];
    if(sheet['!fullref']&&workbookUtils.decode_range(sheet['!fullref']).e.r>=100000)throw new Error('The Order Listing exceeds 100,000 rows.');
    const rows=workbookUtils.sheet_to_json(sheet,{header:1,raw:false,defval:'',blankrows:false});
    const header=rows.findIndex(row=>['resident name','order summary','order status','revision date'].every(label=>row.some(cell=>clean(cell).toLowerCase()===label)));
    if(header<0)continue;
    const csv=rows.slice(header).map(row=>row.map(cell=>'"'+String(cell).replace(/"/g,'""')+'"').join(',')).join('\n');
    candidates.push({text:csv,metadataText:rows.map(row=>row.map(String).join(' ')).join('\n')+'\n'+csv});
  }
  if(candidates.length!==1)throw new Error(candidates.length?'Choose an Order Listing with one report table.':'The Order Listing table headers were not found.');
  return candidates[0];
}
function reportImportError(error,family,file) {
  if(error?.name==='AbortError')return error;
  if(error?.code==='REPORT_READ_FAILED')return error;
  const name=clean(file?.name)||'The selected file',report={behaviors:'Behavior Monitoring and Interventions',orders:'Order Listing',prn:'PRN Medication Audit'}[family];
  const detail=error?.message||'The report could not be read.';
  let message=`${name} isn't ${family==='orders'?'an':'a'} ${report} report.`;
  if(family==='orders'&&error?.code==='ORDER_SUMMARY_REQUIRED')message=`${name} is an Order Listing without Order Summary. Export the report with Order Summary, then try again.`;
  else if(family==='orders'&&error?.code==='ORDER_LISTING_PDF_INCOMPLETE')message=`${name} is an Order Listing, but it could not be read completely. No orders were added.`;
  else if(/different building/i.test(detail))message=`${name} belongs to a different building. Choose a report for this behaviors file.`;
  else if(/exceeds 50 MB/.test(detail))message=`${name} exceeds 50 MB. Choose a smaller ${report} report.`;
  else if(/coverage dates|outside the printed report coverage|coverage.*(?:invalid|conflict)/i.test(detail))message=`${name} has missing or conflicting report dates. Choose a complete ${report} report.`;
  const friendly=new Error(message,{cause:error});friendly.detail=detail;
  if(error?.code==='ORDER_SUMMARY_REQUIRED'||error?.code==='ORDER_LISTING_PDF_INCOMPLETE')friendly.code=error.code;
  return friendly;
}
export async function importReports(store,selection,{signal,onProgress=()=>{}}={}) {
  const assertActive=()=>{if(signal?.aborted)throw new DOMException('Import canceled','AbortError');};
  const selected=['behaviors','orders','prn'].flatMap(family=>Array.from(selection[family]??[]).map(file=>({family,file})));
  if(!selected.length)return store;
  if(selected.length>100)throw new Error('Add up to 100 reports at a time.');
  let next=store;
  for(let index=0;index<selected.length;index++){
    assertActive();
    const {family,file}=selected[index];
    try{
    next=await withReportDeadline(file,async readSignal=>{
    const assertReadActive=()=>{if(readSignal.aborted)throw readSignal.reason;assertActive();};
    assertReadActive();
    if(file.size>MAX_REPORT_BYTES)throw new Error('A selected report exceeds 50 MB.');
    onProgress(`Reading report ${index+1} of ${selected.length}`);
    const bytes=new Uint8Array(await file.arrayBuffer());assertReadActive();
    const pdf=new TextDecoder().decode(bytes.subarray(0,8)).startsWith('%PDF-');
    let batch;
    if(family==='behaviors'){
      if(!pdf)throw new Error('Choose Behavior Monitoring and Interventions PDFs.');
      batch=normalizeBehaviorDocument(await extractBehaviorPdfGeometry(bytes,undefined,{signal:readSignal}),next.facility);
    }else if(family==='prn'){
      if(!pdf)throw new Error('Choose PRN Medication Audit PDFs.');
      batch=normalizePrnDocument(await extractBehaviorPdfGeometry(bytes,undefined,{signal:readSignal}),next.facility);
    }else{
      if(family==='orders'&&!pdf&&((bytes[0]===0x50&&bytes[1]===0x4b)||(bytes[0]===0xd0&&bytes[1]===0xcf))){
        const sheet=spreadsheetOrders(bytes);batch=normalizeOrdersText(sheet.text,next.facility,sheet.metadataText);
      }else if(pdf){
        batch=normalizeOrdersDocument(await extractOrderListingPdfGeometry(bytes,undefined,{signal:readSignal}),next.facility);
        if(batch===null){
          const text=(await extractPdfTextLines(bytes,{signal:readSignal})).lines.join('\n');
          batch=normalizeOrdersText(text,next.facility);
        }
      }else{
        const text=new TextDecoder('utf-8',{fatal:true}).decode(bytes);
        batch=normalizeOrdersText(text,next.facility);
      }
    }
    assertReadActive();return validateFile(mergeReports(next,batch));
    },{signal});
    }catch(error){throw reportImportError(error,family,file);}
  }
  assertActive();
  return next;
}
