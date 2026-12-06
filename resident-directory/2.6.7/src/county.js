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
    MD:'Maryland', MA:'Massachusetts', MI:'Michigan', MN:'Minnesota', MS:'Mississippi', MO:'Missouri', MT:'Montana', NE:'Nebraska', NV:'Nevada', NH:'New Hampshire',
    NJ:'New Jersey', NM:'New Mexico', NY:'New York', NC:'North Carolina', ND:'North Dakota', OH:'Ohio', OK:'Oklahoma', OR:'Oregon', PA:'Pennsylvania', RI:'Rhode Island',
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

  // HUD cities are postal labels, not county boundaries. Index them once for
  // manual suggestions only, retaining known catalog counties in that state.
  const cityKey = value => normalizeAddress(value).toUpperCase().replace(/[.,]/g, ' ').replace(/\s+/g, ' ').trim();
  const cityCounties = new Map(), cityTails = new Map();
  for (const row of data.rows) {
    const county = countyByFips.get(row[1]), key = cityKey(row[2]), state = row[3];
    if (!county || county.state !== state || !key) continue;
    if (!cityCounties.has(state)) cityCounties.set(state, new Map());
    const cities = cityCounties.get(state);
    if (!cities.has(key)) cities.set(key, new Map());
    cities.get(key).set(county.fips, county);
  }
  for (const [state, cities] of cityCounties) {
    const tails = new Map();
    for (const city of cities.keys()) {
      const tail = city.split(' ').pop();
      if (!tails.has(tail)) tails.set(tail, []);
      tails.get(tail).push(city);
    }
    for (const names of tails.values()) names.sort((a,b) => b.length-a.length || a.localeCompare(b));
    cityTails.set(state, tails);
  }
  function lookupCity(city, state) {
    const key = cityKey(city), postalState = normalizeAddress(state).toUpperCase();
    const found = cityCounties.get(postalState)?.get(key);
    return found ? [...found.values()].sort((a,b) => a.name.localeCompare(b.name) || a.fips.localeCompare(b.fips)).map(county => ({...county,city:key,postalState,eligible:true,unassigned:false,source:'city'})) : [];
  }
  function citySuffix(prefix, state) {
    const key = cityKey(prefix), names = cityTails.get(state)?.get(key.split(' ').pop()) || [];
    return names.find(city => key===city || key.endsWith(' '+city)) || '';
  }
  function isNonStreetAddress(previousAddress) {
    return /^(?:P\.?\s*O\.?\s*(?:BOX|B\.?\s*O\.?\s*X)(?=\s|\d|$)|POST\s+OFFICE\s+BOX(?=\s|\d|$)|R\.?\s*R\.?\s*\d|RURAL\s+(?:ROUTE|RT\.?\b)|RFD\b|HCR?\s*\d|GENERAL\s+DELIVERY\b)/i.test(normalizeAddress(previousAddress));
  }
  // A terminal ZIP may omit its state, but never consume a leading or lone
  // five-digit house number. State inference requires one candidate state.
  const postalStates = Object.keys(stateNames).concat(['AA','AE','AP']).join('|');
  const stateTail = new RegExp('(?:^|[\\s,])('+postalStates+')(?:[\\s,.]+([^\\s,]{1,12}|[\\d -]{1,15}))?[\\s,.]*$','i');
  const zipTail = /(?:^|[\s,])(\d{5})(?:-?\d{4})?[\s,.]*$/;
  const zipText = /^(\d{5})(?:-?\d{4})?[,.]*$/;
  function lookupZIP(value) {
    const match = String(value == null ? '' : value).trim().match(/^(\d{5})(?:-?\d{4})?$/);
    return match ? (zipCounties.get(match[1]) || []).map(county => ({...county})) : [];
  }
  function addressDetails(previousAddress) {
    const address = normalizeAddress(previousAddress), explicit = address.match(stateTail);
    let zip='', explicitState='', prefix=address;
    if (explicit) {
      explicitState=explicit[1].toUpperCase();prefix=address.slice(0,explicit.index);
      const postal=String(explicit[2] || '').match(zipText);if(postal)zip=postal[1];
    } else {
      const postal=address.match(zipTail);
      if(postal) {
        const before=address.slice(0,postal.index), invalidState=before.match(/,\s*([A-Za-z]{2})[\s,.]*$/);
        if(/[A-Za-z]/.test(before)&&!invalidState){zip=postal[1];prefix=before;}
      }
    }
    const candidateStates=[...new Set(lookupZIP(zip).map(county=>county.state))];
    const inferredState=!explicitState&&candidateStates.length===1?candidateStates[0]:'';
    const state=explicitState||inferredState, knownCity=state?citySuffix(prefix,state):'';
    const cityPrefix=prefix.replace(/[\s,]+$/,'');
    const rawCity=cityPrefix.includes(',')?normalizeAddress(cityPrefix.split(',').pop()):'';
    const city=knownCity || (/[A-Za-z]/.test(rawCity)&&!/^\d/.test(rawCity)?rawCity:'');
    return {zip,state,explicitState,inferredState,city,cityKnown:!!knownCity,nonStreet:isNonStreetAddress(address)};
  }
  function addressParts(previousAddress) {
    const {zip,state}=addressDetails(previousAddress);return {zip,state};
  }
  function analyze(record) {
    record = record || {};
    const address = normalizeAddress(record.previousAddress), parts = addressDetails(address);
    const zipCandidates=lookupZIP(parts.zip), cityCandidates=lookupCity(parts.city,parts.state);
    const hasResidentialAddresses=zipCandidates.some(candidate=>Number(candidate.res_ratio)>0);
    const result = {...parts,candidates:zipCandidates,zipCandidates,candidateSource:zipCandidates.length?'zip':'',countyFips:'',countyName:'',basis:'',status:'missing',assigned:false,confirmed:false,needsReview:true,hasResidentialAddresses};
    const confirmation = record.countyConfirmation;
    const selected = confirmation && typeof confirmation.fips === 'string' ? countyByFips.get(confirmation.fips) : null;
    // Confirmation belongs to this exact tidied previous address. It never
    // follows an address edit/reimport or a contact/mailing address instead.
    if (address && selected && typeof confirmation.address === 'string' && normalizeAddress(confirmation.address) === address && (!parts.explicitState || selected.state === parts.explicitState)) {
      return {...result,countyFips:selected.fips,countyName:selected.name,countyLegacy:selected.legacy,basis:'User confirmed county',status:'confirmed',assigned:true,confirmed:true,needsReview:false};
    }
    const census = record.censusMatch;
    const censusCounty = census && typeof census.fips === 'string' ? countyByFips.get(census.fips) : null;
    if (address && censusCounty && typeof census.address === 'string' && normalizeAddress(census.address) === address && parts.state && censusCounty.state === parts.state) {
      return {...result,countyFips:censusCounty.fips,countyName:censusCounty.name,countyLegacy:censusCounty.legacy,basis:'Census address match',status:'census',assigned:true,confirmed:false,needsReview:false};
    }
    const eligibleZIP=zipCandidates.filter(county=>county.eligible&&(!parts.state||county.state===parts.state));
    if (parts.nonStreet) {
      result.candidates=cityCandidates;result.candidateSource=cityCandidates.length?'city':'';
      result.status=cityCandidates.length?'city':'missing';result.basis='Non-street address; check city and confirm the county ('+metadata.sourcePeriod+')';
      return result;
    }
    const knownZIP=zipCandidates.filter(county=>county.eligible);
    if (knownZIP.length&&cityCandidates.length&&!cityCandidates.some(county=>knownZIP.some(zipCounty=>zipCounty.fips===county.fips))) {
      const union=new Map([...eligibleZIP,...cityCandidates].map(candidate=>[candidate.fips,countyByFips.get(candidate.fips)]));
      result.candidates=[...union.values()].sort((a,b)=>a.name.localeCompare(b.name)||a.fips.localeCompare(b.fips)).map(county=>({...county,city:parts.city,postalState:parts.state,eligible:true,unassigned:false,source:'city-zip'}));
      result.candidateSource='city-zip';result.status='city-mismatch';result.zipCityMismatch=true;
      result.basis=result.reviewReason='City and ZIP suggest different counties. Review the previous address in PointClickCare.';
      return result;
    }
    if (cityCandidates.length&&(!parts.zip||!zipCandidates.length||!eligibleZIP.length)) {
      result.candidates=cityCandidates;result.candidateSource='city';result.status='city';
      result.basis='City suggestion; county needs confirmation ('+metadata.sourcePeriod+')';return result;
    }
    const candidates=zipCandidates;
    if (!parts.zip) {
      result.basis = 'No usable state and ZIP at the end of the previous address';
    } else if (!candidates.length) {
      result.status = 'unmatched';
      result.basis = 'ZIP not found in the '+metadata.sourcePeriod+' table';
    } else if (candidates.some(county => !county.eligible)) {
      result.status = 'unmatched';
      result.basis = 'County unavailable for source GEOID '+candidates.filter(county=>!county.eligible).map(county=>county.fips).join(', ')+' ('+metadata.sourcePeriod+')';
      result.unavailableGeography = true;
    } else if (parts.state&&!candidates.some(county => county.state === parts.state)) {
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
  return Object.freeze({metadata,counties,states,normalizeAddress,addressParts,addressDetails,isNonStreetAddress,lookupZIP,lookupCity,analyze,matches});
});
