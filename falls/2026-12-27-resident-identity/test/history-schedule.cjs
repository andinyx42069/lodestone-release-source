const assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm');
const box={};vm.runInNewContext([...fs.readFileSync(require('node:path').join(__dirname,'../'+require('./build-source.cjs').relative),'utf8').matchAll(/<script\b[^>]*>([\s\S]*?)<\/script>/g)][0][1],box);
const m=box.FollowupModel,h=box.IncidentHistory,n=box.NeuroTasks,s=box.FallsSecurity,plain=x=>JSON.parse(JSON.stringify(x));
const store={format:'lodestone.falls',version:1,building:'community',falls:[],audit:[]};assert.deepEqual(plain(m.schedule(store)),{version:1,everyHours:8,forHours:72});
for(const [every,hours,count] of [[8,72,9],[12,72,6],[10,72,7],[1,30,30]]){
 m.setSchedule(store,every,hours);const schedule=m.schedule(store),slots=m.slots('2026-10-31T22:30:00-04:00',schedule);assert.equal(slots.length,count);
 slots.forEach((t,i)=>assert.equal(Date.parse(t.due)-Date.parse('2026-10-31T22:30:00-04:00'),(i+1)*every*3600000,'recorded offset timing across DST'));
 schedule.everyHours=99;assert.equal(m.schedule(store).everyHours,every,'returned schedule cannot mutate settings');
}
for(const [e,d] of [[0,72],[-1,72],[1,31],[8,4],[1.5,72],[8,8761],[NaN,72]]){const before=JSON.stringify(store);assert.throws(()=>m.setSchedule(store,e,d));assert.equal(JSON.stringify(store),before);}
const before={sentToHospital:false,injuryNoted:['Bruise'],mdsInjury:'minor',witnessed:'witnessed_fall',reportStatus:'open'},after={...before,sentToHospital:true,injuryNoted:['Fracture'],mdsInjury:'major'},meta={source:'pdf',importedAt:'2026-10-30T16:00:00Z',reportRunAt:'2026-10-29T16:00:00Z',reportRunDate:'October 29, 2026'};
const history=h.append([],before,after,meta);assert.deepEqual(plain(history.map(e=>e.field)),['sentToHospital','injuryNoted']);assert.equal(h.append(history,after,after,meta).length,2);
const back=h.append(history,after,before,meta);assert.equal(back.length,4);assert.deepEqual(plain(back.slice(0,2)),plain(history),'reversal appends, does not erase');assert.equal(history.length,2);
assert.equal(h.append([],{...before,reportStatus:null},{...before,reportStatus:'closed'},meta).length,0,'first known status is a baseline');
assert.equal(h.append([],{...before,injuryNoted:['Bruise','Skin Tear']},{...before,injuryNoted:['Skin Tear','Bruise']},meta).length,0);
const fall={recordId:'SYN',dateTime:'2026-10-31T22:30:00-04:00',typeCode:'witnessed_fall',followupSchedule:m.schedule(store),changeHistory:history,tasks:[]};store.falls=[fall];s.store(store);
const q=n.initial(fall,'silent',72,false)[0];assert.equal(q.due,null,'neuro decision is verification-only');const done=n.initial(fall,'yes',72,false).find(t=>t.key==='neuro_sheet');assert.equal(done.instructions,'Per your facility protocol.');assert.equal(Date.parse(done.due)-Date.parse(fall.dateTime),72*3600000);
for(const mutate of [v=>v.falls[0].changeHistory[0].field='unknown',v=>v.falls[0].changeHistory[0].from='false',v=>v.falls[0].changeHistory[0].importedAt='bad',v=>v.falls[0].changeHistory[0].reportRunAt='bad',v=>v.falls[0].changeHistory[0].source='remote',v=>v.falls[0].changeHistory[1].to=[{}],v=>v.falls[0].changeHistory[0].to='bad',v=>v.falls[0].followupSchedule.everyHours=0,v=>v.followupSettings.followupSchedule.forHours=1000,v=>v.falls[0].statusAsOfMs='bad']){const copy=plain(store);mutate(copy);assert.throws(()=>s.store(copy));}
const original=JSON.stringify(history);assert.throws(()=>h.append(Array(10000).fill(history[0]),before,after,meta));assert.equal(JSON.stringify(history),original,'capacity rejection never truncates history');
console.log('PASS: bounded building schedules, recorded-calendar deadlines across DST, independent snapshots, atomic setting rejection, append-only changes/reversals, idempotence, baseline statuses, retained earlier entries, strict saved-history validation and neuro timing/instructions.');
