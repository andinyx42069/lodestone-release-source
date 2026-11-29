"""Development-only historical practice, applied to the single application master.
Never saves practice actions/dates or includes these controls in the customer build.
"""
import re, hashlib, base64

def rep(old,new,count=1):
 global s
 got=s.count(old)
 if got != count: raise ValueError(f'Expected {count} got {got} for {old[:110]}')
 s=s.replace(old,new)

rep('<div class="set-dim"><section id="fms-building-tasks">',
'<div id="fms-historical-test"></div><div class="set-dim"><section id="fms-building-tasks">',
1)
rep("if(FMS.page==='settings'){btRenderSettings();fmsMonitoringSettings();setSwitches();}",
"if(FMS.page==='settings'){btRenderSettings();fmsMonitoringSettings();fmsHistoricalTestSettings();setSwitches();}fmsTestBanner();",
1)
rep('  function fmsMonitoringSettings(){',
r'''  function fmsHistoricalTestSettings(){
    if(FMS_SAMPLE)return;
    var host=document.getElementById('fms-historical-test');if(!host)return;
    var dates=historicalPreviewDates(),live=isHistoricalPreview();
    host.innerHTML='<form id="fms-test-form" class="set-row fms-test-settings"><span class="set-lab"><span class="set-hov" title="Test repeat fallers, patterns and follow-up at a chosen date. Changes stay in a temporary practice copy and are discarded when you exit or reload. Customers never see this.">Test as of</span><span class="fms-dev-only">Development only</span></span><span class="set-val"><input id="fms-test-asof" type="date" required aria-label="Date" value="'+dates.asOf+'"></span><span class="set-acts">'+(live?'<button type="button" class="btn ghost sm" data-fms-test-reset>Exit test mode</button>':'')+'<button type="submit" class="btn ghost">Start test</button></span></form>';
  }
  function fmsTestBanner(){var banner=document.getElementById('fms-test-banner');if(!banner)return;
    var on=isHistoricalPreview();banner.classList.toggle('hidden',!on);document.body.dataset.fmsTest=on?'true':'false';fmsPracticeUi();
    if(on)banner.innerHTML='<div><strong>Test mode: temporary practice copy</strong><span>As of '+esc(new Date(monitorNow()).toLocaleDateString('en-US',{month:'long',day:'numeric',year:'numeric'}))+'</span></div><button class="btn ghost" type="button" data-fms-test-reset>Exit test mode</button>';
  }
  document.addEventListener('submit',function(e){
    if(!e.target.matches('#fms-test-form'))return;e.preventDefault();var as=e.target.querySelector('#fms-test-asof'),begin=e.target.querySelector('#fms-test-start');
    if(!as||!as.value)return;showHistoricalPreview(as.value,begin&&begin.value||isoLocalDate(dayFromInput(as.value,true)-D30));
  });
  document.addEventListener('click',function(e){
    var b=e.target.closest('[data-fms-test-latest],[data-fms-test-reset]');if(!b)return;e.preventDefault();
    if(b.matches('[data-fms-test-reset]')){var record=b.closest('[data-record-id]'),recordId=record&&record.dataset.recordId;stopHistoricalPreview();if(recordId)fmsNavigate('incident-log',null,recordId);return;}
    var form=b.closest('form'),as=form&&form.querySelector('#fms-test-asof');if(!as)return;
    as.value=recentImportedDay();var st=form.querySelector('#fms-test-start');if(st)st.value=isoLocalDate(dayFromInput(as.value,true)-D30);
  });
  document.addEventListener('change',function(e){if(e.target.id!=='fms-test-asof')return;
    var st=document.getElementById('fms-test-start');if(st&&e.target.value)st.value=isoLocalDate(dayFromInput(e.target.value,true)-D30);
  });
  function fmsMonitoringSettings(){''',
1)
rep('</head>',
r'''
<style id="fms-historical-test-styles">
#fms-private-build-banner{margin-left:90px}
body[data-fms-sample=true] #fms-historical-test{display:none!important}
@media(max-width:600px){#fms-private-build-banner{margin-left:0}}
.fms-dev-only{display:block;margin-top:2px;font:500 10.5px 'IBM Plex Sans',sans-serif;letter-spacing:.1em;text-transform:uppercase;color:#7b847f}.fms-test-settings .fms-test-controls{display:flex;gap:10px;align-items:center}
.fms-test-head{display:flex;gap:18px;align-items:flex-start;justify-content:space-between}
.fms-test-head h4{font:600 23px/1.2 'Cormorant Garamond',Georgia,serif;color:#17201d;margin:0}
.fms-test-head p,.fms-test-caption{font-size:12.5px;line-height:1.45;color:#4b605a;margin:5px 0 0}
.fms-test-controls{display:flex;align-items:end;flex-wrap:wrap;gap:8px 12px;margin:12px 0}
.fms-test-controls label,.fms-test-more label{font-size:12.5px;font-weight:600;color:#1d443b}
.fms-test-controls input,.fms-test-more input{display:block;border:1px solid #9aada9;padding:7px 10px;min-height:37px;background:#fff;color:#17201d;font:400 13px 'IBM Plex Sans',sans-serif}
.fms-test-controls button{min-height:37px}
.fms-test-more{border-top:1px solid #e1e8e7;padding-top:9px;color:#245f52}
.fms-test-more summary{cursor:pointer;font-size:12.5px;text-decoration:underline;text-underline-offset:2px;font-weight:600}
.fms-test-more label{display:block;margin-top:8px;max-width:270px}
.fms-test-more p{font-size:12px;color:#566862;margin:5px 0 0}
.fms-test-chip{white-space:nowrap;font-size:11px;letter-spacing:.06em;font-weight:700;border:1px solid #9eb5be;color:#245464;padding:5px 8px}
#fms-test-banner{display:flex;align-items:center;justify-content:space-between;gap:15px;border:0;border-bottom:1px solid #c9d3d1;background:none;padding:9px 0;margin:12px 0 0;font:13px 'IBM Plex Sans',Arial,sans-serif;color:#3e4844}
#fms-test-banner.hidden{display:none!important}
#fms-test-banner>div{display:flex;align-items:baseline;gap:14px}
#fms-test-banner strong{font-weight:600;color:#17201d}
#fms-test-banner span{color:#3e4844;font-size:13px}
#fms-test-banner .btn{white-space:nowrap;padding:5px 12px;font-size:12.5px}
@media(max-width:850px){#fms-test-banner{align-items:stretch;flex-direction:column}.fms-test-head{flex-wrap:wrap}}
@media print{#fms-test-banner,.fms-test-settings{display:none!important}body[data-fms-test=true] #fms-test-banner{display:block!important}body[data-fms-test=true]:before{content:"PRACTICE ONLY: test changes are not saved";display:block;font-weight:bold}}
</style>
</head>''',
1)
rep('<div id="fms-content"><div id="fms-page-save" class="hidden"></div><div id="fms-notices"',
'<div id="fms-content"><div id="fms-test-banner" class="hidden" role="status"></div><div id="fms-page-save" class="hidden"></div><div id="fms-notices"',
1)
rep('  if(window.top!==window.self||window.opener||!window.isSecureContext){',
r'''  var FMS_NATIVE_DATE=window.Date;
  function FmsPracticeDate(){var args=Array.prototype.slice.call(arguments);if(!new.target)return new FMS_NATIVE_DATE(monitorNow()).toString();return args.length?Reflect.construct(FMS_NATIVE_DATE,args):new FMS_NATIVE_DATE(monitorNow());}
  FmsPracticeDate.prototype=FMS_NATIVE_DATE.prototype;FmsPracticeDate.parse=FMS_NATIVE_DATE.parse;FmsPracticeDate.UTC=FMS_NATIVE_DATE.UTC;FmsPracticeDate.now=function(){return monitorNow();};
  var Date=FmsPracticeDate;
  if(window.top!==window.self||window.opener||!window.isSecureContext){''',1)
