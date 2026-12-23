import test from 'node:test';
import assert from 'node:assert/strict';
import * as M from '../src/model.mjs';
import {parseBuildingFile} from '../src/persistence.mjs';

// Authored Test records only. No source clinical reports are fixtures.
function fixture(from='2026-11-01',to='2026-12-13'){
 const store=M.createStore({facility:{id:'TEST-PROGRESS-125',name:'Lodestone Commons'}}),pccId='TESTRES01',key=M.residentKey(store.facility.id,pccId);
 store.residents[key]={key,pccId,name:'Test, Resident 01',unit:'Test Unit',room:'01',longStay:false};store.coverage.behaviors=[{from,to}];return {store,key};
}
function row(store,key,date,outcomes=['Better']){const item={key:`Test-entry-${store.behaviors.length+1}`,residentKey:key,date,time:'12:00',behaviors:['Pacing'],interventions:outcomes.map(outcome=>({name:'Reassure',outcome}))};store.behaviors.push(item);return item;}

test('Save progress retains an unfinished draft without appending a completed review or advancing its cutoff',()=>{
 const {store,key}=fixture();row(store,key,'2026-12-13');const before=M.residentSummary(store,key),draft={context:'Test partial context',note:'Test unfinished note',completedQuestions:[true,false,false,false],openQuestion:1};
 M.setReviewDraft(store,key,draft);const summary=M.residentSummary(store,key);assert.equal(store.reviews.length,0);assert.equal(summary.review,before.review);assert.deepEqual(summary.flags,before.flags);assert.equal(summary.sinceReview,before.sinceReview);assert.equal(summary.reviewPending,true);assert.equal(M.getReviewDraft(store,key).openQuestion,1);assert.deepEqual(M.getReviewDraft(store,key).completedQuestions,[true,false,false,false]);
});

test('even a deliberately saved blank draft keeps an otherwise unflagged resident pending',()=>{
 const {store,key}=fixture();assert.deepEqual(M.residentReviewList(store),[]);M.setReviewDraft(store,key,{});const list=M.residentReviewList(store);assert.equal(list.length,1);assert.equal(list[0].key,key);assert.deepEqual(list[0].flags,[]);assert.equal(list[0].reviewPending,true);assert.equal(store.reviews.length,0);
});

test('an unfinished draft stays reachable after a report rerun resolves its source flags',()=>{
 let {store,key}=fixture();const entry=row(store,key,'2026-12-13',[null]);entry.interventions=[{name:'No Interventions Attempted',outcome:null}];M.setReviewDraft(store,key,{note:'Test follow-up remains unfinished'});assert.ok(M.residentSummary(store,key).flags.length);
 store=M.mergeReports(store,{facility:store.facility,residents:[store.residents[key]],behaviors:[],coverage:{behaviors:[{from:'2026-12-13',to:'2026-12-13'}]}});
 const list=M.residentReviewList(store);assert.equal(list.length,1);assert.deepEqual(list[0].flags,[]);assert.equal(list[0].reviewPending,true);assert.equal(M.getReviewDraft(store,key).note,'Test follow-up remains unfinished');assert.equal(store.reviews.length,0);
});

test('a completed review and explicit draft removal end pending status without erasing the saved review',()=>{
 const {store,key}=fixture();M.setReviewDraft(store,key,{context:'Test completed context',note:'Test completed note',completedQuestions:[true,true,true,true]});const draft=M.getReviewDraft(store,key);
 const review=M.appendReview(store,{residentKey:key,author:'Test User',savedAt:'2026-12-18T18:00:00.000Z',context:draft.context,note:draft.note,investigated:draft.investigated,carePlanKardex:draft.carePlanKardex});M.removeReviewDraft(store,key);
 assert.equal(store.reviews.length,1);assert.equal(M.residentSummary(store,key).review.id,review.id);assert.equal(M.residentSummary(store,key).reviewPending,false);assert.equal(M.getReviewDraft(store,key),null);assert.deepEqual(M.residentReviewList(store),[]);
});

test('progress round-trips without altering old V1 files or completed-review history',()=>{
 const {store,key}=fixture(),old=JSON.stringify(store);assert.equal(JSON.stringify(parseBuildingFile(old)),old);assert.equal(Object.hasOwn(store,'reviewDrafts'),false);
 M.setReviewDraft(store,key,{context:'Test saved context',openQuestion:2,completedQuestions:[true,true,false,false]});const saved=JSON.stringify(store),opened=parseBuildingFile(saved);assert.equal(JSON.stringify(opened),saved);assert.equal(M.residentSummary(opened,key).reviewPending,true);assert.equal(opened.reviews.length,0);const copy=M.getReviewDraft(opened,key);copy.note='Test unsaved change';assert.equal(M.getReviewDraft(opened,key).note,'');
});

function metrics(priorOutcomes=['Same'],currentOutcomes=['Better']){
 const {store,key}=fixture('2026-05-16','2026-07-14');if(priorOutcomes)row(store,key,'2026-05-20',priorOutcomes);if(currentOutcomes)row(store,key,'2026-06-20',currentOutcomes);return {store,key};
}

test('missing comparison coverage takes precedence over both present and absent prior outcomes',()=>{
 for(const prior of [['Same'],null]){const {store}=metrics(prior);store.coverage.behaviors=[{from:'2026-05-17',to:'2026-07-14'}];const metric=M.dashboard(store).improved;assert.equal(metric.previous,null);assert.equal(metric.previousUnavailableReason,'missing-coverage');}
});

test('fully covered comparison dates with only blank outcomes report no-outcomes',()=>{
 const {store}=metrics([null]);const metric=M.dashboard(store).improved;assert.equal(metric.value,1);assert.equal(metric.previous,null);assert.equal(metric.previousUnavailableReason,'no-outcomes');
});

test('fully covered all-Same prior outcomes remain an available zero-percent comparison',()=>{
 const {store}=metrics(['Same','Same']);const metric=M.dashboard(store).improved;assert.equal(metric.previous,0);assert.equal(metric.previousUnavailableReason,null);assert.equal(metric.value,1);
});

test('Unable to determine is a recognized denominator outcome rather than a missing comparison',()=>{
 const {store}=metrics(['Unable to determine'],['Better','Unable to determine']);const metric=M.dashboard(store).improved;assert.equal(metric.previous,0);assert.equal(metric.previousUnavailableReason,null);assert.equal(metric.total,2);assert.equal(metric.better,1);assert.equal(metric.percent,50);
});

test('Improved counts each real intervention outcome and excludes blanks and placeholder interventions',()=>{
 const {store,key}=metrics(['Same'],['Better','Same','Worsened','Unable to determine',null]);store.behaviors.find(entry=>entry.date==='2026-06-20').interventions.push({name:'No Interventions Attempted',outcome:'Better'});const metric=M.dashboard(store).improved,stats=M.interventionStats(store,M.periodFor(store));
 assert.equal(stats.tried,5);assert.equal(metric.total,4);assert.equal(metric.better,1);assert.equal(metric.percent,25);assert.equal(metric.previousUnavailableReason,null);assert.equal(store.residents[key].name,'Test, Resident 01');
});

test('a gap in the current period does not falsely turn a fully covered prior comparison unavailable',()=>{
 const {store}=metrics(['Same']);store.coverage.behaviors=[{from:'2026-05-16',to:'2026-06-30'},{from:'2026-07-02',to:'2026-07-14'}];const metric=M.dashboard(store).improved;assert.equal(metric.value,1);assert.equal(metric.previous,0);assert.equal(metric.previousUnavailableReason,null);
});
