'use strict';
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const { parsePages } = require('../src/parser.js');
const County = require('../src/county.js');
const { addressParts } = County;
let passed = 0;
function test(name, run) { run(); passed++; console.log('PASS', name); }
const item = (str, x, y, width = str.length * 4) => ({ str, x, y, width, height: 9 });

// The same centered identity/contact columns as the existing parser fixtures.
// These are fabricated address lines; no clinical records are used here.
function addressPage(previous, mailing = ['900 Example Avenue', 'Example City, CA 90001'], boundary = 'section') {
  const items = [
    item('ADMISSION RECORD', 240, 20, 120), item('Lodestone Commons', 260, 35, 80),
    item('Jack Name', 60, 60, 60), item('Preferred Name', 168, 60, 54), item('Unit', 244, 60, 14), item('Room / Bed', 289, 60, 36), item('Admission Date', 350, 60, 48), item('Original Admission Date', 423, 60, 85), item('Jack #', 550, 60, 34),
    item('Test, Resident 98', 20, 72, 65), item('CK', 165, 72, 20), item('North', 234, 72, 20), item('N-12A', 277, 72, 25), item('11/20/2026', 345, 72, 45), item('11/20/2026', 416, 72, 45), item('TEST-ADDRESS', 543, 72, 48),
    item('Previous address', 80, 110, 80), item('Legal Mailing Address', 390, 110, 100),
  ];
  for (let i = 0; i < Math.max(previous.length, mailing.length); i++) {
    if (previous[i]) items.push(item(previous[i], 20, 122 + i * 12));
    if (mailing[i]) items.push(item(mailing[i], 310, 122 + i * 12));
  }
  const y = 122 + Math.max(previous.length, mailing.length) * 12;
  if (boundary === 'section') items.push(item('CONTACTS', 280, y, 50));
  const headerY = boundary === 'section' ? y + 12 : y;
  if (boundary === 'single') items.push(item('Contact Type', 20, headerY, 50));
  else items.push(item('Name', 58, headerY, 18), item('Contact Type', 159, headerY, 40), item('Relationship', 261, headerY, 38), item('Address', 386, headerY, 26), item('Phone/Email', 518, headerY, 40));
  items.push(item('Test, Resident 99', 20, headerY + 12, 70), item('Responsible Party', 114, headerY + 12, 65), item('Sibling', 248, headerY + 12, 28), item('44 Contact Lane', 315, headerY + 12, 70), item('Cell: (202) 555-0100', 483, headerY + 12, 100));
  items.push(item('Contact City, TX 73301', 315, headerY + 24, 100), item('Email: test.contact01@example.invalid', 483, headerY + 24, 115));
  return { pageNumber: 1, items };
}
const record = (...args) => parsePages([addressPage(...args)]).records[0];

