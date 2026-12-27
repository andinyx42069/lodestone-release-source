import test from 'node:test';
import assert from 'node:assert/strict';
import {read,write,utils,CFB} from '../vendor/xlsx.mjs';
import {File} from 'node:buffer';
import {spreadsheetAlerts,spreadsheetOrders,normalizeAlertsSheets,inspectReports,importReportIntake,importReports,bindIntakeBatch} from '../src/imports.mjs';
import {createStore,residentKey,followUpForEntries} from '../src/model.mjs';
import {parseBuildingFile} from '../src/persistence.mjs';
import {intakeRows} from '../src/report-intake.mjs';
import {alertSheets,alertFile,alertWorkbook,alertHeaders} from './helpers/alerts-128.mjs';
import {ordersCsv} from './helpers/intake-fixtures-115.mjs';

test('Alert Audit content recognition goes through normal intake with full source fields and coverage',async()=>{
 const store=createStore(),intake=await inspectReports(store,[alertFile()]);assert.equal(intake.reports[0].family,'alerts');assert.equal(intake.reports[0].problem,undefined);
 assert.deepEqual(intakeRows(intake.reports).map(row=>({name:row.name,summary:row.summary})),[{name:'Alert Audit',summary:'1 file · Nov 1 to Nov 14'}]);
 const result=await importReportIntake(store,intake);assert.equal(result.added,1);assert.equal(result.store.alerts.length,1);assert.equal(Object.keys(result.store.residents).length,1);
 const row=result.store.alerts[0];assert.equal(row.date,'2026-11-14');assert.equal(row.time,'09:00');assert.equal(row.createdAt,'2026-11-14T09:01:12');assert.equal(row.floor,'Main');assert.equal(row.unit,'Unit 1');assert.equal(row.category,'Complex');assert.equal(row.createdBy,'Test User');assert.equal(row.actionedBy,'Test User');assert.equal(row.actions[0].text,'Test note with whitespace.');
 assert.deepEqual(row.responsePickList,['Hitting Others','Threatening Others']);assert.equal(result.store.residents[row.residentKey].pccId,'TESTRES02');assert.deepEqual(result.store.coverage.alerts,[{from:'2026-11-01',to:'2026-11-14'}]);assert.equal(store.alerts.length,0);
});

test('missing or swapped Alert Audit headers produce the exact skippable intake message',async()=>{
 for(const change of ['missing','swapped']){const sheets=alertSheets();if(change==='missing')sheets.Data[0].pop();else [sheets.Data[0][4],sheets.Data[0][5]]=[sheets.Data[0][5],sheets.Data[0][4]];
  const intake=await inspectReports(createStore(),[alertFile(sheets)]);assert.equal(intake.reports[0].family,'alerts');assert.equal(intake.reports[0].problem.message,'Not the full report. Run it again in Excel.');assert.equal((await importReportIntake(createStore(),intake)).added,0);
 }
});

test('Alert Audit coverage comes only from Filters and invalid ranges keep the existing missing-date problem',async()=>{
 for(const bad of ['', 'Date range : 2026-11-14 to 2026-11-01']){const sheets=alertSheets();sheets['Report Details'].at(-1)[1]=bad;const intake=await inspectReports(createStore(),[alertFile(sheets)]);assert.equal(intake.reports[0].problem.message,'The report dates are missing or conflicting. Export the complete report with its dated header.');}
});

test('building mismatch rejects atomically using the existing message',async()=>{
 const store=createStore({facility:{id:'pcc:LODESTONE-COMMONS',name:'Lodestone Commons',sourceId:'LODESTONE-COMMONS',sourceIdentifiers:{number:'LODESTONE-COMMONS',code:'LODESTONE-COMMONS'}}});const before=JSON.stringify(store),sheets=alertSheets();sheets['Report Details'][1][1]='Test Building 02';
 const intake=await inspectReports(store,[alertFile(sheets)]);assert.match(intake.reports[0].problem.message,/belongs to a different building/);assert.equal((await importReportIntake(store,intake)).added,0);assert.equal(JSON.stringify(store),before);
});

test('a rerun replaces exact alert identity and a newly charted PN changes follow-up to Done',async()=>{
 const older=alertSheets();older.Data[1][10]='';older.Data[1][11]='';older.Data[1][12]='';
 let store=await importReports(createStore(),{alerts:[alertFile(older)]});const key=store.alerts[0].residentKey;
 const entry={key:'Test behavior',residentKey:key,date:'2026-11-14',time:'09:00',behaviors:['Hitting Others'],interventions:[]};
 assert.equal(followUpForEntries(store,[entry]).nursing.status,'no-note');
 store=await importReports(store,{alerts:[alertFile()]});assert.equal(store.alerts.length,1);assert.equal(followUpForEntries(store,[entry]).nursing.status,'done');
 const round=parseBuildingFile(JSON.stringify(store));assert.deepEqual(round.alerts,store.alerts);
});

test('content recognition ignores filenames and nonbehavior-only exports add no alerts or coverage',async()=>{
 const sheets=alertSheets();sheets.Data=[alertHeaders,sheets.Data[2]];const original=alertFile(sheets),file=new File([await original.arrayBuffer()],'Test unrelated name.xlsx');
 const store=createStore(),before=JSON.stringify(store),intake=await inspectReports(store,[file]);assert.equal(intake.reports[0].family,'alerts');assert.equal(intake.reports[0].batch.noBehaviorAlerts,true);const result=await importReportIntake(store,intake);assert.equal(result.added,0);assert.equal(result.store,store);assert.equal(JSON.stringify(store),before);assert.deepEqual(result.store.alerts,[]);assert.deepEqual(result.store.residents,{});assert.deepEqual(result.store.coverage.alerts,[]);
});

