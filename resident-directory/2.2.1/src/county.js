(function (root, factory) {
  'use strict';
  const data = typeof module === 'object' && module.exports
    ? require('../vendor/zip-county.json') : root.AdmissionCountyData;
  const api = factory(data);
  if (typeof module === 'object' && module.exports) module.exports = api;
  else root.AdmissionCounty = api;
})(typeof globalThis !== 'undefined' ? globalThis : this, function (data) {
  'use strict';

  if (!data || data.formatVersion !== 2 || !Array.isArray(data.counties) || !Array.isArray(data.rows) || JSON.stringify(data.rowFields) !== JSON.stringify(['zip','geoid','city','state','res_ratio','bus_ratio','oth_ratio','tot_ratio'])) throw Error('The bundled county table is unavailable.');
  const normalizeAddress = value => String(value == null ? '' : value).replace(/\u00a0/g, ' ').replace(/\s+/g, ' ').trim();
  const stateNames = {
    AL:'Alabama', AK:'Alaska', AZ:'Arizona', AR:'Arkansas', CA:'California', CO:'Colorado', CT:'Connecticut', DE:'Delaware', DC:'District of Columbia',
    FL:'Florida', GA:'Georgia', HI:'Hawaii', ID:'Idaho', IL:'Illinois', IN:'Indiana', IA:'Iowa', KS:'Kansas', KY:'Kentucky', LA:'Louisiana', ME:'Maine',
    MD:'Maryland', MA:'Massachusetts', MI:'Michigan', MN:'Minnesota', MS:'Mississippi', MO:'Missouri', MT:'Montana', NE:'Nebraska', NV:'Nevada', NH:'Demo Hampshire',
    NJ:'Demo Jersey', NM:'Demo Mexico', NY:'Demo York', NC:'North Carolina', ND:'North Dakota', OH:'Ohio', OK:'Oklahoma', OR:'Oregon', PA:'Pennsylvania', RI:'Rhode Island',
    SC:'South Carolina', SD:'South Dakota', TN:'Tennessee', TX:'Texas', UT:'Utah', VT:'Vermont', VA:'Virginia', WA:'Washington', WV:'West Virginia', WI:'Wisconsin', WY:'Wyoming',
    AS:'American Samoa', GU:'Guam', MP:'Northern Mariana Islands', PR:'Puerto Rico', VI:'U.S. Virgin Islands',
    FM:'Federated States of Micronesia', MH:'Marshall Islands', PW:'Palau'
  };
  const counties = Object.freeze(data.counties.map(county => {
    if (!county || !/^\d{5}$/.test(county.fips) || !stateNames[county.state] || !county.name) throw Error('The bundled county catalog is invalid.');
    return Object.freeze({fips:county.fips, name:county.name, state:county.state, legacy:!!county.legacy});
  }));
  const countyByFips = new Map(counties.map(county => [county.fips, county]));
  if (countyByFips.size !== counties.length) throw Error('The bundled county catalog has duplicate identifiers.');
  const states = Object.freeze([...new Set(counties.map(county => county.state).concat(data.rows.map(row => row[3])))].map(code => {if (!stateNames[code]) throw Error('The bundled county table contains an unsupported postal state.');return Object.freeze({code,name:stateNames[code]});}).sort((a,b) => a.name.localeCompare(b.name)));
  const metadata = Object.freeze({...data.metadata});
  const zipCounties = new Map();
  const sourceGeoids = new Set(), pairs = new Set();
  const decimal = /^(?:\d+(?:\.\d*)?|\.\d+)(?:[Ee][+-]?\d+)?$/;
  for (const row of data.rows) {
    if (!Array.isArray(row) || row.length !== 8 || row.some(value => typeof value !== 'string')) throw Error('The bundled HUD source row is invalid.');
    const [zip,geoid,city,postalState,res_ratio,bus_ratio,oth_ratio,tot_ratio] = row;
    const key = zip+'|'+geoid;
    if (!/^\d{5}$/.test(zip) || !/^\d{5}$/.test(geoid) || !stateNames[postalState] || pairs.has(key)) throw Error('The bundled ZIP/geography identifiers are invalid.');
    if (row.slice(4).some(value => !decimal.test(value) || !Number.isFinite(Number(value)) || Number(value)<0 || Number(value)>1)) throw Error('The bundled HUD source ratio is invalid.');
    pairs.add(key);sourceGeoids.add(geoid);
    const county=countyByFips.get(geoid), eligible=!!county;
    const candidate = Object.freeze({fips:geoid,name:county ? county.name : 'County unavailable (HUD GEOID '+geoid+')',state:county ? county.state : postalState,legacy:county ? county.legacy : false,city,postalState,res_ratio,bus_ratio,oth_ratio,tot_ratio,share:Number(res_ratio)*100,eligible,unassigned:!eligible});
    if (!zipCounties.has(zip)) zipCounties.set(zip,[]);
    zipCounties.get(zip).push(candidate);
  }
  let splitZIPs=0, noResidentialZIPs=0;
  for (const [zip,candidates] of zipCounties) {
    for (const field of ['res_ratio','bus_ratio','oth_ratio','tot_ratio']) {
      const sum=candidates.reduce((total,candidate)=>total+Number(candidate[field]),0);
      if (sum!==0 && Math.abs(sum-1)>0.000001) throw Error('The bundled HUD ratio totals are invalid.');
    }
    if(candidates.length>1)splitZIPs++;
    if(candidates.every(candidate=>Number(candidate.res_ratio)===0))noResidentialZIPs++;
    zipCounties.set(zip,Object.freeze(candidates));
  }
  if (metadata.sourceRowCount !== data.rows.length || metadata.zipCount !== zipCounties.size || metadata.countyCount !== counties.length || metadata.sourceGeoidCount !== sourceGeoids.size || metadata.splitZipCount !== splitZIPs || metadata.allResidentialRatioZeroZIPs !== noResidentialZIPs) throw Error('The bundled county table does not match its metadata.');

  // A leading five-digit house number is never a ZIP. Require a postal state
  // followed by a complete ZIP at the end of the previous-address field.
  const postalStates = Object.keys(stateNames).concat(['AA','AE','AP']).join('|');
  const addressTail = new RegExp('(?:^|[\\s,])('+postalStates+')[\\s,.]+(\\d{5})(?:-?\\d{4})?[\\s,.]*$','i');
  const stateTail = new RegExp('(?:^|[\\s,])('+postalStates+')[\\s,.]*$','i');
  function addressParts(previousAddress) {
    const address = normalizeAddress(previousAddress), match = address.match(addressTail);
    if (match) return {zip:match[2],state:match[1].toUpperCase()};
    const stateOnly = address.match(stateTail);
    return {zip:'',state:stateOnly ? stateOnly[1].toUpperCase() : ''};
  }
  function lookupZIP(value) {
    const match = String(value == null ? '' : value).trim().match(/^(\d{5})(?:-?\d{4})?$/);
    return match ? (zipCounties.get(match[1]) || []).map(county => ({...county})) : [];
  }
  function analyze(record) {
    record = record || {};
    const address = normalizeAddress(record.previousAddress), parts = addressParts(address);
    const candidates = lookupZIP(parts.zip);
    const hasResidentialAddresses=candidates.some(candidate=>Number(candidate.res_ratio)>0);
    const result = {...parts,candidates,countyFips:'',countyName:'',basis:'',status:'missing',assigned:false,confirmed:false,needsReview:true,hasResidentialAddresses};
    const confirmation = record.countyConfirmation;
    const selected = confirmation && typeof confirmation.fips === 'string' ? countyByFips.get(confirmation.fips) : null;
    // Confirmation belongs to this exact tidied previous address. It never
    // follows an address edit/reimport or a contact/mailing address instead.
    if (address && selected && typeof confirmation.address === 'string' && normalizeAddress(confirmation.address) === address && (!parts.state || selected.state === parts.state)) {
      return {...result,countyFips:selected.fips,countyName:selected.name,countyLegacy:selected.legacy,basis:'User confirmed county',status:'confirmed',assigned:true,confirmed:true,needsReview:false};
    }
    const census = record.censusMatch;
    const censusCounty = census && typeof census.fips === 'string' ? countyByFips.get(census.fips) : null;
    if (address && censusCounty && typeof census.address === 'string' && normalizeAddress(census.address) === address && censusCounty.state === parts.state && candidates.some(candidate => candidate.eligible && candidate.fips === censusCounty.fips)) {
      return {...result,countyFips:censusCounty.fips,countyName:censusCounty.name,countyLegacy:censusCounty.legacy,basis:'Census address match',status:'census',assigned:true,confirmed:false,needsReview:false};
    }
    if (!parts.zip) {
      result.basis = 'No usable state and ZIP at the end of the previous address';
    } else if (!candidates.length) {
      result.status = 'unmatched';
      result.basis = 'ZIP not found in the '+metadata.sourcePeriod+' table';
    } else if (candidates.some(county => !county.eligible)) {
      result.status = 'unmatched';
      result.basis = 'County unavailable for source GEOID '+candidates.filter(county=>!county.eligible).map(county=>county.fips).join(', ')+' ('+metadata.sourcePeriod+')';
      result.unavailableGeography = true;
    } else if (!candidates.some(county => county.state === parts.state)) {
      result.status = 'state-mismatch';
      result.basis = 'Address state does not match the ZIP table ('+metadata.sourcePeriod+')';
    } else if (candidates.length > 1) {
      result.status = 'split';
      result.basis = 'Split ZIP; county not confirmed'+(hasResidentialAddresses?'':'; no residential addresses in source')+' ('+metadata.sourcePeriod+')';
    } else {
      result.status = 'single';
      result.countyFips = candidates[0].fips;
      result.countyName = candidates[0].name;
      result.basis = 'ZIP'+(hasResidentialAddresses?'':'; no residential addresses in source')+' ('+metadata.sourcePeriod+')';
      result.assigned = true;
      result.needsReview = false;
    }
    return result;
  }
  function matches(record, fips, assignedOnly) {
    if (typeof fips !== 'string' || !countyByFips.has(fips)) return false;
    const result = analyze(record);
    if (result.assigned) return result.countyFips === fips;
    return !assignedOnly && result.candidates.some(county => county.fips === fips);
  }
  return Object.freeze({metadata,counties,states,normalizeAddress,addressParts,lookupZIP,analyze,matches});
});
