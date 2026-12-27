// SPDX-License-Identifier: AGPL-3.0-or-later
// These dialogs live outside the app render root so a status refresh cannot
// remove an unanswered question or its focus.
export function createAppDialogs({document=globalThis.document}={}) {
  const host=document.createElement('div');host.id='app-dialogs';document.body.append(host);
  let active=null,destroyed=false;
  const canceled=()=>new DOMException('Canceled','AbortError');
  function ask({kind,title,paragraphs=[],value='',acceptLabel,signal,rows}) {
    if(destroyed||signal?.aborted)return Promise.reject(canceled());
    if(active)return Promise.reject(new Error('Finish the open dialog first.'));
    return new Promise((resolve,reject)=>{
      const previousFocus=document.activeElement,dialog=document.createElement('dialog'),form=document.createElement('form');
      dialog.dataset.appDialog=kind;dialog.setAttribute('aria-labelledby','app-dialog-title');
      const heading=document.createElement('h2');heading.id='app-dialog-title';heading.textContent=title;form.append(heading);
      for(const text of paragraphs){const p=document.createElement('p');p.textContent=text;form.append(p);}
      let input=null;
      if(kind==='name'){
        const label=document.createElement('label'),caption=document.createElement('span');label.className='field';caption.textContent='Your name';
        input=document.createElement('input');input.id='app-user-name';input.type='text';input.value=value;input.maxLength=200;input.required=true;input.autocomplete='name';
        label.append(caption,input);form.append(label);
      }
      const actions=document.createElement('div');actions.className='dialog-actions';
      const cancel=document.createElement('button');cancel.type='button';cancel.className='btn secondary';cancel.textContent='Cancel';
      const accept=document.createElement('button');accept.type='submit';accept.className='btn';accept.textContent=acceptLabel;
      const selected=[];
      if(kind==='identity'){
        const list=document.createElement('div');list.className='identity-list';
        for(const {pcc,names,building} of rows){
          const label=document.createElement('label'),box=document.createElement('input'),info=document.createElement('span');
          box.type='checkbox';selected.push(box);
          const id=document.createElement('b');id.textContent=building+' · ID '+pcc;info.append(id);
          for(const name of names){const line=document.createElement('span');line.textContent=name;info.append(line);}
          label.append(box,info);list.append(label);
        }
        form.append(list);
        const separate=document.createElement('button');separate.type='button';separate.className='btn secondary';
        separate.dataset.action='identity-no';separate.textContent=rows.length===1?'Keep separate':'Keep all separate';
        accept.dataset.action='identity-yes';accept.disabled=true;
        list.addEventListener('change',()=>{accept.disabled=!selected.some(box=>box.checked);separate.disabled=!accept.disabled;});
        separate.addEventListener('click',()=>finish([]));actions.append(separate);
      }
      actions.append(cancel,accept);form.append(actions);dialog.append(form);host.append(dialog);
      let settled=false;
      const finish=(result,error)=>{
        if(settled)return;settled=true;active=null;
        signal?.removeEventListener('abort',abort);
        if(dialog.open)dialog.close();dialog.remove();
        if(previousFocus?.isConnected)previousFocus.focus();
        if(error)reject(error);else resolve(result);
      };
      const abort=()=>finish(null,canceled());
      active={cancel:abort};
      cancel.addEventListener('click',()=>finish(kind==='name'?null:false));
      dialog.addEventListener('cancel',event=>{event.preventDefault();finish(kind==='name'?null:false);});
      dialog.addEventListener('close',()=>finish(kind==='name'?null:false));
      form.addEventListener('submit',event=>{
        event.preventDefault();
        if(kind==='identity'){
          const indices=selected.flatMap((box,i)=>box.checked?[i]:[]);
          if(indices.length)finish(indices);
          return;
        }
        const name=input?.value.trim().slice(0,200);
        if(input&&!name){input.focus();return;}
        finish(input?name:true);
      });
      signal?.addEventListener('abort',abort,{once:true});
      try{dialog.showModal();if(input){input.focus();input.select();}else cancel.focus();}catch(error){finish(null,error);}
    });
  }
  return {
    name:(value='',options={})=>ask({kind:'name',title:'Your name',value,acceptLabel:'Save',...options}),
    confirm:({title,message,acceptLabel='Open',signal})=>ask({kind:'confirm',title,paragraphs:[message],acceptLabel,signal}),
    residentWarning:(warning,{signal}={})=>ask({kind:'resident-warning',title:'Fewer residents than usual',paragraphs:[warning.message,'Run it for all residents, or add it anyway.'],acceptLabel:'Add anyway',signal}),
    identity:(rows,{signal}={})=>ask({kind:'identity',title:'Same resident?',paragraphs:[
      'These names share a PCC ID. Select only the matches you verified in PCC.',
      'For unchecked IDs, rows with a different name will be skipped. Saved records and follow-up stay in place.'
    ],rows,acceptLabel:'Confirm selected',signal}),
    destroy(){destroyed=true;active?.cancel();host.remove();}
  };
}
