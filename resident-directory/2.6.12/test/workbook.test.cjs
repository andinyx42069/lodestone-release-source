'use strict';
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const Workbook = require('../src/workbook.js');
const County = require('../src/county.js');
const Workflows = require('../src/contact-workflows.js');
const XLSX = require('../vendor/xlsx.full.min.js');
const runtime = fs.readFileSync(path.join(__dirname, '../vendor/xlsx.full.min.js'));
assert.equal(runtime.length, 951904);
assert.equal(crypto.createHash('sha256').update(runtime).digest('hex'), 'cc015130aa8521e7f088f88898eba949ccdcbfb38df0bd129b44b7273c3a6f41');
assert.equal(XLSX.version, '0.20.3');
const previousXlsx = globalThis.XLSX;
globalThis.XLSX = XLSX;
const options = {building: 'Lodestone Commons', sample: true, generatedAt: new Date(2026, 11, 5, 10, 30), countyApi: County, contactWorkflows: Workflows};
let checks = 0;
function test(name, run) {run(); checks++; console.log('PASS ' + name);}
const contact = (number, changes) => ({name: 'Test Contact ' + String(number).padStart(2, '0'), relationship: 'Daughter', role: 'Responsible Party', responsibleParty: true,
  mobilePhone: '(202) 555-' + String(100 + number).padStart(4, '0'), homePhone: '', workPhone: '', email: 'test.contact' + String(number).padStart(2, '0') + '@example.invalid', address: '2 Test Street', ...changes});
const resident = (number, changes) => ({lastName: 'Test', firstName: 'Resident ' + String(number).padStart(2, '0'), residentId: 'MG-' + (1000 + number), room: '101-A', campus: 'Lodestone Commons',
  previousAddress: '1 Test Street, Test City, NY 11201', mailingAddress: '1 Test Street, Test City, NY 11201', contacts: [contact(number)], ...changes});
const cells = row => row.map(c => c.v);
const named = (model, name) => model.sheets.find(s => s.name === name);

// Separate unit fixture matching the approved 40-resident mockup's distributions.
// It does not replace or modify the four-resident built-in sample.
function reference40() {
  const fips = ['36047','36081','36061','36005','36059','36119','36085','', '36005','36047','36081','36061','36005','36059','36119','36047','36081','36061','36005','36059','36047','36081','36061','36005','36047','36081','36061','36005','36047','36081','36061','36047','36081','36061','36047','36081','36047','36081','36047','36047'];
  const missingPhone = new Set([8,13,23,28,38,39,43]), missingEmail = new Set([4,10,16,22,28,34,39,40,44,46]);
  const relationships = ['Daughter','Son','Spouse','Niece','Nephew','Sibling','Granddaughter','Grandson','Friend'];
  let nextContact = 0;
  return fips.map((fip, index) => {
    const number = index + 1, address = number + ' Test Street, Test City, NY ' + (fip ? '11201' : '10463');
    const contacts = Array.from({length: number % 4 === 1 ? 2 : 1}, (_, offset) => {
      const c = ++nextContact, responsibleParty = offset === 0 && number !== 13;
      return contact(c, {responsibleParty, role: responsibleParty ? 'Responsible Party' : 'Emergency Contact', relationship: relationships[c % relationships.length],
        mobilePhone: missingPhone.has(c) ? '' : '(202) 555-' + String(100 + c).padStart(4, '0'), email: missingEmail.has(c) ? '' : 'test.contact' + String(c).padStart(2, '0') + '@example.invalid'});
    });
    return resident(number, {room: String(((number % 3) + 1) * 100 + number) + (number % 2 ? '-A' : '-B'), previousAddress: address, mailingAddress: address, contacts,
      ...(fip ? {countyConfirmation: {fips: fip, address}} : {})});
  });
}
const reference = reference40();

