// SPDX-License-Identifier: AGPL-3.0-or-later
// Authored Test data only. These builders reuse the delivered engine 0.1.20
// synthetic PDF tools through their existing governed app fixture copies.
// No original PCC report, private resident or clinical source file is read.
import {createHash} from 'node:crypto';
import {readFileSync,writeFileSync} from 'node:fs';
import {fileURLToPath,pathToFileURL} from 'node:url';
import {createSample} from '../src/sample.mjs';
import {SAMPLE_ALERT_XLSX_BASE64} from '../src/sample-alert-template.mjs';
import {BEHAVIOR_COLUMN_LABELS,INTERVENTION_COLUMN_LABELS} from '../vendor/report-engine/dist/index.js';
import {behaviorPdfBytes,buildGeometryDocument} from '../test/helpers/import-fixtures.mjs';
import {buildPrnGeometryDocument,prnGeometryPdfBytes,addPrnText,refreshPrnDocument} from '../test/helpers/prn-fixtures-v14.mjs';

const mdY=date=>`${date.slice(5,7)}/${date.slice(8,10)}/${date.slice(0,4)}`;
const sha=bytes=>createHash('sha256').update(bytes).digest('hex');
const identity=(store,key)=>store.residents[key].pccId;
export const SAMPLE_REPORT_DIFFERENCES=Object.freeze([
 'PCC reports do not encode nurse-entered long-stay marks, completed reviews, review drafts or manual Started/GDR/extension marks. Imports leave those features unmarked; Try sample data intentionally includes authored examples.',
 'One current Order Listing is dated November 14, 2026. It contains every current order but cannot encode the sample\'s October 2 snapshot, earlier Sertraline 50 mg order or resident first-listing history.',
 'Internal resident/observation keys and source provenance are derived on import. The stored core comparison uses printed PCC resident identifiers and source facts, with documented times at the report\'s minute precision.',
 'To match existing PCC columns, the authored sample changes Provide Comfort to Provide Comfort(massage, reposition, heat/cold); Redirect and Reapproach to Redirect; Provide Calm Environment to Provide Calm Environment (low lighting, quiet); and Remove from Situation to Remove from Situation/Ensure Resident Safety. Dates, behavior selections and outcomes are unchanged.',
 'The authored Buspirone and Risperidone directions use twice per day instead of twice daily, preserving their two-dose meaning while matching the existing parser\'s canonical frequency. No engine medication or clinical mapping changes.',
 'The Alert Audit demo uses the provided authored layout and source notes/times, with Lodestone Commons identifiers and Test User actors. Alert descriptions containing social work (any case) default to Social work; other descriptions default to Nursing. A role saved in this app\'s Settings takes precedence.',
]);
export function currentSampleOrders(store){
 const through=store.coverage.orders.map(range=>range.to).sort().at(-1);
 return store.orders.filter(row=>(row.seenOn??[row.snapshotDate]).includes(through));
}

