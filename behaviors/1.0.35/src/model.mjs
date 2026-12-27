import {SECTION_E,NOT_BEHAVIORS,NOT_INTERVENTIONS,CATEGORIES,PCC_CATEGORY_BEHAVIORS,UNMET_NEEDS,INVESTIGATE,sectionForBehavior} from './data/section-e.mjs';
import {residentCoverage} from './resident-coverage.mjs';
import {validateIdentityHistory} from './resident-intake.mjs';
import {SOURCES} from './data/sources.mjs';
import {validateFacilityIdentifiers} from './facility.mjs';
import {parseMedicationDetails,firstPrintedMedicationStrength} from '../vendor/report-engine/dist/index.js';
export {SECTION_E,NOT_BEHAVIORS,NOT_INTERVENTIONS,CATEGORIES,UNMET_NEEDS,INVESTIGATE,SOURCES,sectionForBehavior};
export const FORMAT='lodestone.behaviors';
export const VERSION=2;
export const DEFAULT_SHIFTS=[{name:'Day',start:'07:00'},{name:'Evening',start:'15:00'},{name:'Night',start:'23:00'}];
const DAY=86400000;
const copy=value=>JSON.parse(JSON.stringify(value));
const norm=value=>String(value??'').trim();
const uniq=items=>[...new Set(items)];
export function localWallClockStamp(value=new Date()){const d=value instanceof Date?value:new Date(value);if(!Number.isFinite(d.getTime()))throw new Error('A review time is invalid.');const pad=n=>String(n).padStart(2,'0');return `${String(d.getFullYear()).padStart(4,'0')}-${pad(d.getMonth()+1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}:${pad(d.getSeconds())}`;}
export function reviewCutoff(store,now=new Date()){const wall=localWallClockStamp(now),through=throughDate(store,'behaviors'),end=through?`${through}T23:59:59`:wall;return wall<end?wall:end;}
export const residentKey=(facilityId,pccId)=>`${encodeURIComponent(norm(facilityId))}::${encodeURIComponent(norm(pccId))}`;
export const dateValue=value=>Date.parse(`${String(value).slice(0,10)}T00:00:00Z`);
const dateValidity=new Map();
export function validDate(value){if(dateValidity.has(value))return dateValidity.get(value);const valid=/^\d{4}-\d{2}-\d{2}$/.test(String(value))&&Number.isFinite(dateValue(value))&&new Date(dateValue(value)).toISOString().slice(0,10)===value;if(dateValidity.size>=1000)dateValidity.clear();dateValidity.set(value,valid);return valid;}
export function addDays(date,days){return new Date(dateValue(date)+days*DAY).toISOString().slice(0,10);}
export function dateRange(from,to){if(!validDate(from)||!validDate(to)||from>to)return [];if((dateValue(to)-dateValue(from))/DAY>36625)throw new Error('The date range is longer than 100 years.');const days=[];for(let d=from;d<=to;d=addDays(d,1))days.push(d);return days;}
export function addMonths(date,months){const d=new Date(dateValue(date)),day=d.getUTCDate();d.setUTCDate(1);d.setUTCMonth(d.getUTCMonth()+months);const last=new Date(Date.UTC(d.getUTCFullYear(),d.getUTCMonth()+1,0)).getUTCDate();d.setUTCDate(Math.min(day,last));return d.toISOString().slice(0,10);}
const shortDateFormat=new Intl.DateTimeFormat('en-US',{month:'short',day:'numeric',timeZone:'UTC'});
const shortDateYearFormat=new Intl.DateTimeFormat('en-US',{month:'short',day:'numeric',year:'numeric',timeZone:'UTC'});
export const shortDate=date=>validDate(date)?(date.slice(0,4)===String(new Date().getFullYear())?shortDateFormat:shortDateYearFormat).format(new Date(dateValue(date))):'-';
export function createStore(options={}){return {format:FORMAT,version:VERSION,facility:{id:'',name:'',...options.facility},residents:{},behaviors:[],orders:[],prn:[],alerts:[],coverage:{behaviors:[],orders:[],prn:[],alerts:[]},reviews:[],marks:[],settings:{showNames:false,rememberFile:true,shifts:copy(DEFAULT_SHIFTS),alertRoles:{}}};}
const DRAFT_FIELDS=['context','note','otherCause','investigated','carePlanKardex','refusalAgainstGoals','atBathing','towardResident','completedQuestions','openQuestion'];
const plainObject=value=>!!value&&typeof value==='object'&&!Array.isArray(value)&&[Object.prototype,null].includes(Object.getPrototypeOf(value));
function validateReviewDraft(value){
  if(!plainObject(value)||Object.keys(value).some(key=>!DRAFT_FIELDS.includes(key))||
      typeof value.context!=='string'||typeof value.note!=='string'||value.context.length>100000||value.note.length>100000||
      (Object.hasOwn(value,'otherCause')&&(typeof value.otherCause!=='string'||value.otherCause.length>200))||
      !plainObject(value.investigated)||Object.keys(value.investigated).some(key=>!INVESTIGATE.includes(key))||
      !INVESTIGATE.every(key=>key==='other'&&!Object.hasOwn(value.investigated,key)||typeof value.investigated[key]==='boolean')||typeof value.carePlanKardex!=='boolean'||
      !['refusalAgainstGoals','atBathing','towardResident'].every(key=>value[key]===null||['yes','no'].includes(value[key]))||
      !Array.isArray(value.completedQuestions)||value.completedQuestions.length!==4||!value.completedQuestions.every(v=>typeof v==='boolean')||
      !Number.isInteger(value.openQuestion)||value.openQuestion<0||value.openQuestion>3)throw new Error('A review draft in this file is invalid.');
  return value;
}
function validateReviewDrafts(store){
  if(store.reviewDrafts===undefined)return;
  if(!plainObject(store.reviewDrafts))throw new Error('The review drafts in this file are invalid.');
  for(const [key,value]of Object.entries(store.reviewDrafts)){
    if(!Object.hasOwn(store.residents,key))throw new Error('A review draft has no matching resident.');
    validateReviewDraft(value);
  }
}
export function getReviewDraft(store,key){
  if(!Object.hasOwn(store.residents,key))throw new Error('Choose a resident.');
  validateReviewDrafts(store);
  if(!store.reviewDrafts||!Object.hasOwn(store.reviewDrafts,key))return null;
  const value=copy(store.reviewDrafts[key]);return {...value,otherCause:value.otherCause??'',investigated:{...value.investigated,other:value.investigated.other??false}};
}
export function setReviewDraft(store,key,input){
  if(!plainObject(input))throw new Error('The review draft is incomplete.');
  const previous=getReviewDraft(store,key)??{context:'',note:'',otherCause:'',investigated:Object.fromEntries(INVESTIGATE.map(name=>[name,false])),carePlanKardex:false,refusalAgainstGoals:null,atBathing:null,towardResident:null,completedQuestions:[false,false,false,false],openQuestion:0};
  const next={...previous};
  for(const field of DRAFT_FIELDS)if(Object.hasOwn(input,field)&&field!=='investigated')next[field]=input[field];
  if(Object.hasOwn(input,'investigated')){
    if(!plainObject(input.investigated)||Object.keys(input.investigated).some(name=>!INVESTIGATE.includes(name)))throw new Error('The review draft checks are invalid.');
    next.investigated={...previous.investigated,...input.investigated};
  }
  validateReviewDraft(next);
  const value=copy(next);
  if(!store.reviewDrafts)store.reviewDrafts={};
  store.reviewDrafts[key]=value;
  return copy(value);
}
export function removeReviewDraft(store,key){
  if(!Object.hasOwn(store.residents,key))throw new Error('Choose a resident.');
  validateReviewDrafts(store);
  if(!store.reviewDrafts||!Object.hasOwn(store.reviewDrafts,key))return false;
  delete store.reviewDrafts[key];return true;
}
export function validateStore(store){validateFacilityIdentifiers(store?.facility);if(!store||store.format!==FORMAT||store.version!==VERSION||!store.facility||typeof store.facility.id!=='string'||!store.residents||typeof store.residents!=='object'||Array.isArray(store.residents))throw new Error('This is not a Behavior Management System V2 file.');for(const field of ['behaviors','orders','prn','alerts','reviews','marks'])if(!Array.isArray(store[field]))throw new Error(`Missing ${field}.`);for(const family of ['behaviors','orders','prn','alerts']){if(!Array.isArray(store.coverage?.[family]))throw new Error(`Missing ${family} coverage.`);for(const range of store.coverage[family])if(!validDate(range.from)||!validDate(range.to)||range.from>range.to)throw new Error(`Invalid ${family} coverage.`);}for(const [key,resident]of Object.entries(store.residents)){if(key!==residentKey(store.facility.id,resident.pccId)||resident.key!==key)throw new Error('Resident identity does not match the building.');residentFirstOrderListingDate(store,resident);residentOrderListingDates(store,resident);validateResidentDetailSources(resident);}validateIdentityHistory(store,validDate);for(const family of ['behaviors','orders','prn','alerts'])for(const row of store[family])if(!store.residents[row.residentKey])throw new Error(`Unknown resident in ${family}.`);validateReviewDrafts(store);validateAlertState(store);for(const row of [...store.orders,...store.prn]){if(!isStruckOutOrder(row)&&!norm(row.medicationKey)){const key=parseMedicationDetails(row.drugName||row.orderText||'').medicationKey;if(key)row.medicationKey=key;}}return store;}
export function mergeCoverage(ranges){const sorted=ranges.filter(r=>validDate(r.from)&&validDate(r.to)&&r.from<=r.to).map(r=>({from:r.from,to:r.to})).sort((a,b)=>a.from.localeCompare(b.from));const out=[];for(const range of sorted){const last=out.at(-1);if(last&&range.from<=addDays(last.to,1)){if(range.to>last.to)last.to=range.to;}else out.push(range);}return out;}
export const throughDate=(store,family='behaviors')=>(store.coverage?.[family]??[]).map(r=>r.to).sort().at(-1)??null;
export const covered=(store,family,date,key)=>residentCoverage(store,family,key&&store.residents[key]?.pccId?.trim()).some(r=>r.from<=date&&r.to>=date);
export const missingDates=(store,family,from,to,key)=>dateRange(from,to).filter(date=>!covered(store,family,date,key));
export function coverageSummary(store){const behaviors=throughDate(store,'behaviors'),orders=throughDate(store,'orders'),prn=throughDate(store,'prn'),alerts=throughDate(store,'alerts'),reference=behaviors??orders??prn??alerts;return {behaviors,orders,prn,alerts,ordersStale:!!(behaviors&&orders&&orders<behaviors),text:`${behaviors?`Behaviors through ${gdrDateLabel(behaviors,reference)}`:'Behaviors not added'} · ${orders?`Orders through ${gdrDateLabel(orders,reference)}`:'Orders not added'} · ${prn?`PRN through ${gdrDateLabel(prn,reference)}`:'PRN not added'} · ${alerts?`Alerts through ${gdrDateLabel(alerts,reference)}`:'Alerts not added'}`};}
export function orderKey(order){return `${order.residentKey}|${norm(order.orderText)}|${order.revisionDate??''}|${JSON.stringify(norm(order.status))}${order.pccOrderId?'|id:'+JSON.stringify(order.pccOrderId):''}`;}
function sameOrderSource(left,right){if(left.residentKey!==right.residentKey)return false;if(left.pccOrderId&&right.pccOrderId)return left.pccOrderId===right.pccOrderId;return norm(left.orderText)===norm(right.orderText)&&left.revisionDate===right.revisionDate;}
function orderStatusConflicts(store,date){
  const result=new Set(),byId=new Map(),byText=new Map();if(!date)return result;
  const add=(map,key,row)=>{if(!map.has(key))map.set(key,[]);map.get(key).push(row);};
  for(const row of currentOrderRows(store))if(currentSeenDates(row).includes(date)){
    if(row.pccOrderId)add(byId,JSON.stringify([row.residentKey,row.pccOrderId]),row);
    add(byText,JSON.stringify([row.residentKey,norm(row.orderText),row.revisionDate]),row);
  }
  const compare=(rows,explicit)=>{for(let i=0;i<rows.length;i++)for(let j=i+1;j<rows.length;j++){
    const left=rows[i],right=rows[j];if(!explicit&&left.pccOrderId&&right.pccOrderId)continue;
    if(sameOrderSource(left,right)&&orderStatusDisposition(left)!==orderStatusDisposition(right)){result.add(left);result.add(right);}
  }};
  for(const rows of byId.values())compare(rows,true);
  for(const rows of byText.values())if(rows.some(row=>!row.pccOrderId))compare(rows,false);
  return result;
}
const genericKeys=new Map();
function canonicalDrugKey(value){const text=norm(value).toLocaleLowerCase('en-US').replace(/\s+/g,' ');if(!genericKeys.has(text))genericKeys.set(text,parseMedicationDetails(text).medicationKey||text);return genericKeys.get(text);}
export const drugKey=order=>canonicalDrugKey(order.medicationKey||order.drugName||order.orderText);
const markMatches=(mark,resident,key)=>mark.residentKey===resident&&canonicalDrugKey(mark.drugKey)===key;
export const isStruckOutOrder=order=>/^struck[\s-]*out$/i.test(norm(order?.status));
const RESIDENT_DETAIL_FIELDS=['name','unit','room'],RESIDENT_DETAIL_FAMILIES=['behaviors','orders','prn','alerts'];
function validateResidentDetailSources(resident){
  const sources=resident.detailSources;if(sources===undefined)return;
  if(!plainObject(sources)||Object.entries(sources).some(([field,source])=>!RESIDENT_DETAIL_FIELDS.includes(field)||!plainObject(source)||Object.keys(source).length!==2||!Object.hasOwn(source,'date')||!Object.hasOwn(source,'family')||!validDate(source.date)||!RESIDENT_DETAIL_FAMILIES.includes(source.family)||typeof resident[field]!=='string'||!norm(resident[field])))throw new Error('A resident detail source in this file is invalid.');
}
function residentDetailIndex(source){
  const byFamily=new Map(RESIDENT_DETAIL_FAMILIES.map(family=>[family,new Map()]));
  for(const family of RESIDENT_DETAIL_FAMILIES)for(const row of source[family]??[]){
    if(family==='orders'&&(isStruckOutOrder(row)||orderStatusDisposition(row)==='closed'))continue;
    const residents=byFamily.get(family);if(!residents.has(row.residentKey))residents.set(row.residentKey,[]);residents.get(row.residentKey).push(row);
  }
  return {source,byFamily,reportFamilies:RESIDENT_DETAIL_FAMILIES.filter(family=>(source[family]??[]).length||(source.coverage?.[family]??[]).length)};
}
function residentDetailSource(index,key,field,value,{report=false,anchor=false}={}){
  const {source,byFamily,reportFamilies}=index,ownRows=new Map(RESIDENT_DETAIL_FAMILIES.map(family=>[family,byFamily.get(family).get(key)??[]]));
  const ownFamilies=RESIDENT_DETAIL_FAMILIES.filter(family=>ownRows.get(family).length),choices=[];
  for(const family of RESIDENT_DETAIL_FAMILIES){
    let rows=ownRows.get(family);
    if(field!=='name'&&(!report||ownFamilies.length>1))rows=rows.filter(row=>norm(row[field])&&norm(row[field])===norm(value)||(row.locationCounts??[]).some(location=>norm(location[field])&&norm(location[field])===norm(value)));
    const dates=rows.flatMap(row=>family==='orders'?currentSeenDates(row):[row.date]).filter(validDate);
    if(report){
      const ranges=(source.coverage?.[family]??[]).filter(range=>validDate(range.from)&&validDate(range.to)&&range.from<=range.to);
      dates.push(...ranges.filter(range=>dates.some(date=>date>=range.from&&date<=range.to)).map(range=>range.to));
      if(anchor&&family==='behaviors'&&reportFamilies.length===1&&source.behaviors!==undefined)dates.push(...ranges.map(range=>range.to));
    }
    const date=dates.sort().at(-1);if(date)choices.push({date,family});
  }
  return choices.sort((a,b)=>b.date.localeCompare(a.date)||RESIDENT_DETAIL_FAMILIES.indexOf(a.family)-RESIDENT_DETAIL_FAMILIES.indexOf(b.family))[0]??null;
}
export function mergeReports(store,batch){
  if(batch.orderIgnoredOnly===true)return copy(store);
  const next=copy(store),sourceOrders=batch.orders??[],incomingOrders=sourceOrders.filter(row=>!isStruckOutOrder(row)&&orderStatusDisposition(row)!=='closed');
  if(sourceOrders.length&&!incomingOrders.length&&!(batch.behaviors??[]).length&&!(batch.prn??[]).length&&!(batch.alerts??[]).length&&!(batch.coverage?.alerts??[]).length)return next;
  const sourceOrderRanges=(batch.coverage?.orders??[]).filter(range=>validDate(range.from)&&range.from===range.to);
  batch={...batch,...(batch.orders?{orders:incomingOrders}:{})};
  if(batch.facility?.id&&next.facility.id&&batch.facility.id!==next.facility.id)throw new Error('These reports belong to a different building.');
  if(batch.facility)next.facility={...next.facility,...batch.facility};
  // Each nonblank detail keeps its own report date and family. Equal dates
  // prefer Behavior, then Orders, then PRN; global coverage is not membership.
  const knownDetails=residentDetailIndex(next),incomingDetails=residentDetailIndex(batch);
  const reportResidents=(Array.isArray(batch.residents)?batch.residents:Object.values(batch.residents??{})).filter(resident=>!sourceOrders.some(isStruckOutOrder)||incomingOrders.some(row=>row.residentKey===residentKey(next.facility.id,resident.pccId))||['behaviors','prn','alerts'].some(family=>(batch[family]??[]).some(row=>row.residentKey===residentKey(next.facility.id,resident.pccId))));
  for(const resident of reportResidents){
    const key=residentKey(next.facility.id,resident.pccId),previous=next.residents[key];
    if(resident.key!==undefined&&resident.key!==key)throw new Error('Resident identity does not match the building.');
    if(previous)validateResidentDetailSources(previous);
    const details={...(previous?.detailSources??{})},values={},proven=residentDetailSource(incomingDetails,key,'name',resident.name,{report:true,anchor:resident.key===key});
    for(const field of RESIDENT_DETAIL_FIELDS){
      const known=details[field]??(previous?residentDetailSource(knownDetails,key,field,previous[field]):null),incoming=residentDetailSource(incomingDetails,key,field,resident[field],{report:true,anchor:resident.key===key});
      const nonblank=typeof resident[field]==='string'&&!!norm(resident[field]),take=nonblank&&(!previous||!norm(previous[field])||incoming&&(!known||incoming.date>known.date||incoming.date===known.date&&RESIDENT_DETAIL_FAMILIES.indexOf(incoming.family)<=RESIDENT_DETAIL_FAMILIES.indexOf(known.family)));
      if(take){values[field]=resident[field];if(incoming)details[field]=incoming;}
      else if(previous&&Object.hasOwn(previous,field)){values[field]=previous[field];if(known&&proven)details[field]=known;}
    }
    next.residents[key]={...previous,...resident,...values,key,longStay:previous?.longStay??false};
    if(Object.keys(details).length)next.residents[key].detailSources=details;else delete next.residents[key].detailSources;
    const listingDates=sourceOrderRanges.map(range=>range.to);
    if(listingDates.length)next.residents[key].orderListingDates=uniq([...(previous?.orderListingDates??[]),...(resident.orderListingDates??[]),...listingDates]).sort();
  }
  for(const family of ['behaviors','orders','prn','alerts']){
    const ranges=batch.coverage?.[family]??[],residentKeys=new Set([...(batch[family]??[]).map(row=>row.residentKey),...reportResidents.map(resident=>residentKey(next.facility.id,resident.pccId))]);
    const retained=['orders','alerts'].includes(family)?next[family]:next[family].filter(row=>(family!=='behaviors'?!residentKeys.has(row.residentKey):batch.heldResidents?.has(next.residents[row.residentKey].pccId.trim()))||!ranges.some(range=>row.date>=range.from&&row.date<=range.to));
    const rows=new Map(retained.map(row=>[family==='orders'?orderKey(row):family==='alerts'?alertKey(row):row.key,row]));
    for(const row of batch[family]??[]){
      if(!next.residents[row.residentKey])throw new Error(`Unknown resident in ${family}.`);
      const key=family==='orders'?orderKey(row):family==='alerts'?alertKey(row):row.key;
      if(!key)throw new Error(`Missing engine observation key in ${family}.`);
      const previous=rows.get(key),item=family==='alerts'?{...copy(row),key}:{...previous,...copy(row),key};
      if(family==='orders'){
        const incomingDates=seenDates(row);
        item.seenOn=uniq([...(previous?.seenOn??[]),...incomingDates]).sort();item.snapshotDate=item.seenOn.at(-1);
        const historicalDates=(previous?.historySeenOn??[]).filter(date=>!incomingDates.includes(date)).sort();
        if(historicalDates.length)item.historySeenOn=historicalDates;else delete item.historySeenOn;
        item.orderDates={...(previous?.orderDates??Object.fromEntries(previous?seenDates(previous).map(date=>[date,validDate(previous.orderDate)?previous.orderDate:null]):[]))};
        for(const date of seenDates(row))item.orderDates[date]=row.orderDates&&Object.hasOwn(row.orderDates,date)?row.orderDates[date]:validDate(row.orderDate)?row.orderDate:null;
        delete item.orderDate;const latestDate=item.orderDates[item.seenOn.at(-1)];if(validDate(latestDate))item.orderDate=latestDate;
      }
      rows.set(key,item);
    }
    next[family]=[...rows.values()];
    next.coverage[family]=family==='orders'?uniq([...(next.coverage.orders??[]),...ranges].map(r=>r.to)).sort().map(date=>({from:date,to:date})):mergeCoverage([...(next.coverage[family]??[]),...(batch.coverage?.[family]??[])]);
  }
  condenseNoBehaviorEntries(next);
  return validateStore(next);
}
export function periodFor(store,value='30'){if(value&&typeof value==='object'){const from=value.from;return {from,to:value.to,days:dateRange(from,value.to),label:'Custom'};}const to=throughDate(store,'behaviors');if(!to)return {from:null,to:null,days:[],label:value==='all'?'All dates':`Last ${value} days`};const from=value==='all'?([...store.coverage.behaviors,...store.coverage.prn].map(range=>range.from).filter(date=>date<=to).sort()[0]??to):addDays(to,-Math.max(0,Number(value)-1));return {from,to,days:dateRange(from,to),label:value==='all'?'All dates':`Last ${value} days`};}
export function previousPeriod(period){if(!period.from||!period.to)return {from:null,to:null,days:[]};const length=dateRange(period.from,period.to).length,to=addDays(period.from,-1);return {from:addDays(to,-length+1),to,days:dateRange(addDays(to,-length+1),to)};}
export const behaviorName=value=>typeof value==='string'?value:value.name;
export const realBehaviors=row=>(row.behaviors??[]).filter(b=>!NOT_BEHAVIORS.includes(behaviorName(b)));
const behaviorInterventions=row=>isCondensedBehavior(row)?[...(row.interventionDetails??[]).flatMap(detail=>detail.interventions),...Object.entries(row.excludedInterventions??{}).map(([name,count])=>({name,outcome:null,entryCount:count}))]:row.interventions??[];
export const realInterventions=row=>behaviorInterventions(row).filter(i=>!NOT_INTERVENTIONS.includes(i.name));
export const isCondensedBehavior=row=>row?.condensed===true;
export const behaviorEntryCount=row=>isCondensedBehavior(row)?row.count:1;
const visibleBehaviorRow=row=>isCondensedBehavior(row)?{...row,time:'',behaviors:['No Behaviors Observed'],interventions:behaviorInterventions(row)}:row;
export function condenseNoBehaviorEntries(store){
  const through=throughDate(store,'behaviors');if(!through)return store;
  const cutoff=addDays(through,-89),days=new Map(),locations=new Map(),rows=[];
  const addCounts=(target,source)=>{for(const [name,count]of Object.entries(source??{}))target[name]=(target[name]??0)+count;};
  for(const row of store.behaviors){
    const quiet=isCondensedBehavior(row)||row.date<cutoff&&(row.behaviors??[]).length===1&&behaviorName(row.behaviors[0])==='No Behaviors Observed';
    if(!quiet){rows.push(row);continue;}
    const key=JSON.stringify([row.residentKey,row.date]),previous=days.get(key);
    let day=previous;
    if(day){day.count+=behaviorEntryCount(row);if(row.unit)day.unit=row.unit;if(row.room)day.room=row.room;}
    else{day={key:`no-behaviors|${row.residentKey}|${row.date}`,residentKey:row.residentKey,date:row.date,unit:row.unit??'',room:row.room??'',count:behaviorEntryCount(row),condensed:true};days.set(key,day);locations.set(key,new Map());rows.push(day);}
    const details=isCondensedBehavior(row)?row.interventionDetails??[]:(realInterventions(row).length||(row.interventions??[]).length>1)?[{time:row.time??'',unit:row.unit??'',room:row.room??'',interventions:copy(row.interventions)}]:[];
    if(details.length)(day.interventionDetails??=[]).push(...details.map(detail=>({...copy(detail),unit:detail.unit??row.unit??'',room:detail.room??row.room??''})));
    const excluded=isCondensedBehavior(row)?row.excludedInterventions??{}:details.length?{}:(row.interventions??[]).reduce((counts,item)=>(counts[item.name]=(counts[item.name]??0)+1,counts),{});
    const entryTimes=isCondensedBehavior(row)?row.entryTimes??[]:[{time:row.time??'',unit:row.unit??'',room:row.room??'',...(Object.keys(excluded).length?{excludedInterventions:Object.keys(excluded)}:{})}];
    if(entryTimes.length)(day.entryTimes??=[]).push(...entryTimes.map(entry=>({...copy(entry),unit:entry.unit??row.unit??'',room:entry.room??row.room??''})));
    if(Object.keys(excluded).length){day.excludedInterventions??={};addCounts(day.excludedInterventions,excluded);}
    const ownLocations=isCondensedBehavior(row)&&row.locationCounts?row.locationCounts:[{unit:row.unit??'',room:row.room??'',count:behaviorEntryCount(row),...(Object.keys(excluded).length?{excludedInterventions:excluded}:{})}],locationMap=locations.get(key);
    for(const location of ownLocations){
      const locationKey=JSON.stringify([location.unit,location.room]),known=locationMap.get(locationKey);
      if(known){known.count+=location.count;if(location.excludedInterventions){known.excludedInterventions??={};addCounts(known.excludedInterventions,location.excludedInterventions);}}
      else locationMap.set(locationKey,copy(location));
    }
  }
  for(const [key,day]of days){const counts=[...locations.get(key).values()];if(counts.length>1)day.locationCounts=counts;else{for(const detail of day.interventionDetails??[]){delete detail.unit;delete detail.room;}for(const entry of day.entryTimes??[]){delete entry.unit;delete entry.room;}}}
  store.behaviors=rows;invalidateBehaviorIndex(store);return store;
}
export function rowTimestamp(row){const time=row.time||'00:00';return `${row.date}T${time.length===5?`${time}:00`:time.slice(0,8)}`;}
export const inPeriod=(row,period)=>!!(period?.from&&period.to&&row.date>=period.from&&row.date<=period.to);
// UI commits replace the store. The index also refreshes when rows are replaced
// or appended, so a report import pays the indexing cost only once.
const behaviorIndexes=new WeakMap();
export function invalidateBehaviorIndex(store){behaviorIndexes.delete(store);}
function behaviorIndex(store){
  const sourceRows=store.behaviors,previous=behaviorIndexes.get(store);
  if(previous&&previous.rows===sourceRows&&previous.length===sourceRows.length&&previous.first===sourceRows[0]&&previous.last===sourceRows.at(-1))return previous;
  const rows=sourceRows.map(visibleBehaviorRow);
  const byResident=new Map(),byDate=new Map(),byResidentDate=new Map(),stamps=new Map(),search=new WeakMap();
  for(const row of rows){
    const key=row.residentKey,date=row.date;
    if(!byResident.has(key))byResident.set(key,[]);byResident.get(key).push(row);
    if(!byDate.has(date))byDate.set(date,[]);byDate.get(date).push(row);
    if(!byResidentDate.has(key))byResidentDate.set(key,new Map());const residentDates=byResidentDate.get(key);
    if(!residentDates.has(date))residentDates.set(date,[]);residentDates.get(date).push(row);
    stamps.set(row,rowTimestamp(row));
  }
  const compare=(a,b)=>stamps.get(a)<stamps.get(b)?1:stamps.get(a)>stamps.get(b)?-1:0;
  const sorted=[...rows].sort(compare),residentSorted=new Map([...byResident].map(([key,items])=>[key,[...items].sort(compare)]));
  const index={rows:sourceRows,length:sourceRows.length,first:sourceRows[0],last:sourceRows.at(-1),byResident,byDate,byResidentDate,sorted,residentSorted,stamps,search,newBehavior:new Map(),newCoverage:new Map()};
  behaviorIndexes.set(store,index);return index;
}
function ownBehaviorRows(store,key,from,to){const rows=key?(behaviorIndex(store).byResident.get(key)??[]):store.behaviors;return rows.filter(row=>(!from||row.date>=from)&&(!to||row.date<=to));}
function searchedCondensedRow(store,row,query){
  const resident=store.residents[row.residentKey],text=(unit,room,interventions=[])=>`${resident?.name} ${resident?.pccId} No Behaviors Observed ${interventions.map(item=>`${item.name} ${item.outcome??''}`).join(' ')} ${unit} ${room}`.toLowerCase();
  if(text('','').includes(query))return row;
  const locations=row.locationCounts??[{unit:row.unit??'',room:row.room??'',count:row.count,excludedInterventions:row.excludedInterventions}],details=[],entryTimes=[],excludedInterventions={},matchedLocations=[];
  let count=0;
  for(const location of locations){
    const ownDetails=(row.interventionDetails??[]).filter(detail=>(detail.unit??row.unit??'')===location.unit&&(detail.room??row.room??'')===location.room),matchedDetails=ownDetails.filter(detail=>text(location.unit,location.room,detail.interventions).includes(query)),matchedExcluded={};
    let matched=matchedDetails.length,excludedTotal=0;
    for(const [name,total]of Object.entries(location.excludedInterventions??{})){excludedTotal+=total;if(text(location.unit,location.room,[{name,outcome:null}]).includes(query)){matched+=total;matchedExcluded[name]=total;excludedInterventions[name]=(excludedInterventions[name]??0)+total;}}
    if(text(location.unit,location.room).includes(query))matched+=location.count-ownDetails.length-excludedTotal;
    if(row.entryTimes){const ownTimes=row.entryTimes.filter(entry=>(entry.unit??row.unit??'')===location.unit&&(entry.room??row.room??'')===location.room);entryTimes.push(...ownTimes.filter(entry=>text(location.unit,location.room).includes(query)||matchedDetails.some(detail=>detail.time===entry.time)||(entry.excludedInterventions??[]).some(name=>Object.hasOwn(matchedExcluded,name))));}
    details.push(...matchedDetails);count+=matched;if(matched)matchedLocations.push({...location,count:matched,excludedInterventions:matchedExcluded});
  }
  return visibleBehaviorRow({...row,count,interventionDetails:details,...(row.entryTimes?{entryTimes}:{}),excludedInterventions,...(row.locationCounts?{locationCounts:matchedLocations}:{})});
}
function selectedBehaviorRow(store,row,filters){
  if(!isCondensedBehavior(row))return row;
  const query=norm(filters.search).toLocaleLowerCase('en-US');let selected=query?searchedCondensedRow(store,row,query):row;
  if(filters.unit&&selected.locationCounts){
    const locations=selected.locationCounts.filter(location=>(location.unit||store.residents[row.residentKey]?.unit)===filters.unit),excludedInterventions={};
    for(const location of locations)for(const [name,count]of Object.entries(location.excludedInterventions??{}))excludedInterventions[name]=(excludedInterventions[name]??0)+count;
    selected={...selected,count:locations.reduce((sum,location)=>sum+location.count,0),...(selected.entryTimes?{entryTimes:selected.entryTimes.filter(entry=>((entry.unit??selected.unit)||store.residents[row.residentKey]?.unit)===filters.unit)}:{}),unit:filters.unit,locationCounts:locations,interventionDetails:(selected.interventionDetails??[]).filter(detail=>((detail.unit??selected.unit)||store.residents[row.residentKey]?.unit)===filters.unit),excludedInterventions};
  }
  if(filters.worsened){const details=(selected.interventionDetails??[]).filter(detail=>detail.interventions.some(item=>item.outcome==='Worsened'));selected={...selected,count:details.length,...(selected.entryTimes?{entryTimes:selected.entryTimes.filter(entry=>details.some(detail=>detail.time===entry.time&&(detail.unit??selected.unit??'')===(entry.unit??selected.unit??'')&&(detail.room??selected.room??'')===(entry.room??selected.room??'')))}:{}),interventionDetails:details,excludedInterventions:{}};}
  return selected===row?row:visibleBehaviorRow(selected);
}
export function filterRows(store,period=periodFor(store),filters={}){const index=behaviorIndex(store),search=norm(filters.search).toLocaleLowerCase('en-US'),rows=filters.residentKey?(index.residentSorted.get(filters.residentKey)??[]):index.sorted;return rows.map(row=>selectedBehaviorRow(store,row,filters)).filter(row=>inPeriod(row,period)&&(!isCondensedBehavior(row)||row.count>0)&&(!filters.unit||(row.unit||store.residents[row.residentKey]?.unit)===filters.unit)&&(!filters.behavior||realBehaviors(row).some(b=>behaviorName(b)===filters.behavior))&&(!search||rowSearchText(store,index,row).includes(search))&&(!filters.directedAtOthers||isDirected(row))&&(!filters.worsened||behaviorInterventions(row).some(i=>i.outcome==='Worsened'))&&(!filters.noIntervention||hasNoIntervention(row))&&(!filters.noFollowUp||followUpForEntries(store,row).hasGap));}
function rowSearchText(store,index,row){if(!index.search.has(row))index.search.set(row,`${store.residents[row.residentKey]?.name} ${store.residents[row.residentKey]?.pccId} ${(row.behaviors??[]).map(behaviorName).join(' ')} ${(row.interventions??[]).map(i=>`${i.name} ${i.outcome??''}`).join(' ')} ${row.unit??''} ${row.room??''} ${(row.locationCounts??[]).map(location=>`${location.unit} ${location.room}`).join(' ')}`.toLowerCase());return index.search.get(row);}
export const isDirected=row=>realBehaviors(row).some(b=>['E0200A','E0200B'].includes(sectionForBehavior(behaviorName(b))));
export const hasNoIntervention=row=>realBehaviors(row).length>0&&(row.interventions??[]).some(i=>i.name==='No Interventions Attempted');
export function categoryOf(behavior){if(typeof behavior==='object'&&CATEGORIES.includes(behavior.category))return behavior.category;return Object.entries(PCC_CATEGORY_BEHAVIORS).find(([,names])=>names.includes(behaviorName(behavior)))?.[0]??'Other';}
const shiftSchedules=new WeakMap();
export function setShiftCount(store,count){
  if(![2,3].includes(count))throw new Error('Choose two or three shifts.');
  const current=store.settings?.shifts,day=current?.find(shift=>shift.name==='Day')??current?.[0];
  if(!day||!/^([01]\d|2[0-3]):[0-5]\d$/.test(day.start))throw new Error('Choose the Day shift start time.');
  if(current.length===count)return store;
  const shifts=[{...day,name:'Day'},...(count===3?[{name:'Evening',start:'15:00'},{name:'Night',start:'23:00'}]:[{name:'Night',start:'19:00'}])];
  if(new Set(shifts.map(shift=>shift.start)).size!==shifts.length)throw new Error('Shifts need different start times.');
  store.settings.shifts=shifts;return store;
}
function shiftSchedule(store){const source=store.settings.shifts,known=shiftSchedules.get(source);if(known&&known.signature===source.map(s=>`${s.name}|${s.start}`).join('~'))return known.shifts;const shifts=source.map(s=>({...s,minute:Number(s.start.slice(0,2))*60+Number(s.start.slice(3,5))})).sort((a,b)=>a.minute-b.minute);shiftSchedules.set(source,{signature:source.map(s=>`${s.name}|${s.start}`).join('~'),shifts});return shifts;}
export function shiftFor(store,date,time){if(!validDate(date)||!/^\d{2}:\d{2}(?::\d{2})?$/.test(time??''))return null;const minutes=Number(time.slice(0,2))*60+Number(time.slice(3,5));if(minutes<0||minutes>=1440||Number(time.slice(3,5))>59||!store.settings.shifts.length)return null;const shifts=shiftSchedule(store);const shift=shifts.filter(s=>s.minute<=minutes).at(-1)??shifts.at(-1);return {name:shift.name,date:minutes<shifts[0].minute?addDays(date,-1):date,start:shift.start,key:`${minutes<shifts[0].minute?addDays(date,-1):date}|${shift.name}`};}
export function interventionStats(store,period=periodFor(store),resident){const map=new Map(),excluded=Object.fromEntries(NOT_INTERVENTIONS.map(name=>[name,0]));for(const row of filterRows(store,period,{residentKey:resident}))for(const intervention of behaviorInterventions(row)){if(NOT_INTERVENTIONS.includes(intervention.name)){excluded[intervention.name]+=intervention.entryCount??1;continue;}let stat=map.get(intervention.name);if(!stat){stat={name:intervention.name,tried:0,better:0,same:0,worsened:0,unable:0,outcomes:0};map.set(intervention.name,stat);}stat.tried++;const outcome=intervention.outcome;if(outcome==='Better')stat.better++;else if(outcome==='Same')stat.same++;else if(outcome==='Worsened')stat.worsened++;else if(outcome==='Unable to determine')stat.unable++;if(['Better','Same','Worsened','Unable to determine'].includes(outcome))stat.outcomes++;}const rows=[...map.values()].map(s=>({...s,betterRate:s.tried?s.better/s.tried:0,betterPercent:Math.round(100*s.better/s.tried),samePercent:Math.round(100*s.same/s.tried)})).sort((a,b)=>b.betterRate-a.betterRate||b.tried-a.tried||a.name.localeCompare(b.name));return {rows,excluded,tried:rows.reduce((sum,r)=>sum+r.tried,0),outcomes:rows.reduce((sum,r)=>sum+r.outcomes,0),better:rows.reduce((sum,r)=>sum+r.better,0)};}
export function workedBest(stats){const row=(Array.isArray(stats)?stats:stats.rows).filter(s=>s.tried>=3&&s.better>s.worsened).sort((a,b)=>b.betterRate-a.betterRate||b.tried-a.tried||a.name.localeCompare(b.name))[0];return row?{...row,need:UNMET_NEEDS[row.name]??null}:null;}
export function dailySeries(store,period=periodFor(store),filters={}){
  const rows=filterRows(store,period,filters),days=period.days??dateRange(period.from,period.to);
  const count=items=>items.reduce((sum,row)=>sum+realBehaviors(row).filter(b=>!filters.behavior||behaviorName(b)===filters.behavior).length,0);
  const byDate=new Map();for(const row of rows){if(!byDate.has(row.date))byDate.set(row.date,[]);byDate.get(row.date).push(row);}const series=days.map(date=>({date,value:covered(store,'behaviors',date,filters.residentKey)?count(byDate.get(date)??[]):null}));
  const sorted=series.map(d=>d.value).filter(v=>v!==null).sort((a,b)=>a-b),middle=Math.floor(sorted.length/2),median=sorted.length?(sorted.length%2?sorted[middle]:(sorted[middle-1]+sorted[middle])/2):null;
  const prior=previousPeriod(period),priorComplete=prior.days.length>0&&prior.days.every(date=>covered(store,'behaviors',date,filters.residentKey));
  const priorBehaviors=priorComplete?count(filterRows(store,prior,filters)):null;
  const peakDay=series.filter(day=>day.value>0).reduce((best,day)=>!best||day.value>best.count||(day.value===best.count&&day.date<best.date)?{date:day.date,count:day.value}:best,null);
  const maxY=Math.max(2,Math.ceil((peakDay?.count??0)/2)*2);
  return {days:series,median,priorBehaviors,peakDay,maxY,prn:store.prn.filter(p=>inPeriod(p,period)&&(!filters.residentKey||p.residentKey===filters.residentKey)&&covered(store,'prn',p.date,p.residentKey)).map(p=>({...p,nonDrugFlag:nonDrugFlag(store,p)}))};
}
export function sunday(date){const day=new Date(dateValue(date)).getUTCDay();return addDays(date,-day);}
export function weeklyTable(store,period=periodFor(store),filters={}){const rows=filterRows(store,period,filters),weeks=uniq((period.days??[]).map(sunday)),names=uniq(rows.flatMap(r=>realBehaviors(r).map(behaviorName))).sort();return {weeks,rows:names.map(name=>{const matching=rows.filter(r=>realBehaviors(r).some(b=>behaviorName(b)===name));return {name,weeks:weeks.map(week=>{const dates=dateRange(week,addDays(week,6)).filter(d=>d>=period.from&&d<=period.to);return {week,count:dates.some(d=>!covered(store,'behaviors',d,filters.residentKey))?null:matching.filter(r=>sunday(r.date)===week).reduce((sum,r)=>sum+realBehaviors(r).filter(b=>behaviorName(b)===name).length,0)};}),total:matching.reduce((sum,r)=>sum+realBehaviors(r).filter(b=>behaviorName(b)===name).length,0),residents:uniq(matching.map(r=>r.residentKey)).length};})};}
function metric(rows){const withBehavior=rows.filter(row=>realBehaviors(row).length),stats={residents:uniq(withBehavior.map(r=>r.residentKey)).length,total:uniq(rows.map(r=>r.residentKey)).length,toward:uniq(withBehavior.filter(isDirected).map(r=>r.residentKey)).length};return stats;}
const arrow=(value,previous)=>previous===null?null:value>previous?'up':value<previous?'down':'same';
export function dashboard(store,period=periodFor(store)){
  const rows=filterRows(store,period),previous=previousPeriod(period),oldRows=filterRows(store,previous),current=metric(rows),old=metric(oldRows),priorComplete=!!previous.from&&!missingDates(store,'behaviors',previous.from,previous.to).length;
  const interventions=interventionStats(store,period),priorInterventions=interventionStats(store,previous),last7=periodFor(store,'7'),prior7=previousPeriod(last7);
  const chartedDaily=p=>{const dates=p.days??[],coveredAll=dates.length===7&&dates.every(d=>covered(store,'behaviors',d));if(!coveredAll)return null;return Object.keys(store.residents).filter(key=>dates.every(date=>(behaviorIndex(store).byResidentDate.get(key)?.get(date)??[]).some(r=>realBehaviors(r).length))).length;};
  const daily=chartedDaily(last7),oldDaily=chartedDaily(prior7),improvedValue=interventions.outcomes?interventions.better/interventions.outcomes:null,improvedPrevious=priorComplete&&priorInterventions.outcomes?priorInterventions.better/priorInterventions.outcomes:null;
  const make=(value,total,prior)=>({value,total,previous:prior,direction:value===null?null:arrow(value,prior)});
  const countBehaviors=items=>items.reduce((sum,row)=>sum+realBehaviors(row).length,0),countCategory=(items,name)=>items.reduce((sum,row)=>sum+realBehaviors(row).filter(b=>categoryOf(b)===name).length,0),countShift=(items,name)=>countBehaviors(items.filter(row=>shiftFor(store,row.date,row.time)?.name===name)),countUnit=(items,name)=>countBehaviors(items.filter(row=>(row.unit||store.residents[row.residentKey]?.unit||'-')===name));
  const categoryBars=CATEGORIES.map(name=>({name,count:countCategory(rows,name),previous:priorComplete?countCategory(oldRows,name):null}));
  const shiftBars=store.settings.shifts.map(shift=>({name:shift.name,count:countShift(rows,shift.name),previous:priorComplete?countShift(oldRows,shift.name):null}));
  const unitNames=uniq([...rows,...(priorComplete?oldRows:[])].flatMap(row=>row.locationCounts?row.locationCounts.map(location=>location.unit||store.residents[row.residentKey]?.unit||'-'):[row.unit||store.residents[row.residentKey]?.unit||'-'])).sort();
  const unitBars=unitNames.flatMap(name=>{const count=countUnit(rows,name),before=countUnit(oldRows,name);return count||priorComplete&&before?[{name,count,previous:priorComplete?before:null}]:[];});
  const entryCount=items=>items.reduce((sum,row)=>sum+behaviorEntryCount(row),0),noIntervention={count:entryCount(rows.filter(hasNoIntervention)),total:entryCount(rows.filter(row=>realBehaviors(row).length))},missingIntervention={...make(noIntervention.count,noIntervention.total,priorComplete?entryCount(oldRows.filter(hasNoIntervention)):null),count:noIntervention.count};
  return {period,previousPeriod:previous,entries:entryCount(rows),noIntervention,missingIntervention,behaviors:countBehaviors(rows),residentsWithBehaviors:make(current.residents,current.total,priorComplete?old.residents:null),towardOthers:make(current.toward,current.total,priorComplete?old.toward:null),improved:{...make(improvedValue,interventions.outcomes,improvedPrevious),previousUnavailableReason:!priorComplete?'missing-coverage':!priorInterventions.outcomes?'no-outcomes':null,better:interventions.better,percent:improvedValue===null?null:Math.round(improvedValue*100)},chartedDaily:make(daily,current.total,oldDaily),categoryBars,shiftBars,unitBars};
}
export function latestReview(store,key){return store.reviews.filter(r=>r.residentKey===key).sort((a,b)=>b.savedAt.localeCompare(a.savedAt)).at(0)??null;}
export function reviewOutcomes(store){
  const result={reviewed:0,counted:0,rows:[],fewer:0,same:0,more:0,pendingRecent:0,pendingCoverage:0};
  const through=throughDate(store,'behaviors');
  for(const [key,resident]of Object.entries(store.residents)){
    const review=latestReview(store,key);if(!review)continue;
    result.reviewed++;
    const reviewDate=localWallClockStamp(review.savedAt).slice(0,10);
    if(!through){result.pendingCoverage++;continue;}
    const elapsed=(dateValue(through)-dateValue(reviewDate))/DAY;
    if(elapsed<7){result.pendingRecent++;continue;}
    const days=Math.min(elapsed,30),beforeFrom=addDays(reviewDate,-days),beforeTo=addDays(reviewDate,-1),afterFrom=addDays(reviewDate,1),afterTo=addDays(reviewDate,days);
    if(missingDates(store,'behaviors',beforeFrom,beforeTo,key).length||missingDates(store,'behaviors',afterFrom,afterTo,key).length){result.pendingCoverage++;continue;}
    const count=(from,to)=>ownBehaviorRows(store,key,from,to).reduce((sum,row)=>sum+realBehaviors(row).length,0);
    const before=count(beforeFrom,beforeTo),after=count(afterFrom,afterTo);
    result.rows.push({resident,key,review,reviewDate,days,before,after});
    result[after<before?'fewer':after===before?'same':'more']++;
  }
  result.rows.sort((a,b)=>Number(b.after>b.before)-Number(a.after>a.before)||a.reviewDate.localeCompare(b.reviewDate)||a.key.localeCompare(b.key));
  result.counted=result.rows.length;
  return result;
}
export function isNewBehavior(store,row,name){const from=addDays(row.date,-30),to=addDays(row.date,-1),index=behaviorIndex(store),coverageKey=JSON.stringify(store.coverage.behaviors),key=JSON.stringify([row.residentKey,from,rowTimestamp(row),name,coverageKey]);if(index.newBehavior.has(key))return index.newBehavior.get(key);const coverageCacheKey=JSON.stringify([row.date,coverageKey,store.coverageGaps?.length?row.residentKey:null]);if(!index.newCoverage.has(coverageCacheKey))index.newCoverage.set(coverageCacheKey,!missingDates(store,'behaviors',from,to,row.residentKey).length);const value=index.newCoverage.get(coverageCacheKey)&&!(index.byResident.get(row.residentKey)??[]).some(prior=>prior.date>=from&&rowTimestamp(prior)<rowTimestamp(row)&&realBehaviors(prior).some(b=>behaviorName(b)===name));index.newBehavior.set(key,value);return value;}
export function risingFlag(store,key){const week=periodFor(store,'7'),prior=previousPeriod(week);if(week.days.length!==7||prior.days.length!==7||missingDates(store,'behaviors',prior.from,week.to,key).length)return null;const review=latestReview(store,key);if(review&&localWallClockStamp(review.savedAt)>=`${week.from}T00:00:00`)return null;const count=period=>filterRows(store,period,{residentKey:key}).reduce((total,row)=>total+realBehaviors(row).length,0),current=count(week),previous=count(prior);return current>=previous*2&&current>=previous+3?{current,previous,hover:`This week ${current} · last week ${previous}`}:null;}
export function sinceReviewRows(store,key,period=periodFor(store)){const review=latestReview(store,key),cutoff=review?.reviewedThrough||review?.savedAt;return filterRows(store,period,{residentKey:key}).flatMap(row=>{
  if(!cutoff||rowTimestamp(row)>cutoff.slice(0,19))return [row];
  if(!isCondensedBehavior(row)||row.date!==cutoff.slice(0,10))return [];
  const interventionDetails=(row.interventionDetails??[]).filter(detail=>rowTimestamp({date:row.date,time:detail.time})>cutoff.slice(0,19));
  return interventionDetails.length?[visibleBehaviorRow({...row,interventionDetails,excludedInterventions:{}})]:[];
});}
export function reviewFlags(store,key,period=periodFor(store)){const rows=sinceReviewRows(store,key,period),flags=[];if(rows.some(isDirected))flags.push('Directed at others');if(rows.some(r=>realBehaviors(r).some(b=>isNewBehavior(store,r,behaviorName(b)))))flags.push('New behavior');if(rows.some(r=>(r.interventions??[]).some(i=>i.outcome==='Worsened')))flags.push('Worsened after intervention');if(rows.some(hasNoIntervention))flags.push('No intervention');if(risingFlag(store,key))flags.push('Rising');return flags;}
export function mostOften(store,key,period=periodFor(store)){const rows=filterRows(store,period,{residentKey:key}).filter(r=>/^\d{2}:\d{2}/.test(r.time??'')),points=rows.flatMap(r=>realBehaviors(r).map(()=>Number(r.time.slice(0,2))*60+Number(r.time.slice(3,5))));if(!points.length)return null;let best={start:0,count:-1,total:points.length};for(const start of uniq(points).sort((a,b)=>a-b)){const count=points.filter(m=>(m-start+1440)%1440<240).length;if(count>best.count)best={start,count,total:points.length};}return {...best,end:(best.start+240)%1440,startTime:`${String(Math.floor(best.start/60)).padStart(2,'0')}:${String(best.start%60).padStart(2,'0')}`,endTime:`${String(Math.floor(((best.start+240)%1440)/60)).padStart(2,'0')}:${String((best.start+240)%60).padStart(2,'0')}`};}
export function residentSummary(store,key,period=periodFor(store)){const resident=store.residents[key],rows=filterRows(store,period,{residentKey:key}),since=sinceReviewRows(store,key,period),interventions=interventionStats(store,period,key),review=latestReview(store,key),reviewPending=!!store.reviewDrafts&&Object.hasOwn(store.reviewDrafts,key),outcomes=since.flatMap(realInterventions).filter(i=>['Better','Same','Worsened','Unable to determine'].includes(i.outcome));return {resident,key,rows,latest:rows.find(r=>realBehaviors(r).length)??rows[0]??null,review,lastReview:review,reviewPending,flags:reviewFlags(store,key,period),rising:risingFlag(store,key),sinceReview:since.reduce((sum,r)=>sum+realBehaviors(r).length,0),sinceReviewRows:since,better:outcomes.filter(i=>i.outcome==='Better').length,outcomes:outcomes.length,interventions,workedBest:workedBest(interventions),window:mostOften(store,key,period),refusingCare:since.some(r=>realBehaviors(r).some(b=>behaviorName(b)==='Refusing Care')),directedAtOthers:since.some(isDirected),reviews:store.reviews.filter(r=>r.residentKey===key).sort((a,b)=>b.savedAt.localeCompare(a.savedAt))};}
export function residentReviewList(store,period=periodFor(store)){return Object.keys(store.residents).map(key=>residentSummary(store,key,period)).filter(r=>r.flags.length||r.reviewPending).sort((a,b)=>(b.latest?.date??'').localeCompare(a.latest?.date??'')||a.resident.name.localeCompare(b.resident.name));}
export function appendReview(store,input){
  if(!store.residents[input.residentKey])throw new Error('Choose a resident.');
  if(!norm(input.author))throw new Error('A review author is needed.');
  if(!input.savedAt||!Number.isFinite(Date.parse(input.savedAt)))throw new Error('A review save time is needed.');
  const otherCause=input.otherCause===undefined?'':input.otherCause;
  if(typeof otherCause!=='string'||otherCause.length>200||(input.investigated&&Object.hasOwn(input.investigated,'other')&&typeof input.investigated.other!=='boolean'))throw new Error('The Other cause note is invalid.');
  const investigated=Object.fromEntries(INVESTIGATE.map(key=>[key,!!input.investigated?.[key]]));
  if(investigated.other&&!INVESTIGATE.some(key=>key!=='other'&&investigated[key])&&!norm(otherCause))throw new Error('Add a short note for Other.');
  const review={...copy(input),id:input.id??`review-${input.residentKey}-${input.savedAt}`,reviewedThrough:input.reviewedThrough??reviewCutoff(store,input.savedAt),context:norm(input.context),note:norm(input.note),otherCause:investigated.other?norm(otherCause):'',investigated,carePlanKardex:!!input.carePlanKardex};
  if(store.reviews.some(r=>r.id===review.id))throw new Error('That review already exists.');
  store.reviews.push(review);return review;
}
export function setLongStay(store,key,value){if(!store.residents[key])throw new Error('Choose a resident.');store.residents[key].longStay=!!value;return store;}
function itemDays(store,key,item,from,to){const days=dateRange(from,to),rows=ownBehaviorRows(store,key,from,to);return days.map(date=>({date,value:covered(store,'behaviors',date,key)?rows.some(row=>row.date===date&&realBehaviors(row).some(b=>item.behaviors.includes(behaviorName(b)))):null}));}
function refusalReviewFor(store,key,from,ard){
  if(!from)return null;
  const through=addDays(ard,14);
  return store.reviews.filter(review=>{
    if(review.residentKey!==key||!['yes','no'].includes(review.refusalAgainstGoals)||!Number.isFinite(Date.parse(review.savedAt)))return false;
    const date=localWallClockStamp(review.savedAt).slice(0,10);return date>=from&&date<=through;
  }).sort((a,b)=>Date.parse(b.savedAt)-Date.parse(a.savedAt))[0]??null;
}
export function sectionE(store,key,ard,priorArd=null){
  const from=validDate(ard)?addDays(ard,-6):null,currentMissing=from?missingDates(store,'behaviors',from,ard,key):[],priorFrom=validDate(priorArd)?addDays(priorArd,-6):null,priorMissing=priorFrom?missingDates(store,'behaviors',priorFrom,priorArd,key):[],priorInvalid=!!(from&&priorFrom&&priorArd>=from),complete=!!from&&!currentMissing.length,priorComplete=!!priorFrom&&!priorInvalid&&!priorMissing.length;
  const refusalReview=refusalReviewFor(store,key,from,ard);
  const rows=SECTION_E.map(item=>{const grid=from?itemDays(store,key,item,from,ard):[],days=grid.filter(d=>d.value===true).length,priorGrid=priorFrom?itemDays(store,key,item,priorFrom,priorArd):[],priorDays=priorGrid.filter(d=>d.value===true).length,support=complete?(item.binary?(days?'Check':'Not checked'):days===0?0:days<=3?1:days<=6?2:3):null,againstGoals=item.code==='E0800'&&refusalReview?.refusalAgainstGoals==='no'?{support:0,supportLabel:'0 · Not against goals',hover:`Review ${shortDate(localWallClockStamp(refusalReview.savedAt).slice(0,10))}: refusal not against the resident's goals. Not coded at E0800.`,refusalReview}:{};return {...item,grid,days:complete?days:null,observedDays:days,prior:priorComplete?priorDays:null,priorGrid,support,...againstGoals};});
  let change=null;if(priorFrom){const up=[],down=[];if(complete&&priorComplete)for(const row of rows){if(row.days>row.prior)up.push(row.code);if(row.days<row.prior)down.push(row.code);}change={value:!complete||!priorComplete?'-':up.length&&down.length?'-':up.length?'Worse':down.length?'Improved':'Same',up,down,mixed:!!(up.length&&down.length),missing:uniq([...currentMissing,...priorMissing]),priorInvalid};}
  const mapped=new Set(SECTION_E.flatMap(item=>item.behaviors)),outside=new Map(),lookbackRows=from?ownBehaviorRows(store,key,from,ard):[];
  for(const row of lookbackRows)for(const b of realBehaviors(row)){const name=behaviorName(b);if(!mapped.has(name))outside.set(name,(outside.get(name)??0)+1);}
  const agitatedDays=uniq(lookbackRows.filter(row=>realBehaviors(row).some(b=>behaviorName(b)==='Agitated')).map(row=>row.date)).length;
  return {ard,from,priorArd:priorFrom?priorArd:null,priorFrom,complete,priorComplete,priorInvalid,priorBefore:from,missing:currentMissing,priorMissing,coverageRanges:mergeCoverage(store.coverage.behaviors),agitatedDays,rows,change,notInSectionE:[...outside].map(([name,count])=>({name,count}))};
}
export function qualityMeasure(store){const through=throughDate(store,'behaviors'),from=through?addDays(through,-6):null,residentKeys=uniq((from?ownBehaviorRows(store,null,from,through):[]).map(r=>r.residentKey)),longStay=residentKeys.filter(key=>store.residents[key]?.longStay),notMarked=residentKeys.filter(key=>!store.residents[key]?.longStay),missing=from?missingDates(store,'behaviors',from,through):[],complete=!!from&&!missing.length;const qualifying=longStay.filter(key=>sectionE(store,key,through).rows.some(r=>['E0200A','E0200B','E0200C','E0800','E0900'].includes(r.code)&&Number(r.support)>0));return {from,through,complete,missing,value:complete?qualifying.length:null,total:longStay.length,percent:complete&&longStay.length?Math.round(qualifying.length/longStay.length*100):null,residents:qualifying.map(key=>store.residents[key]),notMarked:notMarked.map(key=>store.residents[key])};}
export function strengthValue(strength){const m=norm(strength).match(/^(\d+(?:\.\d+)?)\s*(mcg|mg|g)\b/i);if(!m||/\//.test(strength))return null;return Number(m[1])*({mcg:.001,mg:1,g:1000}[m[2].toLowerCase()]);}
const isGdrEvent=mark=>['gdr-attempt','gdr-contraindicated'].includes(mark.type);
function manualGdrCourse(marks,boundary=null){
  const startedMark=marks.filter(mark=>mark.type==='started'&&validDate(mark.date)&&(!boundary||mark.date>boundary)).sort((a,b)=>a.date.localeCompare(b.date)).at(-1)??null;
  const stoppedMark=startedMark?marks.filter(mark=>mark.type==='stopped'&&validDate(mark.date)&&mark.date>=startedMark.date).sort((a,b)=>a.date.localeCompare(b.date))[0]??null:null;
  return {started:startedMark?.date??null,startedMark,startedBy:startedMark?.author??null,startedKnown:!!startedMark,stopped:stoppedMark?.date??null,stoppedMark,stoppedBy:stoppedMark?.author??null,gdrStopped:!!stoppedMark};
}
function courseAroundStart(marks,startedMark,today){
  const starts=marks.filter(mark=>mark.type==='started'&&validDate(mark.date)).sort((a,b)=>a.date.localeCompare(b.date)),index=starts.indexOf(startedMark),next=starts[index+1]??null;
  const stopped=marks.filter(mark=>mark.type==='stopped'&&validDate(mark.date)&&mark.date>=startedMark.date&&(!next||mark.date<next.date)).sort((a,b)=>a.date.localeCompare(b.date))[0]??null;
  const events=marks.filter(mark=>isGdrEvent(mark)&&validDate(mark.date)&&mark.date>=startedMark.date&&mark.date<=today&&(!next||mark.date<next.date)&&(!stopped||mark.date<=stopped.date));
  return {next,stopped,events};
}
const beforeStartedMessage=date=>`Before the start date (${shortDate(date)}, ${date.slice(0,4)}). Choose a later date.`;
const afterStoppedMessage=date=>`After the stop date (${shortDate(date)}, ${date.slice(0,4)}). Choose a date on or before it.`;
const restartAfterStoppedMessage=date=>`Stopped on ${shortDate(date)}, ${date.slice(0,4)}. Choose a later start date.`;
export function addMark(store,input,{today=localWallClockStamp().slice(0,10)}={}){
  if(!store.residents[input.residentKey])throw new Error('Choose a resident.');
  if(!['started','stopped','gdr-attempt','gdr-contraindicated','extension'].includes(input.type)||!validDate(input.date)||!norm(input.drugKey)||!norm(input.author))throw new Error('The mark is incomplete.');
  if(['started','stopped','gdr-attempt','gdr-contraindicated'].includes(input.type)){
    if(!validDate(today)||input.date>today)throw new Error('Choose a date on or before today.');
    const medication=psychotropics(store,input.residentKey).rows.find(row=>row.drugKey===canonicalDrugKey(input.drugKey));
    if(input.type==='started'){
      if(!medication||medication.prnOnly||medication.manualGdrOnly)throw new Error('Started marks are only available for scheduled psychotropics.');
      if(medication.gdrRestartBoundary&&input.date<=medication.gdrRestartBoundary)throw new Error(`Off the Order Listing on ${shortDate(medication.gdrRestartBoundary)}, ${medication.gdrRestartBoundary.slice(0,4)}. Choose a later date.`);
      if(medication.stopped&&input.date<=medication.stopped)throw new Error(restartAfterStoppedMessage(medication.stopped));
    }else{
      if(input.type==='stopped'&&!medication?.started)throw new Error('Enter a Started date before a Stopped date.');
      if(medication?.started&&input.date<medication.started)throw new Error(beforeStartedMessage(medication.started));
      if(input.type==='stopped'){
        if(medication.stopped)throw new Error('This course already has a Stopped date. Edit or remove it first.');
        const matching=store.marks.filter(mark=>markMatches(mark,input.residentKey,canonicalDrugKey(input.drugKey)));
        if(courseAroundStart(matching,medication.startedMark,today).events.some(mark=>mark.date>input.date))throw new Error('A GDR mark is after this stop date. Choose a later stop date.');
      }else if(medication?.stopped&&input.date>medication.stopped)throw new Error(afterStoppedMessage(medication.stopped));
    }
  }
  if(input.type==='extension'){
    if(!validDate(input.untilDate)||input.untilDate<input.date)throw new Error('Choose an extension end date on or after its date.');
    const medications=currentOrderRows(store).filter(o=>o.residentKey===input.residentKey&&drugKey(o)===canonicalDrugKey(input.drugKey));
    if(medications.some(o=>o.psychotropicClass==='antipsychotic'))throw new Error('Antipsychotic PRN orders do not use an extension mark.');
  }
  let serial=store.marks.length+1;while(store.marks.some(m=>m.id===`mark-${serial}-${input.date}`))serial++;
  const mark={...copy(input),drugKey:canonicalDrugKey(input.drugKey),id:input.id??`mark-${serial}-${input.date}`,...(['started','stopped'].includes(input.type)?{enteredOn:today}:{})};
  if(store.marks.some(m=>m.id===mark.id))throw new Error('That mark already exists.');store.marks.push(mark);return mark;
}
export function updateMark(store,id,input,{today=localWallClockStamp().slice(0,10)}={}){
  const index=store.marks.findIndex(mark=>mark.id===id),original=store.marks[index];
  if(!original)throw new Error('That mark is no longer available.');
  if(!['started','stopped'].includes(original.type)||!plainObject(input)||Object.keys(input).some(key=>!['date','author'].includes(key))||!validDate(input.date)||(Object.hasOwn(input,'author')&&!norm(input.author)))throw new Error('The date correction is incomplete.');
  if(!validDate(today)||input.date>today)throw new Error('Choose a date on or before today.');
  const marks=store.marks.filter(mark=>markMatches(mark,original.residentKey,original.drugKey));
  const medication=psychotropics(store,original.residentKey).rows.find(row=>row.drugKey===canonicalDrugKey(original.drugKey));
  if(original.type==='started'){
    const course=courseAroundStart(marks,original,today),previousStop=marks.filter(mark=>mark.type==='stopped'&&validDate(mark.date)&&mark.date<original.date).sort((a,b)=>a.date.localeCompare(b.date)).at(-1);
    if(medication?.gdrRestartBoundary&&input.date<=medication.gdrRestartBoundary)throw new Error(`Off the Order Listing on ${shortDate(medication.gdrRestartBoundary)}, ${medication.gdrRestartBoundary.slice(0,4)}. Choose a later date.`);
    if(previousStop&&input.date<=previousStop.date)throw new Error(restartAfterStoppedMessage(previousStop.date));
    if(course.next&&input.date>=course.next.date)throw new Error('Choose a start date before the next Started date.');
    if(course.stopped&&input.date>course.stopped.date)throw new Error(afterStoppedMessage(course.stopped.date));
    if(course.events.some(mark=>mark.date<input.date))throw new Error('A GDR mark is before this start date. Choose an earlier start date.');
  }else{
    const started=marks.filter(mark=>mark.type==='started'&&validDate(mark.date)&&mark.date<=original.date).sort((a,b)=>a.date.localeCompare(b.date)).at(-1);
    if(!started)throw new Error('Enter a Started date before a Stopped date.');
    const course=courseAroundStart(marks,started,today);
    if(input.date<started.date)throw new Error(beforeStartedMessage(started.date));
    if(course.next&&input.date>=course.next.date)throw new Error('Choose a stop date before the next Started date.');
    if(course.events.some(mark=>mark.date>input.date))throw new Error('A GDR mark is after this stop date. Choose a later stop date.');
  }
  const corrected={...original,date:input.date,...(Object.hasOwn(input,'author')?{author:input.author}:{})};
  store.marks[index]=corrected;return corrected;
}
export function removeMark(store,id){const index=store.marks.findIndex(mark=>mark.id===id);if(index<0)throw new Error('That mark is no longer available.');return store.marks.splice(index,1)[0];}
const quarter=date=>`${date.slice(0,4)}-${Math.floor((Number(date.slice(5,7))-1)/3)}`;
export function gdrWindow(started,asOf,attempts=[],contraindications=[]){
  if(!validDate(started)||!validDate(asOf)||asOf<started)return null;
  const windows=[];
  for(let index=0;index<200;index++){
    const from=addMonths(started,index*12);if(from>asOf)break;
    const to=addDays(addMonths(started,(index+1)*12),-1),applicable=attempts.filter(a=>validDate(a.date)&&a.date>=from&&a.date<=to&&a.date<=asOf),contra=contraindications.some(c=>validDate(c.date)&&c.date>=from&&c.date<=to&&c.date<=asOf);
    const firstYearMarks=index===0?[...applicable,...contraindications.filter(c=>validDate(c.date)&&c.date>=from&&c.date<=to&&c.date<=asOf)]:[];let met=index===0?firstYearMarks.some(a=>firstYearMarks.some(b=>a.date<b.date&&quarter(a.date)!==quarter(b.date)&&b.date>=addMonths(a.date,1))):contra||applicable.length>0;
    const endQuarterStart=`${to.slice(0,4)}-${String(Math.floor((Number(to.slice(5,7))-1)/3)*3+1).padStart(2,'0')}-01`,previousQuarterEnd=addDays(endQuarterStart,-1),monthBeforeEnd=addMonths(to,-1),firstDue=previousQuarterEnd<monthBeforeEnd?previousQuarterEnd:monthBeforeEnd,attemptNumber=index===0&&firstYearMarks.length?2:1,due=index===0&&attemptNumber===1?firstDue:to;
    const secondOpens=index===0&&!met&&firstYearMarks.length?firstYearMarks.map(a=>{const quarterStart=`${a.date.slice(0,4)}-${String(Math.floor((Number(a.date.slice(5,7))-1)/3)*3+1).padStart(2,'0')}-01`,nextQuarter=addMonths(quarterStart,3),monthLater=addMonths(a.date,1);return nextQuarter>monthLater?nextQuarter:monthLater;}).sort()[0]:null,firstYearClosed=!!(secondOpens&&secondOpens>to);
    windows.push({from,to,due,firstDue:index===0?firstDue:null,index,needed:index===0?2:1,attemptNumber,met,contraindicated:contra,attempts:applicable,firstYearMarkCount:firstYearMarks.length,firstYearClosed});
  }
  const current=windows.at(-1),previous=windows.at(-2)??null,previousWindowMissed=!!(current.index>0&&!current.met&&previous&&!previous.met),overdue=!current.met&&(current.index===0?asOf>current.due||current.firstYearClosed:previousWindowMissed),missedRun=[];for(let position=windows.length-2;position>=0&&!windows[position].met;position--)missedRun.push(windows[position]);const missed=missedRun.at(-1),overdueSince=overdue?(previousWindowMissed?(missed.index===0&&(!missed.firstYearMarkCount||missed.firstYearClosed)?addDays(missed.firstDue,1):addDays(missed.to,1)):addDays(current.firstYearClosed?current.firstDue:current.due,1)):null;
  return {...current,windows,previous,previousWindowMissed,overdue,overdueSince};
}
const seenDates=order=>uniq([...(order.seenOn??[]),order.snapshotDate].filter(validDate)).sort();
const currentSeenDates=order=>seenDates(order).filter(date=>!(order.historySeenOn??[]).includes(date));
// Historical-only sightings and closed rows from older files are not current orders.
// Keep the raw file unchanged on open; the save projection removes them later.
function currentOrderRows(store){return store.orders.filter(order=>!isStruckOutOrder(order)&&orderStatusDisposition(order)!=='closed'&&currentSeenDates(order).length);}
export function withoutLegacyOrderHistory(store){
  const next=copy(store);delete next.orderHistoryCoverage;
  next.orders=currentOrderRows(next).map(order=>{
    if(!order.historySeenOn?.length){const row={...order};delete row.historySeenOn;return row;}
    const dates=currentSeenDates(order),row={...order,seenOn:dates,snapshotDate:dates.at(-1)};delete row.historySeenOn;
    if(row.orderDates!==undefined)row.orderDates=Object.fromEntries(Object.entries(row.orderDates).filter(([date])=>dates.includes(date)));
    const printed=orderDateAt(order,row.snapshotDate);delete row.orderDate;if(printed&&printed<=row.snapshotDate)row.orderDate=printed;
    return row;
  });
  return next;
}
export function orderDateAt(order,snapshot){const date=order.orderDates&&Object.hasOwn(order.orderDates,snapshot)?order.orderDates[snapshot]:order.orderDate;return validDate(date)?date:null;}
function gdrRestartBoundary(history,listingDates){
  const present=new Set(history.flatMap(currentSeenDates)),scheduled=new Map();
  for(const order of history.filter(order=>!order.prn))for(const date of currentSeenDates(order)){if(!scheduled.has(date))scheduled.set(date,[]);scheduled.get(date).push(order);}
  const printedAt=(order,date)=>{const printed=orderDateAt(order,date);return printed&&printed<=date?printed:null;};
  const sameOrder=(before,beforeDate,after,afterDate)=>{
    if(norm(before.orderText)!==norm(after.orderText))return false;
    const oldDate=printedAt(before,beforeDate),newDate=printedAt(after,afterDate);
    if(oldDate&&newDate)return oldDate===newDate;
    return !newDate||newDate<=beforeDate;
  };
  let previous=null,missing=null,restart=null;
  for(const date of listingDates){
    if(!present.has(date)){missing=date;continue;}
    const after=scheduled.get(date)??[];if(!after.length)continue;
    if(missing){const before=scheduled.get(previous)??[],changed=before.length?!before.some(order=>after.some(next=>sameOrder(order,previous,next,date))):after.every(order=>{const printed=printedAt(order,date);return printed&&printed>missing;});if(changed)restart=missing;missing=null;}
    previous=date;
  }
  return restart;
}
function residentOrderListingDates(store,resident){
  const dates=resident?.orderListingDates;if(dates===undefined)return [];
  if(!Array.isArray(dates)||new Set(dates).size!==dates.length||dates.some(date=>!validDate(date)||!(store.coverage?.orders??[]).some(range=>range.from===date&&range.to===date)))throw new Error('A resident Order Listing date is invalid.');
  return dates;
}
function residentFirstOrderListingDate(store,resident){
  const date=resident?.firstOrderListingDate;if(date===undefined)return null;
  if(!validDate(date)||!(store.coverage?.orders??[]).some(range=>range.from===date&&range.to===date))throw new Error('A resident first Order Listing date is invalid.');
  const ownFirstDate=currentOrderRows(store).filter(order=>order.residentKey===resident.key).flatMap(currentSeenDates).sort()[0];
  if(ownFirstDate&&date>ownFirstDate)throw new Error('A resident first Order Listing date is after an observed order.');
  return date;
}
// Re-evaluate stored Order Listing eligibility from its printed source text.
// Older V1 files can retain a psychotropic class/name on monitoring rows.
// Keep those records intact; they do not establish a medication or its status.
function isStoredMedicationOrder(order){return (order.orderCategory===undefined||norm(order.orderCategory).toLowerCase()==='pharmacy')&&!!firstPrintedMedicationStrength(norm(order.orderText));}
export function orderStatusDisposition(order){const status=norm(typeof order==='string'?order:order?.status).toLowerCase().replace(/\s+/g,' ');if(status==='active')return 'active';if(/^(on hold|hold|held|suspended)$/.test(status))return 'hold';if(/^(discontinued|inactive|completed|stopped|cancelled|canceled|expired|struck out|void|voided|d\/c|dc)$/.test(status))return 'closed';return 'unknown';}
const NON_DRUG_HOVER='CMS Appendix PP: non-drug approaches are considered first unless contraindicated. The attempt may be in eMAR or notes outside POC; check there. Sleep medications are not checked.';
function sleepPrn(store,dose){
  if(dose.psychotropicClass==='hypnotic')return true;
  const through=throughDate(store,'orders');if(!through)return false;
  return currentOrderRows(store).some(order=>isStoredMedicationOrder(order)&&order.residentKey===dose.residentKey&&drugKey(order)===drugKey(dose)&&order.prn&&orderStatusDisposition(order)==='active'&&currentSeenDates(order).includes(through)&&/\b(?:sleep|insomnia)\b/i.test(order.orderText));
}
function nonDrugCheck(store,dose,statusConflicts){
  const unavailable=reason=>({applicable:true,checked:false,reason,flag:null});
  if(!dose.psychotropicClass||dose.pain===true||sleepPrn(store,dose))return {applicable:false,checked:false,reason:null,flag:null};
  if(!covered(store,'behaviors',dose.date,dose.residentKey))return unavailable('missing-behavior');
  if(!covered(store,'prn',dose.date,dose.residentKey))return unavailable('missing-prn');
  const shift=shiftFor(store,dose.date,dose.time);if(!shift)return unavailable('missing-time');
  const attempted=(behaviorIndex(store).byResident.get(dose.residentKey)??[]).some(row=>covered(store,'behaviors',row.date)&&shiftFor(store,row.date,row.time)?.key===shift.key&&realInterventions(row).length>0||isCondensedBehavior(row)&&(row.interventionDetails??[]).some(detail=>covered(store,'behaviors',row.date)&&shiftFor(store,row.date,detail.time)?.key===shift.key&&realInterventions(detail).length>0));
  if(attempted)return {applicable:true,checked:true,reason:null,flag:null};
  if(missingDates(store,'behaviors',shift.date,dose.date,dose.residentKey).length)return unavailable('missing-behavior');
  const coverage=coverageSummary(store),knownOrders=currentOrderRows(store).filter(order=>isStoredMedicationOrder(order)&&order.residentKey===dose.residentKey&&drugKey(order)===drugKey(dose)),currentOrders=knownOrders.filter(order=>currentSeenDates(order).includes(coverage.orders)&&!isStruckOutOrder(order)),stale=coverage.ordersStale||currentOrders.some(order=>statusConflicts.has(order))||!!(coverage.orders&&knownOrders.length&&!currentOrders.some(order=>orderStatusDisposition(order)==='active'));
  const flag={type:'non-drug',label:`${gdrDateLabel(dose.date,coverage.behaviors??coverage.orders??coverage.prn??dose.date)}, no non-drug attempt that shift`,tone:stale?'grey':'black',counted:!stale,date:dose.date,source:SOURCES.cms,hover:NON_DRUG_HOVER};
  return {applicable:true,checked:true,reason:null,flag};
}
export function nonDrugFlag(store,dose,statusConflicts=orderStatusConflicts(store,throughDate(store,'orders'))){return nonDrugCheck(store,dose,statusConflicts).flag;}
export function prnWeeklyTable(store,period=periodFor(store),{residentKey:resident}={}){
  const weeks=uniq((period.days??dateRange(period.from,period.to)).map(sunday)),groups=new Map(),statusConflicts=orderStatusConflicts(store,throughDate(store,'orders'));
  const doses=store.prn.filter(dose=>inPeriod(dose,period)&&(!resident||dose.residentKey===resident)&&covered(store,'prn',dose.date,dose.residentKey)).slice().sort((left,right)=>left.date.localeCompare(right.date)||(left.time??'').localeCompare(right.time??'')||left.key.localeCompare(right.key));
  for(const dose of doses){const key=drugKey(dose);if(!groups.has(key))groups.set(key,[]);groups.get(key).push(dose);}
  const summary=checks=>{
    const applicable=checks.filter(check=>check.applicable),checked=applicable.filter(check=>check.checked).length,uncheckable=applicable.length-checked,count=applicable.filter(check=>check.flag).length,allMissingBehavior=uncheckable>0&&applicable.filter(check=>!check.checked).every(check=>check.reason==='missing-behavior');
    const value=uncheckable&&!checked?null:count;
    let hover=value===null?(allMissingBehavior?'Not checked. No Behavior report covers these days.':'Not checked. A dose time or report coverage is unavailable.'):NON_DRUG_HOVER;
    if(checked&&uncheckable)hover+=` ${uncheckable} ${uncheckable===1?'dose was':'doses were'} not checked${allMissingBehavior?' because no Behavior report covers these days':''}.`;
    return {value,count,checked,uncheckable,hover};
  };
  const rows=[...groups].map(([key,items])=>{
    const checks=new Map(items.map(dose=>[dose,nonDrugCheck(store,dose,statusConflicts)])),nonDrugApplicable=[...checks.values()].some(check=>check.applicable),latest=items.at(-1);
    return {drugKey:key,name:latest.drugName||key,psychotropicClass:latest.psychotropicClass??null,nonDrugApplicable,weeks:weeks.map(week=>{const bucket=items.filter(dose=>sunday(dose.date)===week);return {week,count:bucket.length,doses:copy(bucket),nonDrug:nonDrugApplicable?summary(bucket.map(dose=>checks.get(dose))):null};}),total:items.length,doses:copy(items),nonDrugTotal:nonDrugApplicable?summary([...checks.values()]):null};
  }).sort((left,right)=>left.name.localeCompare(right.name)||left.drugKey.localeCompare(right.drugKey));
  return {weeks,rows,total:doses.length};
}
function groupedNonDrugFlag(store,resident,key,statusConflicts){const through=throughDate(store,'prn');if(!through)return null;const from=addDays(through,-29),flags=store.prn.filter(dose=>dose.residentKey===resident&&drugKey(dose)===key&&dose.date>=from&&dose.date<=through).map(dose=>nonDrugFlag(store,dose,statusConflicts)).filter(Boolean);if(!flags.length)return null;const dates=uniq(flags.map(flag=>flag.date)).sort(),stale=flags.some(flag=>!flag.counted);return {...flags[0],label:`${flags.length} ${flags.length===1?'dose':'doses'}, no non-drug attempt that shift`,tone:stale?'grey':'black',counted:!stale,count:flags.length,dates,hover:`Last 30 days: ${dates.map(date=>gdrDateLabel(date,through)).join(', ')}. ${flags[0].hover}`};}
const gdrDateLabel=(date,asOf)=>shortDate(date);
export function psychotropics(store,resident){
  const coverage=coverageSummary(store),through=coverage.orders,statusConflicts=orderStatusConflicts(store,through),stale=coverage.ordersStale,reportDate=coverage.behaviors??through??coverage.prn,rows=[],groups=new Map();
  for(const order of currentOrderRows(store).filter(o=>o.psychotropicClass&&isStoredMedicationOrder(o)&&(!resident||o.residentKey===resident))){const key=`${order.residentKey}|${drugKey(order)}`;if(!groups.has(key))groups.set(key,[]);groups.get(key).push(order);}
  for(const history of groups.values()){
    history.sort((a,b)=>(currentSeenDates(a)[0]??'').localeCompare(currentSeenDates(b)[0]??'')||(a.revisionDate||'').localeCompare(b.revisionDate||''));
    const activeOrders=history.filter(o=>currentSeenDates(o).includes(through)&&orderStatusDisposition(o)!=='closed'),latest=activeOrders.at(-1);if(!latest)continue;
    const statusConflict=activeOrders.some(o=>statusConflicts.has(o)),explicitlyActive=activeOrders.filter(o=>orderStatusDisposition(o)==='active'),paused=stale||statusConflict||!explicitlyActive.length,onHold=!statusConflict&&!explicitlyActive.length&&activeOrders.some(o=>orderStatusDisposition(o)==='hold'),statusUncertain=statusConflict||!explicitlyActive.length&&!onHold,sourceStatus=uniq((statusConflict?history.filter(o=>currentSeenDates(o).includes(through)):activeOrders).map(o=>norm(o.status)||'Status not provided')).join('; '),scheduledOrders=activeOrders.filter(o=>!o.prn),gdrPaused=stale||statusConflict||!explicitlyActive.some(o=>!o.prn);
    const key=drugKey(latest),residentKey=latest.residentKey,residentOrders=currentOrderRows(store).filter(o=>o.residentKey===residentKey),residentRecord=store.residents[residentKey],explicitFirstListingDate=residentFirstOrderListingDate(store,residentRecord),residentListingDates=uniq([...residentOrders.flatMap(currentSeenDates),...residentOrderListingDates(store,residentRecord),...(explicitFirstListingDate?[explicitFirstListingDate]:[])]).filter(date=>date<=through).sort(),firstOrderDate=residentListingDates[0]??null,drugDates=new Set(history.flatMap(currentSeenDates)),lastAbsentOrderDate=residentListingDates.filter(date=>date<through&&!drugDates.has(date)).at(-1)??null,restartBoundary=scheduledOrders.length&&lastAbsentOrderDate?gdrRestartBoundary(history,residentListingDates):null,firstSeenDate=history.flatMap(currentSeenDates).filter(date=>date<=through&&(!lastAbsentOrderDate||date>lastAbsentOrderDate)).sort()[0]??null;
    const marks=store.marks.filter(mark=>markMatches(mark,residentKey,key)),course=manualGdrCourse(scheduledOrders.length?marks:[],restartBoundary),{started,startedMark,stopped}=course,courseMarks=marks.filter(mark=>!lastAbsentOrderDate||mark.date>lastAbsentOrderDate),gdrMarks=marks.filter(mark=>(!restartBoundary||mark.date>restartBoundary)&&(!started||mark.date>=started)&&(!stopped||mark.date<=stopped)),changes=[];
    let previous=null;
    for(const order of history.filter(order=>currentSeenDates(order).length)){
      if(previous&&order.revisionDate!==previous.revisionDate&&order.orderText!==previous.orderText){
        const to=currentSeenDates(order)[0],from=currentSeenDates(previous).filter(date=>date<to).at(-1);
        if(from&&to){
          const a=strengthValue(previous.strength),b=strengthValue(order.strength),knownDate=validDate(order.revisionDate)&&order.revisionDate>from&&order.revisionDate<=to?order.revisionDate:null,change={date:knownDate,from,to,gap:to>addDays(from,1),previousStrength:previous.strength||'',strength:order.strength||'',reduction:a!==null&&b!==null&&b<a&&previous.frequency===order.frequency&&previous.prn===order.prn&&!currentSeenDates(previous).includes(to)&&norm(previous.orderText).replace(norm(previous.strength),'[strength]')===norm(order.orderText).replace(norm(order.strength),'[strength]')};
          change.label=knownDate?(a!==null&&b!==null?`${previous.strength} to ${order.strength}`:'changed'):`changed between ${gdrDateLabel(from,reportDate??to)} and ${gdrDateLabel(to,reportDate??to)}`;changes.push(change);
        }
      }
      previous=order;
    }
    const attempts=gdrMarks.filter(m=>m.type==='gdr-attempt'),contraindications=gdrMarks.filter(m=>m.type==='gdr-contraindicated'),gdr=scheduledOrders.length&&started&&!stopped&&through?gdrWindow(started,through,attempts,contraindications):null,flags=[],prnStarted=activeOrders.filter(o=>o.prn).map(o=>orderDateAt(o,through)??o.revisionDate).filter(validDate).sort()[0]??null,noStartDate=!!scheduledOrders.length&&!started;
    if(noStartDate)flags.push({type:'no-start-date',label:'No start date',tone:'grey',counted:false,hover:'Admission date if they came in on it. Otherwise the date it was started. Check the pharmacy GDR log or PCC order history.'});
    if(activeOrders.some(o=>o.prn)&&prnStarted&&through){const days=Math.floor((dateValue(through)-dateValue(prnStarted))/DAY)+1,extension=latest.psychotropicClass!=='antipsychotic'&&courseMarks.some(m=>m.type==='extension'&&m.date<=through&&m.untilDate>=through),prnPaused=stale||statusConflict||!explicitlyActive.some(o=>o.prn);if(days>14&&!extension)flags.push({type:'prn14',label:'PRN past 14 days',days,tone:prnPaused?'grey':'wine',counted:!prnPaused,source:SOURCES.cms,hover:latest.psychotropicClass==='antipsychotic'?'CMS Appendix PP: PRN antipsychotic orders are limited to 14 days. A new order follows a prescriber evaluation.':'CMS Appendix PP: PRN psychotropic orders are limited to 14 days unless the prescriber documents a rationale and duration.'});}
    if(gdr&&!gdr.met){
      const prefix=gdr.index===0?`GDR ${gdr.attemptNumber} of 2`:'GDR',label=`${prefix} ${gdr.overdue?'overdue since':'due by'} ${gdrDateLabel(gdr.overdue?gdr.overdueSince:gdr.due,reportDate??through)}`;
      flags.push({type:'gdr',label,...(gdr.from?{windowStart:gdr.from}:{}),due:gdr.due,tone:gdrPaused?'grey':gdr.overdue?'wine':'black',counted:!gdrPaused,source:SOURCES.cms,hover:'CMS Appendix PP: two GDR attempts in the first year, in separate quarters at least one month apart, then once a year. A documented contraindication counts in place of an attempt.'});
    }
    const nonDrug=groupedNonDrugFlag(store,residentKey,key,statusConflicts);if(nonDrug)flags.push(nonDrug);
    rows.push({resident:store.residents[residentKey],residentKey,drugKey:key,medicationKey:key,marks,order:latest,activeOrders,prnStarted,onHold,statusUncertain,statusConflict,sourceStatus,flagsPaused:paused,drugName:latest.drugName||latest.orderText,strength:latest.strength||'',frequency:latest.frequency||'',psychotropicClass:latest.psychotropicClass,prn:activeOrders.some(o=>o.prn),prnOnly:!scheduledOrders.length,...course,manualGdrOnly:false,noStartDate,firstOrderDate,firstSeenDate,lastAbsentOrderDate,gdrRestartBoundary:restartBoundary,lastChange:changes.filter(change=>!lastAbsentOrderDate||change.from>lastAbsentOrderDate).at(-1)??null,history,changes,gdr,flags,stale});
  }
  for(const dose of store.prn.filter(p=>p.psychotropicClass&&(!resident||p.residentKey===resident))){if(rows.some(r=>r.residentKey===dose.residentKey&&r.drugKey===drugKey(dose)))continue;const flag=groupedNonDrugFlag(store,dose.residentKey,drugKey(dose),statusConflicts),flags=flag?[flag]:[];rows.push({resident:store.residents[dose.residentKey],residentKey:dose.residentKey,drugKey:drugKey(dose),medicationKey:drugKey(dose),marks:store.marks.filter(m=>markMatches(m,dose.residentKey,drugKey(dose))),order:null,activeOrders:[],prnStarted:null,onHold:false,statusUncertain:false,sourceStatus:'',flagsPaused:stale,drugName:dose.drugName,strength:'',frequency:'',psychotropicClass:dose.psychotropicClass,prn:true,prnOnly:true,...manualGdrCourse([]),manualGdrOnly:false,noStartDate:false,firstOrderDate:null,firstSeenDate:null,lastAbsentOrderDate:null,gdrRestartBoundary:null,lastChange:null,history:[],changes:[],gdr:null,flags,stale});}
  if(resident)for(const history of groups.values()){
    const known=history.at(-1),key=drugKey(known),residentKey=known.residentKey,existing=rows.find(row=>row.residentKey===residentKey&&row.drugKey===key);
    if(existing?.order)continue;
    const marks=store.marks.filter(mark=>markMatches(mark,residentKey,key)),course=manualGdrCourse(marks);if(!course.started)continue;
    if(existing){Object.assign(existing,course,{manualGdrOnly:true});continue;}
    rows.push({resident:store.residents[residentKey],residentKey,drugKey:key,medicationKey:key,marks,order:null,activeOrders:[],prnStarted:null,onHold:false,statusUncertain:false,statusConflict:false,sourceStatus:known.status??'',flagsPaused:true,drugName:known.drugName||known.orderText,strength:known.strength||'',frequency:known.frequency||'',psychotropicClass:known.psychotropicClass,prn:!!known.prn,prnOnly:!history.some(order=>!order.prn),...course,manualGdrOnly:true,noStartDate:false,firstOrderDate:null,firstSeenDate:null,lastAbsentOrderDate:null,gdrRestartBoundary:null,lastChange:null,history,changes:[],gdr:null,flags:[],stale});
  }
  const noStartOnly=row=>row.flags.length===1&&row.flags[0].type==='no-start-date';
  const sorted=rows.sort((a,b)=>(resident?0:Number(noStartOnly(a))-Number(noStartOnly(b)))||a.resident.name.localeCompare(b.resident.name)||a.drugName.localeCompare(b.drugName));return {rows:sorted,stale,through,exists:!!(through||coverage.prn),noStartDate:sorted.filter(row=>row.noStartDate).length,needAction:sorted.reduce((sum,row)=>sum+row.flags.filter(flag=>flag.counted&&flag.tone==='wine').length,0),watch:sorted.reduce((sum,row)=>sum+row.flags.filter(flag=>flag.counted&&flag.tone==='black').length,0)};
}

// The alerts family adds source follow-up facts without changing review rules.
export function migrateStore(store){
  if(store?.format!==FORMAT||store.version!==1)return store;
  const next=copy(store);next.version=VERSION;
  if(next.alerts===undefined)next.alerts=[];
  next.coverage={...next.coverage,alerts:next.coverage?.alerts??[]};
  next.settings={...next.settings,alertRoles:next.settings?.alertRoles??{}};
  return next;
}
export const ALERT_ROLES=['nursing','social-work','ignore'];
export const alertKey=row=>JSON.stringify([row.residentKey,row.effectiveAt,row.description,row.createdAt]);
const alertStamp=value=>typeof value==='string'&&/^\d{4}-\d{2}-\d{2}T([01]\d|2[0-3]):[0-5]\d:[0-5]\d$/.test(value)&&validDate(value.slice(0,10));
const minuteTime=value=>typeof value==='string'&&/^([01]\d|2[0-3]):[0-5]\d(?::[0-5]\d)?$/.test(value)?value.slice(0,5):null;
function validateAlertState(store){
  const roles=store.settings?.alertRoles;
  if(!plainObject(roles)||Object.entries(roles).some(([description,role])=>description.length>100000||!ALERT_ROLES.includes(role)))throw new Error('The saved alert roles are invalid.');
  const keys=new Set();
  for(const row of store.alerts){
    if(!plainObject(row)||typeof row.key!=='string'||row.key!==alertKey(row)||keys.has(row.key)||
      !alertStamp(row.effectiveAt)||!alertStamp(row.createdAt)||row.date!==row.effectiveAt.slice(0,10)||row.time!==row.effectiveAt.slice(11,16)||
      !['createdBy','category','description','followUpQuestion','actionedBy','actionedAt','clearedBy','clearedAt'].every(field=>typeof row[field]==='string')||
      !['actionedAt','clearedAt'].every(field=>row[field]===''||alertStamp(row[field]))||
      !['unit','floor'].every(field=>row[field]===undefined||typeof row[field]==='string')||
      !Array.isArray(row.responsePickList)||!row.responsePickList.every(value=>typeof value==='string')||
      !Array.isArray(row.actions)||!row.actions.every(action=>plainObject(action)&&['code','name','text'].every(field=>typeof action[field]==='string')&&(action.raw===undefined||typeof action.raw==='string')))
      throw new Error('An alert in this file is invalid.');
    keys.add(row.key);
  }
}
export function alertRole(store,description){
  const roles=store.settings?.alertRoles;
  const role=roles&&Object.hasOwn(roles,description)?roles[description]:(String(description).toLowerCase().includes('social work')?'social-work':'nursing');
  if(!ALERT_ROLES.includes(role))throw new Error('Choose Nursing, Social work or Ignore.');
  return role;
}
export const alertDescriptions=store=>uniq((store.alerts??[]).map(row=>row.description)).sort((a,b)=>a.localeCompare(b));
export function setAlertRole(store,description,role){
  if(typeof description!=='string'||!ALERT_ROLES.includes(role)||!store.alerts.some(row=>row.description===description))throw new Error('Choose an alert description and role.');
  if(!plainObject(store.settings?.alertRoles))throw new Error('The saved alert roles are invalid.');
  Object.defineProperty(store.settings.alertRoles,description,{value:role,writable:true,enumerable:true,configurable:true});
  return store;
}
const followUpIndexes=new WeakMap();
export function invalidateFollowUpIndex(store){followUpIndexes.delete(store);}
function followUpIndex(store){
  const source=store.alerts??[],previous=followUpIndexes.get(store);
  if(previous&&previous.rows===source&&previous.length===source.length&&previous.first===source[0]&&previous.last===source.at(-1))return previous.byEpisode;
  const byEpisode=new Map();
  for(const row of source){
    const time=minuteTime(row.time);if(!time)continue;
    const key=JSON.stringify([row.residentKey,row.date,time]);
    if(!byEpisode.has(key))byEpisode.set(key,[]);byEpisode.get(key).push(row);
  }
  followUpIndexes.set(store,{rows:source,length:source.length,first:source[0],last:source.at(-1),byEpisode});
  return byEpisode;
}
const followUpFlagged=row=>isDirected(row)||behaviorInterventions(row).some(item=>item.outcome==='Worsened')||hasNoIntervention(row);
export function condensedEntryTimes(row){
  if(!row.entryTimes)return row.interventionDetails??[];
  const entries=[...row.entryTimes],counts=new Map();
  const key=entry=>JSON.stringify([minuteTime(entry.time)??entry.time,entry.unit??row.unit??'',entry.room??row.room??'']);
  for(const entry of entries){const own=key(entry);counts.set(own,(counts.get(own)??0)+1);}
  // Mixed legacy/new condensed days can know some earlier intervention times
  // as well as newly retained times. Keep both without counting a detail twice.
  for(const detail of row.interventionDetails??[]){const own=key(detail),remaining=counts.get(own)??0;if(remaining)counts.set(own,remaining-1);else entries.push(detail);}
  return entries;
}
function followUpEntries(row){
  if(!isCondensedBehavior(row))return [{...row,time:minuteTime(row.time)}];
  const entries=condensedEntryTimes(row);
  return entries.map(entry=>{
    const time=minuteTime(entry.time),details=(row.interventionDetails??[]).filter(detail=>minuteTime(detail.time)===time&&(detail.unit??row.unit??'')===(entry.unit??row.unit??'')&&(detail.room??row.room??'')===(entry.room??row.room??''));
    return {...row,time,condensed:false,behaviors:['No Behaviors Observed'],interventions:details.flatMap(detail=>detail.interventions),unit:entry.unit??row.unit??'',room:entry.room??row.room??''};
  });
}
const progressNote=action=>action.code==='PN'&&!!action.text.trim();
const followUpSourceAction=(action,alert)=>({...copy(action),at:alert.actionedAt,by:alert.actionedBy,alertKey:alert.key});
export function followUpForEntries(store,input){
  const rows=Array.isArray(input)?input:input?[input]:[],episodes=new Map(),shiftKeys=new Set();
  let unknownEntryCount=0,alertsCovered=false;
  for(const row of rows){
    if(covered(store,'alerts',row.date,row.residentKey))alertsCovered=true;
    const entries=followUpEntries(row),known=entries.filter(entry=>entry.time);
    unknownEntryCount+=Math.max(0,behaviorEntryCount(row)-known.length);
    for(const entry of known){
      const key=JSON.stringify([entry.residentKey,entry.date,entry.time]),previous=episodes.get(key);
      const flagged=followUpFlagged(entry);
      if(previous)previous.flagged||=flagged;else episodes.set(key,{residentKey:entry.residentKey,date:entry.date,time:entry.time,flagged});
      const shift=shiftFor(store,entry.date,entry.time);if(shift)shiftKeys.add(JSON.stringify([entry.residentKey,shift.key]));
    }
  }
  const linked=followUpIndex(store),roleEpisodes={nursing:[],'social-work':[]},gaps=new Map();
  const addGap=(type,role,alerts,episode)=>{
    const key=JSON.stringify([type,role]);if(!gaps.has(key))gaps.set(key,{type,role,label:{'no-note':'No note','not-cleared':'Not cleared','no-alert':'No alert'}[type],alerts:[],episodes:[]});
    const gap=gaps.get(key);gap.alerts.push(...alerts.map(copy));gap.episodes.push(copy(episode));
  };
  for(const [key,episode]of episodes){
    if(!covered(store,'alerts',episode.date,episode.residentKey))continue;
    const alerts=(linked.get(key)??[]).filter(alert=>alertRole(store,alert.description)!=='ignore');
    if(!alerts.length&&episode.flagged)addGap('no-alert',null,[],episode);
    for(const role of ['nursing','social-work']){
      const selected=alerts.filter(alert=>alertRole(store,alert.description)===role);if(!selected.length)continue;
      const notes=selected.flatMap(alert=>alert.actions.filter(progressNote).map(action=>followUpSourceAction(action,alert)));
      const otherActions=selected.flatMap(alert=>alert.actions.filter(action=>!progressNote(action)).map(action=>followUpSourceAction(action,alert)));
      const status=notes.length?'done':selected.some(alert=>!alert.clearedAt)?'not-cleared':'no-note';
      const result={...episode,role,status,alerts:selected.map(copy),notes,otherActions};roleEpisodes[role].push(result);
      if(status!=='done')addGap(status,role,selected,episode);
    }
  }
  const summarize=role=>{
    const entries=roleEpisodes[role];if(!entries.length)return null;
    const order=(a,b)=>(a.at||'').localeCompare(b.at||'')||a.alertKey.localeCompare(b.alertKey);
    return {role,status:entries.some(entry=>entry.status==='not-cleared')?'not-cleared':entries.some(entry=>entry.status==='no-note')?'no-note':'done',episodes:entries,
      alerts:entries.flatMap(entry=>entry.alerts),notes:entries.flatMap(entry=>entry.notes).sort(order),otherActions:entries.flatMap(entry=>entry.otherActions).sort(order)};
  };
  const doses=new Map();
  for(const dose of store.prn){
    if(!dose.psychotropicClass)continue;
    const shift=shiftFor(store,dose.date,dose.time);
    if(shift&&shiftKeys.has(JSON.stringify([dose.residentKey,shift.key])))doses.set(dose.key,copy(dose));
  }
  const orderedGaps=[...gaps.values()].sort((a,b)=>['no-note','not-cleared','no-alert'].indexOf(a.type)-['no-note','not-cleared','no-alert'].indexOf(b.type)||['nursing','social-work',null].indexOf(a.role)-['nursing','social-work',null].indexOf(b.role));
  return {prn:[...doses.values()].sort((a,b)=>rowTimestamp(a).localeCompare(rowTimestamp(b))||a.key.localeCompare(b.key)),nursing:summarize('nursing'),socialWork:summarize('social-work'),gaps:orderedGaps,hasGap:orderedGaps.length>0,alertsCovered,
    knownEntryMinutes:[...episodes.values()].map(({residentKey,date,time})=>({residentKey,date,time})),unknownEntryCount};
}
