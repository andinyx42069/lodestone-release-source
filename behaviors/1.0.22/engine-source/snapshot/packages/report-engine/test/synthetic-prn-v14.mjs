// Entirely authored public fixture. Layout, dates, identities and source cells
// are generic Test records, not a transcription or transformation of an original clinical report.
import {textPdfBytes} from './synthetic-behavior-v1.mjs';
const COLUMN_LAYOUT=[
  ['Resident',24],['Administered PRN Schedule',235],['Administered Date',500],
  ['Administered By',645],['Follow-up Status',765],
];

export function buildPrnGeometryDocument({layout='pcc-columns',pageCount=1,rowsPerPage=1}={}){
  const pages=[];
  for(let pageNumber=1;pageNumber<=pageCount;pageNumber++){
    const page={pageNumber,width:900,height:640,rotation:0,textItems:[],segments:[],images:[]};
    const add=(text,x,y)=>addPrnText(page,text,x,y);
    const labelled=layout==='labelled-vertical';
    add(labelled?'Facility: Test Facility 01':'Test Facility 01',24,24);
    add('PRN Medication Audit Report',24,44);
    add('User: Test User',24,62);
    add(labelled?'Facility #: TEST-CODE-01':'Facility Code: TEST-CODE-01',500,62);
    add((labelled?'Date Range: ':'')+'03/01/2027 - 03/05/2027',24,82);
    if(labelled){
      COLUMN_LAYOUT.forEach(([label],index)=>add(label==='Resident'?'Resident Name':label,24,108+index*16));
    }else{
      COLUMN_LAYOUT.forEach(([label,x])=>add(label,x,118));
    }
    for(let rowIndex=0;rowIndex<rowsPerPage;rowIndex++){
      const serial=(pageNumber-1)*rowsPerPage+rowIndex;
      const row=syntheticPrnRow(serial,labelled);
      if(labelled){
        const top=230+rowIndex*160;
        [row.resident,row.schedule,row.effective,'Active',row.administered,'Test User',row.status]
          .forEach((text,index)=>add(text,24,top+index*16));
      }else{
        const top=150+rowIndex*90;
        add(row.resident,24,top);add(row.schedule,235,top);add(row.effective,235,top+18);
        add(row.administered,500,top);add('Test User',645,top);add(row.status,765,top);
      }
    }
    pages.push(page);
  }
  return refreshPrnDocument({fileName:'synthetic-prn-v14.pdf',pageCount:pages.length,text:'',pages});
}

export function syntheticPrnRow(index=0,labelled=false){
  const number=String(index+1).padStart(3,'0'),opaque=['00TEST-001.A','00test-001.a','000003'][index%3];
  return {
    resident:`Test, Resident ${number} (${labelled?String(index+101).padStart(6,'0'):opaque})`,
    schedule:index%2?'Zolpidem 5 mg at bedtime as needed':'Lorazepam 0.5 mg every 6 hours as needed',
    effective:'Effective Start Date: 02/20/2027 08:00',
    administered:index%2?'03/04/2027 21:05':'03/02/2027 10:15',
    status:['Effective','Ineffective','Unknown'][index%3],
  };
}

/** Two authored administrations with a blank repeated resident and complete own order. */
export function buildPrnContinuationDocument({samePage=false}={}){
  const document=buildPrnGeometryDocument({pageCount:samePage?1:2,rowsPerPage:samePage?2:1});
  const page=document.pages.at(-1),second=syntheticPrnRow(1);
  page.textItems=page.textItems.filter(item=>item.text!==second.resident);
  return refreshPrnDocument(document);
}

/** One complete printed order section with two separate administrations. */
export function buildPrnSharedOrderDocument(){
  const document=buildPrnContinuationDocument({samePage:true});
  document.pages[0].textItems=document.pages[0].textItems.filter(item=>!(item.x===235&&item.y>=240&&item.y<=258));
  return refreshPrnDocument(document);
}

/** A recognized final detail column, excluded from every canonical field. */
export function buildPrnTerminalMedicationDocument({pageCount=1,rowsPerPage=1,detail='AUTHORED_UNEXPORTED_DETAIL'}={}){
  const document=buildPrnGeometryDocument({pageCount,rowsPerPage});
  for(const page of document.pages){
    page.width=1100;
    addPrnText(page,'Medication',930,118);
    for(let rowIndex=0;rowIndex<rowsPerPage;rowIndex++)insertPrnTextAfter(page,page.textItems.find(item=>item.x===765&&item.y===150+rowIndex*90),detail,930,150+rowIndex*90);
  }
  return refreshPrnDocument(document);
}

