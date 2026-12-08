const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),vm=require('node:vm'),crypto=require('node:crypto'),{chromium}=require('playwright'),build=require('./build-source.cjs');
const fixed=Date.parse('2026-11-07T21:00:00-05:00');
const box={Date,workbookValue:(v,o)=>({v,...o})};vm.runInNewContext(build.fn('workbookRunFlags'),box);
const flags=(v,u='week',c)=>Array.from(box.workbookRunFlags(v,u,c),r=>Array.from(r,x=>x.v));
assert(flags([1,2,2,3,4,5])[5].includes('Up 5 weeks running'));
assert(flags([5,4,4,3,2,1])[5].includes('Down 5 weeks running'));
assert(flags([0,0,0,0,0,0,10,10,10,5,10,10,10])[12].includes('6 weeks in a row above 5 falls'));assert(!flags([3,4,4,3,2,4,4,5,5,4,6,11]).flat().length);assert(!flags([1,2,3,4]).flat().length);assert(!flags([1,2,3,2,3,4,5]).flat().length);
assert(!flags([1,2,3,4,5,6,7,8,9,10],'month',Array(10).fill(true)).flat().length);
assert(flags([1,2,3,4,5,6,7,8,9,10,11],'month',Array(11).fill(true))[4].length);
const data=JSON.parse(fs.readFileSync(path.join(__dirname,'fixtures/design/lodestone-commons-synthetic.json')));data.tracking='on';data.liveSince='2026-01-01T00:00:00';data.followupSettings={version:1,defaults:[],taskNames:{},owners:false,rcaLocation:'tool',verificationNames:true};
data.falls=[1,2,3,4,5,6].map((n)=>({recordId:'excel-'+n,resident:'Resident '+(n<3?1:n),residentId:'synthetic-'+(n<3?1:n),dateTime:'2026-11-0'+n+'T'+['06:59','07:00','14:59','15:00','22:59','23:00'][n-1]+':00',typeCode:'witnessed_fall',section:'Witnessed Fall',unit:'Unit A',roomCode:'Room '+n,location:'Room',injuryNoted:['not_documented'],narrative:{action:'PCC action '+n,env:'Low lighting, Clutter',phys:'Weakness',sit:'Getting out of bed'},tasks:[{key:'careplan',taskId:'careplan',status:'open',due:'2026-11-06T09:00:00',owner:'Reviewer',ownerAt:'2026-11-01T09:00:00',ownerBy:'Reviewer'},{key:'fall_risk',taskId:'fall_risk',status:'open',due:null}]}));
data.falls[0].tasks.push({key:'post_fall_assessment',taskId:'post_fall_assessment',status:'confirmed',confirmedAt:'2026-11-01T09:00:00',confirmedBy:'Reviewer',due:null},{key:'followup_72h',taskId:'followup_72h',slot:1,status:'open',due:'2026-11-02T09:00:00',owner:'Reviewer',ownerAt:'2026-11-01T09:00:00',ownerBy:'Reviewer'});
const model={};vm.runInNewContext(build.scripts[0],model);model.FallsSecurity.store(data);
(async()=>{const browser=await chromium.launch({channel:process.platform==='win32'?'msedge':'chromium'});try{const cx=await browser.newContext({timezoneId:'America/New_York',viewport:{width:1333,height:850}});await cx.setOffline(true);const instrumented=build.app.replace('function loadStore()', 'window.__excelCurrentStore=function(){return store;};window.__excelSetStore=function(v){store=v;};window.__excelEvent=workbookEventSerial;window.__excelModel=fallsWorkbookSheets;window.__excelBytes=writeFallsWorkbook;window.__excelSetRange=function(r){state.range=r;};function loadStore()'),hash=s=>crypto.createHash('sha256').update(s).digest('base64'),html=build.html.replace(build.app,instrumented).replace('sha256-'+hash(build.app),'sha256-'+hash(instrumented));await cx.route('http://127.0.0.1:4380/**',r=>r.fulfill({contentType:'text/html',body:html}));await cx.addInitScript(()=>{localStorage.setItem('ft_user','Reviewer');window.__blobs=[];window.__names=[];const orig=URL.createObjectURL;URL.createObjectURL=b=>{__blobs.push(b);return orig(b);};HTMLAnchorElement.prototype.click=function(){__names.push(this.download);};});const p=await cx.newPage(),errors=[];p.on('pageerror',e=>errors.push(e.message));p.on('dialog',d=>d.accept('Reviewer'));p.setDefaultTimeout(15000);await p.clock.setFixedTime(new Date(fixed));await p.goto('http://127.0.0.1:4380/app.html?b=community');await p.locator('#fileinput').setInputFiles({name:'lodestone-commons-excel.json',mimeType:'application/json',buffer:Buffer.from(JSON.stringify(data))});await p.waitForFunction(()=>document.querySelector('#dftext').textContent.includes('lodestone-commons-excel.json')).catch(async e=>{console.log(errors,await p.locator('body').innerText());throw e;});await p.locator('[data-fms-page=dashboard]').first().click();
for(const width of [1333,767,390]){await p.setViewportSize({width,height:850});await (await require('./layout-navigation.cjs').onPage(p,'dashboard')).locator('#boarddownload').focus();await p.keyboard.press('Enter');assert(await (await require('./layout-navigation.cjs').onPage(p,'dashboard')).locator('#boarddownloadmenu').isVisible());const rect=await (await require('./layout-navigation.cjs').onPage(p,'dashboard')).locator('#boarddownloadmenu').boundingBox();assert(rect.x>=0&&rect.x+rect.width<=width+1);await p.keyboard.press('ArrowDown');assert.equal(await p.evaluate(()=>document.activeElement.id),'boardopenitems');await p.keyboard.press('Escape');assert(await (await require('./layout-navigation.cjs').onPage(p,'dashboard')).locator('#boarddownloadmenu').isHidden());assert.equal(await p.evaluate(()=>document.activeElement.id),'boarddownload');}
await (await require('./layout-navigation.cjs').onPage(p,'dashboard')).locator('#boarddownload').click();await (await require('./layout-navigation.cjs').onPage(p,'dashboard')).locator('#boardxlsx').click();await p.waitForFunction(()=>__blobs.some(b=>/sheet/.test(b.type)));assert(await (await require('./layout-navigation.cjs').onPage(p,'dashboard')).locator('#boarddownloadmenu').isHidden());
const result=await p.evaluate(async()=>{const b=__blobs.find(b=>/sheet/.test(b.type)),bytes=new Uint8Array(await b.arrayBuffer()),wb=XLSX.read(bytes,{type:'array'}),zip=XLSX.CFB.read(bytes,{type:'array'}),decode=n=>new TextDecoder().decode(XLSX.CFB.find(zip,n).content),parser=new DOMParser();const errors=zip.FullPaths.filter(n=>/\.xml$/.test(n)).filter(n=>parser.parseFromString(decode(n),'application/xml').querySelector('parsererror'));return {names:wb.SheetNames,rows:Object.fromEntries(wb.SheetNames.map(n=>[n,XLSX.utils.sheet_to_json(wb.Sheets[n],{header:1})])),xml:wb.SheetNames.map((_,i)=>decode('/xl/worksheets/sheet'+(i+1)+'.xml')),styles:decode('/xl/styles.xml'),book:decode('/xl/workbook.xml'),errors,bytes:Array.from(bytes),filenames:__names};});
const headingChecks=await p.evaluate(({styles,xml})=>{const parse=s=>new DOMParser().parseFromString(s,'application/xml'),xfs=[...parse(styles).querySelector('cellXfs').children];return xml.map(s=>[...parse(s).querySelectorAll('sheetData row')].slice(0,3).map(row=>{const c=row.querySelector('c');return {height:Number(row.getAttribute('ht')),wrap:c?xfs[Number(c.getAttribute('s'))].querySelector('alignment').getAttribute('wrapText'):null};}));},{styles:result.styles,xml:result.xml});for(const rows of headingChecks){assert.equal(rows[0].height,24);assert.equal(rows[0].wrap,'0');assert.equal(rows[1].height,18);assert.equal(rows[1].wrap,'0');if(rows[2].wrap!==null){assert.equal(rows[2].height,18);assert.equal(rows[2].wrap,'0');}}
assert.deepEqual(result.errors,[]);assert.deepEqual(result.names,['Summary','Open items','Falls','Flagged residents','Building action items','Patterns','Counts','Trend','Activity log']);assert(result.filenames.includes('Lodestone-Commons-Falls-2026-11-07.xlsx'));const val=x=>x&&typeof x==='object'?x.v:x;const summary=result.rows.Summary;assert.equal(summary.find(r=>r[0]==='Falls')[1],6);assert.equal(summary.find(r=>r[0]==='Falls by residents who fell more than once')[1],2);assert.equal(summary.find(r=>r[0]==='Falls by residents who fell once')[1],4);assert.equal(result.rows['Open items'].length-5,13);assert(result.rows['Open items'].some(r=>r[7]==='Reviewer'));assert(result.rows['Open items'].some(r=>String(r[4]).includes('(1 of 2)')));assert.equal(result.rows.Falls.length-5,6);assert(result.rows.Falls.slice(5).every(r=>typeof r[0]==='number'&&typeof r[2]==='number'));assert(result.rows.Falls.slice(5).every(r=>r[9]==='Not answered'));const shifts=Object.fromEntries(result.rows.Falls.slice(5).map(r=>[r[4],r[3]]));assert.deepEqual(result.rows.Falls.slice(5).reverse().map(r=>r[3]),['Night','Day','Day','Evening','Evening','Night']);
for(const [i,xml]of result.xml.entries()){assert(xml.includes('showGridLines="0"'));assert(xml.includes('orientation="landscape" fitToWidth="1" fitToHeight="'+(i===0?'1':'0')+'"'),i===0?'Summary fits one printed page':'other sheets fit one page wide');}for(const i of [1,2,3,4]){assert(result.xml[i].includes('state="frozen"'));assert(result.xml[i].includes('<autoFilter'));}assert(result.styles.includes('Georgia'));assert(result.styles.includes('FFB8355A'));assert(result.book.includes('_xlnm.Print_Titles'));assert(!JSON.stringify(result.rows.Trend).includes('Most falls'));fs.writeFileSync(path.join(build.root,'..','item80-sample.xlsx'),Buffer.from(result.bytes));
await (await require('./layout-navigation.cjs').onPage(p,'dashboard')).locator('#boarddownload').click();await p.locator('#boardopenitems').click();await p.waitForFunction(()=>__blobs.filter(b=>/sheet/.test(b.type)).length===2);const standalone=await p.evaluate(async()=>{const wb=XLSX.read(new Uint8Array(await __blobs.filter(b=>/sheet/.test(b.type))[1].arrayBuffer()),{type:'array'});return {names:wb.SheetNames,rows:XLSX.utils.sheet_to_json(wb.Sheets['Open items'],{header:1}),name:__names.at(-1)};});assert.deepEqual(standalone.names,['Open items']);assert.deepEqual(standalone.rows,result.rows['Open items']);assert.equal(standalone.name,'Lodestone-Commons-Open-items-2026-11-07.xlsx');// Additional model checks use independent period fixtures and inspect the actual written styles.
const extraChecks=await p.evaluate(()=>{
 const saved=__excelCurrentStore(),data=structuredClone(saved),v=c=>c?.v??c;
 data.falls[0].dateTime='2026-10-01T06:59:00';__excelSetStore(data);__excelSetRange(7);const allOpen=__excelModel(true)[0].rows.length-5;
 data.facility=data.facility||{};data.facility.building=data.facility.building||{};data.facility.building.shifts=[{name:'Early',start:6},{name:'Late',start:14},{name:'Overnight',start:22}];__excelSetRange(30);data.falls[0].dateTime='2026-11-01T06:59:00';__excelSetStore(data);const shifts=__excelModel(false).find(s=>s.name==='Falls').rows.slice(5).reverse().map(r=>v(r[3]));
 __excelSetStore(saved);__excelSetRange(30);return {allOpen,shifts,event:__excelEvent('2026-11-08T02:00:00Z','datetime').v};
});
assert.equal(extraChecks.event,(Date.UTC(2026,10,7,21)-Date.UTC(1899,11,30))/86400000,'activity timestamps keep the local display used in the app');assert.equal(extraChecks.allOpen,13,'open items include eligible falls outside the selected dates');
assert.deepEqual(extraChecks.shifts,['Early','Early','Late','Late','Overnight','Overnight'],'building shift schedule');
assert.equal(await (await require('./layout-navigation.cjs').onPage(p,'dashboard')).locator('.followup-summary [data-fms-review=followup] .num').innerText(),'6','the current card counts six falls; the workbook has thirteen open items');
const modelChecks=await p.evaluate(()=>{
 const clone=structuredClone;
 const original=__excelModel(false),get=(s,label)=>s.rows.find(r=>(r[0]?.v??r[0])===label),v=c=>c?.v??c;
 const saved=__excelCurrentStore(),data=clone(saved),result={};__excelSetRange('all');result.all=v(get(__excelModel(false)[0],'Falls')[1]);__excelSetRange(30);
 data.reportCoverage=[{s:new Date(2026,0,1).getTime(),e:new Date(2026,10,7,23,59,59).getTime(),at:'2026-11-07T21:00:00',runDate:'11/7/2026'}];
 data.falls=data.falls.concat([40,41,120,121].map((days,i)=>{const d=new Date(2026,10,7-days,12);return {...clone(data.falls[0]),recordId:'prior-'+i,dateTime:d.toISOString().slice(0,10)+'T09:00:00',tasks:[]};}));
 __excelSetStore(data);result.periods=[30,90].map(range=>{__excelSetRange(range);const s=__excelModel(false)[0];return [v(get(s,'Falls')[1]),v(get(s,'Falls')[2]),v(get(s,'Falls by residents who fell more than once')[1]),v(get(s,'Falls by residents who fell more than once')[2]),v(get(s,'Falls by residents who fell once')[1]),v(get(s,'Falls by residents who fell once')[2])];});
 __excelSetRange(30);
 result.thresholds=[[20,5,20,3],[100,25,100,16],[10,4,10,1]].map(([n,hit,old,prior])=>{data.falls=[];for(const [total,matches,date]of [[n,hit,'2026-11-01'],[old,prior,'2026-09-20']])for(let i=0;i<total;i++)data.falls.push({...clone(saved.falls[0]),recordId:date+'-'+i,residentId:'synthetic-'+i,location:i<matches?'Room X':'Room Y',dateTime:date+'T09:00:00',tasks:[]});__excelSetStore(data);const counts=__excelModel(false).find(s=>s.name==='Counts');return counts.rows.find(r=>v(r[1])==='Room X').map(v);});
 const bytes=__excelBytes(XLSX,__excelModel(false)),z=XLSX.CFB.read(new Uint8Array(bytes),{type:'array'}),parse=n=>new DOMParser().parseFromString(new TextDecoder().decode(XLSX.CFB.find(z,n).content),'application/xml'),styles=parse('/xl/styles.xml'),fonts=[...styles.querySelector('fonts').children],xfs=[...styles.querySelector('cellXfs').children];result.wine=[];
 for(let i=0;i<9;i++){const sheet=parse('/xl/worksheets/sheet'+(i+1)+'.xml');for(const c of sheet.querySelectorAll('sheetData c')){const xf=xfs[Number(c.getAttribute('s'))],font=fonts[Number(xf.getAttribute('fontId'))];if(font.querySelector('color')?.getAttribute('rgb')==='FFB8355A')result.wine.push([i,c.getAttribute('r'),c.textContent]);}}
 __excelSetStore(saved);__excelSetRange(30);return result;
});
assert.equal(modelChecks.all,6);assert.deepEqual(modelChecks.periods,[[6,2,2,2,4,0],[8,2,4,2,4,0]],'each period has its own resident cohort');
assert.equal(modelChecks.thresholds[0][6],'Bigger share of falls');assert.equal(modelChecks.thresholds[1][6],'');assert.equal(modelChecks.thresholds[2][6],'');
for(const [sheet,address,value]of modelChecks.wine){assert([0,1,2,3,4,6,7].includes(sheet),'wine allowed sheet');if(sheet===1)assert(address.startsWith('G')&&value==='Overdue');if(sheet===2)assert(address.startsWith('R'));if(sheet===3)assert(address.startsWith('H'));if(sheet===4)assert(address.startsWith('E'));if(sheet===6)assert(address.startsWith('G')&&value==='Bigger share of falls');if(sheet===7)assert(address.startsWith('C')&&/^(Up|6 .*above)/.test(value));}
// Item 80a checks the written OOXML, not just values in the export model.
const refinements=await p.evaluate(()=>{
 const saved=__excelCurrentStore(),data=structuredClone(saved),v=c=>c?.v??c;
 const parse=s=>new DOMParser().parseFromString(s,'application/xml');
 try{
  data.followupSettings.taskNames={careplan:'Review care plan',followup_72h:'Review post-fall checks'};
  data.followupSettings.customNames={'room-review':'Review room setup'};
  data.falls[0].tasks.push({key:'falls_review',taskId:'falls_review',status:'open',due:'2026-11-06T09:00:00'});
  data.falls[0].tasks.push({key:'building_custom',taskId:'room-review',defaultId:'room-review',label:'Earlier room review wording',status:'open',due:'2026-11-06T09:00:00'});
  data.falls.push({...structuredClone(data.falls[0]),recordId:'coverage-start',dateTime:'2026-07-22T09:00:00',tasks:[]});
  delete data.staffOnDuty;data.falls.forEach(f=>delete f.staff);
  // The displayed reports history begins July 22 even when legacy coverage extends earlier.
  data.reportCoverage=[{s:new Date(2026,0,1).getTime(),e:new Date(2026,10,7,23,59,59).getTime(),at:'2026-11-07T21:00:00-05:00',runDate:'11/7/2026'}];
  data.audit=[
   {at:'2026-11-08T02:00:00Z',by:'Reviewer',action:'owner_set',fallId:data.falls[0].recordId,taskId:'careplan',extra:{owner:'Reviewer',oldOwner:''}},
   {at:'2026-11-08T01:00:00Z',by:'Reviewer',action:'owner_cleared',fallId:data.falls[0].recordId,taskId:'fall_risk',extra:{label:'fall_risk',owner:'',oldOwner:'Reviewer'}},
   {at:'2026-11-08T00:00:00Z',by:'Reviewer',action:'owner_set',fallId:data.falls[0].recordId,taskId:'careplan',extra:{label:'Earlier care plan wording',owner:'Reviewer',oldOwner:''}}
  ];
  data.buildingItems=[{id:'room-action',text:'Review room setup',owner:'Reviewer',due:'2026-11-06',at:'2026-11-08T02:00:00Z',by:'Reviewer',doneAt:'2026-11-08T02:00:00Z',doneBy:'Reviewer',removedAt:'',removedBy:'',pattern:{id:'location',title:'Room',focus:'Room',start:'2026-10-09',end:'2026-11-07'}}];
  __excelSetStore(data);__excelSetRange(30);
  const sheets=__excelModel(false),bytes=__excelBytes(XLSX,sheets),zip=XLSX.CFB.read(new Uint8Array(bytes),{type:'array'}),decode=n=>new TextDecoder().decode(XLSX.CFB.find(zip,n).content),wb=XLSX.read(new Uint8Array(bytes),{type:'array'});
  const rows=Object.fromEntries(wb.SheetNames.map(n=>[n,XLSX.utils.sheet_to_json(wb.Sheets[n],{header:1})])),styles=parse(decode('/xl/styles.xml')),xfs=[...styles.querySelector('cellXfs').children];
  const numeric={Summary:null,'Open items':['D','F'],Falls:['A','C'],'Flagged residents':['D','E','H'],'Building action items':['D'],Patterns:['D'],Counts:['C','D','E','F'],Trend:['B','D','E'],'Activity log':['A']},alignmentFailures=[],alignmentCounts={},placeholderCounts={};
  const xmlSheets=Object.fromEntries(sheets.map((s,i)=>[s.name,parse(decode('/xl/worksheets/sheet'+(i+1)+'.xml'))]));
  for(const s of sheets){
   alignmentCounts[s.name]=0;placeholderCounts[s.name]=0;
   for(const c of xmlSheets[s.name].querySelectorAll('sheetData c')){
    const address=c.getAttribute('r'),column=address.replace(/\d/g,''),row=Number(address.replace(/\D/g,''));
    if(row<s.headers[0]||(s.name==='Summary'?column==='A':!numeric[s.name].includes(column)))continue;
    alignmentCounts[s.name]++;if(c.textContent==='-')placeholderCounts[s.name]++;
    if(xfs[Number(c.getAttribute('s'))].querySelector('alignment')?.getAttribute('horizontal')!=='right')alignmentFailures.push(s.name+'!'+address+' '+c.textContent);
   }
  }
  const leftHeaders=[['Summary','A5'],['Open items','E5'],['Falls','E5'],['Counts','B5'],['Trend','A7'],['Trend','C7']].map(([n,a])=>[n,a,xfs[Number(xmlSheets[n].querySelector('c[r="'+a+'"]').getAttribute('s'))].querySelector('alignment').getAttribute('horizontal')]);
  const numberFormats=Object.fromEntries([...styles.querySelectorAll('numFmts numFmt')].map(n=>[n.getAttribute('numFmtId'),n.getAttribute('formatCode')]));
  const trendDates=[...xmlSheets.Trend.querySelectorAll('sheetData c')].filter(c=>/^A\d+$/.test(c.getAttribute('r'))&&c.querySelector('v')).map(c=>{const address=c.getAttribute('r'),xf=xfs[Number(c.getAttribute('s'))],value=wb.Sheets.Trend[address];return {address,type:value.t,value:value.v,xmlType:c.getAttribute('t'),format:numberFormats[xf.getAttribute('numFmtId')],align:xf.querySelector('alignment').getAttribute('horizontal')};});
  const trendWeeks=[...xmlSheets.Trend.querySelectorAll('sheetData c')].filter(c=>/^A\d+$/.test(c.getAttribute('r'))&&/^(Week|[A-Z][a-z]{2} \d+ to )/.test(c.textContent)).map(c=>({label:c.textContent,align:xfs[Number(c.getAttribute('s'))].querySelector('alignment').getAttribute('horizontal')}));
  const vml=zip.FullPaths.filter(n=>/\.vml$/i.test(n)).map(decode),commentShapes=vml.flatMap(s=>[...parse(s).getElementsByTagNameNS('*','shape')].filter(n=>n.getAttribute('type')==='#_x0000_t202'));
  const comments=zip.FullPaths.filter(n=>/\/comments\d+\.xml$/i.test(n)).map(decode),book=parse(decode('/xl/workbook.xml'));
  const result={rows,alignmentFailures,alignmentCounts,placeholderCounts,leftHeaders,printTitles:[...book.querySelectorAll('definedName')].filter(n=>n.getAttribute('name')==='_xlnm.Print_Titles').map(n=>[Number(n.getAttribute('localSheetId')),n.textContent]),commentCount:comments.reduce((n,s)=>n+parse(s).getElementsByTagNameNS('*','comment').length,0),commentText:comments.join('\n'),shapeCount:commentShapes.length,visibleComments:commentShapes.filter(n=>!/visibility\s*:\s*hidden/i.test(n.getAttribute('style')||'')||n.getElementsByTagNameNS('*','Visible').length).map(n=>n.outerHTML),fallsWidths:[...xmlSheets.Falls.querySelectorAll('cols col')].map(n=>Number(n.getAttribute('width')))};
  Object.assign(result,{trendDates,trendWeeks});
  data.falls[0].staff={names:[{n:'Reviewer',agency:true}],by:'Reviewer',at:'2026-11-08T02:00:00Z'};
  data.followupSettings.taskNames.falls_review='Review fall interventions';
  __excelSetStore(data);const renamed=__excelModel(false);result.namedStaffCounts=renamed.find(s=>s.name==='Counts').rows.slice(5).map(r=>r.map(v));result.renamedReview={open:renamed.find(s=>s.name==='Open items').rows.slice(5).map(r=>r.map(v)),falls:renamed.find(s=>s.name==='Falls').rows.slice(5).map(r=>r.map(v))};
  return result;
 }finally{__excelSetStore(saved);__excelSetRange(30);}
});
const refinedRows=refinements.rows,refinedOpen=refinedRows['Open items'].slice(5),refinedFalls=refinedRows.Falls.slice(5);
assert(result.rows['Open items'].some(r=>r[4]==='Care plan reviewed and updated'),'default care-plan wording matches the fall checklist');
assert(refinedOpen.some(r=>r[4]==='Review care plan'),'Open items uses the building task name');
assert(refinedOpen.some(r=>r[4]==='Interventions appropriate?'),'default intervention review wording matches the fall checklist');
assert(refinedFalls.some(r=>String(r[17]).includes('Interventions appropriate? · Due 11/6')),'Falls Overdue uses the default intervention review wording');
assert(refinements.renamedReview.open.some(r=>r[4]==='Review fall interventions'),'Open items uses renamed intervention review wording');
assert(refinements.renamedReview.falls.some(r=>String(r[17]).includes('Review fall interventions · Due 11/6')),'Falls Overdue uses renamed intervention review wording');
assert(refinedOpen.some(r=>r[4]==='Fall risk evaluation done'),'standard tasks missing a saved label have readable names');
assert(refinedOpen.some(r=>r[4]==='Review room setup'),'custom tasks use current building wording');
assert(refinedOpen.some(r=>r[4]==='Review post-fall checks (1 of 2)'),'assessment series keeps its progress beside the building name');
assert(refinedFalls.some(r=>String(r[17]).includes('Review care plan · Due 11/6')&&String(r[17]).includes('Review room setup · Due 11/6')),'Falls Overdue uses readable task names');
assert(!refinedOpen.some(r=>/^(careplan|fall_risk|building_custom|followup_72h)$/.test(r[4])));
const ownerRows=refinedRows['Activity log'].slice(4);
assert(ownerRows.some(r=>r[4]==='Owner set'&&r[5]==='Review care plan · Reviewer'),'owner history resolves absent labels');
assert(ownerRows.some(r=>r[4]==='Owner removed'&&r[5]==='Fall risk evaluation done · Reviewer'),'legacy owner history resolves raw task keys');
assert(ownerRows.some(r=>r[4]==='Owner set'&&r[5]==='Earlier care plan wording · Reviewer'),'readable historical owner snapshots retain their original wording');
assert.equal(ownerRows.find(r=>r[4]==='Owner set'&&r[5]==='Review care plan · Reviewer')[0],(Date.UTC(2026,10,7,21)-Date.UTC(1899,11,30))/86400000);
const nowAt=refinedRows.Summary.findIndex(r=>r[0]==='Now');
assert(nowAt>=0);assert.deepEqual(refinedRows.Summary[nowAt+1],['Measure','Count'],'Now has its own count header');
assert(!refinements.printTitles.some(([i])=>i===0),'Summary does not repeat row 5 across a one-page print');
for(const name of ['Open items','Falls','Flagged residents','Building action items'])assert(refinements.printTitles.some(([i])=>i===result.names.indexOf(name)),name+' retains repeated print headers');
assert.deepEqual(refinements.alignmentFailures,[],'numeric/date columns right-align headings, values and dash placeholders');
for(const [name,n]of Object.entries(refinements.alignmentCounts))assert(n>0,name+' has numeric/date cells under test');
for(const name of ['Summary','Open items','Flagged residents','Counts'])assert(refinements.placeholderCounts[name]>0,name+' has missing numeric/date values under test');
for(const [sheet,address,alignment]of refinements.leftHeaders)assert.equal(alignment,'left',sheet+'!'+address+' keeps its text heading aligned left');
assert(refinements.commentCount>0);assert.equal(refinements.shapeCount,refinements.commentCount,'all comments have drawing visibility under test');assert.deepEqual(refinements.visibleComments,[],'comments stay hidden until requested in Excel');assert(refinements.commentText.includes('By 1 resident'),'hidden comments retain cohort explanations');
const countRows=refinedRows.Counts.slice(5);assert(countRows.some(r=>r[0]===''),'repeated breakdown labels are blank');assert(!countRows.some(r=>r[0]==='-'),'blank breakdown labels are not changed to dash placeholders');
assert(!countRows.some(r=>/^(Staff on duty|Agency on duty)$/.test(r[0])),'staff breakdowns stay out when no names are recorded');
for(const name of ['Staff on duty','Agency on duty'])assert(refinements.namedStaffCounts.some(r=>r[0]===name),name+' appears when names are recorded');
const julySerial=(Date.UTC(2026,6,1)-Date.UTC(1899,11,30))/86400000,augustSerial=(Date.UTC(2026,7,1)-Date.UTC(1899,11,30))/86400000;
assert.equal(refinedRows.Trend.find(r=>r[0]===julySerial)[2],'Partial month','reports beginning July 22 do not imply a complete July, even with earlier legacy coverage');
assert.notEqual(refinedRows.Trend.find(r=>r[0]===augustSerial)[2],'Partial month','a fully covered later month remains complete');
assert.equal(refinements.fallsWidths[1],8,'Falls Day width');assert.equal(refinements.fallsWidths[3],11,'Falls Shift width');
assert.equal(refinements.fallsWidths[14],21,'Falls Flags width');
assert.equal(refinements.trendDates.length,5,'July through November month cells are inspected');
for(const date of refinements.trendDates){assert.equal(date.type,'n','Trend!'+date.address+' remains a numeric Excel date');assert(Number.isFinite(date.value));assert([null,'n'].includes(date.xmlType),'Trend month OOXML remains numeric');assert.equal(date.format,'mmm yyyy','Trend month keeps its month/year date format');assert.equal(date.align,'left','Trend month dates align with Month and Week');assert.equal(XLSXDateDay(date.value),1,'Trend month dates retain the first day of each month');}
function XLSXDateDay(serial){return new Date(Date.UTC(1899,11,30)+serial*86400000).getUTCDate();}
assert.equal(refinements.trendWeeks.length,14,'Week header and all thirteen week labels are inspected');
for(const week of refinements.trendWeeks)assert.equal(week.align,'left',week.label+' stays left-aligned');
// Export a short two-flag scenario so unrelated long cells cannot mask a clipped row.
const flagsFit=await p.evaluate(()=>{
 const saved=__excelCurrentStore(),data=structuredClone(saved),parse=s=>new DOMParser().parseFromString(s,'application/xml');
 try{
  data.falls=data.falls.slice(0,2);data.falls.forEach(f=>{f.tasks=[];});__excelSetStore(data);__excelSetRange(30);
  const sheets=__excelModel(false),bytes=__excelBytes(XLSX,sheets),zip=XLSX.CFB.read(new Uint8Array(bytes),{type:'array'}),decode=n=>new TextDecoder().decode(XLSX.CFB.find(zip,n).content),sheet=parse(decode('/xl/worksheets/sheet3.xml')),styles=parse(decode('/xl/styles.xml')),xfs=[...styles.querySelector('cellXfs').children],fonts=[...styles.querySelector('fonts').children],width=Number(sheet.querySelector('col[min="15"]').getAttribute('width')),context=document.createElement('canvas').getContext('2d');
  const rows=[...sheet.querySelectorAll('sheetData row')].filter(row=>Number(row.getAttribute('r'))>5).map(row=>{
   const cell=row.querySelector('c[r="O'+row.getAttribute('r')+'"]'),xf=xfs[Number(cell.getAttribute('s'))],font=fonts[Number(xf.getAttribute('fontId'))],size=Number(font.querySelector('sz').getAttribute('val')),name=font.querySelector('name').getAttribute('val'),lines=cell.textContent.split('\n');context.font=size+'pt '+name;
   // Excel column widths use the widest digit in the default font plus cell padding.
   const digitWidth=Math.max(...'0123456789'.split('').map(n=>context.measureText(n).width)),usablePixels=Math.floor((256*width+Math.floor(128/digitWidth))/256*digitWidth)-5;
   return {flags:lines,widths:lines.map(line=>context.measureText(line).width),usablePixels,height:Number(row.getAttribute('ht')),neededHeight:lines.length*size*1.2+4,wrap:xf.querySelector('alignment').getAttribute('wrapText')};
  });return {width,rows};
 }finally{__excelSetStore(saved);__excelSetRange(30);}
});
assert.equal(flagsFit.width,21,'The actual written two-flag workbook uses Flags width 21');assert.equal(flagsFit.rows.length,2,'Both repeat falls are inspected');
for(const row of flagsFit.rows){assert.deepEqual(row.flags,['Repeat fall','Repeat circumstances'],'Both flags remain on separate lines');assert.equal(row.wrap,'1','Flags wrap within their cell');assert(row.widths.every(width=>width<=row.usablePixels),'Each flag line fits the exported column width at the exported font size');assert(row.height>=row.neededHeight,'The exported row has space for both flag lines');}
const action=refinedRows['Building action items'].find(r=>r[0]==='Review room setup');
assert.equal(action[5],'11/7 · Reviewer','Added uses the local event date');assert.equal(action[6],'11/7 · Reviewer','Done uses the local event date');
const copy=await p.evaluate(()=>{
 const source=[...document.querySelectorAll('#fms-sources .source-row')].find(n=>n.querySelector('.source-line')?.textContent==='Excel Trend: up or down 5 weeks running'),bestPractice=[...source.querySelectorAll('.source-block')].find(n=>n.querySelector('.source-basis')?.textContent==='Best practice');
 return {fonts:[...document.querySelectorAll('#boarddownloadmenu [role=menuitem], #boarddownloadmenu em')].map(n=>getComputedStyle(n).fontFamily),quotes:[...bestPractice.querySelectorAll('.source-quote')].map(n=>n.textContent),citation:bestPractice.querySelector('.source-cite a').href};
});
assert(copy.fonts.length>0);assert(copy.fonts.every(s=>s.includes('IBM Plex Sans')),'Download menu uses the app font');
assert(copy.quotes.some(s=>s.includes('only count the first point and ignore the repeating values; like values do not make or break a trend.')),'the Trend source explains repeated values within its Best practice quotations');
assert.equal(copy.citation,'https://doi.org/10.1136/bmjqs.2009.037895');
assert.deepEqual(errors,[]);console.log('PASS items 80/80a/80b: workbook content and print settings, readable task/history names, hidden comments, numeric alignment, left-aligned month dates, two-flag fit, partial coverage, local event dates, independent cohorts, standalone parity, run vectors, responsive keyboard menu.');await cx.close();}finally{await browser.close();}})().catch(e=>{console.error(e.stack);process.exitCode=1;});

