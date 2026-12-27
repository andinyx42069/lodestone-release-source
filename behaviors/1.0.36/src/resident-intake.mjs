// SPDX-License-Identifier: AGPL-3.0-or-later
import {approvedNames,conflictingQualifiers,priorAliases,residentAliases,reviewReason,sameResidentName,verifiedNames,rememberNames} from './identity.mjs';
import {updateCoverageGaps,validateCoverageGaps} from './resident-coverage.mjs';

// A name is evidence only after the printed facility and exact resident ID
// have matched. Do not infer a link from a room, unit or another resident.
function mayAsk(pcc,names){
  if(!pcc||!Array.isArray(names)||names.length<2||names.length>65||new Set(names).size!==names.length||
    names.some(n=>typeof n!=='string'||!n.trim()||n.length>1000||n.trim()===pcc||/[\p{Cc}\p{Cf}]/u.test(n)))return false;
  if(!reviewReason(names))return false;
  for(const a of names)for(const b of names){
    if(!sameResidentName(a,b))return names.every(n=>sameResidentName(n,a)||sameResidentName(n,b));
  }
  return true;
}

export function validateIdentityHistory(store,validDate){
  validateCoverageGaps(store,validDate);
  if(store.identityMatches!==undefined){
    const ids=new Set(Object.values(store.residents).map(r=>String(r.pccId).trim()));
    if(!Array.isArray(store.identityMatches)||store.identityMatches.some(entry=>!entry||
      entry.facility!==store.facility.id||!ids.has(entry.pcc)||!mayAsk(entry.pcc,entry.names)||
      typeof entry.at!=='string'||!Number.isFinite(Date.parse(entry.at))||
      Object.keys(entry).some(k=>!['pcc','facility','at','names'].includes(k))))
      throw Error('A saved name confirmation is incomplete or belongs to another building.');
  }
  for(const r of Object.values(store.residents)){
    if(r.identityConflict||r.conflictNames)throw Error('An unresolved resident identity cannot be saved.');
    if(r.nameVariants!==undefined)verifiedNames(residentAliases(r));
  }
}

export function reviewChoices(pending){
  return [...pending.values()].filter(row=>mayAsk(row.pcc,row.names));
}

export async function askIdentity(pending,onIdentityReview,signal){
  const rows=reviewChoices(pending);
  if(!rows.length||!onIdentityReview)return [];
  const selected=await onIdentityReview(rows.map(({pcc,names,building})=>({pcc,names:[...names],building})),{signal});
  if(signal?.aborted||!Array.isArray(selected))throw new DOMException('Import canceled','AbortError');
  return rows.filter((r,i)=>selected.includes(i)).map(({facility,pcc,names})=>({facility,pcc,names,at:new Date().toISOString()}));
}

// Only a decision for the displayed spellings can release held rows. A
// conflict inside a single report can never be resolved with one click.
export function checkBatch(store,batch,family,choices=[],pending=new Map()){
  const held=new Set(),accepted=new Map(),decisions=[],skippedResidents=[];
  const history=store.identityMatches??[];
  for(const resident of batch.residents){
    const pcc=resident.pccId.trim(),prior=store.residents[resident.key];
    const incoming=resident.identityConflict?resident.conflictNames:residentAliases(resident);
    const skip=()=>{
      held.add(pcc);
      skippedResidents.push({pcc,saved:prior?.name??null,reported:[...new Set(incoming??[resident.name])]});
    };
    if(resident.identityConflict){skip();continue;}
    const earlier=prior?residentAliases(prior):[];
    const known=priorAliases(earlier,pcc,history);
    if(prior&&conflictingQualifiers([...known,...incoming])){skip();continue;}
    if(!approvedNames(known,pcc,[...earlier,...incoming])){
      // Previous decisions recognize replays. Only today's saved name and
      // this report belong in a new question or its recorded confirmation.
      const names=[...new Set([prior?.name,...incoming])];
      const decision=choices.find(c=>c.facility===batch.facility.id&&c.pcc===pcc&&
        c.names[0]===names[0]&&names.length===c.names.length&&names.every(n=>c.names.includes(n)));
      const eligible=prior&&mayAsk(pcc,names);
      if(eligible&&decision&&!decision.declined){
        decisions.push({...decision,names});
      }else{
        skip();
        if(eligible&&!decision&&!pending.has(pcc)){
          pending.set(pcc,{pcc,names,building:batch.facility.name,facility:batch.facility.id});
        }
        continue;
      }
    }
    accepted.set(resident.key,[...earlier,...incoming]);
  }
  const rows=batch[family].filter(r=>accepted.has(r.residentKey));
  const residents=batch.residents.filter(r=>accepted.has(r.key));
  const skipped=batch[family].length-rows.length;
  return {batch:{...batch,residents,[family]:rows,heldResidents:held},accepted,decisions,held,skipped,skippedResidents};
}

export function finalizeIdentity(next,before,checked,family){
  if(checked.decisions.length)next.identityMatches=[...(before.identityMatches??[]),...checked.decisions];
  for(const [key,names] of checked.accepted){
    const r=next.residents[key];
    if(!r)continue;
    // A replay of an older approved spelling on the same report date is
    // evidence for the same resident, not a second request to rename them.
    const prior=before.residents[key],saved=prior?.detailSources?.name,pcc=r.pccId.trim();
    if(saved&&saved.date===r.detailSources?.name?.date&&r.name!==prior.name&&
       before.identityMatches?.some(match=>match.pcc===pcc)&&
       !checked.decisions.some(match=>match.pcc===pcc)&&!sameResidentName(prior.name,r.name)){
      r.name=prior.name;
      r.detailSources.name={...saved};
    }
    // Incompatible labels live in explicit confirmations. Automatic aliases
    // must remain pairwise compatible, even after a shorter spelling arrives.
    const native=[r.name];
    for(const name of names)if(native.every(other=>sameResidentName(other,name)))native.push(name);
    delete r.nameVariants;
    rememberNames(r,native);
  }
  // Monitoring gaps are part of the merge itself, including direct model imports.
  if(family!=='behaviors')updateCoverageGaps(next,before,checked.batch,family,checked.held);
  return next;
}

export function identityNotice({held,skipped,batch},family){
  if(!held.size)return '';
  const count=held.size+(held.size===1?' resident ID':' resident IDs');
  return skipped+' '+(skipped===1?'row':'rows')+' skipped for '+count+' because the names differ. '+
    (batch[family].length?'Other residents can be added. ':'')+'Check the names and IDs in PCC. Saved records stay in place.';
}

export function skippedNames({pcc,saved,reported}){
  return ['Resident ID '+pcc,saved?'Saved name '+saved:'No saved name',...reported.map(name=>'On report '+name)];
}
