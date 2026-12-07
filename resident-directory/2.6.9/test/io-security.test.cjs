'use strict';
const assert=require('node:assert/strict');
const {createIO,LIMITS,adaptClassicWorker}=require('../src/io.js');
const never=()=>new Promise(()=>{}),flush=async()=>{for(let i=0;i<30;i++)await Promise.resolve();};
const item={str:'Synthetic text',transform:[1,0,0,1,20,30],width:80,height:12};
function harness(initial={}){
 const calls={imports:0,fileReads:0,workers:[],wrappers:[],urls:[],blobs:[],workerTypes:[],revoked:[],taskDestroy:0,pageCleanup:0,readerCancel:0,readerRelease:0,parse:0,params:[],progress:[]};
 const timers=new Map();let sequence=0;const h={calls,next:initial};
 function schedule(fn,ms){const id=++sequence;if(ms===0)queueMicrotask(fn);else timers.set(id,{fn,ms});return id;}
 function unschedule(id){timers.delete(id);}
 function page(def,p){let position=0;const chunks=def.chunks||[[item]];
  return {getViewport:()=>({height:817,transform:[1,0,0,-1,0,817]}),cleanup:()=>{calls.pageCleanup++;},streamTextContent:()=>({getReader:()=>({read:async()=>{if(def.readHang)return never();if(def.readError)throw def.readError;if(position>=chunks.length)return {done:true};return {done:false,value:{items:chunks[position++]}};},cancel:()=>{calls.readerCancel++;return def.cancelHang?never():Promise.resolve();},releaseLock:()=>{calls.readerRelease++;}})})};
 }
 const lib={PDFWorker:class {constructor(options){this.port=options.port;calls.wrappers.push(this);}destroy(){this.destroyed=true;}},Util:{transform:(_viewport,transform)=>[1,0,0,1,transform[4],817-transform[5]]},getDocument(params){calls.params.push(params);assert(params.worker instanceof lib.PDFWorker);const def=h.next;
  const document={numPages:def.numPages===undefined?(def.pages||[{}]).length:def.numPages,getPage:async p=>page((def.pages||[{}])[p-1]||{},p)};
  return {promise:def.loadHang?never():def.loadError?Promise.reject(def.loadError):Promise.resolve(document),destroy(){calls.taskDestroy++;return def.destroyHang?never():Promise.resolve();}};
 }};
 const host={AdmissionSecurity:{isContextAllowed:()=>h.allowed!==false},AdmissionParser:{parsePages:(pages,options)=>{calls.parse++;calls.pages=pages;calls.parseOptions=options;return h.next.parseResult || {records:[{residentId:'SYNTHETIC'}],warnings:[],issues:[],recognizedPages:[1],complete:true};},assertComplete:require('../src/parser.js').assertComplete}};
 h.host=host;h.timers=timers;h.expire=ms=>{const entry=[...timers].find(([,value])=>value.ms===ms);assert(entry,'Expected timer '+ms);timers.delete(entry[0]);entry[1].fn();};
 h.io=createIO(host,{encoded:{display:btoa('Synthetic display module'),worker:btoa(initial.workerSource||'Synthetic worker module'),sample:btoa('Synthetic sample')},URL:{createObjectURL(blob){assert(blob instanceof Blob);const url='blob:synthetic-'+(calls.urls.length+1);calls.urls.push(url);calls.blobs.push(blob);return url;},revokeObjectURL(url){calls.revoked.push(url);}},importModule:async()=>{calls.imports++;if(h.importError)throw h.importError;return lib;},createWorker:(_url,type)=>{calls.workerTypes.push(type);if(h.workerCreationError)throw h.workerCreationError;const worker={terminated:0,listeners:{},addEventListener(type,fn){this.listeners[type]=fn;},removeEventListener(type){delete this.listeners[type];},terminate(){this.terminated++;}};calls.workers.push(worker);return worker;},setTimeout:schedule,clearTimeout:unschedule});
 h.file=(size=10)=>({size,name:'synthetic.pdf',arrayBuffer:async()=>{calls.fileReads++;return new ArrayBuffer(10);}});
 return h;
}
let passed=0;
async function test(name,run){await run();passed++;console.log('PASS '+name);}
(async()=>{
 await test('context refusal is fail closed before runtime, file bytes or worker access',async()=>{
  const h=harness();h.allowed=false;await assert.rejects(h.io.readPdf(h.file()),/Open Resident Directory directly/);assert.equal(h.calls.imports,0);assert.equal(h.calls.fileReads,0);assert.equal(h.calls.urls.length,0);
  delete h.host.AdmissionSecurity;await assert.rejects(h.io.readPdf(h.file()),/Open Resident Directory directly/);assert.equal(h.calls.workers.length,0);
 });
 await test('oversized raw PDFs reject with a controlled limit code before reading',async()=>{
  const h=harness();await assert.rejects(h.io.readPdf(h.file(LIMITS.fileBytes+1)),e=>e.code==='ADMISSION_PDF_LIMIT'&&/60 MB/.test(e.message));assert.equal(h.calls.fileReads,0);assert.equal(h.calls.imports,0);
 });
 await test('streamed valid pages keep exact parser coordinates and safe runtime options',async()=>{
  const h=harness({pages:[{chunks:[[item],[{...item,str:'Second chunk',transform:[1,0,0,1,22,40]}]]}]});
  const result=await h.io.readPdf(h.file(),(p,total)=>h.calls.progress.push([p,total]));assert.equal(result.records[0].residentId,'SYNTHETIC');assert.deepEqual(h.calls.pages,[{pageNumber:1,height:817,items:[{str:'Synthetic text',x:20,y:787,width:80,height:12},{str:'Second chunk',x:22,y:777,width:80,height:12}]}]);assert.deepEqual(h.calls.progress,[[1,1]]);assert.equal(h.calls.parseOptions.fileName,'synthetic.pdf');
  const params=h.calls.params[0];for(const [key,value]of Object.entries({disableFontFace:true,useSystemFonts:true,useWasm:false,useWorkerFetch:false,enableXfa:false,disableWorkerRendering:true,isOffscreenCanvasSupported:false,isImageDecoderSupported:false}))assert.equal(params[key],value,key);assert(!('isEvalSupported'in params));
  assert.equal(h.calls.workers[0].terminated,1);assert.equal(h.calls.wrappers[0].destroyed,true);assert.equal(h.calls.taskDestroy,1);assert.equal(h.calls.pageCleanup,1);assert.equal(h.calls.readerRelease,1);assert.equal(h.calls.readerCancel,0);assert.deepEqual(h.calls.revoked,h.calls.urls);assert.equal(h.timers.size,0);
 });
 await test('partial parsing rejects with page-only diagnostics and complete worker cleanup',async()=>{
  const h=harness({parseResult:{records:[{residentId:'SYNTHETIC'}],warnings:[],issues:[{code:'page-unrecognized',severity:'error',pageNumber:2}],recognizedPages:[1],complete:false}});
  await assert.rejects(h.io.readPdf(h.file()),error=>error.code==='ADMISSION_PARSE_INCOMPLETE'&&/2/.test(error.message)&&!error.message.includes('SYNTHETIC'));
  assert.equal(h.calls.workers[0].terminated,1);assert.equal(h.calls.taskDestroy,1);assert.deepEqual(h.calls.revoked,h.calls.urls);assert.equal(h.timers.size,0);
 });
 await test('loading deadline terminates the owned native worker without waiting on destroy acknowledgement',async()=>{
  const h=harness({loadHang:true,destroyHang:true});const reading=h.io.readPdf(h.file());await flush();assert.equal(h.calls.workers.length,1);h.expire(LIMITS.timeoutMs);await assert.rejects(reading,e=>e.code==='ADMISSION_PDF_LIMIT'&&/60 seconds/.test(e.message));assert.equal(h.calls.workers[0].terminated,1);assert.equal(h.calls.wrappers[0].destroyed,true);assert.equal(h.calls.taskDestroy,1);assert.equal(h.calls.parse,0);assert.deepEqual(h.calls.revoked,h.calls.urls);assert.equal(h.timers.size,0);
 });
 await test('extraction timeout cancels the stream and a subsequent file gets a fresh functioning worker',async()=>{
  const h=harness({pages:[{readHang:true,cancelHang:true}],destroyHang:true});const first=h.io.readPdf(h.file());await flush();h.expire(LIMITS.timeoutMs);await assert.rejects(first,e=>e.code==='ADMISSION_PDF_LIMIT');assert(h.calls.readerCancel>0);assert.equal(h.calls.pageCleanup,1);assert.equal(h.calls.workers[0].terminated,1);
  h.next={};await h.io.readPdf(h.file());assert.equal(h.calls.workers.length,2);assert.equal(h.calls.workers[1].terminated,1);assert.equal(h.calls.imports,1);assert.equal(h.calls.parse,1);assert.deepEqual(h.calls.revoked,h.calls.urls);assert.equal(h.timers.size,0);
 });
 await test('worker creation failure never falls back to main-thread PDF parsing',async()=>{
  const h=harness();h.workerCreationError=Error('Synthetic unavailable worker');await assert.rejects(h.io.readPdf(h.file()),/Synthetic unavailable worker/);assert.equal(h.calls.params.length,0);assert.equal(h.calls.parse,0);assert.deepEqual(h.calls.revoked,h.calls.urls);
 });
 await test('file origins use a strictly derived classic native worker and reject unknown module shapes',async()=>{
  const source='/* pdfjsVersion = 6.5.438\n */ const urls=[import.meta.url,import.meta.url];export{WorkerMessageHandler};';
  const h=harness({workerSource:source});h.host.location={protocol:'file:'};await h.io.readPdf(h.file());assert.deepEqual(h.calls.workerTypes,['classic']);assert.equal(await h.calls.blobs[1].text(),adaptClassicWorker(source));assert((await h.calls.blobs[1].text()).startsWith("'use strict';\n"));assert(!(await h.calls.blobs[1].text()).includes('import.meta'));assert.equal(h.calls.workers[0].terminated,1);assert.deepEqual(h.calls.revoked,h.calls.urls);
  for(const changed of [source.replace('6.5.438','6.6.0'),source.replace('WorkerMessageHandler};','OtherExport};'),source.replace('import.meta.url','import.meta.other')])assert.throws(()=>adaptClassicWorker(changed),/supported 6.5.438 transport/);
  const unsupported=harness();unsupported.host.location={protocol:'file:'};await assert.rejects(unsupported.io.readPdf(unsupported.file()),/supported 6.5.438 transport/);assert.equal(unsupported.calls.workers.length,0);
 });
 await test('native worker errors stop its pending operation and clean up the port',async()=>{
  const h=harness({loadHang:true});const reading=h.io.readPdf(h.file());await flush();let prevented=false;h.calls.workers[0].listeners.error({preventDefault(){prevented=true;}});await assert.rejects(reading,/PDF worker could not read/);assert(prevented);assert.equal(h.calls.workers[0].terminated,1);assert.equal(h.calls.wrappers[0].destroyed,true);assert.equal(h.timers.size,0);
 });
 await test('page limits stop processing before any text stream opens',async()=>{
  const h=harness({numPages:LIMITS.pages+1});await assert.rejects(h.io.readPdf(h.file()),e=>e.code==='ADMISSION_PDF_LIMIT'&&/1,500/.test(e.message));assert.equal(h.calls.readerRelease,0);assert.equal(h.calls.parse,0);assert.equal(h.calls.workers[0].terminated,1);
 });
 await test('per-page streamed text-item limit rejects atomically and cancels the reader',async()=>{
  const h=harness({pages:[{chunks:[Array(LIMITS.pageItems+1).fill(item)]}]});await assert.rejects(h.io.readPdf(h.file()),e=>e.code==='ADMISSION_PDF_LIMIT'&&/text items/.test(e.message));assert.equal(h.calls.parse,0);assert.equal(h.calls.pageCleanup,1);assert.equal(h.calls.readerCancel,1);assert.equal(h.calls.workers[0].terminated,1);
 });
 await test('aggregate decoded text item limit counts even non-text streamed entries',async()=>{
  const chunk=Array(LIMITS.pageItems).fill({markedContent:true}),pages=Array.from({length:11},()=>({chunks:[chunk]}));const h=harness({pages});await assert.rejects(h.io.readPdf(h.file()),e=>e.code==='ADMISSION_PDF_LIMIT'&&/text items/.test(e.message));assert.equal(h.calls.parse,0);assert.equal(h.calls.pageCleanup,11);assert.equal(h.calls.workers[0].terminated,1);
 });
 await test('aggregate decoded character limit stops an oversized string before passing data to parser',async()=>{
  const h=harness({pages:[{chunks:[[{...item,str:'x'.repeat(LIMITS.totalCharacters+1)}]]}]});await assert.rejects(h.io.readPdf(h.file()),e=>e.code==='ADMISSION_PDF_LIMIT'&&/decoded text/.test(e.message));assert.equal(h.calls.parse,0);assert.equal(h.calls.pageCleanup,1);assert.equal(h.calls.workers[0].terminated,1);
 });
 await test('page stream failures still clean the page, reader, native port and Blob URLs',async()=>{
  const h=harness({pages:[{readError:Error('Synthetic text stream error')}]});await assert.rejects(h.io.readPdf(h.file()),/Synthetic text stream error/);assert.equal(h.calls.pageCleanup,1);assert.equal(h.calls.readerCancel,1);assert.equal(h.calls.readerRelease,1);assert.equal(h.calls.workers[0].terminated,1);assert.deepEqual(h.calls.revoked,h.calls.urls);
 });
 await test('failed runtime import revokes its URL and can be retried',async()=>{
  const h=harness();h.importError=Error('Synthetic module failure');await assert.rejects(h.io.readPdf(h.file()),/Synthetic module failure/);assert.equal(h.calls.fileReads,0);assert.equal(h.calls.revoked.length,1);h.importError=null;await h.io.readPdf(h.file());assert.equal(h.calls.imports,2);assert.equal(h.calls.workers.length,1);assert.deepEqual(h.calls.revoked,h.calls.urls);
 });
 await test('normal cleanup acknowledgements are bounded before force termination',async()=>{
  const h=harness({destroyHang:true});const reading=h.io.readPdf(h.file());await flush();assert.equal(h.calls.parse,1);assert.equal(h.calls.workers[0].terminated,0);h.expire(1000);await reading;assert.equal(h.calls.workers[0].terminated,1);assert.equal(h.calls.wrappers[0].destroyed,true);assert.equal(h.timers.size,0);
 });
 for(const [name,pattern]of [['PasswordException',/password protected/],['InvalidPDFException',/could not be read as a PDF/]])await test(name+' remains a controlled reader error',async()=>{
  const error=Error(name==='PasswordException'?'Synthetic password requirement':'Invalid PDF synthetic');error.name=name;const h=harness({loadError:error});await assert.rejects(h.io.readPdf(h.file()),pattern);assert.equal(h.calls.workers[0].terminated,1);assert.equal(h.calls.parse,0);
 });
 console.log(passed+' I/O security checks passed.');
})().catch(error=>{console.error(error);process.exitCode=1;});
