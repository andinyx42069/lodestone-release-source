// SPDX-License-Identifier: AGPL-3.0-or-later
// One fixed portal keeps follow-up descriptions outside the scrolling table.
export function mountFollowUpPopovers(host){
 let active=null,destroyed=false;
 const viewport=()=>{const view=window.visualViewport,left=view?.offsetLeft??0,top=view?.offsetTop??0;return {left,top,right:left+(view?.width??window.innerWidth),bottom:top+(view?.height??window.innerHeight)};};
 function close(){
  if(!active)return;
  const prior=active;active=null;
  if(prior.hint.isConnected){prior.hint.appendChild(prior.tip);prior.tip.removeAttribute('style');}
  prior.layer.remove();
 }
 function place(){
  if(!active||!active.hint.isConnected)return close();
  const {hint,tip,area}=active,view=viewport(),line=hint.getBoundingClientRect(),table=area?.getBoundingClientRect();
  const left=Math.max(view.left+8,table?.left??view.left),right=Math.min(view.right-8,table?.right??view.right);
  if(right<=left||line.bottom<=view.top||line.top>=view.bottom)return close();
  tip.style.width=`${Math.min(330,right-left)}px`;tip.style.maxWidth=`${right-left}px`;tip.style.maxHeight='none';
  const height=tip.getBoundingClientRect().height,below=Math.max(0,view.bottom-8-line.bottom-7),above=Math.max(0,line.top-7-view.top-8);
  const upward=height>below&&above>below,available=upward?above:below;
  tip.style.maxHeight=`${available}px`;
  const rect=tip.getBoundingClientRect();
  tip.style.left=`${Math.max(left,Math.min(line.left,right-rect.width))}px`;
  const top=upward?line.top-rect.height-7:line.bottom+7;
  tip.style.top=`${Math.max(view.top+8,Math.min(top,view.bottom-8-rect.height))}px`;
 }
 function open(hint,event){
  if(active?.hint===hint){if(event.type==='focusin')active.mode='keyboard';return;}
  close();
  const cell=hint.closest('.follow-up-cell'),tip=hint.querySelector(':scope > .hint-text');
  if(!cell||!tip)return;
  const layer=document.createElement('div');layer.className='follow-up-popup-layer';
  const landmark=hint.closest('main,[role="main"]')??host;
  layer.appendChild(tip);landmark.appendChild(layer);
  tip.style.position='fixed';tip.style.overflowY='auto';
  active={hint,tip,layer,cell,area:hint.closest('.table-scroll'),mode:event.type==='pointerover'?'pointer':'keyboard',x:event.clientX,y:event.clientY};
  place();
  requestAnimationFrame(()=>{if(!destroyed&&active?.tip===tip)place();});
 }
 function handle(event){
  const hint=event.target.closest?.('.follow-up-hint');
  if(event.type==='pointerover'&&active?.mode==='pointer'&&event.clientX===active.x&&event.clientY===active.y)return true;
  if(hint&&host.contains(hint)){open(hint,event);return true;}
  if(event.type==='focusin'&&active&&!active.tip.contains(event.target))close();
  return false;
 }
 function pointerMove(event){
  if(active?.mode!=='pointer')return;
  if(event.clientX===active.x&&event.clientY===active.y)return;
  active.x=event.clientX;active.y=event.clientY;
  if(active.cell.contains(event.target)||active.tip.contains(event.target))return;
  const line=active.hint.getBoundingClientRect(),tip=active.tip.getBoundingClientRect();
  const gap=tip.top>=line.bottom?[line.bottom,tip.top]:[tip.bottom,line.top];
  const bridge=event.clientY>=gap[0]&&event.clientY<=gap[1]&&event.clientX>=Math.min(line.left,tip.left)&&event.clientX<=Math.max(line.right,tip.right);
  if(!bridge)close();
 }
 function keyDown(event){if(event.key==='Escape'&&active){event.preventDefault();close();}}
 function scrolled(event){const target=event?.target;if(active&&typeof target?.nodeType==='number'&&active.tip.contains(target))return;if(active?.mode==='keyboard'&&document.activeElement===active.hint){place();return;}close();}
 window.addEventListener('pointermove',pointerMove);
 window.addEventListener('keydown',keyDown);
 window.addEventListener('scroll',scrolled,true);
 window.addEventListener('resize',close);
 window.visualViewport?.addEventListener?.('scroll',scrolled);
 window.visualViewport?.addEventListener?.('resize',close);
 host.addEventListener('scroll',scrolled,true);
 return {handle,close,destroy(){destroyed=true;close();window.removeEventListener('pointermove',pointerMove);window.removeEventListener('keydown',keyDown);window.removeEventListener('scroll',scrolled,true);window.removeEventListener('resize',close);window.visualViewport?.removeEventListener?.('scroll',scrolled);window.visualViewport?.removeEventListener?.('resize',close);host.removeEventListener('scroll',scrolled,true);}};
}
