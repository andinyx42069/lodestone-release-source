import test from 'node:test';
import assert from 'node:assert/strict';
import * as Model from '../src/model.mjs';
import {createSample} from '../src/sample.mjs';
import {SECURITY_ROWS,SOURCES} from '../src/ui-content.mjs';
import {validateFile,parseBuildingFile} from '../src/persistence.mjs';
import {manualUiStore,mountManual} from './helpers/ui-manual-116.mjs';

const HELP='Admission date if they came in on it. Otherwise the date it was started. Check the pharmacy GDR log or PCC order history.';
const rowFor=(store,index=0)=>Model.psychotropics(store).rows.find(row=>row.residentKey.endsWith('TESTRES'+String(index+1).padStart(2,'0')));

test('audit 1: Started opens blank, picking it clears the date, other marks retain their default, and blank never asks the author or writes',async()=>{
 let authors=0;const h=mountManual(manualUiStore(),{onEnsureUser:async()=>{authors++;return 'Test Nurse 01';}});
 try{
  const row=rowFor(h.app.getStore());await h.click({markResident:row.residentKey,markDrug:row.drugKey});
  assert.equal(h.node('mark-type').value,'started');assert.equal(h.node('mark-date').value,'');
  await h.submit('mark-form');assert.equal(h.node('mark-status').textContent,'Choose a date.');assert.equal(authors,0);assert.equal(h.changes,0);assert.equal(h.node('mark-date'),document.activeElement);assert.equal(h.node('mark-dialog').open,true);
  let prevented=false;h.listeners.get('invalid')({target:h.node('mark-date'),preventDefault(){prevented=true;}});assert.equal(prevented,true);
  h.node('mark-type').value='gdr-attempt';await h.listeners.get('change')({target:{id:'mark-type',value:'gdr-attempt',dataset:{}}});assert.equal(h.node('mark-date').value,'2026-12-13');
  h.node('mark-date').value='2026-11-02';h.node('mark-type').value='gdr-contraindicated';await h.listeners.get('change')({target:{id:'mark-type',value:'gdr-contraindicated',dataset:{}}});assert.equal(h.node('mark-date').value,'2026-11-02');
  h.node('mark-type').value='started';await h.listeners.get('change')({target:{id:'mark-type',value:'started',dataset:{}}});assert.equal(h.node('mark-date').value,'');
  const prn=rowFor(h.app.getStore(),3);await h.click({markResident:prn.residentKey,markDrug:prn.drugKey});assert.equal(h.node('mark-type').value,'gdr-attempt');assert.equal(h.node('mark-date').value,'2026-12-13');
 }finally{h.restore();}
});

test('audit 2/5: quiet flags are in At a glance, all three hover targets use the exact help, and dashboard routes to the selected medication Add or Mark',async()=>{
 const store=manualUiStore(),quiet=rowFor(store),started=rowFor(store,1);Model.addMark(store,{residentKey:started.residentKey,drugKey:started.drugKey,type:'started',date:'2026-09-19',author:'Test Nurse 01'},{today:'2026-12-14'});
 const h=mountManual(store),oldCss=Object.getOwnPropertyDescriptor(globalThis,'CSS'),oldRaf=globalThis.requestAnimationFrame;let scheduled;
 try{
  globalThis.CSS={escape:value=>value};globalThis.requestAnimationFrame=fn=>{scheduled=fn;};
  const original=h.host.querySelector.bind(h.host),calls=[];let button={dataset:{markResident:quiet.residentKey,markDrug:quiet.drugKey},focus(){calls.push('focus');}};
  h.host.querySelector=selector=>selector.startsWith('[data-medication-resident=')?{scrollIntoView(){calls.push('scroll');},querySelector(){return button;}}:original(selector);
  await h.click({resident:quiet.residentKey,surface:'psychotropics',medicationDrug:quiet.drugKey});scheduled?.();
  assert.ok(h.host.html.includes(`data-resident-history="${quiet.residentKey}" open`));assert.ok(/Psychotropics:<\/b> Sertraline · [\s\S]*No start date/.test(h.host.html));
  assert.deepEqual(calls,['scroll','focus']);assert.equal(h.host.html.split(HELP).length-1>=3,true);assert.match(h.host.html,/data-medication-drug=/);assert.match(h.host.html,/data-mark-started[^>]*aria-describedby=/);
  calls.length=0;button={dataset:{markResident:started.residentKey,markDrug:started.drugKey},focus(){calls.push('focus');}};await h.click({resident:started.residentKey,surface:'psychotropics',medicationDrug:started.drugKey});scheduled?.();assert.deepEqual(calls,['scroll','focus']);
 }finally{globalThis.requestAnimationFrame=oldRaf;if(oldCss)Object.defineProperty(globalThis,'CSS',oldCss);else delete globalThis.CSS;h.restore();}
});

