import assert from 'node:assert/strict';
import {test} from 'node:test';
import {File} from 'node:buffer';
import {readFileSync} from 'node:fs';
import {createStore,mergeReports,residentKey} from '../src/model.mjs';
import {importReports as readReports,normalizePrnDocument,normalizePrnText} from '../src/imports.mjs';
import {
  addPrnText,buildLegacyAppPrnGeometryDocument,buildPrnBlankNumberSlotDocument,buildPrnGeometryDocument,
  buildPrnContinuationDocument,buildPrnEarlierAdministrationLaterFieldDocument,
  buildPrnLoneLaterAdministrationDocument,buildPrnLongSharedOrderDocument,
  buildPrnStatusColumnDocument,buildPrnTerminalMedicationDocument,changePrnText,LEGACY_APP_PRN_LINES,
  legacyAppPrnPdfBytes,prnGeometryPdfBytes,refreshPrnDocument,
} from './helpers/prn-fixtures-v14.mjs';

// Preserve the exact authored engine fixture without requiring its compiled
// test workspace. Only its PDF byte builder import points to the existing app copy.
const preferredFixture=new URL('../engine-source/snapshot/packages/report-engine/test/synthetic-prn-v14.mjs',import.meta.url);
const localFixture=readFileSync(new URL('./helpers/prn-fixtures-v14.mjs',import.meta.url),'utf8');
const appBuilderImport="import {textPdfBytes} from './import-fixtures.mjs';";
assert.equal(localFixture.split(appBuilderImport).length,2);
assert.equal(localFixture.replace(appBuilderImport,"import {textPdfBytes} from './synthetic-behavior-v1.mjs';"),readFileSync(preferredFixture,'utf8'));
const pdfBuilderTail=text=>text.slice(text.indexOf('export function textPdfBytes(lines)')).replace(/\r\n/g,'\n');
assert.equal(pdfBuilderTail(readFileSync(new URL('./helpers/import-fixtures.mjs',import.meta.url),'utf8')),pdfBuilderTail(readFileSync(new URL('../engine-source/snapshot/packages/report-engine/test/synthetic-behavior-v1.mjs',import.meta.url),'utf8')));

// Authored public Test fixtures come from the complete matching preferred source.
// These tests exercise the shipped app adapter and its actual PDF file pipeline.
const PCC_FACILITY={id:'pcc:TEST-CODE-01',name:'Test Facility 01',sourceId:'TEST-CODE-01',sourceIdentifiers:{code:'TEST-CODE-01'}};
const PCC_RESIDENT=residentKey(PCC_FACILITY.id,'00TEST-001.A');
const PCC_MED_REF='PRN-MED-00TEST-001.A-4404ea78';
const PCC_ROW={
  key:`${PCC_RESIDENT}|med.prn_followup|2027-03-02T10:15|${PCC_MED_REF}`,
  residentKey:PCC_RESIDENT,date:'2027-03-02',time:'10:15',medRef:PCC_MED_REF,
  drugName:'Lorazepam',medicationKey:'lorazepam',psychotropicClass:'antianxiety',outcome:'Effective',
};
const pdfFile=(bytes,name='Test PRN Medication Audit.pdf')=>new File([bytes],name,{type:'application/pdf'});
const documentFile=(document,name)=>pdfFile(prnGeometryPdfBytes(document),name);
const removeText=(document,text,pageNumber=1)=>{
  const page=document.pages.find(item=>item.pageNumber===pageNumber);
  page.textItems=page.textItems.filter(item=>item.text!==text);
  return refreshPrnDocument(document);
};
const freeze=value=>{
  if(value&&typeof value==='object'&&!Object.isFrozen(value)){
    Object.values(value).forEach(freeze);Object.freeze(value);
  }
  return value;
};
const importReason=pattern=>error=>{
  assert.equal(typeof error.detail,'string');assert.match(error.detail,pattern);
  assert.match(error.message,/PRN Medication Audit|different building/);return true;
};
function assertExcluded(value){
  const serialized=JSON.stringify(value);
  for(const text of ['Test User','every 6 hours','SYNTHETIC_NOTE_DO_NOT_IMPORT','AUTHORED_UNEXPORTED_DETAIL'])assert.ok(!serialized.includes(text),text);
}

