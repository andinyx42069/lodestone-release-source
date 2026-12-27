import test from 'node:test';
import assert from 'node:assert/strict';
import * as M from '../src/model.mjs';
import {validateFile,parseBuildingFile} from '../src/persistence.mjs';

// Non-equivalent authored Test names. No real report names or values are used.
const FACILITY={id:'TEST-NAME-BUILDING',name:'Test Name Building'};
const PCC_ID='00TEST-001.A',KEY=M.residentKey(FACILITY.id,PCC_ID),DATE='2027-03-05';
const NAMES={behaviors:'Test, Primary Source',orders:'Test, Completely Different Orders Alias Extended',prn:'Test, Administration Record Only'};
const permutations=[['behaviors','orders','prn'],['behaviors','prn','orders'],['orders','behaviors','prn'],['orders','prn','behaviors'],['prn','behaviors','orders'],['prn','orders','behaviors']];
const clone=value=>JSON.parse(JSON.stringify(value));
const resident=(name,pccId=PCC_ID)=>({key:M.residentKey(FACILITY.id,pccId),pccId,name,unit:'Test Unit',room:'Test Room',longStay:false});
function row(family,key=KEY){
  if(family==='behaviors')return{key:'TEST-BEHAVIOR-'+key,residentKey:key,date:DATE,time:'09:00',behaviors:['Pacing'],interventions:[{name:'Redirect',outcome:'Better'}]};
  if(family==='orders')return{residentKey:key,orderText:'Sertraline 50 mg daily',drugName:'Sertraline',strength:'50 mg',frequency:'daily',psychotropicClass:'antidepressant',prn:false,revisionDate:'2027-03-01',status:'Active',snapshotDate:DATE,seenOn:[DATE]};
  return{key:'TEST-PRN-'+key,residentKey:key,date:DATE,time:'12:00',drugName:'Lorazepam',psychotropicClass:'antianxiety',outcome:'Effective',medRef:'TEST-MED-REFERENCE'};
}
const batch=(family,name=NAMES[family])=>({facility:clone(FACILITY),residents:[resident(name)],[family]:[row(family)],coverage:{[family]:[{from:DATE,to:DATE}]}});
function merge(store,input){const before=JSON.stringify(store),source=JSON.stringify(input),result=validateFile(M.mergeReports(store,input));assert.equal(JSON.stringify(store),before,'merge never mutates the opened store');assert.equal(JSON.stringify(input),source,'merge never mutates source metadata or rows');return result;}
function decisions(store){store.residents[KEY].longStay=true;store.settings.showNames=true;M.appendReview(store,{id:'TEST-NAME-REVIEW',residentKey:KEY,savedAt:'2027-03-05T14:00:00Z',author:'Test User',context:'Test saved context.',note:'Test saved review.',investigated:{},carePlanKardex:true});M.addMark(store,{id:'TEST-NAME-MARK',residentKey:KEY,drugKey:'sertraline',type:'gdr-contraindicated',date:'2027-03-01',author:'Test User'},{today:DATE});M.setReviewDraft(store,KEY,{context:'Test pending context.',note:'Test retained draft.'});return validateFile(store);}
function sameResidentFacts(left,right,{addedOrderListing=false}={}){const a=clone(left.residents[KEY]),b=clone(right.residents[KEY]);delete a.name;delete b.name;for(const source of Object.values(b.detailSources??{})){assert.equal(source.date,DATE);assert(['behaviors','orders','prn'].includes(source.family));}delete a.detailSources;delete b.detailSources;if(addedOrderListing){assert.equal(a.orderListingDates,undefined);assert.deepEqual(b.orderListingDates,[DATE]);a.orderListingDates=[DATE];}assert.deepEqual(a,b);assert.deepEqual(right.reviews,left.reviews);assert.deepEqual(right.marks,left.marks);assert.deepEqual(right.reviewDrafts,left.reviewDrafts);assert.deepEqual(right.settings,left.settings);assert.equal(right.facility.id,left.facility.id);}

for(const order of permutations)test(`Behavior display name is stable for ${order.join(' -> ')} and all reimports`,()=>{
  let store=decisions(merge(M.createStore(),batch(order[0])));
  for(const family of order.slice(1))store=merge(store,batch(family));
  assert.equal(store.residents[KEY].name,NAMES.behaviors);assert.equal(store.residents[KEY].longStay,true);
  const complete=JSON.stringify(store);
  for(const family of order){store=merge(store,batch(family));assert.equal(JSON.stringify(store),complete,'reimport is byte-equivalent across all families, including clinical rows and saved decisions');}
  assert.deepEqual(parseBuildingFile(complete),store);
});

