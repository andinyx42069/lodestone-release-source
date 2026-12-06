(function (root) {
  'use strict';

  const tidy = value => String(value == null ? '' : value).replace(/\u00a0/g, ' ').replace(/\s+/g, ' ').trim();
  const norm = value => tidy(value).toLowerCase();
  const unique = values => [...new Set(values)];
  const labelPattern = /Resident\s*(?:Name|#|ID|Number)|Medical\s*Record\s*(?:#|Number)|Preferred\s*Name|Original\s*(?:Admission|Admit)\s*Date|(?:Admission|Admit|Discharge)\s*Date|Room\s*(?:\/|-)\s*Bed|Room(?:\s*#)?|Unit|Birth\s*date|Date\s*of\s*Birth|DOB|Sex|Gender|Age|Marital\s*Status|Religion|Race|Occupation|Primary\s*Lang(?:uage)?|Admitted\s*From|Contact\s*Type|Relationship|Phone\s*\/\s*Email|Previous\s*(?:address|Phone\s*#?)|Legal\s*Mailing\s*address|Mailing\s*Address|Campus|Facility|Address|Name/gi;

  function kind(label) {
    const s = norm(label).replace(/\s+/g, '');
    if (/^(?:resident(?:#|id|number)|medicalrecord(?:#|number))$/.test(s)) return 'residentId';
    if (s === 'residentname' || s === 'name') return 'name';
    if (s === 'preferredname') return 'preferred';
    if (/^(?:room|room#|room\/bed|room-bed)$/.test(s)) return 'room';
    if (s === 'unit') return 'unit';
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
  function columns(header, following, wanted) {
    const hs = labels(header).filter(h => !wanted || wanted.includes(h.kind)).sort((a, b) => a.x - b.x);
    if (!hs.length) return [];
    const candidates = following.flatMap(r => r.items).filter(i => i.x < hs[0].center && !/^[-_]+$/.test(i.str));
    let edge = candidates.length ? Math.min(...candidates.map(i => i.x)) : Math.max(0, hs[0].x - 8);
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
    return { key: '', lastName: '', firstName: '', residentId: '', campus: '', room: '', mailingAddress: '', previousAddress: '', contacts: [], sourcePages: [pageNumber], warnings: [] };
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
      record.warnings.push('Resident name did not use the expected Last, First format; review the name.');
    }
  }

  function readIdentity(rows, record) {
    const index = rows.findIndex(r => { const ks = labels(r).map(l => l.kind); return ks.includes('residentId') && ks.includes('name'); });
    if (index < 0) return false;
    const header = rows[index], next = rows[index + 1];
    if (!next || next.y - header.y > 35) return false;
    const cols = columns(header, rows.slice(index + 1, index + 3));
    for (const col of cols) {
      const value = cell(next, col);
      if (col.kind === 'name') setName(record, value);
      if (col.kind === 'residentId') record.residentId = tidy(value.replace(/^(?:Resident\s*(?:#|ID)|Medical\s*Record\s*#)\s*:\s*/i, ''));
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

  function readAddresses(rows, record) {
    const index = rows.findIndex(r => labels(r).some(l => l.kind === 'previousAddress' || l.kind === 'mailingAddress'));
    if (index < 0) return;
    const following = [];
    for (const row of rows.slice(index + 1, index + 5)) {
      const rowLabels = labels(row);
      if (rowLabels.length > 1 || rowLabels.some(l => ['role', 'relationship', 'phoneEmail'].includes(l.kind)) || /^(?:CONTACTS|ADMISSION RECORD)/i.test(row.text)) break;
      following.push(row);
    }
    const cols = columns(rows[index], following);
    // A five-digit house number is not a ZIP. End a column only on its own
    // terminal state + postal code, including city/state lines split by wrapping.
    const postalLineEnd = /(?:^|[\s,])(?:AL|AK|AZ|AR|CA|CO|CT|DE|DC|FL|GA|HI|ID|IL|IN|IA|KS|KY|LA|ME|MD|MA|MI|MN|MS|MO|MT|NE|NV|NH|NJ|NM|NY|NC|ND|OH|OK|OR|PA|RI|SC|SD|TN|TX|UT|VT|VA|WA|WV|WI|WY|AS|GU|MP|PR|VI|AA|AE|AP)[\s,.]+\d{5}(?:-?\d{4})?[\s,.]*$/i;
    for (const col of cols) {
      if (col.kind !== 'previousAddress' && col.kind !== 'mailingAddress') continue;
      const parts = [];
      for (const row of following) {
        const value = cell(row, col);
        if (value) parts.push(value);
        if (postalLineEnd.test(value)) break;
      }
      record[col.kind] = tidy(parts.join(' '));
    }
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
    for (const match of text.matchAll(pattern)) {
      const key = /^(?:cell|mobile)$/i.test(match[1]) ? 'mobilePhone' : /^(?:work|business)$/i.test(match[1]) ? 'workPhone' : 'homePhone';
      if (!contact[key]) {
        const ext = /(?:ext\.?|x)\s*(\d+)$/i.exec(match[2]);
        const base = ext ? match[2].slice(0, ext.index) : match[2];
        contact[key] = formattedPhone(base) + (ext ? ` ext ${ext[1]}` : '');
      }
    }
    const joinedEmail = text.replace(/(@[A-Z0-9.-]*\.)\s+([A-Z]{2,})(?=\b)/gi, '$1$2').replace(/(@)\s+([A-Z0-9])/gi, '$1$2');
    const email = /[A-Z0-9.!#$%&'*+\/=?^_`{|}~-]+@[A-Z0-9](?:[A-Z0-9.-]*[A-Z0-9])?\.[A-Z]{2,}/i.exec(joinedEmail);
    if (email && !contact.email) contact.email = email[0].replace(/[.,;]+$/, '');
  }

  function isSectionHeading(text) {
    return /^(?:(?:OTHER|ADDITIONAL|FINANCIAL|INSURANCE|PAYER|MEDICAL|PERSONAL|RESIDENT|MISCELLANEOUS|ADMISSION)\s+INFORMATION|ADVANCE\s+DIRECTIVES?|PHYSICIANS?|PROVIDERS?|SIGNATURES?|MEDICATIONS?|ALLERGIES|PHARMAC(?:Y|IES)|DIAGNOS(?:IS|ES)(?:\s+INFORMATION)?)(?:\s|$)/i.test(text);
  }

  function sectionEnd(row) {
    return row.items.length <= 2 && isSectionHeading(row.text);
  }

  function readContacts(rows, record, pageHeight) {
    const section = rows.findIndex(r => /^CONTACTS(?:\s|$)/i.test(r.text));
    if (section < 0) return;
    let headerIndex = rows.findIndex((r, i) => i > section && i <= section + 4 && labels(r).some(l => l.kind === 'role') && labels(r).some(l => l.kind === 'name'));
    if (headerIndex < 0) { record.warnings.push('The contacts section did not have a recognized contact table; review contacts in the source.'); return; }
    const body = [];
    // PDF coordinates start at the page top. The bottom 48 points are the
    // page footer, not contact-table data; legacy parser callers use Letter.
    const footerTop = (Number.isFinite(pageHeight) && pageHeight > 48 ? pageHeight : 792) - 48;
    for (const row of rows.slice(headerIndex + 1)) {
      if (row.y >= footerTop) break;
      if (sectionEnd(row) || /^(?:ADMISSION RECORD|-- Continued|Page \d)/i.test(row.text)) break;
      body.push(row);
    }
    const cols = columns(rows[headerIndex], body.slice(0, 4), ['name', 'role', 'relationship', 'address', 'phoneEmail']);
    let contact = null, detailText = '', lastY = -Infinity;
    const flush = () => {
      if (!contact) return;
      readContactDetails(contact, detailText);
      contact.responsibleParty = /\bresponsible\s+party\b/i.test(contact.role);
      const recorded = value => !!tidy(value) && !/^[-\u2010-\u2015_]+$/.test(tidy(value));
      if (contact.email || contact.homePhone || contact.mobilePhone || contact.workPhone || recorded(contact.role) || recorded(contact.relationship)) record.contacts.push(contact);
      contact = null; detailText = '';
    };
    for (const row of body) {
      const data = {};
      for (const col of cols) data[col.kind] = cell(row, col);
      const name = data.name || '';
      const repeatedHeader = labels(row).some(l => l.kind === 'role') && labels(row).some(l => l.kind === 'name');
      if (repeatedHeader) continue;
      if (contact && row.y - lastY > 70 && name && !data.role && !data.relationship && !data.address && !data.phoneEmail) break;
      if (name) {
        const wrappedName = contact && !data.role && !data.relationship && !data.phoneEmail && row.y - lastY <= 14 && /,$/.test(contact.name);
        if (wrappedName) contact.name = tidy(contact.name + ' ' + name);
        else { flush(); contact = newContact(); contact.name = name; }
      }
      if (!contact && (data.role || data.relationship || data.phoneEmail)) { contact = newContact(); record.warnings.push('A contact has no readable name; review that contact.'); }
      if (!contact) continue;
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
      else if (source[field] && norm(target[field]) !== norm(source[field])) target.warnings.push(`Conflicting ${field} values appeared on repeated pages; review the source.`);
    }
    for (const contact of source.contacts) {
      const match = target.contacts.find(c => norm(c.name) === norm(contact.name) && norm(c.role) === norm(contact.role) && norm(c.relationship) === norm(contact.relationship));
      if (!match) target.contacts.push(contact);
      else for (const field of ['homePhone', 'mobilePhone', 'workPhone', 'email', 'address']) {
        if (!match[field]) match[field] = contact[field];
        else if (contact[field] && norm(match[field]) !== norm(contact[field])) target.warnings.push('Conflicting contact details appeared on repeated pages; review that contact.');
      }
    }
    target.sourcePages = unique(target.sourcePages.concat(source.sourcePages));
    target.warnings = unique(target.warnings.concat(source.warnings));
  }

  function parsePages(pages, options) {
    const records = [], warnings = [], recognizedPages = [];
    const byId = new Map();
    let current = null;
    (Array.isArray(pages) ? pages : []).forEach((page, index) => {
      const pageNumber = Number.isInteger(page && page.pageNumber) && page.pageNumber > 0 ? page.pageNumber : index + 1;
      const rows = rowsFrom(page && page.items);
      if (!rows.length) { warnings.push(`Page ${pageNumber} has no readable text; scanned PDFs need a text layer.`); return; }
      const candidate = emptyRecord(pageNumber);
      const identified = readIdentity(rows, candidate);
      const title = rows.some(r => /^ADMISSION RECORD(?:\s|$)/i.test(r.text));
      const continuation = rows.some(r => /continued|continuation/i.test(r.text));
      if (!identified) {
        if (current && continuation && (title || rows.some(r => /^CONTACTS$/i.test(r.text)))) {
          readContacts(rows, candidate, page && page.height); mergeRecord(current, candidate); recognizedPages.push(pageNumber);
        } else warnings.push(`Page ${pageNumber} did not have a readable resident identity and was not attached to a resident.`);
        return;
      }
      recognizedPages.push(pageNumber);
      readCampus(rows, candidate); readAddresses(rows, candidate); readContacts(rows, candidate, page && page.height);
      if (!candidate.residentId) candidate.warnings.push('Resident ID was not found; verify identity before combining files.');
      const identity = candidate.residentId ? `${norm(candidate.campus)}|${norm(candidate.residentId)}` : '';
      const found = identity ? byId.get(identity) : continuation && current && norm(current.lastName) === norm(candidate.lastName) && norm(current.firstName) === norm(candidate.firstName) ? current : null;
      if (found) { mergeRecord(found, candidate); current = found; }
      else {
        candidate.key = identity ? `id:${identity}` : `page:${pageNumber}:${records.length + 1}`;
        candidate.warnings = unique(candidate.warnings); records.push(candidate); current = candidate;
        if (identity) byId.set(identity, candidate);
      }
    });
    return { records, warnings: unique(warnings), recognizedPages };
  }

  const api = Object.freeze({ parsePages });
  root.AdmissionParser = api;
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
})(typeof globalThis !== 'undefined' ? globalThis : window);
