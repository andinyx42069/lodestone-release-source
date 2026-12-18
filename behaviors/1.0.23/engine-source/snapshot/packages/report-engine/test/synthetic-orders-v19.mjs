// Authored numbered Test rows; no original reports or resident values.
import {buildOrderListingGeometryDocument,refreshOrderDocument} from './synthetic-orders-v15.mjs';

export function orderDateDocument({withOrderDate=true,runDate='12/10/2026',orderDate='11/01/2026',revisionDate='11/25/2026',summary='Lorazepam 0.5 mg every 6 hours PRN',drawing=false}={}) {
  const document=buildOrderListingGeometryDocument({variant:withOrderDate?'with-order-date':'basic',rowsPerPage:1,wrapped:false});
  const page=document.pages[0],bodyStart=page.textItems.find(item=>item.text==='Name').y+2;
  const replace=(item,text)=>{item.text=text;item.width=text.length*item.testFontSize*.5;};
  for(const item of page.textItems){
    if(/^Date:/.test(item.text))replace(item,'Date: '+runDate);
    else if(item.text==='02/01/2027 00:00 - 03/05/2027 23:59')replace(item,'01/01/2026 00:00 - '+runDate+' 23:59');
    else if(item.y>bodyStart&&item.y<580){
      if(item.x===214)replace(item,summary);
      if(item.x===(withOrderDate?648:524))replace(item,revisionDate);
      if(withOrderDate&&item.x===586)replace(item,orderDate);
    }
  }
  refreshOrderDocument(document);
  if(drawing)page.orderDrawingText={status:'parsed',diagnostics:[],items:page.textItems.map(item=>({...structuredClone(item),id:'v19-drawing-'+item.id}))};
  return document;
}

export const restartOrderDocuments=()=>[
  orderDateDocument({runDate:'01/15/2026',orderDate:'01/01/2026',revisionDate:'01/01/2026',summary:'Quetiapine 25 mg at bedtime'}),
  orderDateDocument({runDate:'04/15/2026',orderDate:'01/01/2026',revisionDate:'01/01/2026',summary:'Acetaminophen 325 mg daily'}),
  orderDateDocument({runDate:'12/10/2026',orderDate:'09/01/2026',revisionDate:'11/25/2026',summary:'Quetiapine 25 mg at bedtime'}),
];
