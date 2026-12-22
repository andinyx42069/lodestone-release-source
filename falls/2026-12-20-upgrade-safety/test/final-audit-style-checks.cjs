'use strict';

// Reusable final-audit acceptance. No automatic execution or source writes.
const assert = require('node:assert/strict');

async function inspect(page) {
  return page.evaluate(() => {
    const selector = el => {
      if (!el) return '';
      if (el.id) return '#'+el.id;
      const name=el.tagName.toLowerCase(), classes=[...el.classList].slice(0,4).map(x=>'.'+x).join('');
      return name+classes+(el.parentElement?' < '+(el.parentElement.id?'#'+el.parentElement.id:el.parentElement.tagName.toLowerCase()):'');
    };
    const rendered = el => {
      if (!el || el.closest('.license-notes,#fms-license-notices')) return false;
      for (let at=el;at;at=at.parentElement) {
        const s=getComputedStyle(at);
        if (s.display==='none'||s.visibility==='hidden'||s.visibility==='collapse'||Number(s.opacity)===0||at.hidden) return false;
        if ((s.clipPath!=='none'||s.clip!=='auto') && at.getBoundingClientRect().width<=1.1) return false;
      }
      return [...el.getClientRects()].some(r=>r.width>0&&r.height>0);
    };
    const textFailures=[],textChecked=[];
    const walk=document.createTreeWalker(document.body,NodeFilter.SHOW_TEXT);
    for(let node=walk.nextNode();node;node=walk.nextNode()) {
      const text=node.textContent.trim(),el=node.parentElement;
      if(!text||!el||['STYLE','SCRIPT','NOSCRIPT','OPTION'].includes(el.tagName)||!rendered(el)) continue;
      const range=document.createRange();range.selectNodeContents(node);
      if(![...range.getClientRects()].some(r=>r.width>0&&r.height>0))continue;
      const style=getComputedStyle(el),size=parseFloat(style.fontSize);
      const row={selector:selector(el),text,fontSize:style.fontSize,fontFamily:style.fontFamily};
      textChecked.push(row);
      if(Number.isFinite(size)&&size<11-0.01)textFailures.push(row);
    }
    const normalColor=document.createElement('span');normalColor.style.color=getComputedStyle(document.body).getPropertyValue('--mut1').trim();
    const styles=el=>{const s=getComputedStyle(el);return {selector:selector(el),text:el.textContent.trim(),fontSize:s.fontSize,fontFamily:s.fontFamily,fontWeight:s.fontWeight,fontVariantNumeric:s.fontVariantNumeric,textTransform:s.textTransform,letterSpacing:s.letterSpacing,color:s.color,backgroundColor:s.backgroundColor};};
    const numbers=[...document.querySelectorAll('.disc-n,.flag-count .num,.fs-no,.resources-number')].map(styles);
    const headerSelectors='.flag-head th,.building-table th,.wf-list>thead>tr>th,.followup-columns>[data-followup-cell],.followup-columns>div,.bdrow.bdhead>div,.pat-table th,#fms-residents-pane .rescols>div,#qapi .qt th';
    const headers=[...document.querySelectorAll(headerSelectors)].filter(rendered).map(styles);
    const counts=[...document.querySelectorAll('#shiftchart .bdrow:not(.bdhead) .num,#bdbody .bdrow:not(.bdhead) .num')].filter(rendered).map(styles);
    const fills=[...document.querySelectorAll('.pat-table th,.fall-narrative')].filter(rendered).map(styles);
    const tabs=[...document.querySelectorAll('.fms-tabs a')].filter(rendered).map(el=>{const r=el.getBoundingClientRect(),s=getComputedStyle(el);return {text:el.textContent.trim(),top:r.top,left:r.left,right:r.right,fontSize:s.fontSize};});
    const key=[...document.querySelectorAll('.bdkey')].map(el=>({display:getComputedStyle(el).display,rendered:rendered(el)}));
    const since=[...document.querySelectorAll('tr[data-flag-row]')].filter(rendered).map(el=>({resident:el.querySelector('td')?.textContent.trim()||'',reviewed:el.querySelector('[data-col="reviewed"]')?.textContent.trim()||'',since:el.querySelector('[data-col="since"]')?.textContent.trim()||''}));
    const extraButtons=[...document.querySelectorAll('button,a')].filter(el=>rendered(el)&&!el.closest('.fms-tabs,.fms-side-nav')&&['← Overview','Incidents'].includes(el.textContent.trim())).map(el=>({selector:selector(el),text:el.textContent.trim()}));
    const groups=[...document.querySelectorAll('#fms-sources details.source-group')].map(el=>({open:el.open,title:el.querySelector('summary>span')?.textContent.trim()||'',chevron:el.querySelector('.source-group-chevron')?.textContent.trim()||'',rows:el.querySelectorAll('.source-row').length}));
    const sourceRows=[...document.querySelectorAll('#fms-sources .source-row')].map(el=>({index:Number(el.dataset.sourceIndex),insideDetails:!!el.closest('details.source-group')}));
    const instructionCopies=[...document.querySelectorAll('#fms-instruction-body .fdline')].filter(el=>el.textContent.includes('Incident Status:')).map(el=>el.textContent.trim());
    const permissionStyle=el=>{const s=getComputedStyle(el);return {text:el.textContent.trim(),before:getComputedStyle(el,'::before').content,markerContent:getComputedStyle(el,'::marker').content,display:s.display,listStyleType:s.listStyleType,webkitMarkerDisplay:getComputedStyle(el,'::-webkit-details-marker').display};};
    const permissionArrows=[...document.querySelectorAll('#fms-report-instructions .file-permission-help>summary')].map(permissionStyle);
    const securityPermissionArrows=[...document.querySelectorAll('#fms-security .file-permission-help>summary')].map(permissionStyle);
    const developmentBanners=[...document.querySelectorAll('#fms-private-build-banner')].map(el=>{const s=getComputedStyle(el),r=el.getBoundingClientRect();return {text:el.textContent.trim(),role:el.getAttribute('role'),label:el.getAttribute('aria-label'),height:r.height,visible:rendered(el),directBody:el.parentElement===document.body,outsideApplication:!el.closest('main,.lx-shell,.fms-page'),position:s.position};});
    return {bodyNumeric:getComputedStyle(document.body).fontVariantNumeric,textNodesChecked:textChecked.length,textFailures,numbers,headers,counts,fills,mut1:normalColor.style.color,tabs,key,since,extraButtons,
      groups,sourceRows,instructionCopies,permissionArrows,securityPermissionArrows,developmentBanners,patternResidents:[...document.querySelectorAll('.pattern-residents')].filter(rendered).map(el=>el.textContent.trim()),securityText:document.querySelector('#fms-security')?.textContent||'',
      height:document.documentElement.scrollHeight,width:innerWidth,scrollWidth:document.documentElement.scrollWidth};
  });
}

