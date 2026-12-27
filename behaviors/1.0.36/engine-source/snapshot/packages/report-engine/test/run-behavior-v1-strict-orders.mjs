import assert from 'node:assert/strict';
import {parseOrderListingRows,parseOrderListingStrict} from '../dist/index.js';

const header='Resident Name,Resident Number,Order Summary,Order Category,Order Status,Revision Date';
const valid='"Test, Resident 01",10001,Lorazepam 0.5 mg every 6 hours PRN,Pharmacy,Active,11/14/2026';
const invalidRows=[
  ',10002,Quetiapine 25 mg daily,Pharmacy,Active,11/14/2026',
  '"Test, Resident 02",10002,,Pharmacy,Active,11/14/2026',
  '"Test, Resident 02",10002,Quetiapine 25 mg daily,Pharmacy,Active,',
];
const failure='The Order Listing could not be read completely. No orders were added.';
for(const incomplete of invalidRows) {
  const text=[header,valid,incomplete].join('\n');
  assert.equal(parseOrderListingRows(text).length,1,'legacy best-effort parsing stays available');
  assert.throws(()=>parseOrderListingStrict(text),{message:failure},'strict snapshot cannot silently drop incomplete source rows');
  assert.throws(()=>parseOrderListingStrict([header,incomplete].join('\n')),{message:failure});
}
assert.deepEqual(parseOrderListingStrict([header,valid].join('\n')),parseOrderListingRows([header,valid].join('\n')));
assert.equal(parseOrderListingStrict([header,valid,', , , , ,'].join('\n')).length,1,'whitespace-only row is not an order');
const validText='Test, Resident 01 (10001) Lorazepam 0.5 mg every 6 hours PRN Pharmacy Active 11/14/2026';
const incompleteText='Test, Resident 02 (10002) Quetiapine 25 mg daily Pharmacy Active';
assert.equal(parseOrderListingRows(validText+' '+incompleteText).length,1);
assert.throws(()=>parseOrderListingStrict(validText+' '+incompleteText),{message:failure},'every printed resident anchor is accounted for');
assert.throws(()=>parseOrderListingStrict(incompleteText),{message:failure});
assert.deepEqual(parseOrderListingStrict(validText),parseOrderListingRows(validText));
assert.throws(()=>parseOrderListingStrict(''),{message:failure});
assert.throws(()=>parseOrderListingStrict(header),{message:failure});
console.log('Strict Order Listing snapshot tests passed: CSV missing name/text/date and incomplete PDF-text anchors fail without partial output.');
