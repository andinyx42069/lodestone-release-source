// SPDX-License-Identifier: AGPL-3.0-or-later
// One report is read at a time by the app; each read owns its workers and deadline.
export const REPORT_READ_TIMEOUT_MS=30_000;
const workers=new Set(),reads=new Set();
let currentRead=null;
const canceled=()=>new DOMException('Import canceled','AbortError');
const now=()=>globalThis.performance?.now?.()??Date.now();

function failed(file,detail){
  const error=new Error(`${String(file?.name||'The selected file')} couldn't be read. Try again or use the hosted app.`);
  error.name='ReportReadError';error.code='REPORT_READ_FAILED';error.detail=detail;
  return error;
}

export function ownPdfWorker(worker){
  workers.add(worker);
  const read=currentRead;
  if(read){
    read.workers.add(worker);
    const stop=event=>{event.preventDefault?.();read.stop(failed(read.file,'The PDF worker stopped before the report could be read.'));};
    worker.addEventListener('error',stop);
    worker.addEventListener('messageerror',stop);
  }
  return worker;
}

function dispose(worker){if(workers.delete(worker))try{worker.terminate();}catch{}}
export function cancelReportReads(){for(const read of reads)read.stop(canceled());for(const worker of workers)dispose(worker);}

export async function withReportDeadline(file,operation,{signal}={}){
  if(signal?.aborted)throw canceled();
  const controller=new AbortController(),started=now();
  let done=false,rejectStopped;
  const stopped=new Promise((resolve,reject)=>{rejectStopped=reject;});
  const read={file,workers:new Set(),stop(error){if(done)return;controller.abort(error);rejectStopped(error);}};
  const abort=()=>read.stop(canceled());
  const timeout=()=>read.stop(failed(file,'The report did not finish reading within 30 seconds.'));
  signal?.addEventListener('abort',abort,{once:true});reads.add(read);
  const timer=setTimeout(timeout,REPORT_READ_TIMEOUT_MS);
  const work=Promise.resolve().then(async()=>{
    if(controller.signal.aborted)throw controller.signal.reason;
    const previous=currentRead;currentRead=read;
    try{
      const result=await operation(controller.signal);
      if(controller.signal.aborted)throw controller.signal.reason;
      if(now()-started>=REPORT_READ_TIMEOUT_MS)throw failed(file,'The report did not finish reading within 30 seconds.');
      return result;
    }finally{if(currentRead===read)currentRead=previous;}
  });
  try{return await Promise.race([work,stopped]);}
  finally{
    done=true;clearTimeout(timer);signal?.removeEventListener('abort',abort);reads.delete(read);
    if(currentRead===read)currentRead=null;
    for(const worker of read.workers)dispose(worker);
    read.workers.clear();
  }
}
