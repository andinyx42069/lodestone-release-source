import * as M from '../../src/model.mjs';
import {validateFile} from '../../src/persistence.mjs';
const clone=value=>JSON.parse(JSON.stringify(value));

export function legacy(){
  const store=M.createStore({facility:{id:'TEST-UPGRADE-129',name:'Lodestone Commons'}}),key=M.residentKey(store.facility.id,'TESTRES01');
  store.residents[key]={key,pccId:'TESTRES01',name:'Test, Resident 01',unit:'Test Unit',room:'101',longStay:true,customResident:{test:'Retain resident metadata'}};
  store.coverage.behaviors=[{from:'2026-07-01',to:'2026-11-14'}];store.coverage.orders=[{from:'2026-11-14',to:'2026-11-14'}];store.coverage.prn=[{from:'2026-11-14',to:'2026-11-14'}];
  store.behaviors=[{key:'Test behavior current',residentKey:key,date:'2026-11-14',time:'09:00',unit:'Test Unit',room:'101',behaviors:['Pacing'],interventions:[{name:'Redirect and Reapproach',outcome:'Better'}],documentedBy:'Test User',customFact:'Test retained fact'},
    {key:'Test quiet older',residentKey:key,date:'2026-07-01',time:'07:05',unit:'Test Unit',room:'101',behaviors:['No Behaviors Observed'],interventions:[{name:'No Interventions Required'}],documentedBy:'Test User',customFact:'Test quiet author and metadata'}];
  const active={key:'Test active order',residentKey:key,drugName:'Sertraline',medicationKey:'sertraline',strength:'50 mg',frequency:'daily',orderText:'Sertraline 50 mg daily',status:'Active',prn:false,psychotropicClass:'antidepressant',orderDate:'2026-10-01',revisionDate:'2026-10-01',snapshotDate:'2026-11-14',seenOn:['2026-11-14']};
  store.orders=[active,{...clone(active),key:'Test retired order',status:'Discontinued',customOrder:'Test closed row retained'}];store.orderHistoryCoverage=[{from:'2026-09-01',to:'2026-09-14'}];
  store.prn=[{key:'Test dose',residentKey:key,date:'2026-11-14',time:'09:30',drugName:'Lorazepam',medicationKey:'lorazepam',psychotropicClass:'antianxiety',outcome:'Effective',customDose:'Test retained dose'}];
  store.reviews=[{id:'Test completed review',residentKey:key,author:'Test User',savedAt:'2026-11-14T12:00:00.000Z',reviewedThrough:'2026-11-14T09:00:00',context:'Test context',note:'Test signed review',investigated:Object.fromEntries(M.INVESTIGATE.map(name=>[name,name==='pain'])),otherCause:'',carePlanKardex:true,refusalAgainstGoals:'no',atBathing:null,towardResident:'yes',customReview:'Test retained review'}];
  store.marks=[{id:'Test manual start',residentKey:key,drugKey:'sertraline',type:'started',date:'2026-10-01',author:'Test User',enteredOn:'2026-10-02',customMark:'Test retained mark'},
    {id:'Test manual GDR',residentKey:key,drugKey:'sertraline',type:'gdr-contraindicated',date:'2026-11-01',author:'Test User',windowStart:'2026-10-01'}];
  M.setReviewDraft(store,key,{context:'Test unfinished work',note:'Test draft note',investigated:{pain:true},completedQuestions:[true,false,false,false],openQuestion:1});
  store.settings.showNames=true;store.settings.userName='Test User';store.settings.customSetting={test:'Retain settings'};store.extra={test:'Retain unknown root metadata',nested:{value:7}};
  store.version=1;delete store.alerts;delete store.coverage.alerts;delete store.settings.alertRoles;
  validateFile(store);return store;
}
