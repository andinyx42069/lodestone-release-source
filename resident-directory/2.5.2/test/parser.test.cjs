'use strict';
const assert = require('node:assert/strict');
const fs = require('node:fs'), path = require('node:path'), crypto = require('node:crypto');
const { parsePages } = require('../src/parser.js');
let passed = 0;
function test(name, run) { run(); passed++; console.log('PASS', name); }
const item = (str, x, y, width = str.length * 4) => ({ str, x, y, width, height: 9 });
function page(overrides = {}) {
  const p = { pageNumber: 1, items: [
    item('ADMISSION RECORD', 240, 20, 120), item('Lodestone Commons', 260, 35, 80),
    item('Resident Name', 60, 60, 60), item('Preferred Name', 168, 60, 54), item('Unit', 244, 60, 14), item('Room / Bed', 289, 60, 36), item('Admission Date', 350, 60, 48), item('Original Admission Date', 423, 60, 85), item('Resident #', 550, 60, 34),
    item('Test, Resident 01', 20, 72, 65), item('Resident 01', 165, 72, 20), item('North', 234, 72, 20), item('N-12A', 277, 72, 25), item('11/20/2026', 345, 72, 45), item('11/20/2026', 416, 72, 45), item('TEST-A1', 543, 72, 36),
    item('Sex', 28, 100, 12), item('Birthdate', 61, 100, 31), item('Age', 112, 100, 13), item('Marital Status', 157, 100, 46),
    item('X', 20, 112, 6), item('02/29/1940', 53, 112, 46), item('86', 110, 112, 10), item('Single', 145, 112, 25),
    item('CONTACTS', 280, 200, 50), item('Name', 58, 212, 18), item('Contact Type', 159, 212, 40), item('Relationship', 261, 212, 38), item('Address', 386, 212, 26), item('Phone/Email', 518, 212, 40),
    item('Test Contact 01', 20, 224, 70), item('Responsible Party', 114, 224, 65), item('Sibling', 248, 224, 28), item('100 Fiction Lane', 315, 224, 70), item('Cell: (202) 555-0100', 483, 224, 100),
    item('Example City, NY 10001', 315, 236, 100), item('Email: test.contact01@example.invalid', 483, 236, 115),
    item('Test Contact 02', 20, 252, 70), item('Emergency Contact', 114, 252, 80), item('Friend', 248, 252, 25), item('Home: 202-555-0101', 483, 252, 100),
    item('Email: morgan@example.invalid', 483, 264, 120), item('OTHER INFORMATION', 245, 290, 120)
  ] };
  if (overrides.transform) p.items = overrides.transform(p.items);
  if (overrides.pageNumber) p.pageNumber = overrides.pageNumber;
  return p;
}

test('resident identity and room are read from their own header columns', () => {
  const result = parsePages([page()], { fileName: 'fictional.pdf' });
  assert.equal(result.records.length, 1); const r = result.records[0];
  assert.equal(r.residentId, 'TEST-A1'); assert.equal(r.room, 'N-12A');
  assert.equal(r.lastName, 'Test'); assert.equal(r.firstName, 'Resident 01'); assert.equal(r.campus, 'Lodestone Commons');
  assert.deepEqual(result.recognizedPages, [1]);
});
test('contacts stay in their own rows and keep roles and relationships', () => {
  const [a, b] = parsePages([page()]).records[0].contacts;
  assert.equal(a.name, 'Test Contact 01'); assert.equal(a.relationship, 'Sibling'); assert.equal(a.responsibleParty, true);
  assert.equal(a.mobilePhone, '(202) 555-0100'); assert.equal(a.email, 'test.contact01@example.invalid');
  assert.equal(a.address, '100 Fiction Lane Example City, NY 10001');
  assert.equal(b.name, 'Test Contact 02'); assert.equal(b.relationship, 'Friend'); assert.equal(b.responsibleParty, false);
  assert.equal(b.homePhone, '(202) 555-0101'); assert.equal(b.email, 'morgan@example.invalid'); assert.equal(b.mobilePhone, '');
});
test('repeated resident headers merge pages and do not duplicate contacts', () => {
  const result = parsePages([page(), page({ pageNumber: 2 })]);
  assert.equal(result.records.length, 1); assert.equal(result.records[0].contacts.length, 2); assert.deepEqual(result.records[0].sourcePages, [1, 2]);
});
test('different alphanumeric IDs remain distinct despite matching names', () => {
  const result = parsePages([page(), page({ pageNumber: 2, transform: items => items.map(i => i.str === 'TEST-A1' ? { ...i, str: 'TEST-B2' } : i) })]);
  assert.equal(result.records.length, 2); assert.notEqual(result.records[0].key, result.records[1].key);
});
test('missing campus remains blank', () => {
  const r = parsePages([page({ transform: items => items.filter(i => i.str !== 'Lodestone Commons') })]).records[0];
  assert.equal(r.campus, '');
});
test('footer sentences cannot supply a facility when no facility is reported', () => {
  for (const footer of [
    'Fictional sample only. No real people or facility.',
    'Check the campus: details in the source report.',
    'Facility information is not provided in this footer.'
  ]) {
    const r = parsePages([page({ transform: items => items.filter(i => i.str !== 'Lodestone Commons').concat([item(footer, 20, 755)]) })]).records[0];
    assert.equal(r.campus, '', footer);
  }
});
test('the fictional sample heading remains the facility fallback for all three residents', () => {
  const heading = 'Lodestone Commons - fictional demonstration';
  const pages = [1, 2, 3].map(number => page({ pageNumber: number, transform: items => items.map(i => {
    if (i.str === 'Lodestone Commons') return { ...i, str: heading };
    if (i.str === 'TEST-A1') return { ...i, str: 'TEST-SAMPLE-' + number };
    return i;
  }).concat([item('Fictional sample only. No real people or facility.', 20, 755)]) }));
  const result = parsePages(pages);
  assert.equal(result.records.length, 3);
  assert.deepEqual(result.records.map(r => r.campus), [heading, heading, heading]);
});
test('facility and campus words in genuine headings remain part of the heading', () => {
  for (const heading of ['Lodestone Commons Facility', 'Lodestone Commons Campus']) {
    const r = parsePages([page({ transform: items => items.map(i => i.str === 'Lodestone Commons' ? { ...i, str: heading } : i) })]).records[0];
    assert.equal(r.campus, heading);
  }
});

