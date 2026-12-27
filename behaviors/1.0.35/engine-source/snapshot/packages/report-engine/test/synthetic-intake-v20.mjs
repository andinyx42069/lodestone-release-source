// Authored public Test records and source layouts only; no original reports.
import {buildGeometryDocument} from './synthetic-behavior-v1.mjs';
import {buildOrderListingGeometryDocument,refreshOrderDocument} from './synthetic-orders-v15.mjs';
import {buildPrnGeometryDocument,refreshPrnDocument} from './synthetic-prn-v14.mjs';

const text=(pageNumber,index,value,x,y)=>({id:`v20-p${pageNumber}-metadata-${index}`,pageNumber,text:value,x,y,width:value.length*2.3,height:6,rotation:0,transform:[1,0,0,1,x,y]});

export function buildBehaviorIntakeDocument({extraFilter=false,headerOnly=false}={}){
  const document=buildGeometryDocument();
  for(const page of document.pages)for(const item of page.textItems)if(item.text==='Lodestone Commons')item.text='Test Facility 01';
  document.pages[0].textItems.push(text(1,1000,'User: Test User',20,16),text(1,1001,'Facility Code: T01',590,16));
  const page={pageNumber:4,width:792,height:612,rotation:0,textItems:[],segments:[{id:'v20-p4-separator',pageNumber:4,opIndex:1,pathIndex:1,x1:20,y1:57,x2:772,y2:57,lineWidth:.5,stroked:true}],images:[]};
  const add=(value,x,y)=>page.textItems.push(text(4,page.textItems.length,value,x,y));
  add('Behavior Monitoring and Interventions Report',20,33);add('User: Test User',20,49);add('Facility Code: T01',590,32);
  if(!headerOnly){add('Filters',20,81);add('Date Range:',20,103);add('January 2, 2026 to January 4, 2026',20,125);}
  if(extraFilter){add('Unit:',20,147);add('Test Unit 01',20,169);}
  add('Page 4 of 4',699,587);document.pages.push(page);document.pageCount=4;
  document.text=document.pages.flatMap(value=>value.textItems.map(item=>item.text)).join('\n');
  return document;
}

export function buildOrderHistoryIntakeDocument({selection='Active, Discontinued, Completed',variant='with-order-date',course='first-year'}={}){
  const only=['active-only','new-start'].includes(course),document=buildOrderListingGeometryDocument({variant,rowsPerPage:only?1:2,wrapped:false});
  const closedOnly=/\b(?:discontinued|completed)\b/i.test(selection)&&!(/\bactive\b/i.test(selection)||/^all$/i.test(selection));
  const page=document.pages[0],start=page.textItems.find(item=>item.text==='Name').y+10;
  const change=(item,value)=>{item.text=value;item.width=value.length*item.testFontSize*.5;};
  for(const item of page.textItems){
    if(item.text==='Date: 03/05/2027')change(item,'Date: 12/13/2026');
    else if(item.text==='Order Status: Active')change(item,'Order Status: '+selection);
    else if(item.text==='02/01/2027 00:00 - 03/05/2027 23:59')change(item,'12/13/2024 00:00 - 12/13/2026 23:59');
    else if(item.y>start&&item.y<580){
      const index=Math.floor((item.y-start)/48),orderDate=course==='active-only'?'06/01/2023':course==='new-start'?'09/01/2026':index===1?'06/02/2026':course==='later-year'?'03/03/2024':'01/05/2026';
      if(item.x===20)change(item,'Test, Resident 001 (00TEST-001.A)');
      if(item.x===214)change(item,course==='active-only'?'Sertraline 50 mg daily':index===0&&!only?'Quetiapine 50 mg daily':'Quetiapine 25 mg daily');
      if(item.x===(variant==='with-order-date'?524:variant==='with-id'?524:462))change(item,closedOnly?(index===0?'Discontinued':'Completed'):only?'Active':index===0?'Discontinued':'Active');
      if(variant==='with-order-date'&&item.x===586)change(item,orderDate);
      if(item.x===(variant==='with-order-date'?648:variant==='with-id'?586:524)&&/^\d{1,2}\/\d{1,2}\/\d{4}$/.test(item.text))change(item,orderDate);
    }
  }
  return refreshOrderDocument(document);
}

export function buildPrnIntakeDocument(){
  const document=buildPrnGeometryDocument();
  for(const page of document.pages)for(const item of page.textItems)if(item.text==='Facility Code: TEST-CODE-01')item.text='Facility Code: T01';
  return refreshPrnDocument(document);
}