test('PCC PRN geometry maps exact printed identity, coverage and canonical medication fields into the app',()=>{
  const actual=normalizePrnDocument(buildPrnBlankNumberSlotDocument());
  assert.deepEqual(actual.facility,PCC_FACILITY);
  assert.deepEqual(actual.coverage,{prn:[{from:'2027-03-01',to:'2027-03-05'}]});
  assert.deepEqual(actual.residents,[{key:PCC_RESIDENT,pccId:'00TEST-001.A',name:'Test, Resident 001'}]);
  assert.deepEqual(actual.prn,[PCC_ROW]);assertExcluded(actual);
  const controlDetail=normalizePrnDocument(buildPrnTerminalMedicationDocument({detail:'Zolpidem 99 mg as needed'}));
  assert.deepEqual(controlDetail,actual,'Terminal Medication detail cannot replace the complete printed Schedule order.');
  assert.ok(!JSON.stringify(controlDetail).includes('Zolpidem 99 mg as needed'));
  assert.deepEqual(normalizePrnDocument(buildPrnStatusColumnDocument({detail:'Discontinued'})),actual,'Source Status detail cannot pause an order or change its PRN outcome.');
  const opaque=normalizePrnDocument(buildPrnGeometryDocument({rowsPerPage:3}));
  assert.deepEqual(opaque.residents.map(row=>row.pccId),['00TEST-001.A','00test-001.a','000003']);
  assert.equal(new Set(opaque.residents.map(row=>row.key)).size,3,'Source key case, leading zeros and punctuation remain significant.');
});

test('the exact delivered labelled legacy PRN fixture preserves the old app canonical contract',()=>{
  const actual=normalizePrnDocument(buildLegacyAppPrnGeometryDocument());
  assert.deepEqual(actual,normalizePrnText(LEGACY_APP_PRN_LINES.join('\n')));
  assert.deepEqual(actual.facility,{id:'pcc:COMMONS',name:'Lodestone Commons',sourceId:'COMMONS',sourceIdentifiers:{number:'COMMONS'}});
  assert.deepEqual(actual.coverage,{prn:[{from:'2026-01-02',to:'2026-01-04'}]});
  assert.deepEqual(actual.prn.map(({drugName,psychotropicClass,outcome,date,time})=>({drugName,psychotropicClass,outcome,date,time})),[
    {drugName:'Lorazepam',psychotropicClass:'antianxiety',outcome:'Effective',date:'2026-01-03',time:'12:10'},
  ]);
  assertExcluded(actual);
});

test('actual PRN PDFs preserve a known building ID and reject foreign printed names or codes',async()=>{
  const original=freeze(createStore({facility:{id:'TEST-EXISTING-FILE',name:'  TEST   FACILITY 01 ',sourceId:'TEST-CODE-01'}}));
  const before=JSON.stringify(original);
  const accepted=await readReports(original,{prn:[documentFile(buildPrnBlankNumberSlotDocument())]});
  assert.deepEqual(accepted.facility,{id:'TEST-EXISTING-FILE',name:'Test Facility 01',sourceId:'TEST-CODE-01',sourceIdentifiers:{code:'TEST-CODE-01'}});
  assert.equal(accepted.prn[0].residentKey,residentKey('TEST-EXISTING-FILE','00TEST-001.A'));
  for(const [name,from,to]of [
    ['Test foreign name.pdf','Test Facility 01','Test Facility 02'],
    ['Test foreign code.pdf','Facility Code: TEST-CODE-01','Facility Code: TEST-CODE-02'],
  ]){
    const document=buildPrnGeometryDocument();changePrnText(document,from,to);
    await assert.rejects(readReports(original,{prn:[documentFile(document,name)]}),importReason(/different building/));
    assert.equal(JSON.stringify(original),before);
  }
  assert.equal(JSON.stringify(original),before);
});

test('invalid PRN headers, coverage and partial documents reject atomically through actual PDF reads',async t=>{
  const cases=[
    ['missing facility',()=>removeText(buildPrnGeometryDocument(),'Test Facility 01')],
    ['missing report interval',()=>removeText(buildPrnGeometryDocument(),'03/01/2027 - 03/05/2027')],
    ['ending-date partial-day interval',()=>changePrnText(buildPrnGeometryDocument(),'03/01/2027 - 03/05/2027','03/01/2027 - 03/05/2027 14:00')],
    ['administration outside printed coverage',()=>changePrnText(buildPrnGeometryDocument(),'03/02/2027 10:15','03/07/2027 10:15')],
    ['foreign second-page header',()=>changePrnText(buildPrnGeometryDocument({pageCount:2}),'Test Facility 01','Test Facility 02',{pageNumber:2})],
    ['unknown table column',()=>{const document=buildPrnGeometryDocument();addPrnText(document.pages[0],'Unrecognized Test Column',840,118);return refreshPrnDocument(document);}],
    ['blank trailing physical page',()=>{const document=buildPrnGeometryDocument({pageCount:2});document.pages[1].textItems=[];return refreshPrnDocument(document);}],
    ['incomplete later-page order',()=>removeText(buildPrnGeometryDocument({pageCount:2}),'Effective Start Date: 02/20/2027 08:00',2)],
  ];
  for(const [name,build]of cases)await t.test(name,async()=>{
    const original=freeze(createStore()),before=JSON.stringify(original),document=build();
    assert.throws(()=>normalizePrnDocument(document),/PRN Medication Audit template could not be resolved/);
    await assert.rejects(readReports(original,{prn:[documentFile(document,'Test invalid PRN.pdf')]}),importReason(/PRN Medication Audit template could not be resolved/));
    assert.equal(JSON.stringify(original),before,'No rows, residents or coverage escape a failed document.');
  });
});

