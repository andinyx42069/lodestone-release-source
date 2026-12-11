import assert from 'node:assert/strict';
import {parsePrn,resolvePrnGeometry} from '../dist/index.js';
import {buildPrnComprehensiveDocument,buildPrnInlineWrappedEffectiveDocument,buildPrnSecondaryCaptionDocument,buildPrnSharedHeaderIntervalDocument,buildPrnWrappedEffectiveDocument,buildPrnWrappedResidentDocument} from './synthetic-prn-v14.mjs';
import {buildPrnEarlierAdministrationLaterFieldDocument,buildPrnLoneLaterAdministrationDocument,buildPrnLongSharedOrderDocument} from './synthetic-prn-v14.mjs';
import {insertPrnTextBefore,insertPrnTextAfter} from './synthetic-prn-v14.mjs';
import {buildPrnColumnMajorSharedOrderDocument} from './synthetic-prn-v14.mjs';
import {addPrnText,buildLegacyAppPrnGeometryDocument,buildPrnBlankNumberSlotDocument,buildPrnContinuationDocument,buildPrnGeometryDocument,buildPrnSharedOrderDocument,buildPrnStatusColumnDocument,buildPrnTerminalMedicationDocument,changePrnText,LEGACY_APP_PRN_LINES,refreshPrnDocument,splitPrnText,syntheticPrnRow} from './synthetic-prn-v14.mjs';

let positiveGroups=0,negativeGroups=0;
const negativeFailures=[];
const find=(doc,text,page=1)=>doc.pages.find(p=>p.pageNumber===page).textItems.find(item=>item.text===text);
const remove=(doc,text,page=1)=>{const target=doc.pages.find(p=>p.pageNumber===page);target.textItems=target.textItems.filter(item=>item.text!==text);return refreshPrnDocument(doc);};
function parsed(document,rows,{facility='Test Facility 01',facilityId,facilityCode='TEST-CODE-01',coverage={from:'2027-03-01',to:'2027-03-05'}}={}){
  const result=resolvePrnGeometry(document);
  assert.equal(result.status,'parsed',JSON.stringify(result.diagnostics));
  assert.equal(result.report.rowCount,rows);assert.equal(result.report.rows.length,rows);assert.equal(result.report.observations.length,rows);
  assert.equal(result.metadata.facility,facility);assert.equal(result.metadata.facilityId,facilityId);assert.equal(result.metadata.facilityCode,facilityCode??undefined);
  assert.deepEqual(result.metadata.coverage,coverage);assert.deepEqual(result.diagnostics,[]);
  assert.equal(result.pages.length,document.pages.length);positiveGroups++;return result;
}
function rejected(name,document){
  const result=resolvePrnGeometry(refreshPrnDocument(document));
  try{
    assert.equal(result.status,'rejected',name);assert.equal(result.report.rowCount,0,name);assert.deepEqual(result.report.rows,[],name);assert.deepEqual(result.report.observations,[],name);assert.deepEqual(result.metadata,{},name);
    assert.ok(result.diagnostics.some(d=>d.severity==='error'),name);negativeGroups++;
  }catch(error){negativeFailures.push({name,actualStatus:result.status,message:error.message});}
}

const one=parsed(buildPrnGeometryDocument(),1);
assert.equal(one.report.rows[0].resident,'Test, Resident 001');assert.equal(one.report.rows[0].residentKey,'00TEST-001.A');
assert.equal(one.report.rows[0].fields.administeredDateTimeIso,'2027-03-02T10:15');
assert.equal(one.report.observations[0].value.status,'Effective');assert.equal(one.report.observations[0].value.medicationName,'Lorazepam');assert.equal(one.report.observations[0].value.psychotropicClass,'antianxiety');
assert.deepEqual(Object.keys(one.report.observations[0].value).sort(),['medRef','medicationName','psychotropicClass','status']);
assert.ok(!JSON.stringify(one.report).includes('Test User'));assert.ok(!JSON.stringify(one.report).includes('every 6 hours'));

const many=parsed(buildPrnGeometryDocument({pageCount:2}),2);
assert.deepEqual(many.report.rows.map(r=>r.residentKey),['00TEST-001.A','00test-001.a']);
assert.deepEqual(many.report.observations.map(o=>o.value.status),['Effective','Ineffective']);
assert.deepEqual(many.pages.map(p=>p.rowCount),[1,1]);
const samePage=parsed(buildPrnGeometryDocument({rowsPerPage:3}),3);
assert.deepEqual(samePage.report.rows.map(r=>r.residentKey),['00TEST-001.A','00test-001.a','000003']);

const legacyDocument=buildPrnGeometryDocument({layout:'labelled-vertical'}),legacy=parsed(legacyDocument,1,{facilityId:'TEST-CODE-01',facilityCode:null});
const oldReport=parsePrn(legacyDocument.pages.flatMap(page=>page.textItems.map(item=>item.text)).join('\n'));
const withoutPageProvenance=value=>JSON.parse(JSON.stringify(value,(key,item)=>key==='pageNumber'?undefined:item));
assert.deepEqual(withoutPageProvenance(legacy.report.rows),withoutPageProvenance(oldReport.rows));
assert.deepEqual(withoutPageProvenance(legacy.report.observations),withoutPageProvenance(oldReport.observations));
const namedMonthLegacy=buildPrnGeometryDocument({layout:'labelled-vertical'});changePrnText(namedMonthLegacy,'Date Range: 03/01/2027 - 03/05/2027','Date Range: March 1, 2027 - March 5, 2027');
assert.deepEqual(parsed(namedMonthLegacy,1,{facilityId:'TEST-CODE-01',facilityCode:null}).report,legacy.report,'The new validator preserves complete named-month coverage accepted by labelled metadata.');
const deliveredLegacy=parsed(buildLegacyAppPrnGeometryDocument(),1,{facility:'Lodestone Commons',facilityId:'COMMONS',facilityCode:null,coverage:{from:'2026-01-02',to:'2026-01-04'}});
assert.deepEqual(withoutPageProvenance(deliveredLegacy.report),withoutPageProvenance(parsePrn(LEGACY_APP_PRN_LINES.join('\n'))));
assert.ok(!JSON.stringify(deliveredLegacy.report).includes('SYNTHETIC_NOTE_DO_NOT_IMPORT'));
assert.ok(!JSON.stringify(deliveredLegacy.report).includes('Test User'));

