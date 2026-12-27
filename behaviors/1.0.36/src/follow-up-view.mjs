// SPDX-License-Identifier: AGPL-3.0-or-later
// Presentation only. Matching, roles, coverage and gap status belong to model.mjs.
import {behaviorName,behaviorEntryCount,shortDate,localWallClockStamp,followUpForEntries} from './model.mjs';
import {weekdayDate} from './presentation.mjs';

const esc=value=>String(value??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const roleLabel=role=>role==='social-work'?'Social work':'Nursing';
let sequence=0;
export function followUpTime(value){
  const match=String(value??'').match(/(?:T|^)(\d{2}):(\d{2})/);
  return match?`${Number(match[1])%12||12}:${match[2]} ${Number(match[1])<12?'AM':'PM'}`:'';
}
export function followUpWhen(value,entryDate){
  const stamp=String(value??'');
  if(!stamp)return '';
  return stamp.slice(0,10)===entryDate?followUpTime(stamp):shortDate(stamp.slice(0,10));
}
function noteDate(fact,note,row){return fact.alerts.find(alert=>alert.key===note.alertKey)?.date??row.date;}
function actionText(action){return action.raw||[action.name,action.text].filter(Boolean).join(': ');}
function richHint(label,html,gap=false){
  const id=`follow-up-tip-${++sequence}`;
  return `<span class="hint follow-up-hint${gap?' wine':''}" tabindex="0" aria-describedby="${id}">${esc(label)}<span class="hint-text" id="${id}" role="tooltip">${html}</span></span>`;
}
function noteHover(fact,showNames){
  return fact.notes.map(note=>`<span class="follow-up-note">${showNames&&note.by?`<b>${esc(note.by)}</b><br>`:''}${esc(note.text)}</span>`).join('')+
    fact.otherActions.map(action=>`<span class="follow-up-other">${esc(actionText(action))}</span>`).join('');
}
function gapHover(gap,showNames){
  if(gap.type==='no-alert')return 'No alert for this behavior.';
  const label=roleLabel(gap.role);
  return gap.alerts.map(alert=>{
    const status=gap.type==='not-cleared'?`${label} alert not cleared.`:
      `${label} alert cleared${alert.clearedAt?' '+followUpWhen(alert.clearedAt,alert.date):''}${showNames&&alert.clearedBy?' by '+alert.clearedBy:''} with no note.`;
    return esc([alert.description,status].filter(Boolean).join(' · '));
  }).join('<br>');
}
function gapText(gap){
  return [gap.role&&roleLabel(gap.role),gap.label,gap.alerts.length>1&&gap.alerts.length].filter(Boolean).join(' · ');
}
function prnLines(facts,dose,row){
  const minute=value=>/^([01]\d|2[0-3]):[0-5]\d/.test(value)?Number(value.slice(0,2))*60+Number(value.slice(3,5)):null;
  const [entry]=facts.knownEntryMinutes;
  const doseTime=minute(dose.time),entryTime=minute(entry?.time);
  let timing='Order unknown';
  if(facts.knownEntryMinutes.length===1&&!facts.unknownEntryCount&&doseTime!==null&&entryTime!==null&&dose.date&&entry.date){
    const anchor=row.behaviors.some(value=>behaviorName(value)!=='No Behaviors Observed')?'behavior entry':'entry';
    if(dose.date!==entry.date)timing=(dose.date<entry.date?'Before ':'After ')+anchor;
    else if(doseTime===entryTime)timing='Same minute · order unknown';
    else timing=Math.abs(doseTime-entryTime)+' min '+(doseTime<entryTime?'before ':'after ')+anchor;
  }
  const stamp=[dose.date&&dose.date!==row.date&&shortDate(dose.date),followUpTime(dose.time)||'time unknown'].filter(Boolean).join(' ');
  return ['PRN '+stamp,timing,'PRN result · '+(dose.outcome||'Not listed'),'Same shift · link unknown'];
}
export function followUpHtml(facts,row,{showNames=false}={}){
  const lines=facts.prn.flatMap(dose=>{
    const [stamp,...detail]=prnLines(facts,dose,row);
    return [richHint(stamp,esc(dose.drugName)),...detail.map(esc)];
  });
  for(const fact of [facts.nursing,facts.socialWork])if(fact?.notes.length){
    const note=fact.notes[0],stamp=followUpWhen(note.at,noteDate(fact,note,row));
    lines.push(richHint([roleLabel(fact.role),stamp].filter(Boolean).join(' '),noteHover(fact,showNames)));
  }
  for(const gap of facts.gaps)lines.push(richHint(gapText(gap),gapHover(gap,showNames),true));
  return lines.length?`<div class="follow-up-stack">${lines.map(line=>`<div class="follow-up-line">${line}</div>`).join('')}</div>`:'<span class="quiet">-</span>';
}
function printFollowUp(facts,row,showNames){
  const items=facts.prn.map(dose=>{
    const [stamp,...detail]=prnLines(facts,dose,row);
    return `<div class="print-follow-up-item"><b>${esc(stamp)}</b> · ${esc(dose.drugName)}<p>${detail.map(esc).join('<br>')}</p></div>`;
  });
  for(const fact of [facts.nursing,facts.socialWork])if(fact?.notes.length){
    for(const note of fact.notes){
      const stamp=followUpWhen(note.at,noteDate(fact,note,row));
      items.push(`<div class="print-follow-up-item"><b>${roleLabel(fact.role)} note</b>${stamp?' · '+esc(stamp):''}${showNames&&note.by?' · '+esc(note.by):''}<p>${esc(note.text)}</p></div>`);
    }
    if(fact.otherActions.length)items.push(`<p class="print-other-actions">${fact.otherActions.map(action=>esc(actionText(action))).join('<br>')}</p>`);
  }
  for(const gap of facts.gaps){
    const descriptions=gap.alerts.map(alert=>esc(alert.description)).filter(Boolean);
    items.push(`<div class="print-follow-up-item"><b>${esc(gapText(gap))}</b>${descriptions.length?'<p>'+descriptions.join('<br>')+'</p>':''}</div>`);
  }
  if(!facts.alertsCovered)items.push('<div class="print-follow-up-item">Alerts not checked · outside coverage</div>');
  else if(facts.unknownEntryCount)items.push('<div class="print-follow-up-item">Alert match uncertain · entry time missing</div>');
  return items.join('')||'-';
}
export function behaviorFollowUpPrintHtml(store,rows,period,{printedAt=new Date(),alertsUsed=false,filters={},showNoBehaviors}={}){
  const entries=rows.reduce((n,row)=>n+behaviorEntryCount(row),0);
  const scope=[rows.length+(rows.length===1?' row':' rows'),entries+(entries===1?' entry':' entries'),
    filters.unit,filters.search&&'Search “'+filters.search+'”',filters.directedAtOthers&&'Directed at others',
    filters.worsened&&'Worsened',filters.noIntervention&&'No intervention',filters.noFollowUp&&'No follow-up',
    showNoBehaviors===false&&'No Behaviors Observed hidden',showNoBehaviors===true&&'No Behaviors Observed included'].filter(Boolean);
  const residentKeys=[...new Set(rows.map(row=>row.residentKey))],single=residentKeys.length===1,resident=single?store.residents[residentKeys[0]]:null;
  const facts=rows.map(row=>followUpForEntries(store,row));
  const used=[];
  if(rows.length||store.coverage.behaviors.length)used.push('Behavior Monitoring and Interventions');
  if(alertsUsed||facts.some(fact=>fact.nursing||fact.socialWork||fact.gaps.length))used.push('Alert Audit');
  if(facts.some(fact=>fact.prn.length))used.push('PRN Medication Audit');
  const printed=shortDate(localWallClockStamp(printedAt.toISOString()).slice(0,10));
  const sourceNames=used.length===1?used[0]:used.length===2?used.join(' and '):used.slice(0,-1).join(', ')+' and '+used.at(-1);
  const subtitle=resident?`<p class="print-resident">${esc([resident.name,resident.pccId,[resident.unit,resident.room].filter(Boolean).join(', ')].filter(Boolean).join(' · '))}</p>`:'';
  const columns=single?4:5;
  return `<h1>Behavior follow-up</h1>${subtitle}<p class="print-period">${esc([period.from&&period.to?shortDate(period.from)+' to '+shortDate(period.to):'',store.facility.name].filter(Boolean).join(' · '))}</p><p>${esc(scope.join(' · '))}</p><table class="behavior-follow-up-report"><thead><tr><th>When</th>${single?'':'<th>Resident</th>'}<th>Behavior</th><th>Intervention · outcome</th><th>PRNs and follow-up</th></tr></thead><tbody>${rows.map((row,index)=>`<tr><td class="print-when">${esc(weekdayDate(row.date))}${row.time?'<br>'+esc(followUpTime(row.time)):''}${behaviorEntryCount(row)>1?'<br>'+behaviorEntryCount(row)+' entries':''}</td>${single?'':`<td>${esc(store.residents[row.residentKey]?.name||'')}<br>${esc(store.residents[row.residentKey]?.pccId||'')}</td>`}<td>${row.behaviors.map(value=>esc(behaviorName(value))).join('<br>')}</td><td>${row.interventions.map(item=>esc([item.name,item.outcome].filter(Boolean).join(' · '))).join('<br>')||'-'}</td><td>${printFollowUp(facts[index],row,store.settings.showNames)}</td></tr>`).join('')}</tbody><tfoot><tr><td colspan="${columns}">${used.length?`From PCC ${esc(sourceNames)} ${used.length===1?'report':'reports'}.`:'No report rows selected.'} Printed ${esc(printed)}.</td></tr></tfoot></table>`;
}
