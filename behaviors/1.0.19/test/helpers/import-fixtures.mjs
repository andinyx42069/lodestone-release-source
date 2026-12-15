// SPDX-License-Identifier: AGPL-3.0-or-later
// Authored numbered synthetic fixture; copied from the matching engine's public fixture
// with explicit PCC-style coverage and facility metadata for app import tests.
import assert from 'node:assert/strict';
import { BEHAVIOR_COLUMN_LABELS, INTERVENTION_COLUMN_LABELS } from '../../vendor/report-engine/dist/index.js';
export { buildGeometryDocument };
function buildGeometryDocument() {
  const pages = [
    buildPage(1, { name: 'Test, Resident 01', mrn: '1001', location: ['North', '101-A'] }, [
      {
        effective: '1/2/2026 08:00', documented: '1/2/2026 08:05', by: 'Test User', top: 300, bottom: 360,
        behaviorImages: ['No Behaviors Observed'], interventionImages: ['No Interventions Attempted'], vectorBehaviors: [], vectorInterventions: [], outcomes: [],
      },
      {
        effective: '1/2/2026 12:00', documented: '1/2/2026 12:06', by: 'Test User', top: 370, bottom: 430,
        behaviorImages: ['Pacing'], interventionImages: ['Toilet'], vectorBehaviors: ['Agitated'], vectorInterventions: [], outcomes: [{ intervention: 'Redirect', outcome: 'Better (improved)' }],
      },
    ]),
    buildPage(2, { name: 'Test, Resident 02', mrn: '2002', location: ['South', '202-B'] }, [
      {
        effective: '1/3/2026 09:00', documented: '1/3/2026 09:10', by: 'Test User', top: 300, bottom: 360,
        behaviorImages: [], interventionImages: [], vectorBehaviors: ['Refusing Care'], vectorInterventions: ['Reapproach'], outcomes: [{ intervention: 'Reapproach', outcome: 'Same (unchanged)' }],
      },
    ]),
    buildPage(3, undefined, [
      {
        effective: '1/4/2026 10:00', documented: '1/4/2026 10:09', by: 'Test User', top: 300, bottom: 360,
        behaviorImages: ['No Behaviors Observed'], interventionImages: ['No Interventions Attempted'], vectorBehaviors: [], vectorInterventions: [], outcomes: [],
      },
    ], true),
  ];
  return {
    fileName: 'Behavior Monitoring and Interventions Report.pdf',
    pageCount: pages.length,
    text: pages.flatMap((page) => page.textItems.map((item) => item.text)).join('\n'),
    pages,
  };
}

/** Synthetic PCC footer layout: coverage label/value are separate PDF items on page 3 only. */
export function buildSplitCoverageDocument({range='01/02/2026 to 01/04/2026',conflictingRange=null}={}) {
  const document=buildGeometryDocument();
  for(const page of document.pages)page.textItems=page.textItems.filter(item=>!item.text.startsWith('Date Range:'));
  const page=document.pages.at(-1);
  let index=page.textItems.length;
  const add=(text,y)=>page.textItems.push(textItem(page.pageNumber,index++,text,420,y));
  add('Date Range:',540);add('',546);
  if(range!==null)add(range,553);
  add('',559);
  if(conflictingRange!==null){add('Date Range:',568);add(conflictingRange,580);}
  add('Page 3 of 3',596);
  document.text=document.pages.flatMap(p=>p.textItems.map(item=>item.text)).join('\n');
  return document;
}

/** Synthetic PCC final parameter page, with all three observation pages unchanged. */
export function buildTrailingMetadataDocument({mode='filters',range='January 2, 2026 to January 4, 2026'}={}) {
  assert.ok(['filters','header-only'].includes(mode),'Unknown synthetic metadata mode');
  const document=buildGeometryDocument(),first=document.pages[0];
  first.textItems.push(textItem(1,first.textItems.length,'User: Test User',20,16));
  first.textItems.push(textItem(1,first.textItems.length,'Facility Code: COMMONS',590,16));
  if(mode==='filters')for(const page of document.pages)page.textItems=page.textItems.filter(item=>!item.text.startsWith('Date Range:'));
  const pageNumber=4,textItems=[];
  const add=(text,x,y)=>textItems.push(textItem(pageNumber,textItems.length,text,x,y));
  add('Behavior Monitoring and Interventions Report',20,33);
  add('',20,49);add('User: Test User',20,49);
  add('Facility Code: COMMONS',590,32);
  if(mode==='filters'){
    add('',20,81);add('Filters',20,81);
    add('',20,103);add('Date Range:',20,103);
    add('',20,125);if(range!==null)add(range,20,125);
  }
  add('',699,587);add('Page 4 of 4',699,587);
  document.pages.push({pageNumber,width:792,height:612,rotation:0,textItems,
    segments:[segment(pageNumber,0,20,57,772,57,0.5)],images:[]});
  document.pageCount=document.pages.length;
  document.text=document.pages.flatMap(page=>page.textItems.map(item=>item.text)).join('\n');
  return document;
}

