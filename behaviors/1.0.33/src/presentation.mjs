// Printed source dates keep their calendar day in every browser timezone.
const dateOnly=new Intl.DateTimeFormat('en-US',{weekday:'short',month:'short',day:'numeric',timeZone:'UTC'});
const dateWithYear=new Intl.DateTimeFormat('en-US',{weekday:'short',month:'short',day:'numeric',year:'numeric',timeZone:'UTC'});

export function weekdayDate(value,{now=new Date()}={}){
 if(typeof value!=='string')return '-';
 const stamp=value.slice(0,10);
 if(!/^\d{4}-\d{2}-\d{2}$/.test(stamp))return '-';
 const date=new Date(stamp+'T12:00:00Z'),current=now instanceof Date?now:new Date(now);
 if(!Number.isFinite(date.getTime())||date.toISOString().slice(0,10)!==stamp||!Number.isFinite(current.getTime()))return '-';
 return(date.getUTCFullYear()===current.getFullYear()?dateOnly:dateWithYear).format(date);
}
