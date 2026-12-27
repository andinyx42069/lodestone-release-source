// SPDX-License-Identifier: AGPL-3.0-or-later
import {mountApp} from './ui.mjs';
import {createStore} from './model.mjs';
import {createSample} from './sample.mjs';
import {createFileSession,validateFile,OPEN_VERSION_HELP} from './persistence.mjs';
import * as Reports from './imports.mjs';
const {importReports,configurePdfWorker}=Reports;
import {createAppDialogs} from './app-dialogs.mjs';
const dialogs=createAppDialogs();
let isSample=new URLSearchParams(location.search).get('sample')==='1';
let store=isSample?createSample():createStore(),ui,session,transaction=false,rememberedFile=null,importController=null;
if(isSample)store.sample=true;
const workerCleanup=configurePdfWorker(__PDF_WORKER_SOURCE__);
const makeSession=()=>createFileSession({getStore:()=>store,sample:isSample,onState:state=>ui?.updateStatus({...state,sample:isSample})});
session=makeSession();
let userName=isSample?'Test User':'';
const storedUserName=()=>{try{return (localStorage.getItem('behaviors-user')||'').trim().slice(0,200);}catch{return '';}};
if(!isSample)userName=storedUserName();
const safeMessage=e=>e?.name==='AbortError'?'Canceled':e?.message||'This action could not be completed.';
async function guarded(operation){
  try{return await operation();}catch(e){if(e?.name!=='AbortError')ui?.showNotice(safeMessage(e),{error:true,detail:e?.detail||''});throw e;}
}
async function commit(next,reason){
  if(transaction||!session.canChange())throw new Error('This file is busy or read only.');
  if(next.facility.id)validateFile(next);
  if(reason==='review'){
    const previous=store;store=next;
    try{if(store.facility.id)await session.changed();}
    catch(error){store=previous;ui.updateStore(previous,{refresh:false});throw error;}
    ui.updateStore(store);return store;
  }
  store=next;ui.updateStore(store,{refresh:reason!=='review-draft'});
  if(store.facility.id)await session.changed();
  return store;
}
async function changeUser(name){
  const answer=typeof name==='string'?name:await dialogs.name(userName);
  if(answer===null)return null;
  userName=answer.trim().slice(0,200);
  if(!isSample)try{if(userName)localStorage.setItem('behaviors-user',userName);else localStorage.removeItem('behaviors-user');}catch{}
  ui?.updateUserName(userName);
  return userName;
}
async function ensureUser(){
  if(userName)return userName;
  const answer=await changeUser();
  if(!answer)throw new DOMException('Canceled','AbortError');
  return answer;
}
const confirmOpen=title=>dialogs.confirm({title,message:'Unsaved changes in this tab will be lost.'});
async function openRemembered(){
  if(!rememberedFile)return;
  if(transaction||session.state.busy)throw new Error('Wait for the current file operation.');
  await ui.flushReviewDrafts();if(session.state.dirty&&!await confirmOpen('Open another file?'))return;
  const next=await rememberedFile.open();store=next;ui.updateStore(next,{resetDrafts:true});return next;
}
ui=mountApp({
  store,readOnly:false,status:{...session.state,sample:isSample},
  onChange:(next,reason)=>guarded(()=>commit(next,reason)),
  onEnsureUser:ensureUser,
  getUserName:()=>userName,
  onChangeUser:name=>guarded(()=>changeUser(name)),
  onOpenRemembered:()=>guarded(openRemembered),
  onRemember:enabled=>guarded(()=>session.setRemember(enabled)),
  onInspectReports:files=>guarded(async()=>{
    if(!session.canChange()||transaction||importController)throw new Error('This file is busy or read only.');
    if(isSample)throw new Error('Leave the sample to add your reports.');
    const reading=new AbortController();importController=reading;
    try{
      await ui.flushReviewDrafts();
      if(reading.signal.aborted)throw new DOMException('Import canceled','AbortError');
      transaction=true;ui.updateStatus({busy:true,message:'Reading reports'});
      const intake=await Reports.inspectReports(store,files,{signal:reading.signal,onProgress:message=>ui.updateStatus({message}),
        onIdentityReview:(rows,options)=>dialogs.identity(rows,options)});
      if(reading.signal.aborted)throw new DOMException('Import canceled','AbortError');
      return intake;
    }finally{
      transaction=false;
      if(importController===reading)importController=null;
      ui.updateStatus({...session.state,sample:isSample});
    }
  }),
  onImport:selection=>guarded(async()=>{
    if(!session.canChange()||transaction||importController)throw new Error('This file is busy or read only.');
    if(isSample)throw new Error('Leave the sample to add your reports.');
    const reading=new AbortController();importController=reading;let result=null,shouldSave=true;
    try{
      // A pending draft still needs to finish its legitimate save after Cancel.
      // Own the cancellation now, but do not block draft commits with transaction.
      await ui.flushReviewDrafts();
      if(reading.signal.aborted)throw new DOMException('Import canceled','AbortError');
      transaction=true;ui.updateStatus({busy:true,message:'Reading reports'});
      const options={signal:reading.signal,onProgress:message=>ui.updateStatus({message}),onResidentWarning:(warning,{signal})=>dialogs.residentWarning(warning,{signal})};
      result=Array.isArray(selection?.reports)?await Reports.importReportIntake(store,selection,options):null;
      const next=result?result.store:await importReports(store,selection,options);shouldSave=!result||result.added>0;
      if(reading.signal.aborted)throw new DOMException('Import canceled','AbortError');
      if(shouldSave){validateFile(next);store=next;ui.updateStore(store);}
    }finally{
      transaction=false;
      if(importController===reading)importController=null;
      // Parsing progress ends even when the import stops before saving.
      ui.updateStatus({...session.state,sample:isSample});
    }
    if(shouldSave)await session.changed();return result?{...result,store}:store;
  }),
  onCancelImport:()=>importController?.abort(),
  onSave:mode=>guarded(async()=>{if(isSample&&mode==='connect')throw new Error('Leave the sample to save a behaviors file.');if(mode==='upgrade-copy'){const next=await session.saveUpgradedCopy();if(next){store=next;ui.updateStore(next,{resetDrafts:true});}return next;}await ui.flushReviewDrafts();return session.save(mode);}),
  onOpenUpgradedCopy:()=>guarded(async()=>{const next=await session.openUpgradedCopy();if(next){store=next;ui.updateStore(next,{resetDrafts:true});}return next;}),
  onOpen:()=>guarded(async()=>{
    if(transaction)throw new Error('Wait for the current report import.');
    await ui.flushReviewDrafts();if(session.state.dirty&&!await confirmOpen('Open another file?'))return;
    const next=await session.open();if(next){store=next;ui.updateStore(store,{resetDrafts:true});}return next;
  }),
  onSample:()=>guarded(async()=>{
    await ui.flushReviewDrafts();
    if(session.state.dirty&&!await confirmOpen('Open the sample?'))return;
    await session.close();isSample=true;userName='Test User';store=createSample();store.sample=true;session=makeSession();
    ui.updateStore(store,{resetDrafts:true});ui.updateUserName(userName);ui.updateStatus({...session.state,sample:true});return store;
  }),
  onExitSample:()=>guarded(async()=>{
    await session.close();isSample=false;userName=storedUserName();store=createStore();session=makeSession();
    const url=new URL(location.href);url.searchParams.delete('sample');history.replaceState(null,'',url);
    ui.updateStore(store,{resetDrafts:true});ui.updateUserName(userName);ui.updateStatus({...session.state,sample:false});return store;
  })
});
window.addEventListener('beforeunload',event=>{if(!isSample&&(session.state.dirty||ui.hasPendingReviewDrafts())){event.preventDefault();event.returnValue='';}});
window.addEventListener('pagehide',()=>{importController?.abort();dialogs.destroy();session.close();workerCleanup();},{once:true});
if(!isSample)session.remembered().then(prior=>{
  rememberedFile=prior;
  if(prior){
    ui.updateStatus({rememberedName:prior.name});
    prior.permission?.().then(async permission=>{
      if(permission!=='granted'||store.facility.id||session.state.dirty||session.state.busy||transaction||isSample)return;
      transaction=true;
      try{const next=await prior.open({requestPermission:false});store=next;ui.updateStore(next,{resetDrafts:true});}finally{transaction=false;}
    }).catch(e=>ui.showNotice(e?.message===OPEN_VERSION_HELP?OPEN_VERSION_HELP:'The remembered file is unavailable. Use Open saved file.',{error:true,detail:e?.detail||''}));
  }
}).catch(()=>ui.showNotice('The remembered file is unavailable. Use Open saved file.'));
