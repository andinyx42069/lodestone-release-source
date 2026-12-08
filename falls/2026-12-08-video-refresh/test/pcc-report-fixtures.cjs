// Authored PCC-shaped inputs. No source reports or resident information are used.
const HEADERS = ['Resident Name','Admission','Date and Time','Immediate','Location','Witnessed','Room','Sent','Injury'];
const POSITIONS = [30,220,340,470,600,720,820,960,1060,1170];
function pdf(pages) {
 const escape = s => String(s).replace(/[()\\]/g,'\\$&');
 const streams = pages.map(items => items.map(([x,y,s]) => `BT /F1 10 Tf 1 0 0 1 ${x} ${y} Tm (${escape(s)}) Tj ET`).join('\n'));
 const objects = ['<< /Type /Catalog /Pages 2 0 R >>', `<< /Type /Pages /Kids [${streams.map((_,i)=>`${4+i*2} 0 R`).join(' ')}] /Count ${streams.length} >>`, '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>'];
 streams.forEach((s,i)=>objects.push(`<< /Type /Page /Parent 2 0 R /MediaBox [0 0 1250 820] /Resources << /Font << /F1 3 0 R >> >> /Contents ${5+i*2} 0 R >>`, `<< /Length ${Buffer.byteLength(s)} >>\nstream\n${s}\nendstream`));
 let body='%PDF-1.4\n';const offsets=[0];objects.forEach((o,i)=>{offsets.push(Buffer.byteLength(body));body+=`${i+1} 0 obj\n${o}\nendobj\n`;});
 const start=Buffer.byteLength(body);body+=`xref\n0 ${objects.length+1}\n0000000000 65535 f \n`+offsets.slice(1).map(n=>`${String(n).padStart(10,'0')} 00000 n \n`).join('')+`trailer\n<< /Size ${objects.length+1} /Root 1 0 R >>\nstartxref\n${start}\n%%EOF`;
 return Buffer.from(body);
}
function incident({id='TESTRES01',room='Unit A1 Room 001B',facility='Lodestone Commons',unitFilter='All',floorFilter='All',category='Witnessed Fall',order=HEADERS,headingAliases={},unitColumn=false,floorColumn=false,unit='01a-West',splitResident=false,continuation=false,metadataNarrative=false,empty=false,omitTotal=false,unknownPage=false,blankPage=false,footerPage=false,footer=false}={}) {
 if(unitColumn)order=order.slice(0,6).concat('Unit',order.slice(6));
 if(floorColumn)order=order.slice(0,6).concat('Floor',order.slice(6));
 const header=()=>[[30,790,'Date:'],[100,790,'October 23, 2026'],[500,790,facility],[30,770,'Time:'],[100,770,'3:00 PM'],[500,770,'Incidents By Incident Type'],[30,750,'User: Test User'],[30,735,`Resident Status: Both  Unit: ${unitFilter}  Floor: ${floorFilter}`],[30,720,'Incident Status: Closed + In Progress'],[30,705,'Date Range: 10/01/2026 - 10/23/2026'],...order.map((h,i)=>[POSITIONS[i],670,headingAliases[h]||h])];
 const value={'Resident Name':splitResident?'Test, Resident 01':`Test, Resident 01 (${id})`,Admission:'10/01/2026','Date and Time':'10/23/26 2:30 PM',Immediate:'Test response 01.',Location:'Hallway A1',Witnessed:'Y',Unit:unit,Floor:'G/2West',Room:room,Sent:'N',Injury:'Bruise'};
 const pages=[header()];pages[0].push([30,640,category+' Incidents']);
 if(!empty){
  pages[0].push(...order.map((h,i)=>[POSITIONS[i],610,value[h]]));if(splitResident)pages[0].push([POSITIONS[order.indexOf('Resident Name')],595,`(${id})`]);pages[0].push([30,580,'Nursing Description: Test narrative 01.']);
  if(continuation||metadataNarrative){pages.push(header());pages[1].push([30,630,'Test continuation 01.']);}
  const target=pages[pages.length-1];if(metadataNarrative)['Date: Test date prose.','Time: Test time prose.','User: Test user prose.','Resident Status: Test resident status prose.','Incident Status: Test incident status prose.','Date Range: Test date range prose.','PRIVILEGED AND CONFIDENTIAL'].forEach((s,i)=>target.push([30,610-i*20,s]));
  const noteY=metadataNarrative?450:560;target.push([30,noteY,'Notes: Test notes 01.'],[30,noteY-20,'Predisposing Environmental Factors: Test environment 01'],[30,noteY-40,'Predisposing Physiological Factors: Test physiology 01'],[30,noteY-60,'Predisposing Situation Factors: Test situation 01']);
 }
 if(!omitTotal)pages[pages.length-1].push([30,metadataNarrative?360:470,`Total for '${category}' Incidents : ${empty?0:1}`]);
 if(footer)pages.forEach((p,i)=>p.push([30,30,'PRIVILEGED AND CONFIDENTIAL'],[1000,30,`Page # ${i+1} of ${pages.length}`]));
 if(unknownPage)pages.push([[30,600,'Unrecognized test table content 01.']]);
 if(blankPage)pages.push([]);
 if(footerPage)pages.push([[30,30,'PRIVILEGED AND CONFIDENTIAL'],[1000,30,'Page # 2 of 2']]);
 return pdf(pages);
}
const SHEET_HEADERS=['Incident #','Incident Status','Incident Type','Resident Name','Resident ID','Incident Date/Time','Unit','Room','Location','Bruise'];
function sheet({id='TESTRES01',unit='A1-West',room='001B',floor='B2',reordered=false,missingId=false,empty=false,unknownRow=false,facility='Lodestone Commons'}={}) {
 const heads=reordered?SHEET_HEADERS.slice(0,9).reverse().concat('Bruise'):SHEET_HEADERS.slice();
 const values={'Incident #':'42','Incident Status':'Closed','Incident Type':'Witnessed Fall','Resident Name':'Test, Resident 01','Resident ID':missingId?'':id,'Incident Date/Time':'10/23/2026 2:30 PM',Unit:unit,Room:room,Location:'Hallway A1',Bruise:'Y'};
 const rows=[[facility,'Date: October 23, 2026'],['Time: 3:00 PM'],[`Resident Status: Both  Unit: All  Floor: ${floor}`],['Incident Status: Closed + In Progress'],['Date Range: 10/01/2026 - 10/23/2026'],['User: Test User'],heads.map((h,i)=>i===heads.indexOf('Bruise')?'Injury Noted - During':''),heads];
 if(!empty)rows.push(heads.map(h=>values[h]));
 if(unknownRow){const extra=heads.map(()=> '');extra[heads.indexOf('Resident ID')]='TESTRES02';extra[heads.indexOf('Incident Date/Time')]='10/23/2026 2:31 PM';rows.push(extra);}
 rows.push([`Total incidents: ${empty?0:unknownRow?2:1}`]);
 return {rows,idCell:heads.indexOf('Resident ID'),row:8};
}
// Neighbors of the supported metadata/footer geometry and legacy room schema.
function metadataFooterIncident({facility='Test Building 01',dateRange='All',metadataY=686,unknownHeader=false,footerFacility=facility,footerY=18,footerExtra='',watermark=true,watermarkOnly=false,room='East Wing 0007B'}={}){
 const heads=HEADERS,xs=[30,220,340,470,600,720,820,960,1060],items=[[30,790,'Date:'],[100,790,'October 23, 2026'],[500,790,facility],[30,770,'Time:'],[100,770,'3:00 PM'],[500,770,'Incidents By Incident Type'],[30,750,'User: Test User'],[30,735,'Resident Status: Both  Unit: All  Floor: All'],[30,720,'Incident Status: Closed + In Progress'],[10,metadataY,'Date Range: '+dateRange],...heads.map((s,i)=>[xs[i],670,s])];
 if(unknownHeader)items.push([1170,670,'Unsupported Column']);items.push([30,640,'Witnessed Fall Incidents']);const values=['Test, Resident 01 (TESTRES01)','10/01/2026','10/23/26 2:30 PM','Test response 01.','Hallway A1','Y',room,'N','Bruise'];items.push(...values.map((s,i)=>[xs[i],610,s]),[30,580,'Nursing Description: Test narrative 01.'],[30,560,'Notes: Test notes 01.'],[30,540,'Predisposing Environmental Factors: Test environment 01'],[30,520,'Predisposing Physiological Factors: Test physiology 01'],[30,500,'Predisposing Situation Factors: Test situation 01'],[30,470,"Total for 'Witnessed Fall' Incidents : 1"]);
 items.push([30,footerY,watermarkOnly?'Fictional sample data':'PRIVILEGED AND CONFIDENTIAL. This report is a quality improvement document of '+footerFacility+'.'+(watermark?' Fictional sample data':'')+footerExtra]);return pdf([items]);
}
module.exports={incident,pdf,sheet,HEADERS,metadataFooterIncident};
