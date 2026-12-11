import assert from 'node:assert/strict';
import test from 'node:test';
import {bindReportFacility,validateFacilityIdentifiers} from '../src/facility.mjs';
import {createStore,mergeReports,residentKey} from '../src/model.mjs';
import {parseBuildingFile,validateFile} from '../src/persistence.mjs';

// Authored Test metadata only. Number and Code are different printed fields.
const NAME='Test Facility';
const CODE='00Test.Code-A',NUMBER='0007';
const metadata={
  behaviors:{facility:NAME,facilityCode:CODE},
  orders:{facility:NAME,facilityId:NUMBER,facilityCode:CODE},
  prn:{facility:NAME,facilityCode:CODE},
};
const clone=value=>JSON.parse(JSON.stringify(value));
const permutations=[
  ['behaviors','orders','prn'],['behaviors','prn','orders'],
  ['orders','behaviors','prn'],['orders','prn','behaviors'],
  ['prn','behaviors','orders'],['prn','orders','behaviors'],
];
function file(facility){
  const store=createStore({facility}),pccId='000TEST-Resident.A',key=residentKey(facility.id,pccId);
  store.residents[key]={key,pccId,name:'Test, Facility Resident',longStay:true,unit:'Test Unit',room:'Test Room'};
  store.behaviors=[{key:'test-facility-charting',residentKey:key,date:'2027-02-10',time:'09:00',behaviors:['Pacing'],interventions:[{name:'Redirect',outcome:'Better'}]}];
  store.coverage.behaviors=[{from:'2027-02-10',to:'2027-02-10'}];
  return store;
}

for(const sequence of permutations)test(`typed Code binds report families in ${sequence.join(' -> ')} order`,()=>{
  let known=null;const first=clone(metadata[sequence[0]]);
  for(const family of sequence){
    const before=known?clone(known):null,input=clone(metadata[family]);
    const next=bindReportFacility(input,'',known);
    assert.deepEqual(input,metadata[family],'binding does not mutate source metadata');
    if(known){assert.deepEqual(known,before);assert.equal(next.id,known.id,'arrival order never changes an existing building key');}
    known=next;assert.equal(known.sourceId,CODE);assert.equal(known.sourceIdentifiers.code,CODE);
  }
  assert.equal(known.id,'pcc:'+CODE);
  assert.deepEqual(known.sourceIdentifiers,{code:CODE,number:NUMBER});
  assert.notEqual(known.sourceIdentifiers.code,known.sourceIdentifiers.number);
  assert.deepEqual(metadata[sequence[0]],first);
  assert.doesNotThrow(()=>validateFile(file(known)));
});

test('identifier case, punctuation and leading zeros are not normalized away',()=>{
  const known=bindReportFacility(metadata.orders);
  assert.equal(known.sourceIdentifiers.code,CODE);assert.equal(known.sourceIdentifiers.number,NUMBER);
  for(const incoming of [
    {...metadata.orders,facilityCode:CODE.toLowerCase()},
    {...metadata.orders,facilityCode:CODE.slice(2)},
    {...metadata.orders,facilityId:'7'},
  ])assert.throws(()=>bindReportFacility(incoming,'',known),/different building|identifiers do not match/);
  const result=bindReportFacility({...metadata.orders,facilityCode:' '+CODE+' ',facilityId:' '+NUMBER+' '});
  assert.deepEqual(result.sourceIdentifiers,{code:CODE,number:NUMBER},'only surrounding field whitespace is removed');
});

