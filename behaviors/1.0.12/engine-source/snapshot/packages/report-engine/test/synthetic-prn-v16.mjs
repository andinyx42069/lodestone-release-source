// Entirely authored Test-only geometry. No source clinical document is copied.
import {addPrnText,buildPrnSecondaryCaptionDocument,refreshPrnDocument,syntheticPrnRow} from './synthetic-prn-v14.mjs';

export function addPrnRectangle(page,left,top,right,bottom){
  const index=page.segments.length,points=[[left,top],[right,top],[right,bottom],[left,bottom],[left,top]];
  for(let at=0;at<4;at++)page.segments.push({id:`prn16-p${page.pageNumber}-segment-${index+at}`,pageNumber:page.pageNumber,opIndex:index,pathIndex:0,x1:points[at][0],y1:points[at][1],x2:points[at+1][0],y2:points[at+1][1],lineWidth:1,stroked:false});
}

/** Complete cells are vertically centered independently within their own row. */
export function buildPrnFencedDocument({pageCount=1}={}){
  const document=buildPrnSecondaryCaptionDocument({pageCount});
  for(const page of document.pages){
    page.textItems=page.textItems.filter(item=>item.y<145);
    for(let index=0;index<2;index++){
      const row=syntheticPrnRow((page.pageNumber-1)*2+index),top=145+index*100;
      const resident=/^(.+)\s+(\([^()]+\))$/.exec(row.resident);
      addPrnText(page,resident[1],24,top+33);addPrnText(page,`(TEST-FENCED-${page.pageNumber}-${index})`,24,top+49);
      addPrnText(page,row.schedule,235,top+23);addPrnText(page,row.effective,235,top+65);
      addPrnText(page,'AUTHORED_STATE',430,top+13);
      addPrnText(page,row.administered,500,top+13);addPrnText(page,'Test User',645,top+13);
      addPrnText(page,row.status,765,top+13);addPrnText(page,'AUTHORED_UNEXPORTED_DETAIL',930,top+13);
    }
    addPrnRectangle(page,20,145,1080,245);
    addPrnText(page,`Page ${page.pageNumber} of ${pageCount}`,24,606);
  }
  return refreshPrnDocument(document);
}

/** A whole source Schedule cell centered across two physical dose rows. */
export function buildPrnMergedScheduleDocument(){
  const document=buildPrnFencedDocument(),page=document.pages[0];
  const residents=page.textItems.filter(item=>item.x===24&&item.y>145&&item.y<500);
  residents[2].text=residents[0].text;residents[2].width=residents[0].width;
  residents[3].text=residents[1].text;residents[3].width=residents[1].width;
  page.textItems=page.textItems.filter(item=>!(item.x===235&&item.y>245));
  for(const item of page.textItems.filter(item=>item.x===235&&item.y>145)){item.y+=100;item.transform[5]+=100;}
  return refreshPrnDocument(document);
}

/** Two distinct orders for the same explicit Resident. Each complete source
 * Schedule closes its preceding empty Schedule dose rows. This is a declared
 * end-serialized layout, not a synthetic claim of a PDF rowSpan annotation.
 */
export function buildPrnEndSerializedDocument(){
  const document=buildPrnFencedDocument(),page=document.pages[0];
  page.height=800;page.textItems=page.textItems.filter(item=>item.y<145);page.segments=[];
  for(let index=0;index<4;index++){
    const top=145+index*100,row=syntheticPrnRow(index<2?0:1);
    addPrnText(page,'Test, Resident 001',24,top+33);addPrnText(page,'(TEST-END-001)',24,top+49);
    if(index%2){addPrnText(page,row.schedule,235,top+23);addPrnText(page,row.effective,235,top+65);}
    addPrnText(page,'AUTHORED_STATE',430,top+13);
    addPrnText(page,['03/02/2027 10:15','03/02/2027 11:15','03/04/2027 21:05','03/04/2027 22:05'][index],500,top+13);
    addPrnText(page,'Test User',645,top+13);addPrnText(page,index%2?'Ineffective':'Effective',765,top+13);
    addPrnText(page,'AUTHORED_UNEXPORTED_DETAIL',930,top+13);
  }
  addPrnRectangle(page,20,145,1080,245);addPrnRectangle(page,20,345,1080,445);addPrnRectangle(page,20,545,1080,645);
  addPrnText(page,'Page 1 of 1',24,750);
  return refreshPrnDocument(document);
}

/** Self-contained PDF, retaining every authored text/path source operation. */
export function prnFencedPdfBytes(document=buildPrnFencedDocument()){
  const escape=text=>text.replace(/\\/g,'\\\\').replace(/\(/g,'\\(').replace(/\)/g,'\\)');
  const objects=['<< /Type /Catalog /Pages 2 0 R >>','','<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>'],ids=[];
  for(const page of document.pages){
    const paths=[];
    for(let at=0;at<page.segments.length;at+=4){const edges=page.segments.slice(at,at+4);if(edges.length!==4)throw Error('Authored path requires four edges.');
      paths.push(`0.95 g ${edges[0].x1} ${page.height-edges[0].y1} m ${edges.map(edge=>`${edge.x2} ${page.height-edge.y2} l`).join(' ')} h ${edges.some(edge=>edge.stroked)?'S':'f'}`);}
    const stream=paths.join('\n')+'\n0 g\n'+page.textItems.map(item=>`BT /F1 ${item.testFontSize??7} Tf 1 0 0 1 ${item.x} ${page.height-item.y} Tm (${escape(item.text)}) Tj ET`).join('\n');
    const pageId=objects.length+1;ids.push(pageId);
    objects.push(`<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${page.width} ${page.height}] /Resources << /Font << /F1 3 0 R >> >> /Contents ${pageId+1} 0 R >>`);
    objects.push(`<< /Length ${Buffer.byteLength(stream)} >>\nstream\n${stream}\nendstream`);
  }
  objects[1]=`<< /Type /Pages /Count ${ids.length} /Kids [${ids.map(id=>`${id} 0 R`).join(' ')}] >>`;
  let content='%PDF-1.7\n';const offsets=[0];
  objects.forEach((object,index)=>{offsets.push(Buffer.byteLength(content));content+=`${index+1} 0 obj\n${object}\nendobj\n`;});
  const xref=Buffer.byteLength(content);content+=`xref\n0 ${objects.length+1}\n0000000000 65535 f \n`+offsets.slice(1).map(offset=>`${String(offset).padStart(10,'0')} 00000 n \n`).join('');
  content+=`trailer\n<< /Size ${objects.length+1} /Root 1 0 R >>\nstartxref\n${xref}\n%%EOF\n`;
  return new Uint8Array(Buffer.from(content));
}
