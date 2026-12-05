'use strict';
const assert = require('node:assert/strict');
const Workflows = require('../src/contact-workflows.js');
let checks = 0;
function test(name, run) {run(); checks++; console.log('PASS ' + name);}
const contact = overrides => ({name: 'Test Contact 14', responsibleParty: false, email: '', mobilePhone: '', homePhone: '', workPhone: '', ...overrides});
const resident = (contacts = []) => ({residentId: 'Fictional-A', contacts});

test('residents without imported contacts have all three gaps', () => {
  assert.deepEqual(Workflows.contactCoverage(resident()), {responsibleParty: false, phoneRecorded: false, emailRecorded: false, gaps: ['responsible', 'phone', 'email']});
});

test('coverage aggregates separate contacts for responsible party, phone and email', () => {
  const record = resident([contact({responsibleParty: true}), contact({email: 'family@example.invalid'}), contact({homePhone: '(202) 555-0100'})]);
  assert.deepEqual(Workflows.contactCoverage(record), {responsibleParty: true, phoneRecorded: true, emailRecorded: true, gaps: []});
});

test('an incomplete contact does not create a gap if another contact supplies the detail', () => {
  const record = resident([contact(), contact({responsibleParty: true, mobilePhone: '202-555-0100', email: 'family@example.invalid'})]);
  assert.deepEqual(Workflows.contactCoverage(record).gaps, []);
});

test('each imported phone field can supply the resident phone detail', () => {
  for (const field of ['mobilePhone', 'homePhone', 'workPhone']) {
    const result = Workflows.contactCoverage(resident([contact({[field]: '555-0100'})]));
    assert.equal(result.phoneRecorded, true, field);
    assert.equal(result.gaps.includes('phone'), false, field);
  }
});

test('blank, dash-only and N/A placeholders do not supply a phone or email', () => {
  const placeholders = [null, undefined, '', ' ', '\t\n', '-', '--', '\u2013', '\u2014', ' - \u2013 \u2014 ', 'N/A', 'n/a', ' N / A ', 'NA', ' n a '];
  for (const value of placeholders) {
    const result = Workflows.contactCoverage(resident([contact({mobilePhone: value, homePhone: value, workPhone: value, email: value})]));
    assert.equal(result.phoneRecorded, false, String(value));
    assert.equal(result.emailRecorded, false, String(value));
    assert.deepEqual(result.gaps, ['responsible', 'phone', 'email'], String(value));
  }
});

test('recorded phones count even when they do not match a supported number format', () => {
  for (const value of ['123', '555-0100', '000-000-0000', '+44 20 7946 0958', '2025550100 / 2025550101', 'Call 2025550100', '2025550100 ext ?', 'unknown', 'none', 'not available']) {
    assert.equal(Workflows.contactCoverage(resident([contact({homePhone: value})])).phoneRecorded, true, value);
  }
});

test('recorded emails count without applying Copy email addresses format checks', () => {
  for (const value of ['missing@', 'a b@example.invalid', 'bad@example', 'unknown', 'none', 'not available']) {
    assert.equal(Workflows.validEmail(value), false, value);
    assert.equal(Workflows.contactCoverage(resident([contact({email: value})])).emailRecorded, true, value);
  }
});

test('role, relationship and flag-like text do not infer a recorded responsible party', () => {
  const record = resident([contact({role: 'Responsible Party', responsibleParty: 'true', relationship: 'Spouse'}), contact({role: 'Power of attorney', responsibleParty: 1})]);
  assert.equal(Workflows.contactCoverage(record).responsibleParty, false);
});

test('the explicit responsible-party flag reports no conclusion about legal authority', () => {
  const result = Workflows.contactCoverage(resident([contact({responsibleParty: true})]));
  assert.deepEqual(result, {responsibleParty: true, phoneRecorded: false, emailRecorded: false, gaps: ['phone', 'email']});
  assert.equal(Object.hasOwn(result, 'legalAuthority'), false);
});

test('coverage leaves all original records, details and whitespace unchanged', () => {
  const detail = Object.freeze(contact({responsibleParty: true, homePhone: ' 123 ', email: ' missing@ '}));
  const record = Object.freeze({...resident(Object.freeze([detail])), room: '-'});
  const before = JSON.stringify(record);
  assert.deepEqual(Workflows.contactCoverage(record).gaps, []);
  assert.equal(JSON.stringify(record), before);
  assert.equal(record.contacts[0], detail);
});

test('coverage reflects edits and restoration from source records without cached results', () => {
  const record = resident([contact()]);
  assert.deepEqual(Workflows.contactCoverage(record).gaps, ['responsible', 'phone', 'email']);
  record.contacts[0].homePhone = '123';
  record.contacts.push(contact({responsibleParty: true, email: 'missing@'}));
  assert.deepEqual(Workflows.contactCoverage(record).gaps, []);
  record.contacts.pop(); record.contacts[0].homePhone = '';
  assert.deepEqual(Workflows.contactCoverage(record).gaps, ['responsible', 'phone', 'email']);
});

test('absent or malformed optional contact collections safely produce gaps', () => {
  for (const record of [null, undefined, {}, {contacts: null}, {contacts: 'none'}, {contacts: [null, false, 1, 'contact', {}]}]) {
    assert.deepEqual(Workflows.contactCoverage(record).gaps, ['responsible', 'phone', 'email']);
  }
});

test('Copy email addresses retains its existing supported-format acceptance', () => {
  for (const value of ['Name+tag@Example.invalid', ' name@example.invalid ']) assert.equal(Workflows.validEmail(value), true, value);
  for (const value of ['', '.bad@example.invalid', 'bad..name@example.invalid', 'bad@example', 'a b@example.invalid', 'a'.repeat(65) + '@example.invalid']) assert.equal(Workflows.validEmail(value), false, value);
});

console.log(checks + ' contact coverage tests passed.');