const absentStatus=buildPrnGeometryDocument();remove(absentStatus,'Effective');const absent=parsed(absentStatus,1);
assert.equal(absent.report.rows[0].fields.followUpStatus,'Unknown');assert.equal(absent.report.rows[0].fields.followUpStatusSource,'absent');assert.equal(absent.report.observations[0].value.status,'Unknown');
const wrapped=buildPrnGeometryDocument();changePrnText(wrapped,'Lorazepam 0.5 mg every 6 hours as needed','Lorazepam 0.5 mg every 6 hours');
find(wrapped,'Effective Start Date: 02/20/2027 08:00').y=186;find(wrapped,'Effective Start Date: 02/20/2027 08:00').transform[5]=186;insertPrnTextBefore(wrapped.pages[0],find(wrapped,'Effective Start Date: 02/20/2027 08:00'),'as needed',235,168);
const wrappedResult=parsed(refreshPrnDocument(wrapped),1);assert.equal(wrappedResult.report.observations[0].value.medRef,one.report.observations[0].value.medRef);
const isoRange=buildPrnGeometryDocument();changePrnText(isoRange,'03/01/2027 - 03/05/2027','2027-03-01 through 2027-03-05');parsed(isoRange,1);
const inlineContext=buildPrnGeometryDocument();remove(inlineContext,'User: Test User');remove(inlineContext,'Facility Code: TEST-CODE-01');
addPrnText(inlineContext.pages[0],'Facility Code: TEST-CODE-01 User: Test User',24,10);addPrnText(inlineContext.pages[0],'03/06/2027 11:30',520,24);parsed(refreshPrnDocument(inlineContext),1);
const fullFooter=buildPrnGeometryDocument({pageCount:2});
for(const page of fullFooter.pages){addPrnText(page,`Page ${page.pageNumber} of 2`,24,606);addPrnText(page,'User: Test User',250,606);addPrnText(page,'Facility Code: TEST-CODE-01',500,606);}
parsed(refreshPrnDocument(fullFooter),2);
for(const samePage of [false,true]){
  const continuation=parsed(buildPrnContinuationDocument({samePage}),2);
  assert.deepEqual(continuation.report.rows.map(row=>row.residentKey),['00TEST-001.A','00TEST-001.A']);
  assert.deepEqual(continuation.report.rows.map(row=>row.resident),['Test, Resident 001','Test, Resident 001']);
  assert.deepEqual(continuation.report.observations.map(row=>row.value.medicationName),['Lorazepam','Zolpidem']);
  assert.notEqual(continuation.report.observations[0].value.medRef,continuation.report.observations[1].value.medRef);
  assert.deepEqual(continuation.report.observations.map(row=>row.value.status),['Effective','Ineffective']);
}
const sharedOrder=parsed(buildPrnSharedOrderDocument(),2);
assert.deepEqual(sharedOrder.report.rows.map(row=>row.residentKey),['00TEST-001.A','00TEST-001.A']);
assert.deepEqual(sharedOrder.report.observations.map(row=>row.value.medicationName),['Lorazepam','Lorazepam']);
assert.deepEqual(sharedOrder.report.observations.map(row=>row.value.psychotropicClass),['antianxiety','antianxiety']);
assert.deepEqual(sharedOrder.report.observations.map(row=>row.value.medRef),[one.report.observations[0].value.medRef,one.report.observations[0].value.medRef]);
const changedStrength=buildPrnGeometryDocument();changePrnText(changedStrength,'Lorazepam 0.5 mg every 6 hours as needed','Lorazepam 0.25 mg every 6 hours as needed');
assert.notEqual(parsed(changedStrength,1).report.observations[0].value.medRef,one.report.observations[0].value.medRef,'Changing printed medication strength changes order identity.');
const changedInstructions=buildPrnGeometryDocument();changePrnText(changedInstructions,'Lorazepam 0.5 mg every 6 hours as needed','Lorazepam 0.5 mg every 8 hours as needed');
assert.notEqual(parsed(changedInstructions,1).report.observations[0].value.medRef,one.report.observations[0].value.medRef,'Changing printed administration instructions changes order identity.');
const changedEffective=buildPrnGeometryDocument();changePrnText(changedEffective,'Effective Start Date: 02/20/2027 08:00','Effective Start Date: 02/21/2027 08:00');
assert.notEqual(parsed(changedEffective,1).report.observations[0].value.medRef,one.report.observations[0].value.medRef,'Changing the printed order effective start changes order identity.');
const changedAdministration=buildPrnGeometryDocument();changePrnText(changedAdministration,'03/02/2027 10:15','03/03/2027 11:15');
const otherDose=parsed(changedAdministration,1);assert.equal(otherDose.report.observations[0].value.medRef,one.report.observations[0].value.medRef,'A different administration retains the same complete printed order identity.');
assert.equal(otherDose.report.rows[0].fields.administeredDateTimeIso,'2027-03-03T11:15');

for(const detail of ['AUTHORED_UNEXPORTED_DETAIL','Authored note: follow-up pending','Ineffective','03/05/2027 22:20','Test, Resident 099 (CONTROL-099)','Zolpidem 99 mg as needed','Status','Medication']){
  const terminal=parsed(buildPrnTerminalMedicationDocument({detail}),1);
  assert.deepEqual(terminal.report,one.report,'Typed terminal detail cannot change medication, status, resident, date or other canonical fields.');
  assert.deepEqual(terminal,one,'Typed terminal detail cannot change any resolver result, including metadata or diagnostics.');
  if(!JSON.stringify(one).includes(detail))assert.ok(!JSON.stringify(terminal).includes(detail),'Unique typed terminal detail is not exposed in canonical results or diagnostics.');
}
const terminalMultipage=parsed(buildPrnTerminalMedicationDocument({pageCount:2}),2);
assert.deepEqual(terminalMultipage.report,many.report,'The recognized terminal detail column preserves all physical-page canonical results.');
for(const detail of ['AUTHORED_STATE','Active','Discontinued','Unknown','Ineffective','User: Other','Facility ID: X','Status','Medication']){
  const sourceState=parsed(buildPrnStatusColumnDocument({detail}),1);
  assert.deepEqual(sourceState,one,'The exact optional Status cell cannot establish order state, follow-up or any canonical fact.');
  if(!JSON.stringify(one).includes(detail))assert.ok(!JSON.stringify(sourceState).includes(detail));
}
assert.deepEqual(parsed(buildPrnStatusColumnDocument({terminalMedication:false}),1),one,'Status is an independently bounded optional column.');
assert.deepEqual(parsed(buildPrnStatusColumnDocument({pageCount:2}),2),many,'All seven recognized columns retain complete-document identity.');
assert.deepEqual(parsed(buildPrnBlankNumberSlotDocument(),1),one,'An empty Facility # slot is not filled from the valid explicit code.');
assert.deepEqual(parsed(buildPrnBlankNumberSlotDocument({pageCount:2}),2),many,'The identical truly blank slot may repeat coherently on every page.');

const splitDrug=splitPrnText(buildPrnGeometryDocument(),syntheticPrnRow().schedule,['Lora','zepam 0.5 mg every 6 hours as needed']);
assert.deepEqual(parsed(splitDrug,1),one,'Adjacent within-word PDF fragments must not insert a medication-name space.');
for(const [scheduleParts,dateParts]of [
  [['Lorazepam ','0.5 mg every 6 hours as needed'],['03/02/2027',' 10:15']],
  [['Lorazepam',' 0.5 mg every 6 hours as needed'],['03/02/2027 ','10:15']],
]){
  const fragmented=splitPrnText(buildPrnGeometryDocument(),syntheticPrnRow().schedule,scheduleParts);
  splitPrnText(fragmented,syntheticPrnRow().administered,dateParts);
  assert.deepEqual(parsed(fragmented,1),one,'Literal leading/trailing spaces preserve source word and date/time boundaries at zero geometric gap.');
}
const splitResident=splitPrnText(buildPrnGeometryDocument(),syntheticPrnRow().resident,['Test, Resi','dent 001 ','(00TEST-001.A)']);
assert.deepEqual(parsed(splitResident,1),one,'Same-baseline name/key fragments preserve the exact printed resident identity.');

const rawHeaderFields=buildPrnGeometryDocument();
for(const [text,x,y]of [['Facility Code: TEST-CODE-01',500,24],['User: Test User',500,44]]){const item=find(rawHeaderFields,text);item.x=x;item.y=y;item.transform[4]=x;item.transform[5]=y;}
addPrnText(rawHeaderFields.pages[0],'03/06/2027 11:30',740,24);
assert.deepEqual(parsed(refreshPrnDocument(rawHeaderFields),1),one,'Fully labelled raw identity fields remain independent from unrelated visual-row title, facility and timestamp items.');

