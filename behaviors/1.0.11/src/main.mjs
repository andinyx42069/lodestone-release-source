// SPDX-License-Identifier: AGPL-3.0-or-later
import {mountApp} from './ui.mjs';
import {createStore} from './model.mjs';
import {createSample} from './sample.mjs';
import {createFileSession,validateFile} from './persistence.mjs';
import {importReports,configurePdfWorker} from './imports.mjs';
let isSample=new URLSearchParams(location.search).get('sample')==='1';
let store=isSample?createSample():createStore(),ui,session,transaction=false,rememberedFile=null,importController=null;
if(isSample)store.sample=true;
const workerCleanup=configurePdfWorker(__PDF_WORKER_SOURCE__);
const makeSession=()=>createFileSession({getStore:()=>store,sample:isSample,onState:state=>ui?.updateStatus({...state,sample:isSample})});
session=makeSession();
let userName=isSample?'Test User':'';
try{if(!isSample)userName=localStorage.getItem('behaviors-user')||'';}catch{}
const safeMessage=e=>e?.name==='AbortError'?'Canceled':e?.message||'This action could not be completed.';
async function guarded(operation){
  try{return await operation();}catch(e){if(e?.name!=='AbortError')ui?.showNotice(safeMessage(e),{error:true,detail:e?.detail||''});throw e;}
}
async function commit(next,reason){
  if(transaction||!session.canChange())throw new Error('This file is busy or read only.');
  if(next.facility.id)validateFile(next);
  store=next;ui.updateStore(store,{refresh:reason!=='review-draft'});
  if(store.facility.id)await session.changed();
  return store;
}
async function ensureUser(){
  if(isSample)return 'Test User';
  if(userName)return userName;
  const answer=window.prompt('Your name (recorded with your changes):','');
  if(!answer?.trim())throw new DOMException('Canceled','AbortError');
  userName=answer.trim().slice(0,200);
  try{localStorage.setItem('behaviors-user',userName);}catch{}
  return userName;
}
async function openRemembered(){
  if(!rememberedFile)return;
  if(transaction||session.state.busy)throw new Error('Wait for the current file operation.');
  await ui.flushReviewDrafts();if(session.state.dirty&&!window.confirm('Open another file? Unsaved changes in this tab will be lost.'))return;
  const next=await rememberedFile.open();store=next;ui.updateStore(next,{resetDrafts:true});return next;
}
ui=mountApp({
  store,readOnly:false,status:{...session.state,sample:isSample},
  onChange:(next,reason)=>guarded(()=>commit(next,reason)),
  onEnsureUser:ensureUser,
  onOpenRemembered:()=>guarded(openRemembered),
  onRemember:enabled=>guarded(()=>session.setRemember(enabled)),
  onImport:selection=>guarded(async()=>{
    if(!session.canChange()||transaction||importController)throw new Error('This file is busy or read only.');
    if(isSample)throw new Error('Leave the sample to add your reports.');
    const reading=new AbortController();importController=reading;
    try{
      // A pending draft still needs to finish its legitimate save after Cancel.
      // Own the cancellation now, but do not block draft commits with transaction.
      await ui.flushReviewDrafts();
      if(reading.signal.aborted)throw new DOMException('Import canceled','AbortError');
      transaction=true;ui.updateStatus({busy:true,message:'Reading reports'});
      const next=await importReports(store,selection,{signal:reading.signal,onProgress:message=>ui.updateStatus({message})});
      if(reading.signal.aborted)throw new DOMException('Import canceled','AbortError');
      validateFile(next);store=next;ui.updateStore(store);
    }finally{
      transaction=false;
      if(importController===reading)importController=null;
      // Parsing progress ends even when the import stops before saving.
      ui.updateStatus({...session.state,sample:isSample});
    }
    await session.changed();return store;
  }),
  onCancelImport:()=>importController?.abort(),
  onSave:mode=>guarded(async()=>{if(isSample&&mode==='connect')throw new Error('Leave the sample to save a behaviors file.');await ui.flushReviewDrafts();return session.save(mode);}),
  onOpen:()=>guarded(async()=>{
    if(transaction)throw new Error('Wait for the current report import.');
    await ui.flushReviewDrafts();if(session.state.dirty&&!window.confirm('Open another file? Unsaved changes in this tab will be lost.'))return;
    const next=await session.open();if(next){store=next;ui.updateStore(store,{resetDrafts:true});}return next;
  }),
  onSample:()=>guarded(async()=>{
    await ui.flushReviewDrafts();
    if(session.state.dirty&&!window.confirm('Open the sample? Unsaved changes in this tab will be lost.'))return;
    await session.close();isSample=true;userName='Test User';store=createSample();store.sample=true;session=makeSession();
    ui.updateStore(store,{resetDrafts:true});ui.updateStatus({...session.state,sample:true});return store;
  }),
  onExitSample:()=>guarded(async()=>{
    await session.close();isSample=false;userName='';store=createStore();session=makeSession();
    const url=new URL(location.href);url.searchParams.delete('sample');history.replaceState(null,'',url);
    ui.updateStore(store,{resetDrafts:true});ui.updateStatus({...session.state,sample:false});return store;
  })
});
window.addEventListener('beforeunload',event=>{if(!isSample&&(session.state.dirty||ui.hasPendingReviewDrafts())){event.preventDefault();event.returnValue='';}});
window.addEventListener('pagehide',()=>{session.close();workerCleanup();},{once:true});
if(!isSample)session.remembered().then(prior=>{
  rememberedFile=prior;
  if(prior){
    ui.updateStatus({rememberedName:prior.name});
    prior.permission?.().then(async permission=>{
      if(permission!=='granted'||store.facility.id||session.state.dirty||session.state.busy||transaction||isSample)return;
      transaction=true;
      try{const next=await prior.open({requestPermission:false});store=next;ui.updateStore(next,{resetDrafts:true});}finally{transaction=false;}
    }).catch(()=>ui.showNotice('The remembered file is unavailable. Use Open saved file.'));
  }
}).catch(()=>ui.showNotice('The remembered file is unavailable. Use Open saved file.'));