function prove(condition,label,diagnostics) {
  if(!condition){const error=new Error(label+'\n'+JSON.stringify(diagnostics,null,2));error.auditDiagnostics=diagnostics;throw error;}
}
function common(result,label) {
  prove(result.textNodesChecked>0,label+' has rendered text',result);
  prove(result.textFailures.length===0,label+' has no rendered text below 11px outside license texts',result.textFailures);
  prove(result.bodyNumeric.includes('lining-nums'),label+' body uses lining figures',{computed:result.bodyNumeric});
  prove(result.numbers.every(r=>r.fontVariantNumeric.includes('lining-nums')),label+' discrepancy/flag/step/video figures are lining',result.numbers.filter(r=>!r.fontVariantNumeric.includes('lining-nums')));
  for(const h of result.headers){
    prove(parseFloat(h.fontSize)===12.5&&h.fontWeight==='600'&&h.textTransform==='none'&&(h.letterSpacing==='normal'||parseFloat(h.letterSpacing)===0)&&h.color===result.mut1,
      label+' column headers use normal-case 12.5px/600 quiet ink',h);
  }
  for(const n of result.counts)prove(parseFloat(n.fontSize)===13&&/IBM Plex Sans/.test(n.fontFamily),label+' comparison counts use IBM Plex Sans 13px',n);
  for(const f of result.fills)prove(f.backgroundColor==='rgba(0, 0, 0, 0)'||f.backgroundColor==='transparent',label+' pattern/detail headers and incident narratives have no fill',f);
  for(const row of result.since)if(row.reviewed==='-')prove(row.since==='-',label+' no-review Falls since uses a dash',row);
  prove(!result.securityText.includes('tamper-proof proof'),label+' Security wording is corrected',result.securityText);
  prove(!result.patternResidents.some(text=>/\+\d+\s*\(1 each\)/.test(text)),label+' pattern resident summary uses plain others wording',result.patternResidents);
}

