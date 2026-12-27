// Authored Test residents only. These checks cover 1.0.16 item 6 at intake.
import test from 'node:test';
import assert from 'node:assert/strict';
import {File} from 'node:buffer';
import {inspectReports,importReportIntake,normalizeOrdersText,normalizeOrdersDocument} from '../src/imports.mjs';
import {createStore,mergeReports,psychotropics} from '../src/model.mjs';
import {intakeRows} from '../src/report-intake.mjs';
import {intakeFiles,ordersCsv} from './helpers/intake-fixtures-115.mjs';
import {textPdfBytes} from './helpers/import-fixtures.mjs';
import {buildOrderListingGeometryDocument,orderListingPdfBytes,refreshOrderDocument} from './helpers/orders-fixtures-v15.mjs';
import {utils as workbookUtils,write as writeWorkbook} from '../vendor/xlsx.mjs';

const NO_ACTIVE='No active orders. Run it for Active orders.';
const csvWithRows=(rows,{filter='Active, Discontinued, Completed',date='12/13/2026',orderDate=true}={})=>[
  'Order Listing','Facility: Test Building 116','Facility #: TEST116',`Run Date: ${date}`,`Order Status: ${filter}`,
  'Resident Name,Resident Number,Order Summary,Order Category,Order Status,Revision Date'+(orderDate?',Order Date':''),
  ...rows.map(({n,status,summary='Sertraline 50 mg daily',revision='12/01/2026',started='01/01/2026'})=>`"Test, Resident ${String(n).padStart(2,'0')}",${n},"${summary}",Pharmacy,${status},${revision}`+(orderDate?`,${started}`:'')),
].join('\n');

test('every complete no-Active CSV rejects before any resident, coverage or Orders can enter the store',async()=>{
  for(const status of ['Completed','Discontinued','Struck out','On hold','Pending Confirmation']){
    const file=new File([ordersCsv({status,statusFilter:'Active, Discontinued, Completed',orderDate:true})],`Test no Active ${status}.csv`),store=createStore(),before=JSON.stringify(store),intake=await inspectReports(store,[file]);
    assert.equal(intake.reports[0].family,'orders');assert.equal(intake.reports[0].problem.code,'ORDER_ACTIVE_REQUIRED');assert.equal(intake.reports[0].problem.message,NO_ACTIVE);assert.equal(intake.reports[0].batch,undefined);
    const rows=intakeRows(intake.reports);assert.equal(rows.length,1);assert.equal(rows[0].problem,true);assert.equal(rows[0].summary,NO_ACTIVE);
    const result=await importReportIntake(store,intake);assert.equal(result.added,0);assert.equal(JSON.stringify(result.store),before);assert.equal(JSON.stringify(store),before);
  }
});

test('no-Active rejection applies to PDF text and complete source-owned geometry, independent of filename or status filter',async()=>{
  const textFile=new File([textPdfBytes(ordersCsv({status:'Completed',statusFilter:'Active'}).split('\n'))],'Test Behavior.pdf',{type:'application/pdf'});
  const document=buildOrderListingGeometryDocument({variant:'with-order-date',rowsPerPage:1});
  for(const page of document.pages)for(const item of page.textItems)if(item.x===524&&item.text==='Active')item.text='Completed';
  refreshOrderDocument(document);
  assert.throws(()=>normalizeOrdersDocument(document),error=>error.code==='ORDER_ACTIVE_REQUIRED'&&error.message===NO_ACTIVE);
  const geometryFile=new File([orderListingPdfBytes(document)],'Test PRN.pdf',{type:'application/pdf'});
  const intake=await inspectReports(createStore(),[textFile,geometryFile]);
  for(const report of intake.reports){assert.equal(report.family,'orders');assert.equal(report.problem.code,'ORDER_ACTIVE_REQUIRED');assert.equal(report.problem.message,NO_ACTIVE);}
  assert.equal((await importReportIntake(createStore(),intake)).added,0);
});

test('a no-Active file is skipped while the same selection adds valid Behavior, Orders and PRN files',async()=>{
  const files=intakeFiles(),bad=new File([ordersCsv({status:'Completed',statusFilter:'Active, Completed'})],'Test history.csv'),store=createStore();
  const intake=await inspectReports(store,[bad,files.prn,files.orders,files.behavior]);
  assert.equal(intake.reports.filter(report=>report.problem).length,1);assert.equal(intake.reports[0].problem.message,NO_ACTIVE);
  const result=await importReportIntake(store,intake);assert.equal(result.added,3);assert.equal(result.store.behaviors.length,4);assert.equal(result.store.orders.length,1);assert.equal(result.store.prn.length,1);assert.equal(result.store.orders[0].status,'Active');assert.equal(result.store.orderHistoryCoverage,undefined);
});

