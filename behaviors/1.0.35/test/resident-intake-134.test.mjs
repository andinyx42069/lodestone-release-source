// SPDX-License-Identifier: AGPL-3.0-or-later
// Synthetic names, IDs and CSV rows generated in memory.
import test from 'node:test';
import assert from 'node:assert/strict';
import {File} from 'node:buffer';
import {createStore,setReviewDraft} from '../src/model.mjs';
import {inspectReports,importReportIntake} from '../src/imports.mjs';
import {intakeRows} from '../src/report-intake.mjs';
import {validateFile} from '../src/persistence.mjs';
import {skippedNames} from '../src/resident-intake.mjs';

const pcc='000-x',control='000-X',initial='Stone, Mary',second='Stone-Baker, Mary',third='Stone-Bauer, Mary',fourth='Stone-Bauer, Marie';
const other=[control,'Test, Robin'];
function report(day,rows){
  const header=['Order Listing','Facility: Test Commons','Run Date: 11/'+day+'/2026',
    'Resident Name,Resident Number,Order Summary,Order Category,Order Status,Revision Date,Order Date'];
  return new File([[...header,...rows.map(([id,name],i)=>'"'+name+'",'+id+',Sertraline '+(day+i)+
    ' mg daily,Pharmacy,Active,11/01/2026,11/01/2026')].join('\r\n')],'Test.csv');
}
const listing=(day,name)=>report(day,[[pcc,name],other]);
const reopen=store=>validateFile(JSON.parse(JSON.stringify(store)));
const resident=store=>Object.values(store.residents).find(r=>r.pccId===pcc);
async function add(store,files,decide=()=>[0]){
  const questions=[],copy=structuredClone(store);
  const preview=await inspectReports(store,files,{onIdentityReview:rows=>{
    questions.push(rows.map(row=>row.names));return decide(rows,questions.length);
  }});
  assert.deepEqual(store,copy);
  const result=await importReportIntake(store,preview);
  assert.deepEqual(store,copy);
  return {...result,store:reopen(result.store),questions,receipt:intakeRows(result.reports)};
}
const first=async(name=initial)=>(await add(createStore(),[listing(10,name)])).store;

test('Every new spelling is compared to the current name after save and reopen',async()=>{
  let store=await first();
  const r=resident(store);
  r.longStay=true;setReviewDraft(store,r.key,{note:'Test draft'});
  const transitions=[];
  for(const [index,name] of [second,third,fourth].entries()){
    const pair=[resident(store).name,name],result=await add(store,[listing(index+11,name)]);
    transitions.push(pair);
    assert.deepEqual(result.questions,[[pair]]);
    assert.deepEqual(result.store.identityMatches.map(e=>e.names),transitions);
    assert.equal(resident(result.store).name,name);
    assert.equal(resident(result.store).longStay,true);
    assert.deepEqual(result.store.reviewDrafts,store.reviewDrafts);
    assert.equal(result.receipt.some(row=>row.skippedResidents),false);
    store=result.store;
  }
  const replay=await add(store,[listing(10,initial),listing(11,second),listing(12,third),listing(13,fourth)]);
  assert.equal(replay.questions.length,0);
  assert.equal(resident(replay.store).name,fourth);
  assert.deepEqual(replay.store.identityMatches,store.identityMatches);
  assert.deepEqual(replay.store.orders,store.orders);
});

test('Several selected reports use the preceding decision and never expose earlier aliases',async()=>{
  const result=await add(await first(),[listing(11,second),listing(12,third),listing(13,fourth)]);
  assert.deepEqual(result.questions,[[[initial,second]],[[second,third]],[[third,fourth]]]);
  assert.equal(result.store.orders.length,8);
  assert.equal(resident(result.store).name,fourth);
  assert.equal(result.receipt.some(row=>row.skippedResidents),false);
});