rep('  var D7 = 7 * 86400000, D30 = 30 * 86400000, D90 = 90 * 86400000;',
r'''  var D7 = 7 * 86400000, D30 = 30 * 86400000, D90 = 90 * 86400000;
  /* Development practice uses a detached memory copy. No test dates or task actions reach the saved file. */
  var FMS_HISTORICAL_PREVIEW={asOf:null,start:null,real:null,changes:0};
  function monitorNow(){return !FMS_HISTORICAL_PREVIEW||FMS_HISTORICAL_PREVIEW.asOf===null?FMS_NATIVE_DATE.now():FMS_HISTORICAL_PREVIEW.asOf;}
  function isHistoricalPreview(){return !!FMS_HISTORICAL_PREVIEW&&FMS_HISTORICAL_PREVIEW.asOf!==null;}
  function isoLocalDate(t){var d=new Date(t);return [d.getFullYear(),String(d.getMonth()+1).padStart(2,'0'),String(d.getDate()).padStart(2,'0')].join('-');}
  function dayFromInput(x,end){if(!/^\d{4}-\d{2}-\d{2}$/.test(x||''))return NaN;var p=x.split('-').map(Number),d=new Date(p[0],p[1]-1,p[2],end?23:0,end?59:0,end?59:0,end?999:0);return d.getFullYear()===p[0]&&d.getMonth()===p[1]-1&&d.getDate()===p[2]?d.getTime():NaN;}
  function recentImportedDay(){var all=(store&&store.falls||[]).filter(function(f){return f.typeCode&&!f.voided&&f.dateTime;});var max=all.reduce(function(n,f){var t=Date.parse(f.dateTime);return Number.isFinite(t)&&t>n?t:n;},0);return isoLocalDate(max||Date.now());}
  function historicalPreviewDates(){return {asOf:isoLocalDate(isHistoricalPreview()?monitorNow():dayFromInput(recentImportedDay(),true)),start:isoLocalDate(isHistoricalPreview()?FMS_HISTORICAL_PREVIEW.start:dayFromInput(recentImportedDay(),true)-D30)};}
  function practiceBlocked(){notice('amber','Test mode','Exit Test mode to open, save or export files, switch buildings or change building settings.',true);}
  function fmsPracticeUi(){
    var active=isHistoricalPreview();
    if(!active){var warning=document.getElementById('unsavednotice');if(warning)warning.classList.add('hidden');document.querySelectorAll('[data-fms-practice-disabled]').forEach(function(el){el.disabled=el.dataset.fmsPracticeDisabled==='true';delete el.dataset.fmsPracticeDisabled;});return;}
    document.querySelectorAll('#fms-settings input,#fms-settings select,#fms-settings textarea,#fms-settings button,#datafile button,#bselect,#fileinput,[data-fms-import],#boardxlsx,#boardpdf,#dljson').forEach(function(el){
      if(el.closest('#fms-test-form')||el.matches('[data-fms-page],[data-fms-test-reset]'))return;
      if(!el.hasAttribute('data-fms-practice-disabled'))el.dataset.fmsPracticeDisabled=String(!!el.disabled);el.disabled=true;
    });
    var status=document.getElementById('fms-file-status'),detail=document.getElementById('dftext');
    if(status){status.textContent='Practice only';status.title='The original saved file is disconnected during this test. Test changes will be discarded.';}
    if(detail){detail.textContent='Practice copy. Changes are not saved.';detail.className='';}
    var warning=document.getElementById('unsavednotice');if(warning){warning.classList.toggle('hidden',!hasUnsavedChanges());if(hasUnsavedChanges())warning.textContent='Your original work has unsaved changes. Exit Test mode to save it.';}
  }
  document.addEventListener('click',function(e){if(!isHistoricalPreview())return;var t=e.target.closest('button,a');if(!t)return;
    var settings=t.closest('#fms-settings')&&!t.closest('#fms-test-form')&&!t.matches('[data-fms-page],[data-fms-test-reset]');
    if(settings||t.closest('#datafile')||t.matches('[data-fms-import],#boardxlsx,#boardpdf,#dljson')){e.preventDefault();e.stopImmediatePropagation();practiceBlocked();}
  },true);
  document.addEventListener('submit',function(e){if(isHistoricalPreview()&&e.target.id!=='fms-test-form'){e.preventDefault();e.stopImmediatePropagation();practiceBlocked();}},true);
  document.addEventListener('change',function(e){if(isHistoricalPreview()&&e.target.id==='bselect'){e.preventDefault();e.stopImmediatePropagation();e.target.value=bKey;practiceBlocked();}},true);
  function showHistoricalPreview(asOfDate,startDate){var asOf=dayFromInput(asOfDate,true),start=dayFromInput(startDate,false);
    if(!Number.isFinite(asOf)||!Number.isFinite(start)||start>asOf){notice('terra','Enter valid dates','The start date must be on or before the test date.',true);return;}
    if(!FMS_HISTORICAL_PREVIEW.real){
      if(!store||!store.falls.length){notice('amber','Open reports first','Open the saved falls or import reports before starting a test.',true);return;}
      if(FMS.pending||FILE_CREATE_PENDING||Object.values(LOCALS).some(function(l){return !!l.writing;})){notice('amber','Wait for the file operation','Finish the current import or save, then start the test.',true);return;}
      var original=store,draft=JSON.parse(JSON.stringify(store));draft.tracking='on';draft.liveSince=new FMS_NATIVE_DATE(start).toISOString();
      try{store=draft;draft.falls.forEach(function(f){
        if(f.voided||f.suspect||!Number.isFinite(FMS_NATIVE_DATE.parse(f.dateTime)))return;
        f.context=false;var issued=f.tasks||[],generated=f.typeCode?genTasks(f,true):[];
        f.tasks=issued.concat(generated.filter(function(t){return !issued.some(function(old){return old.taskId===t.taskId;});}));
        if(f.tasks.length>100)throw Error('A practice fall would exceed the task limit.');
      });FallsSecurity.store(draft);}catch(e){store=original;notice('terra','Test not started',e.message,true);return;}
      store=original;rememberInterrupt();
      FMS_HISTORICAL_PREVIEW.real={store:store,local:LOCAL,locals:LOCALS,key:bKey,user:SP.user};SP.user='Practice';
      LOCALS=Object.create(null);LOCAL={handle:null,name:null,savedAt:null,dirty:false,store:draft,revision:0,diskVersion:null,writing:null,pendingDownload:null};LOCALS[bKey]=LOCAL;store=draft;
    }
    FMS_HISTORICAL_PREVIEW.asOf=asOf;FMS_HISTORICAL_PREVIEW.start=start;FMS_HISTORICAL_PREVIEW.changes=0;
    store.liveSince=new FMS_NATIVE_DATE(start).toISOString();clearNotices();FMS.importSummary=false;fs.style.display='none';
    FMS.reviewWindow=null;FMS.review=null;FMS.reviewIds=null;FMS.reviewTitle=null;FMS.returnFrom=null;openRow=null;
    if(FMS.page!=='settings'&&FMS.page!=='dashboard'&&FMS.page!=='incident-log')FMS.page='dashboard';
    renderAll();window.scrollTo(0,0);
  }
  function stopHistoricalPreview(){if(!isHistoricalPreview())return;var real=FMS_HISTORICAL_PREVIEW.real;
    FMS_HISTORICAL_PREVIEW.asOf=null;FMS_HISTORICAL_PREVIEW.start=null;FMS_HISTORICAL_PREVIEW.real=null;FMS_HISTORICAL_PREVIEW.changes=0;fmsPracticeUi();
    store=real.store;LOCAL=real.local;LOCALS=real.locals;bKey=real.key;building=CONFIG.buildings[bKey];SP.user=real.user;
    clearNotices();FMS.reviewWindow=null;FMS.review=null;FMS.reviewIds=null;FMS.reviewTitle=null;FMS.returnFrom=null;openRow=null;
    renderAll();window.scrollTo(0,0);
  }

''',
1)
rep(r'''  function activeMonitorStart(){
    var n=Date.now(),cut=n-D30;
    var first=new Date(n);first.setHours(0,0,0,0);first.setDate(first.getDate()-29);cut=first.getTime();
    if(trackingOn() && store && store.liveSince){var since=Date.parse(store.liveSince);if(Number.isFinite(since))cut=Math.max(cut,since);}
    return cut;
  }''',
r'''  function activeMonitorStart(){
    var n=monitorNow(),cut=n-D30;
    var first=new Date(n);first.setHours(0,0,0,0);first.setDate(first.getDate()-29);cut=first.getTime();
    if(isHistoricalPreview())return Math.max(cut,FMS_HISTORICAL_PREVIEW.start);
    if(trackingOn() && store && store.liveSince){var since=Date.parse(store.liveSince);if(Number.isFinite(since))cut=Math.max(cut,since);}
    return cut;
  }''',
1)
rep('return Number.isFinite(t)&&inWindow(f,Date.now(),D30);',
'return Number.isFinite(t)&&inWindow(f,monitorNow(),D30);',
1)
rep('var end=asOf===undefined?Date.now():asOf,candidates=',
'var end=asOf===undefined?monitorNow():asOf,candidates=',
1)
rep('var all=liveAll(), active=all.filter(function(f){return monitorFall(f)&&Date.parse(f.dateTime)>=activeMonitorStart();}), falls=all.filter(function(f){return !!f.typeCode;}), cur=active.filter(function(f){return !!f.typeCode;}), prev=[], now=Date.now();',
'var all=liveAll(), active=all.filter(function(f){return monitorFall(f)&&Date.parse(f.dateTime)>=activeMonitorStart();}), falls=all.filter(function(f){return !!f.typeCode;}), cur=active.filter(function(f){return !!f.typeCode;}), prev=[], now=monitorNow();',
1)
rep('{s:activeMonitorStart(),e:Date.now()+1}',
'{s:activeMonitorStart(),e:monitorNow()+1}',
1)
rep("{s:/^resident:/.test(review||'')?Date.now()-D30:activeMonitorStart(),e:Date.now()+1}",
"{s:/^resident:/.test(review||'')?monitorNow()-D30:activeMonitorStart(),e:monitorNow()+1}",1)
rep("if (FMS.review === 'reports') return !f.suspect && f.reportStatus === 'open' && f.dateTime && Date.now() - Date.parse(f.dateTime) > 14*86400000;",
"if (FMS.review === 'reports') return !f.suspect && f.reportStatus === 'open' && f.dateTime && monitorNow() - Date.parse(f.dateTime) > 14*86400000;",
1)
rep('var now = Date.now(), span = rangeMs(), by = Object.create(null);',
"var now = FMS.logMode==='repeat'?monitorNow():Date.now(), span = rangeMs(), by = Object.create(null);",
1)
rep('if (inCur(f)) { r.cur++; (r.mdates = r.mdates || []).push(f.dateTime); }',
"if (FMS.logMode==='repeat'?monitorFall(f):inCur(f)) { r.cur++; (r.mdates = r.mdates || []).push(f.dateTime); }",
1)
rep("var ms = monthSel(), mLong = ms ? MONTHS_LONG[ms.m] : '';",
"var ms = FMS.logMode==='repeat'?null:monthSel(), mLong = ms ? MONTHS_LONG[ms.m] : '';",
1)
rep("em.textContent = 'No falls in ' + rangeLabel() + '.';",
"em.textContent = FMS.logMode==='repeat'?'No repeat fallers in this window.':'No falls in ' + rangeLabel() + '.';",
1)
rep("function followupPreviewHtml(f){return '';}",
r'''function followupPreviewHtml(f){return isHistoricalPreview()?'<div class="followup-preview-notice"><strong>Practice copy</strong><p>Try the follow-up controls here. These changes are temporary and will be discarded when you exit Test mode.</p></div>':'';}''',1)
rep('var currentlyMonitored=trackingOn()&&store.liveSince&&Date.parse(f.dateTime)>=Date.parse(store.liveSince);',
'var currentlyMonitored=isHistoricalPreview()?monitorFall(f):(trackingOn()&&store.liveSince&&Date.parse(f.dateTime)>=Date.parse(store.liveSince));',
1)