function buildPage(pageNumber, resident, rows, splitDocumentationHeaders = false) {
  const textItems = [];
  const segments = [];
  const images = [];
  let textIndex = 0;
  let segmentIndex = 0;
  const addText = (text, x, y, rotation = 0) => textItems.push(textItem(pageNumber, textIndex++, text, x, y, rotation));
  addText('Lodestone Commons', 20, 30);
  addText('Behavior Monitoring and Interventions Report', 20, 50);
  addText('Jan 5, 2026 11:00 AM', 20, 70);
  addText('Date Range: 01/02/2026 - 01/04/2026', 420, 70);
  addText('Facility #: COMMONS', 420, 30);
  addText('What behavior(s) was observed?', 300, 120);
  addText('What intervention(s) was attempted and what was the outcome(s)?', 600, 120);
  if (resident) {
    addText(`${resident.name} (${resident.mrn})`, 20, 100);
    addText(`Location: ${resident.location[0]}`, 200, 100);
    addText(resident.location[1], 300, 100);
  }

  if (splitDocumentationHeaders) {
    [['Effective', 'Date'], ['Documented', 'Date'], ['Documented', 'By']].forEach((parts, index) => {
      parts.forEach((part, partIndex) => addText(part, 35 + index * 30, 245 + partIndex * 8, -90));
    });
  } else {
    ['Effective Date', 'Documented Date', 'Documented By'].forEach((label, index) => addText(label, 35 + index * 30, 250, -90));
  }
  BEHAVIOR_COLUMN_LABELS.forEach((label, index) => addText(label, 115 + index * 10, 250, -90));
  INTERVENTION_COLUMN_LABELS.forEach((label, index) => addText(label, 605 + index * 10, 250, -90));

  const verticalBoundaries = [20, 50, 80, 110, ...Array.from({ length: 63 }, (_, index) => 120 + index * 10)];
  verticalBoundaries.forEach((x) => segments.push(segment(pageNumber, segmentIndex++, x, 100, x, 500, 0.5)));

  rows.forEach((row, rowIndex) => {
    segments.push(segment(pageNumber, segmentIndex++, 20, row.top, 730, row.top, 0.5));
    segments.push(segment(pageNumber, segmentIndex++, 20, row.bottom, 730, row.bottom, 0.5));
    const y = row.top + 15;
    addText(row.effective, 25, y);
    addText(row.documented, 55, y);
    addText(row.by, 85, y);
    row.behaviorImages.forEach((label, index) => images.push(image(pageNumber, rowIndex * 20 + index, behaviorCenter(label), (row.top + row.bottom) / 2)));
    row.interventionImages.forEach((label, index) => images.push(image(pageNumber, rowIndex * 20 + 10 + index, interventionCenter(label), (row.top + row.bottom) / 2)));
    row.vectorBehaviors.forEach((label) => {
      const tick = vectorTickSegments(pageNumber, behaviorCenter(label), (row.top + row.bottom) / 2, 2_000 + segmentIndex);
      segments.push(...tick);
      segmentIndex += tick.length;
    });
    row.vectorInterventions.forEach((label) => {
      const tick = vectorTickSegments(pageNumber, interventionCenter(label), (row.top + row.bottom) / 2, 2_000 + segmentIndex);
      segments.push(...tick);
      segmentIndex += tick.length;
    });
    row.outcomes.forEach(({ intervention, outcome }) => addText(outcome, interventionCenter(intervention), row.bottom - 8, -90));
  });

  segments.push(segment(pageNumber, segmentIndex++, 10, 85, 780, 85, 1));
  segments.push(segment(pageNumber, segmentIndex++, 10, 95, 10, 500, 1));
  return { pageNumber, width: 792, height: 612, rotation: 90, textItems, segments, images };
}