test('facility headings accept report punctuation, Unicode and numbers before resident information', () => {
  for (const heading of ['Lodestone Commons Nursing Home - SNF', 'Lodestone Commons Nursing Home – SNF', 'Lodestone Commons Nursing Home — SNF', 'Lodestone Commons 2', 'Test Facility Éxample (SNF)', '2nd Avenue Care / SNF']) {
    const r = parsePages([page({ transform: items => items.map(i => i.str === 'Lodestone Commons' ? { ...i, str: heading } : i).concat([item('RESIDENT INFORMATION', 230, 48)]) })]).records[0];
    assert.equal(r.campus, heading);
  }
});

test('separate printed metadata on the facility row does not hide its heading', () => {
  for (const metadata of ['Printed: 1:23 PM', '13:14:15', 'Generated 1:23 PM', 'Page 1 of 2', '11/20/2026']) {
    const r = parsePages([page({ transform: items => items.concat([item(metadata, 20, 35)]) })]).records[0];
    assert.equal(r.campus, 'Lodestone Commons', metadata);
  }
});

test('split facility text remains intact beside independent timestamp items', () => {
  const r = parsePages([page({ transform: items => items.filter(i => i.str !== 'Lodestone Commons').concat([
    item('Printed: 1:23 PM', 20, 35), item('Cedar Bay', 190, 35), item('Care Center - SNF', 250, 35), item('RESIDENT INFORMATION', 230, 48)
  ]) })]).records[0];
  assert.equal(r.campus, 'Cedar Bay Care Center - SNF');
  assert.equal(r.residentId, 'TEST-A1');assert.equal(r.room, 'N-12A');
});

test('metadata-only header rows do not create a missing facility or bypass section boundaries', () => {
  const r = parsePages([page({ transform: items => items.filter(i => i.str !== 'Lodestone Commons').concat([
    item('Printed: 1:23 PM', 20, 35), item('Page 1 of 2', 480, 35), item('RESIDENT INFORMATION', 230, 48), item('Cedar Bay Care Center', 20, 755)
  ]) })]).records[0];
  assert.equal(r.campus, '');
});

test('section headings never supply a missing or unreadable facility', () => {
  for (const heading of ['RESIDENT INFORMATION', 'OTHER INFORMATION', 'CONTACTS', 'ADMISSION INFORMATION']) {
    for (const missing of [true, false]) {
      const r = parsePages([page({ transform: items => items.filter(i => i.str !== 'Lodestone Commons').concat([
        ...(missing ? [] : [item('???', 250, 35)]),
        ...heading.split(' ').map((word, index) => item(word, 230 + index * 70, 48))
      ]) })]).records[0];
      assert.equal(r.campus, '', heading);
    }
  }
});