test('audit 7: sample adds exactly three Started marks with first-year, yearly-due and overdue examples and retains quiet Risperidone',()=>{
 const sample=createSample(),rows=Model.psychotropics(sample).rows;assert.equal(sample.marks.filter(mark=>mark.type==='started').length,3);
 const byName=name=>rows.find(row=>row.drugName===name&&!row.prn&&(name==='Risperidone'||row.started));assert.match(byName('Sertraline').flags.map(flag=>flag.label).join(' '),/GDR 1 of 2 due by/);assert.match(byName('Buspirone').flags.map(flag=>flag.label).join(' '),/GDR due by/);assert.match(byName('Trazodone').flags.map(flag=>flag.label).join(' '),/GDR overdue since/);assert.deepEqual(byName('Risperidone').flags.map(flag=>flag.type),['no-start-date']);
 assert.equal(Object.values(sample.residents).every(resident=>/^Test, Resident \d\d$/.test(resident.name)),true);
});

test('audit 9: clinical copy is shorter plain language and preserves clinical names and check dates',()=>{
 const paragraph=SECURITY_ROWS.find(([title])=>title==='Clinical rule sources')[1];assert.doesNotMatch(paragraph,/approved 1\.0\.16 brief|V1 day-count|supplied indication keywords/);assert.equal(paragraph.length<2100,true);
 for(const phrase of ['December 11, 2026','December 8, 2026','December 6, 2026','December 14, 2026','CMS RAI v1.20.11','October 1, 2026','QM v17.0','N034.02','2026 v18.0','QSO-25-14-NH','April 28, 2025','F605','E0200','E1100','GDR','PRN','AMDA'])assert.ok(paragraph.includes(phrase),phrase);
 assert.ok(SOURCES.length>0);
});

test('audit 10: Started hover uses the entry date without names, respects the toggle and preserves the entry date across save/reopen',async()=>{
 let store=manualUiStore();const row=rowFor(store);Model.addMark(store,{residentKey:row.residentKey,drugKey:row.drugKey,type:'started',date:'2026-09-19',author:'Test Nurse 01'},{today:'2026-12-14'});
 store=parseBuildingFile(JSON.stringify(validateFile(store)));assert.equal(store.marks.at(-1).enteredOn,'2026-12-14');store.settings.showNames=false;
 const h=mountManual(store);try{await h.open(row.residentKey);assert.match(h.host.html,/Entered Dec 14/);assert.doesNotMatch(h.host.html,/Entered by Test Nurse 01/);assert.doesNotMatch(h.host.html,/Entered Sep 19/);
  const named=structuredClone(h.app.getStore());named.settings.showNames=true;h.app.updateStore(named);assert.match(h.host.html,/Entered by Test Nurse 01\./);
  const legacy=structuredClone(named);legacy.settings.showNames=false;delete legacy.marks.at(-1).enteredOn;h.app.updateStore(legacy);assert.match(h.host.html,/Entry date not recorded\./);assert.doesNotMatch(h.host.html,/Entered by Test Nurse 01/);
 }finally{h.restore();}
});

test('audit 11: Instructions scrolling table is a named keyboard target',()=>{
 const h=mountManual(manualUiStore(),{view:'instructions'});try{assert.match(h.host.html,/<div class="table-scroll" tabindex="0" role="region" aria-label="Report instructions table">/);}finally{h.restore();}
});