/** Exact optional source-state heading between Schedule and Date; never canonical. */
export function buildPrnStatusColumnDocument({pageCount=1,rowsPerPage=1,detail='AUTHORED_STATE',terminalMedication=true}={}){
  const document=terminalMedication?buildPrnTerminalMedicationDocument({pageCount,rowsPerPage}):buildPrnGeometryDocument({pageCount,rowsPerPage});
  for(const page of document.pages){
    addPrnText(page,'Status',430,118);
    for(let rowIndex=0;rowIndex<rowsPerPage;rowIndex++)insertPrnTextBefore(page,page.textItems.find(item=>item.x===500&&item.y===150+rowIndex*90),detail,430,150+rowIndex*90);
  }
  return refreshPrnDocument(document);
}

/** A genuinely empty printed slot; authoritative Facility Code stays explicit. */
export function buildPrnBlankNumberSlotDocument({pageCount=1,rowsPerPage=1}={}){
  const document=buildPrnStatusColumnDocument({pageCount,rowsPerPage});
  for(const page of document.pages)addPrnText(page,'Facility #:',500,96);
  return refreshPrnDocument(document);
}

/** Split authored source text at contiguous positions, preserving literal spaces. */
export function splitPrnText(document,original,parts,{pageNumber=1}={}){
  if(parts.join('')!==original)throw new Error('Fragmentation must preserve every authored source character.');
  const page=document.pages.find(page=>page.pageNumber===pageNumber),matches=page.textItems.filter(item=>item.text===original);
  if(matches.length!==1)throw new Error('The authored fragmentation must select exactly one item.');
  const source=matches[0],index=page.textItems.indexOf(source);page.textItems=page.textItems.filter(item=>item!==source);
  let x=source.x;
  const fragments=[];for(const text of parts){const item=addPrnText(page,text,x,source.y);fragments.push(item);x+=item.width;}
  page.textItems=page.textItems.filter(item=>!fragments.includes(item));page.textItems.splice(index,0,...fragments);
  return refreshPrnDocument(document);
}

// Exact already-delivered authored app fixture. This preserves its old parser
// contract, including an ignored follow-up narrative and no header User field.
export const LEGACY_APP_PRN_LINES=[
  'PRN Medication Audit Report','Facility: Lodestone Commons','Facility #: COMMONS',
  'Date Range: 01/02/2026 - 01/04/2026','Resident Name','Administered PRN Schedule',
  'Administered Date','Administered By','Follow-up Status','Test, Resident 01 (1001)',
  'Lorazepam 0.5 mg every 6 hours as needed','Effective Start Date: 01/01/2026 08:00',
  'Active','01/03/2026 12:10','Test User','Effective','SYNTHETIC_NOTE_DO_NOT_IMPORT',
];
export function buildLegacyAppPrnGeometryDocument(){
  const page={pageNumber:1,width:792,height:612,rotation:0,textItems:[],segments:[],images:[]};
  LEGACY_APP_PRN_LINES.forEach((text,index)=>{const item=addPrnText(page,text,30,32+index*13);item.height=9;});
  return refreshPrnDocument({fileName:'synthetic-legacy-app-prn.pdf',pageCount:1,text:'',pages:[page]});
}
export const legacyAppPrnPdfBytes=()=>textPdfBytes(LEGACY_APP_PRN_LINES);

export function addPrnText(page,text,x,y){
  let index=page.textItems.length;while(page.textItems.some(item=>item.id===`prn-p${page.pageNumber}-text-${index}`))index++;
  const item={id:`prn-p${page.pageNumber}-text-${index}`,pageNumber:page.pageNumber,text,x,y,width:text.length*4,height:8,transform:[1,0,0,1,x,y],rotation:0};
  page.textItems.push(item);return item;
}

// Fixture authors choose the declared cell slot explicitly. Mutation helpers
// and refreshPrnDocument never sort or repair a supplied source array.
export function insertPrnTextBefore(page,anchor,text,x,y){if(!anchor||!page.textItems.includes(anchor))throw new Error('Authored cell slot is missing.');const item=addPrnText(page,text,x,y);page.textItems.pop();page.textItems.splice(page.textItems.indexOf(anchor),0,item);return item;}
export function insertPrnTextAfter(page,anchor,text,x,y){if(!anchor||!page.textItems.includes(anchor))throw new Error('Authored cell slot is missing.');const item=addPrnText(page,text,x,y);page.textItems.pop();page.textItems.splice(page.textItems.indexOf(anchor)+1,0,item);return item;}

export function refreshPrnDocument(document){
  document.pageCount=document.pages.length;
  document.text=document.pages.map(page=>page.textItems.map(item=>item.text).join('\n')).join('\n\n');
  return document;
}

