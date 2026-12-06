(function (root, factory) {
  'use strict';
  const api = factory(root);
  if (typeof module === 'object' && module.exports) module.exports = api;
  else root.AdmissionInfoPages = api;
})(typeof window !== 'undefined' ? window : globalThis, function (root) {
  'use strict';

  // Markup and class names follow the verified active Falls_Master.html,
  // SHA256 21b5d334868ad5a83a7981b3d9ec5c724665d6fcef242b39b4680aaac1a7a011.
  // Only static instructions, source citations and resident-free disclosures
  // enter these views. The application retains its loaded record state.
  const sourceRows = Object.freeze([
    Object.freeze({line:'ZIP suggestions',lead:'Counties for a previous ZIP, with residential-address shares. City and state can suggest counties for you to confirm.',basis:'HUD data',cite:'HUD-USPS ZIP-County crosswalk, Q2 2026',url:'https://www.huduser.gov/portal/datasets/usps_crosswalk.html'}),
    Object.freeze({line:'Connecticut',lead:'Planning regions in place of the former counties.',basis:'Census data',cite:'Census ACS26 county-equivalent table, January 1, 2026',url:'https://tigerweb.geo.census.gov/tigerwebmain/Files/acs26/tigerweb_acs26_county_ct.html'}),
    Object.freeze({line:'Census match',lead:'One county when the returned address matches agree, only when you choose a lookup.',basis:'Census service',cite:'U.S. Census Bureau Geocoder',url:'https://geocoding.geo.census.gov/geocoder/'})
  ]);
  const steps = Object.freeze([
    Object.freeze({title:'Open the report',line:'PointClickCare > Reports > Admission Record Report'}),
    Object.freeze({title:'Residents',line:'Filter the report to include the relevant residents'}),
    Object.freeze({title:'Save it as a PDF',line:'Then click Choose PDFs and pick it'})
  ]);
  function node(tag, attrs, text) {
    if (!root.document) throw Error('Information pages require a document.');
    const el = root.document.createElement(tag);
    Object.entries(attrs || {}).forEach(([key,value]) => el.setAttribute(key,String(value)));
    if (text !== undefined) el.textContent = text;
    return el;
  }
  function append(parent, ...children) {children.filter(Boolean).forEach(child => parent.appendChild(child));return parent;}
  function external(url, text) {return node('a',{href:url,target:'_blank',rel:'noopener noreferrer'},text);}
  function section(id, title) {
    const page = node('section',{id,class:'fms-page','aria-labelledby':id+'-title'});
    append(page,node('h2',{id:id+'-title',tabindex:'-1'},title));return page;
  }

  function instructions(options) {
    const page = section('fms-report-instructions','Report instructions');
    append(page,node('p',{},'Run the Admission Record Report in PointClickCare, filter it to include the relevant residents, save it as a PDF and choose it here.'));
    const body = node('div',{id:'fms-instruction-body',class:'fdsteps'});
    steps.forEach((step,index) => {
      const card = node('div',{class:'fdm',style:'max-width:100%;margin-bottom:8px;'}),head = node('div',{class:'fdt'});
      append(head,node('span',{class:'stepno'},index+1),root.document.createTextNode(step.title));
      append(body,append(card,head,node('div',{class:'fdline'},step.line)));
    });
    const sources = node('div',{id:'fms-sources'}),date = options.sourcesUpdatedLabel || options.securityInfo && options.securityInfo.countySourceDateLabel || 'Nov 23, 2026';
    append(sources,node('h2',{tabindex:'-1'},'Sources'),node('p',{class:'sub'},'What the county suggestions are based on. Updated '+date+'.'));
    const group = node('section',{class:'source-group','data-source-group':'Counties'});append(group,node('h3',{},'Counties'));
    sourceRows.forEach((source,index) => {
      const row = node('div',{class:'source-row','data-source-index':index}),content = node('div',{class:'source-content'}),block = node('div',{class:'source-block'}),cite = node('div',{class:'source-cite'});
      append(cite,external(source.url,source.cite));append(block,node('div',{class:'source-basis'},source.basis),cite);
      append(content,node('div',{class:'source-lead'},source.lead),block);append(row,node('div',{class:'source-line'},source.line),content);append(group,row);
    });
    append(sources,group);append(page,body,sources);return page;
  }

  function positionTooltip(answer) {
    if (!answer || !answer.isConnected) return;
    const tip = answer.querySelector('.fms-hover-text');
    if (!tip || root.getComputedStyle(tip).display === 'none') return;
    if (root.innerWidth <= 767) {
      Object.assign(tip.style,{position:'fixed',left:'12px',right:'12px',top:'auto',bottom:'12px',width:'auto',maxWidth:'none'});
      return;
    }
    Object.assign(tip.style,{position:'fixed',right:'auto',bottom:'auto',left:'0px',top:'0px',width:'',maxWidth:''});
    const r = answer.getBoundingClientRect(), t = tip.getBoundingClientRect(),width = root.innerWidth,height = root.innerHeight;
    const left = Math.max(12,Math.min(r.right-t.width,width-t.width-12));
    let top = r.bottom+6;
    if (top+t.height > height-12) top = r.top-t.height-6;
    top = Math.max(12,Math.min(top,height-t.height-12));
    tip.style.left = Math.round(left)+'px';tip.style.top = Math.round(top)+'px';
  }
  function bindTooltip(answer) {
    const position = () => {const tip=answer.querySelector('.fms-hover-text');if(tip)tip.style.display='';positionTooltip(answer);};
    answer.addEventListener('mouseenter',position);
    answer.addEventListener('focus',position);
    answer.addEventListener('focusin',position);
    answer.addEventListener('keydown',event => {
      if(event.key==='Escape') {answer.blur();const tip=answer.querySelector('.fms-hover-text');if(tip)tip.style.display='none';}
    });
    answer.addEventListener('mouseleave',()=>{const tip=answer.querySelector('.fms-hover-text');if(tip)tip.style.display='';});
    answer.addEventListener('focusout',()=>{const tip=answer.querySelector('.fms-hover-text');if(tip)tip.style.display='';});
  }
  function security(options) {
    const info = options.securityInfo;
    if (!info || !Array.isArray(info.rows)) throw Error('Supply the shared Security information.');
    const page = node('section',{id:'fms-security',class:'fms-page','aria-labelledby':'fms-security-title'}),head = node('div',{class:'security-page-head'}),print = node('button',{type:'button',class:'text-link','data-security-print':''},'Print for IT');
    if (typeof options.onPrint === 'function') print.addEventListener('click',options.onPrint);
    append(head,node('h2',{id:'fms-security-title',tabindex:'-1'},'Security'),print);
    const body = node('div',{id:'fms-security-body'}),mid = node('div',{class:'lx-mid'}),rows = node('dl',{class:'lx-sec'});
    info.rows.forEach((row,index) => {
      const container = node('div',{'data-security-id':row.id}),answer = node('span',{class:'fms-hover-help security-answer',tabindex:'0','aria-describedby':'security-detail-'+index},row.answer),tip = node('span',{class:'fms-hover-text',role:'tooltip',id:'security-detail-'+index},row.detail);
      append(answer,tip);bindTooltip(answer);append(container,node('dt',{},row.question),append(node('dd'),answer));append(rows,container);
    });
    append(mid,rows);append(body,mid);append(page,head,body);return page;
  }

  function about(options) {
    const page = section('fms-about','About this tool');
    [
      'Resident Directory reads the Admission Record PDFs you export from PointClickCare and puts residents’ previous addresses and contacts into one list you can filter by county.',
      'Download a workbook to keep the list. Check it against PCC. PCC remains the record; this app does not write to it.',
      'The list is not saved. Closing or refreshing the tab starts over.',
      'Reports are read in your browser and are not uploaded. Look up with Census sends previous addresses to the U.S. Census Bureau, only when you click it. Downloaded workbooks are stored wherever you choose; if that location syncs to OneDrive or another service, they may be uploaded there. Keep them where your organization approves.'
    ].forEach(text=>append(page,node('p',{},text)));
    const details = node('details',{id:'fms-license-notices'}),notes = node('div',{class:'license-notes'});
    append(details,node('summary',{},'Licenses and source (included in this file)'));
    append(notes,node('p',{},'Resident Directory is free software under the GNU Affero General Public License, version 3 or any later version (AGPL-3.0-or-later). It comes without warranty. You may use, study, share and change it under that license. Third-party components keep their own licenses.'));
    const source = node('p');append(source,root.document.createTextNode('The source for this version is '),external(options.sourceUrl || 'https://github.com/andinyx42069/lodestone-release-source/tree/main/resident-directory/'+encodeURIComponent(options.version || '2.6.7')+'/','on GitHub'),root.document.createTextNode('.'));append(notes,source);
    append(notes,node('p',{},'Lodestone names and logos remain trademarks; the software license does not grant trademark rights.'));
    const template = options.licenseTemplate || root.document.getElementById('resident-license-notices');
    if (!template || !template.content) throw Error('Supply the embedded license notice template.');
    append(notes,template.content.cloneNode(true));append(details,notes);append(page,details);
    append(page,append(node('p'),node('a',{href:'mailto:andi.nyx@lodestoneclinicalsystems.com?subject=Resident%20Directory'},'Questions or problems?')));
    return page;
  }
  const resourceVideos = Object.freeze([
    Object.freeze({number:'01',title:'Getting Started',length:'1:16',stem:'resident-directory-getting-started'}),
    Object.freeze({number:'02',title:'Contacts and Emails',length:'0:51',stem:'resident-directory-contacts'}),
    Object.freeze({number:'03',title:'Reporting',length:'1:16',stem:'resident-directory-reporting'})
  ]);
  const resourceVersions = Object.freeze({
    "resident-directory-getting-started.mp4": "023604eed706",
    "resident-directory-getting-started.vtt": "2509a0b9c9cb",
    "resident-directory-contacts.mp4": "11bb628ce13f",
    "resident-directory-contacts.vtt": "5fead81889dd",
    "resident-directory-reporting.mp4": "1b9639ec3439",
    "resident-directory-reporting.vtt": "f0246041619e"
  });
  function resourceUrl(filename) {
    const version=resourceVersions[filename];return '/resources/'+filename+(version?'?v='+version:'');
  }
  // Add a document file in resources/ and one {title,type,size,filename} entry.
  const resourceDocuments = Object.freeze([]);
  function stopResources(container) {
    const page = container && container.querySelector('#fms-resources');
    if (!page) return;
    const video = page.querySelector('video');
    if (video) {video.pause();video.removeAttribute('src');video.load();}
  }
  function resources() {
    const page = section('fms-resources','Resources');
    const player = node('section',{class:'set-card resources-player','data-resources-player':'','aria-labelledby':'fms-resources-player-title',hidden:''});
    append(page,player);
    function play(item) {
      const old = player.querySelector('video');
      if (old) {old.pause();old.removeAttribute('src');old.load();}
      player.replaceChildren();
      page.querySelectorAll('[data-resources-video][aria-current]').forEach(link=>link.removeAttribute('aria-current'));
      const video = node('video',{controls:'',playsinline:'',preload:'metadata','aria-label':item.title,src:resourceUrl(item.stem+'.mp4')});
      append(video,node('track',{kind:'captions',srclang:'en',label:'English',src:resourceUrl(item.stem+'.vtt'),default:''}));
      const meta = node('div',{class:'resources-player-meta'});
      append(meta,node('h3',{id:'fms-resources-player-title'},item.title),node('span',{class:'resources-length'},item.length));
      append(player,video,meta);player.hidden=false;
      page.querySelector('[data-resources-video="'+item.stem+'"]').setAttribute('aria-current','true');
      video.muted=false;
      const playing=video.play();if(playing&&typeof playing.catch==='function')playing.catch(function(){});
    }
    function card(title,count,kind) {
      const fold=node('details',{class:'set-card resources-fold',['data-resources-'+kind]:'',open:''}),summary=node('summary');
      append(summary,node('span',{class:'resources-card-title'},title),node('span',{class:'resources-count',['data-resources-'+kind.slice(0,-1)+'-count']:''},count));
      append(fold,summary);return fold;
    }
    const videos=card('Videos',resourceVideos.length,'videos'),list=node('div',{'data-resources-video-list':''});
    resourceVideos.forEach(item=>{
      const row=node('div',{class:'resources-row'}),link=node('a',{href:resourceUrl(item.stem+'.mp4'),'data-resources-video':item.stem},item.title);
      link.addEventListener('click',event=>{event.preventDefault();play(item);});
      append(row,node('span',{class:'resources-number'},item.number),link,node('span',{class:'resources-length'},item.length));append(list,row);
    });
    append(videos,list);append(page,videos);
    const documents=card('Documents',resourceDocuments.length,'documents'),documentList=node('div',{'data-resources-document-list':''});
    documents.hidden=!resourceDocuments.length;
    resourceDocuments.forEach(item=>{
      const row=node('div',{class:'resources-document','data-resources-document':''});
      append(row,node('span',{class:'resources-document-title'},item.title),node('span',{class:'resources-document-type'},item.type+' · '+item.size),node('a',{class:'btn secondary',href:'/resources/'+item.filename,download:''},'Download'));append(documentList,row);
    });
    append(documents,documentList);append(page,documents);return page;
  }

  function render(page, options) {
    options = options || {};
    if (page === 'report-instructions') return instructions(options);
    if (page === 'resources') return resources(options);
    if (page === 'security') return security(options);
    if (page === 'about') return about(options);
    throw Error('Unknown information page.');
  }
  if (root.document && typeof root.addEventListener === 'function') {
    const reflow = () => root.document.querySelectorAll('.security-answer:hover,.security-answer:focus,.security-answer:focus-within').forEach(positionTooltip);
    root.addEventListener('resize',reflow,{passive:true});
    root.addEventListener('scroll',reflow,{passive:true,capture:true});
  }
  return Object.freeze({render,sourceRows,steps,resourceVideos,resourceDocuments,stopResources});
});
