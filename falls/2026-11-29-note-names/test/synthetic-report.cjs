function report({facility='Lodestone Commons',run='3:00 PM', narrative='History of hip fracture in 2019. No injury from this fall.', count=1,unwitnessed=false,resident='Test, Resident 01 (SYN1)',sent='N',injury='Select One',openOnly=false,action='Assessed',environmental='Unknown',physiological='Unknown',situational='Unknown',witnessed=null,omitAction=false,empty=false,category=null,omitTotal=false,dateTime='10/23/26 2:30 PM'}={}) {
 const text=[];
 const item=(x,y,value)=>text.push(`BT /F1 10 Tf 1 0 0 1 ${x} ${y} Tm (${value.replace(/[()\\]/g,'\\$&')}) Tj ET`);
 item(30,780,'Date:');item(100,780,'October 23, 2026');item(500,780,facility);
 item(30,760,'Time:');item(100,760,run);item(500,760,'Incidents By Incident Type');
 item(30,740,'Resident Status: Both  Unit: All  Floor: All');
 item(30,725,'Incident Status: '+(openOnly?'In Progress':'Closed + In Progress'));item(30,710,'Date Range: 10/01/2026 - 10/23/2026');
 const heads=['Resident Name','Admission','Date and Time','Immediate','Location','Witnessed','Room','Sent','Injury'];
 const xs=[30,200,320,450,580,700,800,900,1000];heads.forEach((h,i)=>{if(!omitAction||i!==3)item(xs[i],670,h);});
 const section=category||(unwitnessed?'Unwitnessed Fall':'Witnessed Fall');
 item(30,640,section+' Incidents');
 const values=[resident,'10/01/2026',dateTime,action,'Room',witnessed==null?(unwitnessed?'N':'Y'):witnessed,'Unit A Room 1',sent,injury];
 if(!empty){
 values.forEach((v,i)=>{if(!omitAction||i!==3)item(xs[i],610,v);});
 item(30,580,'Nursing Description: '+narrative);item(30,560,'Notes: Synthetic report only.');
 item(30,540,'Predisposing Environmental Factors: '+environmental);
 item(30,520,'Predisposing Physiological Factors: '+physiological);
 item(30,500,'Predisposing Situation Factors: '+situational);
 }
 if(!omitTotal)item(30,470,`Total for '${section}' Incidents : ${empty?0:count}`);
 let body='%PDF-1.4\n';const content=text.join('\n');
 const objects=['<< /Type /Catalog /Pages 2 0 R >>','<< /Type /Pages /Kids [3 0 R] /Count 1 >>','<< /Type /Page /Parent 2 0 R /MediaBox [0 0 1200 820] /Resources << /Font << /F1 4 0 R >> >> /Contents 5 0 R >>','<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>',`<< /Length ${Buffer.byteLength(content)} >>\nstream\n${content}\nendstream`];
 const offsets=[0];objects.forEach((o,i)=>{offsets.push(Buffer.byteLength(body));body+=`${i+1} 0 obj\n${o}\nendobj\n`;});
 const pos=Buffer.byteLength(body);body+='xref\n0 6\n0000000000 65535 f \n'+offsets.slice(1).map(n=>String(n).padStart(10,'0')+' 00000 n \n').join('')+`trailer\n<< /Size 6 /Root 1 0 R >>\nstartxref\n${pos}\n%%EOF`;
 return Buffer.from(body);
}
module.exports=report;