export function changePrnText(document,original,replacement,{pageNumber=1}={}){
  const page=document.pages.find(page=>page.pageNumber===pageNumber);
  const matches=page.textItems.filter(item=>item.text===original);
  if(matches.length!==1)throw new Error('The authored fixture mutation must select exactly one item.');
  matches[0].text=replacement;matches[0].width=replacement.length*4;
  return refreshPrnDocument(document);
}

/** Generate a self-contained in-memory PDF from the authored positioned cells. */
export function prnGeometryPdfBytes(document=buildPrnGeometryDocument()){
  const streams=document.pages.map(page=>page.textItems.map(item=>
    `BT /F1 ${item.testFontSize??7} Tf 1 0 0 1 ${item.x} ${page.height-item.y} Tm (${escapePdf(item.text)}) Tj ET`
  ).join('\n'));
  const objects=['<< /Type /Catalog /Pages 2 0 R >>','','<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>'];
  const ids=[];
  for(let index=0;index<streams.length;index++){
    const page=document.pages[index],stream=streams[index],pageId=objects.length+1,contentId=pageId+1;ids.push(pageId);
    objects.push(`<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${page.width} ${page.height}] /Resources << /Font << /F1 3 0 R >> >> /Contents ${contentId} 0 R >>`);
    objects.push(`<< /Length ${Buffer.byteLength(stream)} >>\nstream\n${stream}\nendstream`);
  }
  objects[1]=`<< /Type /Pages /Count ${ids.length} /Kids [${ids.map(id=>`${id} 0 R`).join(' ')}] >>`;
  let content='%PDF-1.7\n';const offsets=[0];
  objects.forEach((object,index)=>{offsets.push(Buffer.byteLength(content));content+=`${index+1} 0 obj\n${object}\nendobj\n`;});
  const start=Buffer.byteLength(content);
  content+=`xref\n0 ${objects.length+1}\n0000000000 65535 f \n`+offsets.slice(1).map(offset=>`${String(offset).padStart(10,'0')} 00000 n \n`).join('');
  content+=`trailer\n<< /Size ${objects.length+1} /Root 1 0 R >>\nstartxref\n${start}\n%%EOF\n`;
  return new Uint8Array(Buffer.from(content));
}

function escapePdf(text){return text.replace(/\\/g,'\\\\').replace(/\(/g,'\\(').replace(/\)/g,'\\)');}

// Independently authored complete interval beside an unrelated optional slot.
// Raw printed fields remain distinct despite sharing one visual baseline.
export function buildPrnSharedHeaderIntervalDocument({pageCount=1,labelled=false}={}){
  const document=buildPrnBlankNumberSlotDocument({pageCount});
  for(const page of document.pages){
    const interval=page.textItems.find(item=>item.text==='03/01/2027 - 03/05/2027');
    interval.y=96;interval.transform[5]=96;
    if(labelled){interval.text='Date Range: '+interval.text;interval.width=interval.text.length*4;}
  }
  return refreshPrnDocument(document);
}

export function buildPrnWrappedResidentDocument(){
  const document=buildPrnGeometryDocument({rowsPerPage:2}),page=document.pages[0];
  const source=page.textItems.find(item=>item.text===syntheticPrnRow(0).resident);
  const match=/^(.+)\s+\(([^()\s]+)\)$/.exec(source.text);
  source.text=match[1];source.width=source.text.length*4;
  insertPrnTextAfter(page,source,`(${match[2]})`,source.x,source.y+16);
  return refreshPrnDocument(document);
}

