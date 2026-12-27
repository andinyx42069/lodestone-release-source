// SPDX-License-Identifier: AGPL-3.0-or-later
// Fictional in-memory reports and a serialized building-file round trip.
import test from 'node:test';
import assert from 'node:assert/strict';
import {File} from 'node:buffer';
import * as M from '../src/model.mjs';
import {createSample} from '../src/sample.mjs';
import {inspectReports,importReportIntake} from '../src/imports.mjs';
import {parseBuildingFile} from '../src/persistence.mjs';

const facility={id:'TEST',name:'Lodestone Commons'};
const date=day=>'2026-11-'+day, key=n=>M.residentKey(facility.id,'TESTRES0'+n);
const reopen=store=>parseBuildingFile(JSON.stringify(store));
function batch(n,from,to,description='Pacing'){
 const person={key:key(n),name:'Test, Resident 0'+n,pccId:'TESTRES0'+n};
 const row={residentKey:person.key,date:date(to),time:'08:00',behaviors:[description],interventions:[],key:'Test-'+n+'-'+to};
 return {facility,residents:[person],behaviors:[row],coverage:{behaviors:[{from:date(from),to:date(to)}]}};
}
test('Omitted residents keep observations and never borrow coverage in either import order',()=>{
 for(const reverse of [false,true]){
  const inputs=[batch(1,10,12),batch(2,12,14)];
  if(reverse)inputs.reverse();
  let s=M.createStore();
  for(const input of inputs)s=reopen(M.mergeReports(s,input));
  assert.equal(s.behaviors.length,2);
  assert.equal(s.coverageGaps.length,2);
  for(const [n,from,to] of [[1,10,12],[2,12,14]]){
   const facts=M.sectionE(s,key(n),date(14));
   assert.deepEqual(facts.coverageRanges,[{from:date(from),to:date(to)}]);
   for(const day of [10,11,12,13,14])
    assert.equal(M.covered(s,'behaviors',date(day),key(n)),day>=from&&day<=to);
  }
  const previous=structuredClone(s.behaviors.find(r=>r.residentKey===key(2)));
  s.coverage.prn=[{from:date(14),to:date(14)}];
  const dose={residentKey:key(1),date:date(14),time:'09:00',psychotropicClass:'antipsychotic'};
  assert.equal(M.nonDrugCheck(s,dose).reason,'missing-behavior');
  const corrected=batch(1,12,14,'Hitting Others');
  s=reopen(M.mergeReports(s,corrected));
  assert.deepEqual(s.behaviors.find(r=>r.residentKey===key(2)),previous);
  assert.deepEqual(s.behaviors.filter(r=>r.residentKey===key(1)).map(r=>r.behaviors),[['Hitting Others']]);
  assert.equal(M.nonDrugCheck(s,dose).timing,'none');
  assert.deepEqual(s.coverageGaps,[{family:'behaviors',pcc:'TESTRES02',from:date(10),to:date(11)}]);
  assert.deepEqual(reopen(M.mergeReports(s,corrected)),s);
 }
});

async function listing(store,name,day='13'){
 const lines=['Order Listing','Facility: Lodestone Commons','Run Date: 11/'+day+'/2026',
  'Resident Name,Resident Number,Order Summary,Order Category,Order Status,Revision Date,Order Date',
  '"'+name+'",TESTRES01,Sertraline 10 mg daily,Pharmacy,Active,11/01/2026,11/01/2026'];
 const questions=[];
 const preview=await inspectReports(store,[new File([lines.join('\r\n')],'Test Listing.csv')],
  {onIdentityReview:rows=>{questions.push(...rows);return [0];}});
 const result=await importReportIntake(store,preview);
 assert.equal(result.added,1);
 return {store:reopen(result.store),questions};
}
test('The same dated listing cannot undo a confirmed change. A newer dated listing can update it.',async()=>{
 const original='Test, Resident A',updated='Test-Updated, Resident A';
 const first=await listing(M.createStore(),original),second=await listing(first.store,updated);
 const resident=result=>Object.values(result.store.residents)[0];
 assert.equal(second.questions.length,1);
 assert.equal(resident(second).name,updated);
 const again=await listing(second.store,original);
 assert.equal(again.questions.length,0);
 assert.equal(resident(again).name,updated);
 assert.deepEqual(again.store.identityMatches,second.store.identityMatches);
 assert.deepEqual(again.store.orders,second.store.orders);
 const newer=await listing(again.store,original,'14');
 assert.equal(newer.questions.length,0);
 assert.equal(resident(newer).name,original);
});

test('A late signature, an unknown clock and an intervention effective later than the dose stay distinct',()=>{
 for(const [time,signature,timing] of [
  ['08:59','22:00','earlier'],['09:00:01','09:03','same-minute'],['','08:00','unknown'],['10:00','10:20','later']
 ]){
  const s=createSample(),dose={...s.prn[0],time:'09:00'};
  const row=s.behaviors.find(r=>!r.condensed&&M.realInterventions(r).length);
  s.behaviors=[{...row,residentKey:dose.residentKey,date:dose.date,time,documentedAt:dose.date+'T'+signature}];
  const result=M.nonDrugCheck(s,dose);
  assert.equal(result.timing,timing);
  assert.equal(result.checked,true);
  assert.equal(Boolean(result.flag),timing!=='earlier');
  assert.doesNotMatch(result.flag?.label??'',/no intervention entry/);
 }
});

test('One PN on an uncleared behavior alert retains the note and the clearance gap',()=>{
 const s=createSample(),row=s.alerts.find(a=>a.actions.some(action=>action.code==='PN'&&action.text));
 s.alerts=[{...row,clearedAt:'',clearedBy:''}];
 const event=s.behaviors.find(r=>r.residentKey===row.residentKey&&r.date===row.date&&r.time===row.time);
 const facts=M.followUpForEntries(reopen(s),event);
 assert.equal(facts.nursing.notes.length,1);
 assert.equal(facts.nursing.status,'not-cleared');
 assert.deepEqual(facts.gaps.map(g=>g.label),['Not cleared']);
});