test('legacy building rebind updates alert and resident keys together',()=>{
 const batch=normalizeAlertsSheets(alertSheets()),legacy={id:'LEGACY-TEST',name:'Lodestone Commons',sourceId:'LODESTONE-COMMONS'};
 const rebound=bindIntakeBatch(batch,legacy),row=rebound.alerts[0];assert.equal(row.residentKey,residentKey('LEGACY-TEST','TESTRES02'));assert.equal(row.key,JSON.stringify([row.residentKey,row.effectiveAt,row.description,row.createdAt]));assert.equal(batch.alerts[0].residentKey,residentKey('pcc:LODESTONE-COMMONS','TESTRES02'));
});

test('malformed optional dates fail without dropping only the bad alert or retaining an earlier row',async()=>{
 const sheets=alertSheets();sheets.Data.push([...sheets.Data[1]]);sheets.Data.at(-1)[14]='not a date';const intake=await inspectReports(createStore(),[alertFile(sheets)]);assert.equal(intake.reports[0].problem.code,'ALERT_AUDIT_DATE_INVALID');assert.equal(intake.reports[0].batch,undefined);
});

test('bounded sheet expansion rejects nonempty far-away cells without a huge dense allocation',()=>{
 const bytes=alertWorkbook(),book=read(bytes,{type:'array'});book.Sheets.Data.A100002={t:'s',v:'Test out of bounds'};book.Sheets.Data['!ref']='A1:A100002';const large=new Uint8Array(write(book,{type:'array',bookType:'xlsx'}));assert.throws(()=>spreadsheetAlerts(large),error=>error.code==='ALERT_AUDIT_LIMIT');
});

test('PCC dimension limited to the header does not silently discard actual later alert cells',async()=>{
 const bytes=alertWorkbook(alertSheets(),{truncatedDimension:true}),book=read(bytes,{type:'array'});
 assert.equal(book.Sheets.Data['!ref'],'A1:O1');assert.equal(book.Sheets.Data.A2.v,'Test, Resident 02 (TESTRES02)');
 assert.equal(utils.sheet_to_json(book.Sheets.Data,{header:1}).length,1);
 const sheets=spreadsheetAlerts(bytes);assert.equal(sheets.Data.length,3);assert.equal(normalizeAlertsSheets(sheets).alerts.length,1);
 const intake=await inspectReports(createStore(),[new File([bytes],'Test truncated dimension.xlsx')]);assert.equal(intake.reports[0].problem,undefined);assert.equal((await importReportIntake(createStore(),intake)).store.alerts.length,1);
});

test('unrelated large Report Details cannot block ordinary Order Listing workbook fallback',async()=>{
 const book=utils.book_new(),listing=read(ordersCsv({orderDate:true}),{type:'string',raw:true});utils.book_append_sheet(book,listing.Sheets[listing.SheetNames[0]],'Orders');
 const details=utils.aoa_to_sheet([['Report Name','Order Listing']]);details.A2001={t:'s',v:'Test unrelated metadata'};details['!ref']='A1:B2001';utils.book_append_sheet(book,details,'Report Details');
 const bytes=new Uint8Array(write(book,{type:'array',bookType:'xlsx'}));assert.equal(spreadsheetAlerts(bytes),null);assert.match(spreadsheetOrders(bytes).text,/Lorazepam/);
 const intake=await inspectReports(createStore(),[new File([bytes],'Test Order Listing.xlsx')]);assert.equal(intake.reports[0].family,'orders');assert.equal(intake.reports[0].problem,undefined);assert.equal((await importReportIntake(createStore(),intake)).store.orders.length,1);
});

test('recognized Alert Audit rejects Report Details truncated by the workbook reader limit',()=>{
 const container=CFB.read(alertWorkbook(),{type:'buffer'}),index=container.FullPaths.findIndex(name=>name.endsWith('/xl/worksheets/sheet1.xml')),entry=container.FileIndex[index];
 const xml=new TextDecoder().decode(entry.content);entry.content=new TextEncoder().encode(xml.replace(/<dimension ref="[^"]+"\s*\/>/,'<dimension ref="A1:B100002"/>'));entry.size=entry.content.length;
 const bytes=new Uint8Array(CFB.write(container,{type:'array',fileType:'zip',compression:true}));assert.throws(()=>spreadsheetAlerts(bytes),error=>error.code==='ALERT_AUDIT_LIMIT');
});

test('mixed report-name labels remain a rejected Alert Audit instead of falling through as Orders',async()=>{
 const sheets=alertSheets();sheets['Report Details'].push(['Report Name','Order Listing']);const intake=await inspectReports(createStore(),[alertFile(sheets)]);
 assert.equal(intake.reports[0].family,'alerts');assert.equal(intake.reports[0].problem.code,'ALERT_AUDIT_REPORT_CONFLICT');assert.equal((await importReportIntake(createStore(),intake)).added,0);
});

test('Report Name label spacing uses the same recognition normalization as the engine',async()=>{
 const sheets=alertSheets();sheets['Report Details'][0][0]='Report   Name';const intake=await inspectReports(createStore(),[alertFile(sheets)]);assert.equal(intake.reports[0].family,'alerts');assert.equal(intake.reports[0].problem,undefined);
});