/** Opaque secondary captions; invented words/value have no canonical meaning. */
export function buildPrnSecondaryCaptionDocument({pageCount=1,descriptor='(Test Descriptor = 37)',comprehensive=false}={}){
  const document=comprehensive?buildPrnSharedHeaderIntervalDocument({pageCount}):buildPrnBlankNumberSlotDocument({pageCount});
  for(const page of document.pages){
    const heading=page.textItems.find(item=>item.text==='Administered Date');
    heading.width=heading.text.length*4.2;
    const width=descriptor.length*3.6;
    const caption=addPrnText(page,descriptor,heading.x+heading.width/2-width/2,134);
    caption.testFontSize=6;caption.width=width;
    addPrnText(page,'Class',930,134);
    if(comprehensive){
      addPrnText(page,'Time: 16:30EXAMPLEDISPLAY',700,24);
      const prefix=addPrnText(page,`Page ${page.pageNumber} of`,760,62);addPrnText(page,String(pageCount),prefix.x+prefix.width+8,62);
      const resident=page.textItems.find(item=>/^Test, Resident \d+ \(/.test(item.text));
      const match=/^(.+)\s+\(([^()\s]+)\)$/.exec(resident.text);
      resident.text=match[1];resident.width=resident.text.length*4;insertPrnTextAfter(page,resident,`(${match[2]})`,resident.x,resident.y+16);
    }
  }
  return refreshPrnDocument(document);
}
export const buildPrnComprehensiveDocument=options=>buildPrnSecondaryCaptionDocument({pageCount:2,...options,comprehensive:true});

/** Complete own printed label wraps; the WHOLE scalar stays opaque identity. */
export function buildPrnWrappedEffectiveDocument({pageCount=1,scalar='** Example: 02/20/2027 08:00',threeLines=false,comprehensive=false}={}){
  const document=comprehensive?buildPrnComprehensiveDocument({pageCount}):buildPrnGeometryDocument({pageCount});
  for(const page of document.pages){
    const source=page.textItems.find(item=>item.text===syntheticPrnRow().effective);
    source.text=threeLines?'Effective':'Effective Start';source.width=source.text.length*4;
    const finalLabel=threeLines?insertPrnTextAfter(page,source,'Start',235,180):source;
    insertPrnTextAfter(page,finalLabel,`Date: ${scalar}`,235,threeLines?192:184);
  }
  return refreshPrnDocument(document);
}

/** Inline known-label start after a retained medication/instruction prefix. */
export function buildPrnInlineWrappedEffectiveDocument({pageCount=1,separator=';',threeLines=false,comprehensive=false,scalar='** Example: 02/20/2027 08:00'}={}){
  const document=buildPrnWrappedEffectiveDocument({pageCount,threeLines,comprehensive,scalar});
  for(const page of document.pages){
    const schedule=page.textItems.find(item=>item.text===syntheticPrnRow(page.pageNumber-1).schedule);
    const fragment=page.textItems.find(item=>item.text===(threeLines?'Effective':'Effective Start'));
    schedule.text+=separator+fragment.text;schedule.width=schedule.text.length*2.5;schedule.testFontSize=5;
    page.textItems=page.textItems.filter(item=>item!==fragment);
    const final=page.textItems.find(item=>item.text===`Date: ${scalar}`);final.y=threeLines?182:166;final.transform[5]=final.y;
    if(threeLines){const start=page.textItems.find(item=>item.text==='Start');start.y=166;start.transform[5]=166;}
  }
  return refreshPrnDocument(document);
}

/** Earlier unowned Schedule text must not take a later lone dose's identity. */
export function buildPrnLoneLaterAdministrationDocument({gap=90}={}){
  const document=buildPrnContinuationDocument({samePage:true}),page=document.pages[0];
  page.textItems=page.textItems.filter(item=>!(item.x===235&&item.y===168)&&!(item.y===150&&item.x>=500));
  for(const item of page.textItems)if(item.y>=240){item.y+=gap-90;item.transform[5]=item.y;}
  return refreshPrnDocument(document);
}

/** A later unadministered block cannot lend its field to an earlier dose. */
export function buildPrnEarlierAdministrationLaterFieldDocument({gap=90}={}){
  const document=buildPrnContinuationDocument({samePage:true}),page=document.pages[0];
  page.textItems=page.textItems.filter(item=>!(item.x===235&&item.y===168)&&!(item.y===240&&item.x>=500));
  for(const item of page.textItems)if(item.y>=240){item.y+=gap-90;item.transform[5]=item.y;}
  return refreshPrnDocument(document);
}

/** A tall but complete own Schedule block with two administrations. */
export function buildPrnLongSharedOrderDocument(){
  const document=buildPrnSharedOrderDocument(),page=document.pages[0];
  const field=page.textItems.find(item=>item.text===syntheticPrnRow().effective);field.y=216;field.transform[5]=216;
  for(const[text,y]of [['AUTHORED INSTRUCTION A',166],['AUTHORED INSTRUCTION B',182],['AUTHORED INSTRUCTION C',198]])insertPrnTextBefore(page,field,text,235,y);
  return refreshPrnDocument(document);
}

/** Explicit authored column-major serialization of one shared Schedule cell. */
export function buildPrnColumnMajorSharedOrderDocument(){
  const document=buildPrnSharedOrderDocument(),page=document.pages[0],body=page.textItems.filter(item=>item.y>=150);
  page.textItems=[...page.textItems.filter(item=>item.y<150),...body.filter(item=>item.x<500),...body.filter(item=>item.x===500),...body.filter(item=>item.x===645),...body.filter(item=>item.x===765)];
  return refreshPrnDocument(document);
}

