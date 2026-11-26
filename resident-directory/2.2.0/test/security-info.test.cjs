'use strict';
const assert=require('node:assert/strict'),info=require('../src/security-info.js');
let count=0;
const test=(name,fn)=>{fn();count++;console.log('PASS '+name);};
test('screen and IT reports share the complete immutable current disclosure set',()=>{
 const report=info.report('2.0.0',new Date('2026-11-25T12:00:00Z'));
 assert.equal(report.rows,info.rows);assert.equal(report.rows.length,14);assert.equal(new Set(report.rows.map(r=>r.id)).size,14);
 assert(Object.isFrozen(info)&&Object.isFrozen(report)&&Object.isFrozen(report.rows)&&report.rows.every(Object.isFrozen));
 assert.throws(()=>{report.rows[0].detail='Changed disclosure';},TypeError);
});
test('printing later does not advance the actual development check date',()=>{
 const report=info.report('2.0.0',new Date('2027-02-01T12:00:00Z'));
 assert.match(report.printLine,/2027/);assert(report.reviewLine.includes(info.reviewDateLabel));assert.doesNotMatch(report.reviewLine,/2027/);
});
test('print metadata validates app versions and dates',()=>{
 assert.equal(info.report('2.0.0').versionLine,'Jack Directory · version 2.0.0');
 assert.equal(info.report('<img onerror=attack()>').versionLine,'Jack Directory · version unavailable');
 assert.throws(()=>info.report('2.0.0',new Date('invalid')),TypeError);
});
test('disclosures describe tab-only data and CSV without removed saving or shared-file claims',()=>{
 const rows=new Map(info.rows.map(r=>[r.id,r]));
 assert(!rows.has('saving')&&!rows.has('team'));
 assert.match(rows.get('saved').detail,/does not save records/);assert.match(rows.get('saved').detail,/replace the loaded list/);
 assert.match(rows.get('saved').detail,/without an unsaved-changes warning/);assert.match(rows.get('saved').detail,/not encrypted or password-protected/);
 assert.doesNotMatch(JSON.stringify(info),/working.copy|backup|shared.file/i);
 assert.match(rows.get('browser-storage').detail,/does not register a service worker or automatically reopen/);
 assert.match(rows.get('sample').detail,/sample=1/);
});
test('private preview access and optional Census disclosures stay explicit',()=>{
 const rows=new Map(info.rows.map(r=>[r.id,r])),connections=rows.get('connections').detail,county=rows.get('county').detail;
 if(rows.get('hosted-offline').detail.startsWith('This public app')){
  assert.match(rows.get('hosted-offline').detail,/open without an app account/);
  assert.doesNotMatch(rows.get('hosted-offline').detail,/require the owner’s sign-in/);
 }else{
  assert.match(rows.get('hosted-offline').detail,/require the owner’s sign-in/);
  assert.match(rows.get('hosted-offline').detail,/public live app is a separately released version/);
 }
 if(connections.includes('geocoding.geo.census.gov')){
  assert.match(connections,/click Look up with Census/);assert.doesNotMatch(connections,/confirmation window|confirm Look up/);assert.match(connections,/Names, resident IDs, facility names, contacts and report files are not sent/);
  assert.match(connections,/IP address/);assert.match(connections,/No address lookup runs on import, startup or selection alone/);
  assert.match(county,/not a manual confirmation/);assert.match(county,/Only assigned counties/);assert.match(county,/without further confirmation/);
 }else{
  assert.match(connections,/no report, address-lookup or EHR request/);assert.match(county,/No address service is contacted/);
 }
});
test('export and contact-role claims preserve deliberate action and limits',()=>{
 const rows=new Map(info.rows.map(r=>[r.id,r]));
 assert.match(rows.get('exports').detail,/confirmation with the row count, active filters and selected columns/);
 assert.match(rows.get('review').detail,/does not establish identity, legal authority/);
 assert.doesNotMatch(rows.get('review').detail,/reviewed record/);assert.match(rows.get('review').detail,/does not complete MDS coding/);
 assert.match(rows.get('checks').detail,/not an independent penetration test/);
 assert.doesNotMatch(JSON.stringify(info),/isEvalSupported|guaranteed secure|HIPAA compliant/i);
});
test('current private disclosures describe county choices without record correction features',()=>{
 const rows=new Map(info.rows.map(r=>[r.id,r])),county=rows.get('county').detail;
 assert.match(county,/dropdown in the resident’s table cell/);assert.match(county,/Only assigned counties/);assert.doesNotMatch(county,/Split ZIPs|County state|County matches/);assert.match(county,/no separate checkbox/);
 assert.match(county,/Correct a wrong detail in PointClickCare/);assert.match(county,/Undo last change/);
 assert.match(county,/without further confirmation/);assert.match(county,/not a manual confirmation/);
 assert.doesNotMatch(JSON.stringify(info),/in-tab edits|Edits, building|Add contact|Remove this contact|Example extracted information|Save changes/);
 assert.equal(info.reviewDate,'2026-11-26');assert.match(rows.get('checks').detail,/Unchanged.*reused only when their inputs match/);
});
console.log(count+' security information checks passed.');
