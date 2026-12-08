(function () {
  'use strict';
  if(!window.AdmissionSecurity||!window.AdmissionSecurity.enforceContext(window,document))return;
  const APP_VERSION = window.AdmissionBuild.version;
  const SOURCE_URL = 'https://github.com/andinyx42069/lodestone-release-source/tree/main/resident-directory/'+APP_VERSION+'/';
  const CONTACT_FIELDS = ['name', 'role', 'relationship', 'homePhone', 'mobilePhone', 'workPhone', 'email', 'address'];
  const RECORD_FIELDS = ['lastName', 'firstName', 'residentId', 'campus', 'room', 'mailingAddress', 'previousAddress'];
  const state = {records: [], warnings: [], view: 'contacts', page: '', licensesOpen: false, countyResidentsKey: '', search: '', contactFilter: 'all', gapFilter: 'all', countySelections: new Set(), countyConfirmedOnly: false, selectedEmails: new Set(), sample: false, buildingName: '', reportFacilityKey: '', busy: false, selected: {}, notice: '', noticeType: 'info', undo: null};
  let root, buildingAsked = false, censusRun = null, censusRetryDialog = null;
  const node = (tag, attrs, text) => {
    const n = document.createElement(tag);
    Object.entries(attrs || {}).forEach(([key, value]) => {
      if (key === 'class') n.className = value;
      else if (key === 'checked' || key === 'disabled' || key === 'hidden') n[key] = !!value;
      else n.setAttribute(key, String(value));
    });
    if (text !== undefined) n.textContent = text;
    return n;
  };
  const button = (text, attrs, handler) => {const n = node('button', Object.assign({type: 'button'}, attrs), text); if (handler) n.addEventListener('click', handler); return n;};
  const append = (parent, ...children) => {children.filter(Boolean).forEach(c => parent.appendChild(c)); return parent;};
  const appendMissing = (container, columnName) => {
    const exact = {'Mobile phone':'No mobile phone','Home phone':'No home phone','Email':'No email','Resident ID':'No resident ID','Previous address':'No previous address'};
    const label = Object.hasOwn(exact,columnName) ? exact[columnName] : 'No ' + columnName.charAt(0).toLowerCase() + columnName.slice(1);
    return append(container,node('span',{'aria-hidden':'true'},'-'),node('span',{class:'sr-only'},label));
  };
  const replace = (parent, ...children) => {parent.replaceChildren(...children.filter(Boolean)); return parent;};
  const text = value => value === null || value === undefined ? '' : String(value);
  const clone = value => JSON.parse(JSON.stringify(value));
  const normalize = value => text(value).trim().replace(/\s+/g, ' ').toLocaleLowerCase();
  const displayName = r => [r.lastName, r.firstName].filter(Boolean).join(', ') || 'Name not found';
  const contactName = c => c && c.name || 'Name not found';
  const recordKey = r => r.residentId ? 'id:' + JSON.stringify([normalize(r.campus),text(r.residentId).trim()]) : 'name:' + [r.lastName, r.firstName, r.room, r.campus].map(normalize).join('|');
  const snapshot = () => ({records: clone(state.records), warnings: state.warnings.slice(), sample: state.sample, buildingName: state.buildingName, reportFacilityKey: state.reportFacilityKey});
  const restore = snap => {state.records = snap.records; state.warnings = snap.warnings; state.sample = snap.sample; state.buildingName = snap.buildingName || ''; state.reportFacilityKey = snap.reportFacilityKey || '';state.selectedEmails.clear();};
  const countyInfo = r => window.AdmissionCounty.analyze(r);
  const countyByFips = new Map(window.AdmissionCounty.counties.map(county => [county.fips, county]));
  const countyPeriod = window.AdmissionCounty.metadata.sourcePeriod;
  const countyLabel = c => c ? c.name + (c.legacy ? ' (legacy reference)' : '') + ', ' + c.state : '';
  const countyName = r => {const info = countyInfo(r);return info.countyFips ? countyLabel(window.AdmissionCounty.counties.find(c => c.fips === info.countyFips)) : info.status === 'split' ? 'Split ZIP: needs confirmation' : 'County not matched';};
  const countyShare = c => {
    if (!Number.isFinite(c.share)) return '';
    const percent = c.share > 0 && c.share < 0.01 ? '<0.01' : c.share < 100 && c.share > 99.99 ? '>99.99' : new Intl.NumberFormat('en-US', {maximumFractionDigits:2}).format(c.share);
    return ' (' + percent + '% residential addresses)';
  };
  const countyCandidates = r => countyInfo(r).candidates.map(c => countyLabel(c) + countyShare(c)).join('; ');
  const NO_COUNTY = window.AdmissionWorkbook.NO_COUNTY, NO_PREVIOUS_ADDRESS = window.AdmissionWorkbook.NO_PREVIOUS_ADDRESS;
  const resetCountyFilters = () => {state.countySelections = new Set(); state.countyConfirmedOnly = false;};
  const columns = {
    roster: [
      ['resident', 'Resident', r => displayName(r)], ['residentId', 'Resident ID', r => r.residentId],
      ['room', 'Room / bed', r => r.room], ['campus', 'Facility in report', r => r.campus],
      ['mailingAddress', 'Resident mailing address', r => r.mailingAddress, false], ['previousAddress', 'Previous address', r => r.previousAddress, false],
      ['sources', 'Source pages', r => (r.sourcePages || []).join(', '), false]
    ],
    contacts: [
      ['resident', 'Resident', r => displayName(r)], ['room', 'Room / bed', r => r.room],
      ['contactName', 'Contact name', (r, c) => r.contacts.length ? contactName(c) : ''], ['relationship', 'Relationship', (r, c) => c.relationship],
      ['role', 'Recorded role', (r, c) => c.role], ['responsibleParty', 'Responsible party', (r, c) => c.responsibleParty ? 'Yes' : ''],
      ['mobilePhone', 'Contact mobile phone', (r, c) => c.mobilePhone], ['homePhone', 'Contact home phone', (r, c) => c.homePhone],
      ['workPhone', 'Contact work phone', (r, c) => c.workPhone, false], ['email', 'Contact email', (r, c) => c.email],
      ['contactAddress', 'Contact address', (r, c) => c.address, false], ['residentId', 'Resident ID', r => r.residentId, false],
      ['sources', 'Source pages', r => (r.sourcePages || []).join(', '), false]
    ]
  };
  columns.contacts.push(['previousAddress', 'Resident previous address', r => r.previousAddress, false]);
  for (const view of Object.keys(columns)) columns[view].push(
    ['previousZip', 'Previous address ZIP', r => countyInfo(r).zip, false],
    ['county', 'Previous-address county', r => countyName(r), false],
    ['countyCandidates', 'Possible ZIP counties', r => countyCandidates(r), false],
    ['countyBasis', 'County basis', r => countyInfo(r).basis, false]
  );
  Object.keys(columns).forEach(view => {state.selected[view] = new Set(columns[view].filter(c => c[3] !== false).map(c => c[0]));});


  function selectedCounties() {
    return window.AdmissionCounty.counties.filter(c => state.countySelections.has(c.fips)).sort((a,b) => a.state.localeCompare(b.state) || a.name.localeCompare(b.name) || a.fips.localeCompare(b.fips));
  }
  function selectedCountyNames(short) {
    const names=selectedCounties().map(c => short ? c.name.replace(/ County$/, '') : countyLabel(c));
    if(state.countySelections.has(NO_COUNTY))names.push('County not assigned');
    return names.join(', ');
  }
  function countyChoices() {
    const counts = new Map();
    for (const record of state.records) {
      const info = countyInfo(record), candidates = info.countyFips ? [info.countyFips] : info.candidates.filter(c => c.eligible).map(c => c.fips);
      for (const fips of new Set(candidates)) {
        const county = countyByFips.get(fips);
        if (!county || !window.AdmissionCounty.matches(record, fips, state.countyConfirmedOnly)) continue;
        if (!counts.has(fips)) counts.set(fips, new Set());
        counts.get(fips).add(record.key);
      }
    }
    return window.AdmissionCounty.counties.filter(c => counts.has(c.fips) || state.countySelections.has(c.fips)).map(c => ({...c, count: counts.has(c.fips) ? counts.get(c.fips).size : 0})).sort((a,b) => a.state.localeCompare(b.state) || a.name.localeCompare(b.name) || a.fips.localeCompare(b.fips));
  }
  function pruneCountySelections() {
    const available = new Set([NO_COUNTY,...window.AdmissionCounty.counties.map(c => c.fips)]);
    state.countySelections = new Set([...state.countySelections].filter(fips => available.has(fips)));
  }
  function matchesCountyFilters(r) {
    const location = countyInfo(r);
    if (state.countySelections.size && ![...state.countySelections].some(fips => fips===NO_COUNTY ? !location.assigned&&!state.countyConfirmedOnly : window.AdmissionCounty.matches(r, fips, state.countyConfirmedOnly))) return false;
    if (!state.countySelections.size && state.countyConfirmedOnly && !location.assigned) return false;
    return true;
  }
  function visibleRows() {
    let rows = [];
    for (const r of state.records) {
      const location = countyInfo(r);
      if (!matchesCountyFilters(r)) continue;
      if (state.view === 'roster' && state.gapFilter !== 'all') {
        const gaps = window.AdmissionContactWorkflows.contactCoverage(r).gaps;
        if (state.gapFilter === 'any' ? !gaps.length : !gaps.includes(state.gapFilter)) continue;
      }
      const contacts = state.view === 'contacts' ? (r.contacts.length ? r.contacts : [{}]) : [null];
      for (const c of contacts) {
        if (state.view === 'contacts' && c) {
          if (state.contactFilter === 'responsible' && !c.responsibleParty) continue;
          if (state.contactFilter === 'missing-email' && text(c.email).trim()) continue;
          if (state.contactFilter === 'missing-phone' && [c.homePhone, c.mobilePhone, c.workPhone].some(v => text(v).trim())) continue;
        }
        const searchable = [displayName(r), r.residentId, r.room, r.campus, r.mailingAddress, r.previousAddress, location.zip, location.countyFips ? countyName(r) : '', ...(c ? CONTACT_FIELDS.map(f => c[f]).concat(c.responsibleParty ? 'Responsible Party' : '') : [])];
        if (!window.DirectoryTools.matchesSearch(searchable, state.search, c ? [c.mobilePhone,c.homePhone,c.workPhone] : [])) continue;
        rows.push({record: r, contact: c});
      }
    }
    rows.sort((a, b) => {
      return displayName(a.record).localeCompare(displayName(b.record)) || text(a.record.residentId).localeCompare(text(b.record.residentId));
    });
    return rows;
  }
  function validEmail(value) {
    return window.AdmissionContactWorkflows.validEmail(value);
  }
  function uniqueEmails(rows) {
    const addresses = [], seen = new Set();
    for (const row of rows || visibleRows()) {
      const address = text(row.contact && row.contact.email).trim();
      if (!validEmail(address)) continue;
      const key = address.toLowerCase();
      if (seen.has(key)) continue;
      seen.add(key); addresses.push(address);
    }
    return addresses;
  }
  const emailKey = address => text(address).trim().toLowerCase();
  function pruneEmailSelection(rows) {
    if(state.view!=='contacts')return;
    const available=new Set(uniqueEmails(rows).map(emailKey));
    for(const key of state.selectedEmails)if(!available.has(key))state.selectedEmails.delete(key);
  }
  function selectedEmailAddresses(rows) {
    return uniqueEmails(rows).filter(address=>state.selectedEmails.has(emailKey(address)));
  }
  function refreshEmailSelection(rows) {
    if(state.view!=='contacts')return;
    rows=rows||visibleRows();pruneEmailSelection(rows);
    const addresses=uniqueEmails(rows),selected=selectedEmailAddresses(rows),all=addresses.length>0&&selected.length===addresses.length;
    const copySelected=document.getElementById('copy-selected-emails');
    if(copySelected){copySelected.firstChild.textContent='Copy selected emails ('+selected.length+')';copySelected.disabled=state.busy||!selected.length;}
    const copyAll=document.getElementById('copy-emails');if(copyAll)copyAll.disabled=state.busy||!addresses.length;
    document.querySelectorAll('[data-email-choice]').forEach(check=>{check.checked=state.selectedEmails.has(check.getAttribute('data-email-choice'));check.disabled=state.busy;});
    document.querySelectorAll('[data-email-select-all]').forEach(check=>{check.checked=all;check.indeterminate=selected.length>0&&!all;check.disabled=state.busy||!addresses.length;});
  }
  function setEmailSelected(address, selected) {
    if(state.view!=='contacts'||state.busy)return false;
    const rows=visibleRows(),key=emailKey(address);pruneEmailSelection(rows);
    if(!uniqueEmails(rows).some(value=>emailKey(value)===key))return false;
    if(selected)state.selectedEmails.add(key);else state.selectedEmails.delete(key);
    refreshEmailSelection(rows);return true;
  }
  function setAllEmailsSelected(selected) {
    if(state.view!=='contacts'||state.busy)return false;
    const rows=visibleRows();pruneEmailSelection(rows);state.selectedEmails=new Set(selected?uniqueEmails(rows).map(emailKey):[]);refreshEmailSelection(rows);return true;
  }
  function emailSelectAll(id, label) {
    const wrap=node('label',{class:id==='select-all-emails-mobile'?'email-select-all-mobile':'email-select-all'}),check=node('input',{id,type:'checkbox','data-email-select-all':'','aria-label':'Select all email addresses in this filtered list',disabled:state.busy});
    check.addEventListener('change',()=>setAllEmailsSelected(check.checked));append(wrap,check,node('span',{},label));return wrap;
  }
  function emailCopyFallback(addresses) {
    const existing = document.getElementById('email-copy-dialog'); if (existing) existing.close();
    const d = node('dialog', {id: 'email-copy-dialog', class: 'email-copy-dialog', 'aria-labelledby': 'email-copy-title'});
    append(d, node('p', {class: 'eyebrow'}, 'Email addresses from the current list'), node('h2', {id: 'email-copy-title'}, 'Copy ' + addresses.length + ' unique email address' + (addresses.length === 1 ? '' : 'es')),
      node('p', {}, 'This browser could not copy automatically. Select the addresses below, then use your usual Copy command. They are separated by semicolons.'),
      node('p', {class: 'muted'}, 'This list removes duplicate addresses only. The communication spreadsheet keeps every resident and contact together. Check your organization’s sharing process before using the list.'));
    const label = node('label', {class: 'field'}); append(label, node('span', {}, 'Email addresses'));
    const area = node('textarea', {id: 'email-copy-list', readonly: 'readonly', rows: Math.min(8, Math.max(3, addresses.length)), spellcheck: 'false'}); area.value = addresses.join('; '); append(label, area); append(d, label);
    const actions = node('div', {class: 'dialog-actions'}); append(actions, button('Select addresses', {id: 'select-email-copy', class: 'btn secondary'}, () => {area.focus(); area.select();}), button('Close', {id: 'close-email-copy', class: 'btn primary'}, () => d.close())); append(d, actions);
    d.addEventListener('close', () => d.remove()); document.body.appendChild(d); d.showModal(); area.focus(); area.select();
  }
  async function copyEmails(scope) {
    if (state.view !== 'contacts' || state.busy) return;
    const rows=visibleRows();pruneEmailSelection(rows);
    const addresses = scope==='selected'?selectedEmailAddresses(rows):uniqueEmails(rows);
    if (!addresses.length) {setNotice(scope==='selected'?'Select at least one email address to copy':'No email addresses to copy', 'warning'); return;}
    if(scope!=='selected'){state.selectedEmails=new Set(addresses.map(emailKey));refreshEmailSelection(rows);}
    try {
      if (!navigator.clipboard || typeof navigator.clipboard.writeText !== 'function') throw new Error('Clipboard unavailable');
      await navigator.clipboard.writeText(addresses.join('; '));
      setNotice('Copied · ' + addresses.length + ' email' + (addresses.length === 1 ? '' : 's'), 'success');
    } catch (_) {emailCopyFallback(addresses);}
  }
  function download(name, content, type) {
    const url = URL.createObjectURL(new Blob([content], {type}));
    const a = node('a', {href: url, download: name}); document.body.appendChild(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 30000);
  }
  function setNotice(message, type) {state.notice = message; state.noticeType = type || 'info'; renderStatus();}

  function renderStatus() {
    const box = document.getElementById('status'); if (!box) return;
    box.className = 'notice ' + state.noticeType;
    box.hidden = !state.notice;
    box.textContent = state.notice;
    if(censusRun&&!censusRun.stopped)append(box,button('Stop lookup',{id:'stop-census',class:'text-button'},stopCensus));
  }
  const MAX_DATA_BYTES = 30 * 1024 * 1024;
  function sessionValue(records, warnings, sample, buildingName, reportFacilityKey) {
    return {records, warnings, sample, buildingName, reportFacilityKey};
  }
  function validateBounded(value) {
    try {window.AdmissionSecurity.validateTree(value);}
    catch (error) {throw Error(error.message.replace(/working copy/gi, 'loaded list'));}
  }
  function validateSession(value) {
    validateBounded(value);
    if (!value || typeof value !== 'object' || Array.isArray(value) || !Array.isArray(value.records) || value.records.length > 50000) throw Error('The loaded list contains invalid or excess resident records.');
    const cleanString = (v, max = 3000) => {if (typeof v !== 'string' || v.length > max) throw Error('The loaded list contains an invalid text field.');};
    const keys = new Set();
    for (const record of value.records) {
      if (!record || typeof record !== 'object' || Array.isArray(record)) throw Error('The loaded list contains an invalid resident.');
      RECORD_FIELDS.forEach(f => cleanString(record[f]));
      if (!Array.isArray(record.contacts) || record.contacts.length > 100) throw Error('The loaded list contains invalid contact information.');
      for (const contact of record.contacts) {
        if (!contact || typeof contact !== 'object' || Array.isArray(contact) || typeof contact.responsibleParty !== 'boolean') throw Error('The loaded list contains an invalid contact.');
        CONTACT_FIELDS.forEach(f => cleanString(contact[f] === undefined ? '' : contact[f]));
      }
      if (!Array.isArray(record.sourcePages) || record.sourcePages.length > 2000 || !record.sourcePages.every(p => Number.isInteger(p) && p > 0)) throw Error('The loaded list contains invalid source pages.');
      if (!Array.isArray(record.warnings) || record.warnings.length > 1000) throw Error('The loaded list contains invalid import notes.');
      record.warnings.forEach(w => cleanString(w));cleanString(record.sourceFile, 500);
      const key = recordKey(record);if (keys.has(key)) throw Error('The loaded list contains duplicate resident identities.');keys.add(key);
      if (record.countyConfirmation !== undefined) {
        const confirmation = record.countyConfirmation;
        if (!confirmation || typeof confirmation.fips !== 'string' || !/^\d{5}$/.test(confirmation.fips) || typeof confirmation.address !== 'string' || confirmation.address.length > 3000 || !countyInfo(record).confirmed) throw Error('The county confirmation does not match this previous address.');
      }
      if (record.censusMatch !== undefined) {
        const match = record.censusMatch;
        if (!match || typeof match.fips !== 'string' || !/^\d{5}$/.test(match.fips) || typeof match.address !== 'string' || match.address.length > 3000 || window.AdmissionCounty.normalizeAddress(match.address) !== window.AdmissionCounty.normalizeAddress(record.previousAddress)) throw Error('The Census result does not match this previous address.');
        const withoutManual = {...record};delete withoutManual.countyConfirmation;
        if (countyInfo(withoutManual).basis !== 'Census address match') throw Error('The Census county is not a valid match for this previous address.');
      }
      if (record.censusStatus !== undefined && (!record.censusStatus || record.censusStatus.status !== 'no-match' || record.censusStatus.address !== window.AdmissionCounty.normalizeAddress(record.previousAddress))) throw Error('The Census status does not match this previous address.');
    }
    if (!Array.isArray(value.warnings) || value.warnings.length > 1000) throw Error('The loaded list contains more than 1,000 import notes.');
    value.warnings.forEach(w => cleanString(w));cleanString(value.buildingName, 120);cleanString(value.reportFacilityKey);
    const payload = JSON.stringify({...value, checkedAt:'2000-01-01T00:00:00.000Z'}, null, 2);
    if (new TextEncoder().encode(payload).byteLength > MAX_DATA_BYTES) throw Error('The loaded list exceeds the 30 MB limit. Choose fewer reports.');
    return value;
  }
  function confirmBuilding(plan) {
    if(plan.kind==='none')return Promise.resolve(window.AdmissionBuilding.decideImport(plan,'add'));
    return new Promise(resolve=>{
      const d=node('dialog',{class:'fms-category-dialog','aria-label':'Confirm report facility'});
      const actions=node('div',{class:'actions'});let field,error,finished=false;
      const finish=decision=>{
        const result=window.AdmissionBuilding.decideImport(plan,decision,field&&field.value);
        if(result.error){error.textContent=result.error;field.focus();return;}
        if(finished)return;finished=true;d.close();d.remove();resolve(result);
      };
      if(plan.kind==='name'){
        const description=plan.reportName?'The report says '+plan.reportName+'.':plan.unknown.filter(name=>name!=='No facility name').length>1?'The selected reports name more than one building. You can enter a name for this list.':'No facility name was found in the report. You can enter a building name here.';
        append(d,node('h2',{},'Name this building?'),node('p',{},description));
        const label=node('label',{class:'fms-name-building'},'Building name');
        field=node('input',{type:'text','data-building-name':'',maxlength:'120',required:'',value:plan.reportName,autocomplete:'off',spellcheck:'false',autocapitalize:'off'});
        error=node('p',{'data-building-name-error':'',role:'alert'});append(label,field);append(d,label,error);
        append(actions,button('Cancel import',{class:'btn ghost','data-facility-cancel':''},()=>finish('cancel')),button('No',{class:'btn ghost','data-facility-confirm':''},()=>finish('no')),button('Yes',{class:'btn','data-facility-name':''},()=>finish('yes')));
        field.addEventListener('keydown',event=>{if(event.key==='Enter'){event.preventDefault();finish('yes');}});
      }else{
        append(d,node('p',{},'This report says '+plan.unknown.join('; ')+'. Add it to '+plan.label+'?'));
        append(actions,button('Cancel',{class:'btn ghost','data-facility-cancel':''},()=>finish('cancel')),button('Add',{class:'btn','data-facility-confirm':''},()=>finish('add')));
      }
      append(d,actions);d.addEventListener('cancel',event=>{event.preventDefault();finish('cancel');});document.body.appendChild(d);d.showModal();
    });
  }

  async function importFiles(fileList, options) {
    if (state.busy) return;
    const files = Array.from(fileList || []);if (!files.length) return;
    if (files.length > 100) {setNotice('Choose at most 100 PDFs in one import. Loaded records are unchanged.', 'error');return;}
    const sample = !!(options && options.sample), incoming = [], warnings = [];
    let incomingBytes = 0;
    state.busy = true;render();setNotice('Reading reports…');
    try {
      for (let i = 0; i < files.length; i++) {
        const file = files[i];
        if (!/\.pdf$/i.test(file.name)) throw Error('Choose Admission Record PDF files. JSON files cannot be opened.');
        if (file.size > 60 * 1024 * 1024) throw Error('A selected PDF is larger than 60 MB. Export a smaller report.');
        setNotice('Reading · Report ' + (i + 1) + '/' + files.length);
        let parsed;
        try {
          parsed = await window.AdmissionIO.readPdf(file, progress => {
            const current = typeof progress === 'number' ? progress : progress && (progress.page || progress.current);
            if (current) setNotice('Reading · Report ' + (i + 1) + '/' + files.length + ' · Page ' + current);
          });
        } catch (error) {throw Error(error && ['ADMISSION_PDF_LIMIT','ADMISSION_PARSE_INCOMPLETE'].includes(error.code) ? error.message : 'A selected PDF could not be read. Check that it is a searchable PCC Admission Record PDF and is not password protected.');}
        window.AdmissionParser.assertComplete(parsed);
        if (!parsed || !Array.isArray(parsed.records) || !parsed.records.length) throw Error('A selected PDF contained no supported admission records. Image-only scans need a searchable PDF.');
        if (incoming.length + parsed.records.length > 50000) throw Error('This import contains more than 50,000 incoming resident records. Import fewer reports at a time.');
        validateBounded(parsed);
        incomingBytes += new TextEncoder().encode(JSON.stringify({records:parsed.records,warnings:parsed.warnings || []})).byteLength;
        if (incomingBytes > MAX_DATA_BYTES) throw Error('This import contains over 30 MB of decoded records and notes. Import fewer reports at a time.');
        parsed.records.forEach(record => {
          const next = {};RECORD_FIELDS.forEach(f => {next[f] = text(record[f]);});
          next.contacts = clone(record.contacts || []);next.warnings = (record.warnings || []).map(text);next.sourcePages = (record.sourcePages || []).slice();next.sourceFile = file.name;next.key = recordKey(next);incoming.push(next);
        });
        (parsed.warnings || []).forEach(w => warnings.push(text(w)));
      }
      // One batch is one fresh list. Repeated identities use the last selected
      // report in that batch; no existing record or edit is merged into it.
      const nextRecords = [...new Map(incoming.map(record => [recordKey(record), record])).values()], nextWarnings = [...new Set(warnings)];
      validateSession(sessionValue(nextRecords,nextWarnings,sample,'',''));
      let buildingChoice = {accepted:true,buildingName:state.buildingName,reportFacilityKey:state.reportFacilityKey}, asked = buildingAsked;
      if (sample) buildingChoice = {accepted:true,buildingName:'Lodestone Commons',reportFacilityKey:window.AdmissionBuilding.facilityKey(nextRecords[0].campus)};
      else if (!buildingAsked) {
        const facilities = [...new Set(nextRecords.map(record => record.campus.trim()).filter(Boolean))];
        const detected=window.AdmissionBuilding.planImport('', '', facilities);
        const plan={...detected,kind:'name',unknown:detected.unknown.length?detected.unknown:['No facility name']};
        buildingChoice = await confirmBuilding(plan);
        if (!buildingChoice.accepted) {setNotice('Import cancelled');return;}
        if (plan.unknown.length !== 1 || plan.unknown[0] === 'No facility name') buildingChoice.reportFacilityKey = '';
        asked = true;
      }
      validateSession(sessionValue(nextRecords,nextWarnings,sample,buildingChoice.buildingName,buildingChoice.reportFacilityKey));
      state.undo = snapshot();state.records = nextRecords;state.warnings = nextWarnings;state.sample = sample;
      state.buildingName = buildingChoice.buildingName;state.reportFacilityKey = buildingChoice.reportFacilityKey;buildingAsked = asked;
      state.search = '';state.contactFilter = 'all';state.gapFilter = 'all';resetCountyFilters();state.selectedEmails.clear();setNotice(nextWarnings.length ? 'Report imported. Review the import notes below.' : '');
    } catch (error) {setNotice('Import could not be completed. ' + error.message + ' Loaded records are unchanged.', 'error');}
    finally {state.busy = false;render();}
  }
  function countyFilters() {
    const choices=node('details',{id:'county-choices',class:'column-options county-choices'}),summary=node('summary',{id:'county-choice-summary'},'Counties: '+(selectedCountyNames(true)||'All'));
    const popover=node('div',{class:'column-popover county-popover'}),list=node('div',{class:'county-checklist'});
    const assignedLabel=node('label',{class:'check-label county-assigned-option'}),assigned=node('input',{id:'county-assigned-only',type:'checkbox',checked:state.countyConfirmedOnly,disabled:state.busy});
    assigned.addEventListener('change',()=>{state.countyConfirmedOnly=assigned.checked;renderTable();});
    append(assignedLabel,assigned,node('span',{},'Only assigned counties'));
    append(popover,list,assignedLabel);append(choices,summary,popover);return choices;
  }
  function refreshCountyFilters() {
    const choices=document.getElementById('county-choices');if(!choices)return;
    const summary=document.getElementById('county-choice-summary'),list=choices.querySelector('.county-checklist'),counties=countyChoices();
    const missing=state.records.filter(record=>!countyInfo(record).assigned).length;
    if(missing||state.countySelections.has(NO_COUNTY))counties.push({fips:NO_COUNTY,name:'County not assigned',count:missing});
    const signature=counties.map(c=>c.fips).join(',');
    summary.textContent='Counties: '+(selectedCountyNames(true)||'All');
    if(list.dataset.counties!==signature){
      list.dataset.counties=signature;list.replaceChildren();
      for(const county of counties){
        const label=node('label',{class:'check-label'}),check=node('input',{type:'checkbox','data-county-fips':county.fips,checked:state.countySelections.has(county.fips),disabled:state.busy});
        check.addEventListener('change',()=>{if(check.checked)state.countySelections.add(county.fips);else state.countySelections.delete(county.fips);renderTable();});
        append(label,check,node('span',{class:'county-choice-name'},county.fips===NO_COUNTY?'County not assigned':countyLabel(county)),node('span',{class:'county-choice-count'},county.count));append(list,label);
      }
      if(!counties.length)append(list,node('p',{class:'muted'},'No counties match this setting.'));
    }
    for(const county of counties){
      const check=list.querySelector('[data-county-fips="'+county.fips+'"]');
      if(check){check.checked=state.countySelections.has(county.fips);check.disabled=state.busy;check.closest('label').querySelector('.county-choice-count').textContent=county.count;}
    }
    const assigned=document.getElementById('county-assigned-only');assigned.checked=state.countyConfirmedOnly;assigned.disabled=state.busy;
  }
  function chooseCounty(record, fips, previousAddress) {
    if(state.busy||!state.records.includes(record)||typeof previousAddress!=='string'||record.previousAddress!==previousAddress||!unresolvedCounty(record))return false;
    const info=countyInfo(record),candidate=info.candidates.find(c=>c.fips===fips&&c.eligible&&(!info.state||c.state===info.state));
    if(!candidate){setNotice('Choose an available county from this address’s suggestions.','warning');return false;}
    const next=clone(record);next.countyConfirmation={fips:candidate.fips,address:previousAddress};delete next.censusMatch;delete next.censusStatus;
    const records=state.records.map(r=>r===record?next:r);
    try{validateSession(sessionValue(records,state.warnings,state.sample,state.buildingName,state.reportFacilityKey));}
    catch(error){setNotice(error.message+' The county choice was not applied.','error');return false;}
    state.undo=snapshot();state.records=records;pruneCountySelections();setNotice('County chosen in this tab','success');render();return true;
  }
  function undoLastChange() {
    if(state.busy||!state.undo)return;
    const undo=state.undo;state.undo=null;restore(undo);pruneCountySelections();setNotice('Change undone','success');render();
  }
  let securityPrintCleanup=null;
  function securityPrint(prepareOnly) {
    if(securityPrintCleanup)securityPrintCleanup();
    const info=window.AdmissionSecurityInfo.report(APP_VERSION),section=node('section',{id:'security-it-print','aria-label':'Resident Directory security information for IT'});
    append(section,node('h1',{},'Resident Directory: security'),node('p',{class:'security-print-meta'},info.versionLine+' · '+info.reviewLine+' · '+info.printLine+' · lodestoneclinicalsystems.com'));
    info.rows.forEach(row=>append(section,append(node('section'),node('h2',{},row.question),append(node('p'),node('strong',{},row.answer)),node('p',{},row.detail))));
    const cleanup=()=>{document.body.classList.remove('printing-security');section.remove();window.removeEventListener('afterprint',cleanup);if(securityPrintCleanup===cleanup)securityPrintCleanup=null;};
    securityPrintCleanup=cleanup;document.body.appendChild(section);document.body.classList.add('printing-security');window.addEventListener('afterprint',cleanup,{once:true});
    if(prepareOnly===true)return;
    try{window.print();}catch(_){cleanup();setNotice('Could not open print. Your records are unchanged.','error');}
  }

  let hoverSequence = 0;
  function closeHovers(except) {
    document.querySelectorAll('[data-tooltip-open="true"]').forEach(el => {if (!except || !el.contains(except)) el.removeAttribute('data-tooltip-open');});
  }
  function hover(el, message) {
    const tip = node('span', {id:'directory-tip-'+(++hoverSequence),class:'help-tooltip',role:'tooltip'}, message);
    el.classList.add('help-hover'); el.setAttribute('aria-describedby',tip.id);
    if (!['BUTTON','A','SUMMARY','INPUT','SELECT'].includes(el.tagName)) el.tabIndex=0;
    append(el,tip);
    const show=()=>{
      closeHovers(el);el.setAttribute('data-tooltip-open','true');
      if(innerWidth>600){const rect=el.getBoundingClientRect(),width=Math.min(340,innerWidth-24),exportItem=el.hasAttribute('data-export-kind');tip.style.width=width+'px';tip.style.left=Math.max(12,Math.min(exportItem?rect.left-width-12:rect.left,innerWidth-width-12))+'px';tip.style.top=Math.max(12,Math.min(exportItem?rect.top:rect.bottom+8,innerHeight-tip.getBoundingClientRect().height-12))+'px';}
      else {tip.style.width='';tip.style.left='';tip.style.top='';}
    };
    el.addEventListener('mouseenter',show);el.addEventListener('mouseleave',()=>{if(document.activeElement!==el)el.removeAttribute('data-tooltip-open');});
    el.addEventListener('focus',show);el.addEventListener('blur',()=>el.removeAttribute('data-tooltip-open'));
    el.addEventListener('pointerdown',e=>{if(e.pointerType==='touch'&&!['BUTTON','A','SUMMARY'].includes(el.tagName)){if(el.hasAttribute('data-tooltip-open'))el.removeAttribute('data-tooltip-open');else show();}});
    return el;
  }
  document.addEventListener('pointerdown',e=>{closeHovers(e.target);for(const id of ['county-choices']){const choices=document.getElementById(id);if(choices&&choices.open&&!choices.contains(e.target))choices.open=false;}});
  document.addEventListener('keydown',e=>{if(e.key==='Escape'){closeHovers();for(const id of ['county-choices']){const choices=document.getElementById(id);if(choices&&choices.open){choices.open=false;choices.querySelector('summary').focus();closeHovers();}}}});
  matchMedia('(max-width: 760px)').addEventListener('change',e=>{document.querySelectorAll('.mobile-options').forEach(el=>{el.open=!e.matches;});closeHovers();});
  function revealLicenses() {
    if(!state.licensesOpen||state.page!=='about')return;
    const panel=document.getElementById('fms-license-notices');if(!panel)return;panel.open=true;
    const scroll=()=>{if(state.licensesOpen&&state.page==='about'&&panel.isConnected!==false&&typeof panel.scrollIntoView==='function')panel.scrollIntoView({block:'start'});};scroll();
    if(document.fonts&&document.fonts.ready)document.fonts.ready.then(scroll);
  }
  function navigateTo(route, options) {
    const opts=options||{},wasInfo=!!state.page,raw=String(route||'').replace(/^#/,''),aliases={'help-privacy':'security',licenses:'about',roster:'contacts','resident-roster':'contacts'},target=aliases[raw]||raw;
    const infoPage=['report-instructions','resources','security','about'].includes(target)?target:'';
    if(securityPrintCleanup)securityPrintCleanup();
    state.licensesOpen=raw==='licenses';
    if(infoPage)state.page=infoPage;
    else {const next=target==='contacts'?'contacts':target==='counties'?'counties':state.view;if(next!==state.view||opts.mainClick&&!wasInfo)state.search='';state.view=next;state.page='';}
    if(window.location&&window.history){const hash='#'+(state.licensesOpen?'licenses':infoPage||state.view);if(window.location.hash!==hash&&(opts.fromHash?!!aliases[raw]:true))window.history[opts.fromHash||opts.replace?'replaceState':'pushState'](null,'',hash);}
    render();
    if(opts.focus&&state.page){const title=document.querySelector(state.licensesOpen?'#fms-license-notices>summary':'.info-page-main .fms-page>h2,.info-page-main .security-page-head>h2');if(title)title.focus({preventScroll:true});if(!state.licensesOpen&&typeof window.scrollTo==='function')window.scrollTo(0,0);}
  }
  function viewTabs() {
    const nav=node('nav',{class:'view-tabs','aria-label':'Choose a list'});
    [['contacts','Contacts'],['counties','Counties']].forEach(([view,title])=>{const active=!state.page&&state.view===view;append(nav,button(title,{id:'view-'+view,class:active?'active':'','aria-current':active?'page':'false'},()=>navigateTo(view,{mainClick:true})));});return nav;
  }
  function renderEmpty() {
    const section=node('section',{class:'empty-state','aria-labelledby':'empty-title'}),card=node('section',{class:'import-card'});
    append(card,hover(node('h2',{id:'empty-title'},'Start with your Admission Record PDF'),'Searchable PCC reports · Review before use · No report uploads'),button('Try fictional sample',{id:'try-sample',class:'btn secondary',disabled:state.busy},loadSample));
    const note=node('section',{class:'start-note'}),cards=node('div',{class:'purpose-grid'});append(note,node('p',{class:'eyebrow'},'A simpler starting point'));
    [['Contacts','Names, relationships, emails and phone numbers kept with the right person.'],['Counties','Resident totals by previous-address county.'],['Your spreadsheet','Download workbook: Summary, Residents, Contacts, Contact gaps.']].forEach(([title,body],i)=>{const item=node('article',{class:'purpose-card'});append(item,node('span',{class:'step-number'},'0'+(i+1)),node('h3',{},title),node('p',{},body));append(cards,item);});
    append(note,cards);append(section,card,note);return section;
  }

  function workbookModel(options) {
    return window.AdmissionWorkbook.buildModel(state.records,{building:state.sample?'Lodestone Commons':state.buildingName||'Your building',sample:state.sample,generatedAt:new Date(),...(options||{})});
  }
  function confirmExport() {
    if(state.busy||!state.records.length||document.getElementById('export-dialog'))return;
    const model=workbookModel(),d=node('dialog',{id:'export-dialog',class:'summary-dialog','aria-labelledby':'export-title'}),summary=node('dl',{class:'export-summary'});
    const add=(label,value)=>append(summary,append(node('div'),node('dt',{},label),node('dd',{},value)));
    append(d,node('h2',{id:'export-title'},'Download workbook?'));add('Residents',model.residentCount);add('Contacts',model.contactCount);add('Sheets','Summary, Residents, Contacts, Contact gaps');append(d,summary);
    const actions=node('div',{class:'dialog-actions'});let finished=false;
    append(actions,button('Cancel',{id:'cancel-export',class:'btn secondary'},()=>d.close()),button('Download',{id:'download-workbook-confirm',class:'btn primary'},()=>{
      if(finished||state.busy)return;
      try{const content=window.AdmissionWorkbook.write(model);download(model.filename,content,'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');finished=true;d.close();setNotice('Workbook downloaded');}
      catch(error){setNotice('Workbook could not be downloaded','error');}
    }));
    append(d,actions);d.addEventListener('close',()=>d.remove());document.body.appendChild(d);d.showModal();
  }
  function countyResidents(key = state.countyResidentsKey) {
    if(key!==NO_COUNTY&&key!==NO_PREVIOUS_ADDRESS&&!countyByFips.has(key))return [];
    return state.records.filter(record=>{const info=countyInfo(record);return key===NO_COUNTY||key===NO_PREVIOUS_ADDRESS
      ?!info.assigned&&window.AdmissionWorkbook.hasPreviousAddress(record)===(key===NO_COUNTY):info.assigned&&info.countyFips===key;})
      .sort((a,b)=>displayName(a).localeCompare(displayName(b))||text(a.residentId).localeCompare(text(b.residentId)));
  }
  function focusCountySummaryLink(key) {
    const link=document.querySelector('#county-summary a[data-county-key="'+key+'"]');
    if(link)link.focus({preventScroll:true});
  }
  function clearCountyResidents() {
    const key=state.countyResidentsKey;state.countyResidentsKey='';render();
    if(state.view==='counties'&&!state.page)focusCountySummaryLink(key);
    return true;
  }
  function showCountyResidents(key) {
    if(key!==NO_COUNTY&&key!==NO_PREVIOUS_ADDRESS&&!countyByFips.has(key))return false;
    state.countyResidentsKey=state.countyResidentsKey===key?'':key;
    if(state.view!=='counties'||state.page)navigateTo('counties');else render();
    focusCountySummaryLink(key);
    const selected=state.countyResidentsKey;
    if(selected&&typeof requestAnimationFrame==='function')requestAnimationFrame(()=>{
      if(state.countyResidentsKey!==selected||state.view!=='counties'||state.page)return;
      const panel=document.getElementById('county-residents');
      if(panel&&typeof panel.scrollIntoView==='function')panel.scrollIntoView({block:'nearest'});
    });
    return true;
  }
  function renderCountyResidents() {
    const key=state.countyResidentsKey,rows=countyResidents(key),label=key===NO_COUNTY?'County not assigned':key===NO_PREVIOUS_ADDRESS?'No previous address':countyLabel(countyByFips.get(key));
    const section=node('section',{id:'county-residents',class:'county-summary county-residents','aria-labelledby':'county-residents-title'}),head=node('div',{class:'county-summary-head'});
    const clear=node('a',{href:'#counties',class:'county-residents-clear','data-county-residents-clear':''},'Clear');clear.addEventListener('click',event=>{event.preventDefault();clearCountyResidents();});
    append(head,node('h2',{id:'county-residents-title'},label),node('span',{class:'county-summary-total'},rows.length+' '+(rows.length===1?'resident':'residents')),clear);append(section,head);
    const box=node('div',{class:'table-container county-residents-table-container'}),table=node('table',{class:'county-residents-table','data-view':'county-residents'}),header=node('tr');
    ['Resident','Resident ID','Previous address'].forEach(title=>append(header,node('th',{scope:'col'},title)));append(table,append(node('thead'),header));const body=node('tbody');
    rows.forEach(record=>{
      const row=node('tr',{'data-county-resident-key':record.key}),resident=node('td',{class:'resident-cell','data-column':'resident'}),id=node('td',{'data-column':'residentId'}),address=node('td',{'data-column':'previousAddress'});
      append(resident,node('strong',{},displayName(record)));const room=text(record.room).trim();if(room&&!/^[-–—]+$/.test(room))append(resident,node('span',{class:'resident-room'},room));
      const residentId=text(record.residentId);if(residentId)id.textContent=residentId;else appendMissing(id,'Resident ID');
      const previous=node('span',{class:'county-resident-address'});if(key===NO_PREVIOUS_ADDRESS)appendMissing(previous,'Previous address');else previous.textContent=record.previousAddress||'Previous address not recorded';append(address,previous);
      if(key===NO_COUNTY)appendCountyChoice(address,record,countyInfo(record));
      append(row,resident,id,address);append(body,row);
    });
    append(table,body);append(box,table);append(section,box);return section;
  }
  function renderCounties() {
    const model=window.AdmissionWorkbook.countySummary(state.records),section=node('section',{id:'county-summary',class:'county-summary','aria-labelledby':'county-summary-title'}),head=node('div',{class:'county-summary-head'});
    append(head,hover(node('h2',{id:'county-summary-title'},'By county'),"County of each resident's previous address"),node('span',{class:'county-summary-total'},model.total+' '+(model.total===1?'resident':'residents')));append(section,head);
    const table=node('table',{class:'county-summary-table'}),header=node('tr');
    ['County','','Residents','% of residents'].forEach((label,index)=>append(header,node('th',{scope:'col',class:['county-summary-name','county-summary-bar','county-summary-count','county-summary-percent'][index],...(index===1?{'aria-hidden':'true'}:{})},label)));
    append(table,append(node('thead'),header));const body=node('tbody'),largest=Math.max(1,...model.rows.filter(row=>!row.unassigned).map(row=>row.count));
    for(const row of model.rows){
      const tr=node('tr',{'data-county-key':row.key,class:row.unassigned?'county-summary-unassigned':''}),name=node('td'),link=hover(node('a',{href:'#counties','data-county-key':row.key,'aria-controls':'county-residents','aria-expanded':String(state.countyResidentsKey===row.key)},row.label),'Show these residents');
      link.addEventListener('click',event=>{event.preventDefault();showCountyResidents(row.key);});append(name,link);
      const bar=node('td',{class:'county-summary-bar','aria-hidden':'true'});if(!row.unassigned)append(bar,node('span',{class:'county-summary-bar-fill',style:'width:'+row.count/largest*100+'%'}));
      append(tr,name,bar,node('td',{class:'county-summary-count'},row.count),node('td',{class:'county-summary-percent'},row.percent+'%'));append(body,tr);
    }
    append(table,body);append(section,table);const view=node('div',{class:'county-view'});append(view,section);if(state.countyResidentsKey)append(view,renderCountyResidents());return view;
  }
  function appendCountyChoice(container,r,info) {
    if(info.status==='split')append(container,node('small',{class:'county-choice-reason'},'This ZIP covers more than one county.'));
    if(info.reviewReason)append(container,node('small',{class:'county-choice-reason'},info.reviewReason));
    if(info.candidateSource==='city')append(container,node('small',{class:'county-choice-reason'},'Suggested from city and state. Confirm the county.'));
    if(info.nonStreet)append(container,node('small',{class:'county-choice-reason'},'Census needs a street address. Choose a suggested county.'));
    if(r.censusStatus&&r.censusStatus.status==='no-match'&&window.AdmissionCounty.normalizeAddress(r.censusStatus.address)===window.AdmissionCounty.normalizeAddress(r.previousAddress))append(container,node('small',{class:'county-census-status'},'No Census match'));
    const address=r.previousAddress,candidates=info.candidates.slice().sort((a,b)=>info.candidateSource==='zip'?Number(b.res_ratio)-Number(a.res_ratio):countyLabel(a).localeCompare(countyLabel(b))),available=candidates.some(c=>c.eligible&&(!info.state||c.state===info.state));
    const choose=node('select',{'data-county-choice-key':r.key,'aria-label':'Choose county manually for '+displayName(r),class:'county-inline-choice',disabled:state.busy||!available});
    append(choose,node('option',{value:''},available?'Choose county manually':'No county available'));
    candidates.forEach(candidate=>{
      const percent=Number.isFinite(candidate.share)?candidate.share>0&&candidate.share<0.01?'<0.01':candidate.share<100&&candidate.share>99.99?'>99.99':new Intl.NumberFormat('en-US',{maximumFractionDigits:2}).format(candidate.share):'';
      append(choose,node('option',{value:candidate.fips,disabled:!candidate.eligible||!!info.state&&candidate.state!==info.state},countyLabel(candidate)+(percent?' · '+percent+'%':'')));
    });
    choose.addEventListener('change',()=>{if(!chooseCounty(r,choose.value,address))choose.value='';});append(container,choose);
  }
  function unresolvedCounty(record) {
    const info=countyInfo(record);return !info.assigned&&!info.confirmed&&info.basis!=='Census address match';
  }
  function censusAvailable() {
    return !!window.AdmissionCensus && window.AdmissionCensus.available !== false;
  }
  function censusQueue(rows) {
    const records=[...new Map((rows||visibleRows()).map(row=>[row.record.key,row.record])).values()].filter(unresolvedCounty);
    const client=window.AdmissionCensus;
    return records.map(record=>{
      const original=client&&typeof client.prepareAddress==='function'?client.prepareAddress(record.previousAddress):'';
      const cleaned=!original&&client&&typeof client.prepareRetryAddress==='function'?client.prepareRetryAddress(record.previousAddress):'';
      return {record,key:record.key,previousAddress:record.previousAddress,address:original||cleaned,requiresConfirmation:!original&&!!cleaned};
    }).filter(item=>item.address);
  }
  function startCensus() {
    if(state.busy||censusRetryDialog||!censusAvailable())return;
    const captured=censusQueue(),normal=captured.filter(item=>!item.requiresConfirmation),pending=captured.filter(item=>item.requiresConfirmation);
    if(normal.length)runCensus(normal,{pending});else if(pending.length)confirmCensusRetry(pending);
  }
  function confirmCensusRetry(items) {
    if(state.busy||censusRetryDialog||!censusAvailable())return;
    const client=window.AdmissionCensus,seen=new Set(),pending=[];
    for(const item of items){
      const record=state.records.find(record=>record.key===item.key&&record.previousAddress===item.previousAddress);
      if(!record||seen.has(record.key)||!unresolvedCounty(record)||typeof client.prepareRetryAddress!=='function'||client.prepareRetryAddress(record.previousAddress)!==item.address||client.prepareAddress(item.address)!==item.address)continue;
      seen.add(record.key);pending.push({...item,record});
    }
    if(!pending.length)return;
    const d=node('dialog',{id:'census-retry-dialog',class:'choice-dialog','aria-labelledby':'census-retry-title'}),list=node('ul',{id:'census-retry-addresses',class:'source-note'}),actions=node('div',{class:'dialog-actions'});let confirmed=false;
    append(d,node('h2',{id:'census-retry-title'},'Try cleaned-up addresses?'),node('p',{},'Apartment, unit, lot and care-of details have been removed where they can be separated safely. Only the addresses below will go to the U.S. Census Bureau. Your imported addresses will stay unchanged.'));
    pending.forEach(item=>append(list,node('li',{},item.address)));append(d,list);
    const cancel=button('Cancel',{id:'census-retry-cancel',class:'btn secondary'},()=>d.close());
    append(actions,cancel,button('Send cleaned addresses',{id:'census-retry-confirm',class:'btn primary'},()=>{
      if(confirmed||state.busy||censusRetryDialog!==d)return;
      confirmed=true;const current=pending.filter(item=>state.records.includes(item.record)&&item.record.previousAddress===item.previousAddress&&unresolvedCounty(item.record));d.close();
      if(current.length)runCensus(current,{retry:true});
    }));
    append(d,actions);d.addEventListener('close',()=>{if(censusRetryDialog===d)censusRetryDialog=null;d.remove();});censusRetryDialog=d;document.body.appendChild(d);d.showModal();cancel.focus();
  }
  async function runCensus(captured,options={}) {
    if(state.busy)return;
    const pending=options.pending?options.pending.slice():[];
    const run={controller:new AbortController(),stopped:false};censusRun=run;
    state.busy=true;render();const before=snapshot();let changed=false,failed=false,matched=0;
    try {
      for(let index=0;index<captured.length;index++){
        if(run.controller.signal.aborted)break;
        const {record,address,previousAddress}=captured[index];
        if(!state.records.includes(record)||record.previousAddress!==previousAddress||!unresolvedCounty(record))continue;
        setNotice('Looking up with Census · '+(index+1)+'/'+captured.length);
        const result=await window.AdmissionCensus.lookup(address,{candidates:countyInfo(record).candidates,signal:run.controller.signal});
        if(run.controller.signal.aborted)break;
        if(!state.records.includes(record)||record.previousAddress!==previousAddress)continue;
        if(!result||!['match','no-match','failed'].includes(result.status)||result.address&&window.AdmissionCounty.normalizeAddress(result.address)!==window.AdmissionCounty.normalizeAddress(address)){failed=true;continue;}
        if(result.status==='failed'){failed=true;continue;}
        const next=clone(record);delete next.censusMatch;delete next.censusStatus;
        if(result.status==='match'){next.censusMatch={fips:result.countyFips,address:window.AdmissionCounty.normalizeAddress(previousAddress)};matched++;}
        else {
          next.censusStatus={status:'no-match',address:window.AdmissionCounty.normalizeAddress(previousAddress)};
          if(!options.retry&&typeof window.AdmissionCensus.prepareRetryAddress==='function'){
            const cleaned=window.AdmissionCensus.prepareRetryAddress(previousAddress);
            if(cleaned&&cleaned!==address)pending.push({key:record.key,previousAddress,address:cleaned});
          }
        }
        validateSession(sessionValue(state.records.map(r=>r===record?next:r),state.warnings,state.sample,state.buildingName,state.reportFacilityKey));
        state.records[state.records.indexOf(record)]=next;changed=true;
      }
      if(changed)state.undo=before;
      setNotice(run.stopped?'Census lookup stopped':'Census matched '+matched+' of '+captured.length+' '+(captured.length===1?'address':'addresses'),failed&&!run.stopped?'warning':'success');
    } catch(error){if(changed)state.undo=before;setNotice('Census lookup failed','error');}
    finally{if(censusRun===run)censusRun=null;state.busy=false;render();if(!options.retry&&!run.stopped&&pending.length)confirmCensusRetry(pending);}
  }
  function stopCensus() {
    if(!censusRun)return;censusRun.stopped=true;censusRun.controller.abort();setNotice('Census lookup stopped');
  }
  function renderWorkspace() {
    const section=node('section',{class:'workspace data-card','aria-label':'Extracted records'}),rowA=node('div',{class:'table-toolbar-row row-a'});
    const searchLabel=state.view==='contacts'?'Search residents or contacts':'Search residents, IDs or rooms';
    const search=node('input',{id:'search',type:'search','aria-label':searchLabel,placeholder:searchLabel,class:'search-field',autocomplete:'off',spellcheck:'false',autocapitalize:'off'});search.value=state.search;search.addEventListener('input',()=>{state.search=search.value;renderTable();});
    const actions=node('div',{class:'row-actions'});
    if(state.view==='contacts')append(actions,
      hover(button('Copy selected emails (0)',{id:'copy-selected-emails',class:'btn secondary',disabled:true},()=>copyEmails('selected')),"Copies only the checked email addresses in this list to paste into one email. Use Bcc so families don't see each other's addresses."),
      hover(button('Copy all emails',{id:'copy-emails',class:'btn secondary',disabled:state.busy},()=>copyEmails('all')),"Copies all the email addresses in this list to paste into one email. Use Bcc so families don't see each other's addresses."));
    append(rowA,search,actions);
    const rowB=node('div',{class:'table-toolbar-row row-b'}),options=node('details',{class:'mobile-options',...(innerWidth>760?{open:''}:{})}),filters=node('div',{class:'filter-controls'});append(options,node('summary',{},'Filters'));
    if(state.view==='contacts'){
      const select=node('select',{id:'contact-filter','aria-label':'Contact details'});
      [['all','All contacts'],['responsible','Responsible parties'],['missing-email','Missing email'],['missing-phone','Missing phone']].forEach(([value,label])=>append(select,node('option',{value},label)));select.value=state.contactFilter;select.addEventListener('change',()=>{state.contactFilter=select.value;renderTable();});append(filters,select);
    }
    if(state.view==='roster'){
      const select=node('select',{id:'gap-filter','aria-label':'Contact gaps','aria-describedby':'gap-filter-description'});
      [['all','All residents'],['any','Any contact gap'],['responsible','No recorded responsible party'],['phone','No phone'],['email','No email']].forEach(([value,label])=>append(select,node('option',{value},label)));
      select.value=state.gapFilter;select.addEventListener('change',()=>{state.gapFilter=select.value;renderTable();});
      const control=node('label',{class:'gap-filter-control',for:'gap-filter'});append(control,node('span',{'aria-hidden':'true'},'Contact gaps:'),select);
      append(filters,control,node('span',{id:'gap-filter-description',class:'sr-only'},'Checks every imported contact for each resident. No phone or email means none was found in the import; whether a number or mailbox works is not checked.'));
    }
    append(filters,countyFilters());if(state.view==='contacts')append(filters,emailSelectAll('select-all-emails-mobile','Select all emails'));append(options,filters);
    append(rowB,options);
    append(section,rowA,rowB,node('div',{id:'county-to-choose',class:'county-choice-heading'}),node('div',{id:'table-container',class:'table-container',tabindex:'0','aria-label':'List of extracted records'}));
    if(state.warnings.length){const details=node('details',{class:'import-notes',open:''}),ul=node('ul');state.warnings.forEach(w=>append(ul,node('li',{},w)));append(details,node('summary',{},'Import notes ('+state.warnings.length+')'),ul);append(section,details);}
    return section;
  }
  function renderTable() {
    const box=document.getElementById('table-container');if(!box)return;
    const rows=visibleRows(),keys=state.view==='contacts'?['resident','contactName','relationship','mobilePhone','homePhone','email']:['resident','residentId','room','campus'];
    const defs=keys.map(key=>columns[state.view].find(c=>c[0]===key)),labels={contactName:'Contact',mobilePhone:'Mobile phone',homePhone:'Home phone',email:'Email'};
    refreshEmailSelection(rows);
    refreshCountyFilters();
    const residents=[...new Map(rows.map(row=>[row.record.key,row.record])).values()],unresolved=residents.filter(unresolvedCounty),heading=document.getElementById('county-to-choose');
    if(heading){
      heading.replaceChildren();heading.hidden=!unresolved.length;
      if(unresolved.length){
        append(heading,node('strong',{},unresolved.length+' '+(unresolved.length===1?'resident has':'residents have')+' no assigned county'));
        const queue=censusQueue(rows);
        if(queue.length&&censusAvailable()){
          const noun=queue.length===1?'address':'addresses',tip=(queue.length===1?'Sends only this address':'Sends only these addresses')+' to the U.S. Census Bureau:\n'+queue.slice(0,10).map(item=>item.address).join('\n')+(queue.length>10?'\nand '+(queue.length-10)+' more':'')+'\nNo names or IDs.';
          append(heading,hover(button('Look up '+queue.length+' '+noun+' with Census',{id:'census-lookup',class:'text-button',disabled:state.busy},startCensus),tip));
        }
      }
    }
    if(!rows.length){replace(box,node('p',{class:'no-rows'},'No rows match these filters. Try another search or filter.'));return;}
    const table=node('table',{'data-view':state.view}),head=node('thead'),header=node('tr');defs.forEach(c=>{const th=node('th',{scope:'col'});if(state.view==='contacts'&&c[0]==='email')append(th,emailSelectAll('select-all-emails','Email'));else th.textContent=labels[c[0]]||c[1];append(header,th);});append(head,header);append(table,head);const body=node('tbody'),seenResidents=new Set();
    rows.slice(0,2000).forEach(row=>{
      const r=row.record,c=row.contact,firstResidentRow=!seenResidents.has(r.key);seenResidents.add(r.key);
      const tr=node('tr',{'data-record-key':r.key});
      defs.forEach(def=>{const key=def[0],value=text(def[2](r,c||{},row)),td=node('td',{'data-column':key,'data-label':labels[key]||def[1],class:key==='resident'?'resident-cell':key==='contactName'?'contact-name':''});
        if(key==='resident'){
          append(td,value?node('strong',{},value):appendMissing(node('strong'),labels[key]||def[1]));const room=text(r.room).trim();if(state.view==='contacts'&&room&&!/^[-–—]+$/.test(room))append(td,node('span',{class:'resident-room'},room));
          const info=countyInfo(r),unresolved=unresolvedCounty(r);
          if(unresolved&&firstResidentRow){
            append(td,node('small',{class:'county-previous-address'},r.previousAddress||'Previous address not recorded'));
            appendCountyChoice(td,r,info);
          }else{
            const suffix=info.confirmed?' · chosen':info.basis==='Census address match'?' · Census':'';
            append(td,node('small',{class:'county-row-basis'},info.assigned?countyName(r)+suffix:'County not chosen'));
          }
        }
        else if(key==='contactName'){append(td,node('span',{},r.contacts.length?(value||'Name not found'):'No contacts'));if(c&&c.role)append(td,node('small',{class:'contact-role'},c.role));}
        else if(key==='email'&&value.includes('@')){
          const [local,...domain]=value.split('@'),address=node('span',{class:'email-address'});append(address,node('span',{},local+'@'),node('wbr'),node('span',{},domain.join('@')));
          if(validEmail(value.trim())){const key=emailKey(value),wrap=node('label',{class:'email-choice'}),check=node('input',{type:'checkbox','data-email-choice':key,'aria-label':'Select email '+value.trim(),checked:state.selectedEmails.has(key),disabled:state.busy});check.addEventListener('change',()=>setEmailSelected(value,check.checked));append(td,append(wrap,check,address));}else append(td,address);
        }
        else if(value)td.textContent=value;else appendMissing(td,labels[key]||def[1]);
        if(!value)td.classList.add('missing');append(tr,td);
      });
      append(body,tr);
    });
    append(table,body);replace(box,table);refreshEmailSelection(rows);if(rows.length>2000)append(box,node('p',{class:'muted'},'Showing the first 2,000 rows on screen. The workbook includes every loaded resident and contact. Narrow the search to review more.'));
  }
  function render() {
    if(!root)return;closeHovers();if(window.AdmissionInfoPages.stopResources)window.AdmissionInfoPages.stopResources(root);root.replaceChildren();
    const shell=node('div',{class:'app-shell','data-loaded':String(!!state.records.length)}),strip=node('nav',{class:'fms-strip',id:'lxstrip','aria-label':'Chapters'}),nav=node('div',{class:'fms-side-nav'});
    const navLink=(label,attrs,action)=>{const a=node('a',attrs,label);if(action)a.addEventListener('click',event=>{event.preventDefault();action();});return a;};
    const pageLink=(label,target,id)=>navLink(label,{...(id?{id}:{}),class:'lx-nav'+((state.licensesOpen?'licenses':state.page||state.view)===target?' on':''),href:'#'+target,'data-fms-page':target},()=>navigateTo(target,{focus:true,mainClick:target==='contacts'||target==='counties'}));
    append(nav,node('span',{class:'fms-chapters'},'contents'),pageLink('contacts','contacts'),pageLink('counties','counties'),pageLink('instructions','report-instructions','open-instructions'),pageLink('resources','resources'),pageLink('security','security','open-security'),navLink('contact',{href:'mailto:andi.nyx@lodestoneclinicalsystems.com?subject=Resident%20Directory'}),pageLink('about','about','open-about'),pageLink('licenses','licenses'),navLink('source',{href:SOURCE_URL,target:'_blank',rel:'noopener noreferrer'}),navLink('lodestone home',{class:'fms-home-link',href:'https://lodestoneclinicalsystems.com/',target:'_blank',rel:'noopener noreferrer'}));
    const motto=(className,words)=>{const el=node('div',{class:'fms-motto '+className});words.forEach((word,index)=>{if(index)append(el,node('br'));append(el,document.createTextNode(word));});return el;};
    append(strip,node('div',{class:'fms-strip-art'}),nav,motto('fms-motto-one',['from','one','nurse','to','another']),motto('fms-motto-two',['an','argument','against','the','inevitable']));
    if(state.sample)append(shell,append(node('aside',{class:'sample-mode-bar'}),hover(node('strong',{},'Fictional sample'),'Fictional Lodestone Commons sample · These residents and contacts are invented.')));
    append(shell,strip);
    const header=node('header',{class:'collage-banner'}),title=node('div',{class:'fms-title-note'}),building=state.sample?'Lodestone Commons':state.buildingName||'Your building';
    append(title,node('span',{class:'fms-brand'},'Lodestone'),node('h1',{},'Resident Directory'),node('p',{id:'fms-community',class:'banner-building'},building+' · '+new Intl.DateTimeFormat('en-US',{weekday:'long',month:'long',day:'numeric'}).format(new Date())));append(header,title);append(shell,header);
    const main=node('main',{class:'app-main'+(state.page?' info-page-main':'')}),top=node('div',{class:'top-toolbar'});append(top,viewTabs());
    if(!state.page){
      const actions=node('div',{class:'working-actions'}),pdfInput=node('input',{id:'pdf-files',type:'file',accept:'.pdf,application/pdf',multiple:'multiple',hidden:true});
      pdfInput.addEventListener('change',()=>{const files=Array.from(pdfInput.files);pdfInput.value='';importFiles(files);});
      if(state.records.length||state.undo)append(actions,button('Undo last change',{id:'undo-last',class:'text-button',disabled:state.busy||!state.undo},undoLastChange),button('Clear loaded records',{id:'clear-data',class:'text-button',disabled:state.busy||!state.records.length},()=>{if(state.busy)return;state.undo=snapshot();state.records=[];state.warnings=[];state.sample=false;resetCountyFilters();state.selectedEmails.clear();setNotice('Records cleared');render();}));
      if(state.records.length)append(actions,button('Download workbook',{id:'download-workbook',class:'btn secondary',disabled:state.busy},confirmExport));
      append(actions,button(state.busy?'Working…':'Choose PDFs',{id:'choose-pdfs',class:'btn primary',disabled:state.busy},()=>pdfInput.click()));append(top,actions);append(main,pdfInput,top,node('div',{id:'status',role:'status','aria-live':'polite'}));append(main,state.records.length?(state.view==='counties'?renderCounties():renderWorkspace()):renderEmpty());
    }else{
      append(main,top,window.AdmissionInfoPages.render(state.page,{securityInfo:window.AdmissionSecurityInfo,version:APP_VERSION,licenseTemplate:document.getElementById('resident-license-notices'),onPrint:securityPrint,sourceUrl:SOURCE_URL,sourcesUpdatedLabel:window.AdmissionSecurityInfo.countySourceDateLabel}));
    }
    const footer=node('footer',{class:'site-footer'}),cell=(label,value)=>append(node('div'),node('span',{class:'footer-label'},label),value);
    append(footer,cell('Version',node('span',{class:'footer-value'},'Resident Directory '+APP_VERSION)),cell('Made by',node('span',{class:'footer-value'},'Lodestone Clinical Systems')));append(main,footer);append(shell,main);append(root,shell);renderStatus();renderTable();revealLicenses();
  }
  window.addEventListener('beforeprint',()=>{if(state.page==='security'&&!securityPrintCleanup)securityPrint(true);});
  window.addEventListener('hashchange',()=>{if(root)navigateTo(window.location.hash,{fromHash:true});});
  window.AdmissionApp={state,navigateTo,importFiles,visibleRows,validateSession,workbookModel,columns,chooseCounty,undoLastChange,uniqueEmails,validEmail,copyEmails,selectedEmailAddresses,setEmailSelected,setAllEmailsSelected,countyChoices,confirmExport,showCountyResidents,countyResidents,clearCountyResidents,startCensus,stopCensus};
  async function loadSample(){
    if(state.busy)return;
    try{const file=await window.AdmissionIO.sampleFile();await importFiles([file],{sample:true});}
    catch(e){setNotice('The fictional sample could not be opened.','error');}
  }
  function start(){root=document.getElementById('app');if(root){navigateTo(window.location.hash,{fromHash:true});if(new URLSearchParams(location.search).get('sample')==='1')loadSample();}}
  if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',start);else start();
})();
