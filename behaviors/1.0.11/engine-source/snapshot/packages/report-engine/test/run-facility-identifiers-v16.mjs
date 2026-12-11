import assert from 'node:assert/strict';
import {parseReportMetadata} from '../dist/index.js';

const header='Facility: Test Facility 01 Facility #: 0007 Facility Code: TEST-CODE-01\nRun Date: 03/05/2027';
assert.deepEqual(parseReportMetadata(header,{family:'orders'}),{
  facility:'Test Facility 01',facilityId:'0007',facilityCode:'TEST-CODE-01',runDate:'2027-03-05',coverage:{from:'2027-03-05',to:'2027-03-05'},
});
assert.deepEqual(parseReportMetadata('Facility: Test Facility 01\nFacility Code: 0007'),{facility:'Test Facility 01',facilityCode:'0007'});
assert.deepEqual(parseReportMetadata('Facility: Test Facility 01\nFacility #: TEST-CODE-01'),{facility:'Test Facility 01',facilityId:'TEST-CODE-01'});
assert.deepEqual(parseReportMetadata('Facility: Test Facility 01\nFacility #:\nFacility Code: 0007'),{facility:'Test Facility 01',facilityCode:'0007'});
assert.deepEqual(parseReportMetadata('Facility: Test Facility 01 Facility #: Facility Code: 0007'),{facility:'Test Facility 01',facilityCode:'0007'});
assert.deepEqual(parseReportMetadata('Facility: Test Facility 01 Facility #: 0007 Facility Code: User: Test User'),{facility:'Test Facility 01',facilityId:'0007'});
assert.deepEqual(parseReportMetadata('Facility #: Page 1 of 2'),{});
assert.deepEqual(parseReportMetadata('Facility Code: Page 1 of 2'),{});
assert.deepEqual(parseReportMetadata('Test order directions mention Facility Code: TEST-UNRELATED\nTest User: Facility Code: TEST-UNRELATED'),{});
const repeated=parseReportMetadata(header+'\n'+header,{family:'orders'});
assert.equal(repeated.facilityIdentifiersConflict,undefined);
for(const [suffix,missing,kept,value] of [
  ['\nFacility Code: test-code-01','facilityCode','facilityId','0007'],
  ['\nFacility #: 7','facilityId','facilityCode','TEST-CODE-01'],
]){
  const result=parseReportMetadata(header+suffix,{family:'orders'});
  assert.equal(result.facilityIdentifiersConflict,true);
  assert.equal(result[missing],undefined);
  assert.equal(result[kept],value);
}
assert.deepEqual(parseReportMetadata('Facility,Facility Number,Facility Code,Report Date\nTest Facility 01,0007,TEST-CODE-01,03/05/2027',{family:'orders'}),{
  facility:'Test Facility 01',facilityId:'0007',facilityCode:'TEST-CODE-01',runDate:'2027-03-05',coverage:{from:'2027-03-05',to:'2027-03-05'},
});
console.log('PASS: printed Facility Code and Number remain distinct exact namespaces, including conflicts, blanks and CSV.');
