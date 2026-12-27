import test from 'node:test';
import assert from 'node:assert/strict';
import * as M from '../src/model.mjs';
import {createFileSession,parseBuildingFile,validateFile,MAX_FILE_BYTES} from '../src/persistence.mjs';
import {mountApp} from '../src/ui.mjs';
import {normalizeBehaviorDocument,importReports} from '../src/imports.mjs';
import {buildGeometryDocument,behaviorPdfBytes} from './helpers/import-fixtures.mjs';
import {File} from 'node:buffer';

const clone=value=>structuredClone(value);
function building(){const store=M.createStore({facility:{id:'TEST-BUILDING',name:'Test Building'}}),key=M.residentKey(store.facility.id,'TEST-001');store.residents[key]={key,pccId:'TEST-001',name:'Test, Resident 01',unit:'Test Unit',room:'Test Room',longStay:true};store.coverage.behaviors=[{from:'2026-01-01',to:'2026-12-31'}];return store;}
function environment(){const keys=['window','navigator','indexedDB','location','document'],old=Object.fromEntries(keys.map(key=>[key,Object.getOwnPropertyDescriptor(globalThis,key)]));for(const [key,value]of Object.entries({window:{addEventListener(){},removeEventListener(){}},navigator:{},indexedDB:undefined,location:{hash:'#dashboard'},document:{getElementById:()=>null}}))Object.defineProperty(globalThis,key,{configurable:true,writable:true,value});return()=>{for(const [key,descriptor]of Object.entries(old))if(descriptor)Object.defineProperty(globalThis,key,descriptor);else delete globalThis[key];};}

test('older full V1 rows open unchanged and save/reopen as validated counted days without changing counts',async t=>{
 const restore=environment();t.after(restore);const store=building(),key=Object.keys(store.residents)[0];
 store.behaviors=['08:00','16:00','23:00'].map((time,index)=>({key:'TEST-OLD-'+index,residentKey:key,date:'2026-01-02',time,unit:'Test Unit',room:'Test Room',behaviors:['No Behaviors Observed'],interventions:[{name:'Not Applicable',outcome:null}],documentedBy:'Test User'}));
 const raw=JSON.stringify(store,null,2),opened=parseBuildingFile(raw);assert.deepEqual(opened,store);assert.ok(opened.behaviors.every(row=>!row.condensed));
 const before={dashboard:M.dashboard(opened,M.periodFor(opened,'all')),section:M.sectionE(opened,key,'2026-01-07'),quality:M.qualityMeasure(opened)},saved=[];
 const session=createFileSession({getStore:()=>opened,downloadFile:async text=>saved.push(text)});t.after(()=>session.close());await session.save();
 const reopened=parseBuildingFile(saved[0]);assert.equal(reopened.behaviors.length,1);assert.equal(reopened.behaviors[0].count,3);assert.equal(session.state.fileBytes,Buffer.byteLength(saved[0]));
 assert.deepEqual({dashboard:M.dashboard(reopened,M.periodFor(reopened,'all')),section:M.sectionE(reopened,key,'2026-01-07'),quality:M.qualityMeasure(reopened)},before);
 await session.save();assert.equal(saved[1],saved[0]);
 for(const mutate of [row=>row.count=0,row=>row.count=1.5,row=>row.locationCounts=[{unit:'Test Unit',room:'Test Room',count:2}],row=>row.excludedInterventions={'Redirect':3},row=>row.interventionDetails=[{time:'29:00',interventions:[]}]]){const invalid=clone(reopened);mutate(invalid.behaviors[0]);assert.throws(()=>validateFile(invalid),/condensed behavior/);}
});

test('a save above25MiB displays the rounded26of30 warning and retains the30MiB refusal',async t=>{
 const restore=environment();let app;t.after(()=>{app?.destroy();restore();});const store=building(),key=Object.keys(store.residents)[0],note='Test synthetic note. '.repeat(4666);
 store.reviews=Array.from({length:270},(_,index)=>({id:'TEST-REVIEW-'+index,residentKey:key,savedAt:'2026-12-12T12:00:00Z',author:'Test User',context:'',note,investigated:Object.fromEntries(M.INVESTIGATE.map(name=>[name,false])),carePlanKardex:false,refusalAgainstGoals:null,atBathing:null,towardResident:null}));
 let saved='';const session=createFileSession({getStore:()=>store,downloadFile:async text=>saved=text});t.after(()=>session.close());await session.save();
 assert.ok(session.state.fileBytes>25*1024*1024&&session.state.fileBytes<26*1024*1024);assert.equal(Buffer.byteLength(saved),session.state.fileBytes);
 const element={innerHTML:'',addEventListener(){},removeEventListener(){}};app=mountApp({store,element,status:session.state});assert.match(element.innerHTML,/Building file is 26 of 30 MB\./);
 store.reviews.push(...clone(store.reviews.slice(0,60)).map((review,index)=>({...review,id:'TEST-EXTRA-'+index})));assert.ok(Buffer.byteLength(JSON.stringify(store))>MAX_FILE_BYTES);saved='';await assert.rejects(session.save(),/exceeds 30 MB/);assert.equal(saved,'');
});

test('an authored empty page replaces only the named resident and retains all other dates and residents',async()=>{
 const doc=buildGeometryDocument(),original=await importReports(M.createStore(),{behaviors:[new File([behaviorPdfBytes(doc)],'Test original.pdf',{type:'application/pdf'})]});
 const empty=clone(doc);empty.pages=[empty.pages[0]];empty.pageCount=1;
 const page=empty.pages[0];page.textItems=page.textItems.filter(item=>item.y<300);page.images=[];page.segments=page.segments.filter(segment=>segment.opIndex<2000);
 empty.text=empty.pages.flatMap(p=>p.textItems.map(item=>item.text)).join('\n');
 const batch=normalizeBehaviorDocument(empty,original.facility);assert.equal(batch.behaviors.length,0);assert.equal(batch.residents.length,1);
 const range=batch.coverage.behaviors[0],other=original.behaviors.find(row=>row.residentKey!==batch.residents[0].key);assert(other,'The authored source has an absent second resident.');
 const outside=[M.addDays(range.from,-1),M.addDays(range.to,1)].map((date,index)=>({...clone(other),key:'TEST-OUTSIDE-'+index,date,documentedAt:date+'T12:05'})),withOutside=clone(original);withOutside.behaviors.push(...outside);withOutside.coverage.behaviors=M.mergeCoverage([...withOutside.coverage.behaviors,...outside.map(row=>({from:row.date,to:row.date}))]);const before=JSON.stringify(withOutside);
 const next=M.mergeReports(withOutside,batch);assert.equal(next.behaviors.some(row=>row.residentKey===batch.residents[0].key&&row.date>=range.from&&row.date<=range.to),false);assert.deepEqual(next.behaviors,[...original.behaviors.filter(row=>row.residentKey!==batch.residents[0].key),...outside]);assert.equal(JSON.stringify(withOutside),before);
});
