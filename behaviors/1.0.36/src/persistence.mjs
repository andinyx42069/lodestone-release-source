// SPDX-License-Identifier: AGPL-3.0-or-later
// Resident records stay in the selected building file or this tab's memory.
import {residentKey, validateStore, validDate, dateValue, INVESTIGATE, NOT_INTERVENTIONS, condenseNoBehaviorEntries, withoutLegacyOrderHistory, localWallClockStamp, migrateStore, VERSION, condensedEntryTimes} from './model.mjs';
import {assertBuildingFileDestination} from './facility.mjs';
export const MAX_FILE_BYTES = 30 * 1024 * 1024;
const BAD_KEYS = new Set(['__proto__', 'prototype', 'constructor']);
export function validateFile(value) {
  let nodes = 0;
  const walk = (v, depth = 0, settings = false, alertRoles = false) => {
    if (++nodes > 3000000 || depth > 32) throw new Error('This file is too complex.');
    if (typeof v === 'string' && v.length > 100000) throw new Error('A value in this file is too long.');
    if (v && typeof v === 'object') for (const [k, child] of Object.entries(v)) {
      // Only this exact map holds arbitrary source descriptions as own keys.
      if (BAD_KEYS.has(k) && !alertRoles) throw new Error('This file contains an unsupported property.');
      walk(child, depth + 1, depth === 0 && k === 'settings', settings && depth === 1 && k === 'alertRoles');
    }
  };
  walk(value);
  if(value?.format==='lodestone.behaviors'&&Number.isInteger(value.version)&&value.version>VERSION)throw new Error('This file was saved by a newer version of Behaviors. Open it with that version.');
  value = migrateStore(value);
  if (!value || value.format !== 'lodestone.behaviors' || value.version !== VERSION ||
      !value.facility || typeof value.facility.id !== 'string' || !value.facility.id.trim() ||
      typeof value.facility.name !== 'string' || !value.residents || Array.isArray(value.residents) ||
      !value.coverage || !value.settings ||
      !['behaviors','orders','prn','alerts','reviews','marks'].every(k => Array.isArray(value[k])) ||
      !['behaviors','orders','prn','alerts'].every(k => Array.isArray(value.coverage[k]))) {
    throw new Error('Choose a Behavior Management System building file.');
  }
  for (const [key, r] of Object.entries(value.residents)) {
    if (!r || key !== residentKey(value.facility.id,r.pccId) || r.key !== key || typeof r.name !== 'string')
      throw new Error('A resident identity in this file is invalid.');
  }
  for (const family of ['behaviors','orders','prn','alerts','reviews','marks']) for (const row of value[family]) {
    if (!row || !value.residents[row.residentKey]) throw new Error('A record has no matching resident.');
  }
  const isTime = v => typeof v === 'string' && (/^([01]\d|2[0-3]):[0-5]\d(?::[0-5]\d)?$/.test(v) || v === '');
  const isClass = v => v == null || ['antipsychotic','antianxiety','antidepressant','hypnotic','mood stabilizer','other psychotropic'].includes(v);
  const requiredText = v => typeof v === 'string' && !!v.trim();
  const timestamp = v => typeof v === 'string' && /^\d{4}-\d{2}-\d{2}T/.test(v) && validDate(v.slice(0,10)) && Number.isFinite(Date.parse(v));
  const object = v => v && typeof v === 'object' && !Array.isArray(v);
  const positiveCount = v => Number.isSafeInteger(v) && v > 0;
  const intervention = i => i && requiredText(i.name) && (i.outcome == null || ['Better','Same','Worsened','Unable to determine'].includes(i.outcome));
  const excludedCounts = v => object(v) && Object.entries(v).every(([name,count]) => NOT_INTERVENTIONS.includes(name) && positiveCount(count));
  for (const r of Object.values(value.residents)) {
    if (!requiredText(r.pccId) || typeof r.longStay !== 'boolean' ||
        (r.unit !== undefined && typeof r.unit !== 'string') || (r.room !== undefined && typeof r.room !== 'string'))
      throw new Error('A resident record in this file is invalid.');
    if (r.orderListingDates !== undefined && (!Array.isArray(r.orderListingDates) ||
        !r.orderListingDates.every(date => validDate(date) && value.coverage.orders.some(range => range.from === date && range.to === date)) ||
        new Set(r.orderListingDates).size !== r.orderListingDates.length))
      throw new Error('A resident Order Listing history in this file is invalid.');
  }
  for (const family of ['behaviors','prn','orders']) {
    const keys = new Set();
    for (const row of value[family]) {
      if (!requiredText(row.key) || keys.has(row.key)) throw new Error(`A ${family} observation key is missing or repeated.`);
      keys.add(row.key);
      if (family !== 'behaviors' && row.medicationKey !== undefined && typeof row.medicationKey !== 'string')
        throw new Error('A medication key in this file is invalid.');
      if (family === 'orders') {
        if (row.pccOrderId !== undefined && (typeof row.pccOrderId !== 'string' || !row.pccOrderId || row.pccOrderId.length > 200 || /\s/.test(row.pccOrderId)))
          throw new Error('A PCC order identifier in this file is invalid.');
        if (!requiredText(row.orderText) || typeof row.drugName !== 'string' || typeof row.strength !== 'string' ||
            typeof row.frequency !== 'string' || typeof row.status !== 'string' || typeof row.prn !== 'boolean' ||
            !isClass(row.psychotropicClass) || !validDate(row.revisionDate) || !validDate(row.snapshotDate) ||
            !Array.isArray(row.seenOn) || !row.seenOn.every(validDate)) throw new Error('An order in this file is invalid.');
        if (row.historySeenOn !== undefined && (!Array.isArray(row.historySeenOn) ||
            new Set(row.historySeenOn).size !== row.historySeenOn.length ||
            !row.historySeenOn.every(date => validDate(date) && row.seenOn.includes(date))))
          throw new Error('An order history-only sighting in this file is invalid.');
        if (row.orderDate !== undefined && (!validDate(row.orderDate) || row.orderDate > row.snapshotDate))
          throw new Error('An Order Date in this file is invalid.');
        if (row.orderDates !== undefined && (!object(row.orderDates) || Object.entries(row.orderDates).some(([snapshot,date]) =>
            !validDate(snapshot) || !row.seenOn.includes(snapshot) || (date !== null && (!validDate(date) || date > snapshot)))))
          throw new Error('An Order Date history in this file is invalid.');
      } else if (!validDate(row.date) || (!(family === 'behaviors' && row.condensed === true) && !isTime(row.time))) throw new Error(`A ${family} date or time is invalid.`);
      if (family === 'behaviors') {
        if (row.condensed === true) {
          if (!positiveCount(row.count) || typeof row.unit !== 'string' || typeof row.room !== 'string' ||
              Object.keys(row).some(key => !['key','residentKey','date','unit','room','count','condensed','interventionDetails','excludedInterventions','locationCounts','entryTimes'].includes(key)) ||
              (row.excludedInterventions !== undefined && !excludedCounts(row.excludedInterventions)) ||
              (row.interventionDetails !== undefined && (!Array.isArray(row.interventionDetails) || row.interventionDetails.length > row.count ||
                !row.interventionDetails.every(detail => object(detail) && isTime(detail.time) &&
                  (detail.unit === undefined || typeof detail.unit === 'string') && (detail.room === undefined || typeof detail.room === 'string') &&
                  Array.isArray(detail.interventions) && detail.interventions.every(intervention)))))
            throw new Error('A condensed behavior day in this file is invalid.');
          if (row.entryTimes !== undefined && (!Array.isArray(row.entryTimes) || row.entryTimes.length > row.count || condensedEntryTimes(row).length > row.count ||
              !row.entryTimes.every(entry => object(entry) && isTime(entry.time) &&
                Object.keys(entry).every(key => ['time','unit','room','excludedInterventions'].includes(key)) &&
                (entry.unit === undefined || typeof entry.unit === 'string') && (entry.room === undefined || typeof entry.room === 'string') &&
                (entry.excludedInterventions === undefined || Array.isArray(entry.excludedInterventions) && entry.excludedInterventions.every(name => NOT_INTERVENTIONS.includes(name)) && new Set(entry.excludedInterventions).size === entry.excludedInterventions.length))))
            throw new Error('A condensed behavior time in this file is invalid.');
          if (row.locationCounts !== undefined && (!Array.isArray(row.locationCounts) || !row.locationCounts.length ||
              row.locationCounts.some(location => !object(location) || typeof location.unit !== 'string' || typeof location.room !== 'string' || !positiveCount(location.count) ||
                (location.excludedInterventions !== undefined && !excludedCounts(location.excludedInterventions))) ||
              row.locationCounts.reduce((sum,location) => sum + location.count,0) !== row.count ||
              new Set(row.locationCounts.map(location => JSON.stringify([location.unit,location.room]))).size !== row.locationCounts.length))
            throw new Error('A condensed behavior location in this file is invalid.');
          continue;
        }
        if (!Array.isArray(row.behaviors) || !row.behaviors.every(b => typeof b === 'string' || (b && requiredText(b.name))) ||
            !Array.isArray(row.interventions) || !row.interventions.every(i => i && requiredText(i.name) &&
              (i.outcome == null || ['Better','Same','Worsened','Unable to determine'].includes(i.outcome))) ||
            (row.documentedBy !== undefined && typeof row.documentedBy !== 'string'))
          throw new Error('Behavior charting in this file is invalid.');
      } else if (family === 'prn' && (typeof row.drugName !== 'string' || !isClass(row.psychotropicClass) ||
          !['Effective','Ineffective','Unknown'].includes(row.outcome))) throw new Error('A PRN administration in this file is invalid.');
    }
  }
  for (const review of value.reviews) {
    if (!requiredText(review.id) || !requiredText(review.author) || !timestamp(review.savedAt) ||
        (review.reviewedThrough !== undefined && !timestamp(review.reviewedThrough)) ||
        typeof review.context !== 'string' || typeof review.note !== 'string' ||
        !review.investigated || !INVESTIGATE.every(key => key === 'other' && !Object.hasOwn(review.investigated,key) || typeof review.investigated[key] === 'boolean') ||
        (Object.hasOwn(review,'otherCause') && (typeof review.otherCause !== 'string' || review.otherCause.length > 200)) ||
        (review.investigated?.other === true && !INVESTIGATE.some(key => key !== 'other' && review.investigated[key]) && !String(review.otherCause ?? '').trim()) ||
        typeof review.carePlanKardex !== 'boolean' ||
        !['refusalAgainstGoals','atBathing','towardResident'].every(key => review[key] == null || ['yes','no'].includes(review[key])))
      throw new Error('A saved review in this file is invalid.');
  }
  for (const mark of value.marks) {
    if (!requiredText(mark.id) || !requiredText(mark.author) || !requiredText(mark.drugKey) ||
        !['started','stopped','gdr-attempt','gdr-contraindicated','extension'].includes(mark.type) || !validDate(mark.date) ||
        (['started','stopped'].includes(mark.type) && mark.date > localWallClockStamp().slice(0,10)) ||
        (mark.enteredOn !== undefined && !validDate(mark.enteredOn)) ||
        (mark.windowStart !== undefined && !validDate(mark.windowStart)) ||
        (mark.type === 'extension' && (!validDate(mark.untilDate) || mark.untilDate < mark.date)))
      throw new Error('A saved medication mark in this file is invalid.');
  }
  if (typeof value.settings.showNames !== 'boolean' || !Array.isArray(value.settings.shifts) ||
      value.settings.shifts.length < 1 || value.settings.shifts.length > 24 ||
      !value.settings.shifts.every(s => s && requiredText(s.name) && /^([01]\d|2[0-3]):[0-5]\d$/.test(s.start)) ||
      new Set(value.settings.shifts.map(s => s.start)).size !== value.settings.shifts.length)
    throw new Error('The saved shift settings are invalid.');
  const dates = ['behaviors','orders','prn','alerts'].flatMap(family => value.coverage[family].flatMap(r => [r.from,r.to]));
  if (dates.some(date => !validDate(date)) || (dates.length && (Math.max(...dates.map(dateValue)) - Math.min(...dates.map(dateValue))) / 86400000 > 36625))
    throw new Error('The saved report coverage is invalid.');
  const validated = validateStore(value);
  const serialized = JSON.stringify(validated);
  if (new TextEncoder().encode(serialized).byteLength > MAX_FILE_BYTES) throw new Error('The building file exceeds 30 MB.');
  return validated;
}
export function parseBuildingFile(text) {
  if (new TextEncoder().encode(text).byteLength > MAX_FILE_BYTES) throw new Error('The building file exceeds 30 MB.');
  return validateFile(JSON.parse(text));
}
export const OPEN_VERSION_HELP="This file can't be opened here. It may be from a newer version. Try behaviors.lodestoneclinicalsystems.com.";
// Keep the validation errors for internal checks. Only a selected file is
// described to the person opening it. Never echo a JSON fragment in the UI.
function readSelectedFile(result){
  if(new TextEncoder().encode(result.text).byteLength>MAX_FILE_BYTES)throw new Error('The building file exceeds 30 MB.');
  let value;
  try{value=JSON.parse(result.text);}
  catch{
    if(/\.(?:pdf|xlsx?|csv|html?)$/i.test(result.file?.name??''))throw new Error('Choose a saved Behaviors JSON file. Use Add reports for PCC reports.');
    throw new Error(OPEN_VERSION_HELP);
  }
  if(value?.format!=='lodestone.behaviors'&&
    (value?.format||Array.isArray(value?.falls)||Array.isArray(value)||!value||typeof value!=='object')){
    throw new Error('Choose a saved Behaviors JSON file. Use Add reports for PCC reports.');
  }
  const legacy=value.version===1;
  try{return {store:validateFile(value),legacy};}
  catch(error){
    throw Object.assign(new Error(OPEN_VERSION_HELP),{detail:error.message});
  }
}
async function digest(text) {
  return digestBytes(new TextEncoder().encode(text));
}
async function digestBytes(value) {
  const bytes = await crypto.subtle.digest('SHA-256', value);
  return Array.from(new Uint8Array(bytes), b => b.toString(16).padStart(2,'0')).join('');
}
function download(text, name) {
  const url = URL.createObjectURL(new Blob([text], {type:'application/json'}));
  const a = document.createElement('a'); a.href = url; a.download = name; a.click();
  setTimeout(() => URL.revokeObjectURL(url), 30000);
}
async function preference(action, value) {
  if (typeof indexedDB === 'undefined') return null;
  return new Promise((resolve, reject) => {
    const req = indexedDB.open('lodestone-behaviors-file', 1);
    req.onupgradeneeded = () => req.result.createObjectStore('preferences');
    req.onerror = () => reject(req.error);
    req.onblocked = () => reject(new Error('The remembered-file preference is unavailable.'));
    req.onsuccess = () => {
      const db = req.result;
      try {
        const tx = db.transaction('preferences', action === 'get' ? 'readonly' : 'readwrite');
        tx.onerror = () => { db.close(); reject(tx.error || new Error('The remembered-file preference could not be saved.')); };
        tx.onabort = () => { db.close(); reject(tx.error || new Error('The remembered-file preference was not saved.')); };
        const records = tx.objectStore('preferences');
        const op = action === 'get' ? records.get('remembered-file') : value == null ? records.delete('remembered-file') : records.put(value,'remembered-file');
        op.onsuccess = () => { const result = op.result; tx.oncomplete = () => { db.close(); resolve(result ?? null); }; };
        op.onerror = () => { db.close(); reject(op.error); };
      } catch(error) { db.close(); reject(error); }
    };
  });
}
export function createFileSession({getStore, onState=()=>{}, sample=false, downloadFile=download}={}) {
  let handle=null, baseHash=null, releaseLock=null, lockKey=null, upgradeSource=null, upgradeDownloaded=null;
  // An opened file can have different spacing or still contain legacy data.
  // Track its logical state separately from the external-write guard.
  let openedStateHash=null;
  let writing=Promise.resolve(), closed=false, switching=false, pendingPicker=null, downloadedText=null;
  let state={fileName:'',dirty:false,busy:false,readOnly:false,savedAt:'',message:sample?'Fictional sample':'No data file',remember:true,pendingDownload:false,pendingDownloadName:'',fileBytes:0,upgradeRequired:false,sourceVersion:VERSION,upgradePendingReopen:false,upgradeDownloadName:''};
  const update=patch=>{state={...state,...patch};onState({...state});};
  const serialize=()=>{const text=JSON.stringify(validateFile(condenseNoBehaviorEntries(withoutLegacyOrderHistory(getStore()))))+'\n',fileBytes=new TextEncoder().encode(text).byteLength;if(fileBytes>MAX_FILE_BYTES)throw new Error('The building file exceeds 30 MB.');update({fileBytes});return text;};
  const filename=()=>((getStore().facility.name||'Building').replace(/[<>:"/\\|?*\x00-\x1f]/g,'').trim()||'Building')+' - Behaviors.json';
  const copyFilename=()=>{const d=new Date(),pad=n=>String(n).padStart(2,'0'),stamp=`${d.getFullYear()}-${pad(d.getMonth()+1)}-${pad(d.getDate())} ${pad(d.getHours())}${pad(d.getMinutes())}${pad(d.getSeconds())}`;return filename().replace(/\.json$/i,` - ${stamp}.json`);};
  const queue=operation=>{const result=writing.catch(()=>{}).then(operation);writing=result;return result;};
  const assertWritable=(copyOnly=false)=>{if(closed)throw new Error('This file session is closed.');if(state.readOnly&&!copyOnly)throw new Error('This file is read only.');};
  async function remember(strict=false) {
    if(sample)return;
    try{await preference('set',state.remember&&handle?{remember:true,handle,name:state.fileName}:{remember:state.remember,handle:null,name:''});}
    catch(error){update({remember:false,rememberError:'The browser could not remember this file.'});if(strict)throw new Error('The browser could not remember this file.');}
  }
  async function readFile(next) {
    for(let attempt=0;;attempt++) {
      try {const file=await next.getFile();if(file.size>MAX_FILE_BYTES)throw new Error('The building file exceeds 30 MB.');return {file,text:await file.text()};}
      catch(error){if(error.name!=='NotReadableError'||attempt>=2)throw error;await new Promise(resolve=>setTimeout(resolve,100*(attempt+1)));}
    }
  }
  async function byteSnapshot(file) {
    if(file.size>MAX_FILE_BYTES)throw new Error('The building file exceeds 30 MB.');
    if(typeof file.arrayBuffer!=='function')throw new Error('This browser cannot verify the original file bytes. Use a supported browser to save an upgraded copy.');
    const bytes=new Uint8Array(await file.arrayBuffer());
    if(bytes.byteLength>MAX_FILE_BYTES)throw new Error('The building file exceeds 30 MB.');
    let text;try{text=new TextDecoder('utf-8',{fatal:true}).decode(bytes);}catch{throw new Error('Choose a building file saved as UTF-8 JSON.');}
    return {text,bytes,hash:await digestBytes(bytes)};
  }
  async function openedSource(next,native) {
    if(!native&&next.size>MAX_FILE_BYTES)throw new Error('The building file exceeds 30 MB.');
    let result;
    try{result=native?await readFile(next):{file:next,text:await next.text()};}
    catch(error){
      if(['NotAllowedError','SecurityError'].includes(error.name))throw new Error('File access was not granted. Choose the file again and allow access.');
      if(['NotReadableError','NotFoundError'].includes(error.name))throw new Error('The selected file is unavailable. Check its location and access, then open it again.');
      throw error;
    }
    const {store,legacy}=readSelectedFile(result);
    if(!legacy)return {text:result.text,store,legacy:null};
    const snapshot=await byteSnapshot(result.file),migrated=parseBuildingFile(snapshot.text);
    return {text:snapshot.text,store:migrated,legacy:{handle:native?next:null,file:result.file,name:next.name,text:snapshot.text,hash:snapshot.hash}};
  }
  async function verifyUpgradeSource(source) {
    const file=source.handle?await source.handle.getFile():source.file;
    if((await byteSnapshot(file)).hash!==source.hash)throw new Error('The original file changed. Open it again before saving an upgraded copy.');
  }
  function upgradeFilename(){return (upgradeSource.name.replace(/\.json$/i,'')||'Behaviors')+' - upgraded V2 - '+copyFilename().match(/ - (\d{4}-\d{2}-\d{2} \d{6})\.json$/)[1]+'.json';}
  async function acquireLock(key) {
    if(!navigator.locks?.request)return null;
    return new Promise(resolve=>{
      navigator.locks.request(key,{ifAvailable:true},lock=>{
        if(!lock){resolve(null);return;}
        return new Promise(release=>resolve(release));
      }).catch(()=>resolve(null));
    });
  }
  async function attach(next,text,store,dirty=false,legacy=null) {
    const nextKey='lodestone-behaviors:'+store.facility.id;
    const nextRelease=releaseLock&&lockKey===nextKey?releaseLock:await acquireLock(nextKey);
    const nextHash=await digest(text);
    const openedHash=dirty||legacy?null:await digest(JSON.stringify(store));
    if(releaseLock&&releaseLock!==nextRelease)releaseLock();
    handle=next;baseHash=nextHash;openedStateHash=openedHash;releaseLock=nextRelease;lockKey=nextRelease?nextKey:null;downloadedText=null;upgradeSource=legacy;upgradeDownloaded=null;
    update({fileName:next.name,dirty,readOnly:!!legacy||!nextRelease,savedAt:'',pendingDownload:false,pendingDownloadName:'',fileBytes:new TextEncoder().encode(text).byteLength,upgradeRequired:!!legacy,sourceVersion:legacy?1:VERSION,upgradePendingReopen:false,upgradeDownloadName:'',message:legacy?'Original file protected. Save an upgraded copy to make changes.':nextRelease?'File open':'Read only. Another tab may have this building open.'});
    await remember();return store;
  }
  async function attachFallback(next,text,store,legacy=null) {
    if(releaseLock)releaseLock();releaseLock=null;lockKey=null;handle=null;baseHash=null;downloadedText=null;upgradeSource=legacy;upgradeDownloaded=null;
    update({fileName:next.name,dirty:false,readOnly:!!legacy,savedAt:'',pendingDownload:false,pendingDownloadName:'',fileBytes:new TextEncoder().encode(text).byteLength,upgradeRequired:!!legacy,sourceVersion:legacy?1:VERSION,upgradePendingReopen:false,upgradeDownloadName:'',message:legacy?'Original file protected. Save an upgraded copy to make changes.':'File open. Use Save now to download changes.'});
    await remember();return store;
  }
  async function chooseOpenFile() {
    if(window.showOpenFilePicker){const selected=await window.showOpenFilePicker({multiple:false,types:[{description:'Behaviors file',accept:{'application/json':['.json']}}]});return selected?.[0]??null;}
    return new Promise(resolve=>{
      const input=document.createElement('input');input.type='file';input.accept='.json,application/json';
      input.addEventListener('change',()=>resolve(input.files?.[0]||null),{once:true});
      input.addEventListener('cancel',()=>resolve(null),{once:true});input.click();
    });
  }
  async function open() {
    if(sample)return null;
    if(closed||switching)throw new Error('This file session is busy or closed.');
    switching=true;update({busy:true});
    // Picker starts during the click, while existing writes finish on their old handle.
    const chosen=chooseOpenFile();chosen.catch(()=>{});
    return queue(async()=>{
      try {
        const next=await chosen;if(!next)return null;
        if(closed)throw new Error('This file session is closed.');
        const native=!!window.showOpenFilePicker,{text,store,legacy}=await openedSource(next,native);
        return native?attach(next,text,store,false,legacy):attachFallback(next,text,store,legacy);
      } finally {switching=false;update({busy:false});}
    });
  }
  async function saveUpgradedCopy() {
    if(sample||closed||switching||!upgradeSource)throw new Error('Open an older building file before saving an upgraded copy.');
    const source=upgradeSource,name=upgradeFilename();switching=true;update({busy:true});
    let picker=null;
    try{if(source.handle&&window.showSaveFilePicker){picker=window.showSaveFilePicker({suggestedName:name,types:[{description:'Upgraded Behaviors file',accept:{'application/json':['.json']}}]});picker.catch(()=>{});}}
    catch(error){switching=false;update({busy:false});throw error;}
    return queue(async()=>{
      let acquired=null;
      try{
        if(closed)throw new Error('This file session is closed.');
        // First-copy preservation is deliberately separate from normal save projections.
        const migrated=parseBuildingFile(source.text),text=JSON.stringify(migrated)+'\n',expected=await digestBytes(new TextEncoder().encode(text));
        if(new TextEncoder().encode(text).byteLength>MAX_FILE_BYTES)throw new Error('The building file exceeds 30 MB.');
        await verifyUpgradeSource(source);
        if(!picker){
          await downloadFile(text,name);await verifyUpgradeSource(source);
          upgradeDownloaded={hash:expected,name};
          update({upgradePendingReopen:true,upgradeDownloadName:name,message:'Open the downloaded upgraded copy to make changes. Your original file is unchanged.'});return null;
        }
        const next=await picker;if(closed)throw new Error('This file session is closed.');
        if(source.handle){
          if(next===source.handle||typeof source.handle.isSameEntry!=='function'||await source.handle.isSameEntry(next)!==false)throw new Error('Choose a new empty file. The original file cannot be the upgraded copy.');
        }
        if((await next.getFile()).size!==0)throw new Error('Choose a new empty file for the upgraded copy.');
        const nextKey='lodestone-behaviors:'+migrated.facility.id,nextRelease=releaseLock??await acquireLock(nextKey);
        if(!nextRelease)throw new Error('Another tab may have this building open. Close it before saving an upgraded copy.');
        if(nextRelease!==releaseLock)acquired=nextRelease;
        await verifyUpgradeSource(source);
        if((await next.getFile()).size!==0)throw new Error('The destination changed. Choose a new empty file for the upgraded copy.');
        const output=await next.createWritable();
        try{await output.write(text);await output.close();}catch(error){try{await output.abort?.();}catch{}throw error;}
        const saved=await byteSnapshot(await next.getFile());
        if(saved.hash!==expected||saved.text!==text)throw new Error('The upgraded copy could not be verified. Your original file is still open.');
        if(JSON.parse(saved.text).version!==VERSION)throw new Error('The upgraded copy has an unsupported file version.');
        const verified=parseBuildingFile(saved.text);await verifyUpgradeSource(source);
        openedStateHash=await digest(JSON.stringify(verified));
        handle=next;baseHash=await digest(saved.text);releaseLock=nextRelease;lockKey=nextKey;acquired=null;upgradeSource=null;upgradeDownloaded=null;downloadedText=null;
        update({fileName:next.name,dirty:false,readOnly:false,savedAt:new Date().toISOString(),message:'Upgraded copy saved. Original file unchanged.',pendingDownload:false,pendingDownloadName:'',fileBytes:saved.bytes.byteLength,upgradeRequired:false,sourceVersion:VERSION,upgradePendingReopen:false,upgradeDownloadName:''});
        await remember();return verified;
      }catch(error){update({dirty:false,readOnly:true,savedAt:'',message:error.name==='AbortError'?'Upgrade canceled. Your original file is still open.':error.message});throw error;}
      finally{if(acquired)acquired();switching=false;update({busy:false});}
    });
  }
  async function openUpgradedCopy() {
    if(closed||switching||!upgradeSource||!upgradeDownloaded)throw new Error('Download an upgraded copy before opening it.');
    const source=upgradeSource,expected=upgradeDownloaded.hash;switching=true;update({busy:true});
    const chosen=chooseOpenFile();chosen.catch(()=>{});
    return queue(async()=>{try{
      const next=await chosen;if(!next)return null;if(closed)throw new Error('This file session is closed.');
      const native=!!window.showOpenFilePicker,file=native?(await readFile(next)).file:next,snapshot=await byteSnapshot(file);
      if(snapshot.hash!==expected||JSON.parse(snapshot.text).version!==VERSION)throw new Error('Choose the downloaded upgraded copy to continue.');
      const verified=parseBuildingFile(snapshot.text);await verifyUpgradeSource(source);
      return native?attach(next,snapshot.text,verified):attachFallback(next,snapshot.text,verified);
    }finally{switching=false;update({busy:false});}});
  }
  async function save(mode='save') {
    if(sample){update({dirty:false,message:'Fictional sample'});return true;}
    if(upgradeSource)throw new Error('Save an upgraded copy before changing this older file.');
    assertWritable(mode==='copy'||mode==='confirm-copy');if(switching)throw new Error('Wait for the file to open.');
    if(mode==='confirm-copy') {
      if(!downloadedText||downloadedText!==serialize())throw new Error('Download the current changes before confirming the copy.');
      update({dirty:!!handle&&state.dirty,savedAt:new Date().toISOString(),message:'Copy downloaded',pendingDownload:false,pendingDownloadName:''});return true;
    }
    if(!['save','connect','copy'].includes(mode))throw new Error('Unknown save action.');
    // Reuse a picker already opened by a quick repeated save click.
    let picker=null;
    if(!handle&&mode!=='copy'&&window.showSaveFilePicker) {
      if(!pendingPicker){pendingPicker=window.showSaveFilePicker({suggestedName:filename(),types:[{description:'Behaviors file',accept:{'application/json':['.json']}}]});pendingPicker.catch(()=>{});}
      picker=pendingPicker;
    }
    return queue(async()=>{
      assertWritable(mode==='copy');update({busy:true});
      try {
        const text=serialize();
        if(mode==='copy'||(!handle&&!picker)) {
          const name=copyFilename();await downloadFile(text,name);downloadedText=text;
          // A backup does not change a connected file's save state. Compare
          // the snapshot as well, since an edit can precede the change event.
          const differs=handle&&(openedStateHash!==null
            ?await digest(JSON.stringify(getStore()))!==openedStateHash
            :await digest(text)!==baseHash);
          update({fileName:handle?state.fileName:name,dirty:!handle||state.dirty||differs,message:'Copy downloaded',pendingDownload:true,pendingDownloadName:name});return true;
        }
        if(picker&&!handle) {
          const next=await picker;if(closed)throw new Error('This file session is closed.');
          const {text:originalText}=await readFile(next);
          if(originalText.trim()) {
            const destination=JSON.parse(originalText);
            if(destination?.format==='lodestone.behaviors'&&destination.version===1)throw new Error('This older file is protected. Choose a new empty file, or open the original and use Save upgraded copy.');
            const other=parseBuildingFile(originalText);
            assertBuildingFileDestination(getStore().facility,other.facility);
          }
          await attach(next,originalText,getStore(),true);assertWritable();
        }
        const {text:currentText}=await readFile(handle);
        if(await digest(currentText)!==baseHash) {
          update({readOnly:true,message:'The file changed outside this tab. Reopen it.'});
          throw new Error('The file changed outside this tab. Reopen it before saving.');
        }
        const output=await handle.createWritable();
        try{await output.write(text);await output.close();}
        catch(error){try{await output.abort?.();}catch{}throw error;}
        const {text:savedText}=await readFile(handle);
        if(savedText!==text) {
          update({readOnly:true});throw new Error('The saved file could not be verified. Reopen it before saving.');
        }
        baseHash=await digest(text);openedStateHash=null;downloadedText=null;
        update({dirty:serialize()!==text,savedAt:new Date().toISOString(),message:'Saved',pendingDownload:false,pendingDownloadName:''});await remember();return true;
      } catch(error) {
        update({dirty:true,message:error.name==='AbortError'?'Not saved':error.message});throw error;
      } finally {if(picker===pendingPicker)pendingPicker=null;update({busy:false});}
    });
  }
  return {
    get state(){return {...state};},
    canChange(){return !closed&&!switching&&!state.readOnly&&!state.busy;},
    changed(){if(sample)return;assertWritable();if(switching)throw new Error('Wait for the file to open.');downloadedText=null;update({dirty:true,message:handle?'Saving':'Unsaved. Use Save now.',pendingDownload:false,pendingDownloadName:''});if(handle)return save();},
    open,save,saveUpgradedCopy,openUpgradedCopy,
    async setRemember(enabled){if(closed)throw new Error('This file session is closed.');update({remember:!!enabled});await remember(true);},
    async remembered(){
      if(sample||closed)return null;
      const prior=await preference('get');update({remember:prior?.remember!==false});
      return prior?.handle&&prior.remember!==false?{name:prior.name,permission:async()=>{try{return prior.handle.queryPermission?await prior.handle.queryPermission({mode:'readwrite'}):'prompt';}catch{return 'prompt';}},open:async({requestPermission=true}={})=>{
        if(closed||switching)throw new Error('This file session is busy or closed.');
        switching=true;update({busy:true});
        // Permission is requested while the remembered-file button has activation.
        const access=requestPermission?prior.handle.requestPermission({mode:'readwrite'}):(prior.handle.queryPermission?prior.handle.queryPermission({mode:'readwrite'}):Promise.resolve('prompt'));access.catch(()=>{});
        return queue(async()=>{try{if(await access!=='granted')throw new Error('File access was not granted.');if(closed)throw new Error('This file session is closed.');const {text,store,legacy}=await openedSource(prior.handle,true);return attach(prior.handle,text,store,false,legacy);}finally{switching=false;update({busy:false});}});
      }}:null;
    },
    async close(){closed=true;await writing.catch(()=>{});if(releaseLock)releaseLock();releaseLock=null;lockKey=null;}
  };
}
