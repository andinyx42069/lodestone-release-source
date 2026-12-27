import { buildPrnReport } from './prnMedicationAudit.js';
import { parseReportMetadata } from './reportMetadata.js';
import { collapseWhitespace } from './normalize.js';
const TITLE = 'PRN Medication Audit Report';
const LABELS = ['Administered PRN Schedule', 'Administered Date', 'Administered By', 'Follow-up Status'];
const MONTH = '(?:Jan(?:uary)?|Feb(?:ruary)?|Mar(?:ch)?|Apr(?:il)?|May|Jun(?:e)?|Jul(?:y)?|Aug(?:ust)?|Sep(?:tember)?|Oct(?:ober)?|Nov(?:ember)?|Dec(?:ember)?)';
const DATE = `(?:\\d{1,2}/\\d{1,2}/\\d{4}|\\d{4}-\\d{2}-\\d{2}|${MONTH}\\.?\\s+\\d{1,2},?\\s+\\d{4})`;
const TIME = '(?:\\s+\\d{1,2}:\\d{2}(?::\\d{2})?(?:\\s*[AP]M)?)?';
const RANGE = new RegExp(`^(${DATE})\\s*(?:-|\\u2013|to|through)\\s*(${DATE})$`, 'i');
const STAMP = /^(\d{1,2})\/(\d{1,2})\/(\d{4})\s+(\d{1,2}):(\d{2})$/;
const RESIDENT = /^([^(),]+,\s*[^()]+?)\s+\(([^()\s]+)\)$/;
/**
 * Resolve only complete, independently identified PRN pages. Coverage is a
 * printed header interval, never the span of administration/order dates.
 * Every page is validated before any canonical records or identity escape.
 * Diagnostics intentionally contain no source text, identities or filenames.
 */
