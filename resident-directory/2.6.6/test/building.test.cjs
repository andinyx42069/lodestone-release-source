'use strict';
const assert = require('node:assert/strict');
const building = require('../src/building.js');
let count = 0;
function test(name, run) {run(); count++; console.log('PASS ' + name);}

test('facility keys use the exact Falls whitespace removal and lowercase rule', () => {
  assert.equal(building.facilityKey(' Lodestone\tCommons\n- fictional\u00a0demonstration '), 'lodestonecommons-fictionaldemonstration');
  assert.equal(building.facilityKey('Tést Building - North'), 'téstbuilding-north');
  assert.notEqual(building.facilityKey('Lodestone-Commons'), building.facilityKey('Lodestone Commons'));
  assert.equal(building.facilityKey(undefined), '');
  assert.equal(building.facilityKey(0), '');
});

test('one facility offers its own name without changing report data', () => {
  const facilities = ['Lodestone Commons - fictional demonstration'];
  const original = JSON.stringify(facilities);
  const plan = building.planImport('', '', facilities);
  assert.equal(plan.kind, 'name');
  assert.equal(plan.label, 'Your building');
  assert.equal(plan.reportName, facilities[0]);
  assert.deepEqual(plan.unknown, facilities);
  assert.equal(JSON.stringify(facilities), original);
});

test('duplicate case and whitespace variants produce one naming question', () => {
  const plan = building.planImport('', '', [' Lodestone Commons ', 'LODESTONE\tCOMMONS', 'LodestoneCommons']);
  assert.equal(plan.kind, 'name');
  assert.deepEqual(plan.unknown, ['Lodestone Commons']);
});

test('Yes saves the trimmed display name and original full facility key', () => {
  const facility = 'Lodestone Commons - fictional demonstration';
  const plan = building.planImport('', '', [facility]);
  const result = building.decideImport(plan, 'yes', '  Lodestone Commons  ');
  assert.deepEqual(result, {accepted: true, buildingName: 'Lodestone Commons', reportFacilityKey: 'lodestonecommons-fictionaldemonstration'});
  assert.equal(plan.buildingName, '');
  assert.equal(plan.reportFacilityKey, '');
});

test('matching the accepted key skips confirmation after shortening the name', () => {
  const key = building.facilityKey('Lodestone Commons - fictional demonstration');
  const plan = building.planImport('Lodestone Commons', key, [' LODESTONE COMMONS - fictional\t demonstration ']);
  assert.equal(plan.kind, 'none');
  assert.deepEqual(building.decideImport(plan), {accepted: true, buildingName: 'Lodestone Commons', reportFacilityKey: key});
});

test('an accepted key takes priority over a matching substring in the display name', () => {
  const key = building.facilityKey('Lodestone Commons - original report');
  const plan = building.planImport('Lodestone Commons', key, ['Lodestone Commons - different report']);
  assert.equal(plan.kind, 'confirm');
  assert.equal(plan.label, 'Lodestone Commons');
  assert.deepEqual(plan.unknown, ['Lodestone Commons - different report']);
  assert.equal(plan.reportName, '');
});

test('without an accepted key a named building keeps Falls substring matching', () => {
  assert.equal(building.planImport('Lodestone Commons', '', ['LODESTONE COMMONS - fictional demonstration']).kind, 'none');
  assert.equal(building.planImport('Lodestone Commons', '', ['Test Building 02']).kind, 'confirm');
});

test('multiple or unavailable facilities use the plain question without a name field', () => {
  const multiple = building.planImport('', '', ['Lodestone Commons', 'Test Building 02', 'LODESTONECOMMONS']);
  assert.equal(multiple.kind, 'confirm');
  assert.deepEqual(multiple.unknown, ['Lodestone Commons', 'Test Building 02']);
  assert.equal(multiple.reportName, '');
  const unavailable = building.planImport('', '', ['']);
  assert.equal(unavailable.kind, 'confirm');
  assert.deepEqual(unavailable.unknown, ['No facility name']);
  assert.equal(unavailable.reportName, '');
});

test('No imports without silently naming or remembering the facility', () => {
  const plan = building.planImport('', '', ['Lodestone Commons']);
  assert.deepEqual(building.decideImport(plan, 'no'), {accepted: true, buildingName: '', reportFacilityKey: ''});
  assert.equal(building.planImport('', '', ['Lodestone Commons']).kind, 'name');
});

test('Cancel preserves display settings and rejects the entire proposed import', () => {
  const key = building.facilityKey('Lodestone Commons');
  const plan = building.planImport('Lodestone Commons', key, ['Test Building 02']);
  const before = JSON.stringify(plan);
  assert.deepEqual(building.decideImport(plan, 'cancel'), {accepted: false, buildingName: 'Lodestone Commons', reportFacilityKey: key});
  assert.equal(JSON.stringify(plan), before);
});

test('Add preserves an already named building and its original accepted key', () => {
  const key = building.facilityKey('Lodestone Commons');
  const plan = building.planImport('Lodestone Commons', key, ['Test Building 02']);
  assert.deepEqual(building.decideImport(plan, 'add'), {accepted: true, buildingName: 'Lodestone Commons', reportFacilityKey: key});
  assert.equal(building.planImport('Lodestone Commons', key, ['Test Building 02']).kind, 'confirm');
  const unnamed = building.planImport('', '', ['Lodestone Commons', 'Test Building 02']);
  assert.deepEqual(building.decideImport(unnamed, 'add'), {accepted: true, buildingName: '', reportFacilityKey: ''});
});

test('empty and overlong names return the exact Falls error and preserve settings', () => {
  const plan = building.planImport('', '', ['Lodestone Commons']);
  for (const value of ['', ' \t ', 'x'.repeat(121)]) {
    assert.deepEqual(building.decideImport(plan, 'yes', value), {accepted: false, buildingName: '', reportFacilityKey: '', error: 'Enter a building name between 1 and 120 characters.'});
  }
  assert.equal(building.decideImport(plan, 'yes', 'x'.repeat(120)).accepted, true);
});

test('a clipped long prefill remembers the complete original report facility', () => {
  const original = 'Fictional Facility ' + 'x'.repeat(120);
  const plan = building.planImport('', '', [original]);
  assert.equal(plan.reportName.length, 120);
  const result = building.decideImport(plan, 'yes', plan.reportName);
  assert.equal(result.reportFacilityKey, building.facilityKey(original));
  assert.equal(building.planImport(result.buildingName, result.reportFacilityKey, [original]).kind, 'none');
});

test('legacy working copies with absent settings start unnamed rather than infer a banner name', () => {
  const plan = building.planImport(undefined, undefined, ['Lodestone Commons']);
  assert.equal(plan.buildingName, '');
  assert.equal(plan.reportFacilityKey, '');
  assert.equal(plan.label, 'Your building');
  assert.equal(plan.kind, 'name');
  assert.equal(building.planImport('YOUR BUILDING', '', ['Lodestone Commons']).kind, 'name');
});

test('mixed batches ask only about distinct unaccepted facility names', () => {
  const key = building.facilityKey('Lodestone Commons');
  const plan = building.planImport('Lodestone Commons', key, ['Lodestone Commons', 'Test Building 02', 'TESTBUILDING02', 'Test Building 03']);
  assert.equal(plan.kind, 'confirm');
  assert.deepEqual(plan.unknown, ['Test Building 02', 'Test Building 03']);
  assert.equal(building.decideImport(plan, 'yes', 'Unexpected rename').accepted, false);
});

console.log(count + ' building confirmation checks passed.');
