(function (root) {
  'use strict';

  const tidy = value => String(value == null ? '' : value).replace(/\u00a0/g, ' ').replace(/\s+/g, ' ').trim();
  const norm = value => tidy(value).toLowerCase();
  const unique = values => [...new Set(values)];
  const labelPattern = /Resident\s*(?:Name|#|ID|Number)|Medical\s*Record\s*(?:#|Number|ID)|MRN(?:\s*#)?|Preferred\s*Name|Original\s*(?:Admission|Admit)\s*Date|(?:Admission|Admit|Discharge)\s*Date|Room\s*(?:\/|-)\s*Bed|Room(?:\s*#)?|Unit|Floor|Birth\s*date|Date\s*of\s*Birth|DOB|Sex|Gender|Age|Marital\s*Status|Religion|Race|Occupation|Primary\s*Lang(?:uage)?|Admitted\s*From|Contact\s*Type|Relationship|Phone\s*\/\s*Email|Previous\s*(?:address|Phone\s*#?)|Legal\s*Mailing\s*address|Mailing\s*Address|Campus|Facility|Address|Name/gi;
  // Parsing diagnostics deliberately contain only fixed codes and source page
  // numbers. Source names, IDs, addresses and contact details are never copied.
  const recordMetadata = new WeakMap();
  function note(record, code, message, field, severity = 'error', pageNumber = record.sourcePages[0]) {
    const issue = {code, severity, pageNumber};
    if (field) issue.field = field;
    recordMetadata.get(record).issues.push(issue);
    if (message) { record.warnings.push(message); recordMetadata.get(record).notes.push({pageNumber,message}); }
  }

  function kind(label) {
    const s = norm(label).replace(/\s+/g, '');
    if (/^(?:resident(?:#|id|number)|medicalrecord(?:#|number|id)|mrn#?)$/.test(s)) return 'residentId';
    if (s === 'residentname' || s === 'name') return 'name';
    if (s === 'preferredname') return 'preferred';
    if (/^(?:room|room#|room\/bed|room-bed)$/.test(s)) return 'room';
    if (s === 'unit') return 'unit';
    if (s === 'floor') return 'floor';
    if (/^(?:birthdate|dateofbirth|dob)$/.test(s)) return 'dob';
    if (s === 'contacttype') return 'role';
    if (s === 'relationship') return 'relationship';
    if (s === 'phone/email') return 'phoneEmail';
    if (s === 'previousaddress') return 'previousAddress';
    if (s === 'legalmailingaddress' || s === 'mailingaddress') return 'mailingAddress';
    if (s === 'address') return 'address';
    if (s === 'campus' || s === 'facility') return 'campus';
    return 'other';
  }

  function rowsFrom(items) {
    const cleaned = (Array.isArray(items) ? items : []).filter(i => i && tidy(i.str) && Number.isFinite(Number(i.x)) && Number.isFinite(Number(i.y))).map(i => ({
      str: tidy(i.str), x: Number(i.x), y: Number(i.y), width: Math.max(0, Number(i.width) || 0), height: Math.max(0, Number(i.height) || 0)
    })).sort((a, b) => a.y - b.y || a.x - b.x);
    const rows = [];
    for (const item of cleaned) {
      let row = rows[rows.length - 1];
      if (!row || Math.abs(item.y - row.y) > 3) { row = { y: item.y, items: [] }; rows.push(row); }
      row.items.push(item);
    }
    for (const row of rows) {
      row.items.sort((a, b) => a.x - b.x);
      let offset = 0;
      row.spans = row.items.map(item => { const span = { ...item, start: offset, end: offset + item.str.length }; offset = span.end + 1; return span; });
      row.text = row.items.map(i => i.str).join(' ');
    }
    return rows;
  }

  function labels(row) {
    if (!row) return [];
    labelPattern.lastIndex = 0;
    const out = [];
    for (const match of row.text.matchAll(labelPattern)) {
      const before = row.text[match.index - 1], after = row.text[match.index + match[0].length];
      if ((before && /[\w]/.test(before)) || (after && /[\w]/.test(after))) continue;
      const first = row.spans.find(s => s.end > match.index);
      const last = row.spans.find(s => s.end >= match.index + match[0].length) || first;
      if (!first || !last) continue;
      const labelKind = kind(match[0]);
      // Facility/campus prose (including the sample footer) is not a label.
      // Keep whole-item labels and explicit "Facility: value" item prefixes.
      if (labelKind === 'campus' && (first !== last || match.index !== first.start || !/^(?:Facility|Campus)\s*(?::.*)?$/i.test(first.str))) continue;
      const x = first.x + (match.index - first.start) / Math.max(1, first.str.length) * first.width;
      const endX = last.x + (match.index + match[0].length - last.start) / Math.max(1, last.str.length) * last.width;
      out.push({ kind: labelKind, label: match[0], start: match.index, end: match.index + match[0].length, x, width: Math.max(0, endX - x), center: (x + endX) / 2 });
    }
    return out;
  }

  // PCC table headings are centered within cells. Recover edges from their
  // centers and the left margin of the following data, rather than using the
  // heading's left edge as a data boundary.
  function columns(header, following, wanted, fallbackLeft) {
    const hs = labels(header).filter(h => !wanted || wanted.includes(h.kind)).sort((a, b) => a.x - b.x);
    if (!hs.length) return [];
    const candidates = following.flatMap(r => r.items).filter(i => i.x < hs[0].center && !/^[-_]+$/.test(i.str));
    let edge = candidates.length ? Math.min(...candidates.map(i => i.x)) : Number.isFinite(fallbackLeft) ? Math.min(fallbackLeft, hs[0].x) : Math.max(0, hs[0].x - 8);
    const dataStarts = unique(following.flatMap(r => r.items.map(i => i.x)));
    return hs.map((h, index) => {
      const left = edge;
      let right = 2 * h.center - left;
      if (right <= left + 3 || (hs[index + 1] && right >= hs[index + 1].center)) right = hs[index + 1] ? (h.center + hs[index + 1].center) / 2 : Infinity;
      // Font metrics and export scale can shift a centered heading by a few
      // points. A nearby repeated data start gives the actual cell boundary.
      const nearby = dataStarts.filter(x => x > left + 8 && Math.abs(x - right) <= 15 && (!hs[index + 1] || x < hs[index + 1].center));
      if (nearby.length) right = nearby.sort((a, b) => Math.abs(a - right) - Math.abs(b - right))[0];
      edge = right;
      return { ...h, left: index === 0 ? -Infinity : left, right: index === hs.length - 1 ? Infinity : right };
    });
  }

  function cell(row, col) {
    if (!row || !col) return '';
    return tidy(row.items.filter(i => i.x >= col.left - 1.5 && i.x < col.right - 1.5).map(i => i.str).join(' '));
  }

  function directValue(row, label) {
    const ls = labels(row);
    const next = ls.find(l => l.start > label.start);
    return tidy(row.text.slice(label.end, next ? next.start : row.text.length).replace(/^\s*[:#-]\s*/, ''));
  }

  function emptyRecord(pageNumber) {
    const record = { key: '', lastName: '', firstName: '', residentId: '', campus: '', room: '', mailingAddress: '', previousAddress: '', contacts: [], sourcePages: [pageNumber], warnings: [] };
    recordMetadata.set(record, {issues:[], notes:[], contactsTables:0});
    return record;
  }

  function setName(record, raw) {
    const name = tidy(raw).replace(/^(?:Resident\s+Name|Name)\s*:\s*/i, '');
    if (!name) return;
    const comma = name.indexOf(',');
    if (comma >= 0) { record.lastName = tidy(name.slice(0, comma)); record.firstName = tidy(name.slice(comma + 1)); }
    else {
      const words = name.split(' ');
      record.lastName = words.length > 1 ? words.pop() : words[0];
      record.firstName = words.length > 1 || name.includes(' ') ? words.join(' ') : '';
      note(record, 'resident-name-review', 'Resident name did not use the expected Last, First format; review the name.', 'name', 'warning');
    }
  }

  function readIdentity(rows, record) {
    const index = rows.findIndex(r => { const ks = labels(r).map(l => l.kind); return ks.includes('residentId') && ks.includes('name'); });
    if (index < 0) return false;
    const header = rows[index], next = rows[index + 1];
    if (!next || next.y - header.y > 35) return false;
    const cols = columns(header, rows.slice(index + 1, index + 3));
    for (const col of cols) {
      let value = cell(next, col);
      if (col.kind === 'name') {
        let priorY = next.y;
        for (const row of rows.slice(index + 2)) {
          if (row.y - priorY > 14 || labels(row).length || cols.some(other => other !== col && cell(row, other))) break;
          const wrapped = cell(row, col);
          if (!wrapped) break;
          value = tidy(value + ' ' + wrapped); priorY = row.y;
        }
      }
      if (col.kind === 'name') setName(record, value);
      // IDs and location cells are opaque source text, including leading zeros,
      // letters and punctuation. Number conversion belongs only to geometry.
      if (col.kind === 'residentId') record.residentId = tidy(value);
      if (col.kind === 'room') record.room = value;
      if (col.kind === 'campus') record.campus = value;
    }
    return !!(record.lastName || record.residentId);
  }

  function readCampus(rows, record) {
    if (record.campus) return;
    for (const row of rows) {
      const label = labels(row).find(l => l.kind === 'campus' && l.start === 0);
      if (label) { const value = directValue(row, label); if (value) { record.campus = value; return; } }
    }
    const title = rows.findIndex(r => /^ADMISSION RECORD(?:\s|$)/i.test(r.text));
    if (title < 0) return;
    for (const row of rows.slice(title + 1, title + 4)) {
      if (isSectionHeading(row.text) || /^CONTACTS(?:\s|$)/i.test(row.text)) break;
      const rowLabels = labels(row);
      if (rowLabels.some(l => l.kind === 'name' || l.kind === 'residentId')) break;
      if (rowLabels.some(l => l.kind === 'campus' && l.start === 0)) continue;
      // PCC can place its printed-time item beside the facility on one row.
      // Exclude metadata items without discarding the separate facility text.
      const heading = tidy(row.items.filter(item => !/\b(?:printed|generated|page\s+\d|\d{1,2}:\d{2})\b/i.test(item.str) && !/\d{1,2}\/\d{1,2}\/\d{2,4}/.test(item.str)).map(item => item.str).join(' '));
      if (heading.length >= 3 && /\p{L}/u.test(heading) && /^[\p{L}\p{M}\p{N} &'’‘().,\p{Pd}+#/]+$/u.test(heading)) { record.campus = heading; return; }
    }
  }

  function sourceLabels(row) {
    // A word such as "Address" within address prose is not a field boundary.
    return labels(row).filter(label => {
      const span = row.spans.find(s => s.start <= label.start && s.end >= label.end);
      return span && label.start === span.start && (label.end === span.end || /^\s*:/i.test(span.str.slice(label.label.length)));
    });
  }

  function readAddresses(rows, record, pageHeight) {
    const footerTop = (Number.isFinite(pageHeight) && pageHeight > 48 ? pageHeight : 792) - 48;
    // A five-digit house number is not a ZIP. End a column only on its own
    // terminal state + postal code, including city/state lines split by wrapping.
    const postalLineEnd = /(?:^|[\s,])(?:AL|AK|AZ|AR|CA|CO|CT|DE|DC|FL|GA|HI|ID|IL|IN|IA|KS|KY|LA|ME|MD|MA|MI|MN|MS|MO|MT|NE|NV|NH|NJ|NM|NY|NC|ND|OH|OK|OR|PA|RI|SC|SD|TN|TX|UT|VT|VA|WA|WV|WI|WY|AS|GU|MP|PR|VI|AA|AE|AP)[\s,.]+\d{5}(?:-?\d{4})?[\s,.]*$/i;
    rows.forEach((header,index) => {
      if (!sourceLabels(header).some(label => label.kind === 'previousAddress' || label.kind === 'mailingAddress')) return;
      const following = [];
      for (const row of rows.slice(index + 1)) {
        const ls = sourceLabels(row);
        if (row.y >= footerTop || ls.some(label=>['role','relationship','phoneEmail','previousAddress','mailingAddress'].includes(label.kind)) || sectionEnd(row) || /^(?:CONTACTS|ADMISSION RECORD|--\s*Continued|Page\s+\d)(?:\s|$)/i.test(row.text)) break;
        following.push(row);
      }
      const cols = columns(header, following);
      for (const col of cols) {
        if (col.kind !== 'previousAddress' && col.kind !== 'mailingAddress') continue;
        const nextLabel = sourceLabels(header).find(label=>label.start > col.start);
        const inline = tidy(header.text.slice(col.end,nextLabel ? nextLabel.start : header.text.length).replace(/^\s*:/,''));
        const parts = inline ? [inline] : [];
        for (const row of following) {
          const boundary = sourceLabels(row).some(label=>{
            if (label.x < col.left - 1.5 || label.x >= col.right - 1.5) return false;
            const span = row.spans.find(item=>item.start === label.start && item.end >= label.end);
            // An inline subpremise value is part of this bounded address cell.
            // A separate Unit/Floor/Room heading still ends the address column.
            return !(['unit','floor','room'].includes(label.kind) && span && /^\s*:\s*\S/.test(span.str.slice(label.label.length)));
          });
          if (postalLineEnd.test(tidy(parts.join(' '))) || boundary) break;
          const value = cell(row, col);
          if (value) parts.push(value);
          if (postalLineEnd.test(tidy(parts.join(' ')))) break;
        }
        const value = tidy(parts.join(' '));
        if (!record[col.kind]) record[col.kind] = value;
        else if (value && norm(record[col.kind]) !== norm(value)) note(record, 'resident-field-conflict', `Conflicting ${col.kind} values appeared on repeated fields; review the source.`, col.kind);
      }
    });
    if (/^Same as Previous(?: Address)?$/i.test(record.mailingAddress)) record.mailingAddress = record.previousAddress;
  }

  function newContact() {
    return { name: '', role: '', relationship: '', responsibleParty: false, homePhone: '', mobilePhone: '', workPhone: '', email: '', address: '' };
  }

  function formattedPhone(raw) {
    let digits = raw.replace(/\D/g, '');
    if (digits.length === 11 && digits[0] === '1') digits = digits.slice(1);
    return digits.length === 10 ? `(${digits.slice(0, 3)}) ${digits.slice(3, 6)}-${digits.slice(6)}` : tidy(raw);
  }

  function readContactDetails(contact, text) {
    const pattern = /\b(Home|Cell|Mobile|Work|Business)(?:\s*Phone)?\s*:\s*((?:\+?1[ .-]?)?\(?\d{3}\)?[ .-]?\d{3}[ .-]?\d{4}(?:\s*(?:ext\.?|x)\s*\d+)?)/gi;
    const issues = [];
    for (const match of text.matchAll(pattern)) {
      const key = /^(?:cell|mobile)$/i.test(match[1]) ? 'mobilePhone' : /^(?:work|business)$/i.test(match[1]) ? 'workPhone' : 'homePhone';
      const ext = /(?:ext\.?|x)\s*(\d+)$/i.exec(match[2]);
      const base = ext ? match[2].slice(0, ext.index) : match[2];
      const value = formattedPhone(base) + (ext ? ` ext ${ext[1]}` : '');
      if (!contact[key]) contact[key] = value;
      else if (norm(contact[key]) !== norm(value)) issues.push('contact-field-conflict');
    }
    const joinedEmail = text.replace(/(@[A-Z0-9.-]*\.)\s+([A-Z]{2,})(?=\b)/gi, '$1$2').replace(/(@)\s+([A-Z0-9])/gi, '$1$2');
    const emailPattern = /[A-Z0-9.!#$%&'*+\/=?^_`{|}~-]+@[A-Z0-9](?:[A-Z0-9.-]*[A-Z0-9])?\.[A-Z]{2,}/gi;
    for (const email of joinedEmail.matchAll(emailPattern)) {
      const value = email[0].replace(/[.,;]+$/, '');
      if (!contact.email) contact.email = value;
      else if (norm(contact.email) !== norm(value)) issues.push('contact-field-conflict');
    }
    const remainder = joinedEmail.replace(pattern,' ').replace(emailPattern,' ').replace(/\bE-?mail\s*:\s*/gi,' ').replace(/[\s;,|/\u2010-\u2015_-]+/g,'');
    if (remainder) issues.push('contact-details-unreadable');
    return unique(issues);
  }

  function isSectionHeading(text) {
    return /^(?:(?:OTHER|ADDITIONAL|FINANCIAL|INSURANCE|PAYER|MEDICAL|PERSONAL|RESIDENT|MISCELLANEOUS|ADMISSION)\s+INFORMATION|ADVANCE\s+DIRECTIVES?|PHYSICIANS?|PROVIDERS?|SIGNATURES?|MEDICATIONS?|ALLERGIES|PHARMAC(?:Y|IES)|DIAGNOS(?:IS|ES)(?:\s+INFORMATION)?)(?:\s|$)/i.test(text);
  }

  function sectionEnd(row) {
    return row.items.length <= 2 && isSectionHeading(row.text);
  }

  function contactsHeading(text) {
    return /^CONTACTS(?:\s*\((?:continued|continuation)\)|\s+(?:continued|continuation))?$/i.test(text);
  }

  function continuationMarker(text) {
    return /^(?:(?:ADMISSION RECORD|CONTACTS)\s*(?:[-\u2013\u2014:]\s*)?\(?|--\s*)?(?:CONTINUED|CONTINUATION)\)?(?:\s*--)?$/i.test(text);
  }

  function knownFooter(row) {
    return row.items.every(item=>/^(?:Page\s+\d+(?:\s*(?:of|\/)\s*\d+)?|Fictional sample only\. No real people or facility\.|Fictional demonstration only)$/i.test(item.str) || /^(?:Printed|Generated)\s*:?\s*\d{1,2}\/\d{1,2}\/\d{2,4}(?:\s+\d{1,2}:\d{2}(?::\d{2})?(?:\s*[AP]M)?)?(?:\s*-\s*Confidential)?(?:\s*-\s*Page\s+\d+(?:\s+of\s+\d+)?)?$/i.test(item.str));
  }

  function readContacts(rows, record, pageHeight) {
    const section = rows.findIndex(r => contactsHeading(r.text));
    if (section < 0) return;
    let headerIndex = rows.findIndex((r, i) => i > section && i <= section + 4 && labels(r).some(l => l.kind === 'role') && labels(r).some(l => l.kind === 'name'));
    if (headerIndex < 0) { note(record, 'contacts-table-unreadable', 'The contacts section did not have a recognized contact table; review contacts in the source.', 'contacts'); return; }
    if (rows.slice(section + 1,headerIndex).some(row=>!continuationMarker(row.text) && !/^[-_\u2010-\u2015|\s]+$/.test(row.text))) note(record, 'contact-row-unreadable', 'A contacts row could not be resolved; review contacts in the source.', 'contacts');
    if (rows.filter(row=>contactsHeading(row.text)).length > 1) note(record, 'contacts-table-unreadable', 'The page has multiple contacts sections; review contacts in the source.', 'contacts');
    const body = [];
    // PDF coordinates start at the page top. The bottom 48 points are the
    // page footer, not contact-table data; legacy parser callers use Letter.
    const footerTop = (Number.isFinite(pageHeight) && pageHeight > 48 ? pageHeight : 792) - 48;
    for (const row of rows.slice(headerIndex + 1)) {
      if (sectionEnd(row) || /^(?:ADMISSION RECORD|-- Continued)/i.test(row.text)) break;
      if (row.y >= footerTop) {
        if (!knownFooter(row)) note(record, 'contact-row-unaccounted', 'Text near the page footer could not be separated safely from contacts; review the complete source.', 'contacts');
        continue;
      }
      if (/^Page \d/i.test(row.text)) break;
      body.push(row);
    }
    const margin = Math.min(...rows.filter(row=>row.y < footerTop).flatMap(row=>row.items.map(item=>item.x)));
    const cols = columns(rows[headerIndex], body.slice(0, 4), ['name', 'role', 'relationship', 'address', 'phoneEmail'], margin);
    if (['name', 'role', 'relationship', 'address', 'phoneEmail'].some(kind => cols.filter(col => col.kind === kind).length !== 1)) {
      note(record, 'contacts-table-unreadable', 'The contacts section did not have a recognized contact table; review contacts in the source.', 'contacts');
      return;
    }
    recordMetadata.get(record).contactsTables++;
    let contact = null, detailText = '', lastY = -Infinity;
    const flush = () => {
      if (!contact) return;
      const detailsIssues = readContactDetails(contact, detailText);
      contact.responsibleParty = /\bresponsible\s+party\b/i.test(contact.role);
      const recorded = value => !!tidy(value) && !/^[-\u2010-\u2015_]+$/.test(tidy(value));
      for (const code of detailsIssues) note(record,code,code === 'contact-field-conflict' ? 'Conflicting contact details appeared in one contact row; review that contact.' : 'A contact has unreadable phone or email details; review contacts in the source.','contacts');
      if (contact.email || contact.homePhone || contact.mobilePhone || contact.workPhone || recorded(contact.role) || recorded(contact.relationship)) record.contacts.push(contact);
      else if (recorded(contact.name) || recorded(contact.address)) note(record, 'contact-row-unreadable', 'A contacts row could not be resolved; review contacts in the source.', 'contacts');
      contact = null; detailText = '';
    };
    for (const row of body) {
      if (/^[-_\u2010-\u2015|\s]+$/.test(row.text)) continue;
      const data = {};
      for (const col of cols) data[col.kind] = cell(row, col);
      const name = data.name || '';
      const headerCells = cols.filter(col=>norm(data[col.kind]).replace(/\s+/g,'') === norm(col.label).replace(/\s+/g,''));
      const repeatedHeader = headerCells.length === cols.length;
      if (repeatedHeader) continue;
      if (headerCells.length >= 2) { note(record, 'contacts-table-unreadable', 'A repeated contacts header was incomplete; review contacts in the source.', 'contacts'); continue; }
      if (contact && row.y - lastY > 70 && name && !data.role && !data.relationship && !data.address && !data.phoneEmail) { note(record, 'contact-row-unreadable', 'A contacts row could not be resolved; review contacts in the source.', 'contacts'); break; }
      if (name) {
        const wrappedRole = contact && ((/\bresponsible$/i.test(contact.role) && /^party\b/i.test(data.role || '')) || (/\bemergency$/i.test(contact.role) && /^contact\b/i.test(data.role || '')));
        const wrappedName = contact && !data.relationship && row.y - lastY <= 14 && ((/,$/.test(contact.name) && !data.role && !data.phoneEmail) || wrappedRole);
        if (wrappedName) contact.name = tidy(contact.name + ' ' + name);
        else { flush(); contact = newContact(); contact.name = name; }
      }
      if (!contact && (data.role || data.relationship || data.phoneEmail)) { contact = newContact(); note(record, 'contact-name-missing', 'A contact has no readable name; review that contact.', 'contacts'); }
      if (!contact) { note(record, 'contact-row-unreadable', 'A contacts row could not be resolved; review contacts in the source.', 'contacts'); continue; }
      if (data.role) contact.role = tidy(contact.role + ' ' + data.role);
      if (data.relationship) contact.relationship = tidy(contact.relationship + ' ' + data.relationship);
      if (data.address) contact.address = tidy(contact.address + ' ' + data.address);
      if (data.phoneEmail) detailText = tidy(detailText + ' ' + data.phoneEmail);
      lastY = row.y;
    }
    flush();
  }

  function mergeRecord(target, source) {
    for (const field of ['lastName', 'firstName', 'residentId', 'campus', 'room', 'mailingAddress', 'previousAddress']) {
      if (!target[field]) target[field] = source[field];
      else if (source[field] && (field === 'residentId' ? tidy(target[field]) !== tidy(source[field]) : norm(target[field]) !== norm(source[field]))) note(source, 'resident-field-conflict', `Conflicting ${field} values appeared on repeated pages; review the source.`, field);
    }
    for (const contact of source.contacts) {
      const match = target.contacts.find(c => norm(c.name) === norm(contact.name) && norm(c.role) === norm(contact.role) && norm(c.relationship) === norm(contact.relationship));
      if (!match) target.contacts.push(contact);
      else for (const field of ['homePhone', 'mobilePhone', 'workPhone', 'email', 'address']) {
        if (!match[field]) match[field] = contact[field];
        else if (contact[field] && norm(match[field]) !== norm(contact[field])) note(source, 'contact-field-conflict', 'Conflicting contact details appeared on repeated pages; review that contact.', 'contacts');
      }
    }
    target.sourcePages = unique(target.sourcePages.concat(source.sourcePages));
    target.warnings = unique(target.warnings.concat(source.warnings));
    const targetMeta = recordMetadata.get(target), sourceMeta = recordMetadata.get(source);
    targetMeta.issues.push(...sourceMeta.issues); targetMeta.notes.push(...sourceMeta.notes); targetMeta.contactsTables += sourceMeta.contactsTables;
  }

  function parsePages(pages, options) {
    const records = [], warnings = [], recognizedPages = [], issues = [];
    const byId = new Map();
    let current = null;
    (Array.isArray(pages) ? pages : []).forEach((page, index) => {
      const pageNumber = Number.isInteger(page && page.pageNumber) && page.pageNumber > 0 ? page.pageNumber : index + 1;
      const rows = rowsFrom(page && page.items);
      if (!rows.length) { warnings.push(`Page ${pageNumber} has no readable text; scanned PDFs need a text layer.`); issues.push({code:'page-unreadable',severity:'error',pageNumber}); current = null; return; }
      const candidate = emptyRecord(pageNumber);
      const identified = readIdentity(rows, candidate);
      const title = rows.some(r => /^ADMISSION RECORD(?:\s|$)/i.test(r.text));
      const continuation = rows.some(r => continuationMarker(r.text));
      if (!identified) {
        if (current && continuation && (title || rows.some(r => contactsHeading(r.text)))) {
          readCampus(rows,candidate);
          if (candidate.campus && current.campus && norm(candidate.campus) !== norm(current.campus)) note(candidate, 'continuation-facility-conflict', 'A continuation page has a conflicting facility; review the source.', 'campus');
          const section = rows.findIndex(row=>contactsHeading(row.text));
          const prefix = section < 0 ? rows : rows.slice(0,section);
          if (section < 0 || prefix.some(row=>!/^ADMISSION RECORD(?:\s|$)/i.test(row.text) && !continuationMarker(row.text) && norm(row.text) !== norm(candidate.campus) && !sourceLabels(row).some(label=>label.kind === 'campus') && !/^(?:Printed\b|Generated\b|Page\s+\d\b|\d{1,2}[:/]\d)/i.test(row.text))) note(candidate, 'continuation-content-unrecognized', 'A continuation page has unrecognized content; review the complete source.', 'contacts');
          readContacts(rows, candidate, page && page.height); mergeRecord(current, candidate); recognizedPages.push(pageNumber);
        } else { warnings.push(`Page ${pageNumber} did not have a readable resident identity and was not attached to a resident.`); issues.push({code:'page-unrecognized',severity:'error',pageNumber}); current = null; }
        return;
      }
      recognizedPages.push(pageNumber);
      if (rows.filter(row=>{const ls=sourceLabels(row);return ls.some(label=>label.kind === 'residentId') && ls.some(label=>label.kind === 'name');}).length > 1) note(candidate, 'resident-identity-multiple', 'The page has multiple resident identity blocks; review the source.', 'residentId');
      if (!title) note(candidate, 'report-title-unrecognized', 'The page did not have a recognized Admission Record title; review the source.');
      readCampus(rows, candidate); readAddresses(rows, candidate, page && page.height); readContacts(rows, candidate, page && page.height);
      if (!candidate.residentId) note(candidate, 'resident-id-missing', 'Resident ID was not found; verify identity before combining files.', 'residentId');
      if (!candidate.lastName && !candidate.firstName) note(candidate, 'resident-name-missing', 'Resident name was not found; verify identity in the source.', 'name');
      const identity = candidate.residentId ? JSON.stringify([norm(candidate.campus),tidy(candidate.residentId)]) : '';
      const found = identity ? byId.get(identity) : continuation && current && norm(current.lastName) === norm(candidate.lastName) && norm(current.firstName) === norm(candidate.firstName) ? current : null;
      if (found) { mergeRecord(found, candidate); current = found; }
      else {
        candidate.key = identity ? `id:${identity}` : `page:${pageNumber}:${records.length + 1}`;
        candidate.warnings = unique(candidate.warnings); records.push(candidate); current = candidate;
        if (identity) byId.set(identity, candidate);
      }
    });
    if (!(Array.isArray(pages) && pages.length)) issues.push({code:'document-empty',severity:'error',pageNumber:0});
    for (const record of records) {
      const meta = recordMetadata.get(record);
      if (!meta.contactsTables) note(record, 'contacts-section-missing', 'A recognized contacts table was not found for this resident; contacts are unknown.', 'contacts');
      issues.push(...meta.issues);
      warnings.push(...meta.notes.map(entry => `Page ${entry.pageNumber}: ${entry.message}`));
      record.warnings = unique(record.warnings);
    }
    const distinctIssues = [...new Map(issues.map(issue => [JSON.stringify(issue),issue])).values()];
    return { records, warnings: unique(warnings), recognizedPages, issues:distinctIssues, complete:records.length > 0 && !distinctIssues.some(issue=>issue.severity === 'error') };
  }

  function assertComplete(result) {
    if (result && result.complete === true && Array.isArray(result.issues) && !result.issues.some(issue=>issue.severity === 'error') && Array.isArray(result.records) && result.records.length) return result;
    const pages = result && Array.isArray(result.issues) ? unique(result.issues.filter(issue=>issue.severity === 'error' && Number.isInteger(issue.pageNumber) && issue.pageNumber > 0).map(issue=>issue.pageNumber)).sort((a,b)=>a-b) : [];
    const error = new Error('The Admission Record could not be read completely' + (pages.length ? ` (page${pages.length === 1 ? '' : 's'} ${pages.join(', ')})` : '') + '. No records were imported. Use a complete searchable PCC Admission Record PDF.');
    error.code = 'ADMISSION_PARSE_INCOMPLETE';
    throw error;
  }

  const api = Object.freeze({ parsePages, assertComplete });
  root.AdmissionParser = api;
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
})(typeof globalThis !== 'undefined' ? globalThis : window);
