// SPDX-License-Identifier: AGPL-3.0-or-later
// This comparison can only check an existing ID match. Never use it to find
// a resident by name, room, unit or similarity.
const clean=value=>String(value??'').trim();
const nameLayout=s=>clean(s).normalize('NFC').replace(/\s+/gu,' ').replace(/\s*[,，]\s*/gu,',');
const nameText=s=>nameLayout(s).replace(/[’‘ʼ＇]/gu,"'").replace(/[‐‑‒–\u2014－]/gu,'-').replace(/．/gu,'.')
 .replace(/\s*(['-])\s*/gu,'$1').toLocaleLowerCase('en-US');
const endings=new Map([['jr','jr'],['junior','jr'],['sr','sr'],['senior','sr'],['ii','ii'],['iii','iii'],['iv','iv'],['v','v'],['vi','vi'],['vii','vii'],['2nd','ii'],['3rd','iii'],['4th','iv'],['5th','v'],['6th','vi'],['7th','vii'],['viii','viii'],['8th','viii']]);
const suffixKey=s=>endings.get(nameText(s).replace(/\.$/u,''));
function takeSuffix(s){
 const end=/^(.+?)(?:,| )([^, ]+)$/.exec(s);
 if(!end)return [s,''];
 const suffix=suffixKey(end[2]);
 // A single V. after the given name is also a middle initial. Do not
 // reinterpret it as a generation marker without a comma or suffix field.
 if(!suffix||/^v\.?$/u.test(nameText(end[2]))&&!s.endsWith(','+end[2]))return [s,''];
 return [end[1],suffix,end[2]];
}
function parts(s){
 let [body,suffix,label]=takeSuffix(s);
 // A two-word name may end with a surname such as Senior. It has no
 // separate generation field unless both given and family names remain.
 if(suffix&&!/[ ,]/u.test(body)){body=s;suffix='';label=''}
 let words=body.split(',');
 if(words.length===3&&suffixKey(words[1])){
  if(suffix&&suffix!==suffixKey(words[1]))return null;
  label=words[1];suffix=suffixKey(label);words=[words[0],words[2]];
 }
 if(words.length===1)return {natural:body.split(' '),suffix,label};
 if(words.length!==2||!words[0]||!words[1])return null;
 const [last,afterLast,afterLabel]=takeSuffix(words[0]);
 if(afterLast&&suffix&&afterLast!==suffix)return null;
 return {last,given:words[1].split(' '),suffix:suffix||afterLast,label:label||afterLabel};
}
const initial=s=>/^\p{L}\.?$/u.test(s)?Array.from(s)[0]:'';
const sameToken=(a,b)=>a===b||!!initial(a)&&initial(a)===initial(b);
const middleTokens=tokens=>tokens.flatMap(v=>/^(?:\p{L}\.)+\p{L}\.?$/u.test(v)?v.match(/\p{L}\.?/gu):[v]);
const givenTokens=tokens=>[tokens[0],...middleTokens(tokens.slice(1))];
const valid=s=>/^\p{L}[\p{L}\p{M}'-]*\.?$/u.test(s);
const middleMatch=(a,b)=>sameToken(a,b)||!!initial(a)&&initial(a)===Array.from(b)[0]||
 !!initial(b)&&initial(b)===Array.from(a)[0];
function givenMatch(a,b){
 if(!a?.length||!b?.length||!sameToken(a[0],b[0]))return false;
 a=givenTokens(a);b=givenTokens(b);
 // Only optional alphabetic middle names can be absent. A number or
 // punctuation-heavy token might be an identity qualifier, never drop it.
 if(!a.slice(1).every(valid)||!b.slice(1).every(valid))return a.join(' ')===b.join(' ');
 if(a.length===1||b.length===1)return true;
 if(a.length!==b.length)return false;
 return a.slice(1).every((v,i)=>middleMatch(v,b[i+1]));
}
function naturalGiven(words,last){
 const tail=last.split(' ');
 if(words.length<=tail.length||words.slice(-tail.length).join(' ')!==last)return null;
 return words.slice(0,-tail.length);
}
export function sameResidentName(first,second){
 const a=nameText(first),b=nameText(second);
 if(!a||!b)return false;
 if(a===b)return true;
 const x=parts(a),y=parts(b);
 if(!x||!y||x.suffix&&y.suffix&&x.suffix!==y.suffix)return false;
 if(x.last&&y.last)return x.last===y.last&&givenMatch(x.given,y.given);
 if(x.last)return givenMatch(x.given,naturalGiven(y.natural,x.last));
 if(y.last)return givenMatch(y.given,naturalGiven(x.natural,y.last));
 const left=x.natural,right=y.natural;
 if(left.length<2||right.length<2||left.at(-1)!==right.at(-1))return false;
 return givenMatch(left.slice(0,-1),right.slice(0,-1));
}

// Recognition above supports PCC fields that repeat parts of one name.
// Linking independent records requires the same full name, allowing only
// typography, first/last display order, and equivalent suffix spellings.
export function identicalResidentName(left,right){
 const a=nameText(left),b=nameText(right);
 if(!a||!b)return false;
 if(a===b)return true;
 const x=parts(a),y=parts(b);
 if(!x||!y||x.suffix!==y.suffix)return false;
 // Split dotted initials only in a middle position. Never expand a first
 // name, family name, suffix, or an undotted word that could be a name.
 const family=x.last||y.last||x.natural.at(-1);
 const given=p=>p.last?p.last===family&&p.given:naturalGiven(p.natural,family);
 const first=given(x),second=given(y);
 if(!first||!second)return false;
 const l=givenTokens(first),r=givenTokens(second);
 return l.length===r.length&&l.every((v,i)=>sameToken(v,r[i]));
}

// Anchor multipart surnames to the explicitly printed family field. Without
// that boundary, an extra
// full word could be part of either the first name or the surname.
export function middleNameVariation(names){
 if(!Array.isArray(names)||names.length<2||names.length>65||
    names.some(n=>typeof n!=='string'||!n.trim()||n.length>1000||/[\p{Cc}\p{Cf}]/u.test(n)))return false;
 const group=names.map(n=>parts(nameText(n)));
 if(group.some(p=>!p||p.suffix!==group[0].suffix))return false;
 const family=group.find(p=>p.last)?.last;
 const surname=family||group[0].natural.at(-1);
 if(!surname.split(' ').every(valid))return false;
 const given=group.map(p=>p.last?p.last===surname&&p.given:naturalGiven(p.natural,surname));
 if(given.some(a=>!a||!valid(a[0])||initial(a[0])||!middleTokens(a.slice(1)).every(valid)))return false;
 // "Jo De La Cruz" and "Cruz, Jo" cannot establish that "De La" is
 // optional. A repeated initial, or a declared middle, can corroborate it.
 const hasMiddle=group.some((p,i)=>given[i].length>1&&
    (p.last||middleTokens(given[i].slice(1)).every(initial)));
 if(!hasMiddle)return false;
 // An absent middle cannot reconcile two contradictory printed initials.
 if(given.some((a,i)=>given.slice(i+1).some(b=>!givenMatch(a,b))))return false;
 return names.some(n=>!identicalResidentName(n,names[0]));
}

// Checking an exact ID is a prerequisite. The optional comparison below
// can only offer a question. It can never establish identity on its own.
export function reviewReason(names){
 if(names.length<2||names.length>65||names.every(n=>identicalResidentName(n,names[0]))||
    middleNameVariation(names))return '';
 const group=names.map(n=>parts(nameText(n)));
 if(group.some(p=>!p||!p.last&&p.natural.length<2))return '';
 const suffixes=new Set(group.map(p=>p.suffix).filter(Boolean));
 if(suffixes.size>1)return '';
 const related=list=>list.every((a,i)=>list.slice(i+1).every(b=>sameResidentName(a,b)));
 // A missing suffix or unclear surname boundary deserves a human check.
 // A known Sr/Jr mismatch or conflicting middle initials never qualify.
 if(related(names))return suffixes.size&&group.some(p=>!p.suffix)?'Suffix missing':'Check name parts';
 const plain=names.map(n=>nameText(n).normalize('NFD').replace(/\p{M}/gu,'')
  .replaceAll("'",'').replaceAll('-',' '));
 if(related(plain))return 'Check spelling';
 // A single changed field across two reports can justify asking. Never
 // guess a multipart family boundary, or use a shared initial as a name.
 const printed=[...new Set(group.map(p=>p.last).filter(Boolean))];
 const fields=group.map(p=>{
  if(p.last)return p;
  // Respect an explicit multipart surname when PCC switches name order.
  const matches=printed.filter(last=>naturalGiven(p.natural,last));
  if(matches.length>1)return null;
  const last=matches[0]||p.natural.at(-1);
  return {last,given:naturalGiven(p.natural,last),suffix:p.suffix};
 });
 if(fields.some(p=>!p))return '';
 if(fields.some(p=>p.suffix!==fields[0].suffix||!valid(p.given[0])||initial(p.given[0])||
    !p.last.split(' ').every(v=>valid(v)&&!initial(v))||
    !middleTokens(p.given.slice(1)).every(valid)))return '';
 const first=new Set(fields.map(p=>p.given[0])),last=new Set(fields.map(p=>p.last));
 if(!((first.size===1&&last.size===2)||(first.size===2&&last.size===1)))return '';
 const middle=fields.map(p=>['given',...p.given.slice(1)]);
 if(middle.some((a,i)=>middle.slice(i+1).some(b=>!givenMatch(a,b))))return '';
 return first.size===2?'First name differs':'Last name differs';
}

// An omitted suffix or middle must never bridge a hard contradiction, even
// when another part of the name changed in an intervening report.
export function conflictingQualifiers(names){
 const suffixes=new Set(),middles=[];
 for(const name of names){
  const fields=parts(nameText(name));
  if(!fields)continue;
  if(fields.suffix)suffixes.add(fields.suffix);
  if(suffixes.size>1)return true;
  if(!fields.last||fields.given.length<2)continue;
  const middle=['given',...fields.given.slice(1)];
  if(middles.some(other=>!givenMatch(middle,other)))return true;
  middles.push(middle);
 }
 return false;
}

// Never expand a new report spelling through the confirmation graph.
// Only previously checked spellings connected to the saved resident count.
export function approvedNames(known,pcc,names){
 if(typeof pcc!=='string'||!pcc.trim()||!Array.isArray(names)||!names.length)return false;
 const values=[...new Set(names)];
 if(!values.length||values.length>65||values.some(n=>typeof n!=='string'||!n.trim()||n.trim()===pcc||
    n.length>1000||/[\p{Cc}\p{Cf}]/u.test(n)))return false;
 if(values.every((a,i)=>values.slice(i+1).every(b=>identicalResidentName(a,b)))||
    middleNameVariation(values))return true;
 return values.every(n=>known.some(v=>identicalResidentName(n,v)));
}

export function priorAliases(names,id,approvals){
 const seen=new Set(names);
 // Links can arrive out of date order. Start only with the current record.
 const related=approvals?.filter(entry=>entry.pcc===id);
 if(related?.length)for(const name of seen){
  for(const entry of related)if(entry.names.some(n=>identicalResidentName(name,n)))
   for(const n of entry.names)seen.add(n);
 }
 return [...seen];
}

function identityConflict(){
 return Object.assign(new Error('A resident ID has a different name in this report. Its clinical records were skipped. Check the source in PCC.'),{code:'RESIDENT_NAME_CONFLICT'});
}

// An abbreviated third record cannot bridge incompatible full spellings.
// Retain the observed variants across subsequent imports and save/reopen.
export function residentAliases(record){
 const prior=record?.nameVariants??[];
 if(!Array.isArray(prior)||prior.length>64||prior.some(n=>typeof n!=='string'||!n.trim()||n.length>1000))throw identityConflict();
 return [...new Set([record?.name,...prior])];
}
export function verifiedNames(names){
 const distinct=new Map();
 for(const name of names){
  const k=nameText(name);
  if(!k||distinct.size>=65&&!distinct.has(k))throw identityConflict();
  if(distinct.has(k))continue;
  for(const prior of distinct.values())if(!sameResidentName(prior,name))throw identityConflict();
  distinct.set(k,name);
 }
 return [...distinct.values()];
}
export function rememberNames(record,names){
 const all=verifiedNames([...residentAliases(record),...names]);
 if(all.length>1)record.nameVariants=all.slice(1);
 else delete record.nameVariants;
 return record;
}
export class ReportResidents extends Map{
 #labels=new Map();
 set(key,record){
  const prior=this.get(key);
  const labels=this.#labels.get(key)??new Set();
  const distinct=!labels.has(record.name);
  labels.add(record.name);
  this.#labels.set(key,labels);
  if(prior?.identityConflict)record.identityConflict=true;
  else if(prior)try{rememberNames(record,residentAliases(prior))}
  catch(e){
   if(e.code!=='RESIDENT_NAME_CONFLICT')throw e;
   // A third row cannot erase a contradiction within this single source.
   record.identityConflict=true;
  }
  if(record.identityConflict){
   record.conflictNames=prior?.conflictNames??[...labels];
   if(prior?.conflictNames&&distinct)record.conflictNames.push(record.name);
  }
  return super.set(key,record);
 }
}
