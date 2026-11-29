const assert=require('node:assert/strict'),vm=require('node:vm'),build=require('./build-source.cjs');const box={};vm.runInNewContext(build.scripts[0],box);const m=box.MajorInjury;
const fall=(injuryNoted,narrative='')=>({injuryNoted,narrative:{desc:narrative}});
assert.equal(m.severity(fall(['Fracture']),{}),'major');assert.equal(m.severity(fall(['Dislocation']),{}),'major');
assert.equal(m.severity(fall(['Bruise'],'Resident sustained fracture, closed head injury and loss of consciousness.'),{}),'minor','narrative does not decide the facility flag');
assert.equal(m.severity(fall([],'Closed head injury and loss of consciousness.'),{}),'unknown');
assert.equal(m.severity(fall(['Fracture']),{majorInjuryFindings:[]}),'minor');assert.equal(m.severity(fall(['Bruise']),{majorInjuryFindings:['Bruise']}),'major');
assert.equal(m.severity(fall(['Unknown injury label: Fracture']),{}),'major');
const marked={...fall(['None']),majorInjuryDecision:{value:true,by:'Reviewer',at:'2026-11-05T12:00:00Z'}};assert.equal(m.severity(marked,{majorInjuryFindings:[]}),'major');marked.majorInjuryDecision.value=false;marked.injuryNoted=['Fracture'];assert.equal(m.severity(marked,{}),'minor','individual unmark overrides selected finding');
for(const value of [null,{},[''],['Fracture',' fracture '],['x'.repeat(201)]]){if(value===null)continue;assert.throws(()=>m.validate({majorInjuryFindings:value}));}
for(const d of [{value:'true',by:'Reviewer',at:'2026-11-05'},{value:true,by:'',at:'2026-11-05'},{value:false,by:'Reviewer',at:'bad'}])assert.throws(()=>m.validateDecision(d));
console.log('PASS: finding selections, narrative independence, unknown findings, individual mark/unmark precedence and schema rejection.');
