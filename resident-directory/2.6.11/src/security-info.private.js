(function (root, factory) {
  'use strict';
  const info=factory();
  if(typeof module==='object'&&module.exports)module.exports=info;
  else root.AdmissionSecurityInfo=info;
})(typeof window!=='undefined'?window:globalThis,function () {
  'use strict';
  // One resident-free source for the on-screen details and Print for IT.
  const content={
  "application": "Resident Directory",
  "reviewDate": "2026-11-26",
  "reviewDateLabel": "November 26, 2026",
  "countySourceDate": "2026-11-23",
  "countySourceDateLabel": "Nov 23, 2026",
  "title": "Security",
  "intro": "",
  "rows": [
    {
      "id": "reads",
      "question": "Where your reports go",
      "answer": "Reports are read in this browser. Census sends previous addresses.",
      "detail": "You choose each Admission Record PDF. It is read in this browser and never uploaded to Lodestone. The app does not connect to PointClickCare or create a resident-data account. The Census lookup sends previous addresses over the network only when you click it."
    },
    {
      "id": "saved",
      "question": "What gets saved",
      "answer": "No saved list. Closing or refreshing starts over.",
      "detail": "Records, the building name, email selections, county choices and Census results stay only in this open tab. Choosing new PDFs replaces the list. Refreshing or closing starts over without an unsaved-changes warning. Undo keeps one prior state in this tab until another change replaces it or the page closes."
    },
    {
      "id": "exports",
      "question": "Exports and copies",
      "answer": "Workbooks and copied emails can contain resident information.",
      "detail": "Download workbook includes every loaded resident and contact in Summary, Residents, Contacts and Contact gaps. Search and filters do not change it. Resident and contact details are stored as text; Summary counts and percentages use formulas. Copy selected emails copies checked addresses. Copy all emails checks and copies the filtered list. Both remove duplicate addresses. Copying does not send a message or check a mailbox. Workbooks and copied text are not encrypted."
    },
    {
      "id": "browser-storage",
      "question": "What the browser remembers",
      "answer": "No app-managed browser storage or remembered files.",
      "detail": "Resident Directory does not write records, settings or file links to local storage, session storage, IndexedDB or a cache. It does not register a service worker or reopen a file. A link with sample=1 reloads the built-in fictional sample."
    },
    {
      "id": "census",
      "question": "Census lookup",
      "answer": "Sends previous addresses to the U.S. Census Bureau, only when you click.",
      "detail": "Only when you click Look up with Census, the previous street addresses, cities, states and ZIPs listed by that button go to geocoding.geo.census.gov, one at a time. A cleaned-up address is sent for one retry only after you review it and click Send cleaned addresses. PO boxes and rural routes are not sent. Nothing is sent on import, startup or filtering. Names, resident IDs, facility names, contacts and report files are never sent. The Census Bureau also receives ordinary request details such as your IP address."
    },
    {
      "id": "shared-device",
      "question": "Shared computers",
      "answer": "Anyone at the open tab can see its records.",
      "detail": "Use an organization-approved device and browser profile, and lock the screen when you step away. Closing the tab does not delete downloaded workbooks, clipboard contents or other copies. Browser extensions and device security are outside the app's control."
    },
    {
      "id": "organization-responsibilities",
      "question": "Organization and user responsibilities",
      "answer": "Your organization decides whether addresses may go to Census.",
      "detail": "Your organization decides whether this app and the optional Census lookup are appropriate, and sets device, retention and sharing rules. If addresses may not leave your network, skip Look up with Census. Choose from the available county dropdown only if you already know the correct county."
    },
    {
      "id": "connections",
      "question": "Connections and offline use",
      "answer": "Load the website online. Census lookups need a connection.",
      "detail": "Loading this development copy makes ordinary requests to its hosting provider and sign-in service. Its code, fonts, artwork, PDF engine, fictional sample and ZIP-county data are built in. The app includes no analytics or advertising tracker and makes no report or EHR request. A downloaded copy can read PDFs and county data offline; the Census lookup needs a connection. Hosted sign-in does not protect a downloaded copy."
    },
    {
      "id": "save-location",
      "question": "Where you save matters",
      "answer": "Save workbooks only where your organization approves.",
      "detail": "OneDrive, SharePoint or another sync service may upload workbooks saved in its folders. Local processing does not change sync settings, folder access or your organization's retention rules."
    },
    {
      "id": "authenticity",
      "question": "Is this the real app?",
      "answer": "Use the Resident Directory web address published by Lodestone.",
      "detail": "Open Resident Directory from the web address published by Lodestone. It runs in a browser tab and needs no installation. This development copy and its hosted downloads require the owner’s sign-in; the public live app opens without an app account. If you receive an unexpected download or a request to allow changes to your device, check with your IT team first."
    },
    {
      "id": "county",
      "question": "County data sources",
      "answer": "HUD-USPS ZIP-County crosswalk, Q2 2026, and the Census Geocoder.",
      "detail": "ZIP-to-county shares come from HUD’s residential-address ratios, built into the app: how a ZIP’s addresses split across counties, not resident counts. Connecticut planning regions use the Census ACS26 county-equivalent table. The Census lookup uses the Census Geocoder’s current benchmark and geography vintage. Every returned address match must agree on one known county in the recorded state, or the single state identified by the ZIP when no state is recorded. The Census county can differ from the ZIP table’s suggestions. City and state suggestions stay local and need your confirmation."
    },
    {
      "id": "review",
      "question": "Contact roles",
      "answer": "Copied from the report. Not proof of authority or permission.",
      "detail": "Responsible Party keeps the report's flag. It does not establish identity, legal authority, consent or permission to contact someone. Contact gaps show missing imported details; they do not prove PointClickCare lacks a value or that a phone or mailbox works."
    },
    {
      "id": "source",
      "question": "Checking the app",
      "answer": "Check the app address and its version.",
      "detail": "The footer shows the version. About, under Licenses and source, provides the readable source and component notices. IT can compare them with the release information for that version. Application source is AGPL-3.0-or-later; components keep their own licenses. A version label is not organizational approval or independent security assurance. Releases are not digitally signed."
    },
    {
      "id": "controls",
      "question": "For IT and cybersecurity",
      "answer": "Readable source, embedded libraries and technical limits.",
      "detail": "The app refuses to start over an insecure connection, inside a frame or in an opener-connected window. It uses hash-authorized scripts and embedded PDF.js, which extracts text without running PDF actions. PDF reading has file, page and text limits and a 60-second deadline. Census JSONP replies are scripts run in a separate short-lived worker without access to this page or its records. The script policy permits the Census Geocoder origin for that lookup. Census is trusted as a code source there; returned counties are checked before use. These limits do not set a strict cap on browser memory."
    },
    {
      "id": "checks",
      "question": "Security checks and their limits",
      "answer": "Tested locally. Not an independent audit.",
      "detail": "Local development checks last run November 26, 2026. They cover PDF replacement, county filtering, export confirmation, hostile text and spreadsheet values, input limits, script and network restrictions, browser storage and resident-free printing. Hosted access and exact files are checked separately in release evidence. Census cases use public or fictional addresses only. These are not a penetration test, a hosting audit, HIPAA certification or proof that no vulnerability exists."
    },
    {
      "id": "organization-support",
      "question": "Protecting resident information",
      "answer": "Use the fictional sample or redacted details when asking for help.",
      "detail": "Lodestone Commons residents and contacts are fictional. Test, Resident 04 uses the public Kingsbridge Library address so the Census lookup can show a real match. For support, send the version, web address, browser and what happened. Redact screenshots and files first; the app does not redact them for you."
    }
  ]
};
  content.rows.forEach(Object.freeze);Object.freeze(content.rows);
  function report(version, now) {
    const knownVersion=typeof version==='string'&&/^\d+\.\d+\.\d+(?:[-+][A-Za-z0-9.-]+)?$/.test(version)?version:'unavailable';
    const printedAt=now===undefined?new Date():now;
    if(!(printedAt instanceof Date)||!Number.isFinite(printedAt.getTime()))throw new TypeError('Use a valid print date.');
    return Object.freeze({title:content.title,intro:content.intro,rows:content.rows,
      versionLine:'Resident Directory · version '+knownVersion,
      reviewLine:'Development checks last run: '+content.reviewDateLabel+'.',
      printLine:'Printed: '+new Intl.DateTimeFormat('en-US',{dateStyle:'long'}).format(printedAt)+'.'});
  }
  return Object.freeze({...content,report});
});
