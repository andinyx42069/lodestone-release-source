import test from 'node:test';
import assert from 'node:assert/strict';
import {normalizeOrdersText,normalizePrnText} from '../src/imports.mjs';
import {createStore,mergeReports,psychotropics} from '../src/model.mjs';
import {parseBuildingFile} from '../src/persistence.mjs';

const meta=['Facility: Lodestone Commons','Facility #: TEST-BUILDING-01'];
function orders(rows){return [...meta,'Run Date: 12/10/2026','Resident Name,Resident Number,Order Summary,Order Category,Order Status,Revision Date',...rows.map(([summary,category='Pharmacy'])=>`"Test, Resident 01",1001,"${summary}",${category},Active,12/08/2026`)].join('\n');}
function prn(medication){return ['PRN Medication Audit Report',...meta,'Date Range: 12/01/2026 - 12/10/2026','Resident Name','Administered PRN Schedule','Administered Date','Administered By','Follow-up Status','Test, Resident 01 (1001)',medication,'Effective Start Date: 12/01/2026 08:00','Active','12/09/2026 19:15','Test User','Effective'].join('\n');}

test('Orders and PRN canonical projections preserve one generic medication key through V1 file load',()=>{
  const first=normalizeOrdersText(orders([['Ativan Tablet 0.5 MG Give 1 tablet every 6 hours as needed for anxiety']]));
  const audit=normalizePrnText(prn('LORazepam Tablet 0.5 MG every 6 hours as needed for anxiety'));
  assert.equal(first.orders[0].medicationKey,'lorazepam');assert.equal(audit.prn[0].medicationKey,'lorazepam');
  const store=mergeReports(mergeReports(createStore(),first),audit),roundTrip=parseBuildingFile(JSON.stringify(store));
  assert.equal(psychotropics(roundTrip).rows.length,1);assert.equal(psychotropics(roundTrip).rows[0].drugKey,'lorazepam');
});

test('actual Orders projection retains monitoring source rows while excluding them from Psychotropics',()=>{
  const batch=normalizeOrdersText(orders([
    ['Monitor for side effects of antipsychotic medication: sedation tremors EPS every shift','Other'],
    ['Behavior monitoring for Seroquel use: document episodes of yelling every shift','Other'],
    ['AIMS assessment every 6 months related to Haldol use','Other'],
    ['QUEtiapine Fumarate Tablet 25 MG Give 1 tablet by mouth at bedtime'],
  ]));
  assert.equal(batch.orders.length,4);assert.deepEqual(batch.orders.map(row=>row.psychotropicClass),[null,null,null,'antipsychotic']);
  const store=mergeReports(createStore(),batch);assert.equal(psychotropics(store).rows.length,1);assert.equal(store.orders.length,4);
});

test('new mood and other classes and itching exclusion survive canonical import and file validation',()=>{
  const batch=normalizeOrdersText(orders([
    ['Divalproex Sodium Tablet Delayed Release 125 MG Give 1 tablet twice daily related to BIPOLAR DISORDER'],
    ['Valproic Acid Capsule 250 MG Give 1 capsule for seizure disorder'],
    ['Lithium Carbonate Capsule 150 MG'],
    ['Nuedexta Capsule 20-10 MG Give 1 capsule daily'],
    ['hydrOXYzine HCl Tablet 25 MG as needed for itching'],
    ['hydrOXYzine HCl Tablet 25 MG as needed for anxiety'],
  ]));
  assert.deepEqual(batch.orders.map(row=>row.psychotropicClass),['mood stabilizer',null,'mood stabilizer','other psychotropic',null,'antianxiety']);
  const store=mergeReports(createStore(),batch);assert.doesNotThrow(()=>parseBuildingFile(JSON.stringify(store)));
});