test('split PDF heading items retain internal facility and campus words', () => {
  for (const words of [['Lodestone Commons', 'Facility', 'North'], ['Lodestone Commons', 'Campus', 'North'], ['Lodestone Commons', 'Facility'], ['Lodestone Commons', 'Campus']]) {
    const r = parsePages([page({ transform: items => items.filter(i => i.str !== 'Lodestone Commons').concat([
      ...words.map((word, index) => item(word, 180 + index * 85, 35)), item('RESIDENT INFORMATION', 230, 48)
    ]) })]).records[0];
    assert.equal(r.campus, words.join(' '));
  }
});

test('split PDF Unicode facility headings and resident IDs remain facility-specific', () => {
  const pages = ['Lodestone Commons 1 – SNF', 'Lodestone Commons 2 – SNF'].map((heading, index) => page({ pageNumber: index + 1, transform: items => items.filter(i => i.str !== 'Lodestone Commons').concat([
    ...heading.split(' ').map((word, n) => item(word, 150 + n * 55, 35)), item('RESIDENT INFORMATION', 230, 48)
  ]) }));
  const result = parsePages(pages);
  assert.equal(result.records.length, 2);
  assert.deepEqual(result.records.map(r => r.campus), ['Lodestone Commons 1 – SNF', 'Lodestone Commons 2 – SNF']);
});
test('whole-item facility and campus labels read their separate same-row values', () => {
  for (const label of ['Facility', 'Facility:', 'Campus', 'Campus:']) {
    const r = parsePages([page({ transform: items => items.filter(i => i.str !== 'Lodestone Commons').concat([
      item(label, 20, 35), item('Lodestone Commons North', 100, 35)
    ]) })]).records[0];
    assert.equal(r.campus, 'Lodestone Commons North', label);
    assert.equal(r.room, 'N-12A'); assert.equal(r.residentId, 'TEST-A1');
  }
});
test('anchored inline facility and campus labels retain their full values', () => {
  for (const text of ['Facility: Lodestone Commons Campus', 'Campus: Lodestone Commons Facility']) {
    const r = parsePages([page({ transform: items => items.filter(i => i.str !== 'Lodestone Commons').concat([item(text, 20, 35)]) })]).records[0];
    assert.equal(r.campus, text.slice(text.indexOf(':') + 1).trim());
  }
});
test('empty facility labels do not become a facility name', () => {
  for (const label of ['Facility', 'Facility:', 'Campus', 'Campus:']) {
    const r = parsePages([page({ transform: items => items.filter(i => i.str !== 'Lodestone Commons').concat([item(label, 20, 35)]) })]).records[0];
    assert.equal(r.campus, '', label);
  }
});
test('a facility table heading keeps its existing identity-column behavior', () => {
  const r = parsePages([page({ transform: items => items.map(i => {
    if (i.str === 'Unit') return { ...i, str: 'Facility' };
    if (i.str === 'North') return { ...i, str: 'Lodestone Commons North' };
    return i;
  }) })]).records[0];
  assert.equal(r.campus, 'Lodestone Commons North');
  assert.equal(r.room, 'N-12A'); assert.equal(r.residentId, 'TEST-A1');
});
test('unrecognized and scanned pages are explicit and do not fabricate records', () => {
  const result = parsePages([{ pageNumber: 1, items: [] }, { pageNumber: 2, items: [item('Fictional unrelated report', 20, 20)] }]);
  assert.deepEqual(result.records, []); assert.deepEqual(result.recognizedPages, []); assert.equal(result.warnings.length, 2);
});
test('demographic dates and birthdays are not collected into output records', () => {
  const result = parsePages([page()]);
  assert.equal(Object.hasOwn(result.records[0], 'dob'), false);
  assert.equal(Object.hasOwn(result.records[0], 'birthdate'), false);
  assert.equal(JSON.stringify(result).includes('02/29/1940'), false);
  assert.equal(JSON.stringify(result).includes('1940-02-29'), false);
});
test('upper case contact roles do not end the contact section', () => {
  const r = parsePages([page({ transform: items => items.map(i => i.str === 'Responsible Party' ? { ...i, str: 'RESPONSIBLE PARTY' } : i) })]).records[0];
  assert.equal(r.contacts.length, 2); assert.equal(r.contacts[0].responsibleParty, true);
});
test('wrapped email TLD stays attached to its own contact', () => {
  const r = parsePages([page({ transform: items => items.map(i => i.str === 'Email: test.contact01@example.invalid' ? { ...i, str: 'Email: test.contact01@example.' } : i).concat([item('invalid', 483, 246, 30)]) })]).records[0];
  assert.equal(r.contacts[0].email, 'test.contact01@example.invalid'); assert.equal(r.contacts[1].email, 'morgan@example.invalid');
});
test('explicit continuation without a resident identity attaches only to current resident', () => {
  const result = parsePages([page(), { pageNumber: 2, items: [item('ADMISSION RECORD CONTINUED', 20, 20), item('CONTACTS', 20, 40)] }]);
  assert.equal(result.records.length, 1); assert.deepEqual(result.records[0].sourcePages, [1, 2]);
  assert.deepEqual(result.recognizedPages, [1, 2]);
});
test('small PDF font metric differences do not move contact roles into names', () => {
  const r = parsePages([page({ transform: items => items.map(i => i.y === 212 ? { ...i, width: i.width * 1.15 } : i) })]).records[0];
  assert.equal(r.contacts[0].name, 'Test Contact 01'); assert.equal(r.contacts[0].role, 'Responsible Party');
  assert.equal(r.contacts[0].relationship, 'Sibling'); assert.equal(r.contacts[0].address, '100 Fiction Lane Example City, NY 10001');
});
test('separate page footer text cannot become a contact', () => {
  const r = parsePages([page({ transform: items => items.filter(i => i.str !== 'OTHER INFORMATION').concat([item('Fictional demonstration only', 20, 750, 100), item('Page 1', 520, 775, 30)]) })]).records[0];
  assert.equal(r.contacts.length, 2);
});
test('diagnosis and demographic sections cannot become contact records', () => {
  const r = parsePages([page({ transform: items => items.filter(i => i.str !== 'OTHER INFORMATION').concat([
    item('DIAGNOSIS INFORMATION', 245, 280, 125), item('Description', 195, 292, 50), item('Onset Date', 375, 292, 40), item('Rank', 520, 292, 20),
    item('TEST-CODE', 20, 304, 50), item('Fictional example description', 55, 304, 150), item('01/01/2026', 375, 304, 45),
    item('RESIDENT INFORMATION', 245, 330, 125), item('Birthdate', 61, 342, 31), item('01/01/1940', 61, 354, 45)
  ]) })]).records[0];
  assert.equal(r.contacts.length, 2); assert.equal(Object.hasOwn(r, 'dob'), false);
  assert.equal(JSON.stringify(r.contacts).includes('TEST-CODE'), false);
});

