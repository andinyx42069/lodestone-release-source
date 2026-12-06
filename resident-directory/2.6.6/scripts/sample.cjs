function makePdf(records){
 const enc=s=>s.replace(/[\\()]/g,'\\$&');
 const streams=records.map((r,index)=>{
  const labels=[], add=(x,y,text,size=9)=>labels.push([x,792-y,text,size]);
  add(20,45,'ADMISSION RECORD',15);add(20,62,'Lodestone Commons - fictional demonstration',10);
  [['Resident Name',20],['Preferred Name',168],['Unit',247],['Room / Bed',300],['Admission Date',390],['Resident #',500]].forEach(([s,x])=>add(x,85,s,8));
  add(20,101,r.lastName+', '+r.firstName);add(247,101,r.unit);add(300,101,r.room);add(390,101,'10/01/2026');add(500,101,r.residentId);
  add(20,125,'Previous address',8);add(235,125,'Previous Phone #',8);add(390,125,'Legal Mailing Address',8);
  add(20,143,r.previousStreet||'1 Fictional Lane');add(20,156,r.previousCityStateZip||'Example City, NY 10001');add(235,143,'(202) 555-0100');add(390,143,'Same as Previous Address');
  [['Sex',20],['Birthdate',62],['Age',130],['Marital Status',170]].forEach(([s,x])=>add(x,180,s,8));
  add(20,197,'X');add(62,197,r.dob);add(130,197,'');add(170,197,'Not provided');
  add(20,232,'CONTACTS',11);
  [['Name',58],['Contact Type',159],['Relationship',261],['Address',386],['Phone/Email',518]].forEach(([s,x])=>add(x,252,s,8));
  r.contacts.forEach((c,n)=>{
   const y=275+n*92;
   add(20,y,c.name);add(114,y,c.role);add(248,y,c.relationship);add(315,y,'2 Example Avenue');add(315,y+14,'Example City, NY 10001');
   if(c.mobilePhone)add(483,y,'Cell: '+c.mobilePhone,8);
   if(c.homePhone)add(483,y+14,'Home: '+c.homePhone,8);
   if(c.email){add(483,y+28,'Email:',8);add(483,y+42,c.email,8);}
  });
  add(20,755,'Fictional sample only. No real people or facility.');add(520,775,'Page '+(index+1));
  return labels.filter(x=>x[2]).map(([x,y,t,size])=>`BT /F1 ${size} Tf 1 0 0 1 ${x} ${y} Tm (${enc(t)}) Tj ET`).join('\n');
 });
 const fontNum=3+streams.length*2,objects=['<< /Type /Catalog /Pages 2 0 R >>',`<< /Type /Pages /Kids [${streams.map((_,i)=>(3+i*2)+' 0 R').join(' ')}] /Count ${streams.length} >>`];
 streams.forEach((stream,i)=>{
  objects.push(`<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Resources << /Font << /F1 ${fontNum} 0 R >> >> /Contents ${4+i*2} 0 R >>`);
  objects.push(`<< /Length ${Buffer.byteLength(stream)} >>\nstream\n${stream}\nendstream`);
 });
 objects.push('<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>');
 let pdf='%PDF-1.4\n';const offsets=[0];
 objects.forEach((o,i)=>{offsets.push(Buffer.byteLength(pdf));pdf+=`${i+1} 0 obj\n${o}\nendobj\n`;});
 const xref=Buffer.byteLength(pdf);pdf+=`xref\n0 ${objects.length+1}\n0000000000 65535 f \n`;
 offsets.slice(1).forEach(x=>pdf+=String(x).padStart(10,'0')+' 00000 n \n');
 pdf+=`trailer\n<< /Size ${objects.length+1} /Root 1 0 R >>\nstartxref\n${xref}\n%%EOF\n`;
 return Buffer.from(pdf);
}
const records=[
 {lastName:'Test',firstName:'Resident 01',residentId:'MG-1001',unit:'North',room:'101-A',dob:'02/29/1948',contacts:[
  {name:'Test Contact 01',role:'Responsible Party',relationship:'Daughter',mobilePhone:'(202) 555-0101',homePhone:'(202) 555-0102',email:'test.contact01@example.invalid'},
  {name:'Test Contact 02',role:'Emergency Contact',relationship:'Son',mobilePhone:'(202) 555-0103',email:'test.contact02@example.invalid'}]},
 {lastName:'Test',firstName:'Resident 02',residentId:'MG-1002',unit:'East',room:'202-B',dob:'11/22/1954',contacts:[{name:'Test Contact 03',role:'Responsible Party',relationship:'Spouse',homePhone:'(202) 555-0104',email:''}]},
 {lastName:'Test',firstName:'Resident 03',residentId:'MG-1003',unit:'West',room:'303-C',dob:'12/05/1962',contacts:[{name:'Test Contact 04',role:'Responsible Party',relationship:'Sibling',mobilePhone:'(202) 555-0105',email:'test.contact04@example.invalid'}]},
 {lastName:'Test',firstName:'Resident 04',residentId:'MG-1004',unit:'North',room:'104-B',dob:'06/14/1952',previousStreet:'291 W 231st St',previousCityStateZip:'Bronx, NY 10463',contacts:[{name:'Test Contact 05',role:'Responsible Party',relationship:'Niece',mobilePhone:'(202) 555-0106',email:'test.contact05@example.invalid'}]}
];
module.exports={makePdf,records,pdf:()=>makePdf(records)};
