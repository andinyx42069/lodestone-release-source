// SPDX-License-Identifier: AGPL-3.0-or-later
import test from 'node:test';
import assert from 'node:assert/strict';
import {createSample} from '../src/sample.mjs';
import {followUpForEntries} from '../src/model.mjs';
import {followUpHtml,behaviorFollowUpPrintHtml} from '../src/follow-up-view.mjs';
import {mountManual} from './helpers/ui-manual-116.mjs';

const entry=(s,id,date)=>s.behaviors.find(row=>s.residents[row.residentKey].pccId===id&&row.date===date);
const report=(s,row)=>behaviorFollowUpPrintHtml(s,[row],{from:row.date,to:row.date});

test('print includes all filtered rows on first page and retains the active scope',async t=>{
 const s=createSample(),ui=mountManual(s,{view:'behavior-log',status:{sample:false,fileName:'Test Behaviors.json'}});
 t.after(()=>ui.restore());
 let printed='';
 window.scrollTo=()=>{};
 document.body={appendChild(node){printed=node.innerHTML;},classList:{add(){},remove(){}}};
 document.createElement=()=>({remove(){}});
 window.print=()=>{};
 assert.equal((ui.host.html.match(/<tr data-log-entry=/g)??[]).length,100);
 await ui.click({action:'print-follow-up'});
 assert.equal((printed.match(/class="print-when"/g)??[]).length,115);
 assert.match(printed,/115 rows · 115 entries · No Behaviors Observed hidden/);
 ui.windowListeners.get('afterprint')();
 await ui.click({logFilter:'noFollowUp'});await ui.click({action:'print-follow-up'});
 assert.match(printed,/No follow-up · No Behaviors Observed hidden/);
 assert.equal((printed.match(/class="print-when"/g)??[]).length,s.behaviors.filter(row=>followUpForEntries(s,row).hasGap).length);
});

test('Nov 10 PRN and intervention outcomes remain distinct in print and on screen',()=>{
 const s=createSample(),row=entry(s,'TESTRES05','2026-11-10');
 const printed=report(s,row);
 assert.match(printed,/Meaningful Activity · Unable to determine/);
 for(const html of [printed,followUpHtml(followUpForEntries(s,row),row)]){
  assert.match(html,/PRN 11:00 PM[^]*Zolpidem[^]*30 min before behavior entry[^]*PRN result · Effective[^]*Same shift · link unknown/);
 }
});

test('Nov 14 nursing note does not close the second nursing alert',()=>{
 const s=createSample(),row=entry(s,'TESTRES02','2026-11-14'),facts=followUpForEntries(s,row);
 for(const html of [followUpHtml(facts,row),report(s,row)]){
  assert.match(html,/Nursing[^]*9:40 AM[^]*Social work[^]*1:15 PM[^]*Nursing · No note/);
  assert.ok(html.includes(facts.gaps[0].alerts[0].description));
 }
});

test('same minute, previous day and uncertain order never imply an intervention sequence',()=>{
 const s=createSample(),row=entry(s,'TESTRES05','2026-11-10'),facts=followUpForEntries(s,row);
 const render=(time,date=row.date,unknownEntryCount=0)=>followUpHtml({...facts,unknownEntryCount,prn:[{...facts.prn[0],time,date}]},row);
 assert.match(render('23:30'),/Same minute · order unknown/);
 assert.match(render('00:20','2026-11-11'),/Nov 11 12:20 AM[^]*After behavior entry/);
 assert.match(render('23:03',row.date,1),/Order unknown/);
 assert.match(render(null),/time unknown[^]*Order unknown/);
});