function packageXml(bytes, name) {
  const zip = XLSX.CFB.read(bytes, {type: 'array'}), entry = XLSX.CFB.find(zip, '/xl/' + name);
  assert(entry, name);return new TextDecoder().decode(entry.content);
}
function xmlCell(xml, address) {
  const match = xml.match(new RegExp('<c\\b[^>]*\\br="' + address + '"[^>]*>[\\s\\S]*?<\\/c>'));
  assert(match, 'Missing cell ' + address);return match[0];
}
function cellStyle(styles, sheet, address) {
  const id = Number(xmlCell(sheet, address).match(/\bs="(\d+)"/)[1]);
  const xfs = styles.match(/<cellXfs\b[^>]*>([\s\S]*?)<\/cellXfs>/)[1].match(/<xf\b[^>]*>[\s\S]*?<\/xf>/g);
  const xf = xfs[id], fontId = Number(xf.match(/\bfontId="(\d+)"/)[1]), borderId = Number(xf.match(/\bborderId="(\d+)"/)[1]);
  const fonts = styles.match(/<fonts\b[^>]*>([\s\S]*?)<\/fonts>/)[1].match(/<font>[\s\S]*?<\/font>/g);
  const borders = styles.match(/<borders\b[^>]*>([\s\S]*?)<\/borders>/)[1].match(/<border>[\s\S]*?<\/border>/g);
  return {xf, font: fonts[fontId], border: borders[borderId]};
}

