(function(root,factory){
 'use strict';
 const api=factory();
 if(typeof module==='object'&&module.exports)module.exports=api;
 else root.AdmissionCensus=api.createClient(root);
})(typeof window==='object'?window:globalThis,function(){
 'use strict';
 const ENDPOINT='https://geocoding.geo.census.gov/geocoder/geographies/onelineaddress';
 const LIMITS=Object.freeze({timeoutMs:6000,addressCharacters:3000,candidates:20});
 function isolatedWorker(){
  'use strict';
  let used=false;
  self.onmessage=function(event){
   if(used)return;used=true;
   const input=event.data;
   if(!input||typeof input.id!=='string'||!/^[a-f0-9]{32}$/.test(input.id)||typeof input.address!=='string'||!input.address||input.address.length>3000){self.close();return;}
   const id=input.id;let complete=false;
   function finish(status,fips){if(complete)return;complete=true;self.postMessage({id,status,fips:fips||''});self.close();}
   self.__lodestoneCensusResult=function(data){
    try{
     const matches=data&&data.result&&data.result.addressMatches;
     if(!Array.isArray(matches)){finish('failed');return;}
     if(matches.length===0){finish('no-match');return;}
     if(matches.length>20){finish('failed');return;}
     let fips='';
     for(const match of matches){
      const counties=match&&typeof match==='object'&&!Array.isArray(match)&&match.geographies&&match.geographies.Counties;
      if(!Array.isArray(counties)||counties.length===0||counties.length>20){finish('failed');return;}
      for(const county of counties){
       const geoid=county&&typeof county==='object'&&!Array.isArray(county)&&county.GEOID;
       if(typeof geoid!=='string'||!/^\d{5}$/.test(geoid)){finish('failed');return;}
       if(fips&&fips!==geoid){finish('no-match');return;}
       fips=geoid;
      }
     }
     finish('match',fips);
    }catch(_){finish('failed');}
   };
   const url=new URL('https://geocoding.geo.census.gov/geocoder/geographies/onelineaddress');
   url.search=new URLSearchParams({address:input.address,benchmark:'Public_AR_Current',vintage:'Current_Current',layers:'Counties',format:'jsonp',callback:'__lodestoneCensusResult'}).toString();
   try{importScripts(url.href);if(!complete)finish('failed');}catch(_){finish('failed');}
  };
 }
 const workerSource="'use strict';\n("+isolatedWorker.toString()+')();';
 function createClient(host,dependencies={}){
  const county=dependencies.county||host.AdmissionCounty,urlAPI=dependencies.URL||host.URL;
  const catalog=new Map(Array.isArray(county&&county.counties)?county.counties.map(item=>[item.fips,item]):[]);
  const createWorker=dependencies.createWorker||(url=>new host.Worker(url,{type:'classic'}));
  const schedule=dependencies.setTimeout||host.setTimeout.bind(host),unschedule=dependencies.clearTimeout||host.clearTimeout.bind(host);
  const allowed=()=>!!host.AdmissionSecurity&&host.AdmissionSecurity.isContextAllowed(host);
  const available=!!county&&catalog.size>0&&!!urlAPI&&typeof urlAPI.createObjectURL==='function'&&(typeof dependencies.createWorker==='function'||typeof host.Worker==='function');
  let active=false;
  // Share the exact outgoing-address preflight with the visible request list.
  // This is read-only: preparing an address never starts a worker or request.
  const details=address=>typeof county.addressDetails==='function'?county.addressDetails(address):county.addressParts(address);
  const nonStreet=address=>typeof county.isNonStreetAddress==='function'?county.isNonStreetAddress(address):/\b(?:P\.?\s*O\.?\s*Box|Post\s+Office\s+Box|Rural\s+Route|R\.?\s*R\.?\s*\d|H\.?\s*C\.?\s*\d)\b/i.test(address);
  const protectedText=address=>/@|\b(?:resident|patient|birthdate|dob|ssn|mrn|email|e-mail|phone|mobile|cell)\b|\bID\s*[:#]|\bdate\s+of\s+birth\b|\bmedical\s+record\b/i.test(address)||/\(?\d{3}\)?[\s.-]+\d{3}[\s.-]+\d{4}|\b\d{10,}\b|\b\d{3}-\d{2}-\d{4}\b/.test(address);
  function prepareAddress(previousAddress){
   const address=typeof previousAddress==='string'&&county?county.normalizeAddress(previousAddress):'';
   if(!address||address.length>LIMITS.addressCharacters||/[\u0000-\u0008\u000e-\u001f]/.test(address))return '';
   const parts=details(address);
   // Reject obvious non-address text instead of extracting or guessing around
   // names, IDs or communication details accidentally placed in this field.
   if(nonStreet(address)||!parts.state||!(parts.zip||parts.city)||!/^\d{1,6}[A-Za-z]?(?:[-/]\d{1,6})?\s+[A-Za-z0-9]/.test(address)||protectedText(address)||/\bc\s*\/\s*o\b/i.test(address))return '';
   return address;
  }
  // Offer a second, explicitly consented street query without changing the
  // source field. Unclear recipient/unit boundaries remain unavailable.
  function prepareRetryAddress(previousAddress){
   if(typeof previousAddress!=='string'||!county)return '';
   const original=county.normalizeAddress(previousAddress);
   if(!original||original.length>LIMITS.addressCharacters||/[\u0000-\u0008\u000e-\u001f]/.test(original)||nonStreet(original))return '';
   let address=county.normalizeAddress(previousAddress.replace(/\r\n?|\n/g,', '));
   address=address.replace(/^c\s*\/\s*o\s+[^,]{1,100},\s*(?=\d{1,6}[A-Za-z]?(?:[-/]\d{1,6})?\s)/i,'');
   address=address.replace(/(?:,\s*|\s+)c\s*\/\s*o\s+[^,]{1,100}(?=,|$)/gi,', ');
   if(protectedText(address)||/\bc\s*\/\s*o\b/i.test(address))return '';
   const punctuation=value=>value.replace(/\s*;+\s*/g,', ').replace(/\s*,(?:\s*,)+\s*/g,', ').replace(/\s+,/g,',').replace(/,\s*/g,', ').replace(/^[,.;:\s]+|[,.;:\s]+$/g,'');
   address=punctuation(address);
   const unit=/(?:\b(?:apt|apartment|unit|suite|ste|lot)(?:\.\s*|\s+|(?=#))#?\s*|#\s*)([A-Za-z0-9][A-Za-z0-9-]{0,19})\b/gi;
   const streetEnd=/\b(?:st(?:reet)?|ave(?:nue)?|rd|road|dr(?:ive)?|ln|lane|blvd|boulevard|ct|court|pl|place|pkwy|parkway|hwy|highway|way|ter(?:race)?|cir(?:cle)?)\.?\s*$/i;
   for(let n=0;n<4;n++){
    const before=address;
    address=address.replace(unit,(match,identifier,offset,input)=>{const prefix=input.slice(0,offset).trim();return /^\d{1,6}[A-Za-z]?(?:[-/]\d{1,6})?\s+[A-Za-z0-9]/.test(prefix)&&(prefix.endsWith(',')||streetEnd.test(prefix)||/\d/.test(identifier)||/^[A-Za-z]$/.test(identifier))?'':match;});
    if(address===before)break;
   }
   address=punctuation(address);
   if(/,\s*\d{1,6}[A-Za-z]?(?:[-/]\d{1,6})?\s+[A-Za-z]/.test(address))return '';
   const prepared=prepareAddress(address);
   return prepared&&prepared!==original?prepared:'';
  }
  async function lookup(previousAddress,options={}){
   const address=prepareAddress(previousAddress),failed=()=>Object.freeze({status:'failed',address:address||''});
   if(!options||typeof options!=='object'||Array.isArray(options)||!available||!allowed()||active||!address||options.signal&&options.signal.aborted)return failed();
   const parts=details(address);
   let id;
   try{id=dependencies.id?dependencies.id():Array.from(host.crypto.getRandomValues(new Uint32Array(4)),value=>value.toString(16).padStart(8,'0')).join('');}catch(_){return failed();}
   if(typeof id!=='string'||!/^[a-f0-9]{32}$/.test(id))return failed();
   active=true;
   return new Promise(resolve=>{
    let worker,url,timer,finished=false;
    const signal=options.signal;
    const abort=()=>finish('failed');
    function finish(status,fips){
     if(finished)return;finished=true;
     if(timer!==undefined)unschedule(timer);
     if(signal&&typeof signal.removeEventListener==='function')signal.removeEventListener('abort',abort);
     if(worker){try{worker.removeEventListener('message',message);worker.removeEventListener('error',error);worker.terminate();}catch(_){}}
     if(url){try{urlAPI.revokeObjectURL(url);}catch(_){}}
     active=false;resolve(Object.freeze({status,address,...(status==='match'?{countyFips:fips}:{})}));
    }
    function error(event){if(event&&event.preventDefault)event.preventDefault();finish('failed');}
    function message(event){
     const data=event&&event.data;
     if(!data||typeof data!=='object'||data.id!==id)return;
     if(Array.isArray(data)||Object.keys(data).sort().join(',')!=='fips,id,status'||!['match','no-match','failed'].includes(data.status)||typeof data.fips!=='string'||data.fips.length>5){finish('failed');return;}
     if(data.status!=='match'){if(data.fips){finish('failed');return;}finish(data.status);return;}
     if(!/^\d{5}$/.test(data.fips)){finish('failed');return;}
     // Census is an independent street match; ZIP suggestions are not a veto.
     // An explicit or unambiguous inferred state must still agree with the
     // bundled, known county catalogue before any assignment is returned.
     const known=catalog.get(data.fips),candidate=known&&known.state===parts.state?known:null;
     finish(candidate?'match':'no-match',candidate&&candidate.fips);
    }
    try{
     url=urlAPI.createObjectURL(new Blob([workerSource],{type:'text/javascript'}));worker=createWorker(url);
     worker.addEventListener('message',message);worker.addEventListener('error',error);
     timer=schedule(()=>finish('failed'),LIMITS.timeoutMs);
     if(signal&&typeof signal.addEventListener==='function')signal.addEventListener('abort',abort,{once:true});
     if(signal&&signal.aborted){finish('failed');return;}
     worker.postMessage({id,address});
    }catch(_){finish('failed');}
   });
  }
  return Object.freeze({available,prepareAddress,prepareRetryAddress,lookup});
 }
 return Object.freeze({createClient,workerSource,ENDPOINT,LIMITS});
});
