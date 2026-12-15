// Entirely authored public fixtures. No original report content, resident
// records or private facility values belong in this module.

const COLUMN_LAYOUTS = {
  basic: [
    ['Resident Name', 20], ['Order Summary', 214], ['Order Category', 400],
    ['Order Status', 462], ['Revision Date', 524],
    ['Supply Last Order Date', 586], ['Supply Reorder', 648],
  ],
  'with-id': [
    ['Resident Name', 20], ['Order Summary', 214], ['Order ID', 400],
    ['Order Category', 462], ['Order Status', 524], ['Revision Date', 586],
    ['Supply Last Order Date', 648], ['Supply Reorder', 710],
  ],
  'with-order-date': [
    ['Resident Name', 20], ['Order Summary', 214], ['Order ID', 400],
    ['Order Category', 462], ['Order Status', 524], ['Order Date', 586],
    ['Revision Date', 648], ['Supply Reorder', 710],
  ],
  'id-only': [
    ['Resident Name', 20], ['Order ID', 214], ['Order Status', 276],
    ['Order Date', 338], ['Start Date', 400], ['End Date', 462],
    ['Discontinued Date', 524], ['Hold Date', 586],
    ['Resume Date', 648], ['Revision Date', 710],
  ],
};

/**
 * Add one authored source item at the end of the supplied source array.
 * Callers choose its cell slot explicitly; this helper never sorts items.
 */
export function addOrderText(page, text, x, y, options = {}) {
  if (!Array.isArray(page.textItems) || typeof text !== 'string') {
    throw new Error('Authored Orders text needs a page text array and string.');
  }
  const fontSize = options.fontSize ?? 7.2;
  const rotation = options.rotation ?? 0;
  if (![x, y, fontSize, rotation].every(Number.isFinite) || fontSize <= 0) {
    throw new Error('Authored Orders text coordinates must be finite.');
  }
  let index = page.textItems.length;
  while (page.textItems.some(item => item.id === `orders-p${page.pageNumber}-text-${index}`)) index++;
  const angle = rotation * Math.PI / 180;
  const item = {
    id: `orders-p${page.pageNumber}-text-${index}`,
    pageNumber: page.pageNumber,
    text,
    x,
    y,
    width: options.width ?? text.length * fontSize * 0.5,
    height: options.height ?? fontSize,
    transform: [fontSize * Math.cos(angle), fontSize * Math.sin(angle),
      fontSize * Math.sin(angle), -fontSize * Math.cos(angle), x, y],
    rotation,
    testFontSize: fontSize,
  };
  page.textItems.push(item);
  return item;
}

/** Add one authored line segment without changing any existing segment order. */
export function addOrderSegment(page, x1, y1, x2, y2, options = {}) {
  if (!Array.isArray(page.segments) || ![x1, y1, x2, y2].every(Number.isFinite)) {
    throw new Error('Authored Orders segments need finite coordinates.');
  }
  let index = page.segments.length;
  while (page.segments.some(item => item.id === `orders-p${page.pageNumber}-segment-${index}`)) index++;
  const segment = {
    id: `orders-p${page.pageNumber}-segment-${index}`,
    pageNumber: page.pageNumber,
    opIndex: index,
    pathIndex: index,
    x1,
    y1,
    x2,
    y2,
    lineWidth: options.lineWidth ?? 0.5,
    stroked: options.stroked ?? true,
  };
  page.segments.push(segment);
  return segment;
}

/** Rebuild document-level text only; never sort or repair source cell arrays. */
export function refreshOrderDocument(document) {
  document.pageCount = document.pages.length;
  document.text = document.pages
    .map(page => page.textItems.map(item => item.text).join('\n'))
    .join('\n\n');
  return document;
}

/**
 * Authored standard headers only. No body rows, row boundaries, source-cell
 * ownership or continuation behavior is assumed by this constructor.
 */
