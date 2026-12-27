import test from 'node:test';
import assert from 'node:assert/strict';
import * as M from '../src/model.mjs';

function fixture(){
 const store=M.createStore({facility:{id:'TEST-PRN-127',name:'Lodestone Commons'}}),keys=[1,2].map(n=>M.residentKey(store.facility.id,`TESTRES0${n}`));
 keys.forEach((key,i)=>store.residents[key]={key,pccId:`TESTRES0${i+1}`,name:`Test, Resident 0${i+1}`,unit:'Test Unit',room:`0${i+1}`,longStay:false});store.coverage.behaviors=[{from:'2026-09-01',to:'2026-11-14'}];store.coverage.prn=[{from:'2026-08-29',to:'2026-11-14'}];return{store,keys};
}
function dose(store,extra={}){const row={key:`Test-dose-${store.prn.length+1}`,residentKey:Object.keys(store.residents)[0],date:'2026-11-14',time:'10:00',drugName:'Lorazepam',medicationKey:'lorazepam',psychotropicClass:'antianxiety',outcome:'Unknown',...extra};store.prn.push(row);return row;}
function order(store,extra={}){const row={residentKey:Object.keys(store.residents)[0],orderText:'Lorazepam 0.5 MG as needed for anxiety',drugName:'Lorazepam',medicationKey:'lorazepam',strength:'0.5 MG',frequency:'as needed',status:'Active',prn:true,psychotropicClass:'antianxiety',revisionDate:'2026-10-01',orderDate:'2026-10-01',snapshotDate:'2026-11-14',seenOn:['2026-11-14'],...extra};row.key=M.orderKey(row);store.orders.push(row);store.coverage.orders=M.mergeCoverage([...store.coverage.orders,{from:row.snapshotDate,to:row.snapshotDate}]);return row;}
function behavior(store,extra={}){const row={key:`Test-behavior-${store.behaviors.length+1}`,residentKey:Object.keys(store.residents)[0],date:'2026-11-14',time:'10:30',behaviors:['No Behaviors Observed'],interventions:[{name:'Provide Comfort',outcome:'Better'}],...extra};store.behaviors.push(row);return row;}
const period=(store,from='2026-11-08',to='2026-11-14')=>M.periodFor(store,{from,to});
const table=(store,range=period(store),residentKey=Object.keys(store.residents)[0])=>M.prnWeeklyTable(store,range,{residentKey});

test('hypnotic PRNs skip non-drug flags while the inherited PRN past14-day flag remains',()=>{
 const{store}=fixture(),d=dose(store,{drugName:'Zolpidem',medicationKey:'zolpidem',psychotropicClass:'hypnotic'});order(store,{drugName:'Zolpidem',medicationKey:'zolpidem',psychotropicClass:'hypnotic',orderText:'Zolpidem 5 MG as needed'});assert.equal(M.nonDrugFlag(store,d),null);const row=M.psychotropics(store).rows.find(row=>row.drugKey==='zolpidem');assert.ok(row.flags.some(flag=>flag.type==='prn14'&&flag.counted));assert.ok(!row.flags.some(flag=>flag.type==='non-drug'));assert.equal(table(store).rows[0].nonDrugApplicable,false);
});

test('an active current trazodone PRN for insomnia or sleep skips the check with whole-word case-insensitive matching',()=>{
 for(const summary of ['Trazodone 25 MG as needed for insomnia','Trazodone 25 MG for SLEEP.','Trazodone 25 MG (insomnia) as needed']){const{store}=fixture(),d=dose(store,{drugName:'Trazodone',medicationKey:'trazodone',psychotropicClass:'antidepressant'});order(store,{drugName:'Trazodone',medicationKey:'trazodone',psychotropicClass:'antidepressant',orderText:summary});assert.equal(M.nonDrugFlag(store,d),null,summary);}
});

