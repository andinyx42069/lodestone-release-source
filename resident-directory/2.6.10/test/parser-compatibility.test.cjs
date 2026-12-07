'use strict';
const assert = require('node:assert/strict');
const test = require('node:test');
const parser = require('../src/parser.js');

// Authored coordinate cases only. No production reports or extracted data.
const item = (str, x, y, width = str.length * 4) => ({str, x, y, width, height:9});
const headers = {name:'Resident Name', id:'MRN', unit:'Unit', floor:'Floor', room:'Room / Bed', admitted:'Admission Date'};
const widths = {name:160, id:100, unit:70, floor:50, room:80, admitted:120};
function admission(options = {}) {
  const order = options.order || ['name','unit','floor','room','id','admitted'];
  const values = {name:'Test, Resident 01', id:options.id === undefined ? '00123' : options.id, unit:options.unit || '2West', floor:options.floor || 'G', room:options.room || '12-B', admitted:'12/01/2026'};
  const items = [item('ADMISSION RECORD',20,20), item(options.facility || 'Lodestone Commons',20,35)];
  let x = 20;
  for (const field of order) {
    const label = field === 'id' ? options.idLabel || headers[field] : headers[field], width = label.length * 4 * (options.font || 1);
    items.push(item(label,x + widths[field] / 2 - width / 2,60,width));
    if (values[field]) items.push(item(values[field],x,72));
    x += widths[field];
  }
  if (options.address) {
    items.push(item('Mailing Address',122,130,56), item('Previous Address',408,130,64));
    options.address.forEach((line,index) => items.push(item(line,280,142+index*12)));
    if (options.mailing) options.mailing.forEach((line,index) => items.push(item(line,20,142+index*12)));
    if (options.afterAddress) items.push(...options.afterAddress);
  }
  if (options.contacts !== 'missing') {
    items.push(item('CONTACTS',20,300));
    if (options.contacts !== 'unreadable') {
      for (const [label,left,right] of [['Name',20,120],['Contact Type',120,250],['Relationship',250,320],['Address',320,480],['Phone/Email',480,600]]) {
        const width = label.length * 4 * (options.font || 1);
        items.push(item(label,(left+right-width)/2,312,width));
      }
    }
    items.push(...(options.contactRows || []));
    items.push(item('OTHER INFORMATION',20,420));
  }
  if (options.transform) options.transform(items);
  const scale = options.scale || 1;
  return {pageNumber:options.pageNumber || 1, height:792*scale, items:items.map(i=>({...i,x:i.x*scale,y:i.y*scale,width:i.width*scale,height:i.height*scale}))};
}
const codes = result => result.issues.map(issue=>issue.code);
const complete = pages => {
  const result=parser.parsePages(pages);
  assert.equal(result.complete,true,JSON.stringify(result.issues));
  assert.equal(parser.assertComplete(result),result);
  return result;
};
const rejects = (pages,code) => {
  const result=parser.parsePages(pages);
  assert.equal(result.complete,false);
  assert.ok(codes(result).includes(code),JSON.stringify(result.issues));
  assert.throws(()=>parser.assertComplete(result),error=>error.code==='ADMISSION_PARSE_INCOMPLETE');
  return result;
};

