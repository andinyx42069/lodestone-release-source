// Authored Test-only Alert Audit workbook cells. No original report is embedded.
import {write,utils,CFB} from '../../vendor/xlsx.mjs';
import {File} from 'node:buffer';
export const alertHeaders=['Resident Names','Facility','Unit','Floor','Effective Date','Created Date','Created by','Alert Category','Alert Description','Alert Details','Actions','Actioned by','Actioned Date','Cleared by','Cleared Date'];
export function alertSheets(){return {
 'Report Details':[['Report Name','Alert Audit Report'],['Facility name','Lodestone Commons'],['Facility #','LODESTONE-COMMONS'],['Facility Code','LODESTONE-COMMONS'],['Filters','Facilities : Lodestone Commons\nDate range : 2026-11-01 to 2026-11-14']],
 Data:[alertHeaders.slice(),['Test, Resident 02 (TESTRES02)','Lodestone Commons','Unit 1','Main','Nov 14, 2026 9:00:00 AM','Nov 14, 2026 9:01:12 AM','Test User','Complex','Hitting Others: nursing review','Task Description: Behavior Monitoring & Interventions; Follow Up Question: What was observed?; Response Pick List: Hitting Others; Threatening Others','PN: Note Text: Test note\nwith   whitespace.','Test User','Nov 14, 2026 9:40:05 AM','Test User','Nov 14, 2026 9:39:41 AM'],['Test, Resident 05 (TESTRES05)','Lodestone Commons','Unit 2','Main','','','Test User','Complex','Test meal alert','Task Description: Meal Monitoring','','','','','']],
 Legend:[['Legend of Suggestions','Short Code'],['Progress Note','PN'],['Focus','F'],['Goal','G'],['Intervention','I'],['Task','T'],['Assessment','A']]
};}
export function alertWorkbook(sheets=alertSheets(),{truncatedDimension=false}={}){
 const book=utils.book_new();for(const [name,rows]of Object.entries(sheets)){
  const sheet=utils.aoa_to_sheet(rows);utils.book_append_sheet(book,sheet,name);
 }
 const bytes=new Uint8Array(write(book,{type:'array',bookType:'xlsx',compression:true}));
 if(!truncatedDimension)return bytes;
 // Change only the declared XML dimension, keeping the authored later cells.
 const container=CFB.read(bytes,{type:'buffer'}),index=container.FullPaths.findIndex(name=>name.endsWith('/xl/worksheets/sheet2.xml'));
 const entry=container.FileIndex[index],xml=new TextDecoder().decode(entry.content),changed=xml.replace(/<dimension ref="[^"]+"\s*\/>/,'<dimension ref="A1:O1"/>');
 if(xml===changed)throw new Error('The authored Data sheet dimension was not found.');
 entry.content=new TextEncoder().encode(changed);entry.size=entry.content.length;
 return new Uint8Array(CFB.write(container,{type:'array',fileType:'zip',compression:true}));
}
export function alertFile(sheets=alertSheets(),options={}){return new File([alertWorkbook(sheets,options)],'Test Alert Audit.xlsx',{type:'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'});}
