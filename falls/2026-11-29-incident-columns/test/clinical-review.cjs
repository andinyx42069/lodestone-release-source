const assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm'),path=require('node:path');
const html=fs.readFileSync(path.join(__dirname,'../'+require('./build-source.cjs').relative),'utf8'),source=[...html.matchAll(/<script\b[^>]*>([\s\S]*?)<\/script>/g)][3][1];
function fn(name){const start=source.indexOf('  function '+name+'(');assert(start>=0,name);const rest=source.slice(start),end=/\n  (?:function |var |\/\*)/.exec(rest.slice(1));return end?rest.slice(0,end.index+1):rest;}
let current=new Set();const now=Date.parse('2026-10-31T12:00:00Z');class Clock extends Date {static now(){return now;}}const box={Date:Clock,monitorNow:()=>now,isHistoricalPreview:()=>false,D7:7*86400000,D30:30*86400000,isFallRecord:f=>!!f.typeCode,liveAll:()=>[],trackingOn:()=>true,store:{liveSince:'2026-10-01T00:00:00Z'}};vm.createContext(box);vm.runInContext([...html.matchAll(/<script\b[^>]*>([\s\S]*?)<\/script>/g)][0][1],box);vm.runInContext(['majorInjuryInText','classifySeverity','headStatus','activeMonitorStart','inWindow','monitorFall','incidentResidentKey','repeatFallers'].map(fn).join('\n'),box);
const f=(text,injury=['None'])=>({typeCode:'witnessed_fall',narrative:{desc:text},injuryNoted:injury,sentToHosp:false});
for(const word of ['nose','nasal','eye','eyes','eyebrow','ear','ears','chin','forehead'])assert.equal(box.headStatus(f('Bruise on '+word)),'yes',word);
for(const word of ['ahead','near','research','headdress','earlier'])assert.equal(box.headStatus(f(word)),'silent',word+' must not match part of a word');
assert.equal(box.headStatus(f('No head strike.')),'negated');
assert.equal(box.majorInjuryInText('Physician confirmed a pathological hip fracture.'),false);assert.equal(box.majorInjuryInText('Confirmed pathologic fracture.'),false);assert.equal(box.majorInjuryInText('History of pathological fracture. Resident sustained a new traumatic hip fracture.'),true);assert.equal(box.majorInjuryInText('Possible fracture; evaluation pending.'),false);
for(const [fall,severity] of [[f('No injuries.'),'none'],[f('Arm bruising.',['Bruise']),'minor'],[f('New traumatic hip fracture.',['Fracture']),'major'],[f('Not yet assessed.',['not_documented']),'unknown']])assert.equal(box.classifySeverity(fall),severity);
for(const term of ['loss of consciousness','unconscious','unresponsive','altered level of consciousness']){assert.notEqual(box.classifySeverity(f('Resident '+term+' after fall.')),'major');assert.equal(box.classifySeverity(f('Resident sustained hip fracture and was '+term+'.',['Fracture'])),'major');}
const event=(id,date,rid='A')=>({recordId:id,dateTime:date+'T12:00:00Z',residentId:rid,resident:'Resident '+(rid==='A'?1:2),typeCode:'witnessed_fall'});
const a=event('a','2026-09-30'),b=event('b','2026-10-07'),c=event('c','2026-10-25'),d=event('d','2026-10-29');
assert.equal(box.repeatFallers([a,b]).length,0,'eight calendar dates do not fit a seven-date window');
assert.equal(box.repeatFallers([a,b,d]).length,1,'a selected fall can qualify from an earlier historical cluster');
assert.equal(box.repeatFallers([c,d]).length,1,'two falls within the current seven days');
assert.equal(box.repeatFallers([b,d]).length,0,'two within 30 days is below the three-fall default');
assert.equal(box.repeatFallers([c,{...d,residentId:'B'}]).length,0,'no cross-resident grouping');
assert.equal(box.repeatFallers([c,{...d,voided:{}}]).length,0);
assert.equal(box.repeatFallers([c,{...d,suspect:true}]).length,0);
assert.equal(box.repeatFallers([c,event('future','2026-11-01')]).length,0);
box.store.liveSince='2026-10-27T00:00:00Z';assert.equal(box.repeatFallers([c,d]).length,1,'repeat counts include imported falls before follow-up starts');
box.store.liveSince='2026-10-01T00:00:00Z';
assert.equal(box.monitorFall(event('edge','2026-10-02')),true,'30-day boundary is inclusive');
assert.equal(box.monitorFall({...event('edge','2026-10-02'),dateTime:'2026-10-02T03:59:59.999Z'}),false);
assert(html.includes('v1.20.11, effective October 1, 2026'));assert(html.includes('last checked October 30, 2026'));assert(html.includes('not completed MDS coding'));
console.log('PASS: added whole-word head terms, word-boundary false positives, negation, pathological/traumatic fractures, current-monitoring repeat thresholds, boundaries and resident isolation, current clinical source/version disclosure.');
for(const text of ['Denied head pain. Resident struck the head on the floor.','Resident struck the head on the floor. Denied head pain.','Denied head pain, but struck the head on the floor.','Denied head pain and struck the head on the floor.','Denied head pain followed by struck the head on the floor.']){
 const fall={...f(text),dateTime:'2026-10-23T14:30:00'};assert.equal(box.headStatus(fall),'conflicting');const tasks=box.NeuroTasks.initial(fall,box.headStatus(fall),72,false);assert.equal(tasks.length,1);assert.equal(tasks[0].key,'neuro_review','conflicting text asks the nurse rather than suppressing review');assert.equal(tasks[0].status,'open');
}
assert.equal(box.headStatus({...f('Denied head pain.'),narrative:{desc:'Denied head pain.',notes:'Struck the head on the floor.'}}),'conflicting');
assert.equal(box.headStatus(f('No head strike. Denies facial injury.')),'negated');

box.store.repeatFallThresholds={seven:3,thirty:4};assert.equal(box.repeatFallers([c,d]).length,0,'configured thresholds change current flags');box.store.repeatFallThresholds={seven:4,thirty:3};assert.equal(box.repeatFallers([b,c,d]).length,1,'30-day threshold works independently');delete box.store.repeatFallThresholds;for(const v of [{seven:1,thirty:3},{seven:2.5,thirty:3},{seven:2,thirty:10001},{seven:'2',thirty:3},[]])assert.throws(()=>box.RepeatFalls.validate({repeatFallThresholds:v}));