test('five-digit house numbers retain the resident city, state and ZIP', () => {
  const r = record(['12345 Fictional Lane', 'Example City, NY 10001']);
  assert.equal(r.previousAddress, '12345 Fictional Lane Example City, NY 10001');
  assert.equal(r.mailingAddress, '900 Example Avenue Example City, CA 90001');
  assert.equal(r.contacts[0].address, '44 Contact Lane Contact City, TX 73301');
});
test('ZIP+4 ends only its own address column before unrelated trailing text', () => {
  const r = record(['12345 Fictional Lane', 'Example City, NY 10001-4321', 'United States'], ['900 Example Avenue', 'Example City, CA 90001', 'United States']);
  assert.equal(r.previousAddress, '12345 Fictional Lane Example City, NY 10001-4321');
  assert.equal(r.mailingAddress, '900 Example Avenue Example City, CA 90001');
});
test('a comma after the state and trailing punctuation end before the country line', () => {
  const r = record(['12345 Fictional Lane', 'Example City, NY, 10001.', 'United States']);
  assert.equal(r.previousAddress, '12345 Fictional Lane Example City, NY, 10001.');
  assert.deepEqual(addressParts(r.previousAddress), {zip: '10001', state: 'NY'});
});
test('a nine-digit ZIP without a hyphen ends before the country line', () => {
  const r = record(['12345 Fictional Lane', 'Example City, NY 100014321', 'United States']);
  assert.equal(r.previousAddress, '12345 Fictional Lane Example City, NY 100014321');
  assert.deepEqual(addressParts(r.previousAddress), {zip: '10001', state: 'NY'});
});
test('wrapped city and state/ZIP lines stay together after a five-digit house', () => {
  const r = record(['12345 Fictional Lane', 'Suite 8', 'Example City', 'NY 10001-4321']);
  assert.equal(r.previousAddress, '12345 Fictional Lane Suite 8 Example City NY 10001-4321');
});
test('a street word ending with a state abbreviation does not create a postal ending', () => {
  const r = record(['12345 MAIN 54321', 'Example City, NY 10001']);
  assert.equal(r.previousAddress, '12345 MAIN 54321 Example City, NY 10001');
});
test('an unsupported two-letter token is not treated as a terminal US state', () => {
  const r = record(['12345 Fictional Lane', 'Unit ZZ 11111', 'Example City, NY 10001']);
  assert.equal(r.previousAddress, '12345 Fictional Lane Unit ZZ 11111 Example City, NY 10001');
});
test('missing previous-address ZIP does not borrow the mailing or contact ZIP', () => {
  const r = record(['12345 Fictional Lane']);
  assert.equal(r.previousAddress, '12345 Fictional Lane');
  assert.equal(r.mailingAddress, '900 Example Avenue Example City, CA 90001');
  assert.equal(/90001|73301|CONTACTS|CL/.test(r.previousAddress), false);
});
test('an empty previous-address column remains empty beside a complete mailing address', () => {
  const r = record([]);
  assert.equal(r.previousAddress, '');
  assert.equal(r.mailingAddress, '900 Example Avenue Example City, CA 90001');
});
test('a single contact-type heading ends address collection even without CONTACTS', () => {
  const r = record(['12345 Fictional Lane'], [], 'single');
  assert.equal(r.previousAddress, '12345 Fictional Lane');
  assert.equal(r.mailingAddress, '');
});
test('a contact table header ends address collection even without its section title', () => {
  const r = record(['12345 Fictional Lane'], [], 'table');
  assert.equal(r.previousAddress, '12345 Fictional Lane');
  assert.equal(r.mailingAddress, '');
});
test('Same as Previous Address still copies the complete corrected address', () => {
  const r = record(['12345 Fictional Lane', 'Example City, NY 10001'], ['Same as Previous Address']);
  assert.equal(r.mailingAddress, r.previousAddress);
  assert.equal(r.previousAddress, '12345 Fictional Lane Example City, NY 10001');
});

