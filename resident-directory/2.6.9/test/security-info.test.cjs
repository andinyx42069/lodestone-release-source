'use strict';
const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),info=require('../src/security-info.js'),privateInfo=require('../src/security-info.private.js');
let count=0;
const test=(name,fn)=>{fn();count++;console.log('PASS '+name);};
const byId=()=>new Map(info.rows.map(row=>[row.id,row]));
test('screen and IT reports share all sixteen ordered immutable disclosures',()=>{
 const report=info.report('2.4.0',new Date('2026-11-26T12:00:00Z'));
 assert.equal(info.title,'Security');assert.equal(info.intro,'');assert.equal(report.rows,info.rows);assert.equal(report.rows.length,16);
 assert.deepEqual(report.rows.map(row=>row.id),['reads','saved','exports','browser-storage','census','shared-device','organization-responsibilities','connections','save-location','authenticity','county','review','source','controls','checks','organization-support']);
 assert(Object.isFrozen(info)&&Object.isFrozen(report)&&Object.isFrozen(report.rows)&&report.rows.every(Object.isFrozen));
 assert.throws(()=>{report.rows[0].detail='Changed disclosure';},TypeError);
 assert(report.rows.every(row=>['id','question','answer','detail'].every(key=>typeof row[key]==='string'&&row[key])));
});
test('printed dates remain separate from actual checks and county-source dates',()=>{
 const report=info.report('2.4.0',new Date('2027-02-01T12:00:00Z'));
 assert.match(report.printLine,/2027/);assert.equal(report.reviewLine,'Development checks last run: November 28, 2026.');assert.doesNotMatch(report.reviewLine,/2027/);
 assert.equal(info.reviewDate,'2026-11-28');assert.equal(privateInfo.reviewDate,'2026-11-26');assert.equal(info.countySourceDate,'2026-11-23');assert.equal(info.countySourceDateLabel,'Nov 23, 2026');
 const provenance=fs.readFileSync(path.join(__dirname,'../docs/COUNTY-DATA.md'),'utf8');assert.match(provenance,/Workbook structure and source documentation checked: November 23, 2026/);
});
test('print metadata validates app versions and dates',()=>{
 assert.equal(info.report('2.4.0').versionLine,'Resident Directory · version 2.4.0');
 assert.equal(info.report('<img onerror=attack()>').versionLine,'Resident Directory · version unavailable');
 assert.throws(()=>info.report('2.4.0',new Date('invalid')),TypeError);
});
test('tab-only state, export copies and app-managed storage are distinguished',()=>{
 const rows=byId();
 assert.match(rows.get('saved').detail,/Choosing new PDFs replaces the list/);assert.match(rows.get('saved').detail,/without an unsaved-changes warning/);
 assert.match(rows.get('saved').detail,/email selections/);assert.match(rows.get('saved').detail,/one prior state/);assert.match(rows.get('saved').detail,/another change replaces it/);
 assert.match(rows.get('browser-storage').detail,/does not register a service worker or reopen a file/);assert.match(rows.get('browser-storage').detail,/sample=1/);
 assert.match(rows.get('exports').detail,/Copy selected emails/);assert.match(rows.get('exports').detail,/Copy all emails checks and copies the filtered list/);assert.match(rows.get('exports').detail,/remove duplicate addresses/);
 assert.match(rows.get('exports').detail,/does not send a message or check a mailbox/);assert.match(rows.get('exports').detail,/workbook(?: files|s)? and copied text are not encrypted/i);
 assert.doesNotMatch(JSON.stringify(info),/working.copy|shared.file|remember saved files|remove old file permissions/i);
});
test('public and private access, address-only Census and its code-source boundary are explicit',()=>{
 const rows=byId(),lookup=rows.get('census').detail,technical=rows.get('controls').detail;
 assert.match(rows.get('connections').detail,/hosting provider/);assert.doesNotMatch(rows.get('connections').detail,/development copy|sign-in service/);assert.match(rows.get('authenticity').detail,/needs no installation or app account/);assert.doesNotMatch(rows.get('authenticity').detail,/development copy|owner’s sign-in/);
 const privateRows=new Map(privateInfo.rows.map(row=>[row.id,row]));assert.match(privateRows.get('connections').detail,/hosting provider and sign-in service/);assert.match(privateRows.get('authenticity').detail,/require the owner’s sign-in/);assert.match(privateRows.get('authenticity').detail,/public live app opens without an app account/);
 assert.match(lookup,/Only when you click Look up with Census/);assert.match(lookup,/Nothing is sent on import, startup or filtering/);assert.match(lookup,/Names, resident IDs, facility names, contacts and report files are never sent/);assert.match(lookup,/IP address/);assert.match(lookup,/one retry only after you review it and click Send cleaned addresses/);assert.match(lookup,/PO boxes and rural routes are not sent/);for(const audience of [info,privateInfo]){const rows=new Map(audience.rows.map(r=>[r.id,r]));assert.match(rows.get('census').detail,/Nothing is sent on import, startup or filtering/);assert.match(rows.get('census').detail,/one retry only after you review it and click Send cleaned addresses/);assert.match(rows.get('county').detail,/Every returned address match must agree on one known county/);}
 assert.match(technical,/short-lived worker without access to this page or its records/);assert.match(technical,/script policy permits the Census Geocoder origin for that lookup/);assert.match(technical,/trusted as a code source/);assert.match(technical,/do not set a strict cap on browser memory/);
 assert.doesNotMatch(JSON.stringify(info),/confirmation window|confirm Look up|policy allows the Census Geocoder for that worker only/);
});
test('county, contact-role and testing claims retain their limits',()=>{
 const rows=byId();
 assert.match(rows.get('county').detail,/how a ZIP’s addresses split across counties, not resident counts/);assert.match(rows.get('county').detail,/Every returned address match must agree on one known county/);assert.match(rows.get('county').detail,/recorded state, or the single state identified by the ZIP/);assert.match(rows.get('county').detail,/Census county can differ from the ZIP table/);assert.match(rows.get('county').detail,/City and state suggestions stay local and need your confirmation/);
 assert.match(rows.get('organization-responsibilities').detail,/only if you already know the correct county/);
 assert.match(rows.get('review').detail,/does not establish identity, legal authority, consent or permission/);assert.match(rows.get('checks').detail,/checked separately in release evidence/);assert.match(rows.get('checks').detail,/not a penetration test, a hosting audit, HIPAA certification/);
 assert.doesNotMatch(JSON.stringify(info),/isEvalSupported|guaranteed secure|HIPAA compliant/i);
});
test('the new About source entry and current project license are named without em dashes',()=>{
 const rows=byId();assert.match(rows.get('source').detail,/About, under Licenses and source/);assert.match(rows.get('source').detail,/AGPL-3\.0-or-later/);assert.match(rows.get('source').detail,/not digitally signed/);
 assert.doesNotMatch(JSON.stringify(info),/\u2014/);assert.doesNotMatch(rows.get('source').detail,/GNU AGPL version 3;/);
});
console.log(count+' security information checks passed.');
