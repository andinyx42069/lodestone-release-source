import test from 'node:test';
import assert from 'node:assert/strict';
import * as M from '../src/model.mjs';
import {parseBuildingFile,validateFile} from '../src/persistence.mjs';

function fixture(){
 const store=M.createStore({facility:{id:'TEST-OTHER-127',name:'Lodestone Commons'}}),pccId='TESTRES01',key=M.residentKey(store.facility.id,pccId);
 store.residents[key]={key,pccId,name:'Test, Resident 01',unit:'Test Unit',room:'01',longStay:false};return{store,key};
}
const review=(store,key,extra={})=>M.appendReview(store,{residentKey:key,savedAt:'2026-12-19T17:00:00.000Z',author:'Test User',...extra});
const saved=value=>JSON.stringify(value);
const clone=value=>JSON.parse(saved(value));

test('new drafts have nine Boolean investigation checks and a bounded Other note',()=>{
 const{store,key}=fixture(),draft=M.setReviewDraft(store,key,{});assert.equal(M.INVESTIGATE.length,9);assert.equal(M.INVESTIGATE.at(-1),'other');assert.equal(Object.keys(draft.investigated).length,9);assert.equal(draft.investigated.other,false);assert.equal(draft.otherCause,'');
 M.setReviewDraft(store,key,{investigated:{other:true},otherCause:'x'.repeat(200)});assert.equal(M.getReviewDraft(store,key).otherCause.length,200);validateFile(store);
});

test('legacy eight-check draft access supplies defaults on a copy without rewriting stored bytes',()=>{
 const{store,key}=fixture();M.setReviewDraft(store,key,{context:'Test retained context'});delete store.reviewDrafts[key].otherCause;delete store.reviewDrafts[key].investigated.other;
 const before=saved(store),draft=M.getReviewDraft(store,key);assert.equal(draft.otherCause,'');assert.equal(draft.investigated.other,false);assert.equal(saved(store),before);draft.investigated.other=true;draft.otherCause='Test unsaved note';assert.equal(saved(store),before);
});

test('old V1 reviews and drafts round-trip byte-for-byte without invented notes or entry dates',()=>{
 const{store,key}=fixture();review(store,key,{investigated:{pain:true},context:'Test saved context'});M.setReviewDraft(store,key,{note:'Test old draft'});
 for(const value of [store.reviews[0],store.reviewDrafts[key]]){delete value.otherCause;delete value.investigated.other;}
 const before=saved(store),opened=parseBuildingFile(before);assert.equal(saved(opened),before);assert.equal(M.getReviewDraft(opened,key).investigated.other,false);assert.equal(M.getReviewDraft(opened,key).otherCause,'');assert.equal(saved(opened),before);assert.equal(Object.hasOwn(opened.reviewDrafts[key],'savedAt'),false);
});

test('draft Other text preserves whitespace and remains present when the option is unchecked',()=>{
 const{store,key}=fixture();M.setReviewDraft(store,key,{investigated:{other:true},otherCause:'  Test possible cause  ',context:'Test context',openQuestion:1});M.setReviewDraft(store,key,{investigated:{other:false}});
 const opened=parseBuildingFile(saved(store)),draft=M.getReviewDraft(opened,key);assert.equal(draft.otherCause,'  Test possible cause  ');assert.equal(draft.investigated.other,false);assert.equal(draft.context,'Test context');assert.equal(draft.openQuestion,1);M.setReviewDraft(opened,key,{investigated:{other:true}});assert.equal(M.getReviewDraft(opened,key).otherCause,'  Test possible cause  ');
});

test('a review with only Other and a note completes and retains its raw text through save and reopen',()=>{
 const{store,key}=fixture(),text='<script>Test cause & "detail"</script>',item=review(store,key,{investigated:{other:true},otherCause:`  ${text}  `});assert.equal(item.otherCause,text);assert.equal(item.investigated.other,true);assert.ok(M.INVESTIGATE.filter(name=>name!=='other').every(name=>!item.investigated[name]));assert.equal(parseBuildingFile(saved(store)).reviews[0].otherCause,text);assert.equal(item.author,'Test User');assert.equal(item.savedAt,'2026-12-19T17:00:00.000Z');
});

