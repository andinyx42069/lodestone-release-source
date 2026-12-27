import test from 'node:test';
import assert from 'node:assert/strict';
import * as M from '../src/model.mjs';
import {parseBuildingFile} from '../src/persistence.mjs';

function fixture(){
  const store=M.createStore({facility:{id:'pcc:TEST-BUILDING',name:'Lodestone Commons'}}),key=M.residentKey(store.facility.id,'TESTRES01');
  store.residents[key]={key,pccId:'TESTRES01',name:'Test, Resident 01',unit:'Test Unit A',room:'101',longStay:false};
  store.coverage.behaviors=[{from:'2026-11-01',to:'2026-11-14'}];
  store.coverage.alerts=[{from:'2026-11-08',to:'2026-11-14'}];
  const entry={key:'Test behavior 1',residentKey:key,date:'2026-11-14',time:'09:00',behaviors:['Hitting Others'],interventions:[{name:'Redirect and Reapproach',outcome:'Same'}]};
  store.behaviors=[entry];
  return {store,key,entry};
}
function alert(key,description,extra={}){
  const row={residentKey:key,date:'2026-11-14',time:'09:00',effectiveAt:'2026-11-14T09:00:00',createdAt:'2026-11-14T09:00:10',createdBy:'Test User',category:'Test behavior',description,followUpQuestion:'Test follow-up question',responsePickList:['Hitting Others'],actions:[],actionedBy:'',actionedAt:'',clearedBy:'',clearedAt:'',...extra};
  row.key=M.alertKey(row);return row;
}
function nursingNote(key){return alert(key,'Test nursing alert',{actions:[{code:'PN',name:'Progress Note',text:'Test nursing note.'}],actionedBy:'Test User',actionedAt:'2026-11-14T09:40:00',clearedBy:'Test User',clearedAt:'2026-11-14T09:40:00'});}
function currentYear2026(t){
  const ActualDate=globalThis.Date;
  class FixedDate extends ActualDate{constructor(...args){super(...(args.length?args:['2026-12-21T12:00:00Z']));}static now(){return ActualDate.parse('2026-12-21T12:00:00Z');}}
  globalThis.Date=FixedDate;t.after(()=>{globalThis.Date=ActualDate;});
}

test('fresh social work descriptions keep their missing note independent of a completed Nursing episode',()=>{
  for(const description of ['Test social work review','Test Social Work review','Test SOCIAL WORK review','Test sOcIaL wOrK review','Test social worker review']){
    const {store,key,entry}=fixture();store.alerts=[nursingNote(key),alert(key,description,{clearedBy:'Test User',clearedAt:'2026-11-14T10:00:00'})];
    const before=JSON.stringify(store),result=M.followUpForEntries(store,entry);
    assert.equal(result.nursing.status,'done',description);assert.equal(result.nursing.notes[0].text,'Test nursing note.');
    assert.equal(result.socialWork.status,'no-note',description);assert.deepEqual(result.gaps.map(gap=>[gap.type,gap.role]),[['no-note','social-work']]);
    assert.equal(result.socialWork.alerts[0].description,description);assert.deepEqual(store.settings.alertRoles,{});assert.equal(JSON.stringify(store),before);
  }
});

test('default Social work keeps an uncleared task visible while other descriptions retain Nursing',()=>{
  const {store,key,entry}=fixture();store.alerts=[nursingNote(key),alert(key,'Test social work review')];
  const result=M.followUpForEntries(store,entry);assert.equal(result.socialWork.status,'not-cleared');assert.equal(result.nursing.status,'done');assert.equal(result.hasGap,true);
  for(const description of ['Test behavior review','Test social-work review','Test social review','Test work review','constructor','__proto__'])assert.equal(M.alertRole(store,description),'nursing',description);
});

test('saved Nursing and Ignore override the social work default and survive reopening without changing alert facts',()=>{
  for(const role of ['nursing','ignore']){
    const {store,key,entry}=fixture(),description='Test SOCIAL WORK review';store.alerts=[nursingNote(key),alert(key,description)];const source=JSON.stringify(store.alerts);
    M.setAlertRole(store,description,role);const reopened=parseBuildingFile(JSON.stringify(store)),result=M.followUpForEntries(reopened,entry);
    assert.equal(M.alertRole(reopened,description),role);assert.equal(result.socialWork,null);assert.equal(result.nursing.status,role==='nursing'?'not-cleared':'done');assert.equal(result.nursing.alerts.length,role==='nursing'?2:1);assert.equal(result.hasGap,role==='nursing');assert.equal(JSON.stringify(reopened.alerts),source);
  }
});

