import assert from 'node:assert/strict';
import {test} from 'node:test';
import {createSample} from '../src/sample.mjs';
import {reviewOutcomes,validateStore,dailySeries,periodFor} from '../src/model.mjs';

test('fictional sample demonstrates six mature review comparisons and two recent reviews',()=>{
 for(const outdatedOrders of [false,true]){
  const sample=createSample({outdatedOrders});validateStore(sample);
  const outcomes=reviewOutcomes(sample);
  assert.equal(outcomes.reviewed,8);assert.equal(outcomes.counted,6);
  assert.equal(new Set(sample.reviews.map(review=>review.residentKey)).size,8,'Each saved review belongs to a different fictional resident.');
  assert.equal(new Set(sample.reviews.map(review=>review.savedAt.slice(0,10))).size,8,'Review dates vary between residents.');
  assert.equal(outcomes.pendingRecent,2);assert.equal(outcomes.pendingCoverage,0);
  assert.deepEqual([outcomes.fewer,outcomes.same,outcomes.more],[4,1,1]);
  const decreases=outcomes.rows.filter(row=>row.after<row.before);
  assert.ok(decreases.every(row=>row.before-row.after>=4&&row.after<=row.before*.7),'All four decreases are clear in both absolute and relative counts.');
  assert.ok(outcomes.rows.some(row=>row.after>row.before),'The sample shows more behaviors after review.');
  assert.ok(outcomes.rows.some(row=>row.after===row.before),'The sample shows unchanged behavior counts.');
  assert.ok(outcomes.rows.some(row=>row.after<row.before),'The sample shows fewer behaviors after review.');
  assert.ok(outcomes.rows.every(row=>row.days>=7&&row.days<=30));
  assert.ok(!outcomes.rows.some(row=>['TESTRES08','TESTRES10'].includes(row.resident.pccId)),'The two recent reviews are left out of comparisons.');
 }
});

test('clear sample Outcomes preserve the current 30-day series while adding explicit fictional history',()=>{
 const sample=createSample(),days=dailySeries(sample,periodFor(sample)).days;
 assert.deepEqual(days.map(day=>day.value),[0,2,4,1,3,5,2,4,3,0,5,2,4,2,4,5,2,4,2,3,5,3,4,5,6,7,8,6,7,8]);
 assert.equal(days.reduce((sum,day)=>sum+day.value,0),116);
 const outcomes=reviewOutcomes(sample);
 assert.deepEqual(outcomes.rows.map(row=>[row.resident.pccId,row.before,row.after]),[['TESTRES01',5,11],['TESTRES03',20,12],['TESTRES04',20,11],['TESTRES07',16,8],['TESTRES06',18,9],['TESTRES09',4,4]]);
 assert.ok(sample.behaviors.every(row=>row.documentedBy==='Test User'));
});