test('a matching Number/Code bridge types legacy metadata without changing saved keys or alias',()=>{
  const legacy=file({id:'TEST-LEGACY-SAVED-KEY',name:NAME,sourceId:NUMBER}),serialized=JSON.stringify(legacy);
  assert.equal(JSON.stringify(parseBuildingFile(serialized)),serialized,'old V1 data opens without migration');
  assert.throws(()=>bindReportFacility(metadata.behaviors,'',legacy.facility),/different building|verify the building identifiers/);
  const bound=bindReportFacility(metadata.orders,'',legacy.facility);
  assert.equal(bound.id,legacy.facility.id);assert.equal(bound.sourceId,NUMBER,'the existing untyped alias is retained exactly');
  assert.deepEqual(bound.sourceIdentifiers,{number:NUMBER,code:CODE});
  const afterCode=bindReportFacility(metadata.prn,'',bound);
  const merged=validateFile(mergeReports(legacy,{facility:afterCode}));
  assert.equal(merged.facility.id,legacy.facility.id);assert.equal(merged.facility.sourceId,NUMBER);
  assert.deepEqual(merged.residents,legacy.residents);assert.deepEqual(merged.behaviors,legacy.behaviors);
  assert.deepEqual(Object.keys(merged.residents),Object.keys(legacy.residents));
  assert.equal(JSON.stringify(legacy),serialized,'binding and merge leave the opened legacy object unchanged');
  assert.deepEqual(parseBuildingFile(JSON.stringify(merged)),merged);
});

test('a legacy scalar learns its type from an exact printed value rather than its shape',()=>{
  for(const [scalar,field,expected] of [
    ['0007','facilityCode','code'],
    ['Test.Alphabetic','facilityId','number'],
  ]){
    const known={id:'TEST-LEGACY-'+expected,name:NAME,sourceId:scalar};
    const result=bindReportFacility({facility:NAME,[field]:scalar},'',known);
    assert.deepEqual(result.sourceIdentifiers,{[expected]:scalar});
    assert.equal(result.id,known.id);assert.equal(result.sourceId,scalar);
    assert.equal(Object.hasOwn(known,'sourceIdentifiers'),false);
  }
  const known={id:'TEST-LEGACY-UNKNOWN',name:NAME,sourceId:'0007'};
  assert.throws(()=>bindReportFacility({facility:NAME,facilityCode:'Test.Other'},'',known),/different building|verify/);
  assert.throws(()=>bindReportFacility({facility:NAME,facilityId:'7'},'',known),/different building|verify/);
  const noIdentifiers=bindReportFacility({facility:NAME},'',known);
  assert.deepEqual(noIdentifiers,known,'an untyped legacy scalar remains unknown without new printed evidence');
});

test('disjoint typed namespaces need a printed bridge even when their strings happen to match',()=>{
  for(const pair of [
    [{facility:NAME,facilityId:NUMBER},{facility:NAME,facilityCode:CODE}],
    [{facility:NAME,facilityCode:CODE},{facility:NAME,facilityId:NUMBER}],
    [{facility:NAME,facilityCode:'Test.Same'},{facility:NAME,facilityId:'Test.Same'}],
  ]){
    const known=bindReportFacility(pair[0]);
    assert.throws(()=>bindReportFacility(pair[1],'',known),/matching building Code and Number|verify these report identifiers/);
  }
  const known=bindReportFacility({facility:NAME,facilityId:NUMBER});
  const bridged=bindReportFacility(metadata.orders,'',known);
  assert.equal(bridged.sourceId,NUMBER);assert.equal(bridged.id,known.id);
  assert.equal(bindReportFacility(metadata.behaviors,'',bridged).id,known.id);
});

test('a matching alias does not excuse a conflicting same-namespace identifier',()=>{
  const known=bindReportFacility(metadata.orders),before=clone(known);
  assert.throws(()=>bindReportFacility({...metadata.orders,facilityId:'Test.Other.Number'},'',known),/different building|identifiers do not match/);
  assert.throws(()=>bindReportFacility({...metadata.orders,facilityCode:'Test.Other.Code'},'',known),/different building|identifiers do not match/);
  assert.deepEqual(known,before);
  assert.throws(()=>bindReportFacility({...metadata.orders,facilityIdentifiersConflict:true},'',known),/conflicting building identifiers/);
});

