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
     if(matches.length!==1){finish('no-match');return;}
     const counties=matches[0]&&matches[0].geographies&&matches[0].geographies.Counties;
     if(!Array.isArray(counties)||counties.length!==1){finish('no-match');return;}
     const fips=counties[0]&&counties[0].GEOID;
     if(typeof fips!=='string'||!/^\d{5}$/.test(fips)){finish('failed');return;}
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
  const createWorker=dependencies.createWorker||(url=>new host.Worker(url,{type:'classic'}));
  const schedule=dependencies.setTimeout||host.setTimeout.bind(host),unschedule=dependencies.clearTimeout||host.clearTimeout.bind(host);
  const allowed=()=>!!host.AdmissionSecurity&&host.AdmissionSecurity.isContextAllowed(host);
  const available=!!county&&!!urlAPI&&typeof urlAPI.createObjectURL==='function'&&(typeof dependencies.createWorker==='function'||typeof host.Worker==='function');
  let active=false;
  // Share the exact outgoing-address preflight with the visible request list.
  // This is read-only: preparing an address never starts a worker or request.
  function prepareAddress(previousAddress){
   const address=typeof previousAddress==='string'&&county?county.normalizeAddress(previousAddress):'';
   if(!address||address.length>LIMITS.addressCharacters||/[\u0000-\u0008\u000e-\u001f]/.test(address))return '';
   const parts=county.addressParts(address);
   // Reject obvious non-address text instead of extracting or guessing around
   // names, IDs or communication details accidentally placed in this field.
   if(!parts.zip||!parts.state||!/^(?:\d{1,6}[A-Za-z]?(?:[-/]\d{1,6})?\s+|P\.?\s*O\.?\s+Box\s+\d+\b)/i.test(address)||/@|\b(?:resident|patient|birthdate|dob|ssn|mrn|email|e-mail|phone|mobile|cell)\b|\bID\s*[:#]|\bdate\s+of\s+birth\b|\bmedical\s+record\b|\bc\s*\/\s*o\b/i.test(address)||/\(?\d{3}\)?[\s.-]+\d{3}[\s.-]+\d{4}|\b\d{10,}\b|\b\d{3}-\d{2}-\d{4}\b/.test(address))return '';
   return address;
  }
  async function lookup(previousAddress,options={}){
   const address=prepareAddress(previousAddress),failed=()=>Object.freeze({status:'failed',address:address||''});
   if(!options||typeof options!=='object'||Array.isArray(options)||!available||!allowed()||active||!address||options.signal&&options.signal.aborted)return failed();
   const parts=county.addressParts(address);
   // The caller cannot expand or replace the embedded ZIP candidate set.
   const candidates=county.lookupZIP(parts.zip);
   if(!Array.isArray(candidates)||candidates.length>LIMITS.candidates)return failed();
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
     const candidate=candidates.find(item=>item&&item.eligible===true&&item.fips===data.fips&&item.state===parts.state);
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
  return Object.freeze({available,prepareAddress,lookup});
 }
 return Object.freeze({createClient,workerSource,ENDPOINT,LIMITS});
});