function behaviorCenter(label) {
  const index = BEHAVIOR_COLUMN_LABELS.indexOf(label);
  assert.notEqual(index, -1, `unknown behavior label ${label}`);
  return 115 + index * 10;
}

function interventionCenter(label) {
  const index = INTERVENTION_COLUMN_LABELS.indexOf(label);
  assert.notEqual(index, -1, `unknown intervention label ${label}`);
  return 605 + index * 10;
}

function textItem(pageNumber, index, text, x, y, rotation = 0) {
  return { id: `p${pageNumber}:text:${index}`, pageNumber, text, x, y, width: text.length * 4, height: 8, transform: [1, 0, 0, 1, x, y], rotation };
}

function segment(pageNumber, index, x1, y1, x2, y2, lineWidth) {
  return { id: `p${pageNumber}:segment:${index}`, pageNumber, opIndex: index, pathIndex: index, x1, y1, x2, y2, lineWidth, stroked: true };
}

function vectorTickSegments(pageNumber, x, y, startIndex) {
  return [
    segment(pageNumber, startIndex, x - 2.2, y + 0.5, x - 0.8, y + 2.3, 0.7),
    segment(pageNumber, startIndex + 1, x - 0.8, y + 2.3, x + 2.2, y - 2.3, 0.7),
  ];
}

function image(pageNumber, index, x, y) {
  return { id: `p${pageNumber}:image:${index}`, pageNumber, opIndex: index, resourceId: 'tick', x: x - 4, y: y - 4, width: 8, height: 8, transform: [8, 0, 0, 8, x - 4, y - 4] };
}

/** Generate an in-memory PDF from the numbered synthetic 65-column cases. */
export function behaviorPdfBytes(document = buildGeometryDocument()) {
  return pdfBytes(document.pages.map((page) => {
    const draw = [];
    for (const item of page.textItems) {
      const matrix = item.rotation === -90 ? `0 1 -1 0 ${item.x} ${612-item.y}` : `1 0 0 1 ${item.x} ${612-item.y}`;
      draw.push(`BT /F1 ${item.y > 280 ? 2 : 5} Tf ${matrix} Tm (${escapePdf(item.text)}) Tj ET`);
    }
    for (const line of page.segments) {
      draw.push(`${line.lineWidth} w ${line.x1} ${612-line.y1} m ${line.x2} ${612-line.y2} l S`);
    }
    for (const image of page.images) {
      const x = image.x+image.width/2, y=image.y+image.height/2;
      draw.push(`0.7 w ${x-2.2} ${612-y-0.5} m ${x-0.8} ${612-y-2.3} l ${x+2.2} ${612-y+2.3} l S`);
    }
    return draw.join('\n');
  }));
}
export function textPdfBytes(lines) {
  return pdfBytes([lines.map((text,index)=>`BT /F1 9 Tf 1 0 0 1 30 ${580-index*13} Tm (${escapePdf(text)}) Tj ET`).join('\n')]);
}
function escapePdf(text) {return text.replace(/\\/g,'\\\\').replace(/\(/g,'\\(').replace(/\)/g,'\\)');}
function pdfBytes(streams) {
  const objects = ['<< /Type /Catalog /Pages 2 0 R >>', '', '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>'];
  const pages=[];
  for (const stream of streams) {
    const pageId=objects.length+1, contentId=pageId+1; pages.push(pageId);
    objects.push(`<< /Type /Page /Parent 2 0 R /MediaBox [0 0 792 612] /Resources << /Font << /F1 3 0 R >> >> /Contents ${contentId} 0 R >>`);
    objects.push(`<< /Length ${Buffer.byteLength(stream)} >>\nstream\n${stream}\nendstream`);
  }
  objects[1]=`<< /Type /Pages /Count ${pages.length} /Kids [${pages.map(id=>`${id} 0 R`).join(' ')}] >>`;
  let content='%PDF-1.7\n'; const offsets=[0];
  objects.forEach((object,index)=>{offsets.push(Buffer.byteLength(content));content+=`${index+1} 0 obj\n${object}\nendobj\n`;});
  const xref=Buffer.byteLength(content);
  content+=`xref\n0 ${objects.length+1}\n0000000000 65535 f \n`+offsets.slice(1).map(x=>`${String(x).padStart(10,'0')} 00000 n \n`).join('');
  content+=`trailer\n<< /Size ${objects.length+1} /Root 1 0 R >>\nstartxref\n${xref}\n%%EOF\n`;
  return new Uint8Array(Buffer.from(content));
}
