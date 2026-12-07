'use strict';
const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),vm=require('node:vm');
let checks=0;
async function test(name,run){await run();checks++;console.log('PASS '+name);}
const copy=value=>JSON.parse(JSON.stringify(value));
const censusPreparation=require('../src/census.js').createClient({AdmissionCounty:require('../src/county.js'),URL:{createObjectURL(){}},setTimeout,clearTimeout},{createWorker(){throw Error('Test preparation must not create a worker');}});
const {prepareAddress,prepareRetryAddress}=censusPreparation;
function record(id='GENERATED-1'){
 return{key:'id:fictional:'+id,lastName:'Generated',firstName:'Example',residentId:id,campus:'Fictional',room:'1',mailingAddress:'',previousAddress:'',contacts:[],sourcePages:[1],warnings:[],sourceFile:'GENERATED.pdf'};
}
function parsed(records,warnings=[]){return{records,warnings,issues:[],recognizedPages:[1],complete:true};}
function value(records){return{records,warnings:[],sample:false,buildingName:'',reportFacilityKey:''};}
function harness(options={}){
 class Element{
  constructor(tag){this.tagName=tag.toUpperCase();this.children=[];this.attributes={};this.listeners={};this.value='';this.checked=false;this.classList={add(){},toggle(){}};this.style={};}
  setAttribute(key,value){this.attributes[key]=String(value);if(['id','name','class','value'].includes(key))this[key==='class'?'className':key]=String(value);}
  removeAttribute(key){delete this.attributes[key];}
  appendChild(child){child.parentElement=this;this.children.push(child);return child;}
  replaceChildren(...children){this.children=[];children.forEach(c=>this.appendChild(c));}
  addEventListener(type,handler){(this.listeners[type]||=[]).push(handler);}
  matches(selector){if(selector.startsWith('.'))return(this.className||'').split(' ').includes(selector.slice(1));const match=/^\[([\w-]+)(?:="([^"]*)")?\]$/.exec(selector);return match?Object.hasOwn(this.attributes,match[1])&&(match[2]===undefined||this.attributes[match[1]]===match[2]):false;}
  querySelectorAll(selector){return this.children.flatMap(c=>[...(c.matches&&c.matches(selector)?[c]:[]),...(c.querySelectorAll?c.querySelectorAll(selector):[])]);}
  querySelector(selector){return this.querySelectorAll(selector)[0]||null;}
  get elements(){return{namedItem:name=>this.querySelector('[name="'+name+'"]')};}
  showModal(){this.open=true;}
  close(){this.open=false;(this.listeners.close||[]).forEach(fn=>fn({}));}
  remove(){if(this.parentElement)this.parentElement.children=this.parentElement.children.filter(c=>c!==this);}
  focus(){}
  fire(type){(this.listeners[type]||[]).forEach(fn=>fn({preventDefault(){}}));}
  click(){this.fire('click');}
 }
 const body=new Element('body'),created=[],events=[],reads=[],blobs=[],workbookWrites=[];
 const document={readyState:'loading',body,addEventListener(){},getElementById(){return null;},createElement(tag){const n=new Element(tag);created.push(n);return n;},createTextNode(text){return{textContent:text};},querySelectorAll(){return[];}};
 const window={AdmissionBuild:{version:'2.0.0'},AdmissionSecurity:{enforceContext:()=>true,validateTree:require('../src/security.js').validateTree},AdmissionParser:require('../src/parser.js'),AdmissionBuilding:require('../src/building.js'),AdmissionCounty:require('../src/county.js'),AdmissionContactWorkflows:require('../src/contact-workflows.js'),DirectoryTools:require('../src/directory-tools.js'),AdmissionIO:{readPdf:async file=>{reads.push(file.name);return parsed([record(file.name)]);}},addEventListener(type){events.push(type);},isSecureContext:true,...options};
 const workbook=require('../src/workbook.js');window.AdmissionWorkbook={...workbook,buildModel:(records,options)=>workbook.buildModel(records,{...options,countyApi:window.AdmissionCounty,contactWorkflows:window.AdmissionContactWorkflows}),write:model=>{workbookWrites.push(copy(model));return new TextEncoder().encode(JSON.stringify(model));}};
 if(window.AdmissionCensus){if(!window.AdmissionCensus.prepareAddress)window.AdmissionCensus.prepareAddress=prepareAddress;if(!window.AdmissionCensus.prepareRetryAddress)window.AdmissionCensus.prepareRetryAddress=prepareRetryAddress;}
 const sandbox={window,document,console,Blob,AbortController,URL:{createObjectURL(blob){blobs.push(blob);return'blob:generated-'+blobs.length;},revokeObjectURL(){}},URLSearchParams,TextEncoder,setTimeout(){return 0;},clearTimeout(){},matchMedia(){return{addEventListener(){}};},scrollX:0,scrollY:0};
 vm.createContext(sandbox);vm.runInContext(fs.readFileSync(path.join(__dirname,'../src/app.js'),'utf8'),sandbox,{filename:'app.js'});
 return{api:window.AdmissionApp,window,body,created,events,reads,blobs,workbookWrites};
}
const file=name=>({name,type:name.endsWith('.json')?'application/json':'application/pdf',size:100});
const flush=()=>new Promise(resolve=>setImmediate(resolve));
(async()=>{
 await test('no working-copy APIs or leave-page warning remain',()=>{
  const h=harness();for(const key of['openHistory','saveWorkingCopy','validateHistory'])assert.equal(h.api[key],undefined);
  assert(!h.events.includes('beforeunload'));assert(!Object.hasOwn(h.api.state,'dirty'));assert(!Object.hasOwn(h.api.state,'reviewOnly'));
 });
 await test('valid in-memory records retain their exact values',()=>{const h=harness(),v=value([record()]);assert.equal(h.api.validateSession(v),v);});
 await test('JSON files are rejected without invoking the PDF reader',async()=>{
  const h=harness();h.api.state.records=[record('OLD')];await h.api.importFiles([file('GENERATED.json')]);assert.deepEqual(h.reads,[]);assert.equal(h.api.state.records[0].residentId,'OLD');assert.match(h.api.state.notice,/JSON files cannot be opened/);
 });
 await test('a fresh PDF selection replaces all prior records and edits',async()=>{
  const h=harness();h.api.state.records=[record('OLD')];h.api.state.records[0].firstName='LOCAL EDIT';await h.api.importFiles([file('NEW.pdf')],{sample:true});
  assert.deepEqual(copy(h.api.state.records.map(r=>r.residentId)),['NEW.pdf']);assert.equal(h.api.state.records[0].firstName,'Example');assert.equal(h.api.state.undo.records[0].firstName,'LOCAL EDIT');assert.equal(h.api.state.busy,false);
 });
 await test('several PDFs form one replacement batch with one effective record per identity',async()=>{
  const h=harness({AdmissionIO:{readPdf:async f=>parsed([{...record('SAME'),room:f.name},record(f.name)])}});h.api.state.records=[record('OLD')];
  await h.api.importFiles([file('FIRST.pdf'),file('LAST.pdf')],{sample:true});assert.equal(h.api.state.records.length,3);assert.equal(h.api.state.records.find(r=>r.residentId==='SAME').room,'LAST.pdf');assert(!h.api.state.records.some(r=>r.residentId==='OLD'));
 });
 await test('a failed file leaves the entire prior list and undo unchanged',async()=>{
  const h=harness({AdmissionIO:{readPdf:async f=>{if(f.name==='FAIL.pdf')throw Error('generated failure');return parsed([record('NEW')]);}}});h.api.state.records=[record('OLD')];const before=JSON.stringify(h.api.state.records);h.api.state.undo={generated:true};
  await h.api.importFiles([file('GOOD.pdf'),file('FAIL.pdf')],{sample:true});assert.equal(JSON.stringify(h.api.state.records),before);assert.equal(h.api.state.undo.generated,true);assert.equal(h.api.state.busy,false);
 });
 await test('opaque case, leading-zero and punctuation identities stay distinct through the app and workbook',async()=>{
  const ids=['00123','123','ABC001','abc001','001A','A-01/2|B'];
  const records=ids.map((id,i)=>({...record(id),room:['2West','12-B','G','001A','Floor2','B1'][i]}));
  const h=harness({AdmissionIO:{readPdf:async()=>parsed(records)}});await h.api.importFiles([file('Fictional-opaque-identities.pdf')],{sample:true});
  assert.deepEqual(copy(h.api.state.records.map(r=>r.residentId)),ids);assert.equal(new Set(h.api.state.records.map(r=>r.key)).size,ids.length);
  assert.deepEqual(copy(h.api.state.records.map(r=>r.room)),records.map(r=>r.room));
  const model=h.api.workbookModel();for(const id of ids)assert(JSON.stringify(model).includes(id));
 });
 await test('a partial report in a multi-file batch preserves records, undo and selection atomically',async()=>{
  const h=harness({AdmissionIO:{readPdf:async f=>f.name==='PARTIAL.pdf'?{...parsed([record('NEW')]),complete:false,issues:[{code:'contacts-section-missing',severity:'error',pageNumber:7}]}:parsed([record('OTHER')])}});
  h.api.state.records=[record('OLD')];h.api.state.undo={generated:true};h.api.state.selectedEmails.add('test@example.invalid');const before=JSON.stringify(h.api.state.records);
  await h.api.importFiles([file('GOOD.pdf'),file('PARTIAL.pdf')],{sample:true});assert.equal(JSON.stringify(h.api.state.records),before);assert.equal(h.api.state.undo.generated,true);assert(h.api.state.selectedEmails.has('test@example.invalid'));assert.match(h.api.state.notice,/unchanged/);assert.match(h.api.state.notice,/7/);
 });
 await test('complete imports retain nonfatal review notes and display an explicit notice',async()=>{
  const note='Page 1: review the source name.';const h=harness({AdmissionIO:{readPdf:async()=>parsed([record('REVIEW')],[note])}});
  await h.api.importFiles([file('Fictional-review-note.pdf')],{sample:true});assert.deepEqual(copy(h.api.state.warnings),[note]);assert.match(h.api.state.notice,/Review the import notes/);
 });
 await test('incoming record and file-count limits reject before partial commits',async()=>{
  const h=harness({AdmissionIO:{readPdf:async()=>parsed(Array(50001).fill(record()))}});h.api.state.records=[record('OLD')];await h.api.importFiles([file('TOO-MANY.pdf')],{sample:true});assert.equal(h.api.state.records[0].residentId,'OLD');assert.match(h.api.state.notice,/50,000/);
  await h.api.importFiles(Array(101).fill(file('GENERATED.pdf')),{sample:true});assert.equal(h.api.state.records[0].residentId,'OLD');assert.match(h.api.state.notice,/100 PDFs/);
 });
 await test('invalid and oversized field/contact/note shapes are rejected atomically',async()=>{
  for(const alter of[r=>r.lastName='x'.repeat(3001),r=>r.contacts=Array(101).fill({}),r=>r.sourcePages=Array(2001).fill(1),r=>r.warnings=Array(1001).fill('note')]){
   const r=record('NEW');alter(r);const h=harness({AdmissionIO:{readPdf:async()=>parsed([r])}});h.api.state.records=[record('OLD')];await h.api.importFiles([file('INVALID.pdf')],{sample:true});assert.equal(h.api.state.records[0].residentId,'OLD');assert.equal(h.api.state.undo,null);
  }
 });
 await test('reserved keys and deep trees are rejected by the shared bounds',()=>{
  const h=harness(),v=value([record()]);v.extra=JSON.parse('{"nested":{"__proto__":true}}');assert.throws(()=>h.api.validateSession(v));let deep={};v.extra=deep;for(let n=0;n<60;n++){deep.child={};deep=deep.child;}assert.throws(()=>h.api.validateSession(v));
 });
 await test('the 30 MB decoded-session budget still rejects excess data',()=>{
  const h=harness(),records=Array.from({length:11000},(_,i)=>({...record('BULK-'+i),mailingAddress:'x'.repeat(2800)}));assert.throws(()=>h.api.validateSession(value(records)),/30 MB|node|work/i);
 });
 await test('building naming is accepted once per tab and reused on replacement',async()=>{
  const h=harness();const pending=h.api.importFiles([file('ONE.pdf')]);await flush();const dialog=h.body.children.find(n=>n.tagName==='DIALOG');assert(dialog);const no=h.created.find(n=>n.tagName==='BUTTON'&&n.textContent==='No');assert(no);no.fire('click');await pending;
  const dialogs=h.created.filter(n=>n.tagName==='DIALOG').length;await h.api.importFiles([file('TWO.pdf')]);assert.equal(h.created.filter(n=>n.tagName==='DIALOG').length,dialogs);assert.equal(h.api.state.records[0].residentId,'TWO.pdf');
 });
 await test('building prompt prefills one normalized facility without changing raw report values',async()=>{
  const records=[{...record('BUILDING-1'),campus:'Lodestone Commons'},{...record('BUILDING-2'),campus:'LODESTONE COMMONS'}];
  const h=harness({AdmissionIO:{readPdf:async()=>parsed(copy(records))}}),pending=h.api.importFiles([file('Fictional-facility.pdf')]);await flush();
  const input=h.created.find(n=>n.tagName==='INPUT'&&Object.hasOwn(n.attributes,'data-building-name'));assert(input);assert.equal(input.value,'Lodestone Commons');assert(h.created.some(n=>n.tagName==='P'&&n.textContent==='The report says Lodestone Commons.'));
  h.created.find(n=>n.tagName==='BUTTON'&&n.textContent==='Yes').click();await pending;
  assert.equal(h.api.state.buildingName,'Lodestone Commons');assert.equal(h.api.state.reportFacilityKey,'lodestonecommons');assert.deepEqual(copy(h.api.state.records).map(r=>r.campus),records.map(r=>r.campus));
 });
 await test('missing or genuinely multiple facilities never produce an empty report-says sentence',async()=>{
  for(const campuses of [[''],['Lodestone Commons','Test Building 02']]){
   const records=campuses.map((campus,i)=>({...record('NAMING-'+i),campus})),h=harness({AdmissionIO:{readPdf:async()=>parsed(records)}}),pending=h.api.importFiles([file('Fictional-facilities.pdf')]);await flush();
   const paragraphs=h.created.filter(n=>n.tagName==='P').map(n=>n.textContent||'');assert(!paragraphs.includes('The report says .'));assert(paragraphs.some(t=>t.includes(campuses.length===1?'No facility name was found':'more than one building')));
   h.created.find(n=>n.tagName==='BUTTON'&&n.textContent==='Cancel import').click();await pending;assert.equal(h.api.state.records.length,0);assert.equal(h.api.state.buildingName,'');
  }
 });
 await test('resident and contact editing capabilities are absent',()=>{
  const h=harness();assert.equal(h.api.editRecord,undefined);
  const source=fs.readFileSync(path.join(__dirname,'../src/app.js'),'utf8');
  assert(!/function (?:editRecord|contactEditor|countyEditor|labelInput)\b|data-edit-key|countyVerified|record-dialog|add-contact/.test(source));
  assert.equal(typeof h.api.chooseCounty,'function');assert.equal(typeof h.api.undoLastChange,'function');
 });
 await test('manual dropdown choice changes county metadata only and Undo restores the original report values',()=>{
  const h=harness(),r={...record('CHOICE'),previousAddress:'999999 Generated Avenue, Bronx NY 10463',contacts:[{name:'Test Contact 15',role:'Family',relationship:'Child',homePhone:'202-555-0100',mobilePhone:'',workPhone:'',email:'generated@example.invalid',address:'Generated contact address',responsibleParty:true}]},before=copy(r);
  h.api.state.records=[r];h.api.state.view='roster';assert.equal(h.api.chooseCounty(r,'36005',r.previousAddress),true);
  const next=h.api.state.records[0],raw=copy(next);delete raw.countyConfirmation;assert.deepEqual(raw,before);assert.deepEqual(copy(next.countyConfirmation),{fips:'36005',address:r.previousAddress});
  assert.equal(h.window.AdmissionCounty.analyze(next).confirmed,true);assert.equal(h.window.AdmissionCounty.analyze(next).assigned,true);
  h.api.state.countyConfirmedOnly=true;assert.equal(h.api.visibleRows().length,1);assert.equal(h.api.countyChoices().find(c=>c.fips==='36005').count,1);
  h.api.state.selected.roster.add('county');h.api.state.selected.roster.add('countyBasis');const model=h.api.workbookModel();assert(JSON.stringify(model.sheets.find(s=>s.name==='Residents').rows).includes('Bronx County, NY'));assert.equal(model.countySummary.rows.find(row=>row.fips==='36005').count,1);
  assert.equal(h.api.chooseCounty(r,'36061',r.previousAddress),false);h.api.undoLastChange();assert.deepEqual(copy(h.api.state.records[0]),before);assert.equal(h.api.state.undo,null);assert.equal(h.window.AdmissionCounty.analyze(h.api.state.records[0]).status,'split');
 });
 await test('busy stale changed-address and noncandidate county events cannot commit',()=>{
  for(const mode of ['busy','stale','address','outside','wrong-state','unavailable','blank','assigned']){
   const h=harness(),r={...record(mode),previousAddress:'999999 Generated Avenue, Bronx NY 10463'};h.api.state.records=[r];const previousAddress=r.previousAddress,undo={generated:true};h.api.state.undo=undo;
   let fips='36005';if(mode==='busy')h.api.state.busy=true;if(mode==='stale')h.api.state.records=[{...r}];if(mode==='address')r.previousAddress='999998 Changed Avenue, Bronx NY 10463';if(mode==='outside')fips='36047';if(mode==='wrong-state')fips='06037';if(mode==='blank')fips='';if(mode==='unavailable'){r.previousAddress='999999 Generated Avenue, Livingston TX 77352';fips='00048';}if(mode==='assigned')r.previousAddress='999999 Generated Avenue, New York NY 10001';
   const before=JSON.stringify(h.api.state.records);assert.equal(h.api.chooseCounty(r,fips,mode==='address'?previousAddress:r.previousAddress),false);assert.equal(JSON.stringify(h.api.state.records),before);assert.equal(h.api.state.undo,undo);
  }
 });
 await test('a county metadata addition exceeding the real30MB budget is refused atomically',()=>{
  const h=harness(),records=Array.from({length:9000},(_,i)=>({...record('BUDGET-'+i),mailingAddress:'x'.repeat(2800)}));records[0].previousAddress='999999 Generated Avenue, Bronx NY 10463';
  const payload=value(records),limit=30*1024*1024,target=limit-8,size=v=>Buffer.byteLength(JSON.stringify({...v,checkedAt:'2000-01-01T00:00:00.000Z'},null,2),'utf8');
  const count=Math.ceil((target-size(payload))/3000);assert(count>0&&count<=1000);payload.warnings=Array(count).fill('');let remaining=target-size(payload);assert(remaining>=0&&remaining<=count*3000);payload.warnings=payload.warnings.map(()=>{const n=Math.min(3000,remaining);remaining-=n;return'x'.repeat(n);});assert.equal(size(payload),target);h.api.validateSession(payload);
  h.api.state.records=payload.records;h.api.state.warnings=payload.warnings;const undo={generated:true};h.api.state.undo=undo;const original=h.api.state.records;
  assert.equal(h.api.chooseCounty(records[0],'36005',records[0].previousAddress),false);assert.equal(h.api.state.records,original);assert.equal(h.api.state.records[0].countyConfirmation,undefined);assert.equal(h.api.state.undo,undo);assert.match(h.api.state.notice,/30 MB/);
 });
 await test('Census changes only derived county metadata and does not create a manual confirmation',async()=>{
  const county=require('../src/county.js'),r={...record('CENSUS-RAW'),previousAddress:'999999 Generated Avenue, Bronx NY 10463'},before=copy(r),h=harness({AdmissionCensus:{available:true,lookup:async address=>({status:'match',countyFips:'36005',address:county.normalizeAddress(address)})}});
  h.api.state.records=[r];h.api.startCensus();await flush();const next=h.api.state.records[0],raw=copy(next);delete raw.censusMatch;assert.deepEqual(raw,before);assert.equal(next.countyConfirmation,undefined);assert.equal(county.analyze(next).confirmed,false);assert.equal(county.analyze(next).assigned,true);h.api.undoLastChange();assert.deepEqual(copy(h.api.state.records[0]),before);
 });
 await test('manual county confirmation remains address-bound',()=>{
  const h=harness(),r={...record(),previousAddress:'Fictional street, Madison WI 53703',countyConfirmation:{fips:'55025',address:'Fictional street, Madison WI 53703'}};assert.equal(h.api.validateSession(value([r])).records[0],r);r.previousAddress='Changed fictional street, Madison WI 53703';assert.throws(()=>h.api.validateSession(value([r])),/county confirmation/);
 });
 await test('workbook defaults retain all sheets and literal imported text after removing JSON persistence',()=>{
  const h=harness(),r=record();r.firstName='=GENERATED()';h.api.state.records=[r];h.api.state.view='roster';const model=h.api.workbookModel();assert.deepEqual(copy(model.sheets.map(s=>s.name)),['Summary','Residents','Contacts','Contact gaps']);assert(JSON.stringify(model.sheets.find(s=>s.name==='Residents').rows).includes('=GENERATED()'));assert(!JSON.stringify(model).includes('reviewed'));assert.equal(h.api.state.selected.roster.size,4);
 });

 await test('county checklist counts distinct residents and selected counties use OR',()=>{
  const h=harness(),contact={name:'Test Contact 15',role:'',relationship:'',homePhone:'',mobilePhone:'',workPhone:'',email:'',address:'',responsibleParty:false};
  h.api.state.records=[{...record('NY-1'),previousAddress:'Fictional avenue, Bronx NY 10463',contacts:[copy(contact),copy(contact)]},{...record('NY-2'),previousAddress:'Different fictional avenue, Bronx NY 10463',contacts:[copy(contact),copy(contact),copy(contact)]},{...record('CA-1'),previousAddress:'Fictional street, Beverly Hills CA 90210',contacts:[copy(contact)]}];
  const choices=h.api.countyChoices();assert.equal(choices.find(c=>c.fips==='36005').count,2);assert.equal(choices.find(c=>c.fips==='36061').count,2);assert.equal(choices.find(c=>c.fips==='06037').count,1);
  h.api.state.countySelections=new Set(['36005']);assert.equal(h.api.visibleRows().length,5);h.api.state.countySelections.add('06037');assert.equal(h.api.visibleRows().length,6);h.api.state.countySelections.clear();assert.equal(h.api.visibleRows().length,6);
  assert.deepEqual(copy(h.api.countyChoices().map(c=>c.state)),['CA','NY','NY']);h.api.state.countySelections.add('36005');h.api.state.countyConfirmedOnly=true;assert.equal(h.api.visibleRows().length,0);assert.equal(h.api.countyChoices().find(c=>c.fips==='36005').count,0);assert(h.api.state.countySelections.has('36005'));
  const r=h.api.state.records[0];r.countyConfirmation={fips:'36005',address:r.previousAddress};assert.equal(h.api.countyChoices().find(c=>c.fips==='36005').count,1);assert.equal(h.api.visibleRows().length,2);
 });
 await test('assigned county filters and checklist include Census and single-ZIP results without a manual flag',()=>{
  const h=harness(),county=h.window.AdmissionCounty;
  const single={...record('SINGLE'),previousAddress:'999999 Generated Avenue, New York NY 10001'},census={...record('CENSUS'),previousAddress:'999998 Generated Avenue, Bronx NY 10463'},manual={...record('MANUAL'),previousAddress:'999997 Generated Avenue, Bronx NY 10463'},unresolved={...record('SPLIT'),previousAddress:'999996 Generated Avenue, Bronx NY 10463'};
  census.censusMatch={fips:'36005',address:county.normalizeAddress(census.previousAddress)};manual.countyConfirmation={fips:'36061',address:manual.previousAddress};
  h.api.state.records=[single,census,manual,unresolved];h.api.state.view='roster';h.api.state.countyConfirmedOnly=true;
  assert.deepEqual(copy(h.api.visibleRows().map(row=>row.record.residentId)).sort(),['CENSUS','MANUAL','SINGLE']);
  const choices=h.api.countyChoices();assert.equal(choices.find(c=>c.fips==='36061').count,2);assert.equal(choices.find(c=>c.fips==='36005').count,1);
  h.api.state.countySelections=new Set(['36005']);assert.deepEqual(copy(h.api.visibleRows().map(row=>row.record.residentId)),['CENSUS']);
  h.api.confirmExport();assert.deepEqual(h.created.filter(n=>n.tagName==='DT').map(n=>n.textContent),['Residents','Contacts','Sheets']);assert.equal(h.api.workbookModel().residentCount,4);assert(!h.created.some(n=>n.tagName==='DT'&&n.textContent==='Only assigned counties'));
  assert.equal(census.countyConfirmation,undefined);assert.equal(single.countyConfirmation,undefined);
 });
 await test('workbook confirmation is unfiltered and creates nothing on Cancel',()=>{
  const h=harness();h.api.state.records=[record()];h.api.state.view='roster';h.api.confirmExport();assert.equal(h.blobs.length,0);assert.equal(h.workbookWrites.length,0);assert.deepEqual(h.created.filter(n=>n.tagName==='DT').map(n=>n.textContent),['Residents','Contacts','Sheets']);h.created.find(n=>n.id==='cancel-export').fire('click');assert.equal(h.blobs.length,0);assert.equal(h.workbookWrites.length,0);
  const start=h.created.length;h.api.state.gapFilter='phone';h.api.confirmExport();assert.deepEqual(h.created.slice(start).filter(n=>n.tagName==='DT').map(n=>n.textContent),['Residents','Contacts','Sheets']);
 });

 await test('Download uses the workbook snapshot captured before confirmation',async()=>{
  const h=harness();h.api.state.records=[record('ORIGINAL')];h.api.state.view='roster';h.api.confirmExport();assert.equal(h.blobs.length,0);h.api.state.records=[record('REPLACEMENT')];h.api.state.selected.roster.clear();h.created.find(n=>n.id==='download-workbook-confirm').fire('click');assert.equal(h.blobs.length,1);assert.equal(h.workbookWrites.length,1);const snapshot=h.workbookWrites[0];assert(JSON.stringify(snapshot).includes('ORIGINAL'));assert(!JSON.stringify(snapshot).includes('REPLACEMENT'));const headers=snapshot.sheets.find(s=>s.name==='Residents').rows[4].map(c=>c.v);assert(headers.includes('Possible ZIP counties')&&headers.includes('Facility in report'));
 });

 await test('workbook confirmation counts actual contacts without inventing a placeholder',()=>{
  const h=harness();h.api.state.records=[record()];h.api.state.view='contacts';h.api.confirmExport();assert.deepEqual(h.created.filter(n=>n.tagName==='DT').map(n=>n.textContent),['Residents','Contacts','Sheets']);assert.deepEqual(h.created.filter(n=>n.tagName==='DD').map(n=>String(n.textContent)),['1','0','Summary, Residents, Contacts, Contact gaps']);assert.equal(h.blobs.length,0);
 });

 await test('workbook has exactly four sheets and approved fixed headers',()=>{
  const h=harness();h.api.state.records=[record('FORMAT')];const model=h.api.workbookModel(),headers=name=>copy(model.sheets.find(s=>s.name===name).rows[4].map(c=>c.v));assert.deepEqual(copy(model.sheets.map(s=>s.name)),['Summary','Residents','Contacts','Contact gaps']);
  assert.deepEqual(headers('Residents'),['Resident','Room / bed','Resident ID','Previous address','ZIP','County','Possible ZIP counties','Facility in report','Mailing address']);
  assert.deepEqual(headers('Contacts'),['Resident','Room / bed','Resident ID','County','Contact name','Relationship','Recorded role','Mobile phone','Home phone','Work phone','Email','Contact address']);
  assert.deepEqual(headers('Contact gaps'),['Resident','Room / bed','Contact','Relationship','Missing']);assert.equal(h.api.exportModel,undefined);assert.equal(h.api.csvText,undefined);
 });

 await test('workbook keeps every resident and contact while Contacts search and filters change visible rows',()=>{
  const h=harness(),contact=(name,responsibleParty)=>({name,responsibleParty,role:'Generated role',relationship:'Child',mobilePhone:'',homePhone:'',workPhone:'',email:'',address:''});
  h.api.state.records=[{...record('A'),lastName:'Alpha',contacts:[contact('First generated',true),contact('Second generated',false)]},{...record('B'),lastName:'Beta',contacts:[contact('Third generated',true)]}];
  assert.equal(h.api.visibleRows().length,3);assert.equal(h.api.workbookModel().residentCount,2);assert.equal(h.api.workbookModel().contactCount,3);
  h.api.state.search='Second generated';assert.deepEqual(copy(h.api.visibleRows().map(row=>row.record.residentId)),['A']);assert.equal(h.api.workbookModel().residentCount,2);assert.equal(h.api.workbookModel().contactCount,3);
  h.api.state.search='';h.api.state.contactFilter='responsible';assert.equal(h.api.visibleRows().length,2);assert.equal(h.api.workbookModel().residentCount,2);assert.equal(h.api.workbookModel().contactCount,3);
 });

 await test('workbook ignores roster filters and represents zero-contact residents only in Residents and responsible-party gaps',()=>{
  const h=harness(),contact=(name,email)=>({name,email,responsibleParty:false,role:'Family',relationship:'Child',mobilePhone:'',homePhone:'',workPhone:'',address:''});
  h.api.state.records=[{...record('A'),lastName:'Alpha',previousAddress:'Generated street, New York NY 10001',contacts:[contact('First',''),contact('Second','')]},{...record('B'),lastName:'Beta',previousAddress:'Generated avenue, Bronx NY 10463',contacts:[contact('Third','third@example.invalid')]},{...record('C'),lastName:'Gamma',previousAddress:'Generated road, Bronx NY 10463'}];h.api.state.view='roster';h.api.state.contactFilter='responsible';
  const assertAll=()=>{const m=h.api.workbookModel();assert.equal(m.residentCount,3);assert.equal(m.contactCount,3);assert.equal(m.sheets.find(s=>s.name==='Contacts').rows.length-5,3);const rows=m.sheets.find(s=>s.name==='Contact gaps').rows.slice(5).map(row=>row.map(c=>c.v));assert(rows.some(row=>row[0]==='Gamma, Example'&&row[2]===''&&row[3]===''&&row[4]==='Responsible party'));};assertAll();
  h.api.state.gapFilter='email';assert.deepEqual(copy(h.api.visibleRows().map(row=>row.record.residentId)),['A','C']);assertAll();
  h.api.state.countySelections.add('36005');assert.deepEqual(copy(h.api.visibleRows().map(row=>row.record.residentId)),['C']);assertAll();
  h.api.state.countySelections.clear();h.api.state.gapFilter='all';h.api.state.search='Alpha';assert.equal(h.api.visibleRows().length,1);assertAll();
 });

 await test('every workbook data sheet keeps formula-like report values as literal strings without changing stored values',()=>{
  const h=harness(),r={...record('=GENERATED-ID'),lastName:'=GENERATED()',firstName:'',room:'＠GENERATED',previousAddress:'＋Generated',contacts:[{name:'-Generated',email:'@Generated',responsibleParty:false,role:'＝Generated',relationship:'\tGenerated',mobilePhone:'',homePhone:'',workPhone:'',address:'\nGenerated'}]};h.api.state.records=[r];const before=JSON.stringify(r),model=h.api.workbookModel(),cells=model.sheets.filter(s=>s.name!=='Summary').flatMap(s=>s.rows.slice(5).flat());
  for(const unsafe of ['=GENERATED()','=GENERATED-ID','＠GENERATED','-Generated','@Generated','＝Generated','\tGenerated','\nGenerated']){const cell=cells.find(c=>c.v===unsafe);assert(cell,'Literal missing: '+JSON.stringify(unsafe));assert.equal(cell.f,undefined);assert.equal(typeof cell.v,'string');}assert.equal(JSON.stringify(r),before);
 });

 await test('workbook confirmation captures all resident contact and sheet counts before download and blocks busy actions',async()=>{
  const h=harness(),contact={name:'Generated contact',email:'fiction@example.invalid',responsibleParty:false,role:'Family',relationship:'Child',mobilePhone:'',homePhone:'',workPhone:'',address:''};h.api.state.records=[{...record('CAPTURED'),contacts:[copy(contact),copy(contact)]}];h.api.state.search='No matching resident';h.api.confirmExport();
  assert.deepEqual(h.created.filter(n=>n.tagName==='DD').map(n=>String(n.textContent)),['1','2','Summary, Residents, Contacts, Contact gaps']);assert(!h.created.some(n=>n.tagName==='DT'&&n.textContent==='Search'));
  h.api.state.records=[record('LATER')];h.api.state.search='';h.created.find(n=>n.id==='download-workbook-confirm').fire('click');assert.equal(h.blobs.length,1);assert.equal(h.workbookWrites.length,1);const model=h.workbookWrites[0];assert.equal(model.residentCount,1);assert.equal(model.contactCount,2);assert(JSON.stringify(model).includes('CAPTURED'));assert(!JSON.stringify(model).includes('LATER'));
  const busy=harness();busy.api.state.records=[record()];busy.api.state.busy=true;busy.api.confirmExport();assert.equal(busy.created.filter(n=>n.tagName==='DIALOG').length,0);assert.equal(busy.blobs.length,0);assert.equal(busy.workbookWrites.length,0);
 });

 await test('Census starts only on the explicit lookup action and a failure preserves record metadata',async()=>{
  const calls=[],county=require('../src/county.js');const h=harness({AdmissionCensus:{available:true,lookup:async(address,options)=>{calls.push({address,options});return{status:'failed',address:county.normalizeAddress(address)};}}}),r={...record(),previousAddress:'999999 Generated avenue, Bronx NY 10463'};r.censusStatus={status:'no-match',address:county.normalizeAddress(r.previousAddress)};h.api.state.records=[r];const before=JSON.stringify(h.api.state.records);
  h.api.visibleRows();h.api.countyChoices();assert.equal(calls.length,0);
  h.api.startCensus();assert.equal(calls.length,1);h.api.startCensus();assert.equal(calls.length,1);await flush();assert.equal(calls[0].address,r.previousAddress);assert.deepEqual(Object.keys(calls[0].options).sort(),['candidates','signal']);assert.equal(h.created.some(n=>n.id==='census-dialog'||n.id==='confirm-census'),false);assert.equal(JSON.stringify(h.api.state.records),before);assert.equal(h.api.state.undo,null);assert.equal(h.api.state.busy,false);assert.equal(h.api.state.notice,'Census matched 0 of 1 address');assert.equal(h.api.state.noticeType,'warning');
 });
 await test('unsafe addresses are excluded before lookup and stale address responses cannot commit',async()=>{
  let calls=0,complete;const h=harness({AdmissionCensus:{available:true,lookup:address=>{calls++;return new Promise(resolve=>{complete=()=>resolve({status:'match',countyFips:'36005',address});});}}});
  h.api.state.records=[{...record('UNSAFE'),previousAddress:'999999 Generated Avenue MRN: 12345, Bronx NY 10463'}];h.api.startCensus();assert.equal(calls,0);assert.equal(h.api.state.busy,false);
  const r={...record('STALE'),previousAddress:'999999 Generated Avenue, Bronx NY 10463'};h.api.state.records=[r];h.api.startCensus();assert.equal(calls,1);r.previousAddress='999998 Changed Avenue, Bronx NY 10463';const before=JSON.stringify(h.api.state.records);complete();await flush();assert.equal(JSON.stringify(h.api.state.records),before);assert.equal(h.api.state.records[0].censusMatch,undefined);assert.equal(h.api.state.undo,null);assert.equal(h.api.state.busy,false);
 });
 await test('Stop lookup aborts the active request, preserves accepted results and skips the remaining queue',async()=>{
  const county=require('../src/county.js');let calls=0;
  const h=harness({AdmissionCensus:{available:true,lookup:async(address,{signal})=>{calls++;if(calls===1)return{status:'match',countyFips:'36005',address:county.normalizeAddress(address)};return new Promise(resolve=>signal.addEventListener('abort',()=>resolve({status:'failed',address:county.normalizeAddress(address)}),{once:true}));}}});
  h.api.state.records=[1,2,3].map(i=>({...record('STOP-'+i),previousAddress:(999999-i)+' Broadway, Bronx NY 10463'}));h.api.startCensus();await flush();assert.equal(calls,2);assert.equal(h.api.state.busy,true);h.api.stopCensus();await flush();assert.equal(calls,2);assert.equal(h.api.state.busy,false);assert.equal(h.api.state.records[0].censusMatch.fips,'36005');assert.equal(h.api.state.records[1].censusStatus,undefined);assert.equal(h.api.state.records[2].censusStatus,undefined);assert(h.api.state.undo.records.every(r=>r.censusMatch===undefined));assert.equal(h.api.state.notice,'Census lookup stopped');h.api.undoLastChange();assert(h.api.state.records.every(r=>r.censusMatch===undefined));
 });

 await test('Apartment no-match asks for a cleaned retry but Cancel sends no second request',async()=>{
  const county=require('../src/county.js'),calls=[],r={...record('RETRY-CANCEL'),lastName:'Test',firstName:'Resident 41',previousAddress:'999999 Generated Avenue Apartment 4, Bronx NY 10463'},raw=copy(r),h=harness({AdmissionCensus:{available:true,lookup:async(address,options)=>{calls.push({address,options});return{status:'no-match',address};}}});h.api.state.records=[r];h.api.startCensus();await flush();assert.equal(calls.length,1);assert.equal(calls[0].address,prepareAddress(raw.previousAddress));assert.deepEqual(Object.keys(calls[0].options).sort(),['candidates','signal']);const dialog=h.created.find(n=>n.id==='census-retry-dialog');assert(dialog&&dialog.open);const list=h.created.find(n=>n.id==='census-retry-addresses');assert.deepEqual(list.children.map(n=>n.textContent),[prepareRetryAddress(raw.previousAddress)]);assert.equal(h.api.state.records[0].previousAddress,raw.previousAddress);const firstStage=copy(h.api.state.records);h.created.find(n=>n.id==='census-retry-cancel').click();await flush();assert.equal(calls.length,1);assert.deepEqual(copy(h.api.state.records),firstStage);assert.equal(dialog.open,false);assert.deepEqual(copy(h.api.state.undo.records),[raw]);assert.equal(r.censusStatus,undefined);assert.equal(h.api.state.busy,false);
 });
 await test('explicit cleaned confirmation runs once and binds the county to the original raw address',async()=>{
  const calls=[],r={...record('RETRY-CONFIRM'),lastName:'Test',firstName:'Resident 42',previousAddress:' 999999 Generated Avenue Apartment 4, Bronx NY 10463 '},raw=copy(r),h=harness({AdmissionCensus:{available:true,lookup:async(address,options)=>{calls.push({address,options});return calls.length===1?{status:'no-match',address}:{status:'match',countyFips:'36047',address};}}});h.api.state.records=[r];h.api.startCensus();await flush();const stageOne=copy(h.api.state.records);assert.equal(calls.length,1);const confirm=h.created.find(n=>n.id==='census-retry-confirm');assert(confirm);confirm.click();confirm.click();await flush();assert.equal(calls.length,2);assert.equal(calls[1].address,prepareRetryAddress(raw.previousAddress));assert.notEqual(calls[1].address,raw.previousAddress);for(const c of calls)assert.deepEqual(Object.keys(c.options).sort(),['candidates','signal']);const next=copy(h.api.state.records[0]),withoutMetadata=copy(next);delete withoutMetadata.censusMatch;assert.deepEqual(withoutMetadata,raw);assert.deepEqual(next.censusMatch,{fips:'36047',address:h.window.AdmissionCounty.normalizeAddress(raw.previousAddress)});assert.equal(h.window.AdmissionCounty.analyze(next).assigned,true);assert.equal(h.window.AdmissionCounty.analyze(next).basis,'Census address match');assert.deepEqual(copy(h.api.state.undo.records),stageOne);assert.deepEqual(r,raw);assert.equal(h.created.filter(n=>n.id==='census-retry-dialog').length,1);h.api.undoLastChange();assert.deepEqual(copy(h.api.state.records),stageOne);assert.equal(h.api.state.records[0].censusMatch,undefined);assert(h.api.state.records[0].censusStatus);assert.equal(h.api.state.busy,false);
 });
 await test('a failed or unmatched cleaned retry never offers another retry in the same run',async()=>{
  for(const retryStatus of ['failed','no-match']){const calls=[],r={...record('RETRY-ONCE-'+retryStatus),previousAddress:'999999 Generated Avenue Apt 4, Bronx NY 10463'},h=harness({AdmissionCensus:{available:true,lookup:async address=>{calls.push(address);return{status:calls.length===1?'no-match':retryStatus,address};}}});h.api.state.records=[r];h.api.startCensus();await flush();const firstStage=copy(h.api.state.records);h.created.find(n=>n.id==='census-retry-confirm').click();await flush();await flush();assert.equal(calls.length,2);assert.equal(h.created.filter(n=>n.id==='census-retry-dialog').length,1);assert(!h.body.children.some(n=>n.id==='census-retry-dialog'&&n.open));assert.deepEqual(copy(h.api.state.records),firstStage);assert.equal(h.api.state.busy,false);}
 });
 await test('care-of-only addresses require consent before any lookup and never send the recipient',async()=>{
  const calls=[],r={...record('CARE-OF'),lastName:'Test',firstName:'Resident 43',previousAddress:'c/o Test User, 999999 Generated Avenue, Bronx NY 10463'},raw=copy(r),h=harness({AdmissionCensus:{available:true,lookup:async address=>{calls.push(address);return{status:'match',countyFips:'36005',address};}}});h.api.state.records=[r];assert.equal(prepareAddress(raw.previousAddress),'');assert(prepareRetryAddress(raw.previousAddress));h.api.startCensus();await flush();assert.equal(calls.length,0);assert.deepEqual(copy(h.api.state.records),[raw]);h.created.find(n=>n.id==='census-retry-cancel').click();assert.equal(calls.length,0);assert.equal(h.api.state.undo,null);h.api.startCensus();await flush();h.created.filter(n=>n.id==='census-retry-confirm').at(-1).click();await flush();assert.deepEqual(calls,[prepareRetryAddress(raw.previousAddress)]);assert(!calls[0].includes('Test User'));assert(!/c\s*\/\s*o/i.test(calls[0]));assert.equal(h.api.state.records[0].previousAddress,raw.previousAddress);assert.deepEqual(copy(h.api.state.records[0].censusMatch),{fips:'36005',address:h.window.AdmissionCounty.normalizeAddress(raw.previousAddress)});assert.deepEqual(r,raw);h.api.undoLastChange();assert.deepEqual(copy(h.api.state.records),[raw]);
 });
 await test('replaced records or changed addresses invalidate an open retry dialog before send',async()=>{
  for(const mode of ['replacement','address']){const calls=[],r={...record('RETRY-STALE-'+mode),previousAddress:'c/o Test User, 999999 Generated Avenue, Bronx NY 10463'},h=harness({AdmissionCensus:{available:true,lookup:async address=>{calls.push(address);return{status:'match',countyFips:'36005',address};}}});h.api.state.records=[r];h.api.startCensus();assert(h.created.some(n=>n.id==='census-retry-dialog'&&n.open));if(mode==='replacement')h.api.state.records=[copy(r)];else r.previousAddress='c/o Test User, 999998 Changed Avenue, Bronx NY 10463';const before=copy(h.api.state.records);h.created.find(n=>n.id==='census-retry-confirm').click();await flush();assert.deepEqual(calls,[]);assert.deepEqual(copy(h.api.state.records),before);assert.equal(h.api.state.undo,null);assert.equal(h.api.state.busy,false);}
 });
 await test('PO boxes and rural routes retain ZIP candidates and never enter the Census queue',async()=>{
  for(const previousAddress of ['PO Box 12, Bronx NY 10463','Rural Route 2 Box 12, Bronx NY 10463']){const calls=[],r={...record('NON-STREET'),previousAddress},raw=copy(r),h=harness({AdmissionCensus:{available:true,lookup:async address=>{calls.push(address);return{status:'match',countyFips:'36005',address};}}});h.api.state.records=[r];const info=h.window.AdmissionCounty.analyze(r);assert(info.nonStreet&&!info.assigned&&info.candidateSource==='zip');assert(info.candidates.some(c=>c.fips==='36005'));h.api.startCensus();await flush();assert.deepEqual(calls,[]);assert(!h.created.some(n=>n.id==='census-retry-dialog'));assert.deepEqual(copy(h.api.state.records),[raw]);assert.equal(h.api.chooseCounty(r,'36005',previousAddress),true);const next=copy(h.api.state.records[0]);delete next.countyConfirmation;assert.deepEqual(next,raw);h.api.undoLastChange();assert.deepEqual(copy(h.api.state.records),[raw]);}
 });
 await test('local city choices require manual confirmation and independent same-state Census may use another county',async()=>{
  const city={...record('CITY-ONLY'),previousAddress:'999999 Generated Avenue, Brooklyn NY'},local=harness();local.api.state.records=[city];const info=local.window.AdmissionCounty.analyze(city);assert(info.candidateSource==='city'&&!info.assigned);assert.equal(local.api.chooseCounty(city,'36047',city.previousAddress),true);assert.equal(local.window.AdmissionCounty.analyze(local.api.state.records[0]).basis,'User confirmed county');local.api.undoLastChange();assert.deepEqual(copy(local.api.state.records),[city]);
  const calls=[],r={...record('OUTSIDE-ZIP-CENSUS'),previousAddress:'999999 Generated Avenue, Bronx NY 10463'},raw=copy(r),remote=harness({AdmissionCensus:{available:true,lookup:async address=>{calls.push(address);return{status:'match',countyFips:'36047',address};}}});remote.api.state.records=[r];remote.api.startCensus();await flush();assert.equal(calls.length,1);const next=copy(remote.api.state.records[0]);assert.equal(next.censusMatch.fips,'36047');assert.equal(remote.window.AdmissionCounty.analyze(next).basis,'Census address match');delete next.censusMatch;assert.deepEqual(next,raw);remote.api.undoLastChange();assert.deepEqual(copy(remote.api.state.records),[raw]);
 });
 console.log(JSON.stringify({suite:'session-security',checks,status:'passed'}));
})().catch(error=>{console.error(error);process.exitCode=1;});
