'use strict';
const assert=require('node:assert/strict');
const tools=require('../src/directory-tools.js');
let count=0;
function test(name,run){run();count++;console.log('PASS '+name);}
test('search folds accents while preserving original test values',()=>{
 const values=['Tést','Exämple','Tést-Labël'];
 for(const query of ['test','example','test label'])assert(tools.matchesSearch(values,query));
 assert.deepEqual(values,['Tést','Exämple','Tést-Labël']);
});
test('search ignores straight and typographic apostrophes and hyphens',()=>{
 assert(tools.matchesSearch(["Test'Label"],'testlabel'));assert(tools.matchesSearch(['Test’Label'],'testlabel'));
 assert(tools.matchesSearch(['Tést–Labël'],'test label'));
});
test('phone digit search ignores formatting within each phone',()=>{
 for(const query of ['2025550113','(202) 555-0113','202-555-0113'])assert(tools.matchesSearch([],query,['(202) 555-0113 ext 45']));
 assert(!tools.matchesSearch([],'2025550113',['202-555','0113']));
});
test('search does not match a candidate county absent from its supplied searchable fields',()=>{
 assert(!tools.matchesSearch(['Test, Resident 01','South Bend, IN 46637'],'jose'));
 assert(tools.matchesSearch(['Test, Resident 01','St. Joseph County, IN'],'jose'));
});
test('ordinary resident IDs and blank queries keep their prior search behavior',()=>{
 assert(tools.matchesSearch(['Test, Resident 06','QA-104'],'qa-104'));assert(tools.matchesSearch(['Any record'],'  '));
 assert(!tools.matchesSearch(['Test, Resident 06'],'Resident 05'));
});
test('reimport comparison includes each changed resident and contact field',()=>{
 const before={lastName:'Test',firstName:'Resident 01',residentId:'A',campus:'Lodestone Commons',room:'-',mailingAddress:'Old mailing',previousAddress:'Old previous',contacts:[{name:'Test Contact 11',role:'Family',relationship:'Sibling',responsibleParty:false,mobilePhone:'202-555-0100',homePhone:'',workPhone:'',email:'old@example.invalid',address:'Old address'}]};
 const after={...before,lastName:'Test Changed',firstName:'Resident 14',residentId:'A2',campus:'West',room:'101-B',mailingAddress:'New mailing',previousAddress:'New previous',contacts:[{name:'Test Contact 12',role:'Primary',relationship:'Friend',responsibleParty:true,mobilePhone:'202-555-0113',homePhone:'202-555-0114',workPhone:'202-555-0115',email:'new@example.invalid',address:'New address'}]};
 const rows=tools.recordChanges(before,after);
 assert.equal(rows.length,16);assert.deepEqual(rows.find(row=>row.label==='Room / bed'),{label:'Room / bed',before:'-',after:'101-B'});
 assert.deepEqual(rows.find(row=>row.label==='Test Contact 12 · Email'),{label:'Test Contact 12 · Email',before:'old@example.invalid',after:'new@example.invalid'});
});
test('added and removed contacts have an explicit comparison even when empty',()=>{
 assert(tools.recordChanges({contacts:[]},{contacts:[{}]}).some(row=>row.label==='Contact 1'&&row.after==='Recorded'));
 assert(tools.recordChanges({contacts:[{}]},{contacts:[]}).some(row=>row.label==='Contact 1'&&row.after==='Removed'));
});
test('reimport labels prefer incoming names and retain prior names for removals or blank incoming names',()=>{
 const before={contacts:[{name:'Test Contact 09',mobilePhone:'202-555-0101'}]};
 assert(tools.recordChanges(before,{contacts:[{name:'Test Contact 09',mobilePhone:'202-555-0199'}]}).some(row=>row.label==='Test Contact 09 · Mobile phone'));
 assert(tools.recordChanges(before,{contacts:[{name:'Test Contact 10',mobilePhone:'202-555-0199'}]}).every(row=>row.label.startsWith('Test Contact 10 · ')));
 assert(tools.recordChanges(before,{contacts:[{name:' ',mobilePhone:'202-555-0199'}]}).some(row=>row.label==='Test Contact 09 · Mobile phone'));
 assert(tools.recordChanges(before,{contacts:[]}).some(row=>row.label==='Test Contact 09'&&row.after==='Removed'));
 assert(tools.recordChanges({contacts:[]},before).some(row=>row.label==='Test Contact 09'&&row.after==='Recorded'));
});
test('unnamed contacts alone use a numbered fallback without changing source names',()=>{
 const before={contacts:[{name:'  ',email:'old@example.invalid'}]},after={contacts:[{name:'',email:'new@example.invalid'}]};
 const original=JSON.stringify([before,after]);
 assert(tools.recordChanges(before,after).every(row=>row.label.startsWith('Contact 1 · ')));
 assert.equal(JSON.stringify([before,after]),original);
});
test('unchanged import produces no differences and comparisons do not mutate records',()=>{
 const before={lastName:'Test',room:'',contacts:[{name:'Test Contact 13',responsibleParty:true,email:'test.contact06@example.invalid'}]};
 const original=JSON.stringify(before);assert.deepEqual(tools.recordChanges(before,JSON.parse(original)),[]);assert.equal(JSON.stringify(before),original);
});
console.log(count+' directory search and reimport checks passed.');