test('Orders can replace PRN display name and Behavior can replace Orders without changing existing facts',()=>{
  const prn=decisions(merge(M.createStore(),batch('prn'))),orders=merge(prn,batch('orders'));
  assert.equal(orders.residents[KEY].name,NAMES.orders);sameResidentFacts(prn,orders,{addedOrderListing:true});assert.deepEqual(orders.prn,prn.prn);assert.deepEqual(orders.coverage.prn,prn.coverage.prn);
  const behavior=merge(orders,batch('behaviors'));assert.equal(behavior.residents[KEY].name,NAMES.behaviors);sameResidentFacts(orders,behavior);assert.deepEqual(behavior.orders,orders.orders);assert.deepEqual(behavior.prn,orders.prn);
  assert.equal(JSON.stringify(merge(behavior,batch('orders'))),JSON.stringify(behavior));assert.equal(JSON.stringify(merge(behavior,batch('prn'))),JSON.stringify(behavior));
});

for(const family of ['behaviors','orders','prn'])test(`${family} retains same-family name updates`,()=>{
  const original=decisions(merge(M.createStore(),batch(family))),name='Test, Updated Same Family '+family,result=merge(original,batch(family,name)),expected=clone(original);
  expected.residents[KEY].name=name;assert.deepEqual(result,expected,'only the current same-family display name changes');
});

test('legacy saved name and unmatched keys remain intact on lower-priority reimport',()=>{
  let legacy=decisions(merge(merge(merge(M.createStore(),batch('behaviors')) ,batch('orders')),batch('prn')));
  legacy.residents[KEY].name='Test, Saved Legacy Name';
  legacy.orders[0].key=`${KEY}|${legacy.orders[0].orderText}|${legacy.orders[0].revisionDate}`;
  legacy=validateFile(legacy);const serialized=JSON.stringify(legacy);
  assert.equal(JSON.stringify(parseBuildingFile(serialized)),serialized);
  const lower=merge(legacy,batch('prn','Test, Different Lower Report Name'));
  assert.equal(JSON.stringify(lower),serialized,'known higher-family name, old order key, rows, coverage, reviews, marks, drafts and settings remain exact');
  const updated=merge(lower,batch('behaviors','Test, Newly Printed Behavior Name')),expected=clone(lower);expected.residents[KEY].name='Test, Newly Printed Behavior Name';assert.deepEqual(updated,expected);
});

test('priority is inferred per exact resident key rather than from an unrelated family elsewhere in the batch',()=>{
  const known=decisions(merge(M.createStore(),batch('orders'))),otherId='00test-001.a',otherKey=M.residentKey(FACILITY.id,otherId);
  assert.notEqual(otherKey,KEY,'case and leading zeros remain opaque source identity');
  const input={facility:clone(FACILITY),residents:[resident(NAMES.prn),resident('Test, Other Behavior Source',otherId)],behaviors:[row('behaviors',otherKey)],prn:[row('prn')],coverage:{behaviors:[{from:DATE,to:DATE}],prn:[{from:DATE,to:DATE}]}};
  const result=merge(known,input);assert.equal(result.residents[KEY].name,NAMES.orders);assert.equal(result.residents[otherKey].name,'Test, Other Behavior Source');assert.equal(result.residents[KEY].pccId,PCC_ID);assert.equal(result.residents[otherKey].pccId,otherId);sameResidentFacts(known,result);assert.deepEqual(result.orders,known.orders);
});

test('resident-only metadata cannot pretend to be a higher-priority report source',()=>{
  const known=decisions(merge(M.createStore(),batch('behaviors'))),input={facility:clone(FACILITY),residents:{[KEY]:resident('Test, Unproven Metadata Name')}};
  assert.equal(JSON.stringify(merge(known,input)),JSON.stringify(known));
});

test('a legacy name without source-family rows retains the existing incoming update behavior',()=>{
  const legacy=M.createStore({facility:clone(FACILITY)});legacy.residents[KEY]=resident('Test, Source Unknown Legacy Name');decisions(legacy);
  const result=merge(legacy,batch('prn'));assert.equal(result.residents[KEY].name,NAMES.prn);sameResidentFacts(legacy,result);assert.deepEqual(result.behaviors,legacy.behaviors);assert.deepEqual(result.orders,legacy.orders);
});