test('foreign building names reject even with both matching identifiers',()=>{
  const known=bindReportFacility(metadata.orders);
  assert.throws(()=>bindReportFacility({...metadata.orders,facility:'Test Other Facility'},'',known),/different building|building name/);
  const normalized=bindReportFacility({...metadata.behaviors,facility:'  TEST   FACILITY  '},'',known);
  assert.equal(normalized.id,known.id);assert.equal(normalized.sourceId,known.sourceId);
  assert.deepEqual(normalized.sourceIdentifiers,known.sourceIdentifiers);
});

test('ordinary name-only metadata has no invented identifier map or alias',()=>{
  const named=bindReportFacility({facilityName:' '+NAME+' ',facilityId:'  ',facilityCode:''});
  assert.deepEqual(named,{id:'test facility',name:NAME});
  assert.equal(Object.hasOwn(named,'sourceId'),false);assert.equal(Object.hasOwn(named,'sourceIdentifiers'),false);
  const fromGeometry=bindReportFacility({},'Test Geometry Facility');
  assert.deepEqual(fromGeometry,{id:'test geometry facility',name:'Test Geometry Facility'});
  assert.throws(()=>bindReportFacility({facilityCode:CODE}),/building name was not found/);
  const legacy=file({id:'TEST-NAME-ONLY-LEGACY',name:NAME});
  const learned=bindReportFacility(metadata.behaviors,'',legacy.facility);
  assert.equal(learned.id,legacy.facility.id);assert.deepEqual(learned.sourceIdentifiers,{code:CODE});
  const merged=validateFile(mergeReports(legacy,{facility:learned}));
  assert.deepEqual(merged.residents,legacy.residents);
});

test('V1 typed-map validation rejects malformed maps and unsupported namespaces',()=>{
  const invalid=[null,[],{},new Map(),{code:''},{code:' Test.Code'},{code:'Test.Code '},{code:7},{code:'x'.repeat(201)},{code:CODE,guessedType:'Test.Guess'}];
  for(const sourceIdentifiers of invalid){
    const facility={id:'TEST-BAD-MAP',name:NAME,sourceIdentifiers};
    assert.throws(()=>validateFacilityIdentifiers(facility),/building identifiers/);
    assert.throws(()=>validateFile(file(facility)),/building identifiers/);
  }
  const nullPrototype=Object.assign(Object.create(null),{code:CODE});
  assert.doesNotThrow(()=>validateFile(file({id:'TEST-NULL-PROTO',name:NAME,sourceIdentifiers:nullPrototype})));
});

test('a typed map requires any present legacy alias to be an exact valid member',()=>{
  for(const sourceId of ['Test.Unrelated',CODE.toLowerCase(),' '+CODE,0,false,null,'']){
    const facility={id:'TEST-BAD-ALIAS',name:NAME,sourceId,sourceIdentifiers:{code:CODE,number:NUMBER}};
    assert.throws(()=>validateFacilityIdentifiers(facility),/building identifier/);
    assert.throws(()=>validateFile(file(facility)),/building identifier/);
  }
  for(const sourceId of [CODE,NUMBER]){
    const facility={id:'TEST-VALID-ALIAS',name:NAME,sourceId,sourceIdentifiers:{code:CODE,number:NUMBER}};
    assert.doesNotThrow(()=>validateFile(file(facility)));
  }
  assert.doesNotThrow(()=>validateFile(file({id:'TEST-NO-ALIAS',name:NAME,sourceIdentifiers:{code:CODE}})));
});

test('a legacy file without optional typed fields remains readable and byte-equivalent',()=>{
  for(const facility of [{id:'TEST-OLD-NAME-KEY',name:NAME},{id:'TEST-OLD-SOURCE-KEY',name:NAME,sourceId:'Test.Legacy-Scalar'}]){
    const original=file(facility),text=JSON.stringify(original),opened=parseBuildingFile(text);
    assert.equal(JSON.stringify(opened),text);
    assert.equal(Object.hasOwn(opened.facility,'sourceIdentifiers'),false);
    assert.deepEqual(opened.residents,original.residents);assert.deepEqual(opened.behaviors,original.behaviors);
  }
});