test('MRNs, units, floors and rooms remain opaque across reordered scaled headers',()=>{
  for (const idLabel of ['Resident #','Resident ID','Resident Number','Medical Record #','Medical Record Number','MRN']) {
    for (const id of ['00123','123','ABC001','001A','12-B/2','A.01_02']) {
      for (const variant of [{},{order:['id','room','name','floor','unit','admitted'],font:1.12,scale:1.2},{order:['unit','name','id','admitted','room','floor'],font:0.9,scale:0.85}]) {
        const result=complete([admission({...variant,id,idLabel})]);
        assert.equal(result.records[0].residentId,id);
        assert.equal(result.records[0].room,'12-B');
        assert.equal(result.records[0].firstName,'Resident 01');
      }
    }
  }
});
test('leading zeros and distinct facilities never collapse resident IDs',()=>{
  const result=complete([admission({id:'00123'}),admission({id:'123',pageNumber:2}),admission({id:'00123',facility:'Test Building 01',pageNumber:3})]);
  assert.equal(result.records.length,3);
  assert.equal(new Set(result.records.map(record=>record.key)).size,3);
  assert.deepEqual(result.records.map(record=>record.residentId),['00123','123','00123']);
  const cased=complete([admission({id:'ABC001'}),admission({id:'abc001',pageNumber:2})]);
  assert.deepEqual(cased.records.map(record=>record.residentId),['ABC001','abc001']);
  assert.notEqual(cased.records[0].key,cased.records[1].key);
});
test('already bounded opaque IDs retain header-looking prefixes and delimiter characters',()=>{
  const ids=['MRN:00123','00123','Resident ID:ABC001','ABC001','Resident #:00123','Medical Record ID:A/B','A/B','A|B:C'];
  const result=complete(ids.map((id,index)=>admission({id,idLabel:'Resident #',pageNumber:index+1})));
  assert.equal(result.records.length,ids.length);
  assert.deepEqual(result.records.map(record=>record.residentId),ids);
  assert.equal(new Set(result.records.map(record=>record.key)).size,ids.length);
});
test('five-line addresses retain every source line and the independent mailing column',()=>{
  const lines=['100 Test Lane','Test Address Line 02','Test Address Line 03','Test Address Line 04','Test City, NY 10001'];
  const result=complete([admission({address:lines,mailing:['Same as Previous Address']})]);
  assert.equal(result.records[0].previousAddress,lines.join(' '));
  assert.equal(result.records[0].mailingAddress,lines.join(' '));
});
test('address extraction stops at source labels, sections and actual page footer',()=>{
  for (const boundary of [item('MRN: ABC001',280,178),item('Previous Phone #: 202-555-0100',280,178),item('OTHER INFORMATION',20,178),item('CONTACTS',20,178)]) {
    const result=parser.parsePages([admission({address:['100 Test Lane','Test Address Line 02','Test Address Line 03'],afterAddress:[boundary,item('Test User',280,190)]})]);
    assert.equal(result.records[0].previousAddress,'100 Test Lane Test Address Line 02 Test Address Line 03');
  }
  const result=parser.parsePages([admission({address:['100 Test Lane'],afterAddress:[item('Test User',280,760)]})]);
  assert.equal(result.records[0].previousAddress,'100 Test Lane');
});
test('mixed readable, blank, scanned and unidentified pages never report complete',()=>{
  for (const unknown of [{pageNumber:2,items:[]},{pageNumber:2,items:[item('Test User',20,20)]}]) {
    const result=rejects([admission(),unknown],unknown.items.length?'page-unrecognized':'page-unreadable');
    assert.equal(result.records.length,1);
  }
  rejects([],'document-empty');
});
test('valid empty contacts table differs from absent or unreadable contacts',()=>{
  assert.deepEqual(complete([admission()]).records[0].contacts,[]);
  rejects([admission({contacts:'missing'})],'contacts-section-missing');
  rejects([admission({contacts:'unreadable',contactRows:[item('Test Contact 01',20,324)]})],'contacts-table-unreadable');
  rejects([admission({contactRows:[item('Test Contact 01',20,324)]})],'contact-row-unreadable');
  rejects([admission({contactRows:[item('Test Address Line 01',320,324)]})],'contact-row-unreadable');
});
test('explicit contacts continuation resolves a section absent on the first page',()=>{
  const second=admission({pageNumber:2,contactRows:[item('Test Contact 01',20,324),item('Emergency Contact',120,324)]});
  second.items=second.items.filter(i=>i.y>=300);
  second.items.unshift(item('ADMISSION RECORD CONTINUED',20,20));
  const result=complete([admission({contacts:'missing'}),second]);
  assert.equal(result.records[0].contacts.length,1);
  assert.deepEqual(result.records[0].sourcePages,[1,2]);
  rejects([second],'page-unrecognized');
});
test('source name wrapping and wrapped contact roles remain in their bounded columns',()=>{
  const result=complete([admission({contactRows:[item('Test Contact',20,324),item('Responsible',120,324),item('Sibling',250,324),item('01',20,336),item('Party',120,336),item('Email: test.contact01@example.',480,336),item('invalid',480,348)]})]);
  const contact=result.records[0].contacts[0];
  assert.equal(contact.name,'Test Contact 01');
  assert.equal(contact.role,'Responsible Party');
  assert.equal(contact.email,'test.contact01@example.invalid');
});
test('missing identity and repeated-page field conflicts have nonidentifying fatal issues',()=>{
  rejects([admission({id:''})],'resident-id-missing');
  const result=rejects([admission(),admission({pageNumber:2,room:'12-C'})],'resident-field-conflict');
  assert.ok(result.warnings.some(note=>/Page 2.*Conflicting room/.test(note)));
  assert.equal(JSON.stringify(result.issues).includes('00123'),false);
  assert.equal(JSON.stringify(result.issues).includes('12-C'),false);
  assert.equal(JSON.stringify(result.issues).includes('Resident 01'),false);
});
test('qualified nameless contacts and conflicting details cannot become successful imports',()=>{
  rejects([admission({contactRows:[item('Emergency Contact',120,324)]})],'contact-name-missing');
  const rows=[item('Test Contact 01',20,324),item('Emergency Contact',120,324),item('Email: test.contact01@example.invalid',480,324)];
  rejects([admission({contactRows:rows}),admission({pageNumber:2,contactRows:rows.map(i=>({...i,str:i.str.replace('test.contact01@','test.contact02@')}))})],'contact-field-conflict');
});
test('unrecognized title and ambiguous identity do not gain acceptance from matching labels',()=>{
  rejects([admission({transform:items=>{items[0].str='Test User';}})],'report-title-unrecognized');
  rejects([admission({transform:items=>{const i=items.find(i=>i.str==='Test, Resident 01');i.str='';}})],'resident-name-missing');
});
test('unknown continuation content and narrative continuation words cannot attach silently',()=>{
  const invalid=[
    [item('ADMISSION RECORD CONTINUED',20,20)],
    [item('ADMISSION RECORD CONTINUED',20,20),item('Test User',20,60)],
    [item('ADMISSION RECORD',20,20),item('Test User continued',20,60)],
  ];
  for (const items of invalid) {
    const result=parser.parsePages([admission(),{pageNumber:2,items}]);
    assert.equal(result.complete,false);
    assert.throws(()=>parser.assertComplete(result),error=>error.code==='ADMISSION_PARSE_INCOMPLETE');
  }
  const continued=admission({pageNumber:2});
  continued.items=continued.items.filter(i=>i.y>=300);
  continued.items[0].str='CONTACTS (continued)';
  assert.deepEqual(complete([admission(),continued]).records[0].sourcePages,[1,2]);
});
test('wrapped resident names retain source name text before the next section',()=>{
  const p=admission({transform:items=>{
    items.find(i=>i.str==='Test, Resident 01').str='Test,';
    items.push(item('Resident 01',20,84));
  }});
  const record=complete([p]).records[0];
  assert.equal(record.lastName,'Test'); assert.equal(record.firstName,'Resident 01');
});
test('one address column can continue when a neighboring source field begins',()=>{
  const lines=['100 Test Lane','Test Address Line 02','Test Address Line 03','Test Address Line 04','Test City, NY 10001'];
  const p=admission({address:lines,mailing:['200 Test Lane','Test City, NY 10001'],afterAddress:[item('Previous Phone #:',20,166),item('202-555-0100',20,178)]});
  const record=complete([p]).records[0];
  assert.equal(record.previousAddress,lines.join(' '));
  assert.equal(record.mailingAddress,'200 Test Lane Test City, NY 10001');
});
test('inline source-labeled addresses retain their value and wrapped continuation',()=>{
  const p=admission({transform:items=>items.push(item('Previous Address: 100 Test Lane',20,130),item('Test City, NY 10001',20,142))});
  assert.equal(complete([p]).records[0].previousAddress,'100 Test Lane Test City, NY 10001');
});
test('every contact detail payload is resolved or explicitly unknown',()=>{
  const base=[item('Test Contact 01',20,324),item('Emergency Contact',120,324)];
  rejects([admission({contactRows:base.concat([item('Email: test.contact01@example.invalid',480,324),item('Cell: unreadable',480,336)])})],'contact-details-unreadable');
  rejects([admission({contactRows:base.concat([item('Cell: 202-555-0101',480,324),item('Cell: 202-555-0102',480,336)])})],'contact-field-conflict');
  rejects([admission({contactRows:base.concat([item('Email: test.contact01@example.invalid',480,324),item('Email: test.contact02@example.invalid',480,336)])})],'contact-field-conflict');
  const record=complete([admission({contactRows:base.concat([item('Cell:',480,324),item('202-555-0101',480,336)])})]).records[0];
  assert.equal(record.contacts[0].mobilePhone,'(202) 555-0101');
});
test('contact values containing heading words are data and only full cell-aligned headers repeat',()=>{
  const rows=[item('Test Contact 01',20,324),item('Name Contact Type',120,324),item('Sibling',250,324),item('Cell: 202-555-0101',480,324)];
  const p=admission({contactRows:rows});
  p.items.push(...p.items.filter(i=>i.y===312).map(i=>({...i,y:336})),item('Test Contact 02',20,348),item('Emergency Contact',120,348));
  const contacts=complete([p]).records[0].contacts;
  assert.equal(contacts.length,2);assert.equal(contacts[0].name,'Test Contact 01');
  assert.equal(contacts[0].role,'Name Contact Type');assert.equal(contacts[0].relationship,'Sibling');
  assert.equal(contacts[0].mobilePhone,'(202) 555-0101');assert.equal(contacts[1].name,'Test Contact 02');
  rejects([admission({contactRows:[item('Name',20,324),item('Contact Type',120,324)]})],'contacts-table-unreadable');
});
test('inline unit and floor address values survive while neighboring structured headings remain boundaries',()=>{
  const lines=['100 Test Lane','Unit:02','Floor:G','Test City, NY 10001'];
  const record=complete([admission({address:lines,mailing:['200 Test Lane','Test City, NY 10001'],afterAddress:[item('Previous Phone #:',20,166),item('202-555-0100',20,178)]})]).records[0];
  assert.equal(record.previousAddress,lines.join(' '));assert.equal(record.mailingAddress,'200 Test Lane Test City, NY 10001');
  const structured=admission({address:['100 Test Lane'],afterAddress:[item('Unit',280,154),item('02',330,154),item('Test User',280,166)]});
  assert.equal(complete([structured]).records[0].previousAddress,'100 Test Lane');
});
test('only explicit footer furniture can be excluded from an otherwise open contacts table',()=>{
  const valid=[item('Test Contact 01',20,324),item('Emergency Contact',120,324)];
  const p=admission({contactRows:valid,transform:items=>{items.splice(items.findIndex(i=>i.str==='OTHER INFORMATION'),1);}});
  p.items.push(item('Fictional sample only. No real people or facility.',20,755),item('Page 1 of 1',520,775));
  assert.equal(complete([p]).records[0].contacts.length,1);
  for(const extra of [[item('Test Contact 02',20,760),item('Emergency Contact',120,760)],[item('Cell: 202-555-0102',480,760)],[item('Test User',20,760)]]) {
    const failed=rejects([{...p,items:p.items.concat(extra)}],'contact-row-unaccounted');
    assert.equal(failed.records[0].contacts.length,1);
    assert.equal(failed.records[0].contacts[0].mobilePhone,'');
  }
});
test('extra resident blocks and rows before the contacts header cannot be ignored',()=>{
  rejects([admission({transform:items=>items.push(item('Resident Name',20,200),item('MRN',380,200),item('Test, Resident 02',20,212),item('ABC002',380,212))})],'resident-identity-multiple');
  rejects([admission({transform:items=>items.push(item('Test Contact 01',20,306))})],'contact-row-unreadable');
});
