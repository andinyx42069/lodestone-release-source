(function(root){
 'use strict';
 const LIMITS=Object.freeze({fileBytes:60*1024*1024,pages:1500,timeoutMs:60000,pageItems:100000,totalItems:1000000,totalCharacters:15000000});
 const CONTEXT_ERROR='Open Resident Directory directly in its own tab using HTTPS or a trusted local copy.';
 function limitError(message){const error=Error(message);error.code='ADMISSION_PDF_LIMIT';return error;}
 function adaptClassicWorker(source){
  const footer='export{WorkerMessageHandler};';
  if(!source.includes('pdfjsVersion = 6.5.438\n')||!source.endsWith(footer)||(source.match(/\bexport\s*\{/g)||[]).length!==1||(source.match(/import\.meta\.url/g)||[]).length!==2||source.replaceAll('import.meta.url','').includes('import.meta'))throw Error('The offline PDF worker does not match the supported 6.5.438 transport.');
  // Chromium file origins refuse module Workers, including Blob import wrappers.
  // This bundled worker has no static imports. Preserve strict mode, remove only
  // its unused export, and give its two module-URL references the same worker URL.
  return "'use strict';\n"+source.slice(0,-footer.length).replaceAll('import.meta.url','self.location.href');
 }
 // Only the frozen I/O API is exposed in the browser. The factory lets Node
 // regression tests supply controlled worker/import/timer dependencies.
 function createIO(host,dependencies={}){
  const urlApi=dependencies.URL||host.URL;
  const importModule=dependencies.importModule||(url=>import(url));
  const createWorker=dependencies.createWorker||((url,type)=>new host.Worker(url,{type}));
  const schedule=dependencies.setTimeout||host.setTimeout.bind(host),unschedule=dependencies.clearTimeout||host.clearTimeout.bind(host);
  let runtime;
  function assertContext(){if(!host.AdmissionSecurity||!host.AdmissionSecurity.isContextAllowed(host))throw Error(CONTEXT_ERROR);}
  function encoded(name){if(dependencies.encoded)return dependencies.encoded[name];return name==='display'?PDFJS_B64:name==='worker'?WORKER_B64:SAMPLE_PDF_B64;}
  function moduleUrl(base64,classic=false){const bytes=Uint8Array.from(atob(base64),c=>c.charCodeAt(0));return urlApi.createObjectURL(new Blob([classic?adaptClassicWorker(new TextDecoder().decode(bytes)):bytes],{type:'text/javascript'}));}
  async function ensureRuntime(){
   assertContext();
   if(!runtime){
    const url=moduleUrl(encoded('display'));
    runtime=Promise.resolve().then(()=>importModule(url)).finally(()=>urlApi.revokeObjectURL(url)).catch(error=>{runtime=null;throw error;});
   }
   return runtime;
  }
  async function readPdf(file,onProgress){
   assertContext();
   if(file.size>LIMITS.fileBytes)throw limitError('This PDF is over the 60 MB limit. Export a smaller report.');
   let task,ownedWorker,pdfWorker,workerUrl,reader,currentPage,onWorkerError,deadlineTimer,cleanupTimer,timedOut=false,finished=false,workerStopped=false;
   const timeoutError=limitError('This PDF took longer than 60 seconds to read. Export a smaller report and try again.');
   const stopWorker=()=>{if(ownedWorker&&!workerStopped){workerStopped=true;try{ownedWorker.terminate();}catch(_){}}};
   const cleanupPage=page=>{if(page&&currentPage===page){currentPage=null;try{page.cleanup();}catch(_){}}};
   const active=()=>{if(timedOut)throw timeoutError;if(finished)throw Error('PDF reading has stopped.');assertContext();};
   let rejectWorker;
   const workerFailure=new Promise((_,reject)=>{rejectWorker=reject;});
   const deadline=new Promise((_,reject)=>{deadlineTimer=schedule(()=>{timedOut=true;stopWorker();reject(timeoutError);},LIMITS.timeoutMs);});
   const extraction=(async()=>{
    const lib=await ensureRuntime();active();
    const bytes=new Uint8Array(await file.arrayBuffer());active();
    const workerType=host.location&&host.location.protocol==='file:'?'classic':'module';
    workerUrl=moduleUrl(encoded('worker'),workerType==='classic');
    ownedWorker=createWorker(workerUrl,workerType);
    onWorkerError=event=>{if(event&&event.preventDefault)event.preventDefault();rejectWorker(Error('The PDF worker could not read this file. Try another supported report.'));};
    ownedWorker.addEventListener('error',onWorkerError);
    // A supplied PDFWorker uses this exact native port. The app owns termination
    // and never falls back to parsing an untrusted PDF on the main UI thread.
    pdfWorker=new lib.PDFWorker({port:ownedWorker});
    task=lib.getDocument({data:bytes,worker:pdfWorker,disableFontFace:true,useSystemFonts:true,useWasm:false,useWorkerFetch:false,enableXfa:false,disableWorkerRendering:true,isOffscreenCanvasSupported:false,isImageDecoderSupported:false});
    const document=await task.promise;active();
    if(document.numPages>LIMITS.pages)throw limitError('This report has over 1,500 pages. Export a smaller report.');
    const pages=[];let totalItems=0,totalCharacters=0;
    for(let p=1;p<=document.numPages;p++){
     if(onProgress)onProgress(p,document.numPages);
     const page=await document.getPage(p);currentPage=page;
     let complete=false;
     try{
      active();
      const viewport=page.getViewport({scale:1}),items=[];let pageItems=0;
      reader=page.streamTextContent().getReader();
      for(;;){
       const chunk=await reader.read();active();
       if(chunk.done){complete=true;break;}
       const values=chunk.value&&chunk.value.items;
       if(!Array.isArray(values))throw Error('This PDF returned unsupported text content.');
       pageItems+=values.length;totalItems+=values.length;
       if(pageItems>LIMITS.pageItems||totalItems>LIMITS.totalItems)throw limitError('This PDF contains too many text items. Export a smaller report.');
       for(const item of values){
        if(typeof item.str!=='string')continue;
        totalCharacters+=item.str.length;
        if(totalCharacters>LIMITS.totalCharacters)throw limitError('This PDF contains too much decoded text. Export a smaller report.');
        const t=lib.Util.transform(viewport.transform,item.transform);
        items.push({str:item.str,x:t[4],y:t[5],width:item.width,height:item.height});
       }
      }
      pages.push({pageNumber:p,height:viewport.height,items});
     }finally{
      if(reader){if(!complete){try{Promise.resolve(reader.cancel()).catch(()=>{});}catch(_){}}try{reader.releaseLock();}catch(_){}reader=null;}
      cleanupPage(page);
     }
     if(p%5===0){await new Promise(resolve=>schedule(resolve,0));active();}
    }
    active();
    const result=host.AdmissionParser.parsePages(pages,{fileName:file.name});
    host.AdmissionParser.assertComplete(result);
    if(!result.records.length)throw Error('No supported resident records were found. Choose the text-based PointClickCare Admission Record report. Scanned images need a text export.');
    return result;
   })();
   try{return await Promise.race([extraction,deadline,workerFailure]);}
   catch(error){
    if(error.name==='PasswordException')throw Error('This PDF is password protected. Export an unlocked copy using your approved process.');
    if(/Invalid PDF/i.test(error.message))throw Error('This file could not be read as a PDF.');
    throw error;
   }finally{
    finished=true;unschedule(deadlineTimer);
    if(reader){try{Promise.resolve(reader.cancel()).catch(()=>{});}catch(_){}try{reader.releaseLock();}catch(_){}}
    cleanupPage(currentPage);
    if(task){
     let cleanup;
     try{cleanup=Promise.resolve(task.destroy()).catch(()=>{});}catch(_){}
     // A stuck worker may never acknowledge PDF.js's graceful destroy message.
     // Deadline failures skip that wait; all other cleanup waits are bounded.
     if(cleanup&&!timedOut)await Promise.race([cleanup,new Promise(resolve=>{cleanupTimer=schedule(resolve,1000);})]);
    }
    if(cleanupTimer!==undefined)unschedule(cleanupTimer);
    if(ownedWorker&&onWorkerError)ownedWorker.removeEventListener('error',onWorkerError);
    try{if(pdfWorker)pdfWorker.destroy();}catch(_){}
    stopWorker();
    if(workerUrl)urlApi.revokeObjectURL(workerUrl);
   }
  }
  return Object.freeze({version:'1.2.0',limits:LIMITS,readPdf,sampleFile:()=>{assertContext();return new File([Uint8Array.from(atob(encoded('sample')),c=>c.charCodeAt(0))],'Lodestone-Commons-Admission-Record.pdf',{type:'application/pdf'});}});
 }
 if(typeof module==='object'&&module.exports)module.exports=Object.freeze({createIO,LIMITS,adaptClassicWorker});
 else if(root.AdmissionSecurity&&root.AdmissionSecurity.isContextAllowed(root))root.AdmissionIO=createIO(root);
})(typeof window==='object'?window:globalThis);
