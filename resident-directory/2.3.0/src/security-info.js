(function (root, factory) {
  'use strict';
  const info=factory();
  if(typeof module==='object'&&module.exports)module.exports=info;
  else root.AdmissionSecurityInfo=info;
})(typeof window!=='undefined'?window:globalThis,function () {
  'use strict';
  // One resident-free source for the on-screen details and Print for IT.
  const content={
  "application": "Jack Directory",
  "reviewDate": "2026-11-26",
  "reviewDateLabel": "November 26, 2026",
  "title": "Security & privacy",
  "intro": "Know what Jack Directory reads, what stays in this tab, and what happens when you export or choose an address lookup.",
  "rows": [
    {
      "id": "reads",
      "question": "What does it read?",
      "answer": "Files you choose, processed in your browser.",
      "detail": "Jack Directory reads the supported searchable PointClickCare Admission Record PDF. You choose each file. Reports and extracted resident and contact records are processed in this browser; the app does not upload reports, connect to PointClickCare, or create a resident-data account. Check extracted information against the original report."
    },
    {
      "id": "saved",
      "question": "Does it save records?",
      "answer": "Records stay in this tab. CSV is the only data file it creates.",
      "detail": "Jack Directory does not save records. Accepted PDF selections replace the loaded list; several PDFs selected together combine into one list. Building names, email selections, county choices and lookup results stay only in this open tab. Refreshing or closing starts over without an unsaved-changes warning. CSV export creates only the filtered rows and columns you confirm. Exported files can contain confidential information and are not encrypted or password-protected by the app."
    },
    {
      "id": "browser-storage",
      "question": "Does it keep records in browser storage?",
      "answer": "No automatic browser copy or remembered file link.",
      "detail": "Jack Directory does not save resident records, configuration, or file-access references to local storage, session storage, IndexedDB, or an app-managed cache. It does not register a service worker or automatically reopen a file. Refreshing starts an empty directory, except an explicit sample=1 link reloads the embedded fictional sample. Undo can retain the prior loaded state in this tab’s memory; clearing the list can still be undone until that history is replaced or the page closes."
    },
    {
      "id": "shared-device",
      "question": "What about shared computers?",
      "answer": "Protect the open tab and the files you save.",
      "detail": "Use an organization-approved device and browser profile, and lock the screen when you step away. Anyone with access to the open tab can see its records. Closing or refreshing does not delete downloaded spreadsheets, clipboard contents or copies retained elsewhere. Browser extensions and device security are outside the app’s control."
    },
    {
      "id": "connections",
      "question": "Which internet connections does it use?",
      "answer": "Hosting requests, plus Census requests only when you click the lookup button.",
      "detail": "Loading the public app makes ordinary requests to its hosting provider. Public live access does not require an app account. The app’s code, fonts, artwork, PDF engine, fictional sample and ZIP-county data are embedded. It includes no analytics or advertising tracker and makes no report or EHR request. Only when you click Look up with Census, the previous street addresses, cities, states and ZIPs listed by that button go to geocoding.geo.census.gov. Hovering or focusing the button shows the addresses to be sent, with the first ten and a remaining count for longer lists. Clicking the button starts the lookup. Names, resident IDs, facility names, contacts and report files are not sent. The Census Bureau receives ordinary request details such as the IP address and browser information. No address lookup runs on import, startup or selection alone. Other links open only when chosen. The lookup uses Census-returned JSONP code in a separate worker that receives one address at a time; the app does not load that code into its page."
    },
    {
      "id": "hosted-offline",
      "question": "Do hosted and offline copies have the same access controls?",
      "answer": "The public app opens without an app account; downloaded files have their own access rules.",
      "detail": "This public app and its hosted downloads open without an app account. The hosted app needs a connection to load. A downloaded standalone HTML copy can process PDFs and embedded county data offline; an optional Census lookup requires an internet connection. The hosted copy does not add protection to an offline HTML copy, an exported CSV, clipboard contents, other device copies or files opened elsewhere. The app does not encrypt those outputs."
    },
    {
      "id": "county",
      "question": "Are addresses sent to a county lookup service?",
      "answer": "Embedded ZIP suggestions, manual confirmation, and an optional Census address match.",
      "detail": "The app uses the supplied HUD-USPS Q2 2026 ZIP-County crosswalk locally. A ZIP can cross county or state boundaries; a ZIP suggestion is not an exact address check. All source candidates remain visible with their residential shares, highest first. Choose a county from the dropdown in the resident’s table cell to assign it; there is no separate checkbox. Only eligible counties consistent with the address state can be chosen. Undo last change restores the prior county choice. Look up with Census lists the number of eligible unresolved addresses and shows the exact outgoing addresses on hover or keyboard focus. Clicking it sends those addresses. Nothing is sent on import, startup or filtering. It uses the Census Geocoder’s current benchmark and geography vintage, one request at a time with a short timeout. A single matching county is assigned only when it is among that ZIP’s eligible candidate counties; outside-candidate, multiple or absent matches leave the county unassigned. No match or a match outside the ZIP’s eligible counties shows No Census match and leaves the county available for manual choice. A failed request leaves the current county unchanged. An unambiguous, state-consistent single-county ZIP and an accepted Census address match assign a county without further confirmation. Their bases stay ZIP and Census address match, not a manual confirmation. The Counties checklist filters both views, their row counts and CSV exports. Only assigned counties includes automatic assignments and manual county choices; with it off, unresolved ZIP candidates are included too. Imported resident and contact details cannot be changed in this app. Correct a wrong detail in PointClickCare, run the report again and choose the corrected PDF. Accepted reports replace the loaded list, and county metadata stays bound to its original previous address. The Census Bureau receives the address and ordinary request details, including the IP address."
    },
    {
      "id": "review",
      "question": "What do contact roles and gap filters establish?",
      "answer": "They preserve report fields; they do not establish legal authority or reachability.",
      "detail": "A Responsible Party flag preserves what the report recorded; it does not establish identity, legal authority, consent, or permission to communicate. Contact gaps identify missing imported details across all of a resident’s contacts; they do not establish that PCC lacks a value or that a phone or mailbox works. County confirmation records a choice from the resident-cell dropdown tied to the previous address; it is not an authenticated signature or tamper-proof audit trail. The app does not complete MDS coding."
    },
    {
      "id": "exports",
      "question": "How are CSV and copied emails protected?",
      "answer": "Confirm the current rows, filters and columns before downloading CSV.",
      "detail": "Export CSV opens a confirmation with the row count, active filters and selected columns or preset before downloading. The download uses that confirmed export snapshot. Quoting and text-prefix protection reduce spreadsheet formula injection, including full-width formula prefixes; spreadsheet programs or later resaving can change how values are interpreted. Check specific email addresses and choose Copy selected emails, or choose Copy all emails to copy the current filtered list’s supported-format addresses. The header checkbox selects or clears that filtered list. Both actions copy to the clipboard and remove duplicate addresses. Email selections stay in this tab and affect copying only; CSV exports still use the current row filters and chosen columns. It does not send a message, verify a mailbox, or decide who may receive information. Check the output, recipients and your organization’s sharing rules."
    },
    {
      "id": "sample",
      "question": "Does the sample use real resident information?",
      "answer": "The embedded Lodestone Commons residents and contacts are fictional.",
      "detail": "Try fictional sample loads the embedded Lodestone Commons demonstration in this tab. Test, Resident 04 uses the public Kingsbridge Library address, 291 W 231st St, Bronx, NY 10463, so the optional Census lookup can demonstrate a real public-building match. It is not a resident address. A link with sample=1 loads that same sample at startup and reloads the original sample on refresh. A link without that query starts empty. It does not read a saved file, another tab’s data or browser-stored records. County choices and lookup results stay in memory until the tab closes; a CSV is created only when you explicitly confirm export."
    },
    {
      "id": "controls",
      "question": "What technical controls are included?",
      "answer": "Restricted scripts and connections, validated inputs, and escaped data.",
      "detail": "The app refuses to start over an insecure connection, inside a frame, or in an opener-connected window. It uses hash-authorized application scripts, literal text insertion, and bounded record, field and structured-data checks. Embedded PDF.js extracts text without running PDF document actions or loading viewer scripting. PDF reading has file, page and extracted-text limits plus a 60-second deadline that terminates its dedicated worker. Builds verify PDF runtime, font and artwork digests. Hosted responses add HTTPS protections, no-store, no-referrer, no-sniff and framing restrictions. Census JSONP runs in a separate short-lived worker with no access to the page DOM or its resident-record memory. The script policy permits the Census Geocoder origin for that lookup in addition to the hash-authorized application scripts. Census is trusted as a code source inside that worker; the app validates the returned county before using it and terminates the worker on completion or timeout. No lookup proxy is used. These controls do not establish a strict peak-memory limit or protect against browser extensions, cloud sync or compromised devices."
    },
    {
      "id": "checks",
      "question": "What security testing has been done?",
      "answer": "Development checks with documented scope and limits.",
      "detail": "Base development checks are dated November 25, 2026. Local scoped checks on November 26 cover imported-field immutability, facility header extraction, the Counties checklist, resident-cell county choices and undo, one-click Census lookup and outgoing-address display, filtering and CSV, selected or all filtered email copying, footer spacing and resident-free printing. Hosted access, downloadable files and release results are recorded separately in the release evidence. Unchanged PDF, county, Census and security checks are reused only when their inputs match. They cover PDF replacement, multi-county filtering, export confirmation, hostile text and spreadsheet values, input bounds, script and network restrictions, browser persistence, fictional reports, source rebuilds and hosted access/file comparisons. Census cases use public example or fictional addresses, never real resident addresses. Release evidence records the exact build and results; unfinished or unavailable checks are identified there. These are development checks, not an independent penetration test, hosting-provider audit, HIPAA certification or proof that no vulnerability exists."
    },
    {
      "id": "source",
      "question": "How can IT check the version and source?",
      "answer": "Use the app version, readable source, and corresponding release evidence.",
      "detail": "The app shows its version, and Licenses provides the corresponding source and component notices. The offline release includes that source and the fictional sample. Application source is licensed under GNU AGPL version 3; bundled components retain their own notices. Releases are not digitally signed. A version label identifies the application version, not organizational approval or independent security assurance."
    },
    {
      "id": "organization-support",
      "question": "What should our organization and support team know?",
      "answer": "Use approved devices and sharing processes; send redacted support information.",
      "detail": "Your organization decides whether this workflow and any external address lookup are appropriate, and sets device access, retention and sharing policies. OneDrive, SharePoint or another sync service can upload CSV files saved in its folders independently of this app. For support, provide the app version, web address, browser name and version, and a description of the problem. Use fictional examples or check and redact screenshots and files before sending them. The app does not automatically redact information for support."
    }
  ]
};
  content.rows.forEach(Object.freeze);Object.freeze(content.rows);
  function report(version, now) {
    const knownVersion=typeof version==='string'&&/^\d+\.\d+\.\d+(?:[-+][A-Za-z0-9.-]+)?$/.test(version)?version:'unavailable';
    const printedAt=now===undefined?new Date():now;
    if(!(printedAt instanceof Date)||!Number.isFinite(printedAt.getTime()))throw new TypeError('Use a valid print date.');
    return Object.freeze({title:content.title,intro:content.intro,rows:content.rows,
      versionLine:'Jack Directory · version '+knownVersion,
      reviewLine:'Development checks last run: '+content.reviewDateLabel+'.',
      printLine:'Printed: '+new Intl.DateTimeFormat('en-US',{dateStyle:'long'}).format(printedAt)+'.'});
  }
  return Object.freeze({...content,report});
});
