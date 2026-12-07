(function (root, factory) {
  'use strict';
  const api = factory(root);
  if (typeof module === 'object' && module.exports) module.exports = api;
  else root.AdmissionWorkbook = api;
})(typeof globalThis !== 'undefined' ? globalThis : this, function (root) {
  'use strict';

  const NO_COUNTY = '__no_county__';
  const NO_PREVIOUS_ADDRESS = '__no_previous_address__';
  const text = value => value == null ? '' : String(value);
  const hasPreviousAddress = record => {const address = text(record && record.previousAddress).replace(/\u00a0/g, ' ').replace(/\s+/g, ' ').trim();return !!address && !/^[-\u2010-\u2015_]+$/.test(address);};
  const displayName = record => [text(record.lastName), text(record.firstName)].filter(Boolean).join(', ') || 'Name not found';
  const value = (v, options) => Object.assign({v: v == null ? '' : v}, options || {});
  const countyMaps = new WeakMap();

  function countyApi(options) {
    const api = options && options.countyApi || root.AdmissionCounty;
    if (!api || typeof api.analyze !== 'function' || !Array.isArray(api.counties)) throw Error('The bundled county table is unavailable.');
    return api;
  }
  function countyMap(api) {
    if (!countyMaps.has(api)) countyMaps.set(api, new Map(api.counties.map(county => [county.fips, county])));
    return countyMaps.get(api);
  }
  function countyLabel(county) {
    return county ? county.name + (county.legacy ? ' (legacy reference)' : '') + ', ' + county.state : '';
  }
  function countySummary(records, options) {
    if (!Array.isArray(records)) throw TypeError('Residents must be a list.');
    const total = records.length;
    if (!total) return {total: 0, rows: []};
    const api = countyApi(options), catalog = countyMap(api), counts = new Map();
    let unassigned = 0, noPreviousAddress = 0;
    for (const record of records) {
      const info = api.analyze(record), county = info.assigned && catalog.get(info.countyFips);
      if (!county) { if (hasPreviousAddress(record)) unassigned++; else noPreviousAddress++; continue; }
      counts.set(county.fips, (counts.get(county.fips) || 0) + 1);
    }
    const rows = [...counts].map(([fips, count]) => ({key: fips, fips, label: countyLabel(catalog.get(fips)), count, percent: Math.round(count * 100 / total), unassigned: false}));
    rows.sort((a, b) => b.count - a.count || a.label.localeCompare(b.label));
    if (unassigned) rows.push({key: NO_COUNTY, fips: '', label: 'County not assigned', count: unassigned, percent: Math.round(unassigned * 100 / total), unassigned: true});
    if (noPreviousAddress) rows.push({key: NO_PREVIOUS_ADDRESS, fips: '', label: 'No previous address', count: noPreviousAddress, percent: Math.round(noPreviousAddress * 100 / total), unassigned: true});
    return {total, rows};
  }
  function candidateLabel(candidate) {
    let share = '';
    if (Number.isFinite(candidate.share)) {
      const percent = candidate.share > 0 && candidate.share < 0.01 ? '<0.01'
        : candidate.share < 100 && candidate.share > 99.99 ? '>99.99'
        : new Intl.NumberFormat('en-US', {maximumFractionDigits: 2}).format(candidate.share);
      share = ' (' + percent + '% residential addresses)';
    }
    return countyLabel(candidate) + share;
  }
  function sheet(name, widths, subtitle, headers, rows, building, generated) {
    return {name, widths, list: true, headers: [5], groupRows: [], rowHeights: {1: 24, 2: 18, 3: 18, 4: 18, 5: 31}, rows: [
      [value(building + ' \u00b7 ' + name, {kind: 'title'})],
      [value(subtitle, {kind: 'meta', tone: 'muted'})],
      [value('Generated ' + generated, {kind: 'meta', tone: 'muted'})],
      [], headers.map(v => value(v, {kind: 'header'})),
      ...rows.map(row => row.map(v => value(v)))
    ]};
  }
  function buildModel(records, options) {
    if (!Array.isArray(records)) throw TypeError('Residents must be a list.');
    options = options || {};
    const api = countyApi(options), catalog = countyMap(api);
    const workflows = options.contactWorkflows || root.AdmissionContactWorkflows;
    if (!workflows || typeof workflows.contactCoverage !== 'function') throw Error('The contact rules are unavailable.');
    const sorted = records.slice().sort((a, b) => displayName(a).localeCompare(displayName(b)) || text(a.residentId).localeCompare(text(b.residentId)));
    const building = text(options.building).trim() || 'Building', sample = options.sample === true;
    const generatedAt = options.generatedAt === undefined ? new Date() : new Date(options.generatedAt);
    if (!Number.isFinite(generatedAt.getTime())) throw Error('The workbook date is invalid.');
    const generated = generatedAt.toLocaleString('en-US', {month: 'short', day: 'numeric', year: 'numeric', hour: 'numeric', minute: '2-digit'});
    const stamp = generatedAt.getFullYear() + '-' + String(generatedAt.getMonth() + 1).padStart(2, '0') + '-' + String(generatedAt.getDate()).padStart(2, '0');
    const filename = building.replace(/\s+/g, '-').replace(/[<>:"/\\|?*\x00-\x1F]/g, '-') + '-Resident-Directory-' + stamp + (sample ? '-Fictional-Sample' : '') + '.xlsx';
    const residents = [], contacts = [], gaps = [];
    for (const record of sorted) {
      const info = api.analyze(record), assigned = info.assigned && catalog.get(info.countyFips);
      const county = assigned ? countyLabel(assigned) : info.status === 'split' ? 'Split ZIP: needs confirmation' : 'County not matched';
      const name = displayName(record), room = text(record.room), id = text(record.residentId);
      const recordContacts = Array.isArray(record.contacts) ? record.contacts : [];
      residents.push([name, room, id, text(record.previousAddress), text(info.zip), !assigned && !hasPreviousAddress(record) ? 'No previous address' : county, (info.zipCandidates || info.candidates || []).map(candidateLabel).join('; '), text(record.campus), text(record.mailingAddress)]);
      if (!workflows.contactCoverage(record).responsibleParty) gaps.push([name, room, '', '', 'Responsible party']);
      for (const contact of recordContacts) {
        contacts.push([name, room, id, county, text(contact.name), text(contact.relationship), text(contact.role), text(contact.mobilePhone), text(contact.homePhone), text(contact.workPhone), text(contact.email), text(contact.address)]);
        const coverage = workflows.contactCoverage({contacts: [contact]});
        if (!coverage.phoneRecorded || !coverage.emailRecorded) gaps.push([name, room, text(contact.name), text(contact.relationship), !coverage.phoneRecorded && !coverage.emailRecorded ? 'Phone, email' : !coverage.phoneRecorded ? 'Phone' : 'Email']);
      }
    }
    const residentCount = sorted.length, contactCount = contacts.length;
    const summary = countySummary(sorted, {countyApi: api});
    const residentSheet = sheet('Residents', [24, 11, 12, 34, 8, 24, 44, 20, 34], 'Resident Directory \u00b7 ' + residentCount + ' residents \u00b7 county from the previous address',
      ['Resident', 'Room / bed', 'Resident ID', 'Previous address', 'ZIP', 'County', 'Possible ZIP counties', 'Facility in report', 'Mailing address'], residents, building, generated);
    const contactSheet = sheet('Contacts', [24, 11, 12, 24, 18, 15, 20, 16, 16, 14, 32, 36], 'Resident Directory \u00b7 ' + contactCount + ' contacts for ' + residentCount + ' residents',
      ['Resident', 'Room / bed', 'Resident ID', 'County', 'Contact name', 'Relationship', 'Recorded role', 'Mobile phone', 'Home phone', 'Work phone', 'Email', 'Contact address'], contacts, building, generated);
    const gapSheet = sheet('Contact gaps', [24, 11, 20, 15, 22], 'Resident Directory \u00b7 contacts missing a phone or email, and residents with no responsible party',
      ['Resident', 'Room / bed', 'Contact', 'Relationship', 'Missing'], gaps, building, generated);
    const summarySheet = sheet('Summary', [40, 14, 16], 'Resident Directory \u00b7 ' + residentCount + ' residents \u00b7 ' + contactCount + ' contacts', ['County', 'Residents', '% of residents'], [], building, generated);
    summarySheet.list = false;
    summarySheet.rowHeights[5] = 18;
    summarySheet.rows[4][1].align = summarySheet.rows[4][2].align = 'right';
    const totalRow = 6 + summary.rows.length, assignedCount = summary.rows.filter(row => !row.unassigned).length;
    const residentEnd = Math.max(6, residentCount + 5), gapEnd = Math.max(6, gaps.length + 5);
    summary.rows.forEach((row, index) => {
      const number = 6 + index, tone = row.unassigned ? 'wine' : 'ink';
      const countFormula = row.key === NO_COUNTY ? 'B' + totalRow + (assignedCount ? '-SUM(B6:B' + (5 + assignedCount) + ')' : '') + '-COUNTIF(Residents!$F$6:$F$' + residentEnd + ',"No previous address")'
        : 'COUNTIF(Residents!$F$6:$F$' + residentEnd + ',A' + number + ')';
      summarySheet.rows.push([value(row.label, {tone}), value(row.count, {f: countFormula, tone, align: 'right'}),
        value(residentCount ? row.count / residentCount : 0, {f: 'IF($B$' + totalRow + '=0,0,B' + number + '/$B$' + totalRow + ')', tone, format: 'percent', align: 'right'})]);
    });
    summarySheet.rows.push([value('Total', {bold: true}), value(residentCount, {f: 'COUNTA(Residents!$A$6:$A$' + residentEnd + ')', bold: true, align: 'right'}),
      value(residentCount ? 1 : 0, {f: 'IF($B$' + totalRow + '=0,0,B' + totalRow + '/$B$' + totalRow + ')', bold: true, format: 'percent', align: 'right'})]);
    summarySheet.groupRows.push(totalRow);
    summarySheet.rows.push([], [value('Contact gaps', {kind: 'section'})]);
    summarySheet.rowHeights[totalRow + 2] = 20;
    const gapHeader = summarySheet.rows.length + 1;
    summarySheet.headers.push(gapHeader);
    summarySheet.rows.push([value('Gap', {kind: 'header'}), value('Count', {kind: 'header', align: 'right'})]);
    const gapRange = "'Contact gaps'!$E$6:$E$" + gapEnd;
    [['Residents with no responsible party', 'Responsible party', gaps.filter(row => row[4] === 'Responsible party').length],
      ['Contacts with no phone', '*hone*', gaps.filter(row => /phone/i.test(row[4])).length],
      ['Contacts with no email', '*mail*', gaps.filter(row => /email/i.test(row[4])).length]].forEach(([label, match, count]) => {
        summarySheet.rows.push([value(label), value(count, {f: 'COUNTIF(' + gapRange + ',"' + match + '")', align: 'right'})]);
      });
    return {building, sample, generatedAt: generatedAt.toISOString(), filename, residentCount, contactCount, countySummary: summary,
      sheets: [summarySheet, residentSheet, contactSheet, gapSheet]};
  }

  /* As in Falls writeFallsWorkbook, SheetJS CE supplies the ZIP package while
     worksheet/styles OOXML is written explicitly. CE does not retain cell styles.
     Only generated Summary descriptors carry formulas; imported values are text. */
  function write(model) {
    const XLSX = root.XLSX;
    if (!XLSX || XLSX.version !== '0.20.3' || !XLSX.CFB) throw Error('The bundled workbook library is unavailable.');
    const sheets = model.sheets, wb = XLSX.utils.book_new(), enc = new TextEncoder(), dec = new TextDecoder();
    const ns = 'http://schemas.openxmlformats.org/spreadsheetml/2006/main';
    const xml = v => text(v).replace(/[\x00-\x08\x0B\x0C\x0E-\x1F]/g, '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
    const cell = v => v && typeof v === 'object' ? v : value(v);
    for (const s of sheets) XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet(s.rows.map(row => row.map(v => cell(v).v))), s.name);
    const zip = XLSX.CFB.read(new Uint8Array(XLSX.write(wb, {type: 'array', bookType: 'xlsx'})), {type: 'array'});
    const colors = {ink: '17201D', muted: '5B6661', wine: 'B8355A'}, fonts = [], styles = [], fontKeys = new Map(), styleKeys = new Map();
    function font(v) {
      const kind = v.kind || 'body', tone = v.tone || 'ink', bold = kind === 'header' || v.bold === true, key = [kind, tone, bold].join(':');
      if (fontKeys.has(key)) return fontKeys.get(key);
      const id = fonts.length;
      fonts.push('<font><sz val="' + (kind === 'title' ? 16 : kind === 'section' ? 12 : 10) + '"/><color rgb="FF' + colors[tone] + '"/><name val="' + (kind === 'title' || kind === 'section' ? 'Georgia' : 'Arial') + '"/>' + (bold ? '<b/>' : '') + '</font>');
      fontKeys.set(key, id);return id;
    }
    function style(v, group) {
      const f = font(v), numeric = v.align === 'left' ? false : v.align === 'right' || typeof v.v === 'number';
      const format = v.format === 'percent' ? 9 : 0, border = v.kind === 'header' ? 1 : group ? 2 : 0;
      const key = [f, format, border, numeric, v.kind || 'body'].join(':');
      if (styleKeys.has(key)) return styleKeys.get(key);
      const id = styles.length;
      styles.push('<xf numFmtId="' + format + '" fontId="' + f + '" fillId="0" borderId="' + border + '" xfId="0" applyFont="1" applyAlignment="1" applyBorder="1"' + (format ? ' applyNumberFormat="1"' : '') + '><alignment horizontal="' + (numeric ? 'right' : 'left') + '" vertical="' + (v.kind === 'header' ? 'bottom' : 'top') + '" wrapText="' + (['title', 'meta', 'section'].includes(v.kind) ? 0 : 1) + '"/></xf>');
      styleKeys.set(key, id);return id;
    }
    style(value(''), false);
    sheets.forEach((s, index) => {
      const max = s.widths.length, last = XLSX.utils.encode_col(max - 1) + s.rows.length, header = s.headers[0];
      const rows = s.rows.map((row, r) => {
        const height = s.rowHeights && s.rowHeights[r + 1] || row.reduce((h, v, c) => {
          v = cell(v);const lines = text(v.v).split('\n').reduce((n, line) => n + Math.max(1, Math.ceil(line.length / ((s.widths[c] || 20) * 1.12))), 0);
          return Math.max(h, v.kind === 'title' ? 24 : v.kind === 'meta' ? 18 : v.kind === 'section' ? 20 : 13 * lines + 5);
        }, 18);
        return '<row r="' + (r + 1) + '" ht="' + height + '" customHeight="1">' + row.map((raw, c) => {
          const v = cell(raw), id = style(v, (s.groupRows || []).includes(r + 1)), address = XLSX.utils.encode_cell({r, c});
          if (v.f !== undefined) {
            if (s.name !== 'Summary' || typeof v.f !== 'string' || typeof v.v !== 'number' || !Number.isFinite(v.v)) throw Error('A workbook formula is invalid.');
            return '<c r="' + address + '" s="' + id + '"><f>' + xml(v.f) + '</f><v>' + v.v + '</v></c>';
          }
          return '<c r="' + address + '" s="' + id + '"' + (typeof v.v === 'number' ? '><v>' + v.v + '</v>' : ' t="inlineStr"><is><t xml:space="preserve">' + xml(v.v) + '</t></is>') + '</c>';
        }).join('') + '</row>';
      }).join('');
      const views = '<sheetView workbookViewId="0" showGridLines="0">' + (s.list ? '<pane ySplit="' + header + '" topLeftCell="A' + (header + 1) + '" activePane="bottomLeft" state="frozen"/><selection pane="bottomLeft" activeCell="A' + (header + 1) + '" sqref="A' + (header + 1) + '"/>' : '') + '</sheetView>';
      const content = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><worksheet xmlns="' + ns + '"><sheetPr><pageSetUpPr fitToPage="1"/></sheetPr><dimension ref="A1:' + last + '"/><sheetViews>' + views + '</sheetViews><sheetFormatPr defaultRowHeight="18"/><cols>' + s.widths.map((w, c) => '<col min="' + (c + 1) + '" max="' + (c + 1) + '" width="' + w + '" customWidth="1"/>').join('') + '</cols><sheetData>' + rows + '</sheetData>' + (s.list ? '<autoFilter ref="A' + header + ':' + last + '"/>' : '') + '<printOptions gridLines="0"/><pageMargins left="0.3" right="0.3" top="0.4" bottom="0.4" header="0.2" footer="0.2"/><pageSetup paperSize="9" orientation="landscape" fitToWidth="1" fitToHeight="' + (s.name === 'Summary' ? 1 : 0) + '"/></worksheet>';
      XLSX.CFB.utils.cfb_add(zip, '/xl/worksheets/sheet' + (index + 1) + '.xml', enc.encode(content));
    });
    const styleXml = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><styleSheet xmlns="' + ns + '"><numFmts count="0"/><fonts count="' + fonts.length + '">' + fonts.join('') + '</fonts><fills count="2"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill></fills><borders count="3"><border><left/><right/><top/><bottom/><diagonal/></border><border><left/><right/><top/><bottom style="thin"><color rgb="FF3F6170"/></bottom><diagonal/></border><border><left/><right/><top style="thin"><color rgb="FFD6E3E6"/></top><bottom/><diagonal/></border></borders><cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs><cellXfs count="' + styles.length + '">' + styles.join('') + '</cellXfs><cellStyles count="1"><cellStyle name="Normal" xfId="0" builtinId="0"/></cellStyles></styleSheet>';
    XLSX.CFB.utils.cfb_add(zip, '/xl/styles.xml', enc.encode(styleXml));
    const bookPath = '/xl/workbook.xml';let book = dec.decode(XLSX.CFB.find(zip, bookPath).content);
    const names = '<definedNames>' + sheets.map((s, i) => {
      if (!s.list) return '';
      const name = "'" + s.name.replace(/'/g, "''") + "'", last = '$' + XLSX.utils.encode_col(s.widths.length - 1) + '$' + s.rows.length;
      return '<definedName name="_xlnm._FilterDatabase" localSheetId="' + i + '" hidden="1">' + xml(name + '!$A$' + s.headers[0] + ':' + last) + '</definedName><definedName name="_xlnm.Print_Titles" localSheetId="' + i + '">' + xml(name + '!$' + s.headers[0] + ':$' + s.headers[0]) + '</definedName>';
    }).join('') + '</definedNames>';
    book = book.replace(/<definedNames[\s\S]*?<\/definedNames>/, '').replace(/<calcPr\b[^>]*\/>|<calcPr\b[^>]*>[\s\S]*?<\/calcPr>/g, '').replace('</workbook>', names + '<calcPr calcMode="auto" fullCalcOnLoad="1"/></workbook>');
    XLSX.CFB.utils.cfb_add(zip, bookPath, enc.encode(book));
    return new Uint8Array(XLSX.CFB.write(zip, {type: 'array', fileType: 'zip', compression: true}));
  }
  return Object.freeze({NO_COUNTY, NO_PREVIOUS_ADDRESS, hasPreviousAddress, countySummary, buildModel, write});
});