test('Declining the first change leaves the original comparison for the next file',async()=>{
  const result=await add(await first(),[listing(11,second),listing(12,third)],(_,i)=>i===1?[]:[0]);
  assert.deepEqual(result.questions,[[[initial,second]],[[initial,third]]]);
  assert.equal(result.store.orders.length,5);
  assert.equal(resident(result.store).name,third);
  assert.equal(JSON.stringify(result.store).includes(second),false);
  assert.deepEqual(result.receipt.flatMap(r=>r.skippedResidents??[]),[{pcc,saved:initial,reported:[second]}]);
});

test('Cancel on the second question abandons the first answer and all staged work',async()=>{
  const old=await first(),copy=structuredClone(old);
  await assert.rejects(add(old,[listing(11,second),listing(12,third)],(_,i)=>i===1?[0]:null),e=>e.name==='AbortError');
  assert.deepEqual(old,copy);
});

test('An old alias cannot make two changed fields eligible for a new link',async()=>{
  const saved=(await add(await first(),[listing(11,second)])).store;
  const result=await add(saved,[listing(12,'Stone, Robin')]);
  assert.equal(result.questions.length,0);
  assert.equal(result.store.orders.length,5);
  assert.deepEqual(result.receipt.flatMap(r=>r.skippedResidents??[]),[{pcc,saved:second,reported:['Stone, Robin']}]);
});

for(const [a,b,c] of [
  ['Test, Robin Jr.','Test, Robin','Test, Robin Sr.'],
  ['Test, Robin James','Test, Robin','Test, Robin Jane'],
  ['Test, Robin J.','Test, Robin','Test, Robin K.']
])test('A missing qualifier cannot bridge '+a+' and '+c,async()=>{
  const saved=(await add(await first(a),[listing(11,b)])).store;
  const result=await add(saved,[listing(12,c)]);
  assert.equal(result.questions.length,0);
  assert.equal(result.store.orders.length,5);
  assert.equal(resident(result.store).name,b);
  assert.deepEqual(result.receipt.flatMap(r=>r.skippedResidents??[]),[{pcc,saved:b,reported:[c]}]);
});

test('Mixed skipped IDs include the saved name and each report name only in the intake receipt',async()=>{
  const saved=(await add(createStore(),[report(10,[[pcc,initial],['a','Test, Lee Jr.'],['b','Test, Alex'],other])])).store;
  const rows=[[pcc,second],['a','Test, Lee Sr.'],['b','Other, Jay'],['m','Multiple, Pat'],['m','Multiple, Taylor'],['m','Multiple, Ray'],['m','Multiple, Pat'],other];
  const result=await add(saved,[report(11,rows)],()=>[]);
  assert.deepEqual(result.questions,[[[initial,second]]]);
  assert.equal(result.store.orders.length,5);
  const expected=[{pcc,saved:initial,reported:[second]},{pcc:'a',saved:'Test, Lee Jr.',reported:['Test, Lee Sr.']},
    {pcc:'b',saved:'Test, Alex',reported:['Other, Jay']},{pcc:'m',saved:null,reported:['Multiple, Pat','Multiple, Taylor','Multiple, Ray']}];
  assert.deepEqual(result.receipt.flatMap(r=>r.skippedResidents??[]),expected);
  for(const row of expected)for(const name of row.reported)assert.ok(!JSON.stringify(result.store).includes(name));
  assert.deepEqual(skippedNames(expected[0]),['Resident ID '+pcc,'Saved name '+initial,'On report '+second]);
  assert.deepEqual(skippedNames(expected[3]).slice(0,2),['Resident ID m','No saved name']);
});

test('A completely skipped file still identifies the resident and every conflicting source name',async()=>{
  const saved=await first();
  const result=await add(saved,[report(11,[[pcc,second],[pcc,third],[pcc,second]])]);
  assert.equal(result.added,0);assert.equal(result.questions.length,0);
  assert.deepEqual(result.store,saved);
  assert.deepEqual(result.receipt[0].skippedResidents,[{pcc,saved:initial,reported:[second,third]}]);
});
