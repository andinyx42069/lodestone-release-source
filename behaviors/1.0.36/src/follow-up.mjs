// SPDX-License-Identifier: AGPL-3.0-or-later
// Only the effective minute places an intervention relative to a dose.
// A recording timestamp remains separate evidence for the reviewer.
export function interventionTiming(store,dose,shift,dates,model){
 const given=dose.date+'T'+dose.time.slice(0,5);
 const days=[shift.date],next=model.addDays(shift.date,1);
 if(model.shiftFor(store,next,'00:00')?.key===shift.key)days.push(next);
 let tied=false,later=false,unknown=false;
 for(const date of days){
  if(!dates?.has(date)||!model.covered(store,'behaviors',date,dose.residentKey))continue;
  for(const row of dates.get(date)){
   const points=model.isCondensedBehavior(row)?row.interventionDetails??[]:[row];
   for(const point of points){
    if(!model.realInterventions(point).length)continue;
    const when=model.shiftFor(store,date,point.time);
    if(!when){unknown=true;continue}
    if(when.key!==shift.key)continue;
    const minute=date+'T'+point.time.slice(0,5);
    if(minute<given)return 'earlier';
    if(minute===given)tied=true;
    else later=true;
   }
  }
 }
 return tied?'same-minute':unknown?'unknown':later?'later':'none';
}

export function timingLabel(timing){
 switch(timing){
  case 'same-minute':return 'intervention and dose in the same minute';
  case 'later':return 'intervention entries only after the dose';
  case 'unknown':return 'intervention time unknown';
  case 'none':return 'no intervention entry found on this shift';
  default:return 'check intervention timing';
 }
}

// An uncleared alert stays open even when a progress note is present.
// A cleared sibling needs its own note. Keep the two gap lists disjoint.
export function alertGaps(alerts,progressNote){
 const uncleared=[],withoutNote=[];
 for(const alert of alerts){
  if(!alert.clearedAt)uncleared.push(alert);
  else if(!alert.actions.some(progressNote))withoutNote.push(alert);
 }
 return {uncleared,withoutNote};
}
