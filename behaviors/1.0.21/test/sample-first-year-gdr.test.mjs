import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import test from 'node:test';
import {createSample} from '../src/sample.mjs';
import {psychotropics,residentKey,validateStore} from '../src/model.mjs';

const digest=value=>createHash('sha256').update(JSON.stringify(value)).digest('hex');
const restoreLegacyGeneratedKeys=sample=>{
  assert.equal(sample.marks.filter(mark=>mark.type==='started').length,3);
  sample.marks=sample.marks.filter(mark=>mark.type!=='started');
  // Loading derives the generic key; remove only that field for the old-byte proof.
  for(const row of [...sample.orders,...sample.prn])delete row.medicationKey;
  for(const row of sample.orders){
    assert.equal(row.status,'Active');assert.equal(row.pccOrderId,undefined);
    row.key=`${row.residentKey}|${row.orderText.trim()}|${row.revisionDate??''}`;
  }
  return sample;
};

test('sample adds only the requested later Risperidone order for Test Resident07',()=>{
  const sample=createSample(),key=residentKey(sample.facility.id,'TESTRES07');validateStore(sample);
  const matching=sample.orders.filter(row=>row.drugName==='Risperidone');assert.equal(matching.length,1);assert.equal(sample.residents[key].firstOrderListingDate,'2026-10-02');assert.equal(Object.values(sample.residents).filter(r=>r.firstOrderListingDate!==undefined).length,1);
  assert.deepEqual(matching[0],{
    residentKey:key,drugName:'Risperidone',medicationKey:'risperidone',strength:'0.25 mg',frequency:'twice daily',prn:false,
    revisionDate:'2026-10-20',snapshotDate:'2026-11-14',seenOn:['2026-11-14'],
    psychotropicClass:'antipsychotic',status:'Active',orderText:'Risperidone 0.25 mg twice daily',
    key:`${key}|Risperidone 0.25 mg twice daily|2026-10-20|"Active"`,
  });
  assert.ok(!sample.prn.some(row=>row.drugName==='Risperidone'));
  assert.ok(!sample.marks.some(row=>row.drugKey==='risperidone'));
  const inverse=structuredClone(sample);inverse.orders=inverse.orders.filter(row=>row.drugName!=='Risperidone');delete inverse.residents[key].firstOrderListingDate;
  assert.equal(digest(restoreLegacyGeneratedKeys(inverse)),'39cf4d79e4e8bf068c4151a7542be770db1b9cd8e2bf9dc23c4a84ee00347ecd','Removing the new order and its explicit resident baseline, then removing derived medication keys and reversing generated order key formatting, restores the complete accepted1.0.7 sample.');
  assert.equal(digest(restoreLegacyGeneratedKeys(createSample({outdatedOrders:true}))),'b84a19a78bb4b7b1023cc2b6a2fab0cd0966747bb3b7950a32872394ea0c1b79','The Oct2-only sample facts stay exact after removing derived medication keys and reversing generated order key formatting.');
});

test('sample later Risperidone prompts for a manual start without changing the sample records',()=>{
  const sample=createSample(),key=residentKey(sample.facility.id,'TESTRES07'),view=psychotropics(sample),row=view.rows.find(row=>row.residentKey===key&&row.drugName==='Risperidone');
  assert.ok(row);assert.equal(row.startedKnown,false);assert.equal(row.started,null);assert.equal(row.firstSeenDate,'2026-11-14');
  assert.equal(row.gdr,null);
  assert.deepEqual(row.flags.map(flag=>({type:flag.type,label:flag.label,tone:flag.tone,counted:flag.counted})),[
    {type:'no-start-date',label:'No start date',tone:'grey',counted:false},
  ]);
  const inverse=structuredClone(sample);inverse.orders=inverse.orders.filter(item=>item.drugName!=='Risperidone');
  assert.equal(view.watch,psychotropics(inverse).watch);assert.equal(view.noStartDate,psychotropics(inverse).noStartDate+1);assert.equal(view.needAction,psychotropics(inverse).needAction);
});