export function buildOrderHeaderPage({
  variant = 'basic', pageNumber = 1, pageCount = 1, rotation = 90,
  headerY = variant === 'with-id' ? 107.3 : 121.3,
} = {}) {
  if (!Object.hasOwn(COLUMN_LAYOUTS, variant)) throw new Error('Unknown authored Orders header variant.');
  if (![0, 90].includes(rotation) || !Number.isInteger(pageNumber) || pageNumber < 1 ||
      !Number.isInteger(pageCount) || pageCount < pageNumber || !Number.isFinite(headerY)) {
    throw new Error('Invalid authored Orders page properties.');
  }
  const page = { pageNumber, width: 792, height: 612, rotation, textItems: [], segments: [], images: [] };
  addOrderText(page, 'Facility #: TEST-CODE-01', 20, 27.5);
  addOrderText(page, 'Facility Code: T01', 699.1, 27.5);
  addOrderText(page, 'Test Facility 01', 340, 27.5);
  addOrderText(page, 'Date: 03/05/2027', 20, 44.5);
  addOrderText(page, 'User: Test User', 699.4, 44.5);
  addOrderText(page, 'Order Listing Report', 345, 44.5, { fontSize: 9 });
  addOrderText(page, 'Time: 08:00', 20, 61);
  for (const [label, x] of [['Resident: All', 20], ['Unit: All', 180], ['Floor: All', 300], ['Status: Current', 420], ['Order Status: Active', 540]]) {
    addOrderText(page, label, x, 78.9);
  }
  if (variant === 'with-id') addOrderText(page, 'Order Date Range: 02/01/2027 00:00 - 03/05/2027 23:59', 378.2, 93.7);
  else {
    addOrderText(page, 'Order Date Range:', 545.9, 94);
    addOrderText(page, '02/01/2027 00:00 - 03/05/2027 23:59', 20, 107.4);
  }
  for (const [label, x] of COLUMN_LAYOUTS[variant]) {
    const parts = label === 'Supply Last Order Date'
      ? ['Supply Last', 'Order Date']
      : [label.slice(0, label.lastIndexOf(' ')), label.slice(label.lastIndexOf(' ') + 1)];
    addOrderText(page, parts[0], x, headerY);
    addOrderText(page, parts[1], x, headerY + 9.2);
  }
  addOrderText(page, `Page ${pageNumber} of ${pageCount}`, 700, 590);
  return page;
}

/** One closed full-width authored shading path; never a copied report shape. */
export function addOrderRectangle(page, left, top, right, bottom) {
  const group = page.segments.length;
  const points = [[left, top], [right, top], [right, bottom], [left, bottom]];
  for (let index = 0; index < 4; index++) {
    const point = points[index], next = points[(index + 1) % 4];
    const edge = addOrderSegment(page, ...point, ...next, { stroked: false });
    edge.opIndex = group; edge.pathIndex = group; edge.testFillGroup = group;
  }
}

/** Authored cells with complete source-owned rows and alternating white gaps. */
export function buildOrderListingGeometryDocument({ variant = 'basic', pageCount = 1, rowsPerPage = 2, rotation = 90, wrapped = true } = {}) {
  const pages = [];
  for (let pageNumber = 1; pageNumber <= pageCount; pageNumber++) {
    const page = buildOrderHeaderPage({ variant, pageNumber, pageCount, rotation });
    const footer = page.textItems.pop();
    footer.id = `orders-p${pageNumber}-footer`;
    const columns = COLUMN_LAYOUTS[variant];
    const headerBottom = page.textItems.filter(item => item.text === 'Name').at(-1).y;
    const start = headerBottom + 10;
    for (let index = 0; index < rowsPerPage; index++) {
      const serial = (pageNumber - 1) * rowsPerPage + index;
      const number = String(serial + 1).padStart(3, '0');
      const key = serial === 0 ? '00TEST-001.A' : serial === 1 ? '00test-001.a' : `00TEST-${number}.A`;
      const top = start + index * 48, baseline = top + 12;
      const data = {
        'Resident Name': wrapped ? [`Test, Resident ${number}`, `(${key})`] : [`Test, Resident ${number} (${key})`],
        'Order Summary': serial % 2
          ? wrapped ? ['Lorazepam 0.5 mg', 'every 6 hours PRN'] : ['Lorazepam 0.5 mg every 6 hours PRN']
          : wrapped ? ['Risperidone 0.25 mg tablet', 'twice per day. Active Pharmacy are source words.'] : ['Risperidone 0.25 mg tablet twice per day.'],
        'Order ID': [`TEST-O-${number}`], 'Order Category': ['Pharmacy'], 'Order Status': [serial % 2 ? 'On hold' : 'Active'],
        'Order Date': ['03/01/2027'], 'Start Date': ['03/01/2027'], 'End Date': [], 'Discontinued Date': [], 'Hold Date': [], 'Resume Date': [],
        'Revision Date': serial % 2 ? ['03/05/2027', '08:00'] : ['03/04/2027'],
        'Supply Last Order Date': serial % 2 ? ['03/01/2027'] : [], 'Supply Reorder': ['N'],
      };
      for (const [label, x] of columns) {
        for (const [line, text] of data[label].entries()) addOrderText(page, text, x, baseline + line * 9.2);
      }
      if (index % 2 === 0) addOrderRectangle(page, 20, top, 772, top + 48);
    }
    page.textItems.push(footer); pages.push(page);
  }
  return refreshOrderDocument({ fileName: 'synthetic-orders-v15.pdf', pageCount, text: '', pages });
}

export const orderListingPdfBytes = (document, options) => ordersGeometryPdfBytes(document ?? buildOrderListingGeometryDocument(), options);

/** Authored adjacent cells that PDF.js combines inside one shared BT/ET. */
export function buildOrderListingMergedGeometryDocument(options = {}) {
  const document = buildOrderListingGeometryDocument({ ...options, variant: 'basic', wrapped: false });
  for (const page of document.pages) for (const item of page.textItems) {
    if (item.x === 214 && item.text.startsWith('Risperidone')) {
      item.text = 'Risperidone 0.25 mg tablet. Test directions twice per day.';
      // This authored Helvetica 7.2-point string's advance is independently
      // checked through the real PDF reader; its own glyphs end before x400.
      item.width = 183.276;
    }
  }
  return refreshOrderDocument(document);
}