// These coordinate snapshots come from the exact user-supplied fictional PDFs,
// extracted locally using the application's pinned PDF.js runtime. PDF hashes
// ensure a replaced binary cannot silently reuse a stale coordinate snapshot.
function suppliedFixture(name) {
  const manifest = JSON.parse(fs.readFileSync(path.join(__dirname, 'fixtures/resident-directory-edge-fixtures.provenance.json'), 'utf8'));
  const entry = manifest.fixtures.find(fixture => fixture.name === name);
  assert(entry, name);
  const sha = bytes => crypto.createHash('sha256').update(bytes).digest('hex');
  const pdf = fs.readFileSync(path.join(__dirname, 'fixtures', name + '.pdf'));
  const pages = fs.readFileSync(path.join(__dirname, 'fixtures', name + '.pages.json'));
  assert.equal(sha(pdf), entry.pdfSha256, name + ' supplied PDF identity');
  assert.equal(sha(pages), entry.pagesSha256, name + ' extracted coordinate identity');
  return JSON.parse(pages);
}

test('supplied edge PDF has five residents, Test zero contacts and Test exactly eight', () => {
  const result = parsePages(suppliedFixture('resident-directory-edge-fixtures'));
  assert.equal(result.records.length, 5);
  const resident05 = result.records.find(record => record.firstName === 'Resident 05');
  const resident09 = result.records.find(record => record.firstName === 'Resident 09');
  assert.deepEqual(resident05.contacts, []);
  assert.equal(resident09.contacts.length, 8);
  assert.deepEqual(resident09.contacts.map(contact => contact.name), Array.from({length:8}, (_, index) => 'Test Contact ' + String(index + 16).padStart(2, '0')));
  assert.deepEqual(resident09.contacts.map(contact => contact.email), Array.from({length:8}, (_, index) => 'test.contact' + String(index + 16).padStart(2, '0') + '@example.invalid'));
  assert.deepEqual(resident09.sourcePages, [5, 6]);
  assert.equal(JSON.stringify(result.records.map(record => record.contacts)).includes('Fictional sample'), false);
});

