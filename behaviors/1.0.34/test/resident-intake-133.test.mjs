// SPDX-License-Identifier: AGPL-3.0-or-later
// Authored synthetic reports, generated locally in memory.
import test from 'node:test';
import assert from 'node:assert/strict';
import {File} from 'node:buffer';
import {registerHooks} from 'node:module';
import {deferNameCheck} from '../scripts/resident-intake.mjs';
import {buildOrderListingGeometryDocument,orderListingPdfBytes} from './helpers/orders-fixtures-v15.mjs';

// Use the same guarded geometry transformation as the browser bundle.
const hooks=registerHooks({load(url,context,load){
  const result=load(url,context),kind=/vendor\/report-engine\/dist\/parse\/(prn|order)Geometry\.js$/.exec(url)?.[1];
  return kind?{...result,source:deferNameCheck(String(result.source),kind==='prn')}:result;
}});
const {inspectReports,importReportIntake}=await import('../src/imports.mjs');
hooks.deregister();
const {buildPrnGeometryDocument,prnGeometryPdfBytes}=await import('./helpers/prn-fixtures-v14.mjs');
const {createStore,setReviewDraft,covered,mergeReports,residentKey}=await import('../src/model.mjs');
const {validateFile}=await import('../src/persistence.mjs');
const {checkBatch,finalizeIdentity}=await import('../src/resident-intake.mjs');
const site='Test Commons',pcc='00X-1',control='00x-1',before='Example, Drew',after='Example-West, Drew',other='Test, Ellis';
function listing(name,day=11,{facility=site,second=true,extra=[]}={}){
  return new File([['Order Listing','Facility: '+facility,'Run Date: 11/'+day+'/2026',
    'Resident Name,Resident Number,Order Summary,Order Category,Order Status,Revision Date,Order Date',
    ...[[pcc,name],...(second?[[control,other]]:[]),...extra].map(([id,n],i)=>
      '"'+n+'",'+id+',Sertraline '+(day+i)+' mg daily,Pharmacy,Active,11/01/2026,11/01/2026')
  ].join('\r\n')],'Test.csv');
}
const reopen=store=>validateFile(JSON.parse(JSON.stringify(store)));
const find=(store,id=pcc)=>Object.values(store.residents).find(r=>r.pccId===id);
async function add(store,files,yes=false){
  const original=structuredClone(store),questions=[];
  const preview=await inspectReports(store,files,{onIdentityReview:rows=>{
    questions.push(...rows);return yes?rows.map((r,i)=>i):[];
  }});
  assert.deepEqual(store,original);
  const result=await importReportIntake(store,preview);
  assert.deepEqual(store,original);
  return {...result,questions};
}
const first=async(name=before)=>reopen((await add(createStore(),[listing(name)])).store);
for(const [prior,current] of [[before,after],['Example, Jon','Example, John'],['de la Test, Drew','Dru de la Test']]){
  test('A changed first or last name asks once and preserves existing work for '+current,async()=>{
    const old=await first(prior),r=find(old);
    r.longStay=true;setReviewDraft(old,r.key,{note:'Test draft'});
    const result=await add(old,[listing(current,12),listing(current,13)],true);
    assert.deepEqual(result.questions,[{building:site,pcc,names:[prior,current]}]);
    const next=reopen(result.store);
    assert.equal(next.orders.length,6);assert.equal(next.identityMatches.length,1);
    assert.equal(find(next).name,current);assert.equal(find(next).longStay,true);
    assert.deepEqual(old.reviewDrafts,next.reviewDrafts);
    const again=await add(next,[listing(prior,10)]);
    assert.equal(again.questions.length,0);assert.equal(find(again.store).name,current);
    assert.equal(find(again.store,control).name,other);
  });
}
for(const [prior,current] of [['Example, Drew Jr.','Example, Drew Sr.'],['Example, Drew','Other, Pat'],
  ['Example, Drew M.','Example, Drew J.'],['Example, Drew James','Example, Drew Jane']]){
  test('Contradictory identities are skipped without a link option for '+current,async()=>{
    const old=await first(prior);
    const {questions,store,reports}=await add(old,[listing(current,13)],true);
    assert.equal(questions.length,0);assert.equal(store.orders.length,3);
    assert.equal(store.orders.filter(r=>r.residentKey===find(store).key).length,1);
    assert.equal(find(store).name,prior);
    assert.match(reports[0].identityNotice,/1 row skipped/);
    assert.ok(!JSON.stringify(store).includes(current));
  });
}
test('A partial import keeps other IDs and can be retried without duplication',async()=>{
  const old=await first(),file=listing(after,13);
  const partial=await add(old,[file]);
  assert.equal(partial.questions.length,1);
  assert.equal(partial.store.orders.length,3);
  assert.equal(partial.store.identityMatches,undefined);
  assert.equal(covered(partial.store,'orders','2026-11-13',find(old).key),false);
  const repaired=await add(reopen(partial.store),[file],true);
  assert.equal(repaired.store.orders.length,4);assert.equal(repaired.store.coverageGaps,undefined);
  assert.equal(find(repaired.store).name,after);
  assert.equal((await add(reopen(repaired.store),[file])).questions.length,0);
});
test('An all-held import, a different building and cancellation do not write',async()=>{
  const old=await first();
  const held=await add(old,[listing(after,13,{second:false})]);
  assert.equal(held.added,0);assert.equal(held.store,old);
  assert.match(held.reports[0].problem.message,/1 row skipped/);
  const wrong=await add(old,[listing(after,13,{facility:'Test Annex'})],true);
  assert.equal(wrong.added,0);assert.equal(wrong.questions.length,0);
  const saved=structuredClone(old);
  await assert.rejects(inspectReports(old,[listing(after,13)],{onIdentityReview:()=>null}),e=>e.name==='AbortError');
  assert.deepEqual(old,saved);
});
test('A contradiction inside one report cannot be repaired by a third spelling',async()=>{
  const result=await add(createStore(),[listing(before,12,{extra:[[pcc,after],[pcc,before]]})],true);
  assert.equal(result.questions.length,0);assert.equal(result.store.orders.length,1);
  assert.equal(find(result.store),undefined);
  assert.match(result.reports[0].identityNotice,/3 rows skipped/);
});
test('Approvals are scoped to reviewed spellings and building and validated on reopen',async()=>{
  const old=(await add(await first(),[listing(after,13)],true)).store;
  const again=await add(old,[listing('Other, Robin',14)],true);
  assert.equal(again.questions.length,0);assert.equal(find(again.store).name,after);
  for(const patch of [{facility:'other'},{names:[before,'Elsewhere, Pat']},{pcc:'000'}, {at:'invalid'}]){
    const bad=structuredClone(old);Object.assign(bad.identityMatches[0],patch);
    assert.throws(()=>reopen(bad),/name confirmation/);
  }
});
test('A withheld monitoring ID keeps overlapping observations and gains no evidence for the next day',async()=>{
  const store=await first(),r=find(store),k=find(store,control).key;
  const make=(name,day)=>({facility:store.facility,residents:[{pccId:pcc,key:r.key,name},{pccId:control,key:k,name:other}],
    behaviors:[r.key,k].map(key=>({residentKey:key,key:key+'|'+day,date:day,time:'08:00',behaviors:['Test behavior'],interventions:[]})),
    coverage:{behaviors:[{from:'2026-11-11',to:day}]}});
  const old=mergeReports(store,make(before,'2026-11-11'));
  const decision=checkBatch(old,make(after,'2026-11-12'),'behaviors');
  const next=finalizeIdentity(mergeReports(old,decision.batch),old,decision,'behaviors');
  assert.deepEqual(next.behaviors.find(x=>x.residentKey===r.key),old.behaviors[0]);
  assert.equal(covered(next,'behaviors','2026-11-11',r.key),true);
  assert.equal(covered(next,'behaviors','2026-11-12',r.key),false);
  assert.equal(covered(next,'behaviors','2026-11-12',k),true);
  const bad=structuredClone(next);bad.coverageGaps[0].from='bad';
  assert.throws(()=>reopen(bad),/coverage gap/);
});
function mixedPdf(kind){
  const prn=kind==='prn';
  const doc=prn?buildPrnGeometryDocument({pageCount:7,rowsPerPage:2}):buildOrderListingGeometryDocument({rowsPerPage:3});
  for(const page of doc.pages)for(const item of page.textItems){
    if(prn){
      if(item.y===82)item.text='12/14/2026 - 12/14/2026';
      if(item.text.startsWith('Effective Start Date'))item.text='Effective Start Date: 11/01/2026 08:00';
      if(![150,240].includes(item.y))continue;
      const i=(page.pageNumber-1)*2+Number(item.y===240);
      if(item.x===24)item.text=(i===0?before:i===1?after:other)+' ('+(i<2?pcc:control)+')';
      if(item.x===500)item.text='12/14/2026 12:'+String(i+10);
    }else{
      item.text=item.text.replace('Test, Resident 001',before).replace('Test, Resident 002',after).replace('Test, Resident 003',other)
        .replace(/00test-001\.a/i,pcc).replace('00TEST-003.A',control);
    }
  }
  return new File([(prn?prnGeometryPdfBytes:orderListingPdfBytes)(doc)],'Test.pdf',{type:'application/pdf'});
}
for(const family of ['orders','prn'])test('A mixed-name '+family+' PDF retains the unchanged resident rows',async()=>{
  const result=await add(createStore(),[mixedPdf(family)],true);
  assert.equal(result.added,1,JSON.stringify(result.reports[0].problem));
  assert.equal(result.questions.length,0);assert.match(result.reports[0].identityNotice,/2 rows skipped/);
  assert.deepEqual(result.reports[0].skippedResidents,[{pcc,saved:null,reported:[before,after]}]);
  assert.equal(result.store[family].length,family==='prn'?12:1);
  assert.equal(find(result.store),undefined);
  assert.ok(result.store[family].every(row=>row.residentKey===residentKey(result.store.facility.id,control)));
  reopen(result.store);
});
