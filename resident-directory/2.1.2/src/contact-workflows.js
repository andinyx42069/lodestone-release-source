(function (root) {
  'use strict';

  const text = value => value == null ? '' : String(value);
  const phoneFields = ['mobilePhone', 'homePhone', 'workPhone'];

  // Retained for Copy email addresses only; roster gaps do not validate format.
  function validEmail(value) {
    const address = text(value).trim();
    if (!address || address.length > 254) return false;
    const match = /^([A-Za-z0-9.!#$%&'*+\/=?^_`{|}~-]+)@([A-Za-z0-9](?:[A-Za-z0-9-]{0,61}[A-Za-z0-9])?(?:\.[A-Za-z0-9](?:[A-Za-z0-9-]{0,61}[A-Za-z0-9])?)+)$/.exec(address);
    return !!match && match[1].length <= 64 && !/^\.|\.$|\.\./.test(match[1]);
  }

  function recordedDetail(value) {
    const detail = text(value).replace(/\s+/g, '');
    return !!detail && !/^(?:[-\u2010-\u2015]+|n\/?a)$/i.test(detail);
  }

  function contactCoverage(record) {
    const contacts = record && Array.isArray(record.contacts) ? record.contacts.filter(contact => contact && typeof contact === 'object') : [];
    // This reports the imported flag and detail presence, not authority or reachability.
    const responsibleParty = contacts.some(contact => contact.responsibleParty === true);
    const phoneRecorded = contacts.some(contact => phoneFields.some(field => recordedDetail(contact[field])));
    const emailRecorded = contacts.some(contact => recordedDetail(contact.email));
    const gaps = [];
    if (!responsibleParty) gaps.push('responsible');
    if (!phoneRecorded) gaps.push('phone');
    if (!emailRecorded) gaps.push('email');
    return {responsibleParty, phoneRecorded, emailRecorded, gaps};
  }

  const api = Object.freeze({validEmail, contactCoverage});
  root.AdmissionContactWorkflows = api;
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
})(typeof globalThis !== 'undefined' ? globalThis : window);