test('the four-record fictional PDF adds a split-ZIP resident and preserves the original three', () => {
  const bytes = fs.readFileSync(path.join(__dirname, 'fixtures/Lodestone-Commons-Admission-Record.pdf'));
  const sample = require('../scripts/sample.cjs');
  assert.equal(bytes.equals(sample.pdf()), true, 'The checked-in fictional PDF must match the embedded sample generator.');
  // This fixture is an intentionally simple, uncompressed text PDF. Read its
  // emitted text/coordinate operators as parser input; browser acceptance tests
  // separately cover the PDF.js text extraction runtime.
  const streams = [...bytes.toString('utf8').matchAll(/\nstream\n([\s\S]*?)\nendstream/g)];
  const pages = streams.map((stream, index) => ({ pageNumber: index + 1, items: [...stream[1].matchAll(/BT \/F1 ([\d.]+) Tf 1 0 0 1 ([\d.]+) ([\d.]+) Tm \(((?:\\.|[^\\)])*)\) Tj ET/g)].map(m => {
    const str = m[4].replace(/\\([\\()])/g, '$1');
    return item(str, Number(m[2]), 792 - Number(m[3]), str.length * Number(m[1]) / 2);
  }) }));
  assert.equal(sample.records.length, 4);
  assert.equal(pages.length, 4);
  const result = parsePages(pages, { fileName: 'Lodestone-Commons-Admission-Record.pdf' });
  assert.equal(result.records.length, 4);
  assert.deepEqual(result.recognizedPages, [1, 2, 3, 4]);
  assert.deepEqual(result.warnings, []);
  const digest = value => crypto.createHash('sha256').update(value).digest('hex');
  // Golden hashes captured from the accepted 2.1.0 sample before this addition.
  // Appending a page changes the PDF cross-reference table, but must not change
  // any original page text or any field parsed for those three residents.
  assert.deepEqual(streams.slice(0, 3).map(stream => digest(stream[1])), [
    '4d408a4c7e10f3a187d83d78635a4fa0c16c7b6f17221408148a3d5a829dcaa9',
    '284f1dfa72ef3cd2165d165dbf719ea80cadf78f97df5582e47657305dca15c3',
    'eb341980c5a3c6430bbd6e1e01268b12f595ea82c2c1b8448d29bad5a2bac17f'
  ]);
  assert.deepEqual(result.records.slice(0, 3).map(r => digest(JSON.stringify(r))), [
    '58fede331c6591b0ad9555e9dafd2f2a9e86c8c8015f90b7280574d036c0a849',
    '986ef4975c4c091a255fd5e9b302c84158e86a6995366fbca66769f2fea6a0e3',
    '642995f80019be76e129ff84554c6f05eb431d47e474f14aafab726e6b9c2a47'
  ]);
  result.records.slice(0, 3).forEach((r, index) => {
    assert.equal(r.residentId, sample.records[index].residentId);
    assert.equal(r.previousAddress, '1 Fictional Lane Example City, NY 10001');
    assert.equal(r.mailingAddress, r.previousAddress);
    assert.deepEqual(r.contacts.map(c => c.name), sample.records[index].contacts.map(c => c.name));
    assert.equal(r.contacts[0].address, '2 Example Avenue Example City, NY 10001');
    const county = County.analyze(r);
    assert.equal(county.status, 'single');
    assert.equal(county.countyFips, '36061');
    assert.equal(county.assigned, true);
    assert.equal(county.confirmed, false);
  });
  const harper = result.records[3];
  assert.equal(harper.residentId, 'MG-1004');
  assert.equal(harper.lastName, 'Sample');
  assert.equal(harper.firstName, 'CR');
  assert.equal(harper.room, '104-B');
  assert.equal(harper.previousAddress, '999 Marble Hill Ave Bronx, NY 10463');
  assert.equal(harper.mailingAddress, harper.previousAddress);
  assert.deepEqual(harper.sourcePages, [4]);
  assert.equal(sample.records[3].unit, 'North');
  assert.equal(sample.records[3].dob, '06/14/1952');
  assert.deepEqual(harper.contacts, [{
    name:'Test Contact 05', role: 'Responsible Party', relationship: 'Niece', responsibleParty: true,
    homePhone: '', mobilePhone: '(202) 555-0106', workPhone: '', email: 'test.contact05@example.invalid',
    address: '2 Example Avenue Example City, NY 10001'
  }]);
  const candidates = County.lookupZIP('10463').slice().sort((a, b) => b.share - a.share);
  assert.deepEqual(candidates.map(c => [c.fips, c.name, c.state, c.share]), [
    ['36005', 'Bronx County', 'NY', 89.609589424747],
    ['36061', 'Demo York County', 'NY', 10.390410575253]
  ]);
  const split = County.analyze(harper);
  assert.equal(split.status, 'split');
  assert.equal(split.assigned, false);
  assert.equal(split.confirmed, false);
  assert.equal(split.needsReview, true);
  assert.deepEqual(split.candidates.map(c => c.fips).sort(), ['36005', '36061']);
  assert.equal(harper.countyConfirmation, undefined);
  assert.equal(harper.censusMatch, undefined);
  for (const r of result.records) for (const c of r.contacts) {
    for (const field of ['homePhone', 'mobilePhone', 'workPhone']) {
      if (c[field]) assert.match(c[field].replace(/\D/g, ''), /^20255501\d{2}$/);
    }
    if (c.email) assert.match(c.email, /@example\.invalid$/);
  }
});
console.log(`${passed} address parser tests passed.`);