export function resolvePrnGeometry(document) {
    const diagnostics = [];
    const pages = [];
    const allRows = [];
    const headers = [];
    const context = { pageNumber: 0 };
    const fail = (pageNumber, code) => { diagnostics.push({ code: `prn-geometry.${code}`, severity: 'error', pageNumber }); };
    if (!Number.isInteger(document.pageCount) || document.pageCount < 1 || document.pages.length !== document.pageCount)
        fail(0, 'page-count');
    for (const [index, page] of document.pages.entries()) {
        const start = diagnostics.length;
        let header;
        let rows = [];
        if (page.pageNumber !== index + 1 || !validPage(page))
            fail(index + 1, 'invalid-page');
        else {
            const items = page.textItems.filter(item => collapseWhitespace(item.text)).map(item => ({ ...item, text: collapseWhitespace(item.text), leadingSpace: /^\s/.test(item.text), trailingSpace: /\s$/.test(item.text) }));
            const lines = toLines(items);
            header = readHeader(items, lines, page, document.pageCount, code => fail(page.pageNumber, code));
            if (header) {
                headers.push(header);
                const signature = JSON.stringify([header.metadata, header.user, page.width, header.columns?.map(item => item.x), header.orderStatus?.x, header.medication?.x, header.medicationClassCaption, header.dateCaption, header.emptyNumberSlot]);
                if (context.pageNumber && context.signature !== signature)
                    fail(page.pageNumber, 'column-header-conflict');
                if (context.pageNumber !== page.pageNumber - 1 || context.signature !== signature)
                    context.resident = undefined;
                rows = header.layout === 'pcc-columns'
                    ? readColumns(items, header, page, context, code => fail(page.pageNumber, code))
                    : readVertical(lines, header, code => fail(page.pageNumber, code));
                context.signature = signature;
                context.pageNumber = page.pageNumber;
                for (const row of rows) {
                    const date = row.administeredDateTimeIso.slice(0, 10);
                    if (!header.metadata.coverage || date < header.metadata.coverage.from || date > header.metadata.coverage.to)
                        fail(page.pageNumber, 'administration-outside-coverage');
                }
            }
        }
        pages.push({ pageNumber: page.pageNumber, layout: header?.layout ?? 'unresolved', rowCount: rows.length, status: start === diagnostics.length ? 'parsed' : 'rejected' });
        allRows.push(...rows);
    }
    if (headers.length !== document.pages.length)
        fail(0, 'incomplete-document');
    if (headers.length) {
        const identity = (header) => JSON.stringify([header.metadata, header.user]);
        if (new Set(headers.map(identity)).size !== 1)
            fail(0, 'header-conflict');
        if (new Set(headers.map(header => header.layout)).size !== 1)
            fail(0, 'mixed-layout');
    }
    if (!allRows.length)
        fail(0, 'rows-unresolved');
    const residents = new Map();
    for (const row of allRows) {
        const name = row.residentName.toLowerCase(), previous = residents.get(row.residentKey);
        if (previous && previous !== name)
            fail(0, 'resident-identity-conflict');
        residents.set(row.residentKey, name);
    }
    if (diagnostics.length)
        return { status: 'rejected', metadata: {}, report: buildPrnReport([]), diagnostics, pages };
    allRows.forEach((row, index) => { row.rowIndex = index + 1; });
    return { status: 'parsed', metadata: headers[0].metadata, report: buildPrnReport(allRows), diagnostics, pages };
}
function validPage(page) {
    return Number.isFinite(page.width) && page.width > 0 && Number.isFinite(page.height) && page.height > 0 && page.rotation % 360 === 0 &&
        new Set(page.textItems.map(item => item.id)).size === page.textItems.length &&
        page.textItems.every(item => item.pageNumber === page.pageNumber && typeof item.text === 'string' &&
            typeof item.id === 'string' && item.id.trim().length > 0 &&
            [item.x, item.y, item.width, item.height, item.rotation].every(Number.isFinite) && item.width >= 0 && item.height >= 0 &&
            item.x >= -1 && item.y >= -1 && item.x <= page.width + 1 && item.y <= page.height + 1 && Math.abs(item.rotation % 360) <= 2);
}
function toLines(items) {
    const lines = [];
    for (const item of [...items].sort((a, b) => a.y - b.y || a.x - b.x)) {
        let line = lines.find(candidate => Math.abs(candidate.y - item.y) <= 3);
        if (!line) {
            line = { y: item.y, items: [], text: '' };
            lines.push(line);
        }
        line.items.push(item);
    }
    for (const line of lines) {
        line.items.sort((a, b) => a.x - b.x);
        let previous;
        for (const item of line.items) {
            if (previous && (previous.trailingSpace || item.leadingSpace || item.x - previous.x - previous.width > 1.2))
                line.text += ' ';
            line.text += item.text;
            previous = item;
        }
    }
    return lines;
}
function readHeader(items, lines, page, pageCount, fail) {
    const anchors = LABELS.map(label => findLabel(items, label));
    if (anchors.some(anchor => !anchor)) {
        fail('columns-unresolved');
        return undefined;
    }
    const columns = anchors;
    const titles = items.filter(item => item.y < Math.min(...columns.map(column => column.y)) - 3 && item.text.toLowerCase() === TITLE.toLowerCase());
    if (titles.length !== 1) {
        fail('title-unresolved');
        return undefined;
    }
    const title = titles[0];
    const headingItems = items.filter(item => item.y >= Math.min(...columns.map(column => column.y)) - 3 && item.y <= Math.max(...columns.map(column => column.lastBaseline ?? column.y)) + 3);
    const medication = findLabel(headingItems, 'Medication');
    const orderStatus = findLabel(headingItems, 'Status');
    const horizontal = columns.every((item, index) => index === 0 || item.x > columns[index - 1].x + 8) &&
        Math.max(...columns.map(item => item.y)) - Math.min(...columns.map(item => item.y)) <= 30;
    // PDF text positions are baselines. Font height extends above that baseline;
    // adding it below would misclassify the table's first body row as a heading.
    const allColumns = [...columns, ...(medication ? [medication] : []), ...(orderStatus ? [orderStatus] : [])];
    if (medication && (!horizontal || medication.x <= columns[3].x + 8)) {
        fail('medication-column-unresolved');
        return undefined;
    }
    if (orderStatus && (!horizontal || orderStatus.x <= columns[0].x + 8 || orderStatus.x >= columns[1].x - 8)) {
        fail('status-column-unresolved');
        return undefined;
    }
    const mainEnd = Math.max(...allColumns.map(item => item.lastBaseline ?? item.y));
    const classCaptions = medication ? items.filter(item => /^Class$/i.test(item.text) &&
        item.y > mainEnd + 3 && item.y <= mainEnd + 24 && Math.abs(item.x - medication.x) <= 4) : [];
    // This is an opaque, printed secondary-heading role. Its words and integer
    // are not interpreted as a clock, timezone, clinical date, identity or count.
    const dateCaptions = items.filter(item => /^\(\s*[A-Za-z]{1,24}\s+[A-Za-z]{1,24}\s*=\s*\d{1,9}\s*\)$/.test(item.text) &&
        item.y > mainEnd + 3 && item.y <= mainEnd + 24 && item.x >= columns[1].x - 8 &&
        item.x + item.width <= columns[2].x - 8 &&
        Math.abs(item.x + item.width / 2 - columns[1].x - columns[1].width / 2) <= 4);
    // A bounded Date caption is an independent printed heading role. Class, when
    // present, still needs its own aligned Date caption. Every extra-band item
    // remains source-ID accounted; the opaque text has no clinical meaning.
    if (classCaptions.length > 1 || dateCaptions.length > 1 || classCaptions.length > dateCaptions.length ||
        (classCaptions.length && Math.abs(dateCaptions[0].y - classCaptions[0].y) > 3)) {
        fail('column-caption-unresolved');
        return undefined;
    }
    const captions = [...classCaptions, ...dateCaptions];
    const end = Math.max(mainEnd, ...captions.map(item => item.y));
    const top = Math.min(...allColumns.map(item => item.y));
    const knownIds = new Set([...allColumns.flatMap(item => item.sourceIds ?? [item.id]), ...captions.map(item => item.id)]);
    const unknownColumn = items.some(item => item.y >= top - 3 && item.y <= end + 2 &&
        !knownIds.has(item.id) && !(item.y <= mainEnd + 2 && /^(?:Resident|Resident Name)$/i.test(item.text)));
    if (unknownColumn) {
        fail('unknown-column');
        return undefined;
    }
    if (title.y >= Math.min(...columns.map(item => item.y))) {
        fail('header-order');
        return undefined;
    }
    const metadataLines = lines.filter(line => line.y < Math.min(...columns.map(item => item.y)) - 3);
    const metadataItems = items.filter(item => item.y < Math.min(...columns.map(column => column.y)) - 3);
    const headerText = metadataLines.map(line => line.text).join('\n');
    const metadata = parseReportMetadata(headerText, { family: 'prn-med-audit' });
    const rawMetadata = parseReportMetadata(metadataItems.map(item => item.text).join('\n'), { family: 'prn-med-audit' });
    if (rawMetadata.coverage) {
        if (metadata.coverage && JSON.stringify(metadata.coverage) !== JSON.stringify(rawMetadata.coverage)) {
            fail('coverage-conflict');
            return undefined;
        }
        metadata.coverage = rawMetadata.coverage;
    }
    const rangeLabel = /^(?:Date Range|Effective Date Range|Report Date Range|Report Period|Period)\s*:\s*/i;
    const rawLabelled = metadataItems.filter(item => rangeLabel.test(item.text));
    const rawLabelledRanges = rawLabelled.map(item => rangeOf(item.text.replace(rangeLabel, ''))).filter(Boolean);
    if (new Set(rawLabelledRanges.map(range => JSON.stringify(range))).size > 1) {
        fail('coverage-conflict');
        return undefined;
    }
    for (const item of rawLabelled) {
        const value = item.text.replace(rangeLabel, '');
        const row = metadataLines.find(line => line.items.includes(item));
        if (value && !rangeOf(value) && !rangeOf((row?.text ?? '').replace(rangeLabel, ''))) {
            fail('coverage-conflict');
            return undefined;
        }
    }
    const labelledRanges = metadataLines.filter(line => /^(?:Date Range|Effective Date Range|Report Date Range|Report Period|Period|From(?: Date)?|Start Date|To(?: Date)?|End Date)\s*:/i.test(line.text) && !line.items.some(item => rangeLabel.test(item.text) && rangeOf(item.text.replace(rangeLabel, ''))));
    if (labelledRanges.length && !metadata.coverage) {
        fail('coverage-conflict');
        return undefined;
    }
    for (const line of labelledRanges) {
        const range = /^(?:Date Range|Effective Date Range|Report Date Range|Report Period|Period)\s*:\s*(.*)$/i.exec(line.text);
        const endpoint = /^(?:From(?: Date)?|Start Date|To(?: Date)?|End Date)\s*:\s*(.*)$/i.exec(line.text);
        const value = range?.[1] || (range ? metadataLines[metadataLines.indexOf(line) + 1]?.text : '');
        if ((range && !rangeOf(value || '')) || (endpoint && !isoDate(endpoint[1]))) {
            fail('coverage-conflict');
            return undefined;
        }
    }
    const labelledRuns = metadataLines.filter(line => /^(?:Run Date(?:\/Time)?|Report Date(?:\/Time)?|Report Generated(?: At)?|Generated(?: At| On)?|Run On)\s*:/i.test(line.text));
    if (labelledRuns.length && !metadata.runDate) {
        fail('run-date-conflict');
        return undefined;
    }
    // Fully labelled identity items are independent printed fields. Joining a
    // visual row can append an unrelated title/timestamp to an inline ID value.
    const identityParts = metadataItems.map(item => readIdentityFields(item.text));
    const fields = { ids: identityParts.flatMap(part => part.ids), codes: identityParts.flatMap(part => part.codes), users: identityParts.flatMap(part => part.users), blankNumbers: identityParts.reduce((sum, part) => sum + part.blankNumbers, 0), invalid: identityParts.some(part => part.invalid) };
    if (fields.invalid || new Set(fields.ids).size > 1 || new Set(fields.codes).size > 1 || fields.users.length > 1 || fields.blankNumbers > 1 ||
        (fields.blankNumbers && (!horizontal || fields.codes.length !== 1 || fields.users.length !== 1))) {
        fail('header-identity-conflict');
        return undefined;
    }
    // The joined visual header can place unrelated Page/clock text after an
    // empty Number slot. Exact printed identity fields override that display
    // reconstruction; an explicitly blank Number cannot acquire such a value.
    if (fields.blankNumbers)
        delete metadata.facilityId;
    if (fields.ids.length)
        metadata.facilityId = fields.ids[0];
    if (fields.codes.length)
        metadata.facilityCode = fields.codes[0];
    const user = fields.users[0];
    const facilityLines = metadataLines.filter(line => /^(?:Facility(?: Name)?|Building)\s*:/i.test(line.text));
    if (facilityLines.some(line => !/^(?:Facility(?: Name)?|Building)\s*:\s*\S/i.test(line.text)) ||
        (facilityLines.length && !parseReportMetadata(facilityLines.map(line => line.text).join('\n')).facility)) {
        fail('facility-conflict');
        return undefined;
    }
    if (horizontal) {
        const candidates = items.filter(item => item.y < title.y - 3 && !isHeaderBoilerplate(item.text));
        if (candidates.length !== 1) {
            fail('facility-unresolved');
            return undefined;
        }
        if (metadata.facility && metadata.facility !== candidates[0].text) {
            fail('facility-conflict');
            return undefined;
        }
        metadata.facility = candidates[0].text;
        if (fields.codes.length !== 1 || !user) {
            fail('pcc-header-context');
            return undefined;
        }
        const ranges = [...metadataItems.map(item => item.text.replace(rangeLabel, '')), ...metadataLines.map(line => line.text)]
            .map(value => rangeOf(value)).filter((range) => Boolean(range));
        // The unlabelled value is accepted solely inside this fully typed PRN
        // header. A labelled value remains supported by its existing parser.
        const invalidRange = metadataItems.some(item => looksLikeRange(item.text) && !rangeOf(item.text) && !metadataLines.some(line => line.items.includes(item) && rangeOf(line.text)));
        if (invalidRange || new Set(ranges.map(range => `${range.from}|${range.to}`)).size > 1) {
            fail('coverage-conflict');
            return undefined;
        }
        if (ranges.length) {
            if (metadata.coverage && JSON.stringify(metadata.coverage) !== JSON.stringify(ranges[0])) {
                fail('coverage-conflict');
                return undefined;
            }
            metadata.coverage = ranges[0];
        }
    }
    if (!metadata.facility || !metadata.coverage) {
        fail('metadata-unresolved');
        return undefined;
    }
    if (horizontal && !validateHeaderRegion(metadataItems, metadata, title, page.pageNumber, pageCount)) {
        fail(fields.blankNumbers ? 'empty-number-slot-ambiguous' : 'header-content-unclassified');
        return undefined;
    }
    // No header field can quietly disappear on a conflicting duplicate label.
    const facilities = metadataLines.filter(line => /^(?:Facility(?: Name)?|Building)\s*:/i.test(line.text));
    if (facilities.length && !parseReportMetadata(facilities.map(line => line.text).join('\n')).facility) {
        fail('facility-conflict');
        return undefined;
    }
    for (const line of findFooterLines(items, columns, end)) {
        const footerFields = readIdentityFields(line.text);
        if (footerFields.invalid || footerFields.blankNumbers || footerFields.ids.some(id => id !== metadata.facilityId) || footerFields.codes.some(code => code !== metadata.facilityCode) || footerFields.users.some(value => value !== user)) {
            fail('footer-identity-conflict');
            return undefined;
        }
        for (const footerPage of line.text.matchAll(/(?:^|\s)Page\s+(\d+)\s+of\s+(\d+)(?=\s+(?:User|Facility)\b|$)/gi)) {
            if (Number(footerPage[1]) !== page.pageNumber || Number(footerPage[2]) !== pageCount) {
                fail('page-footer-conflict');
                return undefined;
            }
        }
    }
    return { metadata, end, layout: horizontal ? 'pcc-columns' : 'labelled-vertical', columns: horizontal ? columns : undefined, orderStatus, medication, medicationClassCaption: Boolean(classCaptions.length), dateCaption: dateCaptions[0]?.text, emptyNumberSlot: Boolean(fields.blankNumbers), user };
}
function findLabel(items, label) {
    const exact = items.filter(item => item.text.toLowerCase() === label.toLowerCase());
    const candidates = [...exact];
    for (const item of items) {
        const nearby = items.filter(other => Math.abs(other.x - item.x) <= 4 && other.y >= item.y && other.y <= item.y + 30).sort((a, b) => a.y - b.y);
        for (let length = 2; length <= Math.min(3, nearby.length); length += 1) {
            const group = nearby.slice(0, length);
            if (group.map(other => other.text).join(' ').toLowerCase() === label.toLowerCase())
                candidates.push({ ...item, lastBaseline: group[length - 1].y, sourceIds: group.map(other => other.id) });
        }
    }
    const first = Math.min(...candidates.map(item => item.y));
    const headerCandidates = candidates.filter(item => item.y <= first + 3);
    return headerCandidates.length === 1 ? headerCandidates[0] : undefined;
}
function readHeaderPage(items, pageNumber, pageCount) {
    const complete = /^Page(?:\s*:\s*|\s+)(\d+)(?:\s+of\s+(\d+))?$/i;
    const labels = items.filter(item => /^Page(?:\s|:|$)/i.test(item.text));
    if (labels.length > 1)
        return undefined;
    if (!labels.length)
        return new Set();
    const label = labels[0];
    let match = complete.exec(label.text), parts = [];
    const neighbours = items.filter(item => item !== label && Math.abs(item.y - label.y) <= 3 && item.x >= label.x + label.width - 1 && item.x - label.x - label.width <= 96).sort((a, b) => a.x - b.x);
    // Consider the longest complete field even when the prefix already contains
    // a valid index: the printed "of total" may be a separate PDF text item.
    for (let length = 1; length <= Math.min(3, neighbours.length); length++) {
        const prefix = neighbours.slice(0, length), candidate = complete.exec([label.text, ...prefix.map(item => item.text)].join(' '));
        if (candidate) {
            match = candidate;
            parts = prefix;
        }
    }
    if (!match || Number(match[1]) !== pageNumber || (match[2] && Number(match[2]) !== pageCount))
        return undefined;
    return new Set([label, ...parts]);
}
function validateHeaderRegion(items, metadata, title, pageNumber, pageCount) {
    const pageItems = readHeaderPage(items, pageNumber, pageCount);
    if (!pageItems)
        return false;
    const slots = items.filter(item => /^Facility\s*#\s*:\s*$/i.test(item.text));
    if (slots.length > 1)
        return false;
    const slot = slots[0], edge = slot ? slot.x + slot.width : 0;
    const token = /^[A-Za-z0-9._-]+$/;
    if (slot && items.some(item => item !== slot && !pageItems.has(item) && token.test(item.text) &&
        ((Math.abs(item.y - slot.y) <= 3 && item.x >= edge - 1 && item.x - edge <= Math.max(32, slot.height * 4)) ||
            (Math.abs(item.x - slot.x) <= 3 && item.y > slot.y && item.y - slot.y <= Math.max(24, slot.height * 3)))))
        return false;
    const dateStamp = (text) => {
        const match = new RegExp(`^(${DATE})${TIME}$`, 'i').exec(text);
        return Boolean(match && isoDate(match[1]));
    };
    const clock = (text) => {
        // A bounded alphabetic display suffix is opaque generated-header detail.
        // It is not interpreted as a timezone and never supplies clinical dates.
        const match = /^(\d{1,2}):(\d{2})(?::(\d{2}))?(?:\s*([A-Za-z]{1,16})(?:\s+([A-Za-z]{1,16}))?)?$/.exec(text);
        return Boolean(match && Number(match[1]) < 24 && Number(match[2]) < 60 && Number(match[3] || 0) < 60);
    };
    return items.every(item => {
        if (item === title || item === slot || pageItems.has(item))
            return true;
        const field = readIdentityFields(item.text);
        if (!field.invalid && (field.ids.length || field.codes.length || field.users.length))
            return true;
        if (item.y < title.y - 3 && item.text === metadata.facility)
            return true;
        if (/^(?:Facility(?: Name)?|Building)\s*:/i.test(item.text) && parseReportMetadata(item.text).facility === metadata.facility)
            return true;
        const range = rangeOf(item.text.replace(/^(?:Date Range|Effective Date Range|Report Date Range|Report Period|Period)\s*:\s*/i, ''));
        if (range && range.from === metadata.coverage?.from && range.to === metadata.coverage.to)
            return true;
        if (/^(?:Date Range|Effective Date Range|Report Date Range|Report Period|Period)\s*:\s*$/i.test(item.text))
            return true;
        const labelled = /^(?:Date(?:\/Time)?|Run Date(?:\/Time)?|Report Date(?:\/Time)?|Report Generated(?: At)?|Generated(?: At| On)?|Run On)\s*:\s*(.+)$/i.exec(item.text);
        if (labelled && dateStamp(labelled[1]))
            return true;
        if (/^Time\s*:\s*/i.test(item.text) && clock(item.text.replace(/^Time\s*:\s*/i, '')))
            return true;
        if (item.y < title.y - 3 && dateStamp(item.text))
            return true;
        if (/^(?:Date(?:\/Time)?|Time)\s*:\s*$/i.test(item.text)) {
            return items.some(other => other !== item && Math.abs(other.y - item.y) <= 3 && other.x >= item.x + item.width - 1 && other.x - item.x - item.width <= 96 && (/^Time/i.test(item.text) ? clock(other.text) : dateStamp(other.text)));
        }
        return false;
    });
}
function isHeaderBoilerplate(text) {
    return /^(?:PRN Medication Audit Report|User\s*:|Facility\s*(?:Code|ID|#|Number)\s*:|Page\s+\d+(?:\s+of\s+\d+)?$|(?:Run|Report|Generated|Date|Time)\b)/i.test(text) ||
        new RegExp(`^${DATE}${TIME}$`, 'i').test(text) || Boolean(rangeOf(text));
}
function rangeOf(text) {
    const match = RANGE.exec(text);
    if (!match)
        return undefined;
    const from = isoDate(match[1]), to = isoDate(match[2]);
    return from && to && from <= to ? { from, to } : undefined;
}
function looksLikeRange(text) { return new RegExp(`^${DATE}${TIME}\\s*(?:-|\\u2013|to|through)\\s*`, 'i').test(text); }
function isoDate(text) {
    const named = new RegExp(`^(${MONTH})\\.?\\s+(\\d{1,2}),?\\s+(\\d{4})$`, 'i').exec(text);
    if (named) {
        const month = ['jan', 'feb', 'mar', 'apr', 'may', 'jun', 'jul', 'aug', 'sep', 'oct', 'nov', 'dec'].indexOf(named[1].slice(0, 3).toLowerCase()) + 1;
        return month ? isoDate(`${month}/${named[2]}/${named[3]}`) : '';
    }
    const match = /^(?:(\d{1,2})\/(\d{1,2})\/(\d{4})|(\d{4})-(\d{2})-(\d{2}))$/.exec(text);
    if (!match)
        return '';
    const year = Number(match[3] || match[4]), month = Number(match[1] || match[5]), day = Number(match[2] || match[6]);
    const date = new Date(Date.UTC(year, month - 1, day));
    return date.getUTCFullYear() === year && date.getUTCMonth() === month - 1 && date.getUTCDate() === day ? `${String(year).padStart(4, '0')}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}` : '';
}
function stampOf(text) {
    const match = STAMP.exec(text);
    if (!match || Number(match[4]) > 23 || Number(match[5]) > 59)
        return '';
    const date = isoDate(`${match[1]}/${match[2]}/${match[3]}`);
    return date ? `${date}T${match[4].padStart(2, '0')}:${match[5]}` : '';
}
function readIdentityFields(text) {
    const fields = [...text.matchAll(/\b(?:(Facility\s*(?:Code|ID|Number|#)|User)\s*:|Page\s+\d+\s+of\s+\d+)/gi)];
    const ids = [], codes = [], users = [];
    let invalid = false, blankNumbers = 0;
    for (const [index, field] of fields.entries()) {
        if (!field[1])
            continue;
        const end = fields[index + 1]?.index ?? text.length;
        const value = text.slice(field.index + field[0].length, end).split('\n')[0].trim();
        if (/^User$/i.test(field[1])) {
            if (!value)
                invalid = true;
            users.push(value);
        }
        else {
            if (!value && /^Facility\s*#\s*:\s*$/i.test(text)) {
                blankNumbers++;
                continue;
            }
            if (!/^[A-Za-z0-9._-]+$/.test(value))
                invalid = true;
            if (/Code$/i.test(field[1]))
                codes.push(value);
            else
                ids.push(value);
        }
    }
    return { ids, codes, users, blankNumbers, invalid };
}
function isFooter(text) { return /^(?:Page\s+\d+\s+of\s+\d+|User\s*:\s*\S.*|Facility\s*Code\s*:\s*[A-Za-z0-9._-]+)$/i.test(text); }
function findFooterLines(items, columns, headerEnd) {
    const dates = items.filter(item => item.x >= columns[1].x - 8 && item.x < columns[2].x - 8 && stampOf(item.text));
    const lastDate = Math.max(headerEnd, ...dates.map(item => item.y));
    const anchors = items.filter(item => item.x < columns[0].x - 8 && item.y > lastDate + 3 && /^Page\s+\d+\s+of\s+\d+$/i.test(item.text));
    if (!anchors.length)
        return [];
    const top = Math.min(...anchors.map(item => item.y));
    return toLines(items).filter(line => line.y >= top - 3);
}
function readColumns(items, header, page, context, fail) {
    const columns = header.columns;
    const footerLines = findFooterLines(items, columns, header.end);
    const footerIds = new Set(footerLines.filter(line => isFooter(line.text) || line.items.every(item => isFooter(item.text))).flatMap(line => line.items.map(item => item.id)));
    const bottom = footerLines.length ? Math.min(...footerLines.map(line => line.y)) : page.height;
    const body = items.filter(item => item.y > header.end + 2 && item.y < bottom - 2);
    if (items.some(item => item.y >= bottom - 2 && !footerIds.has(item.id)))
        fail('unknown-footer');
    const fencedRows = readFencedRows(body, header, page, bottom);
    if (fencedRows) {
        const last = fencedRows[fencedRows.length - 1];
        context.resident = { name: last.residentName, key: last.residentKey };
        return fencedRows;
    }
    const edges = columns.map(item => item.x - 8), left = edges[0];
    const residentItems = body.filter(item => item.x < left);
    const residentLines = toLines(residentItems);
    const anchors = readResidentAnchors(residentLines);
    if (!anchors || new Set(anchors.map(item => item.y)).size !== anchors.length) {
        fail('resident-anchor-unresolved');
        return [];
    }
    const sections = [];
    if (context.resident && (!anchors.length || body.some(item => item.y < anchors[0].y - 3)))
        sections.push({ top: header.end + 2, bottom: anchors[0]?.y ?? bottom, resident: context.resident });
    for (const [index, anchor] of anchors.entries()) {
        const resident = RESIDENT.exec(anchor.text);
        sections.push({ top: anchor.y - 3, bottom: (anchors[index + 1]?.y ?? bottom) - 3, resident: { name: collapseWhitespace(resident[1]), key: resident[2] } });
    }
    if (!sections.length || body.some(item => item.y < sections[0].top)) {
        fail('resident-anchor-unresolved');
        return [];
    }
    const serialization = serializedCellGuard(body, header, page, fail);
    const rows = [];
    for (const section of sections) {
        const band = body.filter(item => item.y >= section.top && item.y < section.bottom);
        const cells = columns.map((_, column) => {
            const right = column === 0 && header.orderStatus ? header.orderStatus.x - 8 : (edges[column + 1] ?? (header.medication ? header.medication.x - 8 : page.width + 1));
            return band.filter(item => item.x >= edges[column] && item.x < right);
        });
        const dates = toLines(cells[1]);
        if (!dates.length || dates.some(line => !stampOf(line.text))) {
            fail('administration-unresolved');
            continue;
        }
        for (const source of [cells[2], cells[3]]) {
            const assigned = dates.flatMap((date, index) => source.filter(item => item.y >= date.y - 3 && item.y < (dates[index + 1]?.y ?? section.bottom) - 3));
            if (assigned.length !== source.length || new Set(assigned).size !== source.length)
                fail('unassigned-administration-cell');
        }
        // Status and terminal Medication are recognized ancillary source detail.
        // Account for its bounded cells, but never use their text for canonical
        // identity, status, dates, medication classification or medication refs.
        const noncanonical = [
            ...(header.medication ? [band.filter(item => item.x >= header.medication.x - 8)] : []),
            ...(header.orderStatus ? [band.filter(item => item.x >= header.orderStatus.x - 8 && item.x < edges[1])] : []),
        ];
        for (const detail of noncanonical) {
            const assigned = dates.flatMap((date, index) => detail.filter(item => item.y >= date.y - 3 && item.y < (dates[index + 1]?.y ?? section.bottom) - 3));
            if (assigned.length !== detail.length || new Set(assigned).size !== detail.length)
                fail('unassigned-source-detail');
        }
        const resident = RESIDENT.exec(`${section.resident.name} (${section.resident.key})`);
        rows.push(...readScheduleGroups(cells, dates, resident, section.bottom, fail, serialization.validate));
    }
    serialization.finish();
    if (anchors.length) {
        const last = RESIDENT.exec(anchors[anchors.length - 1].text);
        context.resident = { name: collapseWhitespace(last[1]), key: last[2] };
    }
    return rows;
}
/** Closed full-table fill paths provide candidate row fences, never rows by
 * themselves. Every nonempty fill/gap band must own one complete explicit
 * Resident and all of its typed doses; Schedule ownership is checked below.
 * This profile needs no baseline carry, raw-cell sorting or field borrowing.
 */
function readFencedRows(body, header, page, bottom) {
    const epsilon = 0.05, groups = new Map();
    const ids = new Set();
    for (const segment of page.segments) {
        if (typeof segment.id !== 'string' || !segment.id.trim() || ids.has(segment.id) || segment.pageNumber !== page.pageNumber ||
            ![segment.opIndex, segment.pathIndex, segment.x1, segment.y1, segment.x2, segment.y2, segment.lineWidth].every(Number.isFinite) ||
            !Number.isInteger(segment.opIndex) || !Number.isInteger(segment.pathIndex) || segment.lineWidth < 0)
            return undefined;
        ids.add(segment.id);
        const key = segment.opIndex + ':' + segment.pathIndex, group = groups.get(key) ?? [];
        group.push(segment);
        groups.set(key, group);
    }
    if (!body.length)
        return undefined;
    const left = Math.min(...body.map(item => item.x)), right = Math.max(...body.map(item => item.x + item.width));
    const rectangles = [];
    for (const group of groups.values())
        for (let at = 0; at < group.length; at += 4) {
            const edges = group.slice(at, at + 4);
            if (edges.length !== 4 || edges.some(edge => edge.stroked))
                continue;
            const points = edges.flatMap(edge => [[edge.x1, edge.y1], [edge.x2, edge.y2]]);
            const x0 = Math.min(...points.map(point => point[0])), x1 = Math.max(...points.map(point => point[0]));
            const y0 = Math.min(...points.map(point => point[1])), y1 = Math.max(...points.map(point => point[1]));
            if (x0 > left + epsilon || x1 < right - epsilon || x1 - x0 <= epsilon || y1 - y0 <= epsilon || y0 <= header.end + 2 || y1 >= bottom - 2)
                continue;
            if (!edges.every((edge, index) => {
                const next = edges[(index + 1) % 4];
                return Math.abs(edge.x2 - next.x1) <= epsilon && Math.abs(edge.y2 - next.y1) <= epsilon &&
                    ((Math.abs(edge.y1 - edge.y2) <= epsilon && [y0, y1].some(y => Math.abs(edge.y1 - y) <= epsilon) && Math.abs(Math.abs(edge.x2 - edge.x1) - (x1 - x0)) <= epsilon) ||
                        (Math.abs(edge.x1 - edge.x2) <= epsilon && [x0, x1].some(x => Math.abs(edge.x1 - x) <= epsilon) && Math.abs(Math.abs(edge.y2 - edge.y1) - (y1 - y0)) <= epsilon));
            }))
                continue;
            rectangles.push({ top: y0, bottom: y1 });
        }
    if (!rectangles.length || rectangles.some((rectangle, index) => rectangles.some((other, otherIndex) => index !== otherIndex &&
        Math.max(rectangle.top, other.top) < Math.min(rectangle.bottom, other.bottom) - epsilon)))
        return undefined;
    const boundaries = [...new Set([header.end + 2, ...rectangles.flatMap(rectangle => [rectangle.top, rectangle.bottom]), bottom - 2])].sort((a, b) => a - b);
    const bands = boundaries.slice(0, -1).map((top, index) => ({ top, bottom: boundaries[index + 1], items: [] }));
    for (const item of body) {
        const matches = bands.filter(band => item.y > band.top + epsilon && item.y < band.bottom - epsilon && item.y - item.height >= band.top - epsilon);
        if (matches.length !== 1)
            return undefined;
        matches[0].items.push(item);
    }
    return readEndSerializedFencedCells(body, header, bands);
}
/** Every physical dose has an explicit Resident. Complete independent cells
 * stand alone. In the supported end-serialized profile, a complete retained
 * Schedule source cell closes consecutive empty Schedule dosebands for that
 * same explicit Resident. Every segment ends in its own complete source cell;
 * trailing doses, partial fields and cross-Resident sharing are unresolved.
 */
function readEndSerializedFencedCells(body, header, bands) {
    const columns = header.columns, edges = columns.map(column => column.x - 8);
    const isSchedule = (item) => item.x >= edges[0] && item.x < (header.orderStatus ? header.orderStatus.x - 8 : edges[1]);
    const groups = [];
    for (const band of bands) {
        if (!band.items.length)
            continue;
        const residentItems = band.items.filter(item => item.x < edges[0]), anchors = readResidentAnchors(toLines(residentItems));
        if (anchors?.length !== 1 || anchors[0].sourceIds.length !== residentItems.length)
            return undefined;
        const resident = RESIDENT.exec(anchors[0].text), previous = groups[groups.length - 1];
        if (previous && previous.resident[1] === resident[1] && previous.resident[2] === resident[2]) {
            previous.bands.push(band);
            previous.items.push(...band.items);
        }
        else
            groups.push({ resident, bands: [band], items: [...band.items] });
    }
    const rawRuns = [];
    for (let index = 0; index < body.length;) {
        if (!isSchedule(body[index])) {
            index++;
            continue;
        }
        const run = [];
        while (index < body.length && isSchedule(body[index]))
            run.push(body[index++]);
        rawRuns.push(run);
    }
    const rows = [];
    for (const group of groups) {
        const cells = group.bands.map(band => band.items.filter(isSchedule)), sources = cells.map(readCompleteScheduleCell);
        const assignedSources = [];
        let first = 0;
        for (const [index, cell] of cells.entries()) {
            const source = sources[index];
            if (!source) {
                if (cell.length)
                    return undefined;
                continue;
            }
            if (index > first) {
                const ids = new Set(cell.map(item => item.id)), matching = rawRuns.filter(run => run.some(item => ids.has(item.id)));
                if (matching.length !== 1 || matching[0].length !== cell.length || !matching[0].every(item => ids.has(item.id)))
                    return undefined;
            }
            for (let position = first; position <= index; position++)
                assignedSources[position] = source;
            first = index + 1;
        }
        if (first !== group.bands.length)
            return undefined;
        for (const [bandIndex, band] of group.bands.entries()) {
            const source = assignedSources[bandIndex];
            const dates = toLines(band.items.filter(item => item.x >= edges[1] && item.x < edges[2]));
            if (!dates.length || dates.some(date => !stampOf(date.text)))
                return undefined;
            const authors = band.items.filter(item => item.x >= edges[2] && item.x < edges[3]);
            const followup = band.items.filter(item => item.x >= edges[3] && item.x < (header.medication ? header.medication.x - 8 : Infinity));
            for (const cell of [authors, followup]) {
                const assigned = dates.flatMap((date, index) => cell.filter(item => item.y >= date.y - 3 && item.y < (dates[index + 1]?.y ?? band.bottom) - 3));
                if (assigned.length !== cell.length || new Set(assigned.map(item => item.id)).size !== cell.length)
                    return undefined;
            }
            for (const [index, date] of dates.entries()) {
                const end = dates[index + 1]?.y ?? band.bottom;
                const field = (items) => toLines(items.filter(item => item.y >= date.y - 3 && item.y < end - 3)).map(line => line.text);
                const row = sourceRow(group.resident, source, [date.text], field(authors), field(followup), rows.length + 1);
                if (!row)
                    return undefined;
                rows.push(row);
            }
        }
    }
    return rows.length ? rows : undefined;
}
function readCompleteScheduleCell(items) {
    const lines = toLines(items), markers = [];
    for (let index = 0; index < lines.length; index++) {
        const start = /\bEffective(?= Start\b|$)/i.exec(lines[index].text);
        if (!start)
            continue;
        for (let length = 1; length <= 3 && index + length <= lines.length; length++) {
            const parts = lines.slice(index, index + length);
            if (parts.some((line, part) => Math.abs(line.items[0].x - parts[0].items[0].x) > 4 ||
                (part > 0 && (line.y - parts[part - 1].y <= 3 || line.y - parts[part - 1].y > 24))))
                break;
            const labels = parts.map((line, part) => part ? line.text : line.text.slice(start.index));
            if (labels.slice(0, -1).some(text => text.includes(':')) || !/:\s*\S/.test(labels[labels.length - 1]))
                continue;
            const field = /^Effective Start Date:\s*(.+)$/i.exec(labels.join(' '));
            if (!field || !validOrderIdentityScalar(field[1]))
                continue;
            markers.push({ first: index, last: index + length - 1, prefix: lines[index].text.slice(0, start.index).trim(), value: field[1] });
            index += length - 1;
            break;
        }
    }
    if (markers.length !== 1)
        return undefined;
    const marker = markers[0], source = lines.slice(0, marker.first).map(line => line.text);
    if (marker.prefix)
        source.push(marker.prefix);
    if (!source.length)
        return undefined;
    // The one typed field can be inside its independently fenced cell. Retain
    // every ordinary Schedule line below it too. The older unfenced parser's
    // field-final and source-run guards are deliberately unchanged.
    source.push(...lines.slice(marker.last + 1).filter(line => !/^(?:Active|Inactive|Discontinued|On hold)$/i.test(line.text)).map(line => line.text));
    if (source.some(text => /(?:\bEffective Start\b|\bEffective$|^Start$|^Start Date\b|^Date\s*:)/i.test(text) || /^(?:Active|Inactive|Discontinued|On hold)$/i.test(text)))
        return undefined;
    return [...source, `Effective Start Date: ${marker.value}`];
}
function serializedCellGuard(body, header, page, fail) {
    const columns = header.columns;
    const role = (item) => {
        if (item.x < columns[0].x - 8)
            return 'resident';
        if (item.x < (header.orderStatus ? header.orderStatus.x - 8 : columns[1].x - 8))
            return 'schedule';
        if (header.orderStatus && item.x < columns[1].x - 8)
            return 'status';
        if (item.x < columns[2].x - 8)
            return 'date';
        if (item.x < columns[3].x - 8)
            return 'author';
        if (!header.medication || item.x < header.medication.x - 8)
            return 'followup';
        return 'medication';
    };
    const runs = [];
    // Preserve the PDF reader's original array/drawing order. Coordinate sorting
    // is only for text reconstruction elsewhere, never for cell ownership.
    for (const item of body) {
        const kind = role(item), last = runs[runs.length - 1];
        if (last?.role === kind)
            last.items.push(item);
        else
            runs.push({ role: kind, items: [item] });
    }
    const schedules = runs.map((run, index) => ({ run, index })).filter(value => value.run.role === 'schedule');
    const same = (left, right) => left.size === right.size && [...left].every(id => right.has(id));
    const major = (roles) => { let at = 0; if (roles[at] === 'status')
        at++; if (roles[at++] !== 'date' || roles[at++] !== 'author')
        return false; if (roles[at] === 'followup')
        at++; if (roles[at] === 'medication')
        at++; return at === roles.length; };
    const rowMajor = (roles) => { let at = 0, seen = false; if (roles[at] === 'status')
        at++; while (at < roles.length) {
        if (roles[at++] !== 'date' || roles[at++] !== 'author')
            return false;
        seen = true;
        if (roles[at] === 'followup')
            at++;
        if (roles[at] === 'medication')
            at++;
    } return seen; };
    const matched = new Set(), owned = new Set(body.filter(item => role(item) === 'resident').map(item => item.id));
    let previousRun = -1, previousTop = -Infinity;
    if (!schedules.length || runs.slice(0, schedules[0]?.index ?? runs.length).some(run => run.role !== 'resident'))
        fail('cell-serialization-unresolved');
    return {
        validate(cell) {
            const sourceIds = new Set(cell.sourceItems.map(item => item.id)), fieldIds = new Set(cell.fieldItems.map(item => item.id));
            const expected = new Set([...sourceIds, ...fieldIds]);
            const hits = schedules.filter(({ run }) => run.items.some(item => expected.has(item.id)));
            if (hits.length !== 1) {
                fail('cell-serialization-unresolved');
                return false;
            }
            const { run, index } = hits[0], position = schedules.indexOf(hits[0]);
            const tail = runs.slice(index + 1, schedules[position + 1]?.index ?? runs.length), firstResident = tail.findIndex(value => value.role === 'resident');
            const cells = tail.filter(value => value.role !== 'resident'), roles = cells.map(value => value.role);
            let valid = same(expected, new Set(run.items.map(item => item.id))) && !matched.has(index) && index > previousRun && cell.top >= previousTop &&
                (firstResident < 0 || tail.slice(firstResident).every(value => value.role === 'resident')) && (major(roles) || rowMajor(roles));
            const indexes = new Map(run.items.map((item, at) => [item.id, at]));
            const sourceOnly = [...sourceIds].filter(id => !fieldIds.has(id)).map(id => indexes.get(id) ?? Infinity);
            const fieldOnly = [...fieldIds].filter(id => !sourceIds.has(id)).map(id => indexes.get(id) ?? -Infinity);
            valid && (valid = Math.max(-1, ...sourceOnly) <= Math.min(Infinity, ...fieldOnly));
            for (const kind of ['status', 'date', 'author', 'followup', 'medication']) {
                const expectedItems = kind === 'date' ? cell.dateItems : body.filter(item => role(item) === kind && item.y >= cell.from && item.y < cell.to);
                const actualItems = cells.filter(value => value.role === kind).flatMap(value => value.items);
                valid && (valid = same(new Set(expectedItems.map(item => item.id)), new Set(actualItems.map(item => item.id))));
            }
            if (!valid) {
                fail('cell-serialization-unresolved');
                return false;
            }
            matched.add(index);
            previousRun = index;
            previousTop = cell.top;
            for (const item of [...run.items, ...cells.flatMap(value => value.items)]) {
                if (owned.has(item.id)) {
                    fail('cell-serialization-unresolved');
                    return false;
                }
                owned.add(item.id);
            }
            return true;
        },
        finish() { if (matched.size !== schedules.length || owned.size !== body.length || body.some(item => !owned.has(item.id)))
            fail('cell-serialization-unresolved'); },
    };
}
function readResidentAnchors(lines) {
    const anchors = [];
    for (let index = 0; index < lines.length; index++) {
        const line = lines[index];
        if (RESIDENT.test(line.text)) {
            anchors.push({ ...line.items[0], text: line.text, y: line.y, sourceIds: line.items.map(item => item.id), lastBaseline: line.y });
            continue;
        }
        const next = lines[index + 1];
        if (!/^[^(),]+,\s*[^()]+$/.test(line.text) || !next || !/^\([^()\s]+\)$/.test(next.text) ||
            Math.abs(line.items[0].x - next.items[0].x) > 4 || next.y - line.y <= 3 || next.y - line.y > 24)
            return undefined;
        const text = `${line.text} ${next.text}`;
        if (!RESIDENT.test(text))
            return undefined;
        anchors.push({ ...line.items[0], text, y: line.y, sourceIds: [...line.items, ...next.items].map(item => item.id), lastBaseline: next.y });
        index++;
    }
    return anchors;
}
function readScheduleGroups(cells, dates, resident, bottom, fail, validateCell) {
    const lines = toLines(cells[0]);
    const markers = [];
    for (let index = 0; index < lines.length; index++) {
        const labelStart = /\bEffective(?= Start\b|$)/i.exec(lines[index].text);
        if (!labelStart)
            continue;
        const prefix = lines[index].text.slice(0, labelStart.index).trim();
        for (let length = 1; length <= 3 && index + length <= lines.length; length++) {
            const parts = lines.slice(index, index + length);
            if (parts.some((line, part) => Math.abs(line.items[0].x - parts[0].items[0].x) > 4 ||
                (part > 0 && (line.y - parts[part - 1].y <= 3 || line.y - parts[part - 1].y > 24))))
                break;
            // The value is printed on the final label line. An empty label must not
            // consume an unrelated later schedule, state or another order as value.
            const labelParts = parts.map((line, part) => part ? line.text : line.text.slice(labelStart.index));
            if (labelParts.slice(0, -1).some(text => text.includes(':')) || !/:\s*\S/.test(labelParts[labelParts.length - 1]))
                continue;
            const field = /^Effective Start Date:\s*(.+)$/i.exec(labelParts.join(' '));
            if (!field || !validOrderIdentityScalar(field[1]))
                continue;
            markers.push({ first: index, last: index + length - 1, value: field[1], prefix, fieldEnd: Math.max(...parts.flatMap(line => line.items.map(item => item.y))), items: parts.flatMap(line => line.items) });
            index += length - 1;
            break;
        }
    }
    const fieldLines = new Set(markers.flatMap(marker => Array.from({ length: marker.last - marker.first + 1 }, (_, index) => marker.first + index)));
    // A partial typed label is never medication instructions. Otherwise an
    // orphan field before a later complete order could merge both drugs and
    // incorrectly assign the later order identity to earlier administrations.
    const partialLabel = /(?:\bEffective Start\b|\bEffective$|^Start$|^Start Date\b|^Date\s*:)/i;
    if (lines.some((line, index) => !fieldLines.has(index) && partialLabel.test(line.text))) {
        fail('order-incomplete');
        return [];
    }
    const groups = [];
    let previous = -1;
    for (const marker of markers) {
        const source = lines.slice(previous + 1, marker.first);
        if (marker.prefix)
            source.push({ ...lines[marker.first], text: marker.prefix });
        while (previous >= 0 && source.length && /^(?:Active|Inactive|Discontinued|On hold)$/i.test(source[0].text))
            source.shift();
        if (!source.length || source.some(line => /^(?:Active|Inactive|Discontinued|On hold)$/i.test(line.text))) {
            fail('order-incomplete');
            previous = marker.last;
            continue;
        }
        groups.push({ top: source[0].y, source: [...source.map(line => line.text), `Effective Start Date: ${marker.value}`], fieldEnd: marker.fieldEnd, sourceItems: source.flatMap(line => line.items), fieldItems: marker.items });
        previous = marker.last;
    }
    if (!groups.length || dates[0].y < groups[0].top - 3) {
        fail('order-incomplete');
        return [];
    }
    const rows = [];
    const assignedDates = [];
    for (const [index, group] of groups.entries()) {
        const end = groups[index + 1]?.top ?? bottom;
        const administrations = dates.filter(line => line.y >= group.top - 3 && line.y < end - 3);
        assignedDates.push(...administrations);
        if (!administrations.length) {
            fail('order-incomplete');
            continue;
        }
        // Bind the first dose to the first retained Schedule line in both
        // directions. Earlier unowned Schedule text cannot take the identity of
        // a later lone order when the earlier field and administration are absent.
        if (Math.abs(administrations[0].y - group.top) > 3) {
            fail('order-incomplete');
            continue;
        }
        // The complete own field belongs to the first administration band. A
        // later medication's field cannot retroactively bind an earlier dose.
        if (administrations[1] && group.fieldEnd >= administrations[1].y - 3) {
            fail('order-incomplete');
            continue;
        }
        if (!validateCell({ sourceItems: group.sourceItems, fieldItems: group.fieldItems, dateItems: administrations.flatMap(line => line.items), top: group.top, from: administrations[0].y - 3, to: end - 3 }))
            continue;
        for (const [rowIndex, date] of administrations.entries()) {
            const rowEnd = administrations[rowIndex + 1]?.y ?? end;
            const fields = cells.map(cell => toLines(cell.filter(item => item.y >= date.y - 3 && item.y < rowEnd - 3)).map(line => line.text));
            const row = sourceRow(resident, group.source, [date.text], fields[2], fields[3], rows.length + 1);
            if (!row)
                fail('row-incomplete');
            else
                rows.push(row);
        }
    }
    const last = markers[markers.length - 1];
    if (last && lines.slice(last.last + 1).some(line => !/^(?:Active|Inactive|Discontinued|On hold)$/i.test(line.text)))
        fail('order-incomplete');
    if (assignedDates.length !== dates.length || new Set(assignedDates).size !== dates.length)
        fail('unassigned-administration');
    return rows;
}
function validOrderIdentityScalar(value) {
    // The legacy parser hashes this entire printed value into an opaque medRef.
    // It never emits or calculates a clinical start date from it. Preserve that
    // contract, including all printed prefixes/case/punctuation after whitespace
    // collapse; do not extract a date or borrow a value from another group.
    return value.length > 0 && value.length <= 512 && !/[\u0000-\u0008\u000e-\u001f\u007f]/.test(value) &&
        !/\bEffective Start Date\s*:/i.test(value);
}
function sourceRow(resident, scheduleCell, administeredCell, staffCell, statusCell, rowIndex) {
    const effective = scheduleCell.map((line, index) => /^Effective Start Date:\s*(.+)$/i.test(line) ? index : -1).filter(index => index >= 0);
    if (effective.length !== 1 || effective[0] < 1 || administeredCell.length !== 1 || !stampOf(administeredCell[0]) || !staffCell.length)
        return undefined;
    const orderEffectiveStart = scheduleCell[effective[0]].replace(/^Effective Start Date:\s*/i, '');
    if (!validOrderIdentityScalar(orderEffectiveStart))
        return undefined;
    if (scheduleCell.slice(effective[0] + 1).some(line => !/^(?:Active|Inactive|Discontinued|On hold)$/i.test(line)))
        return undefined;
    if (statusCell.length > 1 || (statusCell.length && !/^(?:Effective|Ineffective|Unknown)$/i.test(statusCell[0])))
        return undefined;
    const status = statusCell[0] ? statusCell[0][0].toUpperCase() + statusCell[0].slice(1).toLowerCase() : 'Unknown';
    return { residentName: collapseWhitespace(resident[1]), residentKey: resident[2], schedule: scheduleCell.slice(0, effective[0]).join(' '), orderEffectiveStart,
        administeredDateTime: administeredCell[0], administeredDateTimeIso: stampOf(administeredCell[0]), followUpStatus: status, followUpStatusSource: statusCell.length ? 'printed' : 'absent', rowIndex };
}
function readVertical(lines, header, fail) {
    const body = lines.filter(line => line.y > header.end + 2).map(line => line.text);
    while (body.length && isFooter(body[body.length - 1]))
        body.pop();
    const anchors = body.map((line, index) => RESIDENT.test(line) ? index : -1).filter(index => index >= 0);
    if (!anchors.length || anchors[0] !== 0) {
        fail('resident-anchor-unresolved');
        return [];
    }
    const rows = [];
    for (const [index, start] of anchors.entries()) {
        const block = body.slice(start + 1, anchors[index + 1] ?? body.length);
        const dateIndexes = block.map((line, position) => stampOf(line) ? position : -1).filter(position => position >= 0);
        if (dateIndexes.length !== 1) {
            fail('row-incomplete');
            continue;
        }
        const dateIndex = dateIndexes[0];
        const trailing = block.slice(dateIndex + 1);
        const statusIndex = trailing.findIndex(line => /^(Effective|Ineffective|Unknown)$/i.test(line));
        // The declared legacy layout permits follow-up narrative after its first
        // printed status. It is deliberately not lifted into canonical records.
        const staff = statusIndex >= 0 ? trailing.slice(0, statusIndex) : trailing;
        const row = sourceRow(RESIDENT.exec(body[start]), block.slice(0, dateIndex), [block[dateIndex]], staff.length === 1 ? staff : [], statusIndex >= 0 ? [trailing[statusIndex]] : [], index + 1);
        if (!row)
            fail('row-incomplete');
        else
            rows.push(row);
    }
    return rows;
}