test('non-sleep trazodone and lorazepam anxiety orders keep the same-shift flag',()=>{
 for(const [name,classification,summary]of [['Trazodone','antidepressant','Trazodone 25 MG as needed for anxiety'],['Lorazepam','antianxiety','Lorazepam 0.5 MG for anxiety']]){const{store}=fixture(),key=name.toLowerCase(),d=dose(store,{drugName:name,medicationKey:key,psychotropicClass:classification});order(store,{drugName:name,medicationKey:key,psychotropicClass:classification,orderText:summary});assert.ok(M.nonDrugFlag(store,d));}
});

test('sleep word fragments do not exempt a medication',()=>{
 for(const word of ['asleep','sleepiness','sleepless','insomniac']){const{store}=fixture(),d=dose(store,{drugName:'Trazodone',medicationKey:'trazodone',psychotropicClass:'antidepressant'});order(store,{drugName:'Trazodone',medicationKey:'trazodone',psychotropicClass:'antidepressant',orderText:`Trazodone 25 MG as needed ${word}`});assert.ok(M.nonDrugFlag(store,d),word);}
});

test('only a matching resident and current explicitly Active PRN order can supply the sleep-word exemption',()=>{
 for(const patch of [{residentKey:'other'}, {prn:false}, {status:'On hold'}, {status:'Discontinued'}, {status:''}, {drugName:'Sertraline',medicationKey:'sertraline'}]){const{store,keys}=fixture(),d=dose(store,{drugName:'Trazodone',medicationKey:'trazodone',psychotropicClass:'antidepressant'});order(store,{drugName:'Trazodone',medicationKey:'trazodone',psychotropicClass:'antidepressant',orderText:'Trazodone 25 MG as needed for insomnia',...patch,...(patch.residentKey?{residentKey:keys[1]}:{})});assert.ok(M.nonDrugFlag(store,d),JSON.stringify(patch));}
 const{store}=fixture(),d=dose(store,{drugName:'Trazodone',medicationKey:'trazodone',psychotropicClass:'antidepressant'});order(store,{drugName:'Trazodone',medicationKey:'trazodone',psychotropicClass:'antidepressant',orderText:'Trazodone 25 MG as needed for sleep',snapshotDate:'2026-10-01',seenOn:['2026-10-01']});store.coverage.orders.push({from:'2026-11-14',to:'2026-11-14'});assert.ok(M.nonDrugFlag(store,d));
});

test('without an Order Listing only the hypnotic class supplies the sleep exemption',()=>{
 const{store}=fixture();assert.ok(M.nonDrugFlag(store,dose(store,{drugName:'Trazodone for sleep',medicationKey:'trazodone',psychotropicClass:'antidepressant'})));assert.equal(M.nonDrugFlag(store,dose(store,{drugName:'Zolpidem',medicationKey:'zolpidem',psychotropicClass:'hypnotic'})),null);
});

test('the non-drug hover explains timing and sleep exclusions',()=>{
 const{store}=fixture(),flag=M.nonDrugFlag(store,dose(store));assert.equal(flag.hover,'CMS Appendix PP: non-drug approaches are considered first unless contraindicated. Check for an earlier intervention on the same shift. Review eMAR and notes for timing or additional documentation. Sleep medications are not checked.');
});

test('weekly dose counts include every same-day administration in stable date/time order',()=>{
 const{store}=fixture();dose(store,{time:'18:00'});dose(store,{time:'09:00'});dose(store,{time:'09:00'});const output=table(store),row=output.rows[0];assert.deepEqual(output.weeks,['2026-11-08']);assert.equal(output.total,3);assert.equal(row.total,3);assert.equal(row.weeks[0].count,3);assert.deepEqual(row.weeks[0].doses.map(d=>d.time),['09:00','09:00','18:00']);assert.equal(row.weeks[0].nonDrug.value,3);assert.equal(row.weeks[0].nonDrug.checked,3);
});

