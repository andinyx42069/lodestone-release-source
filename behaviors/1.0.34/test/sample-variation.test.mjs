import assert from 'node:assert/strict';
import {test} from 'node:test';
import {createSample} from '../src/sample.mjs';
import {validateStore,periodFor,dailySeries,dashboard,residentReviewList,psychotropics,residentKey} from '../src/model.mjs';

test('fictional sample includes covered quiet days, peaks and a visible final-week rise',()=>{
 const sample=createSample();validateStore(sample);
 assert.deepEqual(sample,validateStore(createSample()),'The same sample must regenerate deterministically after the same legacy-key derivation.');
 const days=dailySeries(sample,periodFor(sample)).days,counts=days.map(day=>day.value);
 assert.equal(counts.length,30);
 assert.ok(counts.every(Number.isInteger),'Every covered day has an actual numeric count.');
 assert.equal(Math.min(...counts),0);assert.equal(Math.max(...counts),8);
 assert.ok(new Set(counts).size>=7,'The chart must show genuinely varied daily counts.');
 assert.equal(counts.reduce((sum,value)=>sum+value,0),116);
 const total=values=>values.reduce((sum,value)=>sum+value,0);
 assert.ok(total(counts.slice(-7))>total(counts.slice(-14,-7)),'The final week rises above the preceding week.');
});

test('fictional sample charts real behaviors in every shift and category',()=>{
 const data=dashboard(createSample());
 assert.deepEqual(data.shiftBars.map(row=>row.name),['Day','Evening','Night']);
 assert.ok(data.shiftBars.every(row=>row.count>0));
 assert.ok(data.categoryBars.every(row=>row.count>0),'Socially inappropriate must no longer be empty.');
 assert.equal(data.shiftBars.reduce((sum,row)=>sum+row.count,0),data.behaviors);
 assert.equal(data.categoryBars.reduce((sum,row)=>sum+row.count,0),data.behaviors);
 assert.equal(data.chartedDaily.value,1,'One resident still demonstrates charting every day in the final week.');
});

test('fictional review rows demonstrate all flags with mostly one or two per resident',()=>{
 const sample=createSample(),rows=residentReviewList(sample),flags=new Set(rows.flatMap(row=>row.flags));
 assert.deepEqual([...flags].sort(),['Directed at others','New behavior','No intervention','Worsened after intervention','Rising'].sort());
 assert.equal(rows.length,8,'Rising keeps the existing eight-resident review list.');
 assert.deepEqual(rows.filter(row=>row.flags.includes('Rising')).map(row=>row.resident.pccId).sort(),['TESTRES01','TESTRES02','TESTRES03','TESTRES04','TESTRES05','TESTRES06']);
 assert.ok(rows.filter(row=>row.flags.length===1||row.flags.length===2).length>rows.length/2);
 assert.ok(rows.every(row=>row.flags.length<4),'No resident is given every flag just to fill the sample.');
 assert.ok(rows.filter(row=>row.flags.includes('Worsened after intervention')).length<rows.length/2);
 assert.ok(!rows.some(row=>row.resident.pccId==='TESTRES08'),'The completed review remains off the list.');
 for(const resident of Object.values(sample.residents))assert.match(resident.name,/^Test, Resident \d{2}$/);
 assert.ok(sample.behaviors.every(row=>row.documentedBy==='Test User'));
});

test('fictional medications retain PRN alerts, manual-start prompts and the stale-order case',()=>{
 const sample=createSample(),medications=psychotropics(sample),flagTypes=new Set(medications.rows.flatMap(row=>row.flags.map(flag=>flag.type)));
 for(const type of ['prn14','no-start-date','non-drug'])assert.ok(flagTypes.has(type));
 const r1=residentKey(sample.facility.id,'TESTRES01'),quetiapine=medications.rows.find(row=>row.residentKey===r1&&row.drugName==='Quetiapine');
 assert.equal(medications.through,'2026-11-14');assert.equal(quetiapine.started,null);assert.equal(quetiapine.startedKnown,false);
 assert.equal(quetiapine.firstOrderDate,'2026-10-02');assert.equal(quetiapine.history.map(row=>row.revisionDate).sort()[0],'2025-09-01','The old source revision remains a fact, without being treated as a known start.');
 assert.equal(quetiapine.gdr,null);assert.ok(!quetiapine.flags.some(flag=>flag.type==='gdr'),'PRN-only orders never receive GDR flags.');
 assert.equal(quetiapine.flags.find(flag=>flag.type==='prn14').tone,'wine');
 const trazodone=medications.rows.find(row=>row.residentKey===residentKey(sample.facility.id,'TESTRES04')&&row.drugName==='Trazodone'&&!row.prn),unknown=medications.rows.find(row=>row.drugName==='Risperidone').flags.find(flag=>flag.type==='no-start-date');
 assert.equal(trazodone.started,'2024-08-01');assert.equal(trazodone.gdr.overdue,true);assert.equal(unknown.label,'No start date');assert.equal(unknown.tone,'grey');assert.equal(unknown.counted,false);assert.equal(medications.noStartDate,1);
 const stale=psychotropics(createSample({outdatedOrders:true}));assert.equal(stale.stale,true);
 assert.equal(stale.needAction,0);assert.equal(stale.watch,0);
 assert.ok(stale.rows.some(row=>row.flags.length));
 assert.ok(stale.rows.flatMap(row=>row.flags).every(flag=>flag.tone==='grey'&&!flag.counted));
});
