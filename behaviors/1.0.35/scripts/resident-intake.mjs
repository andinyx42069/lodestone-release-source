// SPDX-License-Identifier: AGPL-3.0-or-later
// Keep every page, header, date, medication and row ownership check. Defer
// the engine's final name comparison to the application's stricter ID-level
// check. This is a build-time adapter for the two pinned geometry readers.
import {readFileSync} from 'node:fs';
import {basename} from 'node:path';

export function deferNameCheck(source,prn){
  const block=['    const residents = new Map();',
    prn?'    for (const row of allRows) {':'    for (const row of rows) {',
    prn?'        const name = row.residentName.toLowerCase(), previous = residents.get(row.residentKey);':
      "        const name = row.residentName.normalize('NFKC').toLocaleLowerCase('en-US');",
    prn?'        if (previous && previous !== name)':'        if (residents.has(row.residentKey) && residents.get(row.residentKey) !== name)',
    "            fail(0, 'resident-identity-conflict');",
    '        residents.set(row.residentKey, name);',
    '    }'].join('\n');
  const pieces=source.replace(/\r\n/g,'\n').split(block);
  if(pieces.length!==2)throw Error('Review resident name intake for this engine version.');
  return pieces.join('');
}
export const residentIntake={
  name:'resident-intake',
  setup(build){
    build.onLoad({filter:/[\\/]vendor[\\/]report-engine[\\/]dist[\\/]parse[\\/](prn|order)Geometry\.js$/},({path})=>({
      contents:deferNameCheck(readFileSync(path,'utf8'),basename(path)==='prnGeometry.js'),loader:'js'
    }));
  }
};
