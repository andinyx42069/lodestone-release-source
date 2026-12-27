// SPDX-License-Identifier: AGPL-3.0-or-later
// Display facts for the unified intake. File names are hover details only;
// report identity always comes from parsed content in imports.mjs.
export const REPORT_FAMILIES=['behaviors','orders','prn','alerts'];
export const REPORT_NAMES={behaviors:'Behavior Monitoring and Interventions',orders:'Order Listing',prn:'PRN Medication Audit',alerts:'Alert Audit'};
export const ORDER_DATE_WARNING='PRN timing uses revision dates. Include Order Date next time.';
const shortFormat=new Intl.DateTimeFormat('en-US',{month:'short',day:'numeric',timeZone:'UTC'});
const short=date=>shortFormat.format(new Date(date+'T12:00:00Z'));

export function intakeProblem(error,family,file){
  const code=error?.code||'';
  const technical=error?.detail||error?.message||'';
  let message;
  if(code==='ALERT_AUDIT_HEADERS_REQUIRED')message='Not the full report. Run it again in Excel.';
  else if(code==='ALERT_AUDIT_COVERAGE_REQUIRED'||code==='ALERT_AUDIT_COVERAGE_CONFLICT')message='The report dates are missing or conflicting. Export the complete report with its dated header.';
  else if(code==='ORDER_SUMMARY_REQUIRED')message='No Order Summary column. Run it again with Order Summary.';
  else if(code==='ORDER_ACTIVE_REQUIRED')message='No active orders. Run it for Active orders.';
  else if(code==='BEHAVIOR_FILTERED')message='Run with a filter. Run it for the whole building and all residents.';
  else if(code==='BEHAVIOR_LAYOUT_INCOMPLETE'||family==='behaviors'&&/65-column|behavior template|Behavior Monitoring.*PDF/i.test(technical))message='Not the full report layout. Export it again as a PDF with all columns.';
  else if(code==='REPORT_READ_FAILED')message='This report could not be read. Try again or use the hosted app.';
  else if(/exceeds 50 MB/.test(error?.detail||error?.message||''))message='This report exceeds 50 MB. Choose a smaller report.';
  else if(!family||code==='UNRECOGNIZED_REPORT')message='Not one of the four reports.';
  else if(/different building|verify these report identifiers/i.test(error?.detail||error?.message||''))message=error.message;
  else if(/coverage dates|outside the printed report coverage|coverage.*(?:invalid|conflict)|run date.*not found/i.test(error?.detail||error?.message||''))message='The report dates are missing or conflicting. Export the complete report with its dated header.';
  else message='This report could not be read completely. Export it again from PCC.';
  return {message,detail:[file?.name,message].filter(Boolean).join('\n'),...(code?{code}:{})};
}

export function intakeRows(reports=[]){
  const rows=[];
  for(const family of [...REPORT_FAMILIES,null]){
    const selected=reports.filter(report=>report.family===family),good=selected.filter(report=>!report.problem&&report.batch);
    if(good.length){
      const ranges=good.flatMap(report=>report.batch.coverage?.[family]??[]),from=ranges.map(range=>range.from).sort()[0],to=ranges.map(range=>range.to).sort().at(-1);
      const noBehaviorAlerts=family==='alerts'&&good.every(report=>report.batch.noBehaviorAlerts===true);
      const dates=noBehaviorAlerts?'No behavior alerts':from&&to?(from===to?short(from):`${short(from)} to ${short(to)}`):'';
      const count=family==='orders'&&good.length===1?'':`${good.length} ${good.every(report=>report.format==='pdf')?(good.length===1?'PDF':'PDFs'):(good.length===1?'file':'files')}`;
      rows.push({family,name:REPORT_NAMES[family],summary:[count,dates].filter(Boolean).join(' · '),count:good.length,noOrderDate:family==='orders'&&good.some(report=>report.noOrderDate),...(noBehaviorAlerts?{noBehaviorAlerts:true}:{})});
    }
    for(const report of good.filter(report=>report.identityNotice))rows.push({family,name:'Check resident IDs',summary:report.identityNotice,problem:true,detail:report.identityNotice,skippedResidents:report.skippedResidents});
    for(const report of selected.filter(report=>report.problem))rows.push({family,name:family?REPORT_NAMES[family]:report.problem.message,summary:family?report.problem.message:'',problem:true,detail:report.problem.detail,...(report.skippedResidents?{skippedResidents:report.skippedResidents}:{})});
  }
  return rows;
}
