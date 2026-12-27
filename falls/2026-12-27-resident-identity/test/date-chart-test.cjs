'use strict';
const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),vm=require('node:vm');
const packaged=fs.existsSync(path.join(__dirname,'build-source.cjs'))?require('./build-source.cjs'):null;
const file=process.env.FALLS_DATE_TEST_HTML||packaged?.file||path.resolve(__dirname,'../../ivlive/application-source/dist/Lodestone_Falls_RELEASE.html');
const html=fs.readFileSync(file,'utf8'),scripts=[...html.matchAll(/<script\b[^>]*>([\s\S]*?)<\/script>/g)].map(m=>m[1]);
assert.equal(scripts.length,4);const app=scripts[3];
function fn(name){
 const m=new RegExp('^(?:  )?function '+name+'\\(','m').exec(app);assert(m,'Missing '+name);
 const brace=app.indexOf('{',m.index),start=m.index;let depth=0,quote='',escaped=false,comment='';
 for(let i=brace;i<app.length;i++){
  const c=app[i],next=app.slice(i,i+2);
  if(comment==='//'){if(c==='\n')comment='';continue;}
  if(comment==='/*'){if(next==='*/'){comment='';i++;}continue;}
  if(quote){if(escaped)escaped=false;else if(c==='\\')escaped=true;else if(c===quote)quote='';continue;}
  if(next==='//'||next==='/*'){comment=next;i++;continue;}
  if(c==='"'||c==="'"||c==='`'){quote=c;continue;}
  if(c==='{')depth++;else if(c==='}'&&!--depth)return app.slice(start,i+1);
 }
 throw Error('Unclosed '+name);
}
const plain=x=>JSON.parse(JSON.stringify(x));
function context(now='2026-11-14T18:50:00'){
 const fixed=new Date(now).getTime();class Clock extends Date{constructor(...args){super(...(args.length?args:[fixed]));}static now(){return fixed;}}
 const c={Date:Clock,esc:String,MONTHS:['Jan','Feb','Mar','Apr','May','Jun','Jul','Aug','Sep','Oct','Nov','Dec'],WEEKDAYS:['Sunday','Monday','Tuesday','Wednesday','Thursday','Friday','Saturday'],REVIEW_TITLES:{},store:{falls:[],audit:[]},SP:{user:'Test User'},verificationNamesEnabled:()=>true,verificationName:x=>x||'',ownersEnabled:()=>false,injuryDisplayLabel:x=>x,patternActionStatus:()=> 'Due'};
 vm.createContext(c);vm.runInContext(scripts[0],c);
 for(const name of ['historyField','historyValue','visibleHistoryEntry','fmtDT','workbookDateTime','activityCalendarDate','activityReportDate','noteShortDate','deadlineShortDate','deadlineDateTime','workbookValue','workbookSerial','displayDateParts','displayDate','displayDateTime','displayRecordedDate','displayRecordedDateTime','displayReportDate','displayHistoryValue','displayActionStatus','logDate','activityDescription','activityEntries','parseReportClock','runStamp','importRunDisplay','qPreparedBy','bucketLabel','trendAxis'])vm.runInContext(fn(name),c);
 return c;
}
let cases=0;const test=(name,run)=>{run();cases++;};
test('same-year dates suppress the year and old-year dates retain it, including New Year rollover',()=>{
 const c=context();assert.equal(c.displayDate('2026-11-14'),'Nov 14');assert.equal(c.displayDate('2023-08-03'),'Aug 3, 2023');
 const next=context('2027-01-01T12:00:00');assert.equal(next.displayDate('2026-12-31'),'Dec 31, 2026');assert.equal(next.displayDate('2027-01-01'),'Jan 1');
});
test('recorded deadlines and incident weekdays retain printed wall dates across extreme offsets',()=>{
 const c=context();assert.equal(c.displayRecordedDateTime('2026-11-14T00:30:00+14:00'),'Nov 14, 12:30 AM');assert.equal(c.displayRecordedDateTime('2026-11-14T23:30:00-12:00'),'Nov 14, 11:30 PM');
 assert.equal(c.logDate({dateTime:'2026-11-14T00:30:00+14:00',dateRaw:'11/14/26'}),'Sat, Nov 14');
 assert.equal(c.displayRecordedDateTime('2023-08-03T18:50:00+14:00'),'Aug 3, 2023, 6:50 PM');
});
test('invalid structured dates cannot leak numeric date text; report date-only values do not invent a time',()=>{
 const c=context();assert.equal(c.displayHistoryValue('admission','99/99/26'),'Date unavailable');assert.equal(c.displayReportDate('2026-11-14'),'Nov 14');assert.equal(c.displayReportDate('11/14/2026'),'Nov 14');assert.equal(c.displayRecordedDate('2026-02-30'),'');assert.equal(c.displayDateTime('unreadable'),'');
});
test('audit UI opts into readable dates while default workbook descriptions remain exact',()=>{
 const c=context(),fall={recordId:'TESTRES01|2026-11-10T18:50:00|witnessed_fall',resident:'Test, Resident 01',tasks:[]},action={action:'intervention_added',fallId:fall.recordId,at:'2026-11-14T10:42:00',by:'Test User',extra:{resident:fall.resident,fallDateTime:'2026-11-10T18:50:00',text:'Test intervention',source:'added'}};
 assert.equal(c.activityDescription(action,fall).details,'Test, Resident 01 · 11/10/26 6:50 PM · Test intervention · added');assert.equal(c.activityDescription(action,fall,true).details,'Test, Resident 01 · Nov 10, 6:50 PM · Test intervention · added');
 c.store={falls:[fall],audit:[action]};assert.equal(c.activityEntries()[0].details,c.activityDescription(action,fall).details);assert.equal(c.activityEntries(fall,true)[0].details,c.activityDescription(action,fall,true).details);
 assert.equal(c.workbookDateTime('2026-11-14T10:42:00'),'11/14/26 10:42 AM');assert.equal(c.noteShortDate('2023-08-03T12:00:00'),'8/3/23');
});
test('Excel keeps numeric recorded-calendar date/time cells independent of presentation formatting',()=>{
 const c=context(),value='2026-11-14T18:50:00+14:00';assert.deepEqual(plain(c.workbookSerial(value,'date')),{v:46340,format:'date'});assert.equal(c.workbookSerial(value,'time').format,'time');assert(Math.abs(c.workbookSerial(value,'time').v-1130/1440)<1e-10);assert(Math.abs(c.workbookSerial(value,'datetime').v-(46340+1130/1440))<1e-10);
});
test('chart domains preserve peak counts with two-to-five uniformly spaced integer gridlines',()=>{
 const c=context();for(const peak of [0,1,2,4,5,9,24,41,250,10000]){const axis=plain(c.trendAxis([0,peak,1]));assert.equal(axis.top,Math.max(2,peak));assert(axis.ticks.length>=2&&axis.ticks.length<=5);assert.equal(axis.ticks[0],0);assert(axis.ticks.every((tick,index)=>Number.isInteger(tick)&&tick<=axis.top&&(!index||tick-axis.ticks[index-1]===axis.step)));}
 assert.deepEqual(plain(c.trendAxis([0,1,0]).ticks),[0,1,2]);assert(!plain(c.trendAxis([24]).ticks).includes(24),'the exact top is not appended as an off-step gridline');
});
function rendered(counts){
 const c=context(),start=new Date('2026-11-14T00:00:00');start.setDate(start.getDate()-counts.length+1);const records=[];
 counts.forEach((n,i)=>{for(let j=0;j<n;j++){const d=new Date(start);d.setDate(d.getDate()+i);d.setHours(12,j,0,0);records.push({resident:'Test, Resident 01',residentId:'TESTRES01',dateTime:d.getFullYear()+'-'+String(d.getMonth()+1).padStart(2,'0')+'-'+String(d.getDate()).padStart(2,'0')+'T12:'+String(j).padStart(2,'0')+':00'});}});
 const elements={trendchart:{innerHTML:''},trendsub:{textContent:''},trendtitle:{textContent:'',title:''}};
 Object.assign(c,{SEC:{trend:'30'},analyticsWithTime:()=>records,analyticsAll:()=>false,analyticsLabel:()=> 'Falls',syncSec:()=>{},curWin:()=>({s:start.getTime()-1,e:c.Date.now()}),inSpan:(f,w)=>new Date(f.dateTime).getTime()>w.s&&new Date(f.dateTime).getTime()<=w.e,esc:x=>String(x),document:{getElementById:id=>elements[id]}});
 for(const name of ['autoBucket','bucketStart','bucketStep','bucketsFor','renderTrend'])vm.runInContext(fn(name),c);c.renderTrend();return elements.trendchart.innerHTML;
}
test('rendered sparse sample chart has month-named axes, 11px labels and no zero-median line',()=>{
 const svg=rendered(Array.from({length:30},(_,i)=>i%3===0?1:0));assert(svg.includes('Oct 16'));assert(!/median|stroke-dasharray/i.test(svg));assert(!svg.includes('font-size="10"'));assert(svg.includes('font-size="11"'));assert.match(svg,/over time: 10 falls/);
});
test('positive median remains the measured median and is labeled at 11px',()=>{
 const svg=rendered([2,2,2,2,2,2,2]);assert.match(svg,/stroke-dasharray="5 4"/);assert.match(svg,/data-trend-median-label[^>]*font-size="11"[^>]*>Median 2<\/text>/);assert.match(svg,/over time: 14 falls/);
});
test('time-of-day values contain only hour ranges with unchanged six-hour membership',()=>{
 const c=context(),declarations=app.slice(app.indexOf('  var TOD ='),app.indexOf('  function bdValues('));vm.runInContext(declarations,c);vm.runInContext(fn('bdValues'),c);
 for(const [hour,expected]of [[0,'12:00 AM to 6:00 AM'],[6,'6:00 AM to 12:00 PM'],[12,'12:00 PM to 6:00 PM'],[18,'6:00 PM to 12:00 AM']])assert.deepEqual(plain(c.bdValues({f:{dateTime:'2026-11-14T'+String(hour).padStart(2,'0')+':00:00'}},'tod')),[expected]);
});
test('QAPI prepared date follows the same style without changing period formatting',()=>{
 const c=context();assert.equal(c.qPreparedBy(),'Prepared by Test User, Nov 14, 6:50 PM');assert(!/\b\d{1,2}\/\d{1,2}\/\d{2}\b/.test(c.qPreparedBy()));
});
test('Import Run presentation handles partial metadata without changing raw source values',()=>{
 const c=context(),rows=[
  ['October 23, 2026','3:00 PM','Oct 23, 3:00 PM'],
  ['August 3, 2023','6:50 PM','Aug 3, 2023, 6:50 PM'],
  ['2026-11-14','','Nov 14'],
  ['', '3:00 PM','Date not recorded · 3:00 PM'],
  ['not a date','3:00 PM','Date unavailable · 3:00 PM'],
  ['2026-11-14','not a time','Nov 14 · Time unavailable'],
  ['', 'not a time','Date not recorded · Time unavailable'],
  ['2026-02-30','','Date unavailable'],
  ['', '', ''],
  ['2026-11-14','23:59:59 PST','Nov 14, 11:59 PM'],
  ['  November 14, 2026  ',' 4:00 AM EDT ','Nov 14, 4:00 AM']
 ];
 for(const[runDate,runTime,expected]of rows){const meta={runDate,runTime,runUser:'Test User',facility:'Lodestone Commons',sections:[{name:'Test section',printed:1,parsed:1}]},before=JSON.stringify(meta);assert.equal(c.importRunDisplay(meta),expected);assert.equal(JSON.stringify(meta),before,'every raw metadata field remains exact');}
 assert.equal(c.importRunDisplay(null),'');
});
console.log('PASS: '+cases+' date/chart presentation cases: same-year and old-year dates, recorded offsets, audit/workbook separation, real Excel serials, uniform integer grids, zero/positive median, hour-only groups and QAPI.');