test('only Other with an empty or whitespace note rejects atomically and leaves its saved draft',()=>{
 for(const note of ['', '   ','\n\t']){
  const{store,key}=fixture();M.setReviewDraft(store,key,{investigated:{other:true},otherCause:note});const before=saved(store);assert.throws(()=>review(store,key,{investigated:{other:true},otherCause:note}),/Add a short note for Other\./);assert.equal(saved(store),before);
 }
});

test('Other with a blank note can complete when another cause is checked',()=>{
 const{store,key}=fixture(),item=review(store,key,{investigated:{other:true,pain:true},otherCause:'  '});assert.equal(item.otherCause,'');assert.equal(item.investigated.other,true);assert.equal(item.investigated.pain,true);validateFile(store);
});

test('completion clears an unchecked Other note while retaining the working draft until explicitly removed',()=>{
 const{store,key}=fixture();M.setReviewDraft(store,key,{investigated:{other:false,pain:true},otherCause:'Test retained until completion'});const draft=M.getReviewDraft(store,key),item=review(store,key,draft);assert.equal(item.otherCause,'');assert.equal(M.getReviewDraft(store,key).otherCause,'Test retained until completion');M.removeReviewDraft(store,key);assert.equal(M.getReviewDraft(store,key),null);assert.equal(store.reviews[0].investigated.pain,true);
});

test('malformed Other draft edits reject before changing any resident data',()=>{
 const{store,key}=fixture();M.setReviewDraft(store,key,{otherCause:'Test original'});const before=saved(store);
 for(const change of [{otherCause:null},{otherCause:7},{otherCause:[]},{otherCause:'x'.repeat(201)},{investigated:{other:'yes'}},{investigated:{other:null}}]){assert.throws(()=>M.setReviewDraft(store,key,change));assert.equal(saved(store),before);}
});

test('malformed completed Other inputs reject atomically without tightening legacy cause-free review calls',()=>{
 for(const extra of [{otherCause:null},{otherCause:7},{otherCause:'x'.repeat(201)},{investigated:{other:'yes'}},{investigated:{other:null}}]){const{store,key}=fixture(),before=saved(store);assert.throws(()=>review(store,key,extra));assert.equal(saved(store),before);}
 const{store,key}=fixture();review(store,key);assert.equal(store.reviews.length,1);assert.equal(store.reviews[0].investigated.other,false);assert.equal(store.reviews[0].otherCause,'');
});

test('opening rejects malformed present Other values in either reviews or drafts without silently normalizing them',()=>{
 const{store,key}=fixture();review(store,key,{investigated:{pain:true}});M.setReviewDraft(store,key,{investigated:{pain:true}});
 for(const group of ['reviews','reviewDrafts'])for(const change of [row=>{row.otherCause=null;},row=>{row.otherCause='x'.repeat(201);},row=>{row.investigated.other='yes';},row=>{row.investigated.other=null;}]){
  const bad=clone(store),row=group==='reviews'?bad.reviews[0]:bad.reviewDrafts[key];change(row);const before=saved(bad);assert.throws(()=>validateFile(bad));assert.equal(saved(bad),before);
 }
 const invalid=clone(store);invalid.reviews[0].investigated=Object.fromEntries(M.INVESTIGATE.map(name=>[name,name==='other']));invalid.reviews[0].otherCause='';assert.throws(()=>validateFile(invalid),/saved review/);
});

test('missing new fields remain valid while missing original investigation Booleans still reject',()=>{
 const{store,key}=fixture();review(store,key,{investigated:{pain:true}});M.setReviewDraft(store,key,{investigated:{pain:true}});for(const row of [store.reviews[0],store.reviewDrafts[key]]){delete row.otherCause;delete row.investigated.other;}validateFile(store);
 const missingDraft=clone(store);delete missingDraft.reviewDrafts[key].investigated.pain;assert.throws(()=>validateFile(missingDraft));const missingReview=clone(store);delete missingReview.reviews[0].investigated.pain;assert.throws(()=>validateFile(missingReview));
});

test('reading absent draft defaults does not add collections or change manual medication history',()=>{
 const{store,key}=fixture();store.marks=[{id:'test-mark',residentKey:key,drugKey:'sertraline',type:'started',date:'2026-11-01',author:'Test User'}];const before=saved(store);assert.equal(M.getReviewDraft(store,key),null);assert.equal(saved(store),before);assert.equal(Object.hasOwn(store,'reviewDrafts'),false);
});