rep('  function residentFileAccessAllowed(){',"  function residentFileAccessAllowed(){\n    if(isHistoricalPreview()){practiceBlocked();return false;}",1)
rep('  function handleFiles(files, handles) {',"  function handleFiles(files, handles) {\n    if(isHistoricalPreview()){practiceBlocked();return Promise.resolve();}",1)
rep('  function pickReports() {',"  function pickReports() {\n    if(isHistoricalPreview()){practiceBlocked();return;}",1)
rep('  function switchBuilding(key, quiet) {',"  function switchBuilding(key, quiet) {\n    if(isHistoricalPreview()){document.getElementById('bselect').value=bKey;practiceBlocked();return;}",1)
rep('  function ensureUser() {',"  function ensureUser() {\n    if(isHistoricalPreview())return true;",1)
rep('        if(canAdopt&&!canAdopt())return false;',"        if(isHistoricalPreview())return false;\n        if(canAdopt&&!canAdopt())return false;",1)
rep('  function registerLocalFile(key, obj, name, handle, sourceFile) {',"  function registerLocalFile(key, obj, name, handle, sourceFile) {\n    if(isHistoricalPreview())return false;",1)
rep('function downloadBoardWorkbook(openOnly){',"function downloadBoardWorkbook(openOnly){\n  if(isHistoricalPreview()){practiceBlocked();return;}",1)
rep('  function saveLocal() {',"  function saveLocal() {\n    if(isHistoricalPreview()){FMS_HISTORICAL_PREVIEW.changes++;fmsTestBanner();return Promise.resolve();}",1)
rep('  function writeLocal(rec) {',"  function writeLocal(rec) {\n    if(isHistoricalPreview())return Promise.reject(new Error('Practice changes cannot be written to a data file.'));",1)
rep('  function downloadJson(name) {',"  function downloadJson(name) {\n    if(isHistoricalPreview()){practiceBlocked();return;}",1)
rep('  function downloadLocal() {',"  function downloadLocal() {\n    if(isHistoricalPreview()){practiceBlocked();return;}",1)
rep('  function qPrint(html) {',"  function qPrint(html) {\n    if(isHistoricalPreview()){practiceBlocked();return;}",1)
rep('  function setRememberFiles(enabled){',"  function setRememberFiles(enabled){\n    if(isHistoricalPreview()){practiceBlocked();return;}",1)
rep('function rememberCanOpen(ctx){return ', 'function rememberCanOpen(ctx){return !isHistoricalPreview()&&',1)
rep('  function rememberSelection(handle,key){',"  function rememberSelection(handle,key){\n    if(isHistoricalPreview())return Promise.resolve();",1)
rep('  function hasUnsavedChanges() {',"  function hasUnsavedChanges() { if(isHistoricalPreview())return Object.values(FMS_HISTORICAL_PREVIEW.real.locals).some(function(l){return l.dirty||l.writing;});",1)
rep('    rememberRender();renderFirstSave();','    rememberRender();renderFirstSave();if(isHistoricalPreview())fmsPracticeUi();',1)
meta=re.search(r'<meta http-equiv="Content-Security-Policy" content="([^"]*)"',s)
scripts=re.findall(r'<script(?:\s[^>]*)?>([\s\S]*?)</script>',s)
hashes=["'sha256-"+base64.b64encode(hashlib.sha256(js.encode()).digest()).decode()+"'" for js in scripts if js.strip()]
policy=re.sub(r"script-src [^;]+;", "script-src "+' '.join(hashes)+" blob:;",meta.group(1))
s=s[:meta.start(1)]+policy+s[meta.end(1):]