const negatives=[
  ['missing report interval',doc=>remove(doc,'03/01/2027 - 03/05/2027')],
  ['invalid calendar interval',doc=>changePrnText(doc,'03/01/2027 - 03/05/2027','02/30/2027 - 03/05/2027')],
  ['invalid clock in an explicit header interval',doc=>changePrnText(doc,'03/01/2027 - 03/05/2027','03/01/2027 29:95 - 03/05/2027 10:00')],
  ['partial-day interval cannot silently become whole-day coverage',doc=>changePrnText(doc,'03/01/2027 - 03/05/2027','03/01/2027 10:00 - 03/05/2027 14:00')],
  ['ending-date time cannot silently disappear from an unlabelled interval',doc=>changePrnText(doc,'03/01/2027 - 03/05/2027','03/01/2027 - 03/05/2027 14:00')],
  ['reversed interval',doc=>changePrnText(doc,'03/01/2027 - 03/05/2027','03/05/2027 - 03/01/2027')],
  ['conflicting header intervals',doc=>{addPrnText(doc.pages[0],'03/01/2027 - 03/04/2027',24,97);return doc;}],
  ['labelled interval cannot hide a conflicting suffix interval',doc=>{addPrnText(doc.pages[0],'Date Range: 03/01/2027 - 03/05/2027 through 03/06/2027',24,97);return doc;}],
  ['run date does not replace coverage',doc=>{remove(doc,'03/01/2027 - 03/05/2027');addPrnText(doc.pages[0],'Run Date: 03/06/2027',24,82);return doc;}],
  ['administration dates do not replace coverage',doc=>{remove(doc,'03/01/2027 - 03/05/2027');return doc;}],
  ['body-only interval is not metadata',doc=>{remove(doc,'03/01/2027 - 03/05/2027');addPrnText(doc.pages[0],'03/01/2027 - 03/05/2027',24,430);return doc;}],
  ['administration outside interval',doc=>changePrnText(doc,'03/02/2027 10:15','03/06/2027 10:15')],
  ['missing printed facility',doc=>remove(doc,'Test Facility 01')],
  ['missing printed user',doc=>remove(doc,'User: Test User')],
  ['missing printed facility code',doc=>remove(doc,'Facility Code: TEST-CODE-01')],
  ['conflicting labelled IDs cannot disappear behind the bare-header code',doc=>{addPrnText(doc.pages[0],'Facility ID: TEST-CODE-01',24,96);addPrnText(doc.pages[0],'Facility ID: TEST-CODE-02',24,110);return doc;}],
  ['malformed labelled ID cannot disappear behind the bare-header code',doc=>{addPrnText(doc.pages[0],'Facility ID: ???',24,96);return doc;}],
  ['two printed User fields on one line are ambiguous',doc=>changePrnText(doc,'User: Test User','User: Test User User: Test User 02')],
  ['body-only facility is not metadata',doc=>{remove(doc,'Test Facility 01');addPrnText(doc.pages[0],'Test Facility 01',24,430);return doc;}],
  ['ambiguous bare facilities',doc=>{addPrnText(doc.pages[0],'Test Facility 02',300,24);return doc;}],
  ['missing title',doc=>remove(doc,'PRN Medication Audit Report')],
  ['foreign report title',doc=>changePrnText(doc,'PRN Medication Audit Report','Test Incident Analysis Report')],
  ['missing required administered-by column',doc=>remove(doc,'Administered By')],
  ['unknown table column',doc=>{addPrnText(doc.pages[0],'Unrecognized Test Column',840,118);return doc;}],
  ['unknown header token cannot pass as a substring of a known label',doc=>{addPrnText(doc.pages[0],'Date',840,118);return doc;}],
  ['reordered required columns',doc=>{find(doc,'Administered Date').x=645;find(doc,'Administered Date').transform[4]=645;find(doc,'Administered By').x=500;find(doc,'Administered By').transform[4]=500;return doc;}],
  ['resident anchor without source identifier',doc=>changePrnText(doc,'Test, Resident 001 (00TEST-001.A)','Test, Resident 001')],
  ['incomplete administered row',doc=>remove(doc,'03/02/2027 10:15')],
  ['invalid administration clock',doc=>changePrnText(doc,'03/02/2027 10:15','03/02/2027 26:15')],
  ['invalid administration calendar date',doc=>changePrnText(doc,'03/02/2027 10:15','02/30/2027 10:15')],
  ['missing effective-start source cell',doc=>remove(doc,'Effective Start Date: 02/20/2027 08:00')],
  ['unknown follow-up status',doc=>changePrnText(doc,'Effective','Unrecognized Test Status')],
  ['unclassified text after rows',doc=>{addPrnText(doc.pages[0],'AUTHORED_UNCLASSIFIED_CONTENT',24,420);return doc;}],
  ['partial page footer',doc=>{addPrnText(doc.pages[0],'Page 1',24,606);return doc;}],
];
for(const [name,mutate]of negatives)rejected(name,mutate(buildPrnGeometryDocument()));
for(const [name,interval]of [
  ['labelled partial-day interval cannot become whole-day coverage','03/01/2027 10:00 - 03/05/2027 14:00'],
  ['ending-date time cannot silently disappear from a labelled interval','03/01/2027 - 03/05/2027 14:00'],
  ['named-month ending-date time cannot silently disappear from a labelled interval','March 1, 2027 - March 5, 2027 14:00'],
]){
  const doc=buildPrnGeometryDocument({layout:'labelled-vertical'});changePrnText(doc,'Date Range: 03/01/2027 - 03/05/2027',`Date Range: ${interval}`);rejected(name,doc);
}

for(const [name,original,replacement]of [
  ['mixed facilities','Test Facility 01','Test Facility 02'],
  ['mixed facility codes','Facility Code: TEST-CODE-01','Facility Code: TEST-CODE-02'],
  ['mixed printed users','User: Test User','User: Test User 02'],
  ['mixed report intervals','03/01/2027 - 03/05/2027','03/02/2027 - 03/05/2027'],
])rejected(name,changePrnText(buildPrnGeometryDocument({pageCount:2}),original,replacement,{pageNumber:2}));

