(function (root) {
  'use strict';

  // Derived from the active Falls confirmReportFacility implementation in
  // src/Falls_Master.html, SHA256 21b5d334868ad5a83a7981b3d9ec5c724665d6fcef242b39b4680aaac1a7a011.
  // Only display settings are returned; original report/resident fields are untouched.
  const NAME_ERROR = 'Enter a building name between 1 and 120 characters.';

  function facilityKey(value) {
    return String(value || '').replace(/\s+/g, '').toLowerCase();
  }

  function planImport(buildingName, reportFacilityKey, incomingFacilities) {
    const name = String(buildingName || ''), accepted = String(reportFacilityKey || '');
    const label = name || 'Your building';
    const names = [label].filter(Boolean).map(value => String(value).trim().toLowerCase());
    const unknown = [];

    (Array.isArray(incomingFacilities) ? incomingFacilities : []).forEach(value => {
      const header = String(value || '').trim(), sourceName = header || 'No facility name';
      if (accepted ? facilityKey(sourceName) === accepted : header && names.some(value => value && header.toLowerCase().indexOf(value) >= 0)) return;
      unknown.push(sourceName);
    });

    const distinct = unknown.filter((name, index, list) => list.findIndex(value => facilityKey(value) === facilityKey(name)) === index);
    const unnamed = !name || /^your building$/i.test(name.trim());
    const reportName = unnamed && distinct.length === 1 && distinct[0] !== 'No facility name' ? distinct[0].slice(0, 120) : '';
    return Object.freeze({
      kind: !distinct.length ? 'none' : reportName ? 'name' : 'confirm',
      buildingName: name,
      reportFacilityKey: accepted,
      label,
      unknown: Object.freeze(distinct),
      reportName
    });
  }

  function decideImport(plan, decision, typedName) {
    const unchanged = accepted => ({accepted, buildingName: plan.buildingName, reportFacilityKey: plan.reportFacilityKey});
    if (decision === 'cancel') return unchanged(false);
    if (plan.kind === 'none') return unchanged(true);
    if (plan.kind === 'name' && decision === 'yes') {
      const name = String(typedName == null ? '' : typedName).trim();
      if (!name || name.length > 120) return {...unchanged(false), error: NAME_ERROR};
      return {accepted: true, buildingName: name, reportFacilityKey: facilityKey(plan.unknown[0])};
    }
    if ((plan.kind === 'name' && decision === 'no') || (plan.kind === 'confirm' && decision === 'add')) return unchanged(true);
    return unchanged(false);
  }

  const api = Object.freeze({facilityKey, planImport, decideImport, NAME_ERROR});
  root.AdmissionBuilding = api;
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
})(typeof globalThis !== 'undefined' ? globalThis : window);
