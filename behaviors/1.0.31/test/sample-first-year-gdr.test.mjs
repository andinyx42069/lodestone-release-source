import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import test from 'node:test';
import {createSample} from '../src/sample.mjs';
import {psychotropics,residentKey,validateStore} from '../src/model.mjs';

const digest=value=>createHash('sha256').update(JSON.stringify(value)).digest('hex');
const restore127SampleAdditions=sample=>{
  const key=n=>residentKey(sample.facility.id,`TESTRES${String(n).padStart(2,'0')}`);
  // Reverse the authorized .29 Filters date before the preserved .28/.27 inverses.
  assert.deepEqual(sample.coverage.alerts,[{from:'2026-11-08',to:'2026-11-14'}]);sample.coverage.alerts=[{from:'2026-11-01',to:'2026-11-14'}];
  // Reverse only the V2/alert additions, then the authored .27 additions, for the preserved complete .7 byte proofs.
  assert.equal(sample.version,2);assert.equal(sample.alerts.length,11);assert.deepEqual(sample.coverage.alerts,[{from:'2026-11-01',to:'2026-11-14'}]);assert.deepEqual(sample.settings.alertRoles,{'Hitting Others: social work review':'social-work'});
  sample.version=1;delete sample.alerts;delete sample.coverage.alerts;delete sample.settings.alertRoles;
  sample.orders=sample.orders.filter(row=>!(row.residentKey===key(1)&&row.drugName==='Trazodone'&&row.prn)&&!(row.residentKey===key(11)&&row.drugName==='Lorazepam'&&row.prn));
  assert.equal(sample.prn.length,14);sample.prn=sample.prn.filter(row=>Number(row.key.slice('sample-prn-'.length))<=6);assert.equal(sample.prn.length,6);
  assert.deepEqual(sample.coverage.prn,[{from:'2026-08-29',to:'2026-11-14'}]);sample.coverage.prn=[{from:'2026-11-01',to:'2026-11-14'}];
  const labels=new Map([['Provide Comfort(massage, reposition, heat/cold)','Provide Comfort'],['Redirect','Redirect and Reapproach'],['Provide Calm Environment (low lighting, quiet)','Provide Calm Environment'],['Remove from Situation/Ensure Resident Safety','Remove from Situation']]);
  for(const row of sample.behaviors)for(const attempt of row.interventions)if(labels.has(attempt.name))attempt.name=labels.get(attempt.name);
  for(const row of sample.orders){
    assert.equal(row.orderDate,row.revisionDate);assert.ok(row.orderDates);delete row.orderDate;delete row.orderDates;
    if(['Buspirone','Risperidone'].includes(row.drugName)){assert.equal(row.frequency,'twice per day');row.frequency='twice daily';row.orderText=row.orderText.replace('twice per day','twice daily');}
  }
  for(const row of sample.reviews){assert.equal(row.investigated.other,false);assert.equal(row.otherCause,'');delete row.investigated.other;delete row.otherCause;}
  return sample;
};
const restoreLegacyGeneratedKeys=sample=>{
  restore127SampleAdditions(sample);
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

test('sample retains the requested later Risperidone order and reverses only authorized additions for historical byte proofs',()=>{
  const sample=createSample(),key=residentKey(sample.facility.id,'TESTRES07');validateStore(sample);
  const matching=sample.orders.filter(row=>row.drugName==='Risperidone');assert.equal(matching.length,1);assert.equal(sample.residents[key].firstOrderListingDate,'2026-10-02');assert.equal(Object.values(sample.residents).filter(r=>r.firstOrderListingDate!==undefined).length,1);
  assert.deepEqual(matching[0],{
    residentKey:key,drugName:'Risperidone',medicationKey:'risperidone',strength:'0.25 mg',frequency:'twice per day',prn:false,
    revisionDate:'2026-10-20',orderDate:'2026-10-20',orderDates:{'2026-11-14':'2026-10-20'},snapshotDate:'2026-11-14',seenOn:['2026-11-14'],
    psychotropicClass:'antipsychotic',status:'Active',orderText:'Risperidone 0.25 mg twice per day',
    key:`${key}|Risperidone 0.25 mg twice per day|2026-10-20|"Active"`,
  });
  assert.ok(!sample.prn.some(row=>row.drugName==='Risperidone'));
  assert.ok(!sample.marks.some(row=>row.drugKey==='risperidone'));
  const inverse=structuredClone(sample);inverse.orders=inverse.orders.filter(row=>row.drugName!=='Risperidone');delete inverse.residents[key].firstOrderListingDate;
  assert.equal(digest(restoreLegacyGeneratedKeys(inverse)),'39cf4d79e4e8bf068c4151a7542be770db1b9cd8e2bf9dc23c4a84ee00347ecd','Reversing the explicit .28 and .27 sample additions and removing the Risperidone order/baseline, Started marks and derived key changes restores the complete accepted1.0.7 sample.');
  assert.equal(digest(restoreLegacyGeneratedKeys(createSample({outdatedOrders:true}))),'b84a19a78bb4b7b1023cc2b6a2fab0cd0966747bb3b7950a32872394ea0c1b79','The Oct2-only sample facts stay exact after reversing the explicit .28 and .27 sample additions and derived key changes.');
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