async function checkPage(page,view,{mobile=false}={}) {
  const result=await inspect(page);common(result,view);
  if(mobile){
    prove(result.tabs.length===4,view+' phone retains four top tabs',result.tabs);
    prove(result.tabs.every(t=>parseFloat(t.fontSize)===18)&&Math.max(...result.tabs.map(t=>t.top))-Math.min(...result.tabs.map(t=>t.top))<1,
      view+' four phone tabs use 18px and one line',result.tabs);
    prove(result.key.every(k=>k.display==='none'),view+' phone hides comparison bar keys',result.key);
  }
  if(['settings','resources'].includes(view))prove(result.extraButtons.length===0,view+' has no repeated Overview/Incidents button pair',result.extraButtons);
  if(view==='report-instructions'){
    prove(result.groups.length>0&&result.groups.every(g=>!g.open&&g.title&&g.chevron==='›'&&g.rows>0),'Sources groups are named native details, closed with right chevrons',result.groups);
    prove(result.sourceRows.every((r,i)=>r.insideDetails&&r.index===i),'All source rows retain their ordered indices inside folded groups',result.sourceRows);
    let applicationHeight=result.height,developmentBannerHeight=0;
    if(result.developmentBanners.length===0){
      prove(result.height<4000,'Folded Instructions page is under 4000px',{height:result.height,groups:result.groups});
    }else{
      prove(result.developmentBanners.length===1,'Only one development wrapper may be accounted for',result.developmentBanners);
      const banner=result.developmentBanners[0];
      prove(banner.role==='region'&&banner.label==='Development build'&&banner.text==='DEVELOPMENT BUILD · TEST MODE AVAILABLE · DO NOT DISTRIBUTE'&&banner.visible&&banner.directBody&&banner.outsideApplication&&['static','relative'].includes(banner.position)&&Number.isFinite(banner.height)&&banner.height>0&&banner.height<result.height,'Only the exact visible named development-only region outside the app in normal flow may be accounted for',banner);
      developmentBannerHeight=banner.height;applicationHeight=result.height-developmentBannerHeight;
      prove(applicationHeight<4000,'Folded Instructions application content is under 4000px with the development wrapper reported separately',{documentHeight:result.height,applicationHeight,developmentBannerHeight,banner,groups:result.groups});
    }
    result.instructionsApplicationHeight=applicationHeight;result.instructionsDevelopmentBannerHeight=developmentBannerHeight;
    prove(result.instructionCopies.length===2&&result.instructionCopies.every(t=>t==='Incident Status: check Closed and In Progress, not Struck Out'),'Both report instructions use the same complete Incident Status wording',result.instructionCopies);
    prove(result.permissionArrows.length>0&&result.permissionArrows.every(r=>r.before.includes('▶')&&(r.display!=='list-item'||r.listStyleType==='none'||r.webkitMarkerDisplay==='none')),'Instructions file-permission help has one custom disclosure arrow and no native marker',result.permissionArrows);
  }
  if(view==='security')prove(result.securityPermissionArrows.length>0&&result.securityPermissionArrows.every(r=>['none','normal','""','\'\''].includes(r.before)&&r.display==='list-item'&&r.listStyleType!=='none'&&r.webkitMarkerDisplay!=='none'),'Security file-permission help retains one native marker and no custom arrow',result.securityPermissionArrows);
  return {passed:true,view,mobile,textNodesChecked:result.textNodesChecked,liningTargets:result.numbers.length,columnHeaders:result.headers,comparisonCounts:result.counts,fillChecks:result.fills,
    tabs:mobile?result.tabs:[],sourceGroups:view==='report-instructions'?result.groups:[],instructionsHeight:view==='report-instructions'?result.height:null,instructionsApplicationHeight:view==='report-instructions'?result.instructionsApplicationHeight:null,instructionsDevelopmentBannerHeight:view==='report-instructions'?result.instructionsDevelopmentBannerHeight:null,
    permissionIndicators:view==='report-instructions'?result.permissionArrows:view==='security'?result.securityPermissionArrows:[]};
}

async function checkOpenState(page,state,{mobile=false}={}) {
  const result=await inspect(page);common(result,state);
  if(mobile)prove(result.key.every(k=>k.display==='none'),state+' phone hides bar keys',result.key);
  if(state==='pattern-open')
    prove(result.patternResidents.some(text=>/Test, Resident 14\s*\(2\)\s*·\s*4 others, 1 each/.test(text)),'The opened Evening-shift sample detail says Test, Resident 14 (2) · 4 others, 1 each',result.patternResidents);
  return {passed:true,state,mobile,textNodesChecked:result.textNodesChecked,liningTargets:result.numbers.length,columnHeaders:result.headers,comparisonCounts:result.counts,fillChecks:result.fills,patternResidents:result.patternResidents};
}

module.exports={checkPage,checkOpenState};
