import assert from 'node:assert/strict';
import {test} from 'node:test';
import {withReportDeadline,ownPdfWorker,cancelReportReads,REPORT_READ_TIMEOUT_MS} from '../src/report-read.mjs';
import {importReports} from '../src/imports.mjs';
import {createStore} from '../src/model.mjs';

const flush=async()=>{await Promise.resolve();await Promise.resolve();};
function worker(){const listeners=new Map();return {terminations:0,addEventListener(type,listener){listeners.set(type,listener);},terminate(){this.terminations++;},fail(type='error'){listeners.get(type)?.({preventDefault(){}});}};}

test('the report deadline is exactly30seconds and disposes an unresponsive worker',async t=>{
  t.mock.timers.enable({apis:['setTimeout']});t.after(()=>t.mock.timers.reset());
  const port=worker();let settled=false,readSignal;
  const result=withReportDeadline({name:'Test Behavior.pdf'},signal=>{readSignal=signal;ownPdfWorker(port);return new Promise(()=>{});});
  result.then(()=>{settled=true;},()=>{settled=true;});await flush();
  assert.equal(REPORT_READ_TIMEOUT_MS,30000);t.mock.timers.tick(29999);await flush();assert.equal(settled,false);assert.equal(port.terminations,0);
  t.mock.timers.tick(1);
  await assert.rejects(result,error=>{assert.equal(error.code,'REPORT_READ_FAILED');assert.equal(error.message,"Test Behavior.pdf couldn't be read. Try again or use the hosted app.");assert.match(error.detail,/30 seconds/);return true;});
  assert.equal(readSignal.aborted,true);assert.equal(port.terminations,1);
});

test('the deadline includes a stalled File.arrayBuffer and preserves the original store',async t=>{
  t.mock.timers.enable({apis:['setTimeout']});t.after(()=>t.mock.timers.reset());
  const store=createStore(),before=JSON.stringify(store);
  const result=importReports(store,{behaviors:[{name:'Test stalled.pdf',size:100,arrayBuffer:()=>new Promise(()=>{})}]});
  result.catch(()=>{});await flush();t.mock.timers.tick(30000);
  await assert.rejects(result,/Test stalled\.pdf couldn't be read\. Try again or use the hosted app\./);
  assert.equal(JSON.stringify(store),before);
});

test('cancel returns without awaiting a stuck reader, stops its worker and permits a clean subsequent read',async()=>{
  const controller=new AbortController(),port=worker();
  const result=withReportDeadline({name:'Test PRN.pdf'},()=>{ownPdfWorker(port);return new Promise(()=>{});},{signal:controller.signal});
  result.catch(()=>{});await flush();controller.abort();await assert.rejects(result,error=>error.name==='AbortError');assert.equal(port.terminations,1);
  const next=worker();assert.equal(await withReportDeadline({name:'Test retry.pdf'},async()=>{ownPdfWorker(next);return 'accepted';}),'accepted');assert.equal(next.terminations,1);
});

test('worker errors use a named readable-file message and tear down the worker',async()=>{
  const port=worker(),result=withReportDeadline({name:'Test broken.pdf'},()=>{ownPdfWorker(port);return new Promise(()=>{});});
  result.catch(()=>{});await flush();port.fail('messageerror');await assert.rejects(result,error=>error.code==='REPORT_READ_FAILED'&&error.message.startsWith('Test broken.pdf'));assert.equal(port.terminations,1);
});

test('a canceled late file read never creates a PDF worker or merges data',async()=>{
  let release,workers=0;const bytes=new Promise(resolve=>{release=resolve;}),controller=new AbortController(),store=createStore(),before=JSON.stringify(store);
  const prior=globalThis.Worker;globalThis.Worker=class{constructor(){workers++;}};
  try{
    const result=importReports(store,{behaviors:[{name:'Test late.pdf',size:100,arrayBuffer:()=>bytes}]},{signal:controller.signal});
    result.catch(()=>{});await flush();controller.abort();await assert.rejects(result,error=>error.name==='AbortError');release(new TextEncoder().encode('%PDF-1.7\n').buffer);await flush();
    assert.equal(workers,0);assert.equal(JSON.stringify(store),before);
  }finally{globalThis.Worker=prior;}
});

test('page cleanup cancels active reads and terminates each owned worker once',async()=>{
  const port=worker(),result=withReportDeadline({name:'Test cleanup.pdf'},()=>{ownPdfWorker(port);return new Promise(()=>{});});
  result.catch(()=>{});await flush();cancelReportReads();await assert.rejects(result,error=>error.name==='AbortError');assert.equal(port.terminations,1);cancelReportReads();assert.equal(port.terminations,1);
});
