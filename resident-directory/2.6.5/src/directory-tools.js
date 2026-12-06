(function (root) {
  'use strict';
  const text = value => value == null ? '' : String(value);
  const recordFields = [['lastName','Last name'],['firstName','First name'],['residentId','Resident ID'],['campus','Facility in report'],['room','Room / bed'],['mailingAddress','Resident mailing address'],['previousAddress','Previous address']];
  const contactFields = [['name','Name'],['role','Recorded role'],['relationship','Relationship'],['responsibleParty','Recorded responsible party'],['mobilePhone','Mobile phone'],['homePhone','Home phone'],['workPhone','Work phone'],['email','Email'],['address','Address']];

  // Search normalization never changes imported values or record identity keys.
  function normalizeSearch(value) {
    return text(value).normalize('NFKD').replace(/\p{M}/gu,'').toLocaleLowerCase()
      .replace(/['\u2018\u2019\u02bc]/g,'').replace(/[^\p{L}\p{N}]+/gu,' ').trim();
  }
  function matchesSearch(values, query, phones) {
    const wanted=normalizeSearch(query);
    if(!wanted)return true;
    if(values.map(normalizeSearch).join(' ').includes(wanted))return true;
    // Digits are compared within each recorded phone, never across unrelated fields.
    if(/^[+\d\s().\-\u2010-\u2015]+$/.test(text(query))){
      const digits=text(query).replace(/\D/g,'');
      if(digits && (phones||[]).some(phone=>text(phone).replace(/\D/g,'').includes(digits)))return true;
    }
    return false;
  }
  function recordChanges(current, incoming) {
    current=current||{};incoming=incoming||{};
    const changes=[];
    const add=(label,before,after)=>{before=text(before);after=text(after);if(before!==after)changes.push({label,before,after});};
    recordFields.forEach(([key,label])=>add(label,current[key],incoming[key]));
    const oldContacts=Array.isArray(current.contacts)?current.contacts:[],newContacts=Array.isArray(incoming.contacts)?incoming.contacts:[];
    for(let index=0;index<Math.max(oldContacts.length,newContacts.length);index++){
      const before=oldContacts[index],after=newContacts[index];
      const label=text(after&&after.name).trim()||text(before&&before.name).trim()||'Contact '+(index+1),prefix=label+' · ';
      if(!before||!after)add(label,before?'Recorded':'Not recorded',after?'Recorded':'Removed');
      contactFields.forEach(([key,label])=>{
        const value=contact=>!contact?'':key==='responsibleParty'?(contact[key]===true?'Yes':'No'):contact[key];
        add(prefix+label,value(before),value(after));
      });
    }
    return changes;
  }
  const api=Object.freeze({normalizeSearch,matchesSearch,recordChanges});
  root.DirectoryTools=api;
  if(typeof module!=='undefined'&&module.exports)module.exports=api;
})(typeof globalThis!=='undefined'?globalThis:window);