/**
 * Write a self-contained authored PDF in RAM. Source text items are emitted
 * exactly in their supplied array order; segments follow in their own supplied
 * order. A displayed 792 x 612 page with /Rotate 90 uses a raw 612 x 792 media
 * box and the inverse viewport transform, rather than merely changing metadata.
 */
export function ordersGeometryPdfBytes(document, { sharedTextObject = false } = {}) {
  if (!Array.isArray(document?.pages) || !document.pages.length) {
    throw new Error('Authored Orders PDF needs at least one page.');
  }
  const objects = ['<< /Type /Catalog /Pages 2 0 R >>', '',
    '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>'];
  const ids = [];
  for (const page of document.pages) {
    if (![0, 90].includes(page.rotation) || ![page.width, page.height].every(value => Number.isFinite(value) && value > 0)) {
      throw new Error('Authored Orders PDF supports upright and quarter-turn pages.');
    }
    if (page.images?.length) throw new Error('Authored Orders PDF image placement is not implemented.');
    const toRaw = (x, y) => page.rotation === 90 ? [y, x] : [x, page.height - y];
    const draw = [];
    if (sharedTextObject) draw.push('BT');
    for (const item of page.textItems) {
      const angle = (item.rotation ?? 0) * Math.PI / 180;
      const c = Math.cos(angle), s = Math.sin(angle), point = toRaw(item.x, item.y);
      const matrix = page.rotation === 90 ? [s, c, -c, s, ...point] : [c, -s, s, c, ...point];
      draw.push(`${sharedTextObject ? '' : 'BT '}/F1 ${pdfNumber(item.testFontSize ?? 7.2)} Tf ${matrix.map(pdfNumber).join(' ')} Tm (${escapePdf(item.text)}) Tj${sharedTextObject ? '' : ' ET'}`);
    }
    if (sharedTextObject) draw.push('ET');
    const emittedFills = new Set();
    for (const segment of page.segments) {
      if (segment.testFillGroup !== undefined) {
        if (emittedFills.has(segment.testFillGroup)) continue;
        emittedFills.add(segment.testFillGroup);
        const edges = page.segments.filter(edge => edge.testFillGroup === segment.testFillGroup);
        if (edges.length !== 4) throw new Error('Authored filled rectangle requires four source edges.');
        const start = toRaw(edges[0].x1, edges[0].y1);
        draw.push(`${start.map(pdfNumber).join(' ')} m ${edges.slice(0, 3).map(edge => `${toRaw(edge.x2, edge.y2).map(pdfNumber).join(' ')} l`).join(' ')} h f`);
        continue;
      }
      const a = toRaw(segment.x1, segment.y1), b = toRaw(segment.x2, segment.y2);
      draw.push(`${pdfNumber(segment.lineWidth)} w ${a.map(pdfNumber).join(' ')} m ${b.map(pdfNumber).join(' ')} l ${segment.stroked ? 'S' : 'n'}`);
    }
    const stream = draw.join('\n');
    const rawWidth = page.rotation === 90 ? page.height : page.width;
    const rawHeight = page.rotation === 90 ? page.width : page.height;
    const pageId = objects.length + 1, contentId = pageId + 1;
    ids.push(pageId);
    objects.push(`<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${pdfNumber(rawWidth)} ${pdfNumber(rawHeight)}] /Rotate ${page.rotation} /Resources << /Font << /F1 3 0 R >> >> /Contents ${contentId} 0 R >>`);
    objects.push(`<< /Length ${Buffer.byteLength(stream)} >>\nstream\n${stream}\nendstream`);
  }
  objects[1] = `<< /Type /Pages /Count ${ids.length} /Kids [${ids.map(id => `${id} 0 R`).join(' ')}] >>`;
  let content = '%PDF-1.7\n';
  const offsets = [0];
  objects.forEach((object, index) => {
    offsets.push(Buffer.byteLength(content));
    content += `${index + 1} 0 obj\n${object}\nendobj\n`;
  });
  const start = Buffer.byteLength(content);
  content += `xref\n0 ${objects.length + 1}\n0000000000 65535 f \n`;
  content += offsets.slice(1).map(offset => `${String(offset).padStart(10, '0')} 00000 n \n`).join('');
  content += `trailer\n<< /Size ${objects.length + 1} /Root 1 0 R >>\nstartxref\n${start}\n%%EOF\n`;
  return new Uint8Array(Buffer.from(content));
}

function pdfNumber(value) {
  if (!Number.isFinite(value)) throw new Error('Authored PDF coordinates must be finite.');
  return String(Number(value.toFixed(6)));
}

function escapePdf(value) {
  if (typeof value !== 'string' || /[^\x20-\x7e]/.test(value)) {
    throw new Error('Authored Orders PDF text must use printable ASCII.');
  }
  return value.replace(/\\/g, '\\\\').replace(/\(/g, '\\(').replace(/\)/g, '\\)');
}