test('a saved Social work role overrides an unrelated description without applying to another exact description',()=>{
  const {store,key,entry}=fixture();store.alerts=[alert(key,'Test behavior review'),alert(key,'Test Behavior review',{clearedAt:'2026-11-14T10:00:00'})];
  M.setAlertRole(store,'Test behavior review','social-work');const result=M.followUpForEntries(store,entry);
  assert.equal(result.socialWork.status,'not-cleared');assert.equal(result.nursing.status,'no-note');assert.equal(M.alertRole(store,'Test Behavior review'),'nursing');
  M.setAlertRole(store,'Test behavior review','ignore');assert.equal(M.followUpForEntries(store,entry).socialWork,null);assert.equal(M.followUpForEntries(store,entry).nursing.status,'no-note');
});

test('only an exact own saved key overrides a default; role lookup neither changes settings nor trusts inherited keys',()=>{
  const {store,key}=fixture();store.alerts=[alert(key,'Test social work review')];M.setAlertRole(store,'Test social work review','nursing');
  const before=JSON.stringify(store);assert.equal(M.alertRole(store,'Test social work review'),'nursing');assert.equal(M.alertRole(store,'Test SOCIAL WORK review'),'social-work');assert.equal(M.alertRole(store,'Test unrelated review'),'nursing');assert.equal(JSON.stringify(store),before);
  const inherited={settings:{alertRoles:Object.create({'Test social work review':'ignore','Test nursing review':'social-work'})}};
  assert.equal(M.alertRole(inherited,'Test social work review'),'social-work');assert.equal(M.alertRole(inherited,'Test nursing review'),'nursing');
  Object.defineProperty(inherited.settings.alertRoles,'Test social work review',{value:'ignore',enumerable:true});assert.equal(M.alertRole(inherited,'Test social work review'),'ignore');
});

test('coverage status adds explicit missing Alerts while retaining the existing three family dates and stale-order result',t=>{
  currentYear2026(t);const {store}=fixture();store.coverage.alerts=[];store.coverage.orders=[{from:'2025-12-31',to:'2025-12-31'}];store.coverage.prn=[{from:'2026-01-01',to:'2026-01-01'}];
  const before=JSON.stringify(store);assert.deepEqual(M.coverageSummary(store),{behaviors:'2026-11-14',orders:'2025-12-31',prn:'2026-01-01',alerts:null,ordersStale:true,text:'Behaviors through Nov 14 · Orders through Dec 31, 2025 · PRN through Jan 1 · Alerts not added'});assert.equal(JSON.stringify(store),before);
  delete store.coverage.alerts;assert.equal(M.coverageSummary(store).alerts,null);assert.match(M.coverageSummary(store).text,/ · Alerts not added$/);
});

test('Alerts through follows the latest reported coverage, including gaps and normal cross-year labels, rather than action timestamps',t=>{
  currentYear2026(t);const {store,key}=fixture();store.coverage.alerts=[{from:'2026-11-13',to:'2026-11-14'},{from:'2025-12-30',to:'2025-12-31'},{from:'2026-11-08',to:'2026-11-09'}];
  store.alerts=[alert(key,'Test social work review',{actionedAt:'2027-01-02T10:00:00',clearedAt:'2027-01-02T10:00:00'})];
  assert.equal(M.coverageSummary(store).alerts,'2026-11-14');assert.match(M.coverageSummary(store).text,/ · Alerts through Nov 14$/);assert.equal(M.covered(store,'alerts','2026-11-10'),false);
  store.coverage.alerts=[{from:'2025-12-30',to:'2025-12-31'}];assert.match(M.coverageSummary(store).text,/ · Alerts through Dec 31, 2025$/);
  store.coverage.alerts=[{from:'2027-01-01',to:'2027-01-02'}];assert.match(M.coverageSummary(store).text,/ · Alerts through Jan 2, 2027$/);
});

test('Alerts can supply status alone without inventing Behavior coverage, review dates or missing-alert gaps',t=>{
  currentYear2026(t);const {store,key,entry}=fixture();store.coverage.behaviors=[];store.behaviors=[];store.alerts=[alert(key,'Test social work review')];
  assert.deepEqual(M.coverageSummary(store),{behaviors:null,orders:null,prn:null,alerts:'2026-11-14',ordersStale:false,text:'Behaviors not added · Orders not added · PRN not added · Alerts through Nov 14'});assert.equal(M.periodFor(store).to,null);
  store.coverage.behaviors=[{from:'2026-11-01',to:'2026-11-14'}];const earlier={...entry,date:'2026-11-06'};assert.equal(M.followUpForEntries(store,earlier).alertsCovered,false);assert.equal(M.followUpForEntries(store,earlier).hasGap,false);assert.equal(M.followUpForEntries(store,earlier).socialWork,null);
});
