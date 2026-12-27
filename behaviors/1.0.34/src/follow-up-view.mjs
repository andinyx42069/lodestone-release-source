// SPDX-License-Identifier: AGPL-3.0-or-later
// Presentation only. Matching, roles, coverage and gap status belong to model.mjs.
import {behaviorName,shortDate,localWallClockStamp,followUpForEntries} from './model.mjs';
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
  if(gap.type==='not-cleared')return `${label} alert not cleared.`;
  return [...new Set(gap.alerts.map(alert=>`${label} alert cleared${alert.clearedAt?' '+followUpTime(alert.clearedAt):''}${showNames&&alert.clearedBy?' by '+alert.clearedBy:''} with no note.`))].map(esc).join('<br>');
}
export function followUpHtml(facts,row,{showNames=false}={}){
  const lines=facts.prn.map(dose=>richHint(['PRN',followUpTime(dose.time),dose.outcome?'· '+dose.outcome:''].filter(Boolean).join(' '),esc(dose.drugName)));
  for(const fact of [facts.nursing,facts.socialWork])if(fact?.notes.length){
    const note=fact.notes[0],stamp=followUpWhen(note.at,noteDate(fact,note,row));
    lines.push(richHint([roleLabel(fact.role),stamp].filter(Boolean).join(' '),noteHover(fact,showNames)));
  }
  for(const gap of facts.gaps)lines.push(richHint(gap.label,gapHover(gap,showNames),true));
  return lines.length?`<div class="follow-up-stack">${lines.map(line=>`<div class="follow-up-line">${line}</div>`).join('')}</div>`:'<span class="quiet">-</span>';
}
function printFollowUp(facts,row,showNames){
  const items=facts.prn.map(dose=>`<div class="print-follow-up-item"><b>PRN</b>${followUpTime(dose.time)?' · '+esc(followUpTime(dose.time)):''}${dose.outcome?' · '+esc(dose.outcome):''}<p>${esc(dose.drugName)}</p></div>`);
  for(const fact of [facts.nursing,facts.socialWork])if(fact?.notes.length){
    for(const note of fact.notes){
      const stamp=followUpWhen(note.at,noteDate(fact,note,row));
      items.push(`<div class="print-follow-up-item"><b>${roleLabel(fact.role)} note</b>${stamp?' · '+esc(stamp):''}${showNames&&note.by?' · '+esc(note.by):''}<p>${esc(note.text)}</p></div>`);
    }
    if(fact.otherActions.length)items.push(`<p class="print-other-actions">${fact.otherActions.map(action=>esc(actionText(action))).join('<br>')}</p>`);
  }
  return items.join('')||'-';
}
export function behaviorFollowUpPrintHtml(store,rows,period,{printedAt=new Date(),alertsUsed=false}={}){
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
  return `<h1>Behavior follow-up</h1>${subtitle}<p class="print-period">${esc([period.from&&period.to?shortDate(period.from)+' to '+shortDate(period.to):'',store.facility.name].filter(Boolean).join(' · '))}</p><table class="behavior-follow-up-report"><thead><tr><th>When</th>${single?'':'<th>Resident</th>'}<th>Behavior</th><th>Intervention · outcome</th><th>Follow-up</th></tr></thead><tbody>${rows.map((row,index)=>`<tr><td class="print-when">${esc(weekdayDate(row.date))}${row.time?'<br>'+esc(followUpTime(row.time)):''}</td>${single?'':`<td>${esc(store.residents[row.residentKey]?.name||'')}<br>${esc(store.residents[row.residentKey]?.pccId||'')}</td>`}<td>${row.behaviors.map(value=>esc(behaviorName(value))).join('<br>')}</td><td>${row.interventions.map(item=>esc([item.name,item.outcome].filter(Boolean).join(' · '))).join('<br>')||'-'}</td><td>${printFollowUp(facts[index],row,store.settings.showNames)}</td></tr>`).join('')}</tbody><tfoot><tr><td colspan="${columns}">${used.length?`From PCC ${esc(sourceNames)} ${used.length===1?'report':'reports'}.`:'No report rows selected.'} Printed ${esc(printed)}.</td></tr></tfoot></table>`;
}