test('the actual app PDF file pipeline accepts PCC and exact legacy layouts without raw source details',async()=>{
  for(const [document,bytes]of [
    [buildPrnBlankNumberSlotDocument(),prnGeometryPdfBytes(buildPrnBlankNumberSlotDocument())],
    [buildPrnTerminalMedicationDocument(),prnGeometryPdfBytes(buildPrnTerminalMedicationDocument())],
    [buildLegacyAppPrnGeometryDocument(),legacyAppPrnPdfBytes()],
  ]){
    const original=freeze(createStore()),before=JSON.stringify(original),expected=mergeReports(original,normalizePrnDocument(document));
    const actual=await readReports(original,{prn:[pdfFile(bytes)]});
    assert.deepEqual(actual,expected);assertExcluded(actual);
    assert.equal(JSON.stringify(original),before);
    assert.deepEqual(await readReports(actual,{prn:[pdfFile(bytes)]}),actual,'The geometry path retains stable administration keys on reimport.');
  }
});

test('a rejected later PRN file rolls back earlier selected files without mutating the original building store',async()=>{
  const original=freeze(mergeReports(createStore(),normalizePrnDocument(buildPrnGeometryDocument()))),before=JSON.stringify(original);
  const laterDose=changePrnText(buildPrnGeometryDocument(),'03/02/2027 10:15','03/03/2027 11:15');
  const invalid=removeText(buildPrnGeometryDocument(),'03/01/2027 - 03/05/2027'),progress=[];
  await assert.rejects(readReports(original,{prn:[documentFile(laterDose,'Test valid later dose.pdf'),documentFile(invalid,'Test incomplete later report.pdf')]},{onProgress:message=>progress.push(message)}),importReason(/PRN Medication Audit template could not be resolved/));
  assert.deepEqual(progress,['Reading report 1 of 2','Reading report 2 of 2'],'A complete first file was processed before the later failure.');
  assert.equal(JSON.stringify(original),before);assert.deepEqual(original.prn,[PCC_ROW]);
  const retried=await readReports(original,{prn:[documentFile(laterDose)]});
  assert.equal(retried.prn.length,2);assert.deepEqual(retried.prn.map(row=>[row.date,row.time]),[['2027-03-02','10:15'],['2027-03-03','11:15']]);
  assert.equal(JSON.stringify(original),before);
});

test('actual PRN PDFs reject borrowed order fields while preserving complete distinct and shared orders',async t=>{
  for(const [name,build]of [
    ['lone later administration',buildPrnLoneLaterAdministrationDocument],
    ['later unadministered order',buildPrnEarlierAdministrationLaterFieldDocument],
  ])for(const gap of [90,18,4])await t.test(`${name}, ${gap} point gap`,async()=>{
    const original=freeze(mergeReports(createStore(),normalizePrnDocument(buildPrnGeometryDocument())));
    const before=JSON.stringify(original),document=build({gap});
    assert.throws(()=>normalizePrnDocument(document),/PRN Medication Audit template could not be resolved/);
    await assert.rejects(readReports(original,{prn:[documentFile(document,'Test incomplete order.pdf')]}),importReason(/PRN Medication Audit template could not be resolved/));
    assert.equal(JSON.stringify(original),before,'An incomplete order cannot add residents, administrations or coverage.');
  });
  const distinct=await readReports(createStore(),{prn:[documentFile(buildPrnContinuationDocument({samePage:true}))]});
  assert.deepEqual(distinct.prn.map(row=>row.drugName),['Lorazepam','Zolpidem']);
  assert.equal(new Set(distinct.prn.map(row=>row.medRef)).size,2);
  const shared=await readReports(createStore(),{prn:[documentFile(buildPrnLongSharedOrderDocument())]});
  assert.deepEqual(shared.prn.map(row=>row.drugName),['Lorazepam','Lorazepam']);
  assert.equal(new Set(shared.prn.map(row=>row.medRef)).size,1);
  assert.deepEqual(shared.prn.map(row=>[row.date,row.time]),[['2027-03-02','10:15'],['2027-03-04','21:05']]);
});
