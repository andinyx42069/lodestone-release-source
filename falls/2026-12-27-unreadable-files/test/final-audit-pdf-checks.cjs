'use strict';
// Inspect the actual browser-generated synthetic QAPI PDF using the app's exact
// bundled PDF.js runtime. No report input, external request or source mutation.
const assert=require('node:assert/strict'),crypto=require('node:crypto'),fs=require('node:fs'),path=require('node:path');
module.exports=async function checkPrintedPdf(page,bytes,html,labels,{previewPrefix=null}={}){
 const constant=name=>{const match=new RegExp('var\\s+'+name+'\\s*=\\s*("[^"\\r\\n]*")\\s*;').exec(html);assert(match,'Bundled '+name+' exists');return JSON.parse(match[1]);};
 const parsed=await page.evaluate(async({data,library,worker,previews})=>{
  const url=base64=>URL.createObjectURL(new Blob([Uint8Array.from(atob(base64),c=>c.charCodeAt(0))],{type:'text/javascript'}));
  const libraryUrl=url(library),workerUrl=url(worker);let loading;
  try{
   const lib=await import(libraryUrl);window.pdfjsWorker=await import(workerUrl);lib.GlobalWorkerOptions.workerSrc=workerUrl;
   loading=lib.getDocument({data:new Uint8Array(data),useSystemFonts:true,isEvalSupported:false,disableFontFace:true,useWasm:false,useWorkerFetch:false});
   const doc=await loading.promise,text=[],images=[];
   for(let i=1;i<=doc.numPages;i++){const p=await doc.getPage(i),content=await p.getTextContent(),line=content.items.filter(x=>typeof x.str==='string').map(x=>x.str).join(' ');text.push(line);
    if(previews&&(i===1||/Time of day/i.test(line))){const viewport=p.getViewport({scale:1.25}),canvas=document.createElement('canvas');canvas.width=Math.ceil(viewport.width);canvas.height=Math.ceil(viewport.height);await p.render({canvasContext:canvas.getContext('2d'),viewport}).promise;images.push({page:i,base64:canvas.toDataURL('image/png').split(',')[1]});}
    p.cleanup();}
   return {version:lib.version,pages:doc.numPages,text:text.join('\n').replace(/[ \t]+/g,' '),images};
  }finally{if(loading)await loading.destroy();URL.revokeObjectURL(libraryUrl);URL.revokeObjectURL(workerUrl);}
 },{data:Array.from(bytes),library:constant('PDFJS_B64'),worker:constant('WORKER_B64'),previews:!!previewPrefix});
 const images=[];for(const item of parsed.images){const data=Buffer.from(item.base64,'base64'),file=previewPrefix+'-page'+item.page+'.png';fs.writeFileSync(file,data,{flag:'wx'});images.push({page:item.page,file:path.basename(file),bytes:data.length,sha256:crypto.createHash('sha256').update(data).digest('hex')});}
 assert.equal(parsed.version,'6.4.299');assert(parsed.pages>0);assert(parsed.text.length>0);
 assert.doesNotMatch(parsed.text,/\b\d{1,2}\/\d{1,2}\/\d{2}\b/,'Actual QAPI PDF text has no M/D/YY dates');
 assert(/Time of day/i.test(parsed.text),'Actual PDF retains the Time of day section: '+parsed.text.slice(0,1500));
 for(const label of labels)assert(parsed.text.includes(label),'Actual PDF retains hour-only group '+label);
 assert.doesNotMatch(parsed.text,/(?:Overnight|Morning|Afternoon|Evening)\s*\((?:12|6):00\s*(?:AM|PM)\s+to/,'Actual PDF has no shift names attached to time-of-day groups');
 return {actualPdf:true,actualPdfTextParsed:true,pdfDateStyle:true,parserVersion:parsed.version,pdfPages:parsed.pages,pdfTextCharacters:parsed.text.length,pdfTextSha256:crypto.createHash('sha256').update(parsed.text).digest('hex'),pdfPreviews:images};
};
