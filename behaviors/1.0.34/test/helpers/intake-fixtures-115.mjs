// Authored numbered Test residents; no original report material.
import {File} from 'node:buffer';
import {behaviorPdfBytes,textPdfBytes,buildTrailingMetadataDocument} from './import-fixtures.mjs';
import {legacyAppPrnPdfBytes} from './prn-fixtures-v14.mjs';
import {buildOrderListingGeometryDocument,orderListingPdfBytes} from './orders-fixtures-v15.mjs';

export function ordersCsv({facility='Lodestone Commons',orderDate=false,statusFilter='',status='Active',summary='Lorazepam 0.5 mg every 6 hours PRN',revision='01/01/2026',date='01/05/2026'}={}){
  return ['Order Listing',`Facility: ${facility}`,'Facility #: COMMONS',`Run Date: ${date}`,...(statusFilter?[`Order Status: ${statusFilter}`]:[]),'Resident Name,Resident Number,Order Summary,Order Category,Order Status,Revision Date'+(orderDate?',Order Date':''),`"Test, Resident 01",1001,"${summary}",Pharmacy,${status},${revision}`+(orderDate?',01/01/2026':'')].join('\n');
}
export function intakeFiles(){
  return {
    behavior:new File([behaviorPdfBytes()],'Test unrelated title.csv',{type:'application/pdf'}),
    prn:new File([legacyAppPrnPdfBytes()],'Test Order Listing.txt',{type:'application/pdf'}),
    orders:new File([ordersCsv()],'Test PRN Medication Audit.pdf',{type:'text/csv'}),
    unknown:new File([textPdfBytes(['Authored unrelated synthetic report'])],'Order Listing.pdf',{type:'application/pdf'}),
    missingSummary:new File([orderListingPdfBytes(buildOrderListingGeometryDocument({variant:'id-only'}))],'Test missing column.pdf',{type:'application/pdf'}),
    badBehavior:new File([textPdfBytes(['Behavior Monitoring and Interventions Report','What behavior(s) was observed?','What intervention(s) was attempted and what was the outcome(s)?','Test incomplete layout'])],'Test short.pdf',{type:'application/pdf'}),
  };
}
export function filteredBehaviorFile(){
  const document=buildTrailingMetadataDocument({mode:'filters'}),page=document.pages.at(-1),add=(text,y)=>page.textItems.push({id:'test-filter-'+page.textItems.length,pageNumber:page.pageNumber,text,x:20,y,width:text.length*4,height:8,transform:[1,0,0,1,20,y],rotation:0});
  add('Unit:',147);add('Test Unit 01',169);document.text=document.pages.flatMap(page=>page.textItems.map(item=>item.text)).join('\n');
  return new File([behaviorPdfBytes(document)],'Test extra filter.pdf',{type:'application/pdf'});
}
