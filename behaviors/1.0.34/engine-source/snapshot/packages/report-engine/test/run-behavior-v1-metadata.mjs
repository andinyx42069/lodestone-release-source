import assert from 'node:assert/strict';
import {parseReportMetadata} from '../dist/index.js';

assert.deepEqual(parseReportMetadata('Facility: Lodestone Commons\nFacility #: COMMONS\nReport Generated: 11/15/2026 08:00\nDate Range: 11/01/2026 - 11/14/2026\nTest, Resident 01\n11/02/2026 08:00'),{
  facility:'Lodestone Commons',facilityId:'COMMONS',runDate:'2026-11-15',coverage:{from:'2026-11-01',to:'2026-11-14'},
});
for(const label of ['Date Range','Effective Date Range','Report Date Range','Report Period','Period']) {
  assert.deepEqual(parseReportMetadata(`${label}: 11/01/2026 through 11/14/2026`).coverage,{from:'2026-11-01',to:'2026-11-14'});
}
for(const labels of [['From','To'],['From Date','To Date'],['Start Date','End Date']]) {
  assert.deepEqual(parseReportMetadata(`${labels[0]}: 11/01/2026\n${labels[1]}: 11/14/2026`).coverage,{from:'2026-11-01',to:'2026-11-14'});
}
assert.deepEqual(parseReportMetadata('Report Generated: November 15, 2026\nDate Range: November 1, 2026 to November 14, 2026').coverage,{from:'2026-11-01',to:'2026-11-14'});
assert.deepEqual(parseReportMetadata('Run Date: 11/15/2026\nRevision Date: 10/01/2026',{family:'orders'}),{runDate:'2026-11-15',coverage:{from:'2026-11-15',to:'2026-11-15'}});
assert.deepEqual(parseReportMetadata('Test, Resident 01\n11/01/2026 08:00\n11/14/2026 12:00'),{});
assert.deepEqual(parseReportMetadata('Revision Date: 11/01/2026',{family:'orders'}),{});
assert.equal(parseReportMetadata('Date Range: 11/31/2026 - 12/03/2026').coverage,undefined);
assert.equal(parseReportMetadata('Date Range: 11/14/2026 - 11/01/2026').coverage,undefined);
assert.equal(parseReportMetadata('Date Range: 11/01/2026 - 11/14/2026\nDate Range: 11/02/2026 - 11/14/2026').coverage,undefined);
assert.equal(parseReportMetadata('Facility: Lodestone Commons\nFacility: Test Facility 02').facility,undefined);
assert.deepEqual(parseReportMetadata('FacilityName,FacilityID,RunDate,Resident Name\nLodestone Commons,COMMONS,11/15/2026,"Test, Resident 01"',{family:'orders'}),{facility:'Lodestone Commons',facilityId:'COMMONS',runDate:'2026-11-15',coverage:{from:'2026-11-15',to:'2026-11-15'}});
console.log('Behavior V1 metadata regression passed: labelled date coverage and facility, snapshot dates, gaps, conflicts and invalid dates.');
