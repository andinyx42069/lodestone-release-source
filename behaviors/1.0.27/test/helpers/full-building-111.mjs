// Authored numbered Test records; no original report data.
import {createStore,residentKey,dateRange,INVESTIGATE} from '../../src/model.mjs';
export function fullBuilding(){
  const store=createStore({facility:{id:'TEST-BUILDING',name:'Test Building 01'}}),dates=dateRange('2026-10-01','2026-11-29');
  store.coverage.behaviors=[{from:dates[0],to:dates.at(-1)}];
  for(let n=1;n<=120;n++){
    const pccId=`TESTRES${String(n).padStart(3,'0')}`,key=residentKey(store.facility.id,pccId);
    store.residents[key]={key,pccId,name:`Test, Resident ${String(n).padStart(3,'0')}`,unit:`Test Unit ${Math.ceil(n/30)}`,room:String(100+n),longStay:n%4!==0};
    store.reviews.push({id:`test-review-${n}`,residentKey:key,savedAt:'2026-09-30T12:00:00Z',reviewedThrough:'2026-09-30T12:00:00',author:'Test User',context:'Test context 01',note:'Test note 01',investigated:Object.fromEntries(INVESTIGATE.map(name=>[name,name==='pain'])),carePlanKardex:false});
    for(const [d,date]of dates.entries())for(const [shift,time]of ['09:00','17:00','23:30'].entries()){
      const actual=(n+d+shift)%12===0;
      store.behaviors.push({key:`test-behavior-${n}-${d}-${shift}`,residentKey:key,date,time,unit:store.residents[key].unit,room:store.residents[key].room,behaviors:[actual?['Pacing','Refusing Care','Hitting Others'][(n+d)%3]:'No Behaviors Observed'],interventions:[{name:actual?'Redirect and Reapproach':'Not Applicable',outcome:actual?(d%3===0?'Better':'Same'):null}],documentedAt:`${date}T${time}:00`,documentedBy:'Test User',note:''});
    }
  }
  return store;
}