test('a no-Active spreadsheet has the same skippable problem and cannot add a current snapshot',async()=>{
  const workbook=workbookUtils.book_new();
  workbookUtils.book_append_sheet(workbook,workbookUtils.aoa_to_sheet([
    ['Order Listing'],['Facility: Test Building 116'],['Facility #: TEST116'],['Run Date: 12/13/2026'],['Order Status: Active, Completed'],
    ['Resident Name','Resident Number','Order Summary','Order Category','Order Status','Revision Date','Order Date'],
    ['Test, Resident 01','1','Sertraline 50 mg daily','Pharmacy','Completed','12/01/2026','01/01/2026'],
  ]),'Test Orders');
  const file=new File([writeWorkbook(workbook,{type:'array',bookType:'xlsx'})],'Test misleading.pdf'),store=createStore(),before=JSON.stringify(store),intake=await inspectReports(store,[file]);
  assert.equal(intake.reports[0].format,'spreadsheet');assert.equal(intake.reports[0].family,'orders');assert.equal(intake.reports[0].problem.code,'ORDER_ACTIVE_REQUIRED');assert.equal(intake.reports[0].problem.message,NO_ACTIVE);
  const result=await importReportIntake(store,intake);assert.equal(result.added,0);assert.equal(JSON.stringify(result.store),before);
});

test('valid Active listings discard all closed rows and their resident membership while retaining held and uncertain current rows',()=>{
  const rows=[{n:1,status:'Active'},...['Completed','Discontinued','Struck out','Inactive','Cancelled','Expired','Void'].map((status,index)=>({n:index+2,status})),{n:9,status:'On hold'},{n:10,status:'Pending Confirmation'}];
  const batch=normalizeOrdersText(csvWithRows(rows));
  assert.deepEqual(batch.orders.map(row=>row.status),['Active','On hold','Pending Confirmation']);assert.deepEqual(batch.residents.map(row=>row.name),['Test, Resident 01','Test, Resident 09','Test, Resident 10']);
  assert.equal(batch.orderHistoryIncluded,undefined);assert.equal(batch.orderSnapshotIncluded,undefined);assert.equal(batch.orderIgnoredOnly,undefined);assert.deepEqual(Object.keys(batch.coverage),['orders']);
  const store=mergeReports(createStore(),batch);assert.equal(store.orderHistoryCoverage,undefined);assert.equal(store.orders.length,3);assert.equal(Object.keys(store.residents).length,3);assert.deepEqual(store.coverage.orders,[{from:'2026-12-13',to:'2026-12-13'}]);
});

test('an Active nonpsychotropic order still qualifies a file without retaining its closed psychotropic history',()=>{
  const batch=normalizeOrdersText(csvWithRows([{n:1,status:'Active',summary:'Acetaminophen 325 mg every 6 hours PRN for pain'},{n:1,status:'Completed',summary:'Sertraline 50 mg daily'}]));
  assert.equal(batch.orders.length,1);assert.equal(batch.orders[0].psychotropicClass,null);assert.equal(psychotropics(mergeReports(createStore(),batch)).rows.length,0);
});

test('kept Order Date drives the PRN 14-day clock and absent Order Date retains revision fallback without any derived GDR start',()=>{
  for(const [orderDate,expectedDate,expectedDays]of [[true,'2026-11-01',43],[false,'2026-12-01',13]]){
    const batch=normalizeOrdersText(csvWithRows([{n:1,status:'Active',summary:'Lorazepam 0.5 mg every 6 hours PRN',started:'11/01/2026'}],{orderDate}));
    assert.equal(batch.orders[0].orderDate,orderDate?'2026-11-01':undefined);
    const row=psychotropics(mergeReports(createStore(),batch)).rows[0];assert.equal(row.prnStarted,expectedDate);assert.equal(row.started,null);assert.equal(row.gdr,null);assert.equal(row.flags.find(flag=>flag.type==='prn14')?.days,expectedDays>14?expectedDays:undefined);
  }
});
