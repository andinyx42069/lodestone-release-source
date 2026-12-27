import {createStore,residentKey,dateRange,orderKey,drugKey,appendReview,addMark} from './model.mjs';
import {applySampleAlerts} from './sample-alerts.mjs';
// Authored synthetic data. No source report or person supplied these records.
export function createSample({outdatedOrders=false}={}){
 const store=createStore({facility:{id:'LODESTONE-COMMONS',name:'Lodestone Commons'}});
 const key=n=>residentKey(store.facility.id,`TESTRES${String(n).padStart(2,'0')}`);
 for(let n=1;n<=12;n++){const id=String(n).padStart(2,'0');store.residents[key(n)]={key:key(n),pccId:`TESTRES${id}`,name:`Test, Resident ${id}`,unit:`Unit ${Math.ceil(n/4)}`,room:String(100+n),longStay:n<=8};}
 store.coverage.behaviors=[{from:'2026-09-01',to:'2026-11-14'}];store.coverage.prn=[{from:'2026-08-29',to:'2026-11-14'}];
 const names=['Pacing','Hitting Others','Cursing at Others','Refusing Care','Wandering','Anxious, Restless','Agitated','Withdrawn/Isolating','Rummaging'];
 // Exact existing PCC columns let the downloadable full-layout report and the
 // built-in sample carry identical source facts, without parser aliases.
 const interventions=['Provide Comfort(massage, reposition, heat/cold)','Redirect','Toilet','Offer Food/Drink','Meaningful Activity','Provide Calm Environment (low lighting, quiet)','1:1','Remove from Situation/Ensure Resident Safety'];
 // Covered quiet days, a visible final-week rise, and a peak of eight retain
 // the mockup's total of 116 behaviors without repeating the same daily pattern.
 const priorCounts=[4,3,5,2,4,6,3,5,4,2,5,3,4,6,4];
 const currentCounts=[0,2,4,1,3,5,2,4,3,0,5,2,4,2,4,5,2,4,2,3,5,3,4,5,6,7,8,6,7,8];
 const required={'2026-10-15':[2],'2026-11-09':[1],'2026-11-10':[5],'2026-11-11':[6,9],'2026-11-12':[4,7],'2026-11-13':[3],'2026-11-14':[2]};
 let serial=0;
 const add=(n,date,time,behaviors,attempts)=>{const resident=store.residents[key(n)];store.behaviors.push({key:`sample-behavior-${++serial}`,residentKey:key(n),date,time,unit:resident.unit,room:resident.room,behaviors,interventions:attempts,documentedAt:`${date}T${time}:00`,documentedBy:'Test User'});};
 for(const [index,date]of dateRange('2026-10-01','2026-11-14').entries()){
  for(let n=10;n<=12;n++)add(n,date,'09:00',['No Behaviors Observed'],[{name:n===10?'Resident Not Available':n===11?'Resident Refused':'Not Applicable',outcome:null}]);
  const target=index<priorCounts.length?priorCounts[index]:currentCounts[index-priorCounts.length],double=date==='2026-10-15'||date==='2026-11-14';
  const selected=new Set([...(date>='2026-11-08'?[1]:[]),...(required[date]??[])]);
  for(let slot=0;selected.size<target-(double?1:0);slot++)selected.add((index*5+slot)%9+1);
  for(const [nth,n]of [...selected].entries()){
   let behaviors=n===2&&double?['Hitting Others','Threatening Others']:[names[n-1]];
   if(n===5&&date==='2026-11-10')behaviors=['Hallucinations'];
   if(n===6&&date==='2026-11-11')behaviors=['Delusions'];
   const none=(n===2&&date==='2026-11-14')||(n===4&&date==='2026-11-12')||(n===9&&date==='2026-11-11');
   const worsened=(n===1&&date==='2026-11-09')||(n===3&&date==='2026-11-13')||(n===7&&date==='2026-11-12');
   const outcome=worsened?'Worsened':(index+n)%5===0?'Unable to determine':(index+n)%4===0?'Same':'Better';
   add(n,date,['09:00','17:00','23:30'][(index+nth)%3],behaviors,[{name:none?'No Interventions Attempted':interventions[(n-1)%interventions.length],outcome:none?null:outcome}]);
  }
 }
 // Authored pre-review history gives the demo four clear decreases while the
 // current 30-day behavior series, shifts, categories and intervention rows stay exact.
 for(const [n,from,to]of [[3,'2026-10-01','2026-10-13'],[4,'2026-10-02','2026-10-12'],[6,'2026-10-03','2026-10-10'],[7,'2026-10-04','2026-10-10']])for(const date of dateRange(from,to))add(n,date,'13:15',[names[n-1]],[{name:interventions[(n-1)%interventions.length],outcome:'Better'}]);
 const order=(n,drug,strength,frequency,prn,revisionDate,snapshotDate,psychotropicClass,indication='')=>{const item={residentKey:key(n),drugName:drug,strength,frequency,prn,revisionDate,orderDate:revisionDate,orderDates:{[snapshotDate]:revisionDate},snapshotDate,seenOn:[snapshotDate],psychotropicClass,status:'Active',orderText:`${drug} ${strength} ${frequency}${prn?' PRN':''}${indication?' '+indication:''}`};item.key=orderKey(item);store.orders.push(item);return item;};
 const snapshots=outdatedOrders?['2026-10-02']:['2026-10-02','2026-11-14'];store.coverage.orders=snapshots.map(date=>({from:date,to:date}));
 for(const date of snapshots){order(1,'Quetiapine','25 mg','at bedtime',true,'2025-09-01',date,'antipsychotic');order(2,'Lorazepam','0.5 mg','every 8 hours',true,'2026-09-15',date,'antianxiety');order(3,'Sertraline',date==='2026-10-02'?'50 mg':'25 mg','daily',false,date==='2026-10-02'?'2026-01-02':'2026-11-01',date,'antidepressant');order(4,'Trazodone','50 mg','at bedtime',false,'2024-08-01',date,'antidepressant');order(5,'Zolpidem','5 mg','at bedtime',true,'2026-10-01',date,'hypnotic');order(6,'Buspirone','5 mg','twice per day',false,'2026-08-01',date,'antianxiety');}
 // A new scheduled medication appears only in the later complete Order Listing.
 if(!outdatedOrders){store.residents[key(7)].firstOrderListingDate='2026-10-02';order(7,'Risperidone','0.25 mg','twice per day',false,'2026-10-20','2026-11-14','antipsychotic');}
 // Resident 01 demonstrates two aligned psychotropics; the insomnia PRN keeps
 // the PRN duration prompt but is outside the non-drug-attempt check.
 if(!outdatedOrders)order(1,'Trazodone','25 mg','at bedtime',true,'2026-10-20','2026-11-14','antidepressant','as needed for insomnia');
 // Resident 11 has no actual behaviors. Quiet charting is retained, together
 // with same-day PRN doses and an earlier uncovered week in All dates.
 for(const date of snapshots)order(11,'Lorazepam','0.5 mg','every 8 hours',true,'2026-08-01',date,'antianxiety','for anxiety');
 // Repeated snapshots preserve the canonical order identity and snapshot membership.
 const history=new Map();for(const item of store.orders){const prior=history.get(item.key);history.set(item.key,{...prior,...item,orderDates:{...prior?.orderDates,...item.orderDates},seenOn:[...new Set([...(prior?.seenOn??[]),...item.seenOn])].sort()});}store.orders=[...history.values()];
 const dose=(n,date,time,drug,psychotropicClass,outcome='Effective')=>store.prn.push({key:`sample-prn-${store.prn.length+1}`,residentKey:key(n),date,time,drugName:drug,psychotropicClass,outcome});
 dose(1,'2026-11-05','16:30','Quetiapine','antipsychotic');dose(1,'2026-11-09','18:00','Quetiapine','antipsychotic');dose(2,'2026-11-05','08:00','Lorazepam','antianxiety','Unknown');dose(2,'2026-11-12','17:30','Lorazepam','antianxiety','Ineffective');dose(5,'2026-11-10','23:00','Zolpidem','hypnotic');dose(3,'2026-11-08','12:00','Acetaminophen',null);
 dose(1,'2026-11-04','22:30','Trazodone','antidepressant');dose(1,'2026-11-12','22:15','Trazodone','antidepressant');
 for(const [date,time]of [['2026-08-29','08:00'],['2026-08-30','17:00'],['2026-08-31','09:00'],['2026-11-05','08:15'],['2026-11-05','12:45'],['2026-11-12','17:30']])dose(11,date,time,'Lorazepam','antianxiety');
 const reviewText={
  1:{"context":"Daughter visited at 4 PM. Pacing increased after she left.","note":"Offered a quiet place to sit. Pacing settled after a short conversation."},
  3:{"context":"Raised voice when the dining room became noisy.","note":"Moved to a quieter table. Voice returned to usual volume."},
  4:{"context":"Turned away during morning care. Accepted care after breakfast.","note":"Reapproached after breakfast and allowed extra time. Care was accepted."},
  6:{"context":"Restless before supper. Settled when staff sat nearby.","note":"Sat with Test, Resident 06 before supper. Restlessness eased."},
  7:{"context":"Became upset during a busy shift change.","note":"Offered a quieter space. Settled before the evening meal."},
  8:{"context":"Stayed in the room during the morning activity. Joined lunch after a second invitation.","note":"Offered one activity at a time. Joined the afternoon group."},
  9:{"context":"Looked through bedside drawers after lunch.","note":"Offered familiar items to sort. Remained engaged after lunch."},
  10:{"context":"Joined meals and the afternoon group without distress.","note":"Reviewed the daily routine with the team. Continue documenting changes."},
 };
 appendReview(store,{residentKey:key(1),savedAt:'2026-10-30T18:00:00.000Z',reviewedThrough:'2026-10-30T18:00:00',author:'Test User',...reviewText[1],investigated:{pain:true,sleep:true,noiseCrowding:true},carePlanKardex:true,towardResident:'no'});
 appendReview(store,{residentKey:key(8),savedAt:'2026-11-14T23:59:59.000Z',reviewedThrough:'2026-11-14T23:59:59',author:'Test User',...reviewText[8],investigated:{pain:true},carePlanKardex:true});
 // Six additional reviews show four clear decreases, one unchanged and one increase,
 // plus two recent reviews still waiting for enough covered dates.
 for(const [n,date]of [[3,'2026-10-15'],[4,'2026-10-22'],[6,'2026-10-24'],[7,'2026-10-23'],[9,'2026-11-07'],[10,'2026-11-10']])appendReview(store,{residentKey:key(n),savedAt:`${date}T18:00:00.000Z`,reviewedThrough:`${date}T18:00:00`,author:'Test User',...reviewText[n],investigated:{pain:true},carePlanKardex:true});
 addMark(store,{residentKey:key(2),drugKey:drugKey({drugName:'Lorazepam'}),type:'extension',date:'2026-11-01',untilDate:'2026-11-10',author:'Test User'});
 addMark(store,{residentKey:key(6),drugKey:drugKey({drugName:'Buspirone'}),type:'gdr-contraindicated',date:'2026-10-01',author:'Test User'});
 for(const [n,drug,date]of [[3,'Sertraline','2026-09-19'],[6,'Buspirone','2024-10-02'],[4,'Trazodone','2024-08-01']])addMark(store,{residentKey:key(n),drugKey:drugKey({drugName:drug}),type:'started',date,author:'Test User'},{today:'2026-12-14'});
 return applySampleAlerts(store);
}
