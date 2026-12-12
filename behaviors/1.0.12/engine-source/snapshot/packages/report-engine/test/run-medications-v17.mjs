import assert from 'node:assert/strict';
import { parseMedicationDetails, parseOrderMedicationDetails, classifyPsychotropic, parseOrderListingRows, parseOrderListingStrict, parseOrders, resolveOrderListingGeometry } from '../dist/index.js';
import { medicationCases, medicationCsv } from './synthetic-medications-v17.mjs';
import { buildOrderListingGeometryDocument, refreshOrderDocument } from './synthetic-orders-v15.mjs';

const expected = medicationCases.map(row => row[2]);
for (const parser of [parseOrderListingRows, parseOrderListingStrict]) {
  const rows = parser(medicationCsv());
  assert.deepEqual(rows.map(row => row.psychotropicClass), expected);
  assert.equal(rows[3].strength, '25 MG');
  assert.equal(rows[4].medicationName, 'Seroquel');
  assert.equal(rows[4].medicationKey, 'quetiapine');
  assert.equal(rows[4].strength, '50 MG');
  assert.equal(rows[5].strength, '125 MG');
  assert.equal(rows[7].strength, '150 MG');
  assert.equal(rows[10].strength, '20-10 MG');
  assert.equal(parser(medicationCsv([['Quetiapine 25 MG', 'Other']]))[0].psychotropicClass, '');
  assert.equal(parser(medicationCsv([['Quetiapine 25 MG', '']]))[0].psychotropicClass, '', 'blank cell in a present Category column is not Pharmacy');
  assert.equal(parser(medicationCsv([['Quetiapine 25 MG', '']], false))[0].psychotropicClass, 'antipsychotic', 'category absent still needs strength and a recognized name');
  assert.equal(parser(medicationCsv([['Quetiapine at bedtime', '']], false))[0].psychotropicClass, '');
}
assert(!parseOrders(medicationCsv(medicationCases.slice(0, 3))).observations.some(row => row.dataPointId.startsWith('med.antipsychotic.')));
for (const word of ['antipsychotic', 'antidepressant', 'antianxiety', 'hypnotic']) {
  assert.equal(classifyPsychotropic(`${word} medication 25 mg`), '', 'bare class words do not supply a drug identity');
}
for (const name of ['divalproex','valproic acid','valproate','carbamazepine','lamotrigine','oxcarbazepine']) {
  assert.equal(classifyPsychotropic(`${name} 125 MG`), '', 'no printed purpose');
  for (const purpose of ['seizure disorder','epilepsy','bipolar disorder and seizure disorder']) assert.equal(classifyPsychotropic(`${name} 125 MG for ${purpose}`), purpose.includes('bipolar') ? 'mood stabilizer' : '');
  for (const purpose of ['mood','behavior','bipolar','agitation','aggression','psychosis','schizoaffective','dementia','depression']) {
    assert.equal(classifyPsychotropic(`${name} 125 MG related to ${purpose}`), 'mood stabilizer');
  }
  assert.equal(classifyPsychotropic(`${name} 125 MG. History of bipolar disorder`), '', 'unlabelled context is not an indication');
}
for (const purpose of ['itching','pruritus','rash','hives','urticaria','allergy']) {
  assert.equal(classifyPsychotropic(`Hydroxyzine 25 MG as needed for ${purpose}`), '');
  assert.equal(classifyPsychotropic(`Atarax 25 MG related to ${purpose}`), '');
}
assert.equal(classifyPsychotropic('Lithium 150 MG for seizure disorder'), 'mood stabilizer');
assert.equal(classifyPsychotropic('Dextromethorphan-quinidine 20-10 MG'), 'other psychotropic');
for (const strength of ['50 MG','25 MG']) {
  const brand = parseMedicationDetails(`Seroquel Tablet ${strength} (QUEtiapine Fumarate) Give 1 tablet by mouth at bedtime`);
  assert.equal(brand.strength, strength); assert.equal(brand.medicationName, 'Seroquel'); assert.equal(brand.medicationKey, 'quetiapine');
}
assert.equal(parseMedicationDetails('Ativan 0.5 MG').medicationKey, parseMedicationDetails('LORazepam 0.5 MG').medicationKey);
assert.equal(parseMedicationDetails('QUEtiapine Fumarate Tablet 25 MG (Seroquel)').medicationName, 'QUEtiapine');
assert.equal(parseOrderMedicationDetails('Lorazepam as needed, review in 10 mg', 'Pharmacy').psychotropicClass, 'antianxiety', '0.1.18 retains the first printed strength when no adjacent strength exists');

// All positioned profiles apply the same gate without changing source cell ownership.
for (const variant of ['basic','with-id','with-order-date']) {
  const document = buildOrderListingGeometryDocument({variant, rowsPerPage:1});
  const summary = document.pages[0].textItems.filter(item => item.x===214 && item.text.startsWith('Risperidone'))[0];
  summary.text='Seroquel Tablet 50 MG'; summary.width=summary.text.length * summary.testFontSize * .5;
  const continuation = document.pages[0].textItems.find(item => item.x===214 && item.text.startsWith('twice per day'));
  continuation.text='(QUEtiapine Fumarate)'; continuation.width=continuation.text.length * continuation.testFontSize * .5;
  refreshOrderDocument(document);
  const result=resolveOrderListingGeometry(document); assert.equal(result.status,'parsed',JSON.stringify(result.diagnostics));
  assert.equal(result.rows[0].medicationName,'Seroquel'); assert.equal(result.rows[0].strength,'50 MG'); assert.equal(result.rows[0].psychotropicClass,'antipsychotic');
  const category=result.rows[0].source.cells.orderCategory[0]; document.pages[0].textItems.find(item=>item.id===category).text='Other'; refreshOrderDocument(document);
  const other=resolveOrderListingGeometry(document); assert.equal(other.status,'parsed'); assert.equal(other.rows[0].psychotropicClass,'');
  assert.deepEqual(other.rows[0].source,result.rows[0].source);
}
console.log('Authored medication 0.1.17 regression passed: medication gate, first printed name, generic keys and indication-sensitive classes.');