function text(page,text,x,y,rotation=0){
 const index=page.textItems.length;
 page.textItems.push({id:`sample-p${page.pageNumber}-text-${index}`,pageNumber:page.pageNumber,text,x,y,
  width:text.length*4,height:8,transform:[1,0,0,1,x,y],rotation});
}
export function sampleBehaviorDocument(store=createSample()){
 const template=buildGeometryDocument().pages[0],pages=[];
 const coverage=store.coverage.behaviors[0];
 for(const resident of Object.values(store.residents).sort((a,b)=>a.pccId.localeCompare(b.pccId))){
  const rows=store.behaviors.filter(row=>row.residentKey===resident.key).slice().sort((a,b)=>a.date.localeCompare(b.date)||a.time.localeCompare(b.time)||a.key.localeCompare(b.key));
  for(let offset=0;offset<rows.length;offset+=4){
   const pageNumber=pages.length+1;
   const page={pageNumber,width:792,height:612,rotation:90,textItems:[],
    segments:template.segments.filter(line=>line.x1===line.x2||line.y1<300).map(line=>({...line,pageNumber})),images:[]};
   for(const item of template.textItems.filter(item=>item.y<=250)){
    let value=item.text;
    if(value==='Jan 5, 2026 11:00 AM')value='Nov 14, 2026 11:00 AM';
    if(value.startsWith('Date Range:'))value=`Date Range: ${mdY(coverage.from)} - ${mdY(coverage.to)}`;
    if(value.startsWith('Facility #:'))value='Facility #: LODESTONE-COMMONS';
    if(value==='Test, Resident 01 (1001)')value=`${resident.name} (${resident.pccId})`;
    if(value==='Location: North')value=`Location: ${resident.unit}`;
    if(value==='101-A')value=resident.room;
    text(page,value,item.x,item.y,item.rotation);
   }
   text(page,'User: Test User',20,16);
   text(page,'Facility Code: LODESTONE-COMMONS',420,16);
   for(const [index,row]of rows.slice(offset,offset+4).entries()){
    const top=300+index*40,bottom=top+36,center=(top+bottom)/2;
    for(const y of[top,bottom])page.segments.push({pageNumber,x1:20,y1:y,x2:730,y2:y,lineWidth:.5,stroked:true});
    text(page,`${mdY(row.date)} ${row.time}`,25,top+15);
    text(page,`${mdY(row.documentedAt.slice(0,10))} ${row.documentedAt.slice(11,16)}`,55,top+15);
    text(page,row.documentedBy,85,top+15);
    for(const label of row.behaviors){
     const column=BEHAVIOR_COLUMN_LABELS.indexOf(label);if(column<0)throw new Error('Sample behavior is not an existing PCC column: '+label);
     const x=115+column*10;page.images.push({x:x-4,y:center-4,width:8,height:8});
    }
    for(const attempt of row.interventions){
     const column=INTERVENTION_COLUMN_LABELS.indexOf(attempt.name);if(column<0)throw new Error('Sample intervention is not an existing PCC column: '+attempt.name);
     const x=605+column*10;page.images.push({x:x-4,y:center-4,width:8,height:8});
     if(attempt.outcome)text(page,attempt.outcome==='Better'?'Better (improved)':attempt.outcome==='Same'?'Same (unchanged)':attempt.outcome,x,bottom-8,-90);
    }
   }
   page.segments.forEach((line,index)=>Object.assign(line,{id:`sample-p${pageNumber}-segment-${index}`,opIndex:index,pathIndex:index}));
   pages.push(page);
  }
 }
 return{fileName:'Test Behavior Monitoring and Interventions.pdf',pageCount:pages.length,
  pages,text:pages.flatMap(page=>page.textItems.map(item=>item.text)).join('\n')};
}

export function sampleOrdersCsv(store=createSample()){
 const cell=value=>'"'+String(value??'').replaceAll('"','""')+'"';
 const metadata=['Order Listing Report','Facility: Lodestone Commons','Facility #: LODESTONE-COMMONS','Facility Code: LODESTONE-COMMONS','Run Date: 11/14/2026'];
 const rows=[['Resident Name','Resident Number','Order Summary','Order Category','Order Status','Order Date','Revision Date']];
 for(const order of currentSampleOrders(store).slice().sort((a,b)=>identity(store,a.residentKey).localeCompare(identity(store,b.residentKey))||a.drugName.localeCompare(b.drugName)))
  rows.push([store.residents[order.residentKey].name,identity(store,order.residentKey),order.orderText,'Pharmacy',order.status,mdY(order.orderDate),mdY(order.revisionDate)]);
 return new TextEncoder().encode([...metadata,...rows.map(row=>row.map(cell).join(','))].join('\r\n')+'\r\n');
}

