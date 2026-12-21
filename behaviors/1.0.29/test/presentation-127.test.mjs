import test from 'node:test';
import assert from 'node:assert/strict';
import {spawnSync} from 'node:child_process';
import {weekdayDate} from '../src/presentation.mjs';

const now=new Date('2026-12-19T12:00:00-05:00');

test('weekday date omits the current year and preserves the printed source day',()=>{
 assert.equal(weekdayDate('2026-11-14',{now}),'Sat, Nov 14');
 assert.equal(weekdayDate('2026-11-14T23:30:00-05:00',{now}),'Sat, Nov 14');
 assert.equal(weekdayDate('2026-01-01',{now}),'Thu, Jan 1');
});

test('weekday date includes a different past or future year',()=>{
 assert.equal(weekdayDate('2025-11-14',{now}),'Fri, Nov 14, 2025');
 assert.equal(weekdayDate('2027-11-14',{now}),'Sun, Nov 14, 2027');
});

test('weekday date uses the supplied current-year clock at the year boundary',()=>{
 assert.equal(weekdayDate('2026-12-31',{now:new Date('2026-12-31T12:00:00-05:00')}),'Thu, Dec 31');
 assert.equal(weekdayDate('2026-12-31',{now:new Date('2027-01-01T12:00:00-05:00')}),'Thu, Dec 31, 2026');
});

test('weekday date rejects missing or impossible calendar values and accepts leap day',()=>{
 for(const value of [null,undefined,'','not a date','2026-02-29','2026-04-31','2026-13-01','2026-1-01'])assert.equal(weekdayDate(value,{now}),'-');
 assert.equal(weekdayDate('2024-02-29',{now}),'Thu, Feb 29, 2024');
});

test('printed weekdays remain identical in different host timezones, including DST dates',()=>{
 const helper=new URL('../src/presentation.mjs',import.meta.url).href;
 const script=`import {weekdayDate} from ${JSON.stringify(helper)};const now=new Date('2026-07-01T12:00:00Z');process.stdout.write(JSON.stringify(['2026-03-08','2026-11-01','2026-11-14'].map(value=>weekdayDate(value,{now}))));`;
 for(const timezone of ['America/New_York','Pacific/Honolulu','Asia/Tokyo']){
  const child=spawnSync(process.execPath,['--input-type=module','-e',script],{encoding:'utf8',env:{...process.env,TZ:timezone}});
  assert.equal(child.status,0,child.stderr);assert.deepEqual(JSON.parse(child.stdout),['Sun, Mar 8','Sun, Nov 1','Sat, Nov 14']);
 }
});