const blankPage=buildPrnGeometryDocument({pageCount:2});blankPage.pages[1].textItems=[];rejected('unknown blank physical page',blankPage);
const unheadedPage=buildPrnGeometryDocument({pageCount:2});unheadedPage.pages[1].textItems=unheadedPage.pages[1].textItems.filter(item=>item.y>=118);rejected('table page without its own identity header',unheadedPage);
const trailingHeader=buildPrnGeometryDocument({pageCount:2});trailingHeader.pages[1].textItems=trailingHeader.pages[1].textItems.filter(item=>item.y<118);rejected('unsupported trailing header-only page',trailingHeader);
const footerPage=buildPrnGeometryDocument({pageCount:2});footerPage.pages[1].textItems=[];addPrnText(footerPage.pages[1],'Page 2 of 2',24,606);addPrnText(footerPage.pages[1],'Facility Code: TEST-CODE-01',500,606);rejected('partial footer-only trailing page',footerPage);
const foreignFooter=buildPrnGeometryDocument();addPrnText(foreignFooter.pages[0],'Page 1 of 1',24,606);addPrnText(foreignFooter.pages[0],'User: Test User',250,606);addPrnText(foreignFooter.pages[0],'Facility Code: TEST-CODE-02',500,606);rejected('footer code disagrees with its header',foreignFooter);
const unknownInlineFooter=buildPrnGeometryDocument();addPrnText(unknownInlineFooter.pages[0],'User: Test User Facility Code: TEST-CODE-01 AUTHORED_EXTRA_FOOTER',24,606);addPrnText(unknownInlineFooter.pages[0],'Page 1 of 1',765,606);rejected('typed footer fields cannot swallow unclassified trailing text',unknownInlineFooter);
const mixedLegacyUser=buildPrnGeometryDocument({layout:'labelled-vertical',pageCount:2});changePrnText(mixedLegacyUser,'User: Test User','User: Test User 02',{pageNumber:2});rejected('printed legacy page users also bind one coherent document',mixedLegacyUser);
for(const [name,pageLabel,user]of [['footer has wrong physical page','Page 2 of 1','Test User'],['footer has wrong physical total','Page 1 of 2','Test User'],['footer user disagrees with its header','Page 1 of 1','Test User 02']]){
  const doc=buildPrnGeometryDocument();addPrnText(doc.pages[0],pageLabel,24,606);addPrnText(doc.pages[0],`User: ${user}`,250,606);addPrnText(doc.pages[0],'Facility Code: TEST-CODE-01',500,606);rejected(name,doc);
}
const orphan=buildPrnGeometryDocument();remove(orphan,syntheticPrnRow(0).resident);rejected('first-page orphan administration cannot invent a resident',orphan);
const newResidentWithoutOrder=buildPrnGeometryDocument({pageCount:2});newResidentWithoutOrder.pages[1].textItems=newResidentWithoutOrder.pages[1].textItems.filter(item=>!(item.x===235&&item.y>=150));rejected('new resident cannot borrow the prior resident order',newResidentWithoutOrder);
const changedGrid=buildPrnContinuationDocument();for(const item of changedGrid.pages[1].textItems)if(item.x>=235&&item.y>=118&&item.y<500){item.x+=45;item.transform[4]+=45;}rejected('continuation cannot borrow across a changed column grid',changedGrid);
const changedExplicitGrid=buildPrnGeometryDocument({pageCount:2});for(const item of changedExplicitGrid.pages[1].textItems)if(item.x>=235&&item.y>=118&&item.y<500){item.x+=45;item.transform[4]+=45;}rejected('a repeated explicit resident anchor does not permit a changed document column grid',changedExplicitGrid);
const conflictingResidentIdentity=buildPrnGeometryDocument({pageCount:2});changePrnText(conflictingResidentIdentity,syntheticPrnRow(1).resident,'Test, Resident 002 (00TEST-001.A)',{pageNumber:2});rejected('one opaque source key cannot name two different residents across pages',conflictingResidentIdentity);
const partialSchedule=buildPrnContinuationDocument();remove(partialSchedule,'Effective Start Date: 02/20/2027 08:00',2);rejected('continuation cannot fill a partially printed order from prior context',partialSchedule);
const partialEffective=buildPrnContinuationDocument();remove(partialEffective,syntheticPrnRow(1).schedule,2);rejected('continuation effective-start cell cannot invent its missing schedule',partialEffective);
const competingAnchor=buildPrnContinuationDocument({samePage:true});addPrnText(competingAnchor.pages[0],'Test, Resident 003 (TEST-003)',24,240);addPrnText(competingAnchor.pages[0],'Test, Resident 004 (TEST-004)',24,240);rejected('competing resident anchors cannot choose a carried context',competingAnchor);
const blankNextPage=buildPrnContinuationDocument();blankNextPage.pages[1].textItems=blankNextPage.pages[1].textItems.filter(item=>!(item.x===235&&item.y>=150));rejected('a prior page cannot supply a missing whole order',blankNextPage);
const conflictingEffective=buildPrnGeometryDocument();addPrnText(conflictingEffective.pages[0],'Effective Start Date: 02/21/2027 08:00',235,186);rejected('contradictory effective starts cannot silently bind one order',conflictingEffective);
const partialNewMedication=buildPrnContinuationDocument({samePage:true});partialNewMedication.pages[0].textItems=partialNewMedication.pages[0].textItems.filter(item=>!(item.x===235&&item.y===258));rejected('a new printed medication group cannot borrow the prior effective start',partialNewMedication);
const newResidentSharedOrder=buildPrnSharedOrderDocument();addPrnText(newResidentSharedOrder.pages[0],syntheticPrnRow(1).resident,24,240);rejected('a new resident marker ends the previous explicit medication group',newResidentSharedOrder);
const partialAcrossPages=buildPrnContinuationDocument();remove(partialAcrossPages,'Effective Start Date: 02/20/2027 08:00',1);remove(partialAcrossPages,syntheticPrnRow(1).schedule,2);rejected('partial printed orders on opposite pages cannot be assembled by guessing',partialAcrossPages);
const blankWholeOrder=buildPrnGeometryDocument();blankWholeOrder.pages[0].textItems=blankWholeOrder.pages[0].textItems.filter(item=>!(item.x===235&&item.y>=150));rejected('an entirely blank printed order group is unresolved',blankWholeOrder);
const unknownTerminal=buildPrnTerminalMedicationDocument();changePrnText(unknownTerminal,'Medication','Unrecognized Test Detail');rejected('an unknown terminal column is not an ignored detail field',unknownTerminal);
const misplacedTerminal=buildPrnTerminalMedicationDocument();find(misplacedTerminal,'Medication').x=580;find(misplacedTerminal,'Medication').transform[4]=580;rejected('Medication is accepted only as the final column after Follow-up Status',misplacedTerminal);
const duplicateTerminal=buildPrnTerminalMedicationDocument();addPrnText(duplicateTerminal.pages[0],'Medication',1030,118);rejected('ambiguous duplicate Medication headings cannot define a detail boundary',duplicateTerminal);
const extraTerminal=buildPrnTerminalMedicationDocument();addPrnText(extraTerminal.pages[0],'Unrecognized Test Extra',1030,118);rejected('a known terminal detail column cannot hide an extra unknown heading',extraTerminal);
const unlabelledTerminal=buildPrnTerminalMedicationDocument();remove(unlabelledTerminal,'Medication');rejected('unlabelled rightmost text is not implicitly ignored',unlabelledTerminal);
const incompleteOrderWithDetail=buildPrnTerminalMedicationDocument({detail:'Lorazepam 0.5 mg every 6 hours as needed'});remove(incompleteOrderWithDetail,'Effective Start Date: 02/20/2027 08:00');rejected('terminal Medication detail cannot supply a missing authoritative effective start',incompleteOrderWithDetail);
const missingScheduleWithDetail=buildPrnTerminalMedicationDocument({detail:'Lorazepam 0.5 mg every 6 hours as needed'});missingScheduleWithDetail.pages[0].textItems=missingScheduleWithDetail.pages[0].textItems.filter(item=>!(item.x===235&&item.text===syntheticPrnRow(0).schedule));rejected('terminal Medication detail cannot replace the authoritative printed schedule',missingScheduleWithDetail);
const unknownSourceState=buildPrnStatusColumnDocument();changePrnText(unknownSourceState,'Status','Unrecognized State');rejected('an unknown intermediate source-state heading cannot be ignored',unknownSourceState);
const misplacedSourceState=buildPrnStatusColumnDocument();find(misplacedSourceState,'Status').x=700;find(misplacedSourceState,'Status').transform[4]=700;rejected('Status is accepted only between Schedule and Administered Date',misplacedSourceState);
const duplicateSourceState=buildPrnStatusColumnDocument();addPrnText(duplicateSourceState.pages[0],'Status',470,118);rejected('ambiguous duplicate Status headings cannot choose a source-state boundary',duplicateSourceState);
const extraSourceState=buildPrnStatusColumnDocument();addPrnText(extraSourceState.pages[0],'Unknown',470,118);rejected('a typed Status heading cannot hide another unknown column',extraSourceState);
const misplacedSourceStateCell=buildPrnStatusColumnDocument();find(misplacedSourceStateCell,'AUTHORED_STATE').x=510;find(misplacedSourceStateCell,'AUTHORED_STATE').transform[4]=510;rejected('source-state text outside its declared column is not silently ignored',misplacedSourceStateCell);
const statusCannotSupplyFollowup=buildPrnStatusColumnDocument({detail:'Effective'});const badFollowup=statusCannotSupplyFollowup.pages[0].textItems.find(item=>item.x===765&&item.text==='Effective');badFollowup.text='Unrecognized Test Follow-up';badFollowup.width=badFollowup.text.length*4;rejected('source Status cannot repair an invalid canonical Follow-up Status',statusCannotSupplyFollowup);
const statePresenceMismatch=buildPrnStatusColumnDocument({pageCount:2});remove(statePresenceMismatch,'Status',2);statePresenceMismatch.pages[1].textItems=statePresenceMismatch.pages[1].textItems.filter(item=>item.x!==430);rejected('optional Status heading presence must agree across all pages',statePresenceMismatch);

