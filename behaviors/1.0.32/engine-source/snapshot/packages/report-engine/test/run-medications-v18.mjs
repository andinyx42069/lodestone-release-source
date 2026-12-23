import assert from 'node:assert/strict';
import {classifyPsychotropic,firstPrintedMedicationStrength,parseMedicationDetails,parseOrderMedicationDetails,parseOrderListingRows,parseOrderListingStrict,parsePrn} from '../dist/index.js';
import {brandFirstOrders,mixedIndicationOrders,medicationCsv18,medicationPrn18} from './synthetic-medications-v18.mjs';

for(const item of [...brandFirstOrders,...mixedIndicationOrders]){
  const parsed=parseMedicationDetails(item.text);
  assert.equal(parsed.medicationName,item.name);
  assert.equal(parsed.medicationKey,item.key);
  assert.equal(parsed.strength,item.strength);
  assert.equal(parsed.psychotropicClass,item.kind);
  assert.equal(firstPrintedMedicationStrength(item.text),item.strength);
  assert.equal(parseOrderMedicationDetails(item.text,'Pharmacy').psychotropicClass,item.kind);
  assert.equal(parseOrderMedicationDetails(item.text,'Other').psychotropicClass,'');
}
for(const item of brandFirstOrders){
  assert.equal(parseMedicationDetails(item.name).medicationKey,item.key,'legacy printed-name identity uses the new generic alias');
  assert.equal(classifyPsychotropic(item.text+' related to BIPOLAR DISORDER'),'mood stabilizer');
  if(item.key!=='lithium'){
    assert.equal(classifyPsychotropic(item.text+' for seizure disorder'),'');
    assert.equal(classifyPsychotropic(item.text+' for epilepsy and bipolar disorder'),'mood stabilizer');
  }
}
for(const parser of [parseOrderListingRows,parseOrderListingStrict]){
  const rows=parser(medicationCsv18());
  assert.equal(rows.length,brandFirstOrders.length+mixedIndicationOrders.length);
  assert.deepEqual(rows.map(row=>row.medicationKey),[...brandFirstOrders,...mixedIndicationOrders].map(item=>item.key));
  assert.deepEqual(rows.map(row=>row.strength),[...brandFirstOrders,...mixedIndicationOrders].map(item=>item.strength));
  assert.deepEqual(rows.map(row=>row.psychotropicClass),[...brandFirstOrders,...mixedIndicationOrders].map(item=>item.kind));
}
const prn=parsePrn(medicationPrn18());
assert.equal(prn.rowCount,mixedIndicationOrders.length);
assert.deepEqual(prn.observations.map(row=>row.value.psychotropicClass),['mood stabilizer','antianxiety']);
for(const row of prn.observations)assert.deepEqual(Object.keys(row.value).sort(),['medRef','medicationName','psychotropicClass','status']);

for(const indication of ['seizure disorder','epilepsy'])assert.equal(classifyPsychotropic(`Divalproex Sodium DR 250 MG related to ${indication}`),'');
for(const indication of ['itching','pruritus','rash','hives','urticaria','allergy']){
  assert.equal(classifyPsychotropic(`Hydroxyzine 25 MG as needed for ${indication}`),'');
  assert.equal(classifyPsychotropic(`Hydroxyzine 25 MG as needed for ${indication} or anxiety`),'antianxiety');
  assert.equal(classifyPsychotropic(`Hydroxyzine 25 MG as needed for anxiety or ${indication}`),'antianxiety');
}
assert.equal(classifyPsychotropic('Divalproex Sodium DR 250 MG. BIPOLAR DISORDER'),'','unlabelled context remains outside indication extraction');
assert.equal(classifyPsychotropic('Hydroxyzine 25 MG. History of anxiety. Give as needed for itching'),'','psychiatric text outside the printed indication does not override it');

const fallbackCases=[
  ['Depakote (Divalproex Sodium) Tablet Delayed Release 125 MG','125 MG'],
  ['25 MG Lamictal (LamoTRIgine) Give 1 tablet','25 MG'],
  ['Lithobid (Lithium Carbonate) Tablet Extended Release 300 MG','300 MG'],
  ['Tegretol (carBAMazepine) Tablet 200 MG','200 MG'],
  ['Seroquel (QUEtiapine Fumarate) Tablet 50 MG','50 MG'],
  ['Lorazepam as needed, next review in 10 mg','10 mg'],
];
for(const [text,strength]of fallbackCases)assert.equal(parseMedicationDetails(text).strength,strength);
assert.equal(parseMedicationDetails('50 MG listed first. Lorazepam Tablet 0.5 MG Give 1 tablet').strength,'0.5 MG','adjacent matched-name strength still takes precedence over earlier unrelated strength');
for(const [text,strength]of [['Strength: 0.25 mg','0.25 mg'],['Strength: 25  MG','25  MG'],['Strength: 20-10 MG','20-10 MG'],['Strength: 25 MG / 5 ml','25 MG / 5 ml'],['Strength: 1 %','1 %']])assert.equal(firstPrintedMedicationStrength(text),strength,'retain the printed text and grammar without conversion');
for(const text of ['Behavior monitoring for Seroquel use every shift','AIMS assessment every 6 months related to Haldol use','Monitor for side effects of antipsychotic medication','Test 01 at 19:15, every 6 hours','No printed strength','fraction 1/2 mg','decimal .5 mg','negative -5 mg','identifier TEST125MG'])assert.equal(firstPrintedMedicationStrength(text),'');
console.log(JSON.stringify({suite:'medications-v18',passed:true,brandFirstOrders:brandFirstOrders.length,mixedIndicationOrders:mixedIndicationOrders.length,fallbackCases:fallbackCases.length,fixtureOrigin:'authored numbered Test source only'}));
