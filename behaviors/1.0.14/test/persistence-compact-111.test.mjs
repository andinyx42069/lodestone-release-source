import test from 'node:test';
import assert from 'node:assert/strict';
import {createSample} from '../src/sample.mjs';
import {createFileSession,parseBuildingFile,validateFile} from '../src/persistence.mjs';

function environment(){
 const descriptors=Object.fromEntries(['window','navigator','indexedDB'].map(key=>[key,Object.getOwnPropertyDescriptor(globalThis,key)]));
 Object.defineProperty(globalThis,'window',{configurable:true,writable:true,value:{}});Object.defineProperty(globalThis,'navigator',{configurable:true,writable:true,value:{}});Object.defineProperty(globalThis,'indexedDB',{configurable:true,writable:true,value:undefined});
 return ()=>{for(const[key,descriptor]of Object.entries(descriptors)){if(descriptor)Object.defineProperty(globalThis,key,descriptor);else delete globalThis[key];}};
}

test('old indented and new compact building files round trip without dropping charting or marks',async()=>{
 const restore=environment(),original=createSample();
 try{for(const input of [JSON.stringify(original,null,2)+'\n',JSON.stringify(original)+'\n']){
  const store=parseBuildingFile(input),saved=[],session=createFileSession({getStore:()=>store,downloadFile:async text=>saved.push(text)});
  try{session.changed();await session.save();assert.equal(saved.length,1);assert.equal(saved[0],JSON.stringify(store)+'\n');assert.deepEqual(parseBuildingFile(saved[0]),store);assert.equal(store.behaviors.length,original.behaviors.length);assert.equal(store.marks.length,original.marks.length);assert.ok(saved[0].length<JSON.stringify(store,null,2).length);}
  finally{await session.close();}
 }}finally{restore();}
});

test('building validation accepts the two new classes and optional generic medication keys',()=>{
 const store=createSample();store.orders[0].psychotropicClass='mood stabilizer';store.prn[0].psychotropicClass='other psychotropic';store.orders[0].medicationKey='quetiapine';store.prn[0].medicationKey='quetiapine';
 assert.equal(validateFile(store),store);assert.equal(parseBuildingFile(JSON.stringify(store)).orders[0].psychotropicClass,'mood stabilizer');
 store.orders[0].medicationKey=42;assert.throws(()=>validateFile(store),/medication key/);
});