export function samplePrnDocument(store=createSample()){
 const rows=store.prn.slice().sort((a,b)=>identity(store,a.residentKey).localeCompare(identity(store,b.residentKey))||a.date.localeCompare(b.date)||a.time.localeCompare(b.time));
 const document=buildPrnGeometryDocument({pageCount:Math.ceil(rows.length/5),rowsPerPage:1});
 const current=currentSampleOrders(store);
 document.pages.forEach((page,index)=>{
  page.textItems=page.textItems.filter(item=>item.y<140);
  for(const item of page.textItems){
   if(item.text==='Test Facility 01')item.text='Lodestone Commons';
   if(item.text==='Facility Code: TEST-CODE-01')item.text='Facility Code: LODESTONE-COMMONS';
   if(item.text==='03/01/2027 - 03/05/2027')item.text='08/29/2026 - 11/14/2026';
  }
  addPrnText(page,'Facility #: LODESTONE-COMMONS',500,24);
  for(const [slot,dose]of rows.slice(index*5,index*5+5).entries()){
   const top=150+slot*90,order=current.find(order=>order.residentKey===dose.residentKey&&order.drugName===dose.drugName);
   addPrnText(page,`${store.residents[dose.residentKey].name} (${identity(store,dose.residentKey)})`,24,top);
   addPrnText(page,order?.orderText??'Acetaminophen 650 mg every 6 hours as needed',235,top);
   addPrnText(page,`Effective Start Date: ${mdY(order?.orderDate??'2026-11-01')} 08:00`,235,top+18);
   addPrnText(page,`${mdY(dose.date)} ${dose.time}`,500,top);
   addPrnText(page,'Test User',645,top);addPrnText(page,dose.outcome,765,top);
  }
 });
 document.fileName='Test PRN Medication Audit.pdf';return refreshPrnDocument(document);
}

export function generateSampleReportAssets(){
 const store=createSample();
 const sources=[['behaviors','Test Behavior Monitoring and Interventions.pdf','application/pdf',behaviorPdfBytes(sampleBehaviorDocument(store))],
  ['orders','Test Order Listing.csv','text/csv',sampleOrdersCsv(store)],
  ['prn','Test PRN Medication Audit.pdf','application/pdf',prnGeometryPdfBytes(samplePrnDocument(store))],
  ['alerts','Test Alert Audit.xlsx','application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',Buffer.from(SAMPLE_ALERT_XLSX_BASE64,'base64')]];
 return sources.map(([id,name,mime,bytes])=>({id,name,mime,base64:Buffer.from(bytes).toString('base64'),sha256:sha(bytes),bytes:bytes.length}));
}
export function sampleAssetsModule(assets=generateSampleReportAssets()){
 return '// SPDX-License-Identifier: AGPL-3.0-or-later\n// Authored Test reports only. Reproduce with node scripts/generate-sample-assets.mjs --write.\n'+
  'export const SAMPLE_REPORT_ASSETS=Object.freeze('+JSON.stringify(assets,null,2)+');\n'+
  'export const SAMPLE_REPORT_DIFFERENCES=Object.freeze('+JSON.stringify(SAMPLE_REPORT_DIFFERENCES,null,2)+');\n'+
  'export const SAMPLE_REPORT_EXPECTED_SUMMARY=Object.freeze('+readFileSync(new URL('../test/fixtures/sample-reports-127.json',import.meta.url),'utf8').trim()+');\n';
}
if(process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href){
 const target=new URL('../src/sample-assets.mjs',import.meta.url),body=sampleAssetsModule();
 if(process.argv.includes('--write'))writeFileSync(target,body);
 else if(process.argv.includes('--check')){if(readFileSync(target,'utf8')!==body)throw new Error('Embedded sample assets are not reproducible');}
 else throw new Error('Choose --write or --check');
 console.log(JSON.stringify({passed:true,generatedFromAuthoredSampleOnly:true,path:fileURLToPath(target),assets:generateSampleReportAssets().map(({base64,...asset})=>asset)}));
}