const slotWithoutCode=buildPrnBlankNumberSlotDocument();remove(slotWithoutCode,'Facility Code: TEST-CODE-01');rejected('a blank Facility # slot cannot replace a missing explicit Facility Code',slotWithoutCode);
for(const [name,text]of [['User','User: Test User'],['facility','Test Facility 01'],['report interval','03/01/2027 - 03/05/2027']]){
  const doc=buildPrnBlankNumberSlotDocument();remove(doc,text);rejected(`the blank Facility # exception still requires a valid ${name}`,doc);
}
for(const label of ['Facility ID:','Facility Number:']){const doc=buildPrnStatusColumnDocument();addPrnText(doc.pages[0],label,500,96);rejected(`empty ${label} is not the approved blank Facility # slot`,doc);}
const duplicateEmptyNumber=buildPrnBlankNumberSlotDocument();addPrnText(duplicateEmptyNumber.pages[0],'Facility #:',620,96);rejected('duplicate blank Facility # slots are ambiguous',duplicateEmptyNumber);
for(const [name,text,x,y]of [
  ['adjacent token value','TEST-CODE-01',548,96],
  ['shifted value beneath the label','TEST-CODE-01',500,108],
  ['adjacent non-token value','???',548,96],
]){const doc=buildPrnBlankNumberSlotDocument();addPrnText(doc.pages[0],text,x,y);rejected(`Facility # with an ${name} is not truly blank`,doc);}
for(const [name,text]of [
  ['conflicting ID','Facility ID: TEST-CODE-02'],
  ['non-token ID','Facility ID: TEST CODE 01'],
]){const doc=buildPrnBlankNumberSlotDocument();if(name==='conflicting ID')addPrnText(doc.pages[0],'Facility Number: TEST-NUMBER-01',500,80);addPrnText(doc.pages[0],text,24,96);rejected(`a blank slot cannot mask a ${name}`,doc);}
const slotPresenceMismatch=buildPrnBlankNumberSlotDocument({pageCount:2});remove(slotPresenceMismatch,'Facility #:',2);rejected('blank Facility # slot presence must agree across physical pages',slotPresenceMismatch);
const legacyBlankSlot=buildPrnGeometryDocument({layout:'labelled-vertical'});addPrnText(legacyBlankSlot.pages[0],'Facility #:',500,96);rejected('the blank Facility # exception does not expand the labelled legacy layout',legacyBlankSlot);
// Complete raw interval fields survive unrelated items on the same visual row.
for(const labelled of [false,true]){
  const doc=buildPrnSharedHeaderIntervalDocument({labelled}),result=parsed(doc,1);
  assert.deepEqual(result,resolvePrnGeometry(buildPrnGeometryDocument()));
  assert.deepEqual(result.metadata.coverage,{from:'2027-03-01',to:'2027-03-05'});
}
for(const [name,value]of [
  ['calendar-invalid raw interval beside the optional slot','02/30/2027 - 03/05/2027'],
  ['timed raw interval beside the optional slot','03/01/2027 10:00 - 03/05/2027 14:00'],
  ['ending-time raw interval beside the optional slot','03/01/2027 - 03/05/2027 14:00'],
]){const doc=buildPrnSharedHeaderIntervalDocument();changePrnText(doc,'03/01/2027 - 03/05/2027',value);rejected(name,doc);}
const rawLabelledConflict=buildPrnSharedHeaderIntervalDocument();addPrnText(rawLabelledConflict.pages[0],'Date Range: 03/01/2027 - 03/04/2027',24,82);rejected('raw and labelled printed intervals cannot disagree',rawLabelledConflict);
for(const doc of [buildPrnGeometryDocument(),buildPrnSharedHeaderIntervalDocument()]){
  addPrnText(doc.pages[0],'UNCLASSIFIED TEST HEADER TEXT',750,96);rejected('known raw interval does not authorize unrelated unclassified header text',doc);
}
const numberedHeader=buildPrnSharedHeaderIntervalDocument({pageCount:2});
for(const page of numberedHeader.pages)addPrnText(page,`Page: ${page.pageNumber} of 2`,760,62);
assert.deepEqual(parsed(refreshPrnDocument(numberedHeader),2),resolvePrnGeometry(buildPrnGeometryDocument({pageCount:2})));
const indexOnlyHeader=buildPrnSharedHeaderIntervalDocument();addPrnText(indexOnlyHeader.pages[0],'Page: 1',760,62);parsed(refreshPrnDocument(indexOnlyHeader),1);
const splitPageHeader=buildPrnSharedHeaderIntervalDocument();for(const [text,x]of [['Page:',760],['1',792],['of',806],['1',822]])addPrnText(splitPageHeader.pages[0],text,x,62);parsed(refreshPrnDocument(splitPageHeader),1);
for(const splitAfterIndex of [false,true]){
  const doc=buildPrnSharedHeaderIntervalDocument({pageCount:2});
  for(const page of doc.pages){const caption=addPrnText(page,`Page: ${page.pageNumber}${splitAfterIndex?'':' of'}`,760,62);addPrnText(page,splitAfterIndex?'of 2':'2',caption.x+caption.width+8,62);}
  assert.deepEqual(parsed(refreshPrnDocument(doc),2),resolvePrnGeometry(buildPrnGeometryDocument({pageCount:2})),'An explicitly printed Page field can span bounded same-baseline fragments.');
}
for(const [name,caption,suffix,y]of [['missing explicit total','Page: 1 of','',62],['wrong explicit total','Page: 1 of','2',62],['shifted total','Page: 1 of','1',80],['unclassified trailing fragment','Page: 1','of 1 EXTRA',62]]){
  const doc=buildPrnSharedHeaderIntervalDocument(),first=addPrnText(doc.pages[0],caption,760,62);if(suffix)addPrnText(doc.pages[0],suffix,first.x+first.width+8,y);rejected('partial Page fields require complete physical identity: '+name,doc);
}
for(const pageLabel of ['Page: 2','Page: 1 of 2','Page: invalid','Page:']){
  const doc=buildPrnSharedHeaderIntervalDocument();addPrnText(doc.pages[0],pageLabel,760,62);rejected('header page metadata must explicitly match physical identity: '+pageLabel,doc);
}
const duplicatePageHeader=buildPrnSharedHeaderIntervalDocument();addPrnText(duplicatePageHeader.pages[0],'Page: 1',760,62);addPrnText(duplicatePageHeader.pages[0],'Page: 1',840,62);rejected('duplicate header Page fields are ambiguous',duplicatePageHeader);
const shiftedPageHeader=buildPrnSharedHeaderIntervalDocument();addPrnText(shiftedPageHeader.pages[0],'Page:',760,62);addPrnText(shiftedPageHeader.pages[0],'1',760,80);rejected('a shifted Page value cannot be inferred from physical order',shiftedPageHeader);
const duplicateItemId=buildPrnGeometryDocument();const hiddenHeading=addPrnText(duplicateItemId.pages[0],'UNRECOGNIZED HEADING',840,118);hiddenHeading.id=find(duplicateItemId,'Administered Date').id;rejected('a duplicated geometry ID cannot hide an unknown heading',duplicateItemId);
for(const invalidId of ['',null,7]){const doc=buildPrnGeometryDocument();doc.pages[0].textItems[0].id=invalidId;rejected('empty or nonstring geometry IDs are not accepted',doc);}
const wrappedAuthor=buildPrnGeometryDocument();insertPrnTextAfter(wrappedAuthor.pages[0],find(wrappedAuthor,'Test User'),'AUTHORED STAFF CONTINUATION',645,168);assert.deepEqual(parsed(refreshPrnDocument(wrappedAuthor),1),resolvePrnGeometry(buildPrnGeometryDocument()),'A spatially bounded wrapped author cell is noncanonical and fully accounted for.');
const preStatusExtra=buildLegacyAppPrnGeometryDocument();const firstLegacyStatus=preStatusExtra.pages[0].textItems.find(item=>item.text==='Effective');addPrnText(preStatusExtra.pages[0],'UNCLASSIFIED BEFORE STATUS',30,firstLegacyStatus.y-5);rejected('legacy pre-status text cannot disappear into the one staff line',preStatusExtra);
const unknownLegacyStatus=buildPrnGeometryDocument({layout:'labelled-vertical'});changePrnText(unknownLegacyStatus,'Effective','UNRECOGNIZED FOLLOWUP');rejected('an unknown legacy follow-up cannot disappear into staff or post-status narrative',unknownLegacyStatus);
const boundaryAdministration=buildPrnGeometryDocument({rowsPerPage:2});addPrnText(boundaryAdministration.pages[0],'03/03/2027 11:05',500,236);rejected('every printed administration must belong to exactly one complete order even at a resident boundary',boundaryAdministration);
for(const text of ['Time: 11:30:25 TESTDISPLAY','Time: 11:30 PM EXAMPLEZONE','Time: 00:30 AM EXAMPLEZONE','Time: 16:30PM','Time: 11:30:25TESTDISPLAY']){const doc=buildPrnSharedHeaderIntervalDocument();addPrnText(doc.pages[0],text,700,24);assert.deepEqual(parsed(refreshPrnDocument(doc),1),resolvePrnGeometry(buildPrnGeometryDocument()),'A typed generated clock display suffix is noncanonical and cannot change identity, coverage or administrations.');}
for(const text of ['Time: 25:30 TESTDISPLAY','Time: 11:65 TESTDISPLAY','Time: 11:30:75 TESTDISPLAY','Time: 11:30 arbitrary header prose','11:30 TESTDISPLAY']){const doc=buildPrnSharedHeaderIntervalDocument();addPrnText(doc.pages[0],text,700,24);rejected('generated clock syntax remains bounded and validates clock numbers: '+text,doc);}
const suffixedAdministration=buildPrnGeometryDocument();changePrnText(suffixedAdministration,'03/02/2027 10:15','03/02/2027 10:15DISPLAY');rejected('generated-header suffix acceptance must not broaden clinical administration parsing',suffixedAdministration);
const wrappedResident=buildPrnWrappedResidentDocument(),wrappedSnapshot=JSON.stringify(wrappedResident);
assert.deepEqual(parsed(wrappedResident,2),resolvePrnGeometry(buildPrnGeometryDocument({rowsPerPage:2})),'Only the explicit same-column name/key wrap is reconstructed.');assert.equal(JSON.stringify(wrappedResident),wrappedSnapshot,'Resident reconstruction cannot mutate source geometry.');
for(const [name,mutate]of [
  ['orphan key',doc=>remove(doc,'Test, Resident 001')],
  ['orphan name',doc=>remove(doc,'(00TEST-001.A)')],
  ['key from another column',doc=>{const key=find(doc,'(00TEST-001.A)');key.x=235;key.transform[4]=235;}],
  ['misaligned key within the resident column',doc=>{const key=find(doc,'(00TEST-001.A)');key.x=30;key.transform[4]=30;}],
  ['excessive vertical gap',doc=>{const key=find(doc,'(00TEST-001.A)');key.y=200;key.transform[5]=200;}],
  ['second name before key',doc=>addPrnText(doc.pages[0],'Test, Resident 099',24,158)],
  ['duplicate key',doc=>addPrnText(doc.pages[0],'(00TEST-002.B)',24,174)],
  ['unclassified intervening text',doc=>addPrnText(doc.pages[0],'UNCLASSIFIED RESIDENT TEXT',24,158)],
  ['reversed name/key',doc=>{const first=find(doc,'Test, Resident 001');first.y=180;first.transform[5]=180;}],
]){const doc=buildPrnWrappedResidentDocument();mutate(doc);rejected('wrapped resident guard: '+name,doc);}
for(const doc of [buildPrnSecondaryCaptionDocument(),buildPrnSecondaryCaptionDocument({descriptor:'(Demo Caption = 9)'}),buildPrnComprehensiveDocument()]){
  const before=JSON.stringify(doc),result=parsed(doc,doc.pageCount);
  assert.deepEqual(result,resolvePrnGeometry(buildPrnGeometryDocument({pageCount:doc.pageCount})),'Opaque paired secondary headings cannot affect any public result field.');
  assert.equal(JSON.stringify(doc),before,'Caption recognition does not mutate source geometry.');
  assert.ok(!JSON.stringify(result).includes('Descriptor'));
}
for(const [name,mutate]of [
  ['standalone descriptor cannot hide an unknown heading',doc=>{remove(doc,'Class');addPrnText(doc.pages[0],'UNCLASSIFIED HEADING',700,134);}],
  ['unpaired Class',doc=>remove(doc,'(Test Descriptor = 37)')],
  ['unknown secondary heading',doc=>addPrnText(doc.pages[0],'UNCLASSIFIED HEADING',700,134)],
  ['hidden administration before caption end',doc=>addPrnText(doc.pages[0],'03/03/2027 11:05',500,126)],
  ['hidden schedule before caption end',doc=>addPrnText(doc.pages[0],'Zolpidem 5 mg as needed',235,126)],
  ['hidden resident before caption end',doc=>addPrnText(doc.pages[0],'Test, Resident 099 (TEST-099)',24,126)],
  ['caption outside Date band',doc=>{const item=find(doc,'(Test Descriptor = 37)');item.x=700;item.transform[4]=700;}],
  ['caption extends outside Date band',doc=>{find(doc,'(Test Descriptor = 37)').width=200;}],
  ['caption not centered under Date',doc=>{const item=find(doc,'(Test Descriptor = 37)');item.x+=5;item.transform[4]+=5;}],
  ['Class not aligned with Medication',doc=>{const item=find(doc,'Class');item.x+=5;item.transform[4]+=5;}],
  ['unpaired secondary baselines',doc=>{const item=find(doc,'Class');item.y+=5;item.transform[5]+=5;}],
  ['secondary heading below approved band',doc=>{for(const text of ['Class','(Test Descriptor = 37)']){const item=find(doc,text);item.y=144;item.transform[5]=144;}}],
  ['same-shaped text after first resident',doc=>{for(const text of ['Class','(Test Descriptor = 37)']){const item=find(doc,text);item.y=180;item.transform[5]=180;}}],
  ['duplicate secondary descriptor',doc=>{const item=find(doc,'(Test Descriptor = 37)');addPrnText(doc.pages[0],item.text,item.x,item.y).width=item.width;}],
]){const doc=buildPrnSecondaryCaptionDocument();mutate(doc);rejected('opaque secondary heading guard: '+name,doc);}
for(const descriptor of ['(Test Extra Descriptor = 37)','(Test Descriptor = -37)','(Test Descriptor = 3.7)','(Test Descriptor = 1234567890)','(Test Descriptor = 37 EXTRA)','(TestDescriptor = 37)','(ABCDEFGHIJKLMNOPQRSTUVWXYZ Descriptor = 37)']){
  rejected('opaque secondary caption grammar is bounded: '+descriptor,buildPrnSecondaryCaptionDocument({descriptor}));
}
const changedCaption=buildPrnComprehensiveDocument();changePrnText(changedCaption,'(Test Descriptor = 37)','(Test Descriptor = 38)',{pageNumber:2});rejected('opaque descriptor values cannot change across pages',changedCaption);
const missingCaption=buildPrnComprehensiveDocument();remove(missingCaption,'(Test Descriptor = 37)',2);remove(missingCaption,'Class',2);rejected('opaque descriptor presence cannot change across pages',missingCaption);
const leadingCarriedBody=buildPrnComprehensiveDocument();remove(leadingCarriedBody,'Test, Resident 002',2);remove(leadingCarriedBody,'(00test-001.a)',2);addPrnText(leadingCarriedBody.pages[1],'UNCLASSIFIED AUTHOR',645,126);rejected('caption extension cannot hide earlier fields on a carried-resident page',leadingCarriedBody);
// EffectiveStart is an opaque order-identity field in the unchanged legacy
// parser, never a canonical clinical date. These replace two unshipped date
// assumptions with full legacy parity and preservation of decorated identity.
const withoutMedRefs=value=>JSON.parse(JSON.stringify(value,(key,item)=>key==='medRef'?undefined:item));
const decoratedRefs=[];
for(const scalar of ['** Example: 02/20/2027 08:00','** Different: 02/20/2027 08:00','02/30/2027 08:00','02/20/2027 08:00DISPLAY','Effective','Zolpidem 99 mg','03/01/2027 11:15']){
  const legacyDoc=buildPrnGeometryDocument({layout:'labelled-vertical'});changePrnText(legacyDoc,syntheticPrnRow().effective,'Effective Start Date: '+scalar);
  const legacyResolved=parsed(legacyDoc,1,{facilityId:'TEST-CODE-01',facilityCode:null}),legacyExpected=parsePrn(legacyDoc.pages.flatMap(page=>page.textItems.map(item=>item.text)).join('\n'));
  assert.deepEqual(withoutPageProvenance(legacyResolved.report),withoutPageProvenance(legacyExpected),'Whole opaque EffectiveStart identity must match unchanged parsePrn.');
  const whole=buildPrnGeometryDocument();changePrnText(whole,syntheticPrnRow().effective,'Effective Start Date: '+scalar);
  const result=parsed(whole,1);assert.deepEqual(withoutMedRefs(result),withoutMedRefs(one),'Printed identity material cannot supply status, drug, class, coverage or administration dates.');
  if(scalar.startsWith('**'))decoratedRefs.push(result.report.observations[0].value.medRef);
  assert.ok(!JSON.stringify(result).includes('Example:'));
}
assert.notEqual(decoratedRefs[0],decoratedRefs[1],'Different printed prefixes remain different opaque medication identities.');
for(const options of [{},{threeLines:true},{pageCount:2,comprehensive:true}]){
  const doc=buildPrnWrappedEffectiveDocument(options),snapshot=JSON.stringify(doc),result=parsed(doc,doc.pageCount);
  const whole=options.comprehensive?buildPrnComprehensiveDocument({pageCount:options.pageCount}):buildPrnGeometryDocument();
  for(const page of whole.pages)changePrnText(whole,syntheticPrnRow().effective,'Effective Start Date: ** Example: 02/20/2027 08:00',{pageNumber:page.pageNumber});
  assert.deepEqual(result,resolvePrnGeometry(whole),'Bounded own-label reconstruction preserves the entire identity scalar.');assert.equal(JSON.stringify(doc),snapshot);
}
for(const [name,mutate]of [
  ['missing scalar',doc=>changePrnText(doc,'Date: ** Example: 02/20/2027 08:00','Date:')],
  ['empty label cannot borrow later state',doc=>{changePrnText(doc,'Date: ** Example: 02/20/2027 08:00','Date:');addPrnText(doc.pages[0],'Active',235,200);}],
  ['empty label cannot borrow later medication',doc=>{changePrnText(doc,'Date: ** Example: 02/20/2027 08:00','Date:');addPrnText(doc.pages[0],'Zolpidem 5 mg as needed',235,200);}],
  ['empty label cannot borrow later colon-bearing medication',doc=>{changePrnText(doc,'Date: ** Example: 02/20/2027 08:00','Date:');addPrnText(doc.pages[0],'Zolpidem schedule: as needed',235,200);}],
  ['empty label cannot borrow a later complete order',doc=>{changePrnText(doc,'Date: ** Example: 02/20/2027 08:00','Date:');addPrnText(doc.pages[0],'Zolpidem 5 mg as needed',235,200);addPrnText(doc.pages[0],'Effective Start Date: OTHER',235,216);}],
  ['unrelated intervening line',doc=>addPrnText(doc.pages[0],'UNCLASSIFIED FIELD FRAGMENT',235,176)],
  ['misaligned own field',doc=>{const item=find(doc,'Date: ** Example: 02/20/2027 08:00');item.x+=5;item.transform[4]+=5;}],
  ['excessive fragment gap',doc=>{const item=find(doc,'Date: ** Example: 02/20/2027 08:00');item.y=200;item.transform[5]=200;}],
  ['duplicate typed field',doc=>addPrnText(doc.pages[0],'Effective Start Date: OTHER',235,210)],
  ['nested typed field in scalar',doc=>changePrnText(doc,'Date: ** Example: 02/20/2027 08:00','Date: Effective Start Date: OTHER')],
  ['oversized scalar',doc=>changePrnText(doc,'Date: ** Example: 02/20/2027 08:00','Date: '+'X'.repeat(513))],
]){const doc=buildPrnWrappedEffectiveDocument();mutate(doc);rejected('complete own opaque field guard: '+name,doc);}
const orphanBeforeNextOrder=buildPrnWrappedEffectiveDocument();changePrnText(orphanBeforeNextOrder,'Date: ** Example: 02/20/2027 08:00','Date:');for(const [text,x,y]of [['Zolpidem 5 mg at bedtime as needed',235,240],['Effective Start Date: OTHER',235,258],['03/04/2027 21:05',500,240],['Test User',645,240],['Ineffective',765,240]])addPrnText(orphanBeforeNextOrder.pages[0],text,x,y);rejected('an unresolved own label cannot merge two medication groups or borrow the next complete order identity',orphanBeforeNextOrder);
for(const label of ['Effective Start Date :','Effective Start Date-UNKNOWN','Effective Start:','Date :']){
  const doc=buildPrnGeometryDocument();changePrnText(doc,syntheticPrnRow().effective,label);
  for(const [text,x,y]of [['Zolpidem 5 mg at bedtime as needed',235,240],['Effective Start Date: OTHER',235,258],['03/04/2027 21:05',500,240],['Test User',645,240],['Ineffective',765,240]])addPrnText(doc.pages[0],text,x,y);
  rejected('unsupported typed label starts cannot become schedule prose before a later order: '+label,doc);
}
for(const options of [{},{separator:' '},{threeLines:true},{pageCount:2,comprehensive:true}]){
  const doc=buildPrnInlineWrappedEffectiveDocument(options),before=JSON.stringify(doc),result=parsed(doc,doc.pageCount),whole=options.comprehensive?buildPrnComprehensiveDocument({pageCount:options.pageCount}):buildPrnGeometryDocument();
  for(const page of whole.pages){const source=syntheticPrnRow(page.pageNumber-1);changePrnText(whole,source.schedule,source.schedule+(options.separator??';'),{pageNumber:page.pageNumber});changePrnText(whole,source.effective,'Effective Start Date: ** Example: 02/20/2027 08:00',{pageNumber:page.pageNumber});}
  assert.deepEqual(result,resolvePrnGeometry(whole),'Punctuation-adjacent inline label reconstruction retains the preceding complete Schedule prefix.');assert.equal(JSON.stringify(doc),before);
}
const inlineBase=parsed(buildPrnInlineWrappedEffectiveDocument(),1);
for(const [oldPart,newPart]of [['0.5 mg','1 mg'],['every 6 hours','every 8 hours']]){
  const doc=buildPrnInlineWrappedEffectiveDocument(),item=doc.pages[0].textItems.find(item=>item.text.includes(';Effective Start'));item.text=item.text.replace(oldPart,newPart);
  const changed=parsed(doc,1);assert.notEqual(changed.report.observations[0].value.medRef,inlineBase.report.observations[0].value.medRef,'Dose/instruction prefix material must not disappear from medication identity.');assert.equal(changed.report.observations[0].value.medicationName,'Lorazepam');
}
for(const label of ['Lorazepam 0.5 mg every 6 hours as needed;Effective Start','Lorazepam 0.5 mg every 6 hours as needed;Effective']){
  const doc=buildPrnGeometryDocument();remove(doc,syntheticPrnRow().effective);changePrnText(doc,syntheticPrnRow().schedule,label);
  for(const [text,x,y]of [['Zolpidem 5 mg at bedtime as needed',235,240],['Effective Start Date: OTHER',235,258],['03/04/2027 21:05',500,240],['Test User',645,240],['Ineffective',765,240]])addPrnText(doc.pages[0],text,x,y);
  rejected('an inline orphan label cannot be swallowed into a later medication: '+label,doc);
}
const missingEntireFirstField=buildPrnGeometryDocument();remove(missingEntireFirstField,syntheticPrnRow().effective);for(const [text,x,y]of [['Zolpidem 5 mg at bedtime as needed',235,240],['Effective Start Date: OTHER',235,258],['03/04/2027 21:05',500,240],['Test User',645,240],['Ineffective',765,240]])addPrnText(missingEntireFirstField.pages[0],text,x,y);rejected('a later complete field cannot bind a missing entire first medication field across a second administration band',missingEntireFirstField);
const trueSeparateOrders=parsed(buildPrnContinuationDocument({samePage:true}),2);assert.deepEqual(trueSeparateOrders.report.observations.map(item=>item.value.medicationName),['Lorazepam','Zolpidem']);assert.notEqual(trueSeparateOrders.report.observations[0].value.medRef,trueSeparateOrders.report.observations[1].value.medRef);
const sourceBaselineFence=buildPrnWrappedEffectiveDocument(),field=find(sourceBaselineFence,'Date: ** Example: 02/20/2027 08:00');field.text='Date:';field.width=20;field.y=182;field.transform[5]=182;insertPrnTextAfter(sourceBaselineFence.pages[0],field,'** Example: 02/20/2027 08:00',260,184);for(const [text,x]of [['03/03/2027 11:05',500],['Test User',645],['Unknown',765]])addPrnText(sourceBaselineFence.pages[0],text,x,187);rejected('whole field completion uses the latest source baseline, not the earliest grouped-line baseline',sourceBaselineFence);
for(const gap of [90,18,4])rejected('an earlier unowned Schedule cannot bind a later lone administration at gap '+gap,buildPrnLoneLaterAdministrationDocument({gap}));
for(const gap of [90,18,4])rejected('a later unadministered Schedule cannot lend its field to an earlier administration at gap '+gap,buildPrnEarlierAdministrationLaterFieldDocument({gap}));
for(const delta of [-3,3]){
  const doc=buildPrnGeometryDocument();for(const item of doc.pages[0].textItems)if(item.y===150&&item.x>=500){item.y+=delta;item.transform[5]=item.y;}
  const result=parsed(doc,1);assert.deepEqual(result,one,'The established three-point visual-line tolerance remains valid in both directions.');
}
const administrationAfterUnownedPrefix=buildPrnGeometryDocument();for(const item of administrationAfterUnownedPrefix.pages[0].textItems)if(item.y===150&&item.x>=500){item.y+=4;item.transform[5]=item.y;}rejected('first administration cannot bind earlier Schedule text outside the visual-line tolerance',administrationAfterUnownedPrefix);
const longShared=parsed(buildPrnLongSharedOrderDocument(),2);assert.deepEqual(longShared.report.observations.map(item=>item.value.medicationName),['Lorazepam','Lorazepam']);assert.equal(longShared.report.observations[0].value.medRef,longShared.report.observations[1].value.medRef,'A complete tall Schedule block remains shared by its own later dose.');
const cellMajorShared=parsed(buildPrnColumnMajorSharedOrderDocument(),2);assert.deepEqual(cellMajorShared,resolvePrnGeometry(buildPrnSharedOrderDocument()),'Declared column-major and administration-row serializations preserve identical clinical records.');
const moveAfter=(doc,item,anchor)=>{const list=doc.pages[0].textItems,index=list.indexOf(item);assert.ok(index>=0);list.splice(index,1);list.splice(list.indexOf(anchor)+1,0,item);return refreshPrnDocument(doc);};
const authorBeforeDate=buildPrnGeometryDocument();moveAfter(authorBeforeDate,find(authorBeforeDate,'Test User'),find(authorBeforeDate,syntheticPrnRow().effective));rejected('geometric alignment does not repair Author-before-Date raw order',authorBeforeDate);
const fieldAfterDate=buildPrnGeometryDocument();moveAfter(fieldAfterDate,find(fieldAfterDate,syntheticPrnRow().effective),find(fieldAfterDate,syntheticPrnRow().administered));rejected('a Schedule field cannot resume after its raw cell left for Date',fieldAfterDate);
const resumedWord=splitPrnText(buildPrnGeometryDocument(),syntheticPrnRow().schedule,['Lora','zepam 0.5 mg every 6 hours as needed']);moveAfter(resumedWord,find(resumedWord,'zepam 0.5 mg every 6 hours as needed'),find(resumedWord,'Test User'));rejected('a geometrically reconstructable medication word cannot borrow a fragment from after Author',resumedWord);
const futureAuthor=buildPrnContinuationDocument({samePage:true});const laterAuthor=futureAuthor.pages[0].textItems.find(item=>item.x===645&&item.y===240);moveAfter(futureAuthor,laterAuthor,find(futureAuthor,syntheticPrnRow().administered));rejected('a later order Author cell cannot enter an earlier raw order block',futureAuthor);
const backwardsRows=buildPrnGeometryDocument({rowsPerPage:2}),backwardsPage=backwardsRows.pages[0];backwardsPage.textItems=[...backwardsPage.textItems.filter(item=>item.y<150),...backwardsPage.textItems.filter(item=>item.y>=240),...backwardsPage.textItems.filter(item=>item.y>=150&&item.y<240)];rejected('physically reversed order blocks are not silently sorted into a supported serialization',backwardsRows);
assert.deepEqual(negativeFailures,[],'Every negative case must reject atomically.');
console.log(JSON.stringify({passed:true,fixtureOrigin:'authored Test-only source and independent geometry',positiveGroups,negativeGroups}));
