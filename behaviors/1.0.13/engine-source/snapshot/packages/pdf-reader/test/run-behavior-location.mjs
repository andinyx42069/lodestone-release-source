import assert from 'node:assert/strict';
import {
  normalizeBehaviorRoom,
  normalizeBehaviorUnit,
  splitBehaviorLocation,
} from './behavior-location.mjs';

assert.equal(normalizeBehaviorUnit('  South   2  '), 'South 2');
assert.equal(normalizeBehaviorRoom('  G-508-R  '), 'G-508-R');

assert.deepEqual(
  splitBehaviorLocation('Location: South 2 G-508-R', ['North 1', 'South', 'South 2']),
  {
    rawLocation: 'Location: South 2 G-508-R',
    unit: 'South 2',
    room: 'G-508-R',
  },
  'canonical row 1 must split using the verified synthetic template without changing its room suffix',
);

assert.deepEqual(
  splitBehaviorLocation('Garden Wing A-101 P', ['Garden Wing']),
  { rawLocation: 'Garden Wing A-101 P', unit: 'Garden Wing', room: 'A-101 P' },
  'room spaces and suffixes must remain meaningful',
);

const undocumentedSeparatorDrift = splitBehaviorLocation('Location: South 2 G 508 R', ['South 2']);
assert.notEqual(
  undocumentedSeparatorDrift.room,
  normalizeBehaviorRoom('G-508-R'),
  'the location normalizer must not conceal undocumented room-separator drift',
);

console.log('Behavior location canonicalization tests passed.');
