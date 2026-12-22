import test from 'node:test';
import assert from 'node:assert/strict';
import * as M from '../src/model.mjs';
import {createFileSession,parseBuildingFile,validateFile} from '../src/persistence.mjs';

// Authored Test records and memory-only file handles. No real file is selected.
const ID='pcc:Test.Shared',NAME='Test Destination Facility',CODE='Test.Shared',NUMBER='000Test.Number';
const facility=(options={})=>({id:ID,name:NAME,...options});
const typed=(ids,sourceId=ids.code||ids.number)=>facility({sourceId,sourceIdentifiers:ids});
function building(buildingFacility){
  const store=M.createStore({facility:structuredClone(buildingFacility)}),key=M.residentKey(buildingFacility.id,'TEST-DEST-001');
  store.residents[key]={key,pccId:'TEST-DEST-001',name:'Test, Resident 001',longStay:true};
  M.appendReview(store,{id:'TEST-DEST-REVIEW',residentKey:key,savedAt:'2027-03-05T12:00:00Z',author:'Test User',context:'Test retained context.',note:'Test retained review.',investigated:{},carePlanKardex:true});
  M.addMark(store,{id:'TEST-DEST-MARK',residentKey:key,drugKey:'test drug',type:'gdr-contraindicated',date:'2027-03-01',author:'Test User'},{today:'2027-03-05'});
  M.setReviewDraft(store,key,{context:'Test retained draft.',note:'Test pending note.'});
  return validateFile(store);
}
const serialized=store=>JSON.stringify(store,null,2)+'\n';
function memoryFile(text){
  const state={text,reads:0,writes:0,payloads:[]};
  return {name:'Test destination.json',state,
    async getFile(){state.reads++;return{size:new TextEncoder().encode(state.text).byteLength,text:async()=>state.text};},
    async createWritable(){state.writes++;let pending;return{async write(text){pending=text;state.payloads.push(text);},async close(){state.text=pending;},async abort(){}};}
  };
}
function environment(choose){
  const names=['window','navigator','document','indexedDB'],prior=new Map(names.map(name=>[name,Object.getOwnPropertyDescriptor(globalThis,name)])),active=new Set();
  const locks={request(name,options,callback){if(active.has(name))return Promise.resolve(callback(null));active.add(name);return Promise.resolve(callback({name})).finally(()=>active.delete(name));}};
  for(const[name,value]of [['window',{showSaveFilePicker:async()=>choose()}],['navigator',{locks}],['document',{}],['indexedDB',undefined]])Object.defineProperty(globalThis,name,{configurable:true,writable:true,value});
  return()=>{for(const name of names){const descriptor=prior.get(name);if(descriptor)Object.defineProperty(globalThis,name,descriptor);else delete globalThis[name];}};
}
async function connect(currentFacility,destinationFacility,{accept}={}){
  const current=building(currentFacility),before=JSON.stringify(current),destination=building(destinationFacility),original=serialized(destination),handle=memoryFile(original),restore=environment(()=>handle);
  const session=createFileSession({getStore:()=>current});
  try{
    session.changed();
    if(accept){
      await session.save('connect');assert.equal(handle.state.writes,1);assert.deepEqual(parseBuildingFile(handle.state.text),current);assert.equal(session.state.dirty,false);assert.equal(session.state.fileName,handle.name);
      assert.deepEqual(parseBuildingFile(handle.state.text).reviews,current.reviews);assert.deepEqual(parseBuildingFile(handle.state.text).marks,current.marks);assert.deepEqual(parseBuildingFile(handle.state.text).reviewDrafts,current.reviewDrafts);
    }else{
      await assert.rejects(session.save('connect'),/file for this building/);assert.equal(handle.state.reads,1);assert.equal(handle.state.writes,0);assert.deepEqual(handle.state.payloads,[]);assert.equal(handle.state.text,original);assert.equal(session.state.fileName,'');assert.equal(session.state.dirty,true);
    }
    assert.equal(JSON.stringify(current),before,'guard and native connection never mutate the current store, IDs, reviews, marks or drafts');
  }finally{await session.close();restore();}
}

for(const [name,current,destination]of [
  ['same scalar Code and Number namespaces',typed({code:CODE}),typed({number:CODE})],
  ['same scalar Number and Code namespaces',typed({number:CODE}),typed({code:CODE})],
  ['different names with same Code and saved ID',typed({code:CODE}),{...typed({code:CODE}),name:'Test Other Destination'}],
  ['conflicting Code despite same saved ID',typed({code:CODE}),typed({code:'Test.Other'})],
  ['conflicting Number despite matching Code',typed({code:CODE,number:NUMBER}),typed({code:CODE,number:'Test.Other.Number'})],
  ['case-different opaque Code',typed({code:CODE}),typed({code:CODE.toLowerCase()})],
  ['conflicting untyped legacy aliases',facility({sourceId:CODE}),facility({sourceId:'Test.Other.Alias'})],
  ['legacy alias without exact typed bridge',facility({sourceId:'Test.Other.Alias'}),typed({code:CODE})],
  ['different saved ID even with exact name and printed Code',typed({code:CODE}),{...typed({code:CODE}),id:'TEST-OTHER-SAVED-ID'}],
])test(`native connect cannot write ${name}`,()=>connect(current,destination,{accept:false}));

for(const [name,current,destination]of [
  ['same typed building',typed({code:CODE,number:NUMBER}),typed({code:CODE,number:NUMBER})],
  ['an explicit Number/Code bridge with preserved legacy aliases',typed({code:CODE},CODE),typed({code:CODE,number:NUMBER},NUMBER)],
  ['a matching untyped legacy alias via the explicit bridge',typed({code:CODE,number:NUMBER}),facility({sourceId:NUMBER})],
  ['the same scalar legacy file',facility({sourceId:CODE}),facility({sourceId:CODE})],
  ['the same name/id-only V1 file',facility(),facility()],
  ['new typed evidence over a name/id-only legacy destination',typed({code:CODE}),facility()],
  ['normalized printed building name',typed({code:CODE}),{...typed({code:CODE}),name:'  TEST   DESTINATION FACILITY  '}],
])test(`native connect writes ${name} and preserves current decisions`,()=>connect(current,destination,{accept:true}));

test('a rejected wrong destination is never attached and a correct retry still writes',async()=>{
  const current=building(typed({code:CODE})),before=JSON.stringify(current),wrong=memoryFile(serialized(building(typed({number:CODE})))),right=memoryFile(serialized(building(typed({code:CODE}))));let chosen=wrong;
  const restore=environment(()=>chosen),session=createFileSession({getStore:()=>current});
  try{session.changed();await assert.rejects(session.save('connect'),/file for this building/);assert.equal(wrong.state.writes,0);chosen=right;await session.save('connect');assert.equal(wrong.state.writes,0);assert.equal(right.state.writes,1);assert.equal(JSON.stringify(current),before);assert.deepEqual(parseBuildingFile(right.state.text),current);}
  finally{await session.close();restore();}
});
