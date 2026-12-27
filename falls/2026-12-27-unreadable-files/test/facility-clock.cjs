const assert=require('node:assert/strict'),vm=require('node:vm'),build=require('./build-source.cjs'),box={};vm.runInNewContext(build.scripts[0],box);const c=box.FacilityClock;
for(const [fall,hours,due] of [
 ['2026-10-31T22:30:00',8,'2026-11-01T06:30:00'],
 ['2026-03-07T12:00:00',24,'2026-03-08T12:00:00'],
 ['2026-11-01T01:30:00-05:00',1,'2026-11-01T02:30:00-05:00'],
 ['2026-12-31T23:30:00Z',8,'2027-01-01T07:30:00Z'],
 ['2028-02-28T12:00:00+12:00',24,'2028-02-29T12:00:00+12:00']]){
 assert.equal(c.addHours(fall,hours),due);
 const schedule=box.FollowupModel.slots(fall,{version:1,everyHours:hours,forHours:hours});assert.equal(schedule[0].due,due);
 assert.equal(box.NeuroTasks.initial({dateTime:fall,typeCode:'unwitnessed_fall'},'yes',hours,false).find(t=>t.key==='neuro_sheet').due,due);
 const store={tracking:'on',followupSettings:{version:1,defaults:[{id:'custom',name:'Lodestone Commons follow-up',instructions:'',deadlineValue:hours,deadlineUnit:'hours'}],taskNames:{}}},f={dateTime:fall,typeCode:'witnessed_fall',tasks:[]};box.FollowupModel.apply(store,[f],'Reviewer','2026-11-05T12:00:00Z');assert.equal(f.tasks[0].due,due);const original=JSON.stringify(f.tasks);box.FollowupModel.apply(store,[f],'Reviewer','2026-11-05T12:00:00Z');assert.equal(JSON.stringify(f.tasks),original,'issued deadline stays unchanged');
}
assert.equal(c.short('2026-11-02T03:30:00Z'),'11/2');assert.equal(c.display('2026-11-02T03:30:00Z'),'11/2/26 3:30 AM');assert.equal(c.addHours('2026-03-08T02:30:00',0),'2026-03-08T02:30:00','calendar text does not require DST zone lookup');
for(const bad of ['2026-02-30T12:00:00','2026-11-05T25:00:00','2026-11-05T12:00:00+25:00'])assert.throws(()=>c.calendar(bad));
const ctx={FacilityClock:c,esc:s=>s,Date};require('./date-presentation-context.cjs')(build,ctx,{now:"2026-11-14T17:00:00Z"});vm.runInNewContext([build.fn('taskHasDeadline'),build.fn('taskDay'),build.fn('taskPastDue'),build.fn('taskOnTime'),build.fn('deadlineShortDate'),build.fn('deadlineDateTime'),build.fn('taskDueHtml')].join('\n'),ctx);assert.match(ctx.taskDueHtml({due:'2026-11-02T03:30:00Z',status:'open'}),/>Nov 2<\/time>/);assert.match(ctx.taskDueHtml({due:'2026-11-02T03:30:00Z',status:'open'}),/Nov 2, 3:30 AM/);
console.log('PASS: recorded-calendar arithmetic and labels, DST boundaries, offsets, year/leap rollover, generated neuro/scheduled/custom tasks and preserved issued deadlines. Viewer TZ='+Intl.DateTimeFormat().resolvedOptions().timeZone);
const legacy={FacilityClock:c,getShifts:()=>[{start:6},{start:14},{start:22}],CONFIG:{slot1IncludesFallShift:true}};vm.runInNewContext(build.fn('legacySlotDueTimes'),legacy);const oldSlots=legacy.legacySlotDueTimes('2026-10-31T23:30:00-04:00');assert.equal(oldSlots[0].due,'2026-11-01T06:00:00-04:00');assert.equal(oldSlots[8].due,'2026-11-03T22:00:00-04:00');
const day=new Date(),today=day.getFullYear()+'-'+String(day.getMonth()+1).padStart(2,'0')+'-'+String(day.getDate()).padStart(2,'0'),todayTask={key:'careplan',status:'open',due:today+'T23:59:00-12:00'},fall={dateTime:today+'T12:00:00',tasks:[todayTask]};const queue={Date,store:{liveSince:'2020-01-01'},trackingOn:()=>true,isFallRecord:()=>true,followupTasks:f=>f.tasks};vm.runInNewContext(build.fn('taskHasDeadline')+'\n'+build.fn('taskDay')+'\n'+build.fn('taskPastDue')+'\n'+build.fn('followupSummary')+'\n'+build.fn('followupQueueTasks'),queue);assert.equal(queue.followupSummary(fall).today,1,'Due today uses printed date, even if offset conversion changes the device date');assert.equal(queue.followupQueueTasks(fall,'today').length,1,'queue and tile agree');
