// Known-answer source-format matrix. Every input is authored, numbered test data.
const assert=require('node:assert/strict'),vm=require('node:vm');
const {pathToFileURL}=require('node:url'),{chromium}=require('playwright');
const fixtures=require('./pcc-report-fixtures.cjs'),saved=require('./saved-controls.cjs'),build=require('./build-source.cjs');
const plain=v=>JSON.parse(JSON.stringify(v));
let checks=0;const failures=[];
function check(label,actual,expected){checks++;try{assert.deepEqual(plain(actual),plain(expected));}catch{failures.push(label);}}
const ids=['TESTRES01','001A','AB-0012','000012','aB.00_1/02','TESTRESIDENT00000000000001','aB|00_12','TESTRES01|202610231430'];
const expectedRecord=(id,room,unit,roomCode,continuation=false,category='Witnessed Fall')=>({
 residentName:'Test, Resident 01',residentId:id,admissionDate:'2026-10-01',incidentDateTime:'2026-10-23T14:30:00',incidentDateRaw:'10/23/26',incidentTimeRaw:'2:30 PM',
 immediateAction:'Test response 01.',location:'Hallway A1',witnessedCol:true,roomRaw:room,unit,roomCode,sentToHosp:false,sentRaw:'N',injuryRaw:'Bruise',injuryNoted:['Bruise'],
 nursingDescription:'Test narrative 01.'+(continuation?' Test continuation 01.':''),notes:'Test notes 01.',predisposing:{environmental:'Test environment 01',physiological:'Test physiology 01',situational:'Test situation 01'},dq:[],
 section:category,typeCode:category==='Witnessed Fall'?'witnessed_fall':null,recordId:id+'|2026-10-23T14:30:00|'+(category==='Witnessed Fall'?'witnessed_fall':'other')
});
(async()=>{const browser=await chromium.launch(process.env.PCC_COMPAT_BROWSER_CHANNEL?{channel:process.env.PCC_COMPAT_BROWSER_CHANNEL}:{});try{
 const ctx=await browser.newContext();await ctx.setOffline(true);const p=await ctx.newPage();p.setDefaultTimeout(15000);const errors=[];
 p.on('pageerror',e=>errors.push(e.message));p.on('dialog',d=>d.accept('Test User'));await require('./initial-save-prompt.cjs')(p);
 await p.clock.setFixedTime(new Date('2026-10-24T16:00:00Z'));
 await p.addInitScript(()=>{const original=URL.createObjectURL;URL.createObjectURL=function(blob){if(blob.type==='application/json')window.__json=blob.text();return original.call(URL,blob);};});
 await p.goto(pathToFileURL(build.file).href+'?b=community');
 const pdfFile=opts=>({name:'test-report.pdf',mimeType:'application/pdf',buffer:fixtures.incident(opts)});
 const put=async files=>{await p.locator('#fileinput').setInputFiles(files);await p.waitForFunction(()=>document.querySelector('#progress').style.display==='none'&&!document.querySelector('#fms-report-status').textContent.startsWith('Reading'));};
 const snapshot=async()=>{await saved.copy(p);return JSON.parse(await p.evaluate(()=>window.__json));};
 const open=async data=>{await put({name:'lodestone-commons-test.json',mimeType:'application/json',buffer:Buffer.from(JSON.stringify(data))});await p.waitForFunction(()=>document.querySelector('#dftext').textContent.includes('lodestone-commons-test.json'));};
 const empty={format:'lodestone.falls',version:1,building:'community',tracking:'off',falls:[],audit:[],excelData:{}};
 // Bootstrap the unchanged embedded PDF.js through the actual picker, then use
 // its real worker for exact source-field checks independently of UI rendering.
 await put(pdfFile({room:'Unit A Room 1'}));await p.waitForFunction(()=>!!window.pdfjsLib);
 const parse=opts=>p.evaluate(async bytes=>PccIncidentParser.parse(window.pdfjsLib,new Uint8Array(bytes)),Array.from(fixtures.incident(opts)));
 for(const id of ids){const result=await parse({id,room:'Unit A1-West Room 001B'});check('PDF opaque identifier and complete fields '+ids.indexOf(id),result.records,[expectedRecord(id,'Unit A1-West Room 001B','Unit A1-West','Room 001B')]);check('PDF total checksum '+ids.indexOf(id),result.meta.sections,[{name:'Witnessed Fall',printed:1,parsed:1,match:true}]);}
 for(const [raw,unit,room] of [['Unit 01b Room Ab-c','Unit 01b','Room Ab-c'],['Unit A- 1 Room 00b- A','Unit A- 1','Room 00b- A'],['A1West 001B',null,'A1West 001B'],['LetterOnly',null,'LetterOnly'],['0007',null,'0007']]){
  check('PDF location text '+raw,(await parse({room:raw})).records,[expectedRecord('TESTRES01',raw,unit,room)]);
 }
 check('PDF independent Unit and Room columns preserve text',(await parse({unitColumn:true,unit:'01a-West',room:'00b- A'})).records,[expectedRecord('TESTRES01','00b- A','01a-West','00b- A')]);
 check('PDF identifier on wrapped name line',(await parse({id:'AB-0012',splitResident:true})).records,[expectedRecord('AB-0012','Unit A1 Room 001B','Unit A1','Room 001B')]);
 const reordered=['Room','Date and Time','Resident Name','Immediate','Admission','Location','Witnessed','Sent','Injury'];
 check('PDF reordered columns preserve all fields',(await parse({order:reordered})).records,[expectedRecord('TESTRES01','Unit A1 Room 001B','Unit A1','Room 001B')]);
 check('PDF declared multiword heading aliases preserve all fields',(await parse({headingAliases:{Immediate:'Immediate Action Taken',Room:'Resident Room Number',Sent:'Sent to Hosp',Injury:'Injury Noted'}})).records,[expectedRecord('TESTRES01','Unit A1 Room 001B','Unit A1','Room 001B')]);
 const continued=await parse({continuation:true,footer:true});check('PDF continuation with repeated headers and page footer',continued.records,[expectedRecord('TESTRES01','Unit A1 Room 001B','Unit A1','Room 001B',true)]);check('PDF continuation physical page count',continued.meta.pageCount,2);
 const metadataProse=expectedRecord('TESTRES01','Unit A1 Room 001B','Unit A1','Room 001B',true);metadataProse.nursingDescription+=' Date: Test date prose. Time: Test time prose. User: Test user prose. Resident Status: Test resident status prose. Incident Status: Test incident status prose. Date Range: Test date range prose. PRIVILEGED AND CONFIDENTIAL';check('PDF narrative metadata-like text is never discarded',(await parse({metadataNarrative:true})).records,[metadataProse]);
 const scoped=await parse({unitFilter:'01b:West',floorFilter:'B2-00a',facility:'Test Building 01'});check('PDF alphanumeric scope and facility header',{facility:scoped.meta.facility,user:scoped.meta.runUser,filters:scoped.meta.filters},{facility:'Test Building 01',user:'Test User',filters:{residentStatus:'Both',incidentStatus:'Closed + In Progress',unit:'01b:West',floor:'B2-00a',dateRange:'10/01/2026 - 10/23/2026'}});
 check('PDF custom category preserves exact source fields',(await parse({category:'Test incident category 01'})).records,[expectedRecord('TESTRES01','Unit A1 Room 001B','Unit A1','Room 001B',false,'Test incident category 01')]);
 const verifiedEmpty=await parse({empty:true});check('PDF explicit zero is verified',{records:verifiedEmpty.records,sections:verifiedEmpty.meta.sections},{records:[],sections:[{name:'Witnessed Fall',printed:0,parsed:0,match:true}]});
 check('PDF unreadable physical page creates structural warning',(await parse({blankPage:true})).meta.warnings.some(w=>/^V1:/.test(w)),true);
 check('PDF unknown extra table column creates structural warning',(await parse({floorColumn:true})).meta.warnings.some(w=>/^V1:/.test(w)),true);
 const footerOnly=await parse({footerPage:true});check('PDF strict known footer-only page retains source',footerOnly.records,[expectedRecord('TESTRES01','Unit A1 Room 001B','Unit A1','Room 001B')]);check('PDF strict known footer-only page has no structural warning',footerOnly.meta.warnings.some(w=>/^V1:/.test(w)),false);
 const unknown=await parse({unknownPage:true});check('PDF unknown trailing page creates structural warning',unknown.meta.warnings.some(w=>/^V1:/.test(w)),true);
 // Preserve the table boundary, facility binding and opaque-room neighbors of
 // the legacy report format. All eleven PDFs match the reviewed isolated proof.
 const metadataFooterCases=[
 {name:'recognized All metadata above table and facility-bound full footer',options:{},accepted:true,unit:'East Wing',room:'0007B'},
 {name:'bounded date metadata above table and full footer without watermark',options:{dateRange:'10/01/2026 - 10/23/2026',watermark:false},accepted:true,unit:'East Wing',room:'0007B'},
 {name:'metadata-looking unknown column at actual heading baseline',options:{metadataY:670},accepted:false},
 {name:'ordinary unknown column remains rejected',options:{unknownHeader:true},accepted:false},
 {name:'wrong-facility full footer remains unclassified',options:{footerFacility:'Other Test Building'},accepted:false},
 {name:'unknown text after full footer remains rejected',options:{footerExtra:' Unclassified extra value'},accepted:false},
 {name:'same footer wording outside footer zone is not ignored',options:{footerY:100},accepted:false},
 {name:'standalone sample watermark is not a footer exception',options:{watermarkOnly:true},accepted:false},
 {name:'opaque mixed-alphanumeric combined text remains intact',options:{room:'A1West 001B'},accepted:true,unit:null,room:'A1West 001B'},
 {name:'opaque letter-only room remains intact',options:{room:'LetterOnly'},accepted:true,unit:null,room:'LetterOnly'},
 {name:'numeric room leading zeros remain intact',options:{room:'0007'},accepted:true,unit:null,room:'0007'}
];
 for(const c of metadataFooterCases){
  const result=await p.evaluate(async bytes=>PccIncidentParser.parse(window.pdfjsLib,new Uint8Array(bytes)),Array.from(fixtures.metadataFooterIncident(c.options)));
  const label='PDF metadata/footer boundary '+c.name;
  check(label+' structural acceptance',!result.meta.warnings.some(w=>/^V[15]:/.test(w)),c.accepted);
  check(label+' record count',result.records.length,1);
  check(label+' printed and parsed totals',result.meta.sections,[{name:'Witnessed Fall',printed:1,parsed:1,match:true}]);
  if(c.accepted){
   check(label+' complete source fields',result.records,[expectedRecord('TESTRES01',c.options.room||'East Wing 0007B',c.unit,c.room)]);
   check(label+' declared date range',result.meta.filters.dateRange,c.options.dateRange||'All');
   check(label+' declared facility',result.meta.facility,c.options.facility||'Test Building 01');
  }else check(label+' unclassified geometry warning',result.meta.warnings.some(w=>/^V1:/.test(w)),true);
 }
 // The same identifier/location matrix crosses both actual spreadsheet formats.
 // The numeric cell's display format is intentional: raw numeric 12 must read
 // as source identifier 000012, while text case and punctuation remain exact.
 await p.locator('#boardxlsx').evaluate(b=>b.click());await p.waitForFunction(()=>!!window.XLSX);
 async function workbook(format,options={}){const spec=fixtures.sheet(options);return {name:'test-report.'+format,mimeType:format==='xls'?'application/vnd.ms-excel':'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',buffer:Buffer.from(await p.evaluate(({format,spec,numeric})=>{const w=XLSX.utils.book_new(),sh=XLSX.utils.aoa_to_sheet(spec.rows);if(numeric){const address=XLSX.utils.encode_cell({r:spec.row,c:spec.idCell});sh[address]={t:'n',v:12,z:'000000'};}XLSX.utils.book_append_sheet(w,sh,'Test reports');return Array.from(new Uint8Array(XLSX.write(w,{type:'array',bookType:format==='xls'?'biff8':'xlsx'})));},{format,spec,numeric:options.id==='000012'}))};}
 for(const format of ['xls','xlsx'])for(const id of ids){await open(empty);await put(await workbook(format,{id,reordered:true,unit:'01a-West',room:'00b- A',floor:'B2-00a'}));const data=await snapshot();check(format+' opaque identifier and exact source fields '+ids.indexOf(id),data.falls.map(f=>({resident:f.resident,id:f.residentId,unit:f.unit,room:f.roomCode,roomRaw:f.roomRaw,location:f.location,date:f.dateTime,section:f.section,number:f.incidentNumber,status:f.reportStatus,during:f.injuryDuring})),[{resident:'Test, Resident 01',id,unit:'01a-West',room:'00b- A',roomRaw:'00b- A',location:'Hallway A1',date:'2026-10-23T14:30:00',section:'Witnessed Fall',number:'42',status:'closed',during:['Bruise']}]);}
 // A separately declared expected scope verifies spreadsheet metadata too.
 const box={Date};vm.createContext(box);vm.runInContext(build.scripts[0],box);for(const name of ['parseReportClock','spreadsheetIncidentKey','xlsCellY','xlsParseRows'])vm.runInContext(build.fn(name),box);
 check('Excel alphanumeric floor scope',box.xlsParseRows(fixtures.sheet({floor:'B2-00a'}).rows).meta.filters.floor,'B2-00a');
 // Keep the working file and selected-handle contents byte-exact when any part
 // of a batch is unreadable, incomplete, unsupported or disagrees by identity.
 await open(empty);await put(pdfFile({room:'Unit A Room 1'}));const baseline=await snapshot();
 await p.evaluate(data=>{window.__disk={text:JSON.stringify(data),writes:0};const h={name:'lodestone-commons-test.json',queryPermission:async()=>'granted',requestPermission:async()=>'granted',getFile:async()=>new File([__disk.text],'lodestone-commons-test.json',{lastModified:__disk.writes}),createWritable:async()=>{let value;return {write:async t=>value=t,close:async()=>{__disk.text=value;__disk.writes++;},abort:async()=>{}};}};window.showOpenFilePicker=async()=>[h];},baseline);
 await p.locator('#dfopen').evaluate(b=>b.click());await p.waitForFunction(()=>document.querySelector('#dftext').textContent.startsWith('Saving to'));const disk=await p.evaluate(()=>__disk.text);
 const cases=[['unknown PDF page',pdfFile({id:'TESTRES02',unknownPage:true})],['unreadable physical PDF page',pdfFile({id:'TESTRES02',blankPage:true})],['unknown PDF column',pdfFile({id:'TESTRES02',floorColumn:true})],['missing PDF total',pdfFile({id:'TESTRES02',omitTotal:true})],['empty PDF identifier',pdfFile({id:''})],['PDF identifier narrative suffix',pdfFile({id:'TESTRES02) Test suffix (TESTRES03'})],['unreadable PDF',{name:'test-broken.pdf',mimeType:'application/pdf',buffer:Buffer.from('%PDF-unreadable')}],['incomplete XLS',await workbook('xls',{id:'TESTRES02',missingId:true})],['unclassified XLSX row',await workbook('xlsx',{id:'TESTRES02',unknownRow:true})],['identity-disagreeing PDF/XLSX',[pdfFile({id:'TESTRES02'}),await workbook('xlsx',{id:'TESTRES03',floor:'All'})]]];
 for(const [label,files] of cases){
  // Reset between cases so a deliberately reproduced old acceptance defect
  // cannot contaminate the independent rollback assertions in later cases.
  await open(baseline);await p.evaluate(data=>{__disk.text=JSON.stringify(data);__disk.writes=0;},baseline);await p.locator('#dfopen').evaluate(b=>b.click());await p.waitForFunction(()=>document.querySelector('#dftext').textContent.startsWith('Saving to'));
  await put(files);check('atomic rejection notice '+label,(await p.locator('#notices').innerText()).includes('Import stopped'),true);check('atomic working contents '+label,await snapshot(),baseline);check('atomic disk contents '+label,await p.evaluate(()=>__disk.text),disk);check('atomic disk writes '+label,await p.evaluate(()=>__disk.writes),0);
 }
 check('browser has no application errors',errors,[]);
 console.log(JSON.stringify({checks,passed:checks-failures.length,failed:failures.length,failures,inputs:'Authored synthetic PDFs, BIFF8 XLS and XLSX only; no original reports read.',browser:await browser.version()}));
 if(failures.length)process.exitCode=1;
 }finally{await browser.close();}})().catch(e=>{console.error(e.stack);process.exitCode=1;});