try {
  test('Possible ZIP counties exports actual ZIP rows while city/manual/Census assignments preserve raw addresses', () => {
    const missing='1 Test Street, Brooklyn NY',mismatch='2 Test Street, Brooklyn NY 10001',manual='3 Test Street, York NY',census='4 Test Street, Bronx NY 10001';
    const source=[resident(1,{previousAddress:missing}),resident(2,{previousAddress:mismatch}),resident(3,{previousAddress:manual,countyConfirmation:{fips:'36051',address:manual}}),resident(4,{previousAddress:census,censusMatch:{fips:'36005',address:census}})];
    const before=JSON.stringify(source),model=Workbook.buildModel(source,options),rows=named(model,'Residents').rows.slice(5).map(cells);
    assert.equal(County.analyze(source[0]).candidateSource,'city');assert.equal(County.analyze(source[0]).candidates.length,2);assert.equal(rows[0][6],'');assert.equal(rows[0][4],'');assert.equal(rows[0][5],'County not matched');
    assert.equal(County.analyze(source[1]).candidateSource,'zip');assert.equal(rows[1][5],'New York County, NY');assert.equal(rows[1][6],'New York County, NY (100% residential addresses)');assert(!/Kings|Queens/.test(rows[1][6]));
    assert.equal(rows[2][5],'Livingston County, NY');assert.equal(rows[2][6],'');assert.equal(rows[3][5],'Bronx County, NY');assert.equal(rows[3][6],'New York County, NY (100% residential addresses)');
    assert.deepEqual(rows.map(r=>r[3]),source.map(r=>r.previousAddress));assert.equal(JSON.stringify(source),before);
    const book=XLSX.read(Workbook.write(model),{type:'array'});assert.equal(book.Sheets.Residents.G5.v,'Possible ZIP counties');assert.equal(book.Sheets.Residents.G6.v,'');assert.equal(book.Sheets.Residents.G7.v,rows[1][6]);assert.equal(book.Sheets.Residents.F8.v,'Livingston County, NY');assert.equal(book.Sheets.Residents.F9.v,'Bronx County, NY');
  });
  test('county counts use assigned single, confirmed and Census counties, never split-ZIP candidates', () => {
    const address = '2 Test Street, Test City, NY 10463';
    const records = [resident(1), resident(2, {previousAddress: address, countyConfirmation: {fips: '36005', address}}),
      resident(3, {previousAddress: address, censusMatch: {fips: '36005', address}}), resident(4, {previousAddress: address})];
    assert.deepEqual(records.map(r => County.analyze(r).status), ['single','confirmed','census','split']);
    const summary = Workbook.countySummary(records, {countyApi: County});
    assert.equal(summary.total, 4);
    assert.deepEqual(summary.rows.map(r => [r.label,r.count,r.percent,r.unassigned]), [['Bronx County, NY',2,50,false],['Kings County, NY',1,25,false],['County not assigned',1,25,true]]);
    assert.equal(summary.rows[2].key, Workbook.NO_COUNTY);
  });
  test('county ordering breaks equal counts by county name and always leaves unassigned last', () => {
    const records = [resident(1), resident(2, {previousAddress:'2 Test Street, Test City, NY 10451'}),
      ...[3,4,5].map(n => resident(n, {previousAddress:''}))];
    assert.deepEqual(Workbook.countySummary(records, {countyApi:County}).rows.map(r=>[r.label,r.count]), [['Bronx County, NY',1],['Kings County, NY',1],['No previous address',3]]);
    assert.deepEqual(Workbook.countySummary([]), {total:0,rows:[]});
  });
  test('percentages round positive halves up without rounding the fraction first', () => {
    const countyApi = {counties:County.counties, analyze:r=>({assigned:true,countyFips:r.testFips})};
    const twoHundred = Array.from({length:200},(_,i)=>({testFips:i<57?'36047':'36005'}));
    assert.equal(Workbook.countySummary(twoHundred,{countyApi}).rows.find(r=>r.fips==='36047').percent,29);
    const forty = Array.from({length:40},(_,i)=>({testFips:i===0?'36047':'36005'}));
    assert.equal(Workbook.countySummary(forty,{countyApi}).rows.find(r=>r.fips==='36047').percent,3);
  });
  test('reference40 matches approved county, resident, contact and gap totals without mutating records', () => {
    const input = reference.slice().reverse(), before = JSON.stringify(input), model = Workbook.buildModel(input,options);
    assert.equal(JSON.stringify(input),before);
    assert.equal(model.residentCount,40);assert.equal(model.contactCount,50);
    assert.deepEqual(model.sheets.map(s=>s.name),['Summary','Residents','Contacts','Contact gaps']);
    assert.equal(model.filename,'Lodestone-Commons-Resident-Directory-2026-12-05-Fictional-Sample.xlsx');
    assert.deepEqual(model.countySummary.rows.map(r=>[r.label,r.count,r.percent]),[
      ['Kings County, NY',11,28],['Queens County, NY',9,23],['New York County, NY',7,18],['Bronx County, NY',6,15],['Nassau County, NY',3,8],['Westchester County, NY',2,5],['Richmond County, NY',1,3],['County not assigned',1,3]]);
    assert.equal(named(model,'Residents').rows.length,45);assert.equal(named(model,'Contacts').rows.length,55);assert.equal(named(model,'Contact gaps').rows.length,21);
    assert.equal(named(model,'Residents').rows[5][0].v,'Test, Resident 01');assert.equal(named(model,'Residents').rows[44][0].v,'Test, Resident 40');
    const gaps = named(model,'Contact gaps').rows.slice(5).map(cells);
    assert.equal(gaps.filter(r=>r[4]==='Responsible party').length,1);assert.equal(gaps.filter(r=>r[4]==='Phone').length,5);assert.equal(gaps.filter(r=>r[4]==='Email').length,8);assert.equal(gaps.filter(r=>r[4]==='Phone, email').length,2);
    const at = gaps.findIndex(r=>r[0]==='Test, Resident 13');
    assert.deepEqual(gaps.slice(at,at+2),[['Test, Resident 13','213-A','','','Responsible party'],['Test, Resident 13','213-A','Test Contact 16','Grandson','Email']]);
  });
  test('all four sheet column headers and approved widths are explicit', () => {
    const model=Workbook.buildModel(reference,options);
    assert.deepEqual(cells(named(model,'Residents').rows[4]),['Resident','Room / bed','Resident ID','Previous address','ZIP','County','Possible ZIP counties','Facility in report','Mailing address']);
    assert.deepEqual(cells(named(model,'Contacts').rows[4]),['Resident','Room / bed','Resident ID','County','Contact name','Relationship','Recorded role','Mobile phone','Home phone','Work phone','Email','Contact address']);
    assert.deepEqual(cells(named(model,'Contact gaps').rows[4]),['Resident','Room / bed','Contact','Relationship','Missing']);
    assert.deepEqual(model.sheets.map(s=>s.widths),[[40,14,16],[24,11,12,34,8,24,44,20,34],[24,11,12,24,18,15,20,16,16,14,32,36],[24,11,20,15,22]]);
    assert(!cells(named(model,'Contacts').rows[4]).includes('Responsible party'));
  });
  test('gaps are per contact, preserve recorded-presence rules, and include contactless residents once', () => {
    const r1=resident(1,{contacts:[contact(1),contact(2,{responsibleParty:false,role:'Emergency Contact',mobilePhone:' - ',homePhone:' n/a ',workPhone:'\u2014',email:' N / A '})]});
    const r2=resident(2,{contacts:[contact(3,{responsibleParty:false,role:'Emergency Contact',email:'recorded but not validated'})]});
    const r3=resident(3,{contacts:[]});
    assert.deepEqual(Workflows.contactCoverage(r1).gaps,[]);
    const gaps=named(Workbook.buildModel([r3,r2,r1],options),'Contact gaps').rows.slice(5).map(cells);
    assert.deepEqual(gaps,[['Test, Resident 01','101-A','Test Contact 02','Daughter','Phone, email'],['Test, Resident 02','101-A','','','Responsible party'],['Test, Resident 03','101-A','','','Responsible party']]);
  });
  test('Summary formulas contain exact mockup references and unrounded numeric caches', () => {
    const summary=named(Workbook.buildModel(reference,options),'Summary');
    assert.deepEqual(summary.headers,[5,17]);assert.deepEqual(summary.groupRows,[14]);
    assert.equal(summary.rows[5][1].f,'COUNTIF(Residents!$F$6:$F$45,A6)');assert.equal(summary.rows[5][1].v,11);
    assert.equal(summary.rows[5][2].f,'IF($B$14=0,0,B6/$B$14)');assert.equal(summary.rows[5][2].v,.275);
    assert.equal(summary.rows[12][1].f,'B14-SUM(B6:B12)-COUNTIF(Residents!$F$6:$F$45,"No previous address")');assert.equal(summary.rows[12][1].v,1);
    assert.equal(summary.rows[13][1].f,'COUNTA(Residents!$A$6:$A$45)');assert.equal(summary.rows[13][1].v,40);
    assert.deepEqual(summary.rows.slice(17).map(r=>[r[1].f,r[1].v]),[[`COUNTIF('Contact gaps'!$E$6:$E$21,"Responsible party")`,1],[`COUNTIF('Contact gaps'!$E$6:$E$21,"*hone*")`,7],[`COUNTIF('Contact gaps'!$E$6:$E$21,"*mail*")`,10]]);
  });
  test('zero gap rows and all-unassigned lists avoid reversed ranges and circular formulas', () => {
    const complete=Workbook.buildModel([resident(1)],options), summary=named(complete,'Summary');
    assert(!complete.countySummary.rows.some(r=>r.unassigned));assert.equal(named(complete,'Contact gaps').rows.length,5);
    assert(summary.rows.flat().filter(c=>c.f&&c.f.includes('Contact gaps')).every(c=>c.f.includes('$E$6:$E$6')&&c.v===0));
    const allUnknown=Workbook.buildModel([resident(1,{previousAddress:''}),resident(2,{previousAddress:''})],options);
    const unknownSummary=named(allUnknown,'Summary');assert.equal(unknownSummary.rows[5][1].f,'COUNTIF(Residents!$F$6:$F$7,A6)');assert.equal(unknownSummary.rows[5][1].v,2);
    const empty=Workbook.buildModel([],options);assert.equal(empty.residentCount,0);assert(empty.sheets[0].rows.flat().filter(c=>c.f).every(c=>Number.isFinite(c.v)));
  });
  test('actual SheetJS ZIP round-trip retains all21 trusted formulas and cached numeric values', () => {
    const model=Workbook.buildModel(reference,options), bytes=Workbook.write(model);assert(bytes instanceof Uint8Array);assert.equal(Buffer.from(bytes).subarray(0,2).toString(),'PK');
    const book=XLSX.read(bytes,{type:'array',cellFormula:true,cellNF:true});assert.deepEqual(book.SheetNames,['Summary','Residents','Contacts','Contact gaps']);
    assert.equal(book.Sheets.Summary.B6.f,'COUNTIF(Residents!$F$6:$F$45,A6)');assert.equal(book.Sheets.Summary.B6.v,11);assert.equal(book.Sheets.Summary.C6.v,.275);assert.equal(book.Sheets.Summary.C6.z,'0%');
    assert.equal(book.Sheets.Summary.B18.v,1);assert.equal(book.Sheets.Summary.B19.v,7);assert.equal(book.Sheets.Summary.B20.v,10);
    const summary=packageXml(bytes,'worksheets/sheet1.xml');assert.equal((summary.match(/<f>/g)||[]).length,21);assert.equal((summary.match(/<f>/g)||[]).length,(summary.match(/<f>[\s\S]*?<\/f><v>/g)||[]).length);
    for(let n=2;n<=4;n++)assert(!packageXml(bytes,'worksheets/sheet'+n+'.xml').includes('<f>'));
    assert.match(packageXml(bytes,'workbook.xml'),/<calcPr\b[^>]*calcMode="auto"[^>]*fullCalcOnLoad="1"/);
  });
  test('data views freeze at A6, filter full data and preserve title/header/body styles', () => {
    const bytes=Workbook.write(Workbook.buildModel(reference,options)), styles=packageXml(bytes,'styles.xml');
    for(let n=1;n<=4;n++)assert.match(packageXml(bytes,'worksheets/sheet'+n+'.xml'),/showGridLines="0"/);
    const residents=packageXml(bytes,'worksheets/sheet2.xml'),summary=packageXml(bytes,'worksheets/sheet1.xml');
    assert.match(residents,/<pane ySplit="5" topLeftCell="A6"[^>]*state="frozen"/);assert.match(residents,/<autoFilter ref="A5:I45"/);
    assert.match(packageXml(bytes,'worksheets/sheet3.xml'),/<autoFilter ref="A5:L55"/);assert.match(packageXml(bytes,'worksheets/sheet4.xml'),/<autoFilter ref="A5:E21"/);
    assert(!summary.includes('<pane'));assert(!summary.includes('<autoFilter'));
    assert.match(residents,/<row r="1" ht="24"/);assert.match(residents,/<row r="2" ht="18"/);assert.match(residents,/<row r="5" ht="31"/);
    const title=cellStyle(styles,residents,'A1'),header=cellStyle(styles,residents,'A5'),body=cellStyle(styles,residents,'A6'),total=cellStyle(styles,summary,'A14'),percent=cellStyle(styles,summary,'C6'),unknown=cellStyle(styles,summary,'C13');
    assert.match(title.font,/<name val="Georgia"/);assert.match(title.font,/<sz val="16"/);assert.match(title.font,/FF17201D/);
    assert.match(header.font,/<name val="Arial"/);assert.match(header.font,/<sz val="10"/);assert.match(header.font,/<b\/>/);assert.match(header.border,/<bottom style="thin"><color rgb="FF3F6170"/);
    assert.match(body.font,/<name val="Arial"/);assert.match(body.font,/FF17201D/);assert.match(total.font,/<b\/>/);assert.match(total.border,/<top style="thin"><color rgb="FFD6E3E6"/);
    assert.match(percent.xf,/numFmtId="9"/);assert.match(percent.xf,/horizontal="right"/);assert.match(unknown.font,/FFB8355A/);
  });
  test('source strings remain literal inline text and blank responsible-party cells stay blank', () => {
    const r=resident(1,{residentId:'000123',previousAddress:'1 Test Street, Test City, MA 02108',contacts:[contact(1,{name:'=1+1',responsibleParty:false,role:'Emergency Contact',email:'<Test & value>'})]});
    const model=Workbook.buildModel([r],options),bytes=Workbook.write(model),book=XLSX.read(bytes,{type:'array',cellFormula:true});
    assert.equal(book.Sheets.Residents.C6.v,'000123');assert.equal(book.Sheets.Residents.E6.v,'02108');assert.equal(book.Sheets.Contacts.E6.v,'=1+1');assert.equal(book.Sheets.Contacts.E6.f,undefined);assert.equal(book.Sheets.Contacts.K6.v,'<Test & value>');
    const contactXml=packageXml(bytes,'worksheets/sheet3.xml');assert.match(xmlCell(contactXml,'E6'),/t="inlineStr"/);assert.match(contactXml,/&lt;Test &amp; value&gt;/);assert(!contactXml.includes('<hyperlink'));
    const gaps=named(model,'Contact gaps');assert.equal(gaps.rows[5][2].v,'');assert.equal(gaps.rows[5][3].v,'');
    assert(!xmlCell(packageXml(bytes,'worksheets/sheet4.xml'),'C6').includes('>-<'));
  });
  test('write requires the pinned library version and invalid generation dates fail clearly', () => {
    const model=Workbook.buildModel(reference,options);globalThis.XLSX={version:'0.20.2',CFB:XLSX.CFB};assert.throws(()=>Workbook.write(model),/bundled workbook library/);globalThis.XLSX=XLSX;
    assert.throws(()=>Workbook.buildModel(reference,{...options,generatedAt:'invalid'}),/workbook date/);
    assert.equal(Workbook.buildModel(reference,{...options,sample:false}).filename,'Lodestone-Commons-Resident-Directory-2026-12-05.xlsx');
  });

  test('address presence uses previousAddress only, retaining malformed and partial recorded text', () => {
    for(const previousAddress of [undefined,null,'',' \t\r\n ','\u00a0 \u00a0',' - ','---',' \u2010\u2014_ '] )assert.equal(Workbook.hasPreviousAddress({previousAddress,mailingAddress:'1 Test Street NY 11201',contacts:[{address:'2 Test Street NY 11201'}]}),false);
    for(const previousAddress of ['Apartment 4','not a postal address','0','- -','N/A','None'])assert.equal(Workbook.hasPreviousAddress({previousAddress}),true);
    const records=[resident(41,{previousAddress:' \u00a0 ',contacts:[]}),resident(42,{previousAddress:'Apartment 4',contacts:[]}),resident(43,{previousAddress:'1 Test Street NY 10463',contacts:[]})];
    const before=JSON.stringify(records),summary=Workbook.countySummary(records,{countyApi:County});assert.equal(JSON.stringify(records),before);assert.equal(summary.total,3);
    assert.deepEqual(summary.rows.map(r=>[r.key,r.label,r.count,r.percent,r.unassigned]),[[Workbook.NO_COUNTY,'County not assigned',2,67,true],[Workbook.NO_PREVIOUS_ADDRESS,'No previous address',1,33,true]]);
  });
  test('valid assigned county takes precedence over absent text and zero categories hide independently', () => {
    const countyApi={counties:County.counties,analyze:r=>({assigned:r.assigned,countyFips:r.assigned?'36047':'',status:'unmatched',candidates:[]})};
    const assigned=resident(1,{previousAddress:'',assigned:true}),blank=resident(2,{previousAddress:'',assigned:false}),present=resident(3,{previousAddress:'Apartment 4',assigned:false});
    assert.deepEqual(Workbook.countySummary([assigned],{countyApi}).rows.map(r=>r.key),['36047']);
    assert.deepEqual(Workbook.countySummary([assigned,blank],{countyApi}).rows.map(r=>r.key),['36047',Workbook.NO_PREVIOUS_ADDRESS]);
    assert.deepEqual(Workbook.countySummary([assigned,present],{countyApi}).rows.map(r=>r.key),['36047',Workbook.NO_COUNTY]);
    const model=Workbook.buildModel([assigned,blank,present],{...options,countyApi});assert.deepEqual(named(model,'Residents').rows.slice(5).map(r=>r[5].v),['Kings County, NY','No previous address','County not matched']);assert.deepEqual(named(model,'Contacts').rows.slice(5).map(r=>r[3].v),['Kings County, NY','County not matched','County not matched']);
  });
  test('43-resident Summary has two wine categories with live formulas and numeric caches over all43', () => {
    const records=reference40(),unconfirmed=records.find(r=>r.residentId==='MG-1009');unconfirmed.previousAddress='9 Test Street, Test City, NY 10463';delete unconfirmed.countyConfirmation;for(let n=41;n<=43;n++)records.push(resident(n,{previousAddress:n===42?' \u00a0 ':n===43?null:'',contacts:[]}));
    const before=JSON.stringify(records),model=Workbook.buildModel(records,options),summary=named(model,'Summary');assert.equal(JSON.stringify(records),before);assert.equal(model.residentCount,43);assert.equal(model.contactCount,50);
    assert.deepEqual(model.countySummary.rows.map(r=>[r.label,r.count,r.percent]),[['Kings County, NY',11,26],['Queens County, NY',9,21],['New York County, NY',7,16],['Bronx County, NY',5,12],['Nassau County, NY',3,7],['Westchester County, NY',2,5],['Richmond County, NY',1,2],['County not assigned',2,5],['No previous address',3,7]]);
    assert.equal(summary.rows[12][1].f,'B15-SUM(B6:B12)-COUNTIF(Residents!$F$6:$F$48,"No previous address")');assert.equal(summary.rows[12][1].v,2);assert.equal(summary.rows[13][1].f,'COUNTIF(Residents!$F$6:$F$48,A14)');assert.equal(summary.rows[13][1].v,3);assert.equal(summary.rows[14][1].f,'COUNTA(Residents!$A$6:$A$48)');assert.equal(summary.rows[14][1].v,43);
    for(const index of [12,13]){for(const c of summary.rows[index])assert.equal(c.tone,'wine');assert.equal(summary.rows[index][2].v,summary.rows[index][1].v/43);assert.equal(summary.rows[index][2].f,'IF($B$15=0,0,B'+(index+1)+'/$B$15)');}
    const bytes=Workbook.write(model),book=XLSX.read(bytes,{type:'array',cellFormula:true,cellNF:true});assert.equal(book.Sheets.Summary.B13.v,2);assert.equal(book.Sheets.Summary.B14.v,3);assert.equal(book.Sheets.Summary.B15.v,43);assert.equal(book.Sheets.Summary.C13.v,2/43);assert.equal(book.Sheets.Summary.C14.v,3/43);assert.equal(book.Sheets.Summary.C13.z,'0%');assert.equal(book.Sheets.Summary.C14.z,'0%');
    const xml=packageXml(bytes,'worksheets/sheet1.xml'),styles=packageXml(bytes,'styles.xml');assert.match(cellStyle(styles,xml,'A13').font,/FFB8355A/);assert.match(cellStyle(styles,xml,'C14').font,/FFB8355A/);
    assert.deepEqual(named(model,'Residents').rows.slice(-3).map(r=>r[5].v),['No previous address','No previous address','No previous address']);assert.equal(named(model,'Contacts').rows.length,55);
  });
  console.log('Workbook tests: '+checks+' passed');
} finally {
  if(previousXlsx===undefined)delete globalThis.XLSX;else globalThis.XLSX=previousXlsx;
}
