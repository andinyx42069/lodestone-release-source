'use strict';
const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),vm=require('node:vm');
const copy=value=>JSON.parse(JSON.stringify(value));
const prepareAddress=require('../src/census.js').createClient({AdmissionCounty:require('../src/county.js'),URL:{createObjectURL(){}},setTimeout,clearTimeout},{createWorker(){throw Error('Email tests must not create a worker');}}).prepareAddress;
// Reuse the existing session harness, adding only a controlled clipboard and
// textarea selection. These tests invoke app operations with fictional records.
const source=fs.readFileSync(path.join(__dirname,'session-security.test.cjs'),'utf8'),start=source.indexOf('function record('),end=source.indexOf('(async()=>{',start);
assert(start>=0&&end>start);
const helpers=source.slice(start,end).replace('focus(){}','focus(){} select(){this.selected=true;}').replace('const sandbox={window,document,console,Blob,AbortController,','const sandbox={window,document,console,Blob,AbortController,navigator:options.navigator||{},');
const {harness,record,file,flush}=new Function('require','fs','path','vm','copy','prepareAddress','__dirname',helpers+'\nreturn {harness,record,file,flush};')(require,fs,path,vm,copy,prepareAddress,__dirname);
const contact=(name,email)=>({name,role:'Family',relationship:'Child',responsibleParty:false,mobilePhone:'',homePhone:'',workPhone:'',email,address:''});
const records=()=>[
 {...record('EMAIL-1'),contacts:[contact('First contact','First@example.invalid'),contact('Invalid contact','not an email'),contact('Blank contact','')]},
 {...record('EMAIL-2'),contacts:[contact('Duplicate contact','first@EXAMPLE.invalid'),contact('Second contact','second@example.invalid')]}
];
function ready(options={}){const writes=[],h=harness({navigator:{clipboard:{writeText:async value=>{writes.push(value);}}},...options});h.api.state.records=records();return{...h,writes};}
let checks=0;const test=async(name,run)=>{await run();checks++;console.log('PASS '+name);};
(async()=>{
 await test('selected copy uses only checked unique mailboxes while all copy includes every filtered mailbox',async()=>{
  const h=ready();assert(h.api.setEmailSelected('second@example.invalid',true));await h.api.copyEmails('selected');assert.deepEqual(h.writes,['second@example.invalid']);await h.api.copyEmails('all');assert.equal(h.writes[1],'First@example.invalid; second@example.invalid');
 });
 await test('empty selected scope never falls back to copying all emails',async()=>{
  const h=ready();await h.api.copyEmails('selected');assert.equal(h.writes.length,0);assert.match(h.api.state.notice,/Select at least one email/);assert.equal(h.body.children.filter(n=>n.id==='email-copy-dialog').length,0);
 });
 await test('all copy checks every unique visible mailbox before clipboard completion without changing records or workbook data',async()=>{
  let finishCopy;const writes=[],h=ready({navigator:{clipboard:{writeText:value=>{writes.push(value);return new Promise(resolve=>{finishCopy=resolve;});}}}}),before=copy(h.api.state.records),workbook=copy(h.api.workbookModel().sheets.map(s=>({...s,rows:s.rows.filter((_,i)=>i!==2)}))),columns=[...h.api.state.selected.contacts];
  h.api.setEmailSelected('second@example.invalid',true);const pending=h.api.copyEmails('all');
  assert.deepEqual([...h.api.state.selectedEmails],['first@example.invalid','second@example.invalid']);assert.deepEqual(copy(h.api.selectedEmailAddresses()),['First@example.invalid','second@example.invalid']);assert.deepEqual(writes,['First@example.invalid; second@example.invalid']);
  assert.deepEqual(copy(h.api.state.records),before);assert.deepEqual(copy(h.api.workbookModel().sheets.map(s=>({...s,rows:s.rows.filter((_,i)=>i!==2)}))),workbook);assert.deepEqual([...h.api.state.selected.contacts],columns);finishCopy();await pending;
 });
 await test('all copy checks only the filtered mailboxes and keeps them checked when automatic copying fails',async()=>{
  const h=ready({navigator:{clipboard:{writeText:async()=>{throw Error('Generated clipboard denial');}}}});h.api.setEmailSelected('First@example.invalid',true);h.api.state.search='Second contact';await h.api.copyEmails('all');
  assert.deepEqual([...h.api.state.selectedEmails],['second@example.invalid']);const area=h.created.find(n=>n.tagName==='TEXTAREA'&&n.id==='email-copy-list');assert(area);assert.equal(area.value,'second@example.invalid');assert(area.selected);h.api.state.search='';assert.deepEqual(copy(h.api.selectedEmailAddresses()),['second@example.invalid']);
 });
 await test('all-copy fallback keeps its original snapshot when the user changes filters and selection during clipboard access',async()=>{
  let rejectCopy;const h=ready({navigator:{clipboard:{writeText:()=>new Promise((resolve,reject)=>{rejectCopy=reject;})}}}),pending=h.api.copyEmails('all');
  assert.equal(h.api.state.selectedEmails.size,2);h.api.state.search='Second contact';h.api.setAllEmailsSelected(false);rejectCopy(Error('Generated clipboard denial'));await pending;
  const area=h.created.find(n=>n.tagName==='TEXTAREA'&&n.id==='email-copy-list');assert(area);assert.equal(area.value,'First@example.invalid; second@example.invalid');assert.equal(h.api.state.selectedEmails.size,0);
 });
 await test('case-variant duplicate contact emails share one selection and retain the first recorded spelling',async()=>{
  const h=ready();assert(h.api.setEmailSelected('first@EXAMPLE.invalid',true));assert.equal(h.api.state.selectedEmails.size,1);assert.deepEqual(copy(h.api.selectedEmailAddresses()),['First@example.invalid']);await h.api.copyEmails('selected');assert.deepEqual(h.writes,['First@example.invalid']);assert(h.api.setEmailSelected('FIRST@example.invalid',false));assert.equal(h.api.state.selectedEmails.size,0);
 });
 await test('select all uses unique valid filtered mailboxes and clearing it selects none',async()=>{
  const h=ready();assert(h.api.setAllEmailsSelected(true));assert.equal(h.api.state.selectedEmails.size,2);assert.deepEqual(copy(h.api.selectedEmailAddresses()),['First@example.invalid','second@example.invalid']);assert(h.api.setAllEmailsSelected(false));assert.equal(h.api.state.selectedEmails.size,0);assert.equal(h.api.setEmailSelected('not an email',true),false);
 });
 await test('hidden selections are pruned by the current contacts filter and do not return when it is cleared',async()=>{
  const h=ready();h.api.setAllEmailsSelected(true);h.api.state.search='Second contact';await h.api.copyEmails('selected');assert.deepEqual(h.writes,['second@example.invalid']);assert.deepEqual([...h.api.state.selectedEmails],['second@example.invalid']);h.api.state.search='';assert.deepEqual(copy(h.api.selectedEmailAddresses()),['second@example.invalid']);
 });
 await test('email selection never changes filtered rows or workbook columns and values',()=>{
  const h=ready(),before=copy(h.api.workbookModel().sheets.map(s=>({...s,rows:s.rows.filter((_,i)=>i!==2)}))),columns=[...h.api.state.selected.contacts];h.api.setEmailSelected('First@example.invalid',true);h.api.setAllEmailsSelected(true);assert.deepEqual(copy(h.api.workbookModel().sheets.map(s=>({...s,rows:s.rows.filter((_,i)=>i!==2)}))),before);assert.deepEqual([...h.api.state.selected.contacts],columns);assert.equal(h.api.visibleRows().length,5);
 });
 await test('busy and roster contexts cannot copy or change email selections',async()=>{
  const h=ready();h.api.setEmailSelected('First@example.invalid',true);h.api.state.busy=true;assert.equal(h.api.setAllEmailsSelected(false),false);assert.equal(h.api.setEmailSelected('second@example.invalid',true),false);await h.api.copyEmails('selected');assert.equal(h.writes.length,0);h.api.state.busy=false;h.api.state.view='roster';assert.equal(h.api.setAllEmailsSelected(false),false);await h.api.copyEmails('all');assert.equal(h.writes.length,0);assert.equal(h.api.state.selectedEmails.size,1);
 });
 await test('an accepted replacement clears email selection without adding it to the imported record',async()=>{
  const h=ready();h.api.setEmailSelected('First@example.invalid',true);await h.api.importFiles([file('New-fictional-report.pdf')],{sample:true});assert.equal(h.api.state.selectedEmails.size,0);assert.equal(h.api.state.records[0].residentId,'New-fictional-report.pdf');assert(!Object.hasOwn(h.api.state.records[0],'selectedEmails'));
 });
 await test('failed import preserves checked email addresses and existing records',async()=>{
  const h=ready({AdmissionIO:{readPdf:async()=>{throw Error('Generated test failure');}}});h.api.setEmailSelected('First@example.invalid',true);const before=copy(h.api.state.records);await h.api.importFiles([file('Failed-fictional-report.pdf')]);assert(h.api.state.selectedEmails.has('first@example.invalid'));assert.deepEqual(copy(h.api.state.records),before);
 });
 await test('cancelling the building prompt preserves checked addresses and loaded records',async()=>{
  const h=ready();h.api.setEmailSelected('First@example.invalid',true);const before=copy(h.api.state.records),pending=h.api.importFiles([file('Cancelled-fictional-report.pdf')]);await flush();const cancel=h.created.find(n=>n.tagName==='BUTTON'&&n.textContent==='Cancel import');assert(cancel);cancel.click();await pending;assert(h.api.state.selectedEmails.has('first@example.invalid'));assert.deepEqual(copy(h.api.state.records),before);
 });
 await test('Undo clears clipboard selection while restoring its prior record snapshot',()=>{
  const h=ready();h.api.state.undo={records:copy(h.api.state.records),warnings:[],sample:false,buildingName:'',reportFacilityKey:''};h.api.setEmailSelected('First@example.invalid',true);h.api.undoLastChange();assert.equal(h.api.state.selectedEmails.size,0);assert.equal(h.api.state.records.length,2);
 });
 await test('clipboard fallback retains the explicitly selected snapshot if filters change while copying',async()=>{
  let rejectCopy;const h=ready({navigator:{clipboard:{writeText:()=>new Promise((resolve,reject)=>{rejectCopy=reject;})}}});h.api.setEmailSelected('First@example.invalid',true);const pending=h.api.copyEmails('selected');h.api.state.search='Second contact';h.api.setAllEmailsSelected(false);rejectCopy(Error('Generated clipboard denial'));await pending;const area=h.created.find(n=>n.tagName==='TEXTAREA'&&n.id==='email-copy-list');assert(area);assert.equal(area.value,'First@example.invalid');assert(area.selected);
 });
 console.log(JSON.stringify({suite:'email-selection',checks,status:'passed'}));
})().catch(error=>{console.error(error.stack);process.exitCode=1;});