test('PRN rows group by generic drug, sort by name and stay resident scoped',()=>{
 const{store,keys}=fixture();dose(store,{drugName:'Trazodone',medicationKey:'trazodone',psychotropicClass:'antidepressant'});dose(store,{drugName:'Lorazepam 1 MG'});dose(store,{drugName:'Lorazepam 0.5 MG'});dose(store,{residentKey:keys[1],drugName:'Buspirone',medicationKey:'buspirone'});const output=table(store);assert.deepEqual(output.rows.map(r=>r.drugKey),['lorazepam','trazodone']);assert.deepEqual(output.rows.map(r=>r.total),[2,1]);assert.equal(output.total,3);assert.equal(table(store,period(store),keys[1]).total,1);
});

test('weeks with no doses show zero while all-uncovered doses show null with the exact not-checked hover',()=>{
 const{store}=fixture();store.coverage.behaviors=[{from:'2026-11-08',to:'2026-11-14'}];dose(store,{date:'2026-11-01'});dose(store,{date:'2026-11-02'});const row=table(store,period(store,'2026-11-01')).rows[0];assert.deepEqual(row.weeks.map(w=>w.count),[2,0]);assert.equal(row.weeks[0].nonDrug.value,null);assert.equal(row.weeks[0].nonDrug.uncheckable,2);assert.equal(row.weeks[0].nonDrug.hover,'Not checked. No Behavior report covers these days.');assert.equal(row.weeks[1].nonDrug.value,0);assert.equal(row.nonDrugTotal.value,null);
});

test('mixed coverage shows the flagged checked-dose count and the number not checked',()=>{
 const{store}=fixture();store.coverage.behaviors=[{from:'2026-11-09',to:'2026-11-14'}];dose(store,{date:'2026-11-08'});dose(store,{date:'2026-11-09'});const result=table(store).rows[0].weeks[0].nonDrug;assert.equal(result.value,1);assert.equal(result.count,1);assert.equal(result.checked,1);assert.equal(result.uncheckable,1);assert.match(result.hover,/1 dose was not checked because no Behavior report covers these days\./);
});

test('sleep, pain and nonpsychotropic medications retain doses without a non-drug row',()=>{
 const{store}=fixture();dose(store,{drugName:'Zolpidem',medicationKey:'zolpidem',psychotropicClass:'hypnotic'});dose(store,{drugName:'Test pain medication',medicationKey:'test pain',pain:true});dose(store,{drugName:'Acetaminophen',medicationKey:'acetaminophen',psychotropicClass:null});for(const row of table(store).rows){assert.equal(row.total,1);assert.equal(row.nonDrugApplicable,false);assert.equal(row.nonDrugTotal,null);assert.equal(row.weeks[0].nonDrug,null);}
});

test('a condensed intervention between two doses supports only the second',()=>{
 const{store,keys}=fixture();dose(store,{time:'09:00'});dose(store,{time:'14:00'});store.behaviors.push({key:'Test-condensed',residentKey:keys[0],date:'2026-11-14',unit:'Test Unit',room:'01',condensed:true,count:4,interventionDetails:[{time:'10:00',interventions:[{name:'Provide Comfort',outcome:'Better'}]}]});const result=table(store).rows[0].nonDrugTotal;assert.equal(result.value,1);assert.equal(result.checked,2);assert.equal(result.uncheckable,0);
});

test('overnight partial coverage stays uncheckable unless an actual same-shift attempt is present',()=>{
 const{store}=fixture();store.coverage.behaviors=[{from:'2026-11-09',to:'2026-11-14'}];dose(store,{date:'2026-11-09',time:'01:00'});assert.equal(table(store).rows[0].nonDrugTotal.value,null);behavior(store,{date:'2026-11-09',time:'00:30'});const result=table(store).rows[0].nonDrugTotal;assert.equal(result.value,0);assert.equal(result.checked,1);
});

test('missing dose time cannot invent a shift or a checked-zero result',()=>{
 const{store}=fixture();dose(store,{time:''});const result=table(store).rows[0].nonDrugTotal;assert.equal(result.value,null);assert.equal(result.uncheckable,1);assert.match(result.hover,/dose time or report coverage is unavailable/);
});