test('supplied edge PDF preserves numbered test names and Granddaughter relationship', () => {
  const records = parsePages(suppliedFixture('resident-directory-edge-fixtures')).records;
  const resident06 = records.find(record => record.firstName === 'Resident 06');
  assert.equal(resident06.firstName, 'Resident 06');
  assert.equal(resident06.contacts[0].name, 'Test Contact 06');
  assert.equal(resident06.contacts[0].relationship, 'Granddaughter');
  assert.equal(records.find(record => record.firstName === 'Resident 07').contacts[0].name, "Test Contact 07");
});

test('supplied reimport PDF retains incoming Test details and Test zero contacts', () => {
  const records = parsePages(suppliedFixture('resident-directory-reimport-fixture')).records;
  assert.equal(records.length, 2);
  const resident10 = records.find(record => record.firstName === 'Resident 10');
  assert.equal(resident10.room, '101-B');
  assert.equal(resident10.contacts.length, 1);
  assert.equal(resident10.contacts[0].mobilePhone, '(202) 555-0199');
  assert.equal(resident10.contacts[0].email, 'test.contact10@example.invalid');
  assert.equal(records.find(record => record.firstName === 'Resident 05').contacts.length, 0);
});

test('name or address alone does not manufacture a contact row', () => {
  for (const extras of [
    [item('Unqualified prose', 20, 224)],
    [item('Unqualified prose', 20, 224), item('Some address only', 315, 224)],
    [item('Unqualified prose', 20, 224), item('-', 114, 224), item('—', 248, 224)]
  ]) {
    const p = page({transform: items => items.filter(item => item.y <= 212).concat(extras)});
    assert.deepEqual(parsePages([p]).records[0].contacts, []);
  }
});

test('a type, relationship, parsed phone or parsed email independently supports a contact row', () => {
  for (const detail of [item('Emergency Contact', 114, 224), item('Granddaughter', 248, 224), item('Cell: (202) 555-0113', 483, 224), item('Email: contact@example.invalid', 483, 224)]) {
    const p = page({transform: items => items.filter(item => item.y <= 212).concat([item('Named Contact', 20, 224), detail])});
    const contacts = parsePages([p]).records[0].contacts;
    assert.equal(contacts.length, 1, detail.str); assert.equal(contacts[0].name, 'Named Contact');
  }
  const nameless = page({transform: items => items.filter(item => item.y <= 212).concat([item('Granddaughter', 248, 224), item('Named Contact', 20, 252), item('Emergency Contact', 114, 252)])});
  assert.equal(parsePages([nameless]).records[0].contacts[0].relationship, 'Granddaughter');
});

test('footer area is excluded even when footer text resembles every contact column', () => {
  const p = page({transform: items => items.filter(item => item.y <= 212).concat([
    item('Footer Support', 20, 755), item('Responsible Party', 114, 755), item('Friend', 248, 755), item('Cell: (202) 555-0113', 483, 755),
    item('Email: footer@example.invalid', 483, 767), item('Printed 11/24/2026 - Confidential - Page 1 of 1', 20, 780)
  ])});
  p.height = 792;
  assert.deepEqual(parsePages([p]).records[0].contacts, []);
});

test('footer phone and email cannot attach to an otherwise valid contact', () => {
  const p = page({transform: items => items.filter(item => item.y <= 224).concat([
    item('Email: footer@example.invalid', 483, 755), item('Home: (202) 555-0199', 483, 767)
  ])});
  p.height = 792;
  const contact = parsePages([p]).records[0].contacts[0];
  assert.equal(contact.name, 'Test Contact 01'); assert.equal(contact.mobilePhone, '(202) 555-0100');
  assert.equal(contact.email, ''); assert.equal(contact.homePhone, '');
});

test('contact footer boundary follows actual page height rather than a fixed Letter coordinate', () => {
  for (const height of [612, 792, 1000]) {
    const bodyY = height - 60, footerY = height - 30;
    const p = page({transform: items => items.filter(item => item.y <= 212).concat([
      item('Valid Near Bottom', 20, bodyY), item('Emergency Contact', 114, bodyY),
      item('Footer Contact', 20, footerY), item('Responsible Party', 114, footerY)
    ])});
    p.height = height;
    const contacts = parsePages([p]).records[0].contacts;
    assert.equal(contacts.length, 1, 'height ' + height); assert.equal(contacts[0].name, 'Valid Near Bottom');
  }
});

test('legacy parser pages without geometry retain Letter footer exclusion', () => {
  const p = page({transform: items => items.filter(item => item.y <= 212).concat([item('Footer Contact', 20, 755), item('Responsible Party', 114, 755)])});
  assert.deepEqual(parsePages([p]).records[0].contacts, []);
});
console.log(`${passed} parser tests passed.`);
