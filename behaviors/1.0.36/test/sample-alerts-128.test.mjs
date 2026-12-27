import test from 'node:test';
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {createSample} from '../src/sample.mjs';
import {validateStore,followUpForEntries,createStore} from '../src/model.mjs';
import {spreadsheetAlerts,normalizeAlertsSheets,inspectReports,importReportIntake} from '../src/imports.mjs';
import {sampleReportCoreFacts} from '../scripts/sample-report-core.mjs';
import {generateSampleReportAssets} from '../scripts/generate-sample-assets.mjs';
import {SAMPLE_ALERT_XLSX_BASE64} from '../src/sample-alert-template.mjs';

test('the expanded alert sample preserves every accepted .27 report source fact',()=>{
 const sample=validateStore(createSample());
 assert.equal(sample.version,2);
 const digest=createHash('sha256').update(JSON.stringify(sampleReportCoreFacts(sample))).digest('hex');
 assert.equal(digest,'7b98234a995dd4f6efaefdf6909d17884bc27bb180bf16266cb923b352463152');
 assert.equal(sample.alerts.length,11);
 assert.deepEqual(sample.coverage.alerts,[{from:'2026-11-08',to:'2026-11-14'}]);
 assert.equal(sample.alerts.flatMap(row=>row.actions).filter(action=>action.code==='PN').length,7);
 for(const alert of sample.alerts)for(const field of ['createdBy','actionedBy','clearedBy'])assert.ok(!alert[field]||alert[field]==='Test User');
});

test('the supplied alert episodes demonstrate done, cleared without note, uncleared and no alert',()=>{
 const sample=createSample(),resident=Object.values(sample.residents).find(row=>row.pccId==='TESTRES02');
 const facts=date=>followUpForEntries(sample,sample.behaviors.filter(row=>row.residentKey===resident.key&&row.date===date));
 for(const date of ['2026-11-09','2026-11-13']){
  const result=facts(date);assert.equal(result.nursing.status,'done');assert.equal(result.socialWork.status,'done');assert.equal(result.hasGap,false);
 }
 assert.equal(facts('2026-11-14').nursing.status,'no-note');assert.equal(facts('2026-11-14').nursing.notes.length,1);assert.equal(facts('2026-11-14').socialWork.status,'done');assert.equal(facts('2026-11-14').hasGap,true);
 assert.equal(facts('2026-11-11').socialWork.status,'no-note');
 assert.equal(facts('2026-11-08').nursing.status,'no-note');
 assert.equal(facts('2026-11-08').socialWork.status,'not-cleared');
 const other=Object.values(sample.residents).find(row=>row.pccId==='TESTRES03');
 const missing=followUpForEntries(sample,sample.behaviors.filter(row=>row.residentKey===other.key&&row.date==='2026-11-13'));
 assert.ok(missing.gaps.some(gap=>gap.status==='no-alert'||gap.type==='no-alert'||gap.label==='No alert'));
});

test('the fourth embedded report reproduces the normal sample alert parser and keeps old report bytes exact',()=>{
 const assets=generateSampleReportAssets();assert.equal(assets.length,4);
 const accepted={behaviors:'39f049210a0ddde1d93325cdb6b021c17c6ea144619d7331dfee4d9666d86e37',
 orders:'45d825b3b0717728e001a9637c6d2eae566ee06850ae5cf4061159872fc9fb2e',
 prn:'54118bdd1da9236873178e749989c442b41f5f26004418db82b44b5f74a27471'};
 for(const asset of assets.slice(0,3))assert.equal(asset.sha256,accepted[asset.id]);
 const alert=assets.find(row=>row.id==='alerts');assert.equal(alert.name,'Test Alert Audit.xlsx');
 assert.equal(alert.base64,SAMPLE_ALERT_XLSX_BASE64);
 const sample=createSample(),batch=normalizeAlertsSheets(spreadsheetAlerts(Buffer.from(alert.base64,'base64')),sample.facility);
 assert.deepEqual(batch.alerts,sample.alerts);
});

test('ordinary Alert Audit chooser intake keeps default roles implicit and ignores the meal row',async()=>{
 const bytes=Buffer.from(SAMPLE_ALERT_XLSX_BASE64,'base64');
 const file={name:'Test Alert Audit.xlsx',size:bytes.length,arrayBuffer:async()=>bytes.buffer.slice(bytes.byteOffset,bytes.byteOffset+bytes.byteLength)};
 const initial=createStore(),intake=await inspectReports(initial,[file]);
 assert.equal(intake.reports[0].family,'alerts');assert.equal(intake.reports[0].problem,undefined);
 const added=await importReportIntake(initial,intake);
 assert.equal(added.added,1);assert.equal(added.store.alerts.length,11);assert.equal(Object.keys(added.store.residents).length,1);
 assert.deepEqual(added.store.settings.alertRoles,{});
});
