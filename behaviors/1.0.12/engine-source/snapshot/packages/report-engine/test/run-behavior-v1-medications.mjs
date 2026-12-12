import assert from 'node:assert/strict';
import { classifyPsychotropic, parseMedicationDetails, parseOrderListingRows, parseOrders, parsePrn, PSYCHOTROPIC_DRUGS } from '../dist/index.js';

for (const [kind, drugs] of Object.entries(PSYCHOTROPIC_DRUGS)) {
  for (const [name, aliases] of Object.entries(drugs)) {
    for (const printed of [name, ...aliases]) {
      assert.equal(classifyPsychotropic(`${printed.toUpperCase()} 25 mg${kind==='mood stabilizer'?' for bipolar disorder':''}`), kind);
      assert.equal(classifyPsychotropic(`x${printed}x`), '');
    }
  }
}
assert.equal(classifyPsychotropic('acetaminophen 325 mg as needed for pain'), '');
assert.equal(classifyPsychotropic('trazodone 25 mg at bedtime for sleep'), 'antidepressant');
assert.equal(classifyPsychotropic('oxazepam 10 mg at bedtime for sleep'), 'antianxiety');
assert.deepEqual(parseMedicationDetails('Quetiapine Fumarate Oral Tablet 25 mg Give one tablet twice a day as needed'), {
  medicationName: 'Quetiapine', medicationKey: 'quetiapine', psychotropicClass: 'antipsychotic',
  strength: '25 mg', frequency: 'twice a day', isPrn: true,
});
assert.equal(parseMedicationDetails('Lorazepam every 6 hours as needed').strength, '');
assert.equal(parseMedicationDetails('Lorazepam as needed, next review in 10 mg').strength, '10 mg');
assert.equal(parseMedicationDetails('Lorazepam 0.5 mg BID PRN').frequency, 'BID');

const ordersText = [
  'Resident Name,Resident Number,Order Summary,Order Category,Order Status,Revision Date',
  '"Test, Resident 01",10001,Quetiapine 50 mg at bedtime,Pharmacy,Active,11/01/2026',
  '"Test, Resident 02",10002,Lorazepam 0.5 mg every 6 hours PRN,Pharmacy,On hold,11/02/2026',
  '"Test, Resident 03",10003,Sertraline 25 mg daily,Pharmacy,Discontinued,11/03/2026',
  '"Test, Resident 04",10004,Zolpidem at bedtime as needed,Pharmacy,Active,11/04/2026',
].join('\n');
const orders = parseOrderListingRows(ordersText);
assert.deepEqual(orders.map(x=>x.psychotropicClass), ['antipsychotic','antianxiety','antidepressant','']);
assert.deepEqual(orders.map(x=>x.orderStatus), ['Active','On hold','Discontinued','Active']);
assert.equal(orders[1].revisionDate,'11/02/2026');
assert.equal(orders[1].isPrn,true);
assert.equal(orders[3].strength,'');
assert.equal(orders[3].orderSummary,'Zolpidem at bedtime as needed');
const textOrders = parseOrderListingRows('Test, Resident 01 (10001) Quetiapine 25 mg at bedtime Pharmacy Active 11/01/2026');
assert.equal(textOrders[0].residentName,'Test, Resident 01');
const canonicalOrders=parseOrders(ordersText);
const medication=canonicalOrders.observations.find(x=>x.dataPointId==='med.antipsychotic.active').value;
assert.equal(medication.medicationName,'Quetiapine');
assert.equal(medication.strength,'50 mg');
assert.equal(medication.frequency,'at bedtime');
assert.equal(medication.revisionDate,'2026-11-01');
assert.equal(medication.orderStatus,'Active');
assert.equal(canonicalOrders.observations.find(x=>x.value.medicationName==='Zolpidem').value.strength,'');

const header=['PRN Medication Audit Report','Resident Name','Administered PRN Schedule','Administered Date','Administered By','Follow-up Status'];
const medications=['Lorazepam 0.5 mg every 6 hours as needed','Quetiapine 25 mg as needed','Sertraline 25 mg as needed','Zolpidem 5 mg at bedtime as needed','Acetaminophen 325 mg every 6 hours as needed for pain'];
const blocks=medications.map((name,i)=>[
  `Test, Resident ${String(i+1).padStart(2,'0')} (${10001+i})`,name,
  'Effective Start Date: 11/01/2026 08:00','Active','11/14/2026 15:00','Test User',
  ['Effective','Ineffective','Unknown','Effective','Effective'][i],
  'PRIVATE_NOTE_SENTINEL_DO_NOT_LIFT',
]);
const report=parsePrn([...header,...blocks.flat()].join('\n'));
assert.equal(report.rowCount,5);
assert.deepEqual(report.observations.map(x=>x.value.psychotropicClass),['antianxiety','antipsychotic','antidepressant','hypnotic','']);
assert.deepEqual(report.observations.map(x=>x.value.medicationName),['Lorazepam','Quetiapine','Sertraline','Zolpidem','Acetaminophen']);
assert.deepEqual(report.observations.map(x=>x.value.status),['Effective','Ineffective','Unknown','Effective','Effective']);
for(const observation of report.observations) assert.deepEqual(Object.keys(observation.value).sort(),['medRef','medicationName','psychotropicClass','status']);
assert(!JSON.stringify(report).includes('PRIVATE_NOTE_SENTINEL_DO_NOT_LIFT'));
assert(!JSON.stringify(report).includes('Test User'));
assert(!JSON.stringify(report).includes('every 6 hours'));
const reordered=parsePrn([...header,...blocks.toReversed().flat()].join('\n'));
assert.deepEqual(new Set(report.rows.map(x=>x.fields.medRef)),new Set(reordered.rows.map(x=>x.fields.medRef)));
const updated=parsePrn([...header,...blocks[0].map(x=>x==='Effective'?'Ineffective':x)].join('\n'));
assert.equal(updated.rows[0].fields.medRef,report.rows[0].fields.medRef,'follow-up updates preserve medication identity');
const sameMinute=parsePrn([...header,...blocks[0],...blocks[0].map(x=>x.includes('Lorazepam')?'Quetiapine 25 mg as needed':x)].join('\n'));
assert.equal(new Set(sameMinute.rows.map(x=>x.fields.medRef)).size,2);
console.log('Behavior V1 medication regression passed: four classes, source-only doses, statuses, PRN privacy and stable dedupe.');
