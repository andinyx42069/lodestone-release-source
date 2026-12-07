'use strict';
const assert = require('node:assert/strict');
const fs = require('node:fs');
const crypto = require('node:crypto');
const County = require('../src/county.js');
const data = require('../vendor/zip-county.json');
let checks = 0;
function check(name, run) { run(); checks++; console.log('PASS '+name); }
const record = previousAddress => ({previousAddress});
const splitAddress = '123 Sample Street, Fictional City, NY 10463';
const singleAddress = '123 Sample Street, Fictional City, NY 10001';
const bronx = '36005', manhattan = '36061';
const firstOutsideNY = County.counties.find(county => county.state !== 'NY');

check('Q2 2026 table declares the exact approved workbook and complete source counts', () => {
  assert.equal(data.formatVersion,2);
  assert.deepEqual(data.rowFields,['zip','geoid','city','state','res_ratio','bus_ratio','oth_ratio','tot_ratio']);
  assert.equal(County.metadata.sourcePeriod,'Q2 2026');
  assert.equal(County.metadata.sourceWorkbookSha256,'1175d0496ea66ec6a571ce47adb63502ef8485b20e8f1ded635ea0ff351f5627');
  assert.equal(County.metadata.sourceRowCount,54570);
  assert.equal(County.metadata.zipCount,39484);
  assert.equal(County.metadata.countyCount,3238);
  assert.equal(County.metadata.sourceGeoidCount,3234);
  assert.equal(County.metadata.splitZipCount,11379);
  assert.equal(County.metadata.maxCandidatesPerZIP,7);
  assert.equal(County.states.length,59);
});
check('All source rows and the named catalog match their integrity metadata', () => {
  const sha = value => crypto.createHash('sha256').update(value).digest('hex');
  assert.equal(sha(JSON.stringify(data.rows)),County.metadata.rowsSha256);
  assert.equal(sha(JSON.stringify(data.counties)),County.metadata.countyCatalogSha256);
  assert.equal(data.rows.length,54570);
  assert.equal(new Set(data.rows.map(row=>row[0]+'|'+row[1])).size,54570);
  assert(data.rows.every(row=>row.length===8 && row.every(value=>typeof value==='string')));
  assert(data.rows.every(row=>/^\d{5}$/.test(row[0]) && /^\d{5}$/.test(row[1])));
});
check('ZIP plus four and lower-case postal state use the five ZIP digits', () => {
  assert.deepEqual(County.addressParts('123 Sample Street, Fictional City, ny 10001-4321'),{zip:'10001',state:'NY'});
  assert.deepEqual(County.addressParts('123 Sample Street, Fictional City, NY 100014321'),{zip:'10001',state:'NY'});
});
check('Leading five-digit house number is not used as ZIP', () => {
  assert.deepEqual(County.addressParts('99999 Sample Street, Fictional City, NY 10001'),{zip:'10001',state:'NY'});
  assert.deepEqual(County.addressParts('99999 Sample Street'),{zip:'',state:''});
  assert.deepEqual(County.addressParts('99999 Sample Street, Fictional City, NY'),{zip:'',state:'NY'});
});
check('A terminal ZIP without state infers only an unambiguous candidate state', () => {
  assert.equal(County.analyze(record('123 Sample Street, Fictional City 10001')).status,'single');
  assert.deepEqual(County.addressParts('123 Sample Street, Fictional City 10001'),{zip:'10001',state:'NY'});
  assert.equal(County.analyze(record('123 Sample Street, Fictional City, XX 10001')).status,'missing');
  assert.equal(County.lookupZIP('12345 Main Street').length,0);
});
check('ZIP text preserves leading zeros and ZIP plus four lookup', () => {
  assert(County.lookupZIP('00501').length > 0);
  assert.deepEqual(County.lookupZIP('00501-1234'),County.lookupZIP('00501'));
  assert.equal(County.lookupZIP(501).length,0);
});
check('Whitespace and nonbreaking spaces are tidied without changing address content', () => {
  assert.deepEqual(County.addressParts(' 123 Sample Street,\nFictional City, NY\u00a010001. '),{zip:'10001',state:'NY'});
  assert.equal(County.normalizeAddress('  123 Sample\nStreet  '),'123 Sample Street');
});
check('Previous address never falls back to mailing or contact address', () => {
  const analysis = County.analyze({previousAddress:'',mailingAddress:singleAddress,contacts:[{address:splitAddress}]});
  assert.equal(analysis.status,'missing');
  assert.deepEqual(analysis.candidates,[]);
});
check('Single-county ZIP uses ZIP basis without entering the county review queue', () => {
  const analysis = County.analyze(record(singleAddress));
  assert.equal(analysis.status,'single');
  assert.equal(analysis.countyFips,manhattan);
  assert.equal(analysis.countyName,'New York County');
  assert.equal(analysis.confirmed,false);
  assert.equal(analysis.needsReview,false);
  assert.equal(analysis.basis,'ZIP (Q2 2026)');
  assert.equal(analysis.assigned,true);
  assert.equal(County.matches(record(singleAddress),manhattan,true),true);
});
check('County review queue excludes 350 single-county residents while retaining unresolved and state cases', () => {
  const singleResidents=Array.from({length:350},(_,index)=>({residentId:'single-'+index,previousAddress:singleAddress}));
  const cases=[
    {residentId:'split',previousAddress:splitAddress},
    {residentId:'missing',previousAddress:''},
    {residentId:'canadian',previousAddress:'123 Sample Street, Ottawa, ON K1A 0B1'},
    {residentId:'unmatched',previousAddress:'123 Sample Street, Fictional City, NY 00000'},
    {residentId:'state',previousAddress:'123 Sample Street, Fictional City, CA 10001'},
    {residentId:'unavailable',previousAddress:'123 Sample Street, Fictional City, TX 77352'}
  ];
  const reviewIds=singleResidents.concat(cases).filter(resident=>County.analyze(resident).needsReview).map(resident=>resident.residentId);
  assert.deepEqual(reviewIds,cases.map(resident=>resident.residentId));
  assert(singleResidents.every(resident=>County.analyze(resident).status==='single' && !County.analyze(resident).confirmed));
});
check('Single-county ZIP plus four stays ZIP-derived until manually confirmed', () => {
  const previousAddress='123 Sample Street, Fictional City, NY 10001-4321';
  const unconfirmed=County.analyze(record(previousAddress));
  assert.equal(unconfirmed.status,'single');
  assert.equal(unconfirmed.basis,'ZIP (Q2 2026)');
  assert.equal(unconfirmed.needsReview,false);
  assert.equal(unconfirmed.confirmed,false);
  assert.equal(County.matches(record(previousAddress),manhattan),true);
  assert.equal(unconfirmed.assigned,true);
  assert.equal(County.matches(record(previousAddress),manhattan,true),true);
  const confirmed=County.analyze({...record(previousAddress),countyConfirmation:{fips:manhattan,address:previousAddress}});
  assert.equal(confirmed.status,'confirmed');
  assert.equal(confirmed.confirmed,true);
  assert.equal(confirmed.basis,'User confirmed county');
  assert.equal(confirmed.needsReview,false);
});
check('Split ZIP retains minority county and assigns no county', () => {
  const analysis = County.analyze(record(splitAddress));
  assert.equal(analysis.status,'split');
  assert.equal(analysis.countyFips,'');
  assert.equal(analysis.countyName,'');
  assert.equal(analysis.needsReview,true);
  assert.deepEqual(analysis.candidates.map(county => [county.fips,county.res_ratio]),[[manhattan,'0.10390410575253'],[bronx,'0.89609589424747']]);
  assert.deepEqual(analysis.candidates.map(county=>county.share),[10.390410575253,89.609589424747]);
  assert.equal(County.matches(record(splitAddress),bronx),true);
  assert.equal(County.matches(record(splitAddress),manhattan),true);
  assert.equal(County.matches(record(splitAddress),manhattan,true),false);
});
check('Assigned matching includes automatic and manual counties without guessing unresolved ZIPs', () => {
  const automatic=record(singleAddress),census={...record(splitAddress),censusMatch:{fips:bronx,address:splitAddress}},manual={...record(splitAddress),countyConfirmation:{fips:manhattan,address:splitAddress}};
  for(const [resident,fips] of [[automatic,manhattan],[census,bronx],[manual,manhattan]]) {
    assert.equal(County.analyze(resident).assigned,true);
    assert.equal(County.matches(resident,fips,true),true);
  }
  assert.equal(County.analyze(automatic).confirmed,false);assert.equal(County.analyze(census).confirmed,false);assert.equal(County.analyze(manual).confirmed,true);
  assert.equal(County.matches(census,manhattan,true),false);
  for(const resident of [record(splitAddress),record(''),record('123 Generated Lane, Fictional CA 10001'),{...record(splitAddress),censusStatus:{status:'no-match',address:splitAddress}}]) {
    assert.equal(County.analyze(resident).assigned,false);
    assert.equal(County.matches(resident,manhattan,true),false);
  }
});
check('Confirmed minority county overrides the larger-share ZIP suggestion', () => {
  const confirmed = {...record(splitAddress),countyConfirmation:{fips:manhattan,address:splitAddress}};
  const analysis = County.analyze(confirmed);
  assert.equal(analysis.status,'confirmed');
  assert.equal(analysis.countyFips,manhattan);
  assert.equal(analysis.confirmed,true);
  assert.equal(analysis.needsReview,false);
  assert.equal(analysis.basis,'User confirmed county');
  assert.equal(County.matches(confirmed,manhattan,true),true);
  assert.equal(County.matches(confirmed,bronx),false);
});
check('Changing previous address invalidates a stored manual confirmation', () => {
  const edited = {...record(singleAddress),countyConfirmation:{fips:bronx,address:splitAddress}};
  const analysis = County.analyze(edited);
  assert.equal(analysis.status,'single');
  assert.equal(analysis.confirmed,false);
  assert.equal(analysis.countyFips,manhattan);
  assert.equal(analysis.needsReview,false);
  assert.equal(County.matches(edited,bronx),false);
});
check('Whitespace-only confirmation address differences retain the same tidied binding', () => {
  const confirmed = {...record(splitAddress),countyConfirmation:{fips:manhattan,address:' 123 Sample Street,\nFictional City, NY 10463 '}};
  assert.equal(County.analyze(confirmed).confirmed,true);
});
check('A different address case does not silently retain an exact-address confirmation', () => {
  const edited = {...record(splitAddress.toUpperCase()),countyConfirmation:{fips:manhattan,address:splitAddress}};
  assert.equal(County.analyze(edited).confirmed,false);
});
check('Unknown county identifier or absent address binding is not a confirmation', () => {
  assert.equal(County.analyze({...record(splitAddress),countyConfirmation:{fips:'99999',address:splitAddress}}).confirmed,false);
  assert.equal(County.analyze({...record(splitAddress),countyConfirmation:{fips:manhattan}}).confirmed,false);
});
check('An empty previous address cannot accept an empty-address confirmation', () => {
  for (const previousAddress of ['', '   \n\u00a0 ']) {
    const empty = {previousAddress,countyConfirmation:{fips:manhattan,address:''}};
    const analysis = County.analyze(empty);
    assert.equal(analysis.confirmed,false);
    assert.equal(analysis.status,'missing');
    assert.equal(analysis.countyFips,'');
    assert.equal(County.matches(empty,manhattan,true),false);
  }
});
check('A confirmation conflicting with parsed address state is rejected', () => {
  const wrongState = {...record(splitAddress),countyConfirmation:{fips:firstOutsideNY.fips,address:splitAddress}};
  assert.equal(County.analyze(wrongState).confirmed,false);
  const withoutZIP = '123 Sample Street, Fictional City, NY';
  assert.equal(County.analyze({...record(withoutZIP),countyConfirmation:{fips:firstOutsideNY.fips,address:withoutZIP}}).confirmed,false);
});
check('Manual confirmation works when ZIP is missing or unmatched', () => {
  for (const address of ['123 Sample Street, Fictional City, NY','123 Sample Street, Fictional City, NY 00000']) {
    const analysis = County.analyze({...record(address),countyConfirmation:{fips:manhattan,address}});
    assert.equal(analysis.status,'confirmed');
    assert.equal(analysis.countyFips,manhattan);
    assert.deepEqual(analysis.candidates,[]);
  }
});
check('Known ZIP with conflicting state preserves candidates and marks review', () => {
  const wrongState = '123 Sample Street, Fictional City, CA 10001';
  const analysis = County.analyze(record(wrongState));
  assert.equal(analysis.status,'state-mismatch');
  assert.equal(analysis.countyFips,'');
  assert.equal(analysis.candidates[0].fips,manhattan);
  assert.equal(analysis.needsReview,true);
});
check('Unmatched ZIP is distinct from missing ZIP', () => {
  assert.equal(County.analyze(record('123 Sample Street, Fictional City, NY 00000')).status,'unmatched');
  assert.equal(County.analyze(record('123 Sample Street, Fictional City, NY')).status,'missing');
});
check('Cross-state ZIP candidates are all preserved rather than filtered by parsed state', () => {
  const zip = [...new Set(data.rows.map(row=>row[0]))].find(zip => new Set(County.lookupZIP(zip).map(county => county.state)).size > 1);
  assert(zip,'The source table must contain a cross-state ZIP test case.');
  const expected = County.lookupZIP(zip);
  const analysis = County.analyze(record('123 Sample Street, Fictional City, '+expected[0].state+' '+zip));
  assert.equal(analysis.status,'split');
  assert.equal(analysis.candidates.length,expected.length);
  for (const candidate of expected) assert.equal(County.matches(record('123 Sample Street, Fictional City, '+expected[0].state+' '+zip),candidate.fips),true);
});
check('All seven candidates survive a ZIP with many county boundaries', () => {
  const analysis=County.analyze(record('123 Sample Street, San Juan, PR 00926'));
  assert.equal(analysis.status,'split');
  assert.equal(analysis.countyFips,'');
  assert.equal(analysis.candidates.length,7);
  assert.deepEqual(analysis.candidates.map(county=>county.fips),['72021','72031','72061','72033','72139','72127','72025']);
  assert(Math.abs(analysis.candidates.reduce((sum,county) => sum+county.share,0)-100)<0.000001);
});
check('Returned ZIP candidates cannot mutate the underlying table', () => {
  const candidates = County.lookupZIP('10463');
  candidates[0].share = 0;
  candidates.splice(1);
  assert.deepEqual(County.lookupZIP('10463').map(county => county.share),[10.390410575253,89.609589424747]);
});
check('Every source candidate retains all four decimal strings and its original city and postal state', () => {
  const grouped=new Map();
  for (const row of data.rows) {if(!grouped.has(row[0]))grouped.set(row[0],[]);grouped.get(row[0]).push(row);}
  let count=0;
  for (const [zip,rows] of grouped) {
    const candidates=County.lookupZIP(zip);
    assert.equal(candidates.length,rows.length);
    candidates.forEach((candidate,index)=>{
      const row=rows[index];
      assert.deepEqual([zip,candidate.fips,candidate.city,candidate.postalState,candidate.res_ratio,candidate.bus_ratio,candidate.oth_ratio,candidate.tot_ratio],row);
      assert.equal(candidate.share,Number(row[4])*100);
      count++;
    });
  }
  assert.equal(count,54570);
});
check('Zero residential ratios remain zero without substituting total-address ratios', () => {
  assert.deepEqual(County.metadata.zeroRatioRowCounts,{res_ratio:3771,bus_ratio:10236,oth_ratio:14730,tot_ratio:0});
  assert.equal(County.metadata.allResidentialRatioZeroZIPs,3549);
  const analysis=County.analyze(record('123 Sample Street, Holtsville, NY 00501'));
  assert.equal(analysis.status,'single');
  assert.equal(analysis.candidates[0].res_ratio,'0');
  assert.equal(analysis.candidates[0].tot_ratio,'1');
  assert.equal(analysis.candidates[0].share,0);
  assert.equal(analysis.hasResidentialAddresses,false);
  assert.equal(analysis.confirmed,false);
  assert.equal(analysis.needsReview,false);
  assert.match(analysis.basis,/^ZIP;/);
  assert.match(analysis.basis,/no residential addresses in source/);
});
check('Split ZIPs with no residential addresses keep every geographic candidate unresolved', () => {
  const analysis=County.analyze(record('123 Sample Street, Yorkshire, NY 14173'));
  assert.equal(analysis.status,'split');
  assert.equal(analysis.hasResidentialAddresses,false);
  assert.equal(analysis.countyFips,'');
  assert.equal(analysis.needsReview,true);
  assert.deepEqual(analysis.candidates.map(candidate=>candidate.fips),['36009','36029']);
  assert.deepEqual(analysis.candidates.map(candidate=>candidate.share),[0,0]);
  assert.match(analysis.basis,/no residential addresses in source/);
});
check('Very small and zero residential candidates cannot disappear through rounding or ranking', () => {
  const analysis=County.analyze(record('123 Sample Street, The Villages, FL 32162'));
  assert.equal(analysis.status,'split');
  assert.equal(analysis.countyFips,'');
  const tiny=analysis.candidates.find(candidate=>candidate.fips==='12069');
  assert(tiny);
  assert.equal(tiny.res_ratio,'2.7615917815029E-5');
  assert.equal(tiny.share,0.0027615917815029);
  assert.equal(County.matches(record('123 Sample Street, The Villages, FL 32162'),'12069'),true);
  const zero=data.rows.find(row=>row[4]==='0' && County.lookupZIP(row[0]).length>1);
  const candidates=County.lookupZIP(zero[0]);
  assert(candidates.some(candidate=>candidate.fips===zero[1] && candidate.share===0));
  assert.equal(County.analyze(record('123 Sample Street, '+zero[3]+' '+zero[0])).countyFips,'');
});
check('Five unknown HUD geographies retain raw rows but are never selectable or confirmable counties', () => {
  assert.deepEqual(County.metadata.unassignedGeographies.map(item=>item.geoid),['00048','00060','00064','00068','00070']);
  let count=0;
  for (const entry of County.metadata.unassignedGeographies) {
    assert(!County.counties.some(county=>county.fips===entry.geoid));
    for (const zip of entry.ZIPs) {
      const source=data.rows.find(row=>row[0]===zip && row[1]===entry.geoid);
      const address='123 Sample Street, '+source[3]+' '+zip;
      const analysis=County.analyze({...record(address),countyConfirmation:{fips:entry.geoid,address}});
      const candidate=analysis.candidates.find(candidate=>candidate.fips===entry.geoid);
      assert.equal(candidate.eligible,false);
      assert.equal(candidate.unassigned,true);
      assert.equal(candidate.name,'County unavailable (HUD GEOID '+entry.geoid+')');
      assert.equal(analysis.status,'unmatched');
      assert.equal(analysis.countyFips,'');
      assert.equal(analysis.confirmed,false);
      assert.equal(analysis.needsReview,true);
      assert.equal(analysis.unavailableGeography,true);
      assert.equal(County.matches(record(address),entry.geoid),false);
      assert.equal(County.matches(record(address),entry.geoid,true),false);
      count++;
    }
  }
  assert.equal(count,9);
  const address='123 Test Street, Houston, TX, 77352',analysis=County.analyze(record(address));
  assert(County.lookupCity('Houston','TX').length>0);
  assert.equal(analysis.status,'unmatched');assert.equal(analysis.unavailableGeography,true);assert.equal(analysis.candidateSource,'zip');assert.equal(analysis.assigned,false);assert.deepEqual(analysis.candidates,County.lookupZIP('77352'));
});
check('Known county state is retained separately from a different HUD postal state', () => {
  const candidate=County.lookupZIP('03804')[0];
  assert.equal(candidate.fips,'23031');
  assert.equal(candidate.state,'ME');
  assert.equal(candidate.postalState,'NH');
  const analysis=County.analyze(record('123 Sample Street, Portsmouth, NH 03804'));
  assert.equal(analysis.status,'city');
  assert.equal(analysis.countyFips,'');
  assert.equal(analysis.zipCandidates.length,1);
  assert.equal(analysis.zipCandidates[0].fips,'23031');
  assert(analysis.candidates.every(county=>county.eligible&&county.state==='NH'));
  assert.equal(County.matches(record('123 Sample Street, Portsmouth, NH 03804'),'23031'),false);
});
check('Known city/state supplies manual suggestions for missing, malformed and unlisted ZIPs', () => {
  for(const suffix of ['NY','NY 1234','NY ABCDE','NY 00000']) {
    const analysis=County.analyze(record('123 Test Street, Brooklyn, '+suffix));
    assert.equal(analysis.status,'city');assert.equal(analysis.assigned,false);assert.equal(analysis.needsReview,true);
    assert.equal(analysis.city,'BROOKLYN');assert.equal(analysis.candidateSource,'city');
    assert.deepEqual(analysis.candidates.map(c=>c.fips),['36047','36081']);
    for(const candidate of analysis.candidates){assert.equal(candidate.state,'NY');assert.equal(candidate.eligible,true);for(const key of ['share','res_ratio','bus_ratio','oth_ratio','tot_ratio'])assert.equal(candidate[key],undefined);}
  }
});
check('City suggestions use the longest exact normalized suffix and stay manual even for one county', () => {
  const details=County.addressDetails('123 Test Street, New York, ny');
  assert.equal(details.city,'NEW YORK');assert.equal(details.cityKnown,true);assert.equal(details.explicitState,'NY');
  const analysis=County.analyze(record('123 Test Street, York, NY'));
  assert.equal(analysis.candidates.length,1);assert.equal(analysis.assigned,false);assert.equal(analysis.status,'city');
  assert.deepEqual(County.lookupCity('  new\u00a0york. ','ny').map(c=>c.fips),['36047','36061']);
  assert.deepEqual(County.lookupCity('York','NY').map(c=>c.fips),['36051']);
  assert.equal(County.lookupCity('Brooklyn','NY').length,2);assert.equal(County.lookupCity('Brooklynnotacity','NY').length,0);
  assert.equal(County.analyze(record('123 Test Street, Brooklynnotacity, NY')).candidates.length,0);
});
check('State inference never takes a house number and preserves all cross-state ambiguity', () => {
  for(const address of ['10001','10001-1234','99999 Test Street','99999 10001'])assert.equal(County.addressParts(address).zip,'');
  assert.deepEqual(County.addressParts('99999 Test Street, Brooklyn 11201-1234'),{zip:'11201',state:'NY'});
  const inferred=County.addressDetails('123 Test Street, Bronx 10463');assert.equal(inferred.explicitState,'');assert.equal(inferred.inferredState,'NY');assert.equal(County.analyze(record('123 Test Street, Bronx 10463')).status,'split');
  const zip=[...new Set(data.rows.map(row=>row[0]))].find(z=>new Set(County.lookupZIP(z).map(c=>c.state)).size>1);
  const details=County.addressDetails('123 Test Street, Fictional City '+zip);assert.equal(details.zip,zip);assert.equal(details.state,'');assert.equal(details.inferredState,'');assert.equal(County.analyze(record('123 Test Street, Fictional City '+zip)).assigned,false);
});
check('Conflicting Ohio city labels cannot veto single or split ZIP counties in City, ST, ZIP form', () => {
  const single=County.analyze(record('123 Test Street, Columbus, OH, 44113'));
  assert(County.lookupCity('Columbus','OH').every(c=>c.fips!=='39035'));
  assert.equal(single.status,'single');assert.equal(single.assigned,true);assert.equal(single.countyFips,'39035');assert.equal(single.basis,'ZIP (Q2 2026)');assert.equal(single.zipCityMismatch,undefined);assert.deepEqual(single.candidates,County.lookupZIP('44113'));
  const split=County.analyze(record('123 Test Street, Cleveland, OH, 43026'));
  assert(County.lookupCity('Cleveland','OH').every(c=>!['39097','39049'].includes(c.fips)));
  assert.equal(split.status,'split');assert.equal(split.assigned,false);assert.equal(split.countyFips,'');assert.equal(split.needsReview,true);assert.equal(split.candidateSource,'zip');assert.deepEqual(split.candidates,County.lookupZIP('43026'));
  const address='123 Test Street, Brooklyn NY 10001';
  assert.equal(County.analyze({...record(address),countyConfirmation:{fips:'36047',address}}).status,'confirmed');
  assert.equal(County.analyze({...record(address),censusMatch:{fips:bronx,address}}).countyFips,bronx);
});
check('Saved Census county accepts known same-state results outside ZIP candidates with exact address binding', () => {
  for(const address of ['123 Test Street, Fictional City, NY','123 Test Street, Fictional City, NY 00000','123 Test Street, Fictional City 10001']) {
    const accepted=County.analyze({...record(address),censusMatch:{fips:bronx,address}});assert.equal(accepted.status,'census');assert.equal(accepted.countyFips,bronx);assert.equal(accepted.assigned,true);
    assert.notEqual(County.analyze({...record(address),censusMatch:{fips:'99999',address}}).status,'census');
    assert.notEqual(County.analyze({...record(address),censusMatch:{fips:firstOutsideNY.fips,address}}).status,'census');
    assert.notEqual(County.analyze({...record(address),censusMatch:{fips:bronx,address:address.toUpperCase()}}).status,'census');
  }
  assert.notEqual(County.analyze({previousAddress:'',censusMatch:{fips:bronx,address:''}}).status,'census');
  assert.notEqual(County.analyze({...record('123 Test Street, CA 10001'),censusMatch:{fips:bronx,address:'123 Test Street, CA 10001'}}).status,'census');
});
check('Existing manual choice remains first and a newly inferred ZIP state cannot invalidate it', () => {
  const address='123 Test Street, Fictional City 10001';
  const analysis=County.analyze({...record(address),countyConfirmation:{fips:firstOutsideNY.fips,address},censusMatch:{fips:bronx,address}});
  assert.equal(analysis.status,'confirmed');assert.equal(analysis.countyFips,firstOutsideNY.fips);assert.equal(analysis.inferredState,'NY');
  assert.equal(County.analyze({...record(address+' changed'),countyConfirmation:{fips:firstOutsideNY.fips,address}}).confirmed,false);
});
check('PO and rural classification still skips Census but does not override a valid ZIP county', () => {
  for(const prefix of ['PO Box 2','P.O. Box 2','P.O.Box2','P O Box 2','Post Office Box 2','RR 2 Box 9','Rural Route 2 Box 9','HC 2 Box 9','RFD 2','General Delivery']) {
    const address=prefix+', Brooklyn NY 11201',analysis=County.analyze(record(address));assert.equal(County.isNonStreetAddress(address),true);assert.equal(analysis.nonStreet,true);assert.equal(analysis.assigned,true);assert.equal(analysis.status,'single');assert.equal(analysis.candidateSource,'zip');assert.equal(analysis.countyFips,'36047');assert.deepEqual(analysis.candidates,County.lookupZIP('11201'));
    assert.equal(County.analyze({...record(address),countyConfirmation:{fips:'36047',address}}).status,'confirmed');
    assert.equal(County.analyze({...record(address),censusMatch:{fips:'36047',address}}).status,'census');
    const fallback=County.analyze(record(prefix+', Brooklyn NY 00000'));assert.equal(fallback.status,'city');assert.equal(fallback.assigned,false);assert(fallback.candidates.every(c=>c.share===undefined));
  }
  assert.equal(County.isNonStreetAddress('123 Rural Route Street, Brooklyn NY 11201'),false);assert.equal(County.analyze(record('123 Route 9, Brooklyn NY 11201')).status,'single');
});
check('City candidate copies cannot mutate indexed catalog suggestions or invent ZIP shares', () => {
  const before=County.lookupCity('Brooklyn','NY'),changed=County.lookupCity('Brooklyn','NY');changed[0].name='Test changed';changed.splice(1);
  assert.deepEqual(County.lookupCity('Brooklyn','NY'),before);assert(before.every(c=>c.share===undefined&&c.res_ratio===undefined));
  const unknown=County.addressDetails('123 Test Street, Fictional City, NY');assert.equal(unknown.city,'Fictional City');assert.equal(unknown.cityKnown,false);assert.deepEqual(County.lookupCity(unknown.city,unknown.state),[]);
});
check('All nine current Connecticut planning-region names are available without substituting prior county IDs', () => {
  const additions=require('../vendor/county-catalog-additions.json');
  assert.equal(additions.counties.length,9);
  for (const expected of additions.counties) {
    const actual=County.counties.find(county=>county.fips===expected.fips);
    assert.deepEqual(actual,{...expected,legacy:false});
    assert(data.rows.some(row=>row[1]===expected.fips));
  }
});
check('Prior catalog references absent from the crosswalk remain explicitly legacy for address-bound confirmations', () => {
  assert.deepEqual(County.metadata.legacyCountyFips,['09001','09003','09005','09007','09009','09011','09013','09015','60010']);
  for (const fips of County.metadata.legacyCountyFips) {
    const county=County.counties.find(county=>county.fips===fips);
    assert.equal(county.legacy,true);
    const address='123 Sample Street, '+county.state+' 00000';
    const confirmed=County.analyze({...record(address),countyConfirmation:{fips,address}});
    assert.equal(confirmed.status,'confirmed');
    assert.equal(confirmed.countyFips,fips);
    assert.equal(confirmed.countyLegacy,true);
    assert.equal(confirmed.needsReview,false);
    assert(!data.rows.some(row=>row[1]===fips));
  }
});
check('Every valid known HUD ZIP/state keeps its single/split ZIP contract despite varied known city labels', () => {
  const catalog=new Set(County.counties.map(c=>c.fips)),cities=new Map(),zips=new Map();
  for(const [zip,fips,city,state]of data.rows){if(!zips.has(zip))zips.set(zip,County.lookupZIP(zip));if(catalog.has(fips)){if(!cities.has(state))cities.set(state,new Set());cities.get(state).add(city);}}
  const cityRows=new Map([...cities].map(([state,names])=>[state,[...names].map(city=>({city,counties:County.lookupCity(city,state)})).filter(r=>r.counties.length)]));
  let cases=0,conflicts=0,singles=0,splits=0;
  for(const [zip,candidates]of zips){if(candidates.some(c=>!c.eligible))continue;for(const state of new Set(candidates.map(c=>c.state))){
    const choices=cityRows.get(state)||[],zipFips=new Set(candidates.map(c=>c.fips)),conflicting=choices.find(r=>r.counties.every(c=>!zipFips.has(c.fips))),chosen=conflicting||choices[cases%Math.max(choices.length,1)];
    const city=chosen?chosen.city:'Fictional City',analysis=County.analyze(record('123 Test Street, '+city+', '+state+', '+zip));
    assert.equal(analysis.status,candidates.length===1?'single':'split',state+' '+zip+' '+city);assert.equal(analysis.assigned,candidates.length===1);assert.equal(analysis.countyFips,candidates.length===1?candidates[0].fips:'');assert.equal(analysis.needsReview,candidates.length!==1);assert.equal(analysis.candidateSource,'zip');assert.equal(analysis.zipCityMismatch,undefined);assert.deepEqual(analysis.candidates,candidates);assert.deepEqual(analysis.zipCandidates,candidates);
    cases++;if(conflicting)conflicts++;if(candidates.length===1)singles++;else splits++;
  }}
  assert(cases>=39000&&conflicts>30000&&singles>20000&&splits>10000);console.log('Exhaustive known ZIP/state cases: '+cases+'; conflicting city cases: '+conflicts+'; single: '+singles+'; split: '+splits);
});
check('No network, geocoder, or address-upload capability is present in module', () => {
  const source = fs.readFileSync(require.resolve('../src/county.js'),'utf8');
  assert(!/\bfetch\s*\(|XMLHttpRequest|geocoding\.geo|createElement\s*\(\s*['"]script/.test(source));
});
console.log(checks+' county checks passed.');
