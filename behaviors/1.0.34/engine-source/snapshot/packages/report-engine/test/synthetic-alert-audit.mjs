// Authored numbered Test data, independent of original PCC content.
export const headers=['Resident Names','Facility','Unit','Floor','Effective Date','Created Date','Created by','Alert Category','Alert Description','Alert Details','Actions','Actioned by','Actioned Date','Cleared by','Cleared Date'];
export const behaviorDetails='Task Description: Behavior Monitoring & Interventions; Follow Up Question: What was observed?; Staff document one of these response(s) more than 0 time(s); Response Pick List: Hitting Others; Threatening Others';
export function alertAuditSheets(){return {
 'Report Details':[['Report Name','Alert Audit Report'],['Facility name','Lodestone Commons'],['Facility #','123'],['Facility Code','LODESTONE-COMMONS'],['Filters','Facilities : Lodestone Commons\nDate range : 2026-11-01 to 2026-11-14']],
 Data:[headers.slice(),['Test, Resident 02 (TESTRES02)','Lodestone Commons','Unit 1','Main','Nov 14, 2026 9:00:00 AM','Nov 14, 2026 9:01:12 AM','Test User','Complex','Hitting Others: nursing review',behaviorDetails,'PN:   Note Text: Test note\nwith   whitespace.','Test User','Nov 14, 2026 9:40:05 AM','Test User','Nov 14, 2026 9:39:41 AM'],['Test, Resident 05 (TESTRES05)','Lodestone Commons','Unit 2','Main','','','Test User','Complex','Test meal alert','Task Description: Meal Monitoring','','','','','']],
 Legend:[['Legend of Suggestions','Short Code'],['Progress Note','PN'],['Focus','F'],['Goal','G'],['Intervention','I'],['Task','T'],['Assessment','A']]
};}
