'use strict';
const assert=require('node:assert/strict'),vm=require('node:vm'),build=require('./build-source.cjs');
const models={};vm.runInNewContext(build.scripts[0],models);
const plain=x=>JSON.parse(JSON.stringify(x)),checks=[];
function test(name,run){run();checks.push(name);}
const expectedDq="The imported report does not identify a predisposing factor. Review the record in PCC and document contributing factors supported by your assessment. If no factor has been identified, follow your facility's process for documenting the investigation.";
const definitions=models.ClinicalData.patterns.filter(x=>['shift','unwitnessed'].includes(x.id));
const box={ClinicalData:{patterns:definitions},plainText:x=>String(x),esc:x=>String(x),namedFalls:fs=>fs.map(f=>f.recordId).join(', ')};
vm.createContext(box);
for(const name of ['shiftIndexOf','shortHour','patternJoin','patBrief'])vm.runInContext(build.fn(name),box);
const a=build.app.indexOf('var PATTERN_RULES = ClinicalData.patterns.map('),z=build.app.indexOf('PATTERN_RULES.splice(',a);assert(a>=0&&z>a);
vm.runInContext(build.app.slice(a,z),box);vm.runInContext(build.fn('patternPresentation'),box);
const shifts=[{name:'Day',start:7},{name:'Evening',start:15},{name:'Night',start:23}];
const records=(n,h,p,type='witnessed_fall')=>Array.from({length:n},(_,i)=>({recordId:p+i,resident:'Fictional '+i,dateTime:'2026-11-01T'+String(h).padStart(2,'0')+':00:00',typeCode:type}));
function result(id,cur,prev,comparisonAvailable=true){const c={patterns:true,comparisonAvailable,shifts,cur,prev},rule=box.PATTERN_RULES.find(x=>x.id===id),items=rule.test(c);return {c,items,view:items.length?box.patternPresentation({id,title:rule.title,checks:[],items},c):null};}

test('shift share can rise while its count falls; heading names the share',()=>{
 const cur=[...records(5,16,'ce'),...records(5,8,'cd')],prev=[...records(40,16,'pe'),...records(60,8,'pd')],r=result('shift',cur,prev);
 assert.equal(r.items.length,1);assert.equal(r.view.title,'The share of falls on Evening shift increased');assert.equal(r.items[0].recordIds.length,5);assert.equal(r.items[0].rise,true);assert.match(r.items[0].line,/5 of 10 falls \(50%\), up from 40%/);assert.equal(prev.filter(f=>f.dateTime.includes('T16')).length,40);
});
test('combined heading preserves current majority and distinguishes the other shift share',()=>{
 const r=result('shift',[...records(12,8,'cd'),...records(8,16,'ce')],[...records(90,8,'pd'),...records(10,16,'pe')]);
 assert.equal(r.items.length,2);assert.equal(r.view.title,'Most falls are on Day shift, and the share on Evening shift increased');assert.equal(r.items.find(x=>x.patternName==='Evening').recordIds.length,8);assert.equal(r.items.find(x=>x.patternName==='Day').most,true);
});
test('multiple increased-share shift names retain plural grammar',()=>{
 const r=result('shift',[...records(5,8,'cd'),...records(5,16,'ce'),...records(2,0,'cn')],[...records(20,8,'pd'),...records(20,16,'pe'),...records(60,0,'pn')]);
 assert.equal(r.view.title,'The share of falls on Day and Evening shifts increased');
});
test('current-majority wording and comparison-coverage gates remain intact',()=>{
 const cur=[...records(6,8,'cd'),...records(4,16,'ce')],prev=[...records(60,8,'pd'),...records(40,16,'pe')];
 assert.equal(result('shift',cur,prev,false).view.title,'Most falls are on Day shift');
 assert.equal(result('shift',[...records(5,8,'a'),...records(5,16,'b')],[...records(60,8,'c'),...records(40,16,'d')],false).items.length,0);
 assert.equal(result('shift',[...records(4,16,'a'),...records(6,8,'b')],[...records(10,16,'c'),...records(90,8,'d')]).items.some(x=>x.patternName==='Evening'),false);
});
test('unwitnessed count reduction with increased share is described correctly',()=>{
 const r=result('unwitnessed',[...records(8,8,'cu','unwitnessed_fall'),...records(2,8,'cw')],[...records(60,8,'pu','unwitnessed_fall'),...records(40,8,'pw')]);
 assert.equal(r.items.length,1);assert.equal(r.view.title,'The share of unwitnessed falls increased');assert.equal(r.items[0].recordIds.length,8);assert.match(r.items[0].evidence,/8 of 10 falls \(80%\) unwitnessed, 60%/);
});
test('unwitnessed threshold, minimum count and coverage gate are unchanged',()=>{
 const cur=[...records(8,8,'u','unwitnessed_fall'),...records(2,8,'w')],exactPrev=[...records(65,8,'u','unwitnessed_fall'),...records(35,8,'w')],belowPrev=[...records(66,8,'u','unwitnessed_fall'),...records(34,8,'w')];
 assert.equal(result('unwitnessed',cur,exactPrev).items.length,1);assert.equal(result('unwitnessed',cur,belowPrev).items.length,0);assert.equal(result('unwitnessed',cur,exactPrev,false).items.length,0);assert.equal(result('unwitnessed',cur.slice(0,9),exactPrev).items.length,0);
});
test('matching current Sources groups use the same unwitnessed share title',()=>{
 const rows=models.ClinicalData.sources.filter(x=>x.group==='Patterns'&&x.heading==='The share of unwitnessed falls increased');assert.equal(rows.length,6);assert(!models.ClinicalData.sources.some(x=>x.heading==='Unwitnessed falls are increasing'));
});
test('actual tooltip and shared guidance ask for supported factors and investigation',()=>{
 const labels=build.app.match(/^  var DQ_LABELS = \{[\s\S]*?^  \};/m);assert(labels);
 vm.runInContext(labels[0]+'\n'+build.fn('reviewLine'),box);assert.equal(box.reviewLine({},'DQ7_no_factors'),expectedDq);assert(JSON.stringify(models.ClinicalData).includes(expectedDq));assert(!build.html.includes('Every fall has a cause: pick at least one in PCC'));
});
test('blank and None documentation flags and existing closure behavior are preserved',()=>{
 const review=models.IncidentReview;
 for(const factors of [{env:'',phys:'',sit:''},{env:'None',phys:'None',sit:'None'}]){const f={recordId:'fictional-dq',narrative:factors,tasks:[]};assert(review.raw(f).includes('DQ7_no_factors'));assert.throws(()=>review.answer(f,'DQ7_no_factors','dismiss','Reviewer','2026-11-18T12:00:00Z',review.codes));}
 assert(!review.raw({recordId:'fictional-factor',narrative:{env:'None',phys:'Gait imbalance',sit:'None'},tasks:[]}).includes('DQ7_no_factors'));
});
test('historical saved review wording and authorship are not rewritten',()=>{
 const saved={falls:[],worksheet:{'pattern:shift:Evening shift':{found:'Historical observation.',by:'Reviewer',at:'2026-10-10T12:00:00',segmentTitle:'Falls are increasing on Evening shift',recordIds:[]}},audit:[]},before=JSON.stringify(saved);
 models.FallsSecurity.store(saved);assert.equal(JSON.stringify(saved),before);assert.equal(plain(saved).worksheet['pattern:shift:Evening shift'].segmentTitle,'Falls are increasing on Evening shift');
});
console.log('PASS: '+checks.length+' wording cases; share/count counterexamples, comparison gates, Sources/tooltip, documentation flags and historical-note preservation ('+build.relative+').');
