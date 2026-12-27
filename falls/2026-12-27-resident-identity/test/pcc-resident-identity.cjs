'use strict';
// Exact identifiers and conservative legacy-review reads, using only Test data.
const assert=require('node:assert/strict'),vm=require('node:vm');
const {chromium}=require('playwright'),{pathToFileURL}=require('node:url');
const build=require('./build-source.cjs'),saved=require('./saved-controls.cjs');
const plain=x=>x===undefined?undefined:JSON.parse(JSON.stringify(x));let checks=0;
function check(label,actual,expected){assert.deepEqual(plain(actual),plain(expected),label);checks++;}
const review={at:'2026-10-23T16:00:00Z',by:'Test User',through:'2026-10-23T14:30:00',changed:'Test legacy review 01.'};
const note={at:'2026-10-23T16:00:00Z',by:'Test User',found:'Test legacy note 01.',recordIds:['test-01']};
const box={Date,store:{falls:[{residentId:'abc001'}],repeatReviews:{'id:ABC001':[review]},worksheet:{'pattern:repeat-circumstances:id:ABC001':note}}};vm.createContext(box);
for(const name of ['incidentResidentKey','residentLegacyAlias','residentReviewStorageKey','residentWorksheetKey','residentWorksheetNote','repeatHistory','fkey','spreadsheetKeyParts','incidentTypeKey','excelMatch'])vm.runInContext(build.fn(name),box);
check('source-case identity',box.incidentResidentKey({residentId:'abc001'}),'id:abc001');
check('leading zeros and punctuation identity',box.incidentResidentKey({residentId:'001a-2/3|X'}),'id:001a-2/3|X');
check('unique legacy review remains readable',box.repeatHistory('id:abc001'),[review]);
check('unique legacy worksheet note remains readable',box.residentWorksheetNote('pattern:repeat-circumstances:id:abc001'),note);
check('new review uses stable exact namespace',box.residentReviewStorageKey('id:abc001'),'id-exact:abc001');
check('new worksheet uses stable exact namespace',box.residentWorksheetKey('pattern:repeat-circumstances:id:abc001'),'pattern:repeat-circumstances:id-exact:abc001');
const oldReviews=JSON.stringify(box.store.repeatReviews),oldNotes=JSON.stringify(box.store.worksheet);box.store.falls.push({residentId:'ABC001'});
for(const key of ['id:abc001','id:ABC001']){check('ambiguous legacy review is not attributed '+key,box.repeatHistory(key),[]);check('ambiguous legacy worksheet is not attributed '+key,box.residentWorksheetNote('pattern:repeat-circumstances:'+key),undefined);}
check('ambiguous review preserved byte-for-byte',JSON.stringify(box.store.repeatReviews),oldReviews);check('ambiguous worksheet preserved byte-for-byte',JSON.stringify(box.store.worksheet),oldNotes);
box.store.repeatReviews['id-exact:abc001']=[{...review,changed:'Test exact review 02.'}];box.store.worksheet['pattern:repeat-circumstances:id-exact:abc001']={...note,found:'Test exact note 02.'};
check('exact review is isolated from uppercase peer',box.repeatHistory('id:ABC001'),[]);check('exact review stays assigned',box.repeatHistory('id:abc001')[0].changed,'Test exact review 02.');
box.store.falls.pop();check('exact review key stays stable after peer removed',box.repeatHistory('id:abc001')[0].changed,'Test exact review 02.');check('exact worksheet key stays stable after peer removed',box.residentWorksheetNote('pattern:repeat-circumstances:id:abc001').found,'Test exact note 02.');
for(const [key,inc,expected] of [
 ['TEST|202610231430|202610231430|42','42',{id:'TEST|202610231430',stamp:'202610231430',base:'TEST|202610231430|202610231430'}],
 ['TEST|202610231430','202610231430',{id:'TEST',stamp:'202610231430',base:'TEST|202610231430'}],
 ['TEST|202610231430|202610231430','202610231430',{id:'TEST',stamp:'202610231430',base:'TEST|202610231430'}]
])check('spreadsheet suffix grammar '+checks,box.spreadsheetKeyParts(key,inc),expected);
const date='2026-10-23T14:30:00',first={residentId:'TESTRES01',dateTime:date,section:'Witnessed Fall'},second={residentId:'TESTRES01|202610231430',dateTime:date,section:'Witnessed Fall'};
box.store={falls:[first,second],excelData:{'TESTRES01|202610231430|42':{inc:'42',type:'Witnessed Fall',status:'Closed'},'TESTRES01|202610231430|202610231430|43':{inc:'43',type:'Witnessed Fall',status:'In Progress'}}};
check('pipe-containing ID cannot prefix-match another resident',box.excelMatch(first).inc,'42');check('pipe-containing ID has exact row match',box.excelMatch(second).inc,'43');
(async()=>{const browser=await chromium.launch(process.env.PCC_COMPAT_BROWSER_CHANNEL?{channel:process.env.PCC_COMPAT_BROWSER_CHANNEL}:{});try{
 const ctx=await browser.newContext();await ctx.setOffline(true);const p=await ctx.newPage();p.on('dialog',d=>d.accept('Test User'));await require('./initial-save-prompt.cjs')(p);await p.clock.setFixedTime(new Date('2026-10-24T16:00:00Z'));
 await p.addInitScript(()=>{const original=URL.createObjectURL;URL.createObjectURL=function(blob){if(blob.type==='application/json')window.__json=blob.text();return original.call(URL,blob);};});await p.goto(pathToFileURL(build.file).href+'?b=community');
 const fall=(recordId,id,n)=>({recordId,resident:'Test, Resident 0'+n,residentId:id,dateTime:'2026-10-23T14:30:00',dateRaw:'10/23/26',timeRaw:'2:30 PM',section:'Witnessed Fall',typeCode:'witnessed_fall',injuryNoted:['Fracture'],narrative:{desc:'Test narrative 01.'},tasks:[],context:false});
 const data={format:'lodestone.falls',version:1,building:'community',tracking:'off',falls:[fall('test-01','abc001',1),fall('test-02','ABC001',2)],audit:[],excelData:{},repeatReviews:{'id:ABC001':[review]},worksheet:{'pattern:repeat-circumstances:id:ABC001':note}};
 const open=async value=>{await p.locator('#fileinput').setInputFiles({name:'lodestone-commons-test.json',mimeType:'application/json',buffer:Buffer.from(JSON.stringify(value))});await p.waitForFunction(()=>document.querySelector('#dftext').textContent.includes('lodestone-commons-test.json'));};
 const snapshot=async()=>{await saved.copy(p);return JSON.parse(await p.evaluate(()=>window.__json));};
 await open(data);await require('./layout-navigation.cjs').review(p);await p.locator('#pcc-identity-compatibility-notice').waitFor({state:'visible'});check('visible legacy review notice explains case ambiguity',await p.locator('#pcc-identity-compatibility-notice').innerText(),'Older resident reviews need confirmation: this file has resident IDs that differ only by letter case. The older shared reviews and notes are kept in the file and are not assigned to either resident. Review each resident separately.');
 await p.locator('#repbody [data-flag-list-toggle]').click();check('case-distinct residents appear in separate rows',await p.locator('#repbody [data-flag-row]').count(),2);
 const row=id=>p.locator('#repbody [data-flag-row="id:'+id+'"]');check('lowercase peer needs review',await row('abc001').locator('[data-col=reviewed]').innerText(),'-');check('uppercase peer needs review',await row('ABC001').locator('[data-col=reviewed]').innerText(),'-');
 await row('abc001').locator('td').first().click();await p.locator('#repbody [data-flag-mark="id:abc001"]').click();const updated=await snapshot();check('new review does not overwrite shared legacy history',updated.repeatReviews['id:ABC001'],data.repeatReviews['id:ABC001']);check('new review writes exact namespace',updated.repeatReviews['id-exact:abc001'].length,1);check('new review has no uppercase attribution',Object.hasOwn(updated.repeatReviews,'id-exact:ABC001'),false);check('old worksheet retained exactly',updated.worksheet,data.worksheet);
 await open(updated);await require('./layout-navigation.cjs').review(p);await p.locator('#repbody [data-flag-list-toggle]').click();check('exact review persists on reopened lower-case resident',(await row('abc001').locator('[data-col=reviewed]').innerText())!=='-',true);check('reopened uppercase resident stays unreviewed',await row('ABC001').locator('[data-col=reviewed]').innerText(),'-');check('legacy ambiguity notice persists after reopen',await p.locator('#pcc-identity-compatibility-notice').isVisible(),true);
 console.log(JSON.stringify({checks,passed:checks,failed:0,inputs:'Authored synthetic identities and review history only; no original reports read.',browser:await browser.version()}));
 }finally{await browser.close();}})().catch(e=>{console.error(e.stack);process.exitCode=1;});