test('status-paused flags retain their existing counted state while the table counts observed flagged doses',()=>{
 const{store}=fixture(),d=dose(store);order(store,{status:'On hold'});const flag=M.nonDrugFlag(store,d);assert.ok(flag);assert.equal(flag.counted,false);assert.equal(flag.tone,'grey');assert.equal(table(store).rows[0].nonDrugTotal.value,1);
});

test('table queries return independent dose copies and leave all source facts and manual marks unchanged',()=>{
 const{store}=fixture();dose(store);const before=JSON.stringify(store),output=table(store);output.rows[0].doses[0].drugName='Test changed copy';output.rows[0].weeks[0].doses[0].date='2026-01-01';assert.equal(JSON.stringify(store),before);assert.deepEqual(M.prnWeeklyTable(store,period(store),{residentKey:'TEST-ABSENT'}).rows,[]);
});

test('All dates includes earlier PRN coverage but retains the Behavior-through anchor and numeric periods',()=>{
 const{store}=fixture();store.coverage.prn=[{from:'2026-09-02',to:'2026-11-14'}];const before=Object.fromEntries(['7','30','90'].map(value=>[value,M.periodFor(store,value)]));assert.equal(M.periodFor(store,'all').from,'2026-09-01');store.coverage.prn=[{from:'2026-08-29',to:'2026-11-30'}];dose(store,{date:'2026-08-29'});dose(store,{date:'2026-08-30'});const all=M.periodFor(store,'all');assert.equal(all.from,'2026-08-29');assert.equal(all.to,'2026-11-14');assert.deepEqual(Object.fromEntries(['7','30','90'].map(value=>[value,M.periodFor(store,value)])),before);assert.deepEqual(table(store,all).weeks,M.weeklyTable(store,all).weeks);assert.equal(table(store,all).rows[0].nonDrugTotal.value,null);assert.equal(table(store,all).total,2);
});

test('future-only PRN coverage cannot move the All dates end or earliest existing Behavior date',()=>{
 const{store}=fixture();store.coverage.prn=[{from:'2026-11-15',to:'2026-12-01'}];const all=M.periodFor(store,'all');assert.equal(all.from,'2026-09-01');assert.equal(all.to,'2026-11-14');
});

test('explicit PRN-only history periods show doses without creating Behavior-covered zeros or changing dashboard defaults',()=>{
 const{store}=fixture();store.coverage.behaviors=[];store.coverage.prn=[{from:'2026-11-01',to:'2026-11-14'}];dose(store,{date:'2026-11-05'});assert.equal(M.periodFor(store).from,null);const range=period(store,'2026-11-01'),output=table(store,range);assert.equal(range.days.length,14);assert.equal(output.total,1);assert.equal(output.rows[0].nonDrugTotal.value,null);assert.ok(M.dailySeries(store,range).days.every(day=>day.value===null));assert.equal(M.periodFor(store,'all').from,null);
});

test('model dates use month names and the browser current year rather than the report year',t=>{
 const ActualDate=globalThis.Date;class FixedDate extends ActualDate{constructor(...args){super(...(args.length?args:['2026-12-19T12:00:00Z']));}static now(){return ActualDate.parse('2026-12-19T12:00:00Z');}}
 globalThis.Date=FixedDate;t.after(()=>{globalThis.Date=ActualDate;});assert.equal(M.shortDate('2026-11-14'),'Nov 14');assert.equal(M.shortDate('2025-11-14'),'Nov 14, 2025');assert.equal(M.shortDate('2027-01-02'),'Jan 2, 2027');assert.equal(M.shortDate('bad'),'-');const{store}=fixture();store.coverage.behaviors=[{from:'2025-11-01',to:'2025-11-14'}];store.coverage.prn=[];assert.equal(M.coverageSummary(store).text,'Behaviors through Nov 14, 2025 \u00b7 Orders not added \u00b7 PRN not added \u00b7 Alerts not added');
});
