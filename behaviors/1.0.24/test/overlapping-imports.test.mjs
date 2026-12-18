import assert from 'node:assert/strict';
import {test} from 'node:test';
import {File} from 'node:buffer';
import {createStore,dashboard,dailySeries,periodFor,realBehaviors,residentSummary} from '../src/model.mjs';
import {importReports} from '../src/imports.mjs';
import {buildGeometryDocument,behaviorPdfBytes} from './helpers/import-fixtures.mjs';

// The shared Jan 3 observation is on physical page 2 in the first report and
// page 1 in the second. Its source date and facts remain identical.
function windowPdf(pageIndexes,from,to,name){
  const document=buildGeometryDocument();
  document.pages=pageIndexes.map(index=>document.pages[index]);
  document.pageCount=document.pages.length;
  for(const page of document.pages)for(const item of page.textItems){
    if(item.text.startsWith('Date Range:'))item.text=`Date Range: ${from} - ${to}`;
  }
  return new File([behaviorPdfBytes(document)],name,{type:'application/pdf'});
}
function counts(store){
  const period=periodFor(store,'all'),dayCounts=dailySeries(store,period).days.map(day=>[day.date,day.value]);
  return {rows:store.behaviors.length,behaviors:store.behaviors.reduce((n,row)=>n+realBehaviors(row).length,0),
    dashboard:dashboard(store,period).behaviors,dayCounts,
    byResident:Object.keys(store.residents).sort().map(key=>[key,residentSummary(store,key,period).rows.reduce((n,row)=>n+realBehaviors(row).length,0)])};
}

test('actual PDF duplicate and overlapping date-range imports preserve the one-report known answer',async()=>{
  const original=createStore(),before=JSON.stringify(original);
  const full=new File([behaviorPdfBytes()],'Test full Jan 2-4.pdf',{type:'application/pdf'});
  const early=windowPdf([0,1],'01/02/2026','01/03/2026','Test Jan 2-3.pdf');
  const later=windowPdf([1,2],'01/03/2026','01/04/2026','Test Jan 3-4.pdf');
  const reference=await importReports(original,{behaviors:[full]});
  assert.equal(JSON.stringify(original),before,'the starting store is not mutated');
  assert.equal(reference.behaviors.length,4);
  assert.equal(counts(reference).behaviors,3,'Agitated and Pacing are two real selections, plus Refusing Care');
  assert.deepEqual(reference.coverage.behaviors,[{from:'2026-01-02',to:'2026-01-04'}]);

  const identicalTwice=await importReports(original,{behaviors:[full,full]});
  assert.deepEqual(identicalTwice,reference,'two identical actual PDFs in one batch retain exact source observations');
  const repeatedLater=await importReports(reference,{behaviors:[full]});
  assert.deepEqual(repeatedLater,reference,'a later identical actual-PDF import does not change the store');

  const earlyStore=await importReports(original,{behaviors:[early]});
  assert.equal(earlyStore.behaviors.length,3,'the earlier report genuinely omits the Jan 4 row');
  const sequential=await importReports(earlyStore,{behaviors:[later]});
  const combined=await importReports(original,{behaviors:[early,later]});
  for(const [label,store] of [['sequential',sequential],['one batch',combined]]){
    assert.deepEqual(store.coverage.behaviors,reference.coverage.behaviors,`${label}: merge the two declared overlapping ranges`);
    assert.deepEqual(store.behaviors,reference.behaviors,`${label}: shared Jan 3 facts retain their original observation key across physical page positions`);
    assert.deepEqual(counts(store),counts(reference),`${label}: dashboard, daily trend and resident counts match one full import`);
    assert.equal(new Set(store.behaviors.map(row=>row.key)).size,4,`${label}: no duplicate source keys`);
  }
  const repeatedOverlap=await importReports(sequential,{behaviors:[early,later]});
  assert.deepEqual(repeatedOverlap,sequential,'reimporting both overlapping reports remains idempotent');
});
