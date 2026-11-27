(function () {
  'use strict';
  if(!window.AdmissionSecurity||!window.AdmissionSecurity.enforceContext(window,document))return;
  const APP_VERSION = window.AdmissionBuild.version;
  const CONTACT_FIELDS = ['name', 'role', 'relationship', 'homePhone', 'mobilePhone', 'workPhone', 'email', 'address'];
  const RECORD_FIELDS = ['lastName', 'firstName', 'residentId', 'campus', 'room', 'mailingAddress', 'previousAddress'];
  const state = {records: [], warnings: [], view: 'contacts', search: '', contactFilter: 'all', gapFilter: 'all', countySelections: new Set(), countyConfirmedOnly: false, selectedEmails: new Set(), sample: false, buildingName: '', reportFacilityKey: '', busy: false, selected: {}, notice: '', noticeType: 'info', undo: null};
  let root, buildingAsked = false, censusRun = null;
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
  const replace = (parent, ...children) => {parent.replaceChildren(...children.filter(Boolean)); return parent;};
  const text = value => value === null || value === undefined ? '' : String(value);
  const clone = value => JSON.parse(JSON.stringify(value));
  const normalize = value => text(value).trim().replace(/\s+/g, ' ').toLocaleLowerCase();
  const displayName = r => [r.lastName, r.firstName].filter(Boolean).join(', ') || 'Name not found';
  const contactName = c => c && c.name || 'Name not found';
  const recordKey = r => r.residentId ? 'id:' + normalize(r.campus) + ':' + normalize(r.residentId) : 'name:' + [r.lastName, r.firstName, r.room, r.campus].map(normalize).join('|');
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
  const resetCountyFilters = () => {state.countySelections = new Set(); state.countyConfirmedOnly = false;};
  const columns = {
    roster: [
      ['resident', 'Jack', r => displayName(r)], ['residentId', 'Jack ID', r => r.residentId],
      ['room', 'Room / bed', r => r.room], ['campus', 'Facility in report', r => r.campus],
      ['mailingAddress', 'Jack mailing address', r => r.mailingAddress, false], ['previousAddress', 'Previous address', r => r.previousAddress, false],
      ['sources', 'Source pages', r => (r.sourcePages || []).join(', '), false]
    ],
    contacts: [
      ['resident', 'Jack', r => displayName(r)], ['room', 'Room / bed', r => r.room],
      ['contactName', 'Contact name', (r, c) => r.contacts.length ? contactName(c) : ''], ['relationship', 'Relationship', (r, c) => c.relationship],
      ['role', 'Recorded role', (r, c) => c.role], ['responsibleParty', 'Responsible party', (r, c) => c.responsibleParty ? 'Yes' : ''],
      ['mobilePhone', 'Contact mobile phone', (r, c) => c.mobilePhone], ['homePhone', 'Contact home phone', (r, c) => c.homePhone],
      ['workPhone', 'Contact work phone', (r, c) => c.workPhone, false], ['email', 'Contact email', (r, c) => c.email],
      ['contactAddress', 'Contact address', (r, c) => c.address, false], ['residentId', 'Jack ID', r => r.residentId, false],
      ['sources', 'Source pages', r => (r.sourcePages || []).join(', '), false]
    ]
  };
  columns.contacts.push(['previousAddress', 'Jack previous address', r => r.previousAddress, false]);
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
    return selectedCounties().map(c => short ? c.name.replace(/ County$/, '') : countyLabel(c)).join(', ');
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
    const available = new Set(window.AdmissionCounty.counties.map(c => c.fips));
    state.countySelections = new Set([...state.countySelections].filter(fips => available.has(fips)));
  }
  function matchesCountyFilters(r) {
    const location = countyInfo(r);
    if (state.countySelections.size && ![...state.countySelections].some(fips => window.AdmissionCounty.matches(r, fips, state.countyConfirmedOnly))) return false;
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
    try {
      if (!navigator.clipboard || typeof navigator.clipboard.writeText !== 'function') throw new Error('Clipboard unavailable');
      await navigator.clipboard.writeText(addresses.join('; '));
      setNotice('Copied · ' + addresses.length + ' email' + (addresses.length === 1 ? '' : 's'), 'success');
    } catch (_) {emailCopyFallback(addresses);}
  }
  const COMMUNICATION_COLUMNS = ['resident', 'room', 'contactName', 'relationship', 'role', 'responsibleParty', 'email', 'mobilePhone', 'homePhone', 'workPhone', 'contactAddress', 'residentId'];
  function communicationPreset() {
    if (state.view !== 'contacts' || state.busy) return;
    state.selected.contacts = new Set(COMMUNICATION_COLUMNS);
    document.querySelectorAll('#column-options input[data-column]').forEach(check => {check.checked = state.selected.contacts.has(check.getAttribute('data-column'));});
    renderTable();
    setNotice('Communication columns selected');
  }
  function countyPreset() {
    const selected = state.view === 'contacts' ? COMMUNICATION_COLUMNS.concat(['previousAddress','previousZip','county','countyCandidates','countyBasis']) : ['resident','residentId','room','previousAddress','previousZip','county','countyCandidates','countyBasis','sources'];
    state.selected[state.view] = new Set(selected);
    document.querySelectorAll('#column-options input[data-column]').forEach(check => {check.checked = state.selected[state.view].has(check.getAttribute('data-column'));});
    renderTable(); setNotice('County columns selected');
  }
  function csvCell(value) {
    let v = text(value);
    if (/^[\s\u0000-\u001f]*[=+\-@\uFF1D\uFF0B\uFF0D\uFF20]/.test(v) || /^[\t\r\n]/.test(v)) v = "'" + v;
    return '"' + v.replace(/"/g, '""') + '"';
  }
  function csvText(rows, view, selected) {
    const defs = columns[view || state.view].filter(c => (selected || state.selected[view || state.view]).has(c[0]));
    return '\uFEFF' + [defs.map(c => csvCell(c[1])).join(','), ...rows.map(row => defs.map(c => csvCell(c[2](row.record, row.contact || {}, row))).join(','))].join('\r\n') + '\r\n';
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
        } catch (error) {throw Error(error && error.code === 'ADMISSION_PDF_LIMIT' ? error.message : 'A selected PDF could not be read. Check that it is a searchable PCC Admission Record PDF and is not password protected.');}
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
      state.search = '';state.contactFilter = 'all';state.gapFilter = 'all';resetCountyFilters();state.selectedEmails.clear();setNotice('');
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
    const summary=document.getElementById('county-choice-summary'),list=choices.querySelector('.county-checklist'),counties=countyChoices(),signature=counties.map(c=>c.fips).join(',');
    summary.textContent='Counties: '+(selectedCountyNames(true)||'All');
    if(list.dataset.counties!==signature){
      list.dataset.counties=signature;list.replaceChildren();
      for(const county of counties){
        const label=node('label',{class:'check-label'}),check=node('input',{type:'checkbox','data-county-fips':county.fips,checked:state.countySelections.has(county.fips),disabled:state.busy});
        check.addEventListener('change',()=>{if(check.checked)state.countySelections.add(county.fips);else state.countySelections.delete(county.fips);renderTable();});
        append(label,check,node('span',{class:'county-choice-name'},countyLabel(county)),node('span',{class:'county-choice-count'},county.count));append(list,label);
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
    if(!candidate){setNotice('Choose an available county from this ZIP’s list.','warning');return false;}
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
  function showHelp() {
    const d=node('dialog',{class:'help-dialog','aria-labelledby':'help-title'});
    append(d,node('p',{class:'eyebrow'},'Working with your reports'),node('h2',{id:'help-title'},'Local files. Clear limits.'),button('Security & privacy',{id:'help-open-security',class:'btn secondary'},()=>{d.close();showSecurity();}));

    const sections=[
      ['What to import','Use the searchable PCC Admission Record PDF exported from your EHR. Image-only scans and other layouts may not extract correctly. Check extracted names, addresses and contacts against the report. PointClickCare is the source of truth: correct a wrong detail there, run the report again and choose the new PDF here. Jack and contact details cannot be edited in this app. Choosing a new set of PDFs replaces the loaded list. Several PDFs chosen together form one list.'],
      ['What stays in this tab','Reports and extracted records are processed in this browser. The app saves nothing and has no resident-data account. Refreshing or closing starts over. CSV exports are the only files the app creates. County choices, Census results and Undo last change stay only in the open tab.'],
      ['Building name','Name this building? is asked once per tab. The name changes the banner only; original facility values in the table and CSV stay unchanged. Refreshing starts over.'],
      ['Contact roles','Contact details belong to the named contact, not automatically to the resident. Responsible Party is the report flag; it does not establish legal authority or permission to contact someone.'],
      ['Copying email addresses','Check individual email addresses, then choose Copy selected emails. The Email heading checkbox selects or clears all addresses in the filtered list. On a phone, Select all emails is beside the filters. Copy all emails uses every supported-format address in the current contact filters and search. Both actions keep each address once, separated by semicolons, without changing spreadsheet rows. Filtering removes hidden selections; a new import, clearing records or Undo clears email selection. It does not verify a mailbox or send a message.'],
      ['Communication spreadsheet','Communication spreadsheet selects resident identity, contact names, roles, relationships, phone numbers, email and contact address. Every resident/contact row stays linked. Check the selected columns and the download confirmation before sharing.'],
      ['Contact gaps','On Jack roster, Contact gaps checks every imported contact. Blank values and dash or N/A placeholders count as absent; any other recorded phone or email value counts without checking format or reachability. Responsible Party uses the explicit report flag. A missing imported value does not prove PCC lacks it.'],
      ['Previous-address counties','The embedded HUD-USPS '+countyPeriod+' ZIP-County crosswalk uses only the resident’s previous address. A ZIP can cross county and state boundaries. Every candidate, including zero-share candidates, remains available. The Counties checklist narrows your list; any selected county can match. Counts use distinct residents, not contact rows.'],
      ['Assigned counties','Assigned counties only includes a state-consistent single-county ZIP, a Census address match or a manually chosen county. Automatic assignments need no further confirmation. ZIP suggestions + assigned also includes unresolved ZIP candidates. Choose a county in the resident’s table cell to assign it manually; no extra checkbox is required. A new report replaces the loaded list and its county choices.'],
      ['Census address lookup','Look up with Census covers visible residents whose county still needs choosing. The button lists the previous addresses it will send, and clicking it starts the lookup. Nothing is sent automatically or on import. Only the previous address goes to the U.S. Census Bureau, never names or IDs. The Census Bureau also receives ordinary request details such as the IP address. An accepted match must be within the ZIP’s candidates. Failed lookups leave the record unchanged.'],
      ['County spreadsheets','County spreadsheet selects previous address, ZIP, county, candidate counties and county basis with the current resident/contact columns. Split ZIP candidates can appear in several counties; those possible-match counts must not be added as confirmed totals.'],
      ['Search','Search ignores accents, apostrophes, hyphens and phone formatting. County names match assigned ZIP counties, Census address matches and manual confirmations, not unassigned split-ZIP candidates.'],
      ['CSV exports','Export CSV first shows the row count, active filters and selected columns. Download uses that snapshot. Formula-prefix protection reduces spreadsheet injection; spreadsheet programs and later resaving can interpret values differently. CSV and copied addresses are not encrypted by this app. Use your organization’s approved storage and sharing process.']
    ];
    sections.forEach(([title,body])=>append(d,node('h3',{},title),node('p',{},body)));
    append(d,node('p',{class:'muted'},'Lodestone Jack Directory · version '+APP_VERSION),button('Close help',{class:'btn primary'},()=>d.close()));
    d.addEventListener('close',()=>d.remove());document.body.appendChild(d);d.showModal();
  }

  let securityPrintCleanup=null;
  function securityPrint(prepareOnly) {
    if(securityPrintCleanup)securityPrintCleanup();
    const info=window.AdmissionSecurityInfo.report(APP_VERSION),section=node('section',{id:'security-it-print','aria-label':'Jack Directory security information for IT'});
    append(section,node('p',{class:'security-it-label'},'Information for your organization'),node('h1',{},info.title),node('p',{class:'security-it-version'},info.versionLine),node('p',{class:'security-it-meta'},info.reviewLine),node('p',{class:'security-it-meta'},info.printLine),node('p',{},info.intro));
    info.rows.forEach(row=>append(section,append(node('section',{class:'security-it-row','data-security-id':row.id}),node('h2',{},row.question),node('p',{class:'security-it-answer'},row.answer),node('p',{},row.detail))));
    const cleanup=()=>{document.body.classList.remove('printing-security');section.remove();window.removeEventListener('afterprint',cleanup);if(securityPrintCleanup===cleanup)securityPrintCleanup=null;};
    securityPrintCleanup=cleanup;document.body.appendChild(section);document.body.classList.add('printing-security');window.addEventListener('afterprint',cleanup,{once:true});
    if(prepareOnly===true)return;
    try{window.print();}catch(_){cleanup();setNotice('Could not open print. Your records are unchanged.','error');}
  }
  function showSecurity() {
    const existing=document.getElementById('security-dialog');if(existing){if(!existing.open)existing.showModal();return;}
    const trigger=document.activeElement,info=window.AdmissionSecurityInfo.report(APP_VERSION),d=node('dialog',{id:'security-dialog',class:'security-dialog','aria-labelledby':'security-title'});
    const header=node('header',{class:'security-dialog-header'}),title=node('h2',{id:'security-title',tabindex:'-1'},info.title);
    append(header,node('p',{class:'eyebrow'},'Information for your organization'),title,node('p',{class:'security-version'},info.versionLine),node('p',{class:'security-reviewed'},info.reviewLine),node('p',{},info.intro));
    const topActions=node('div',{class:'security-top-actions'});append(topActions,button('Print for IT',{id:'print-security-it',class:'btn secondary'},securityPrint),node('p',{class:'muted small'},'Prints this information only, without loaded resident or contact records.'));append(header,topActions);append(d,header);
    const rows=node('div',{class:'security-rows'});
    info.rows.forEach(row=>{const details=node('details',{class:'security-row','data-security-id':row.id}),summary=node('summary');append(summary,node('span',{class:'security-question'},row.question),node('strong',{class:'security-answer'},row.answer),node('span',{class:'security-more','aria-hidden':'true'},'Details'));append(details,summary,node('p',{class:'security-detail'},row.detail));append(rows,details);});
    const actions=node('div',{class:'dialog-actions'});append(actions,button('Close security information',{id:'close-security',class:'btn primary'},()=>d.close()));append(d,rows,actions);
    d.addEventListener('close',()=>{if(securityPrintCleanup)securityPrintCleanup();document.body.classList.remove('security-info-open');d.remove();const back=trigger&&trigger.isConnected?trigger:document.getElementById('help-privacy');if(back)back.focus();});
    document.body.appendChild(d);document.body.classList.add('security-info-open');d.showModal();title.focus();
  }

  function showLicenses() {
    const d=document.getElementById('licenses');if(!d||d.open)return;
    const trigger=document.activeElement,close=document.getElementById('close-licenses');
    close.onclick=()=>d.close();d.addEventListener('close',()=>{if(trigger&&trigger.isConnected)trigger.focus();},{once:true});
    d.showModal();const title=document.getElementById('licenses-title');title.tabIndex=-1;title.focus();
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
      if(el.tagName==='SUMMARY'&&el.parentElement.id==='column-options'&&el.parentElement.open){el.removeAttribute('data-tooltip-open');return;}
      closeHovers(el);el.setAttribute('data-tooltip-open','true');
      if(innerWidth>600){const rect=el.getBoundingClientRect(),width=Math.min(340,innerWidth-24);tip.style.width=width+'px';tip.style.left=Math.max(12,Math.min(rect.left,innerWidth-width-12))+'px';tip.style.top=Math.min(rect.bottom+8,innerHeight-tip.getBoundingClientRect().height-12)+'px';}
      else {tip.style.width='';tip.style.left='';tip.style.top='';}
    };
    el.addEventListener('mouseenter',show);el.addEventListener('mouseleave',()=>{if(document.activeElement!==el)el.removeAttribute('data-tooltip-open');});
    el.addEventListener('focus',show);el.addEventListener('blur',()=>el.removeAttribute('data-tooltip-open'));
    el.addEventListener('pointerdown',e=>{if(e.pointerType==='touch'&&!['BUTTON','A','SUMMARY'].includes(el.tagName)){if(el.hasAttribute('data-tooltip-open'))el.removeAttribute('data-tooltip-open');else show();}});
    return el;
  }
  document.addEventListener('pointerdown',e=>{closeHovers(e.target);for(const id of ['column-options','county-choices']){const choices=document.getElementById(id);if(choices&&choices.open&&!choices.contains(e.target))choices.open=false;}});
  document.addEventListener('keydown',e=>{if(e.key==='Escape'){closeHovers();for(const id of ['column-options','county-choices']){const choices=document.getElementById(id);if(choices&&choices.open){choices.open=false;choices.querySelector('summary').focus();closeHovers();}}}});
  matchMedia('(max-width: 760px)').addEventListener('change',e=>{document.querySelectorAll('.mobile-options').forEach(el=>{el.open=!e.matches;});closeHovers();});
  function defaultPreset() {
    state.selected[state.view]=new Set(columns[state.view].filter(c=>c[3]!==false).map(c=>c[0]));
    document.querySelectorAll('#column-options input[data-column]').forEach(check=>{check.checked=state.selected[state.view].has(check.getAttribute('data-column'));});renderTable();
  }
  function updatePresets() {
    const county=state.view==='contacts'?COMMUNICATION_COLUMNS.concat(['previousAddress','previousZip','county','countyCandidates','countyBasis']):['resident','residentId','room','previousAddress','previousZip','county','countyCandidates','countyBasis','sources'];
    for(const [id,keys]of [['default-preset',columns[state.view].filter(c=>c[3]!==false).map(c=>c[0])],['communication-preset',COMMUNICATION_COLUMNS],['county-preset',county]]){
      const el=document.getElementById(id);if(el){const selected=state.selected[state.view];el.setAttribute('aria-pressed',String(selected.size===keys.length&&keys.every(k=>selected.has(k))));}
    }
  }
  function chooseColumns() {
    const choices=node('details',{id:'column-options',class:'column-options'});
    append(choices,hover(node('summary',{},'Choose columns'),'Picks the columns in the CSV. The table on screen stays the same.'));
    choices.addEventListener('toggle',()=>{if(choices.open)choices.querySelector('summary').removeAttribute('data-tooltip-open');});
    const body=node('div',{class:'column-popover'}),presets=node('div',{class:'preset-buttons','aria-label':'CSV column presets'});
    append(presets,button('Default',{id:'default-preset',class:'btn secondary'},defaultPreset));
    if(state.view==='contacts')append(presets,button('Communication spreadsheet',{id:'communication-preset',class:'btn secondary',disabled:state.busy},communicationPreset));
    append(presets,button('County spreadsheet',{id:'county-preset',class:'btn secondary',disabled:state.busy},countyPreset));
    append(body,node('h3',{},'CSV columns'),presets);
    const grid=node('div',{class:'column-grid'});
    columns[state.view].forEach(([key,label])=>{const wrap=node('label',{class:'check-label'}),check=node('input',{type:'checkbox','data-column':key,checked:state.selected[state.view].has(key)});check.addEventListener('change',()=>{if(check.checked)state.selected[state.view].add(key);else state.selected[state.view].delete(key);renderTable();});append(wrap,check,node('span',{},label));append(grid,wrap);});
    append(body,grid);append(choices,body);return choices;
  }
  function viewTabs() {
    const nav=node('nav',{class:'view-tabs','aria-label':'Choose a list'});
    [['contacts','Contacts'],['roster','Jack roster']].forEach(([view,title])=>append(nav,button(title,{id:'view-'+view,class:state.view===view?'active':'','aria-current':state.view===view?'page':'false'},()=>{state.view=view;state.search='';render();})));return nav;
  }
  function renderEmpty() {
    const section=node('section',{class:'empty-state','aria-labelledby':'empty-title'}),card=node('section',{class:'import-card'});
    append(card,hover(node('h2',{id:'empty-title'},'Start with your Admission Record PDF'),'Searchable PCC reports · Example before use · No report uploads'),button('Try fictional sample',{id:'try-sample',class:'btn secondary',disabled:state.busy},loadSample));
    const note=node('section',{class:'start-note'}),cards=node('div',{class:'purpose-grid'});append(note,node('p',{class:'eyebrow'},'A simpler starting point'));
    [['Contacts','Names, relationships, emails and phone numbers kept with the right person.'],['Jack roster','Jack IDs and locations to make your list useful.'],['Your spreadsheet','Choose the columns you need and export only the filtered rows you see.']].forEach(([title,body],i)=>{const item=node('article',{class:'purpose-card'});append(item,node('span',{class:'step-number'},'0'+(i+1)),node('h3',{},title),node('p',{},body));append(cards,item);});
    append(note,cards);append(section,card,note);return section;
  }

  function presetName(view, selected) {
    const presets=[['Default',columns[view].filter(c=>c[3]!==false).map(c=>c[0])]];
    if(view==='contacts')presets.push(['Communication spreadsheet',COMMUNICATION_COLUMNS]);
    presets.push(['County spreadsheet',view==='contacts'?COMMUNICATION_COLUMNS.concat(['previousAddress','previousZip','county','countyCandidates','countyBasis']):['resident','residentId','room','previousAddress','previousZip','county','countyCandidates','countyBasis','sources']]);
    return (presets.find(([,keys])=>selected.size===keys.length&&keys.every(key=>selected.has(key)))||['Custom'])[0];
  }
  function confirmExport() {
    if(state.busy||document.getElementById('export-dialog'))return;
    const view=state.view,rows=clone(visibleRows()),selected=new Set(state.selected[view]);
    if(!rows.length||!selected.size){setNotice('Choose at least one column and one visible row before exporting.','warning');return;}
    const content=csvText(rows,view,selected),name='Lodestone-Jack-Directory-'+view+(state.sample?'-Fictional-Sample':'')+'.csv';
    const filters=[];
    if(state.search.trim())filters.push(['Search',state.search]);
    if(view==='roster'&&state.gapFilter!=='all')filters.push(['Contact gaps',({any:'Any contact gap',responsible:'No recorded responsible party',phone:'No phone',email:'No email'})[state.gapFilter]]);
    if(view==='contacts'&&state.contactFilter!=='all')filters.push(['Contact details',({responsible:'Responsible parties','missing-email':'Missing email','missing-phone':'Missing phone'})[state.contactFilter]]);
    if(state.countySelections.size)filters.push(['Counties',selectedCountyNames(false)]);
    if(state.countyConfirmedOnly)filters.push(['Only assigned counties','Yes']);
    const d=node('dialog',{id:'export-dialog',class:'summary-dialog','aria-labelledby':'export-title'}),summary=node('dl',{class:'export-summary'});
    const add=(label,value)=>append(summary,append(node('div'),node('dt',{},label),node('dd',{},value)));
    append(d,node('h2',{id:'export-title'},'Download CSV?'));add('Rows',rows.length+' '+(view==='roster'?(rows.length===1?'resident':'residents'):(rows.length===1?'contact row':'contact rows')));
    filters.forEach(([label,value])=>add(label,value));add('Columns',presetName(view,selected)+' · '+selected.size+(selected.size===1?' column':' columns'));append(d,summary);
    const actions=node('div',{class:'dialog-actions'});let finished=false;
    append(actions,button('Cancel',{id:'cancel-export',class:'btn secondary'},()=>d.close()),button('Download',{id:'download-csv',class:'btn primary'},()=>{if(finished)return;finished=true;d.close();download(name,content,'text/csv;charset=utf-8');setNotice('CSV downloaded · '+rows.length+' row'+(rows.length===1?'':'s'));}));
    append(d,actions);d.addEventListener('close',()=>d.remove());document.body.appendChild(d);d.showModal();
  }
  function unresolvedCounty(record) {
    const info=countyInfo(record);return !info.confirmed&&info.basis!=='Census address match'&&['split','missing','unmatched','state-mismatch'].includes(info.status);
  }
  function censusAvailable() {
    return !!window.AdmissionCensus && window.AdmissionCensus.available !== false;
  }
  function censusQueue(rows) {
    const records=[...new Map((rows||visibleRows()).map(row=>[row.record.key,row.record])).values()].filter(unresolvedCounty);
    return records.map(record=>({record,previousAddress:record.previousAddress,address:window.AdmissionCensus&&typeof window.AdmissionCensus.prepareAddress==='function'?window.AdmissionCensus.prepareAddress(record.previousAddress):''})).filter(item=>item.address);
  }
  function startCensus() {
    if(state.busy||!censusAvailable())return;
    const captured=censusQueue();if(captured.length)runCensus(captured);
  }
  async function runCensus(captured) {
    if(state.busy)return;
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
        if(result.status==='match'){next.censusMatch={fips:result.countyFips,address:window.AdmissionCounty.normalizeAddress(address)};matched++;}
        else next.censusStatus={status:'no-match',address:window.AdmissionCounty.normalizeAddress(address)};
        validateSession(sessionValue(state.records.map(r=>r===record?next:r),state.warnings,state.sample,state.buildingName,state.reportFacilityKey));
        state.records[state.records.indexOf(record)]=next;changed=true;
      }
      if(changed)state.undo=before;
      setNotice(run.stopped?'Census lookup stopped':'Census matched '+matched+' of '+captured.length+' '+(captured.length===1?'address':'addresses'),failed&&!run.stopped?'warning':'success');
    } catch(error){if(changed)state.undo=before;setNotice('Census lookup failed','error');}
    finally{if(censusRun===run)censusRun=null;state.busy=false;render();}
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
    append(actions,chooseColumns(),button('Export CSV',{id:'export-csv',class:'btn secondary',disabled:state.busy},confirmExport));append(rowA,search,actions);
    const rowB=node('div',{class:'table-toolbar-row row-b'}),options=node('details',{class:'mobile-options',...(innerWidth>760?{open:''}:{})}),filters=node('div',{class:'filter-controls'});append(options,node('summary',{},'Filters'));
    if(state.view==='contacts'){
      const select=node('select',{id:'contact-filter','aria-label':'Contact details'});
      [['all','All contacts'],['responsible','Responsible parties'],['missing-email','Missing email'],['missing-phone','Missing phone']].forEach(([value,label])=>append(select,node('option',{value},label)));select.value=state.contactFilter;select.addEventListener('change',()=>{state.contactFilter=select.value;renderTable();});append(filters,select);
    }
    if(state.view==='roster'){
      const select=node('select',{id:'gap-filter','aria-label':'Contact gaps','aria-describedby':'gap-filter-description'});
      [['all','All residents'],['any','Any contact gap'],['responsible','No recorded responsible party'],['phone','No phone'],['email','No email']].forEach(([value,label])=>append(select,node('option',{value},'Contact gaps: '+label)));
      select.value=state.gapFilter;select.addEventListener('change',()=>{state.gapFilter=select.value;renderTable();});
      append(filters,select,node('span',{id:'gap-filter-description',class:'sr-only'},'Checks every imported contact for each resident. No phone or email means none was found in the import; whether a number or mailbox works is not checked.'));
    }
    append(filters,countyFilters());if(state.view==='contacts')append(filters,emailSelectAll('select-all-emails-mobile','Select all emails'));append(options,filters);
    const description=state.view==='contacts'?'One row per contact. Phone numbers and email belong to the contact shown. A missing detail means it was not extracted; check the source report. The CSV uses these rows.':'Jack identity and location, ready to filter and export. Contact gaps checks all imported contacts. The CSV uses the current filtered rows.';
    append(rowB,options,hover(append(node('span',{id:'row-count',class:'row-count-help','aria-live':'polite'}),node('span',{class:'row-count-value'})),description));
    append(section,rowA,rowB,node('div',{id:'county-to-choose',class:'county-choice-heading'}),node('div',{id:'table-container',class:'table-container',tabindex:'0','aria-label':'List of extracted records'}));
    if(state.warnings.length){const details=node('details',{class:'import-notes'}),ul=node('ul');state.warnings.forEach(w=>append(ul,node('li',{},w)));append(details,node('summary',{},'Import notes'),ul);append(section,details);}
    return section;
  }
  function renderTable() {
    const box=document.getElementById('table-container');if(!box)return;
    const rows=visibleRows(),keys=state.view==='contacts'?['resident','contactName','relationship','mobilePhone','homePhone','email']:['resident','residentId','room','campus'];
    const defs=keys.map(key=>columns[state.view].find(c=>c[0]===key)),labels={contactName:'Contact',mobilePhone:'Mobile phone',homePhone:'Home phone',email:'Email'};
    const count=document.querySelector('#row-count .row-count-value');if(count)count.textContent=rows.length+' row'+(rows.length===1?'':'s')+' shown';
    const exp=document.getElementById('export-csv');if(exp)exp.disabled=state.busy||!rows.length||!state.selected[state.view].size;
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
        append(heading,node('p',{class:'county-choice-explanation'},queue.length&&censusAvailable()?'Look up the address with Census, or choose the county below if you already know it.':'If you know the county for the previous address, choose it below.'));
      }
    }
    updatePresets();
    if(!rows.length){replace(box,node('p',{class:'no-rows'},'No rows match these filters. Try another search or filter.'));return;}
    const table=node('table',{'data-view':state.view}),head=node('thead'),header=node('tr');defs.forEach(c=>{const th=node('th',{scope:'col'});if(state.view==='contacts'&&c[0]==='email')append(th,emailSelectAll('select-all-emails','Email'));else th.textContent=labels[c[0]]||c[1];append(header,th);});append(head,header);append(table,head);const body=node('tbody'),seenResidents=new Set();
    rows.slice(0,2000).forEach(row=>{
      const r=row.record,c=row.contact,firstResidentRow=!seenResidents.has(r.key);seenResidents.add(r.key);
      const tr=node('tr',{'data-record-key':r.key});
      defs.forEach(def=>{const key=def[0],value=text(def[2](r,c||{},row)),td=node('td',{'data-column':key,'data-label':labels[key]||def[1],class:key==='resident'?'resident-cell':key==='contactName'?'contact-name':''});
        if(key==='resident'){
          append(td,node('strong',{},value||'-'));const room=text(r.room).trim();if(state.view==='contacts'&&room&&!/^[-–—]+$/.test(room))append(td,node('span',{class:'resident-room'},room));
          const info=countyInfo(r),unresolved=unresolvedCounty(r);
          if(unresolved&&firstResidentRow){
            append(td,node('small',{class:'county-previous-address'},r.previousAddress||'Previous address not recorded'));
            if(info.status==='split')append(td,node('small',{class:'county-choice-reason'},'This ZIP covers more than one county.'));
            if(r.censusStatus&&r.censusStatus.status==='no-match'&&window.AdmissionCounty.normalizeAddress(r.censusStatus.address)===window.AdmissionCounty.normalizeAddress(r.previousAddress))append(td,node('small',{class:'county-census-status'},'No Census match'));
            const address=r.previousAddress,candidates=info.candidates.slice().sort((a,b)=>Number(b.res_ratio)-Number(a.res_ratio)),available=candidates.some(c=>c.eligible&&(!info.state||c.state===info.state));
            const choose=node('select',{'data-county-choice-key':r.key,'aria-label':'Choose county manually for '+displayName(r),class:'county-inline-choice',disabled:state.busy||!available});
            append(choose,node('option',{value:''},available?'Choose county manually':'No county available'));
            candidates.forEach(candidate=>{
              const percent=candidate.share>0&&candidate.share<0.01?'<0.01':candidate.share<100&&candidate.share>99.99?'>99.99':new Intl.NumberFormat('en-US',{maximumFractionDigits:2}).format(candidate.share);
              append(choose,node('option',{value:candidate.fips,disabled:!candidate.eligible||!!info.state&&candidate.state!==info.state},countyLabel(candidate)+' · '+percent+'%'));
            });
            choose.addEventListener('change',()=>{if(!chooseCounty(r,choose.value,address))choose.value='';});append(td,choose);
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
        else td.textContent=value||'-';
        if(!value)td.classList.add('missing');append(tr,td);
      });
      append(body,tr);
    });
    append(table,body);replace(box,table);refreshEmailSelection(rows);if(rows.length>2000)append(box,node('p',{class:'muted'},'Showing the first 2,000 rows on screen. CSV includes all '+rows.length+' matching rows. Narrow the search to review more.'));
  }
  function render() {
    if(!root)return;closeHovers();root.replaceChildren();
    const shell=node('div',{class:'app-shell','data-loaded':String(!!state.records.length)}),strip=node('nav',{class:'fms-strip',id:'lxstrip','aria-label':'Chapters'}),nav=node('div',{class:'fms-side-nav'});
    const navLink=(label,attrs,action)=>{const a=node('a',attrs,label);if(action)a.addEventListener('click',event=>{event.preventDefault();action();});return a;};
    append(nav,node('span',{class:'fms-chapters'},'contents'),navLink('contacts',{class:'lx-nav'+(state.view==='contacts'?' on':''),href:'#contacts','data-fms-page':'contacts'},()=>{state.view='contacts';state.search='';render();}),navLink('resident roster',{class:'lx-nav'+(state.view==='roster'?' on':''),href:'#roster','data-fms-page':'roster'},()=>{state.view='roster';state.search='';render();}),navLink('help & privacy',{id:'help-privacy',href:'#help-privacy'},showHelp),navLink('licenses',{id:'open-licenses',href:'#licenses'},showLicenses),navLink('source',{href:'./source.zip',target:'_blank',rel:'noopener noreferrer'}),navLink('lodestone home',{class:'fms-home-link',href:'https://lodestoneclinicalsystems.com/',target:'_blank',rel:'noopener noreferrer'}));
    const motto=(className,words)=>{const el=node('div',{class:'fms-motto '+className});words.forEach((word,index)=>{if(index)append(el,node('br'));append(el,document.createTextNode(word));});return el;};
    append(strip,node('div',{class:'fms-strip-art'}),nav,motto('fms-motto-one',['from','one','nurse','to','another']),motto('fms-motto-two',['an','argument','against','the','inevitable']));
    if(state.sample)append(shell,append(node('aside',{class:'sample-mode-bar'}),hover(node('strong',{},'Fictional sample'),'Fictional Lodestone Commons sample · These residents and contacts are invented.')));
    append(shell,strip);
    const header=node('header',{class:'collage-banner'}),title=node('div',{class:'fms-title-note'});
    const building=state.sample?'Lodestone Commons':state.buildingName||'Your building';
    append(title,node('span',{class:'fms-brand'},'Lodestone'),node('h1',{},'Jack Directory'),node('p',{id:'fms-community',class:'banner-building'},building+' · '+new Intl.DateTimeFormat('en-US',{weekday:'long',month:'long',day:'numeric'}).format(new Date())));append(header,title);append(shell,header);
    const main=node('main',{class:'app-main'}),top=node('div',{class:'top-toolbar'}),actions=node('div',{class:'working-actions'});
    append(top,viewTabs());

    const pdfInput=node('input',{id:'pdf-files',type:'file',accept:'.pdf,application/pdf',multiple:'multiple',hidden:true});
    pdfInput.addEventListener('change',()=>{const files=Array.from(pdfInput.files);pdfInput.value='';importFiles(files);});
    if(state.records.length||state.undo){append(actions,
      button('Undo last change',{id:'undo-last',class:'text-button',disabled:state.busy||!state.undo},undoLastChange),
      button('Clear loaded records',{id:'clear-data',class:'text-button',disabled:state.busy||!state.records.length},()=>{if(state.busy)return;state.undo=snapshot();state.records=[];state.warnings=[];state.sample=false;resetCountyFilters();state.selectedEmails.clear();setNotice('Records cleared');render();}));}
    append(actions,button(state.busy?'Working…':'Choose PDFs',{id:'choose-pdfs',class:'btn primary',disabled:state.busy},()=>pdfInput.click()));append(top,actions);append(main,pdfInput,top,node('div',{id:'status',role:'status','aria-live':'polite'}));
    append(main,state.records.length?renderWorkspace():renderEmpty());
    const footer=node('footer',{class:'site-footer'}),cell=(label,value)=>append(node('div'),node('span',{class:'footer-label'},label),value);
    append(footer,cell('Version',append(node('div'),node('span',{class:'footer-value'},'Jack Directory '+APP_VERSION),button('Security & privacy',{id:'open-security',class:'text-button'},showSecurity))),cell('Made by',node('span',{class:'footer-value'},'Lodestone Clinical Systems')));append(main,footer);append(shell,main);append(root,shell);renderStatus();renderTable();
  }

  window.addEventListener('beforeprint',()=>{const security=document.getElementById('security-dialog');if(security&&security.open&&!securityPrintCleanup)securityPrint(true);});
  window.AdmissionApp={state,importFiles,visibleRows,validateSession,csvText,columns,chooseCounty,undoLastChange,uniqueEmails,validEmail,copyEmails,selectedEmailAddresses,setEmailSelected,setAllEmailsSelected,communicationPreset,countyChoices,confirmExport,startCensus,stopCensus};
  async function loadSample(){
    if(state.busy)return;
    try{const file=await window.AdmissionIO.sampleFile();await importFiles([file],{sample:true});}
    catch(e){setNotice('The fictional sample could not be opened.','error');}
  }
  function start(){root=document.getElementById('app');if(root){render();if(new URLSearchParams(location.search).get('sample')==='1')loadSample();}}
  if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',start);else start();
})();
