// Same-minute Excel identities must survive real workbook import and JSON export.
const assert=require('node:assert/strict'),path=require('node:path');
const {pathToFileURL}=require('node:url'),{chromium}=require('playwright');
const saved=require('./saved-controls.cjs');
(async()=>{const browser=await chromium.launch();try{
 const ctx=await browser.newContext();await ctx.setOffline(true);
 await ctx.addInitScript(()=>{const original=URL.createObjectURL;URL.createObjectURL=function(blob){if(blob.type==='application/json')window.__json=blob.text();return original.call(URL,blob);};});
 const p=await ctx.newPage(),errors=[];p.on('pageerror',e=>errors.push(e.message));p.on('dialog',d=>d.accept('Reviewer'));
 await require('./initial-save-prompt.cjs')(p);await require('./fixture-categories.cjs')(p);
 await p.goto(pathToFileURL(path.resolve(__dirname,'../'+require('./build-source.cjs').relative)).href+'?b=community');
 await p.locator('.fms-tabs [data-fms-page=dashboard]').click();await (await require('./layout-navigation.cjs').onPage(p,'dashboard')).locator('#boardxlsx').evaluate(b=>b.click());await p.waitForFunction(()=>!!window.XLSX);
 const bytes=await p.evaluate(()=>{const rows=[['Lodestone Commons','Date: October 23, 2026'],['Time: 3:05 PM'],[],['','','','','','','Injury Noted - During'],['Incident #','Incident Status','Incident Type','Resident Name','Resident ID','Incident Date/Time','Bruise','Skin tear'],['42','Closed','Witnessed Fall','Test, Resident 01','SYN1','10/23/2026 2:30 PM','Y',''],['43','In Progress','Skin Tear','Test, Resident 01','SYN1','10/23/2026 2:30 PM','','Y']];const wb=XLSX.utils.book_new();XLSX.utils.book_append_sheet(wb,XLSX.utils.aoa_to_sheet(rows),'Synthetic');return Array.from(new Uint8Array(XLSX.write(wb,{type:'array',bookType:'xlsx'})));});
 const file={name:'synthetic.xlsx',mimeType:'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',buffer:Buffer.from(bytes)};
 async function put(){await p.evaluate(()=>{document.querySelector('#fsttext').textContent='';});await p.locator('#fileinput').setInputFiles(file);await p.waitForFunction(()=>document.querySelector('#fsttext').textContent.includes('incidents added.'));}
 async function snapshot(){await saved.copy(p);return JSON.parse(await p.evaluate(()=>window.__json));}
 await put();let s=await snapshot();assert.equal(s.falls.length,2);assert.equal(Object.keys(s.excelData).length,2);assert.equal(new Set(s.falls.map(f=>f.recordId)).size,2);
 const a=s.falls.find(f=>f.incidentNumber==='42'),b=s.falls.find(f=>f.incidentNumber==='43');assert.equal(a.reportStatus,'closed');assert.equal(b.reportStatus,'open');assert.equal(a.section,'Witnessed Fall');assert.equal(b.section,'Skin Tear');assert.deepEqual(a.injuryDuring,['Bruise']);assert.deepEqual(b.injuryDuring,['Skin tear']);
 await put();s=await snapshot();assert.equal(s.falls.length,2,'reimport preserves both without duplicates');
 await p.locator('#fileinput').setInputFiles({name:'synthetic.pdf',mimeType:'application/pdf',buffer:require('./synthetic-report.cjs')()});
 await p.waitForFunction(()=>!document.querySelector('#fms-report-status').textContent.startsWith('Reading'));
 s=await snapshot();assert.equal(s.falls.length,2,'PDF after Excel upgrades the matching type without duplicates');assert(!s.falls.find(f=>f.incidentNumber==='42').excelOnly);assert(s.falls.find(f=>f.incidentNumber==='43').excelOnly);
 // Two PDF records of the same type/time have no confident association.
 const pdfs=[1,2].map(n=>({recordId:'synthetic-pdf-'+n,resident:'Test, Resident 01',residentId:'SYN1',section:'Witnessed Fall',typeCode:'witnessed_fall',dateTime:'2026-10-23T14:30:00',tasks:[],narrative:{},injuryNoted:[],dq:[]}));
 await p.locator('#fileinput').setInputFiles({name:'lodestone-commons.json',mimeType:'application/json',buffer:Buffer.from(JSON.stringify({format:'lodestone.falls',version:1,building:'community',tracking:'off',falls:pdfs,audit:[],excelData:{}}))});
 await p.waitForFunction(()=>document.querySelector('#dftext').textContent.includes('lodestone-commons.json'));
 await put();s=await snapshot();assert.equal(s.falls.length,2,'uncertain association does not create duplicate incidents');assert(s.falls.every(f=>!f.incidentNumber&&!f.reportStatus),'uncertain Excel facts are not copied to either PDF');assert(s.runCheck.xls.issues.some(i=>/matches need review/.test(i.t)));
 assert.deepEqual(errors,[]);console.log('PASS: real workbook same-minute incident identity, independent type/status/injury, repeat import, ambiguous PDF isolation and visible review prompt.');
}finally{await browser.close();}})().catch(e=>{console.error(e.stack);process.exitCode=1;});
