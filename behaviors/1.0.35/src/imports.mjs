// SPDX-License-Identifier: AGPL-3.0-or-later
import {parseMedicationDetails,resolveBehaviorGeometry,prepareBehaviorGeometryDocument,parseOrderListingStrict,parsePrn,parseReportMetadata,resolveBehaviorLocations,resolvePrnGeometry,resolveOrderListingGeometry,classifyReportContent,recognizesAlertAuditWorkbook,parseAlertAuditWorkbook} from '../vendor/report-engine/dist/index.js';
import {extractBehaviorPdfGeometry,extractOrderListingPdfGeometry,extractPdfTextLines,setBehaviorPdfWorkerFactory} from '../vendor/pdf-reader/dist/index.js';
import {residentKey,mergeReports,validDate,orderStatusDisposition,isStruckOutOrder} from './model.mjs';
import {validateFile} from './persistence.mjs';
import {withReportDeadline,ownPdfWorker,cancelReportReads} from './report-read.mjs';
import {read as readWorkbook,utils as workbookUtils} from '../vendor/xlsx.mjs';
import {bindReportFacility as facilityFor} from './facility.mjs';
import {reportResidentWarning,reviewResidentWarning} from './report-warnings.mjs';
import {REPORT_FAMILIES,intakeProblem} from './report-intake.mjs';
import {ReportResidents} from './identity.mjs';
import {askIdentity,checkBatch,finalizeIdentity,identityNotice,skippedNames} from './resident-intake.mjs';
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
function coverageFor(metadata,family){
  const range=family==='orders'?{from:metadata.runDate,to:metadata.runDate}:metadata.coverage;
  if(!range||!validDate(range.from)||!validDate(range.to)||range.from>range.to)
    throw new Error(family==='orders'?'The Order Listing run date was not found. Add the report with its dated header.':'The report coverage dates were not found. Add the report with its date-range header.');
  return range;
}
export function normalizeBehaviorDocument(document,knownFacility=null) {
  const prepared=prepareBehaviorGeometryDocument(document);
  const filterDiagnostic=prepared.diagnostics?.find(item=>item.code==='behavior-document.filtered-report'&&item.severity==='error');
  if(filterDiagnostic){const error=new Error(`Page ${filterDiagnostic.pageNumber}: behavior-document.filtered-report`);error.code='BEHAVIOR_FILTERED';throw error;}
  const result=resolveBehaviorGeometry(prepared.document);
  const failed=result.pages.find(page=>page.detectedColumnCount!==65||page.status==='error');
  const diagnostic=result.diagnostics.find(d=>d.severity==='error');
  if(failed||diagnostic)throw new Error(`Page ${failed?.pageNumber??diagnostic.pageNumber}: the 65-column PCC behavior template could not be resolved.`);
  if(!result.pages.length)throw new Error('The PCC behavior template was not found.');
  const metadata=parseReportMetadata(document.text,{family:'behavior-monitoring'}),facility=facilityFor(metadata,result.facility,knownFacility);
  const coverage=coverageFor(metadata,'behaviors'),locations=resolveBehaviorLocations(document);
  const residents=new ReportResidents(),behaviors=[];
  for(const page of result.pages){
    if(!page.residentMrn)continue;
    const key=residentKey(facility.id,page.residentMrn),loc=locations.find(l=>String(l.residentMrn)===String(page.residentMrn)&&l.pageNumber===page.pageNumber)??locations.find(l=>String(l.residentMrn)===String(page.residentMrn));
    residents.set(key,{key,pccId:page.residentMrn,name:page.residentName,unit:loc?.unit??'',room:loc?.room??''});
  }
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
  if(!rows.some(row=>orderStatusDisposition(row.orderStatus)==='active')){
    const error=new Error('No active orders. Run it for Active orders.');error.code='ORDER_ACTIVE_REQUIRED';throw error;
  }
  const residents=new ReportResidents(),orders=[];
  const includedRows=rows.filter(row=>orderStatusDisposition(row.orderStatus)!=='closed'&&!isStruckOutOrder({status:row.orderStatus}));
  for(const row of includedRows){
    if(!row.residentKey)throw new Error('A PCC resident number was not found in the Order Listing.');
    const key=residentKey(facility.id,row.residentKey);residents.set(key,{key,pccId:row.residentKey,name:row.residentName});
    const revisionDate=sourceDateTime(row.revisionDate).date;
    if(revisionDate>coverage.to)throw new Error('An order revision is after the printed Order Listing run date.');
    const orderDate=row.orderDate?sourceDateTime(row.orderDate).date:undefined;
    if(orderDate&&orderDate>coverage.to)throw new Error('An Order Date is after the printed Order Listing run date.');
    orders.push({residentKey:key,orderText:row.orderSummary,drugName:row.medicationName,medicationKey:row.medicationKey,strength:row.strength||'',frequency:row.frequency||'',psychotropicClass:row.psychotropicClass||null,prn:!!row.isPrn,revisionDate,...(orderDate?{orderDate}:{}),status:row.orderStatus,snapshotDate:coverage.to,seenOn:[coverage.to],...(row.orderId?{pccOrderId:row.orderId}:{})});
  }
  // Closed rows cannot add an active order. A different name printed there
  // can still invalidate the ID attached to another row of this report.
  for(const row of rows){
    const key=residentKey(facility.id,row.residentKey),saved=residents.get(key);
    if(saved&&saved.name!==row.residentName)residents.set(key,{...saved,name:row.residentName});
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
  const residents=new ReportResidents(),prn=[];
  for(const row of result.rows){
    if(!row.residentKey)throw new Error('A PCC resident number was not found in the PRN audit.');
    const key=residentKey(facility.id,row.residentKey),dt=sourceDateTime(row.fields.administeredDateTimeIso||row.fields.administeredDateTime);
    if(dt.date<coverage.from||dt.date>coverage.to)throw new Error('A PRN administration is outside the printed report coverage.');
    const medRef=row.fields.medRef;if(!medRef)throw new Error('The PRN medication identity could not be read.');
    residents.set(key,{key,pccId:row.residentKey,name:row.resident});
    // Catalog med.prn_followup dedupStrategy: resident, point, effectiveDate, medRef.
    prn.push({key:[key,'med.prn_followup',row.fields.administeredDateTimeIso||dt.date+'T'+dt.time,medRef].join('|'),residentKey:key,...dt,medRef,drugName:row.fields.medicationName||'',medicationKey:parseMedicationDetails(row.fields.medicationName||'').medicationKey,psychotropicClass:row.fields.psychotropicClass||null,outcome:row.fields.followUpStatus});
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

// Some PCC Excel files declare only A1:O1 despite containing later cells.
// Read the bounded actual cells for this new workbook family only. Orders keep
// their accepted extraction path. Blank formatting cells never expand a grid.
function alertSheetRows(sheet,maxRow=100000,maxColumn=31){
  if(!sheet)return [];
  let lastRow=0,lastColumn=0;
  for(const [address,cell]of Object.entries(sheet)){
    if(!/^[A-Z]+[1-9]\d*$/.test(address)||cell?.v===undefined||cell?.v===null||String(cell.v)==='')continue;
    const position=workbookUtils.decode_cell(address);
    if(position.r>maxRow||position.c>maxColumn){const error=new Error('The Alert Audit workbook exceeds the report limits.');error.code='ALERT_AUDIT_LIMIT';throw error;}
    lastRow=Math.max(lastRow,position.r);lastColumn=Math.max(lastColumn,position.c);
  }
  return workbookUtils.sheet_to_json(sheet,{header:1,raw:false,defval:'',blankrows:false,range:{s:{r:0,c:0},e:{r:lastRow,c:lastColumn}}});
}
export function spreadsheetAlerts(bytes){
  const book=readWorkbook(bytes,{type:'array',cellDates:false,cellFormula:false,cellHTML:false,cellStyles:false,sheetRows:100001});
  // Identity comes before Alert-specific bounds. An unrelated workbook can
  // have its own large metadata sheet and must retain the Orders fallback.
  const details=book.Sheets['Report Details'],identity=[],identityRows=new Map();
  if(details)for(const [address,cell]of Object.entries(details)){
    const match=address.match(/^A([1-9]\d*)$/);if(!match||clean(cell?.v).toLowerCase().replace(/\s+/g,' ')!=='report name')continue;
    identityRows.set(Number(match[1])-1,[]);
  }
  if(details)for(const [address,cell]of Object.entries(details))if(/^[A-Z]+[1-9]\d*$/.test(address)&&cell?.v!==undefined){const at=workbookUtils.decode_cell(address);if(at.c>0&&identityRows.has(at.r))identityRows.get(at.r).push({column:at.c,value:cell.v});}
  for(const values of identityRows.values())identity.push(['Report Name',...values.sort((a,b)=>a.column-b.column).map(item=>item.value)]);
  if(!recognizesAlertAuditWorkbook({'Report Details':identity}))return null;
  if(details['!fullref']&&workbookUtils.decode_range(details['!fullref']).e.r>1000){const error=new Error('The Alert Audit workbook exceeds the report limits.');error.code='ALERT_AUDIT_LIMIT';throw error;}
  const sheets={'Report Details':alertSheetRows(book.Sheets['Report Details'],1000)};
  for(const name of ['Data','Legend']){
    const sheet=book.Sheets[name];
    if(sheet?.['!fullref']&&workbookUtils.decode_range(sheet['!fullref']).e.r>100000){const error=new Error('The Alert Audit workbook exceeds 100,000 rows.');error.code='ALERT_AUDIT_LIMIT';throw error;}
    sheets[name]=alertSheetRows(sheet,name==='Legend'?1000:100000);
  }
  return sheets;
}
export function normalizeAlertsSheets(sheets,knownFacility=null){
  const result=parseAlertAuditWorkbook(sheets);
  if(result.status!=='parsed'){
    const code=result.diagnostics[0]?.code||'UNRECOGNIZED_REPORT';
    const error=new Error(/COVERAGE/.test(code)?'The report coverage dates are missing or conflicting.':'The Alert Audit Report could not be read completely.');
    error.code=code;throw error;
  }
  const facility=facilityFor(result.metadata,'',knownFacility),residents=new ReportResidents();
  const alerts=result.rows.map(row=>{
    const residentKeyValue=residentKey(facility.id,row.residentPccId);
    residents.set(residentKeyValue,{key:residentKeyValue,pccId:row.residentPccId,name:row.residentName,unit:row.unit});
    const {residentPccId,residentName,...source}=row;
    return {key:JSON.stringify([residentKeyValue,row.effectiveAt,row.description,row.createdAt]),residentKey:residentKeyValue,date:row.effectiveAt.slice(0,10),time:row.effectiveAt.slice(11,16),...source};
  });
  // Parsed rows are one-to-one with raw Behavior Monitoring task rows; malformed
  // matching rows fail above instead of becoming an empty successful report.
  const noBehaviorAlerts=alerts.length===0;
  return {facility,residents:[...residents.values()],alerts,coverage:{alerts:noBehaviorAlerts?[]:[result.metadata.coverage]},...(noBehaviorAlerts?{noBehaviorAlerts:true}:{})};
}
function reportImportError(error,family,file) {
  if(error?.name==='AbortError')return error;
  if(error?.code==='REPORT_READ_FAILED')return error;
  const name=clean(file?.name)||'The selected file',report={behaviors:'Behavior Monitoring and Interventions',orders:'Order Listing',prn:'PRN Medication Audit',alerts:'Alert Audit Report'}[family];
  const detail=error?.message||'The report could not be read.';
  let message=`${name} isn't ${family==='orders'?'an':'a'} ${report} report.`;
  if(family==='orders'&&error?.code==='ORDER_SUMMARY_REQUIRED')message=`${name} is an Order Listing without Order Summary. Export the report with Order Summary, then try again.`;
  else if(family==='orders'&&error?.code==='ORDER_LISTING_PDF_INCOMPLETE')message=`${name} is an Order Listing, but it could not be read completely. No orders were added.`;
  else if(family==='orders'&&error?.code==='ORDER_ACTIVE_REQUIRED')message=detail;
  else if(/different building/i.test(detail))message=`${name} belongs to a different building. Choose a report for this behaviors file.`;
  else if(/exceeds 50 MB/.test(detail))message=`${name} exceeds 50 MB. Choose a smaller ${report} report.`;
  else if(/coverage dates|outside the printed report coverage|coverage.*(?:invalid|conflict)/i.test(detail))message=`${name} has missing or conflicting report dates. Choose a complete ${report} report.`;
  const friendly=new Error(message,{cause:error});friendly.detail=detail;
  if(['ORDER_SUMMARY_REQUIRED','ORDER_LISTING_PDF_INCOMPLETE','ORDER_ACTIVE_REQUIRED'].includes(error?.code)||String(error?.code||'').startsWith('ALERT_AUDIT_'))friendly.code=error.code;
  return friendly;
}
export async function importReports(store,selection,{signal,onProgress=()=>{},onResidentWarning,onIdentityReview,onIdentityNotice}={}) {
  const assertActive=()=>{if(signal?.aborted)throw new DOMException('Import canceled','AbortError');};
  const selected=REPORT_FAMILIES.flatMap(family=>Array.from(selection[family]??[]).map(file=>({family,file})));
  // A complete Orders header can explicitly type a legacy scalar before the
  // other selected families bind to it. The saved building key never changes.
  if(store.facility?.sourceId&&!store.facility.sourceIdentifiers)selected.sort((a,b)=>(a.family==='orders'?0:1)-(b.family==='orders'?0:1));
  if(!selected.length)return store;
  if(selected.length>100)throw new Error('Add up to 100 reports at a time.');
  let next=store;
  for(let index=0;index<selected.length;index++){
    assertActive();
    const {family,file}=selected[index];
    try{
    const batch=await withReportDeadline(file,async readSignal=>{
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
    }else if(family==='alerts'){
      if(pdf)throw new Error('Choose an Alert Audit Report in Excel.');
      const sheets=spreadsheetAlerts(bytes);
      if(!sheets){const error=new Error('The Alert Audit Report was not found.');error.code='UNRECOGNIZED_REPORT';throw error;}
      batch=normalizeAlertsSheets(sheets,next.facility);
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
    assertReadActive();return batch;
    },{signal});
    assertActive();
    if(batch.noBehaviorAlerts===true)continue;
    const pending=new Map();
    let checked=checkBatch(next,batch,family,[],pending);
    const decisions=await askIdentity(pending,onIdentityReview,signal);
    assertActive();
    if(decisions.length)checked=checkBatch(next,batch,family,decisions);
    if(checked.held.size){
      onIdentityNotice?.([identityNotice(checked,family),...checked.skippedResidents.flatMap(skippedNames)].join('\n'));
      if(!checked.batch.residents.length)continue;
    }
    await reviewResidentWarning(reportResidentWarning(next,batch,family),onResidentWarning,{signal});
    assertActive();next=mergeChecked(next,checked,family);
    }catch(error){throw reportImportError(error,family,file);}
  }
  assertActive();
  return next;
}

const contentFamily=text=>classifyReportContent(text);
const preparedReports=new WeakMap();
const assertIntakeActive=signal=>{if(signal?.aborted)throw new DOMException('Import canceled','AbortError');};
const intakeOrder=(store,reports)=>{
  const families=store.facility?.sourceId&&!store.facility.sourceIdentifiers?['orders','behaviors','prn','alerts']:REPORT_FAMILIES;
  return reports.map((report,index)=>({report,index})).sort((a,b)=>families.indexOf(a.report.family)-families.indexOf(b.report.family)||a.index-b.index).map(item=>item.report);
};

// Reapply the ordinary building binding to source facts before each staged
// merge. A saved legacy building key is retained, including its typed bridge.
export function bindIntakeBatch(batch,knownFacility){
  const printed=batch.facility,facility=facilityFor({facility:printed.name,facilityId:printed.sourceIdentifiers?.number,facilityCode:printed.sourceIdentifiers?.code},'',knownFacility);
  const residents=Array.isArray(batch.residents)?batch.residents:Object.values(batch.residents??{}),keys=new Map(residents.map(resident=>[resident.key,residentKey(facility.id,resident.pccId)]));
  const result={...batch,facility,residents:residents.map(resident=>({...resident,key:keys.get(resident.key)}))};
  for(const family of REPORT_FAMILIES)if(batch[family])result[family]=batch[family].map(row=>{
    const key=keys.get(row.residentKey);if(!key)throw new Error(`Unknown resident in ${family}.`);
    return {...row,residentKey:key,...(family==='prn'&&row.key.startsWith(row.residentKey+'|')?{key:key+row.key.slice(row.residentKey.length)}:{}),...(family==='alerts'?{key:JSON.stringify([key,row.effectiveAt,row.description,row.createdAt])}:{})};
  });
  return result;
}

async function inspectReportFile(file,{signal,onProgress}){
  const report={file,family:null,format:'text'};
  try{
    await withReportDeadline(file,async readSignal=>{
      const active=()=>{if(readSignal.aborted)throw readSignal.reason;assertIntakeActive(signal);};
      active();if(file.size>MAX_REPORT_BYTES)throw new Error('A selected report exceeds 50 MB.');
      const bytes=new Uint8Array(await file.arrayBuffer());active();
      const pdf=new TextDecoder().decode(bytes.subarray(0,8)).startsWith('%PDF-');
      if(pdf){
        report.format='pdf';
        const document=await extractBehaviorPdfGeometry(bytes,undefined,{signal:readSignal});active();
        report.family=contentFamily(document.text);
        if(report.family==='behaviors')report.batch=normalizeBehaviorDocument(document);
        else if(report.family==='prn')report.batch=normalizePrnDocument(document);
        else if(report.family==='orders'){
          report.batch=normalizeOrdersDocument(await extractOrderListingPdfGeometry(bytes,undefined,{signal:readSignal}));active();
          if(report.batch===null)report.batch=normalizeOrdersText(document.text);
        }
      }else if((bytes[0]===0x50&&bytes[1]===0x4b)||(bytes[0]===0xd0&&bytes[1]===0xcf)){
        report.format='spreadsheet';const alerts=spreadsheetAlerts(bytes);active();
        if(alerts){report.family='alerts';report.batch=normalizeAlertsSheets(alerts);}
        else {const sheet=spreadsheetOrders(bytes);active();report.family=contentFamily(sheet.metadataText);if(report.family==='orders')report.batch=normalizeOrdersText(sheet.text,null,sheet.metadataText);}
      }else{
        const text=new TextDecoder('utf-8',{fatal:true}).decode(bytes);report.family=contentFamily(text);
        if(report.family==='orders')report.batch=normalizeOrdersText(text);
        else if(report.family==='behaviors'){const error=new Error('Choose Behavior Monitoring and Interventions PDFs.');error.code='BEHAVIOR_LAYOUT_INCOMPLETE';throw error;}
        else if(report.family==='prn')throw new Error('Choose PRN Medication Audit PDFs.');
      }
      if(!report.family){const error=new Error('Unrecognized report content.');error.code='UNRECOGNIZED_REPORT';throw error;}
      active();report.noOrderDate=report.family==='orders'&&report.batch.orders.some(order=>!order.orderDate);
    },{signal});
  }catch(error){
    if(error?.name==='AbortError')throw error;
    report.problem=intakeProblem(reportImportError(error,report.family,file),report.family,file);
    // Preserve explicit content diagnostics for the actionable intake copy.
    if(error?.code&&['BEHAVIOR_FILTERED','BEHAVIOR_LAYOUT_INCOMPLETE','UNRECOGNIZED_REPORT'].includes(error.code))report.problem=intakeProblem(error,report.family,file);
  }
  assertIntakeActive(signal);onProgress?.(report);return report;
}

function mergeChecked(store,checked,family){
  const merged=mergeReports(store,checked.batch);
  return validateFile(finalizeIdentity(merged,store,checked,family));
}
function stageIntake(store,reports,choices,pending,signal){
  let staged=store;
  for(const report of reports){
    assertIntakeActive(signal);
    const {family}=report;
    try{
      const raw=bindIntakeBatch(report.batch,staged.facility);
      if(raw.noBehaviorAlerts!==true){
        const checked=checkBatch(staged,raw,family,choices,pending);
        if(checked.held.size){
          report.identityNotice=identityNotice(checked,family);
          report.skippedResidents=checked.skippedResidents;
          if(!checked.batch.residents.length){
            report.problem={message:report.identityNotice,detail:report.identityNotice,code:'RESIDENT_NAME_CONFLICT'};
            continue;
          }
        }
        staged=mergeChecked(staged,checked,family);
      }
      preparedReports.set(report,{family,batch:JSON.parse(JSON.stringify(report.batch)),choices});
    }catch(error){
      report.problem=intakeProblem(reportImportError(error,family,report.file),family,report.file);
    }
  }
}

export async function inspectReports(store,files,{signal,onProgress=()=>{},onIdentityReview}={}){
  const selected=Array.from(files??[]);assertIntakeActive(signal);
  if(selected.length>100)throw new Error('Add up to 100 reports at a time.');
  const reports=[];
  for(let index=0;index<selected.length;index++){
    assertIntakeActive(signal);onProgress(`Reading report ${index+1} of ${selected.length}`);
    reports.push(await inspectReportFile(selected[index],{signal}));
  }
  const ordered=intakeOrder(store,reports.filter(report=>!report.problem)),pending=new Map(),choices=[];
  stageIntake(store,ordered,choices,pending,signal);
  // When several files change a name in sequence, the second question
  // depends on the first answer. Replay from the untouched saved record.
  while(pending.size&&onIdentityReview){
    const accepted=await askIdentity(pending,onIdentityReview,signal);
    for(const {pcc,facility,names} of pending.values()){
      choices.push(accepted.find(c=>c.pcc===pcc&&c.facility===facility)??{pcc,facility,names,declined:true});
    }
    pending.clear();
    for(const report of ordered){
      preparedReports.delete(report);delete report.problem;delete report.identityNotice;delete report.skippedResidents;
    }
    stageIntake(store,ordered,choices,pending,signal);
  }
  assertIntakeActive(signal);return {reports};
}

export async function importReportIntake(store,intake,{signal,onProgress=()=>{},onResidentWarning}={}){
  const reports=Array.from(intake?.reports??[]);assertIntakeActive(signal);
  if(reports.length>100)throw new Error('Add up to 100 reports at a time.');
  let next=store,added=0;
  const selected=intakeOrder(store,reports.filter(report=>!report.problem&&report.batch));
  for(let index=0;index<selected.length;index++){
    const report=selected[index];assertIntakeActive(signal);onProgress(`Adding report ${index+1} of ${selected.length}`);
    const prepared=preparedReports.get(report);if(!prepared)throw new Error('Choose the reports again before adding them.');
    try{
      const batch=bindIntakeBatch(prepared.batch,next.facility);
      if(batch.noBehaviorAlerts===true)continue;
      // Invalid records fail independently. A user cancel remains a whole-batch
      // abort, including any earlier staged reports or unanswered warning.
      const checked=checkBatch(next,batch,prepared.family,prepared.choices);
      if(checked.held.size){
        report.identityNotice=identityNotice(checked,prepared.family);
        report.skippedResidents=checked.skippedResidents;
      }
      if(checked.held.size&&!checked.batch.residents.length)throw Error(identityNotice(checked,prepared.family));
      const staged=mergeChecked(next,checked,prepared.family);
      await reviewResidentWarning(reportResidentWarning(next,batch,prepared.family),onResidentWarning,{signal});
      assertIntakeActive(signal);next=staged;added++;
    }catch(error){
      if(error?.name==='AbortError')throw error;
      report.problem=intakeProblem(reportImportError(error,report.family,report.file),report.family,report.file);
    }
  }
  assertIntakeActive(signal);return {store:next,reports,added};
}
