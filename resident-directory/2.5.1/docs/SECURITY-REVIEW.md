# Resident Directory 2.1 development security review

Base development review date: November 25, 2026 (America/New_York).
Scoped no-editing and county-choice checks: November 26, 2026.
Scope: the owner-private 2.1 development preview, its source and standalone
release, Worker delivery, and the explicitly approved Census lookup exception.
The separately published public 1.8.3 app and its website remain unchanged. Exact checks,
artifact hashes, unfinished checks and hosting results belong in the release
evidence. This is development review, not an independent penetration test,
hosting-provider audit or HIPAA certification.

## Data and browser boundaries

- Only supported searchable Admission Record PDFs are accepted. There is no
  working-copy JSON open/save feature, autosave, merge/reimport workflow or
  record-reviewed state. An accepted PDF selection replaces the loaded list;
  multiple PDFs selected together form one batch. Invalid or oversized batches
  leave the current list unchanged.
- Records, county choices and lookup results remain in this tab's memory.
  Building naming is asked once per tab. Refreshing starts over, except an
  explicit sample=1 link reloads the embedded fictional sample.
- The app does not use local/session storage, IndexedDB, OPFS, service workers,
  app-managed caches or remembered file handles to persist records. Undo may
  retain one prior state in tab memory. CSV is the only resident-data file the
  app creates. Source/app/sample downloads are distribution assets.
- CSV export confirms row count, active filters, preset/columns and a captured
  export snapshot. Existing quoting and formula-prefix protection, including
  full-width prefixes, remain. Clipboard copying is a deliberate local action.
  Files and clipboard contents are not encrypted by the app; other software,
  device access and sync folders remain organizational responsibilities.
- Busy and stale-state checks apply to imports, county choices, lookups and exports.
  No export, import or county choice silently truncates records, fields or notes.
- Imported resident and contact fields are not editable. Corrections belong in
  PointClickCare followed by a newly generated report. A Split ZIPs dropdown
  choice changes only address-bound county metadata, with a prior-state Undo.

## Startup, PDF and input protections

Startup refuses frames, opener-connected windows and insecure browser contexts;
trusted loopback and directly opened HTML remain supported. Embedded PDF.js
6.5.438 distribution bytes, fonts and frame artwork remain build-verified.
Hosted PDF reading uses native module workers. File-origin PDF reading uses the
strictly version/shape-pinned classic adapter; no main-thread fallback or unsafe
script evaluation is introduced.

PDF limits remain 60 MB, 1,500 pages, a 60-second worker deadline,
100,000 text items per page, 1,000,000 total items and 15,000,000 characters.
A batch is bounded to 100 files, 50,000 incoming records and 30 MB of decoded
structured data. County choices and lookup metadata pass the same bounded
field/tree and 30 MB UTF-8 session preflight. Prototype-related keys and excessive
depth/nodes/arrays/text are rejected. These are work bounds, not a strict limit
on PDF decoder or browser process memory.

## Optional Census lookup

The user explicitly approved a Census-only script-source exception for an
isolated worker on private dev. This is in addition to the Census connection
origin; all other script, worker, frame, base, form and font restrictions remain.
The old extractor used page-level JSONP. The new app must not insert Census
scripts into the page.

The official service does not support browser CORS reads. A direct fetch was
tested with the Census Bureau's public example address and blocked. A separate
classic-worker JSONP prototype returned a county only after allowing
https://geocoding.geo.census.gov as a script origin. The prototype had no window
or document. It changed no application files. Final transport and browser
validation must be tied to the final release hash.

The implementation contract is:

1. No lookup request on startup, import, filtering or selection alone.
   Look up with Census opens a count-based confirmation; Cancel sends nothing.
2. After the explicit Look up action, requests run sequentially, one address per
   short-lived worker, with a six-second deadline and cleanup on every outcome.
   Stop lookup aborts the active worker and skips the remaining queue. Results
   already accepted remain available and the batch can be undone.
3. Only the previous street/city/state/ZIP address is supplied to the lookup.
   Resident names/IDs, facilities, contacts, report files and owner-authentication
   headers are not supplied. No relay or Lodestone address-lookup backend is used.
   A conservative guard rejects obvious names/ID labels, communication details
   and incomplete address text rather than extracting or guessing around them.
   Submitted addresses are bounded to 3,000 characters. This guard is not an
   automatic redaction service; the source previous-address field must be right.
   The independent read-only review identified an MRN label and compact phone
   numbers as additional rejection cases; these were added before publication,
   along with formatted Social Security number patterns.
4. The request uses the geographies lookup, Public_AR_Current benchmark,
   Current_Current geography vintage, Counties layer and JSONP callback.
   These are service-current aliases, not a claim that the app independently
   verified a particular new TIGER release or refreshed its HUD crosswalk.
5. The parent accepts only a bounded, validated county result for the same
   requested address. A single eligible county must be in the original ZIP
   candidate set and consistent with the address state. Outside-candidate,
   multiple and absent matches assign nothing. With no eligible ZIP candidates,
   a lookup cannot create an automatic county assignment.
   The transport derives candidates from the embedded ZIP table, not caller
   options. Its twenty-candidate bound exceeds the supplied table's maximum of
   seven candidates per ZIP.
6. Accepted results use Census address match and are address-bound. Assigned
   counties only includes valid Census matches, unambiguous state-consistent
   single-county ZIPs and manual county choices. Automatic assignments require
   no further confirmation and keep their original bases; confirmed remains
   true only for a manual confirmation. ZIP suggestions + assigned also includes
   unresolved candidates. An address change invalidates its prior Census result
   or manual confirmation. Manual confirmation has priority.
7. Request failure leaves the prior record unchanged. No-match status and
   accepted changes remain in memory and participate in Undo.

JSONP executes service-supplied JavaScript in that worker; its remote bytes
cannot be pinned like the embedded PDF runtime. The Census service is therefore
trusted as a code source inside the worker. The application supplies no resident
record object and the worker cannot directly read the page DOM or JavaScript
record memory. A Blob worker still belongs to its creator's origin and has
browser worker capabilities; it is not an operating-system sandbox. This app
does not place resident data in origin storage. A compromised lookup service,
browser, extension or device remains outside the assurances of these checks.
Worker termination and result bounds do not create a strict peak-memory limit.

Census receives the submitted address and ordinary request information such as
IP address/browser details. Its own policies govern service handling and logs.
No claim of legal authority, consent, geocoding certainty or organizational
approval is inferred from a report flag or county result.

## County and export behavior

HUD-USPS Q2 2026 rows, ratios, zero/tiny candidates, unresolved GEOIDs and manual
address-bound confirmation rules remain pinned. The Counties checklist counts
distinct residents under the current county-match mode and state, and combines
selected counties with OR. It does not count contact rows as extra residents.
All split-ZIP candidates remain visible with their original residential shares,
sorted highest first. Only eligible state-consistent source candidates can be
chosen. Unknown or incompatible candidates cannot be assigned by tampering with
the dropdown. Choosing a county confirms it immediately; no checkbox is used.
The row leaves the unresolved list, and Undo restores it. Raw resident, contact
and source fields stay unchanged. Busy, stale or invalid selections and failed
session preflight leave both records and prior Undo unchanged.

Record-review UI/state and the County review filter are removed; the Split ZIPs
list remains the explicit list of county problems to check. There is no record
editor or resident/contact mutation API. Missing or incorrect source addresses
must be corrected in PointClickCare and imported from a newly generated report.
There is no clinical coding or new legal-authority decision.

## Sources checked November 25, 2026

- Census Geocoding Services API: https://geocoding.geo.census.gov/geocoder/Geocoding_Services_API.html
  (CORS/JSONP, current benchmark/vintage aliases, geographies and address inputs).
- Census online privacy policy: https://www.census.gov/about/policies/privacy/privacy-policy.html
  (ordinary request information, including IP address).
- Embedded runtime and original upstream provenance: vendor/integrity.json and
  scripts/build.cjs; the actual PDF.js vendor bytes remain unchanged.
- Prior 1.8.1 development controls and release evidence remain in Git history.
  They do not establish that new 2.0 tests ran; use this release's exact evidence.

## Verification limits

Use fictional residents and public example or made-up addresses only. Check
match-inside-candidates, match-outside, multiple/no-match and failure separately;
prove zero requests before confirmation and inspect the exact address-only
request. Check no-saving/replacement, county selections, export confirmation,
startup refusals, source rebuild, actual private hosted bytes/access, and
resident-free printing. Production public app, website and D1 must remain
unchanged. Test completion is recorded only after those checks actually pass.

## Counties and direct Census lookup, version 2.2.0, November 26, 2026

The user authorized both the private development release and public promotion.
The Counties checklist filters contacts, roster, counts and CSVs; its assigned-only
option distinguishes accepted assignments from unresolved ZIP suggestions. County
choices are metadata in resident table cells, tied to the source previous address.
Census runs only after an explicit lookup-button click. That button exposes the
exact eligible outgoing addresses before the click, without a second dialog. The
isolated address-only worker, conservative input guard, timeout, Stop lookup,
response validation and atomic undo remain. Outside-ZIP matches stay unassigned.
The fictional sample uses the public Kingsbridge Library address for Resident 04.
Tests use fictional records, mocked failures and the requested public building;
no real resident addresses are sent. Exact test and hosted results are recorded
separately in resident-directory-filters-2026-11-26 release evidence.

## County-control explanation, version 2.2.1

This wording-only update explains that a split ZIP covers more than one county
and distinguishes Census lookup from choosing an already-known county manually.
The existing input, worker, assignment, filter, export and access controls are unchanged.
Focused desktop/phone checks and exact source-diff reuse are recorded in the release evidence.

## Facility headers and selectable emails, version 2.3.0

Facility header metadata is separated from the facility text before extraction.
Original reports are inspected locally only; published regression inputs remain
fictional. Email checkboxes choose clipboard addresses, including a synchronized
filtered-list selection. This does not send email or change CSV row or column
choices. Selection stays in the tab and is cleared on an accepted new list or
clear; hidden filtered addresses are excluded from copying. Existing address-only
Census and access boundaries are retained. Exact checks belong in release evidence.

## Private information-page mirror, version2.4.0

The user requested development only. Public2.3.0 app/website/disclosures remain
pinned separately. Instructions, Security and About use the verified active
Falls markup/classes/styles, with Resident Directory facts and embedded notices.
Hash navigation retains loaded records, county/Census metadata, email selections,
filters and Undo. The removed Help/Security/license dialogs add no data workflow.
Security print uses the same sixteen resident-free disclosure rows with a
separate print section, browser-print preparation and afterprint cleanup.
Project declarations use AGPL-3.0-or-later; the full LICENSE and third-party text
remain unchanged. New script bytes require exact CSP hashes; script/network
origins and worker transport restrictions are unchanged. Tests and actual hosted
publication are recorded separately in resident-directory-mirror-falls-2026-11-26.

## Copy all selection, version 2.4.1

Copy all emails selects the eligible unique addresses in the current filtered list
and updates every visible matching checkbox and select-all control before the
clipboard operation. A clipboard fallback preserves the captured address list.
This only changes tab-memory email selection; reports, CSV filters and fields,
county/Census behavior and public/private access stay as before.

## Private2.5.1 fixed exports and in-app licenses

Replaces the column picker/presets with Counties, Contacts and Both export choices.
Each accepted export uses captured filtered rows and fixed column definitions,
with the same CSV escaping/formula-prefix protection and explicit confirmation.
Counties deduplicates residents; Contacts/Both preserve contact rows. No report
fields, Census transport, public access or saved-state boundary changes.
Licenses opens the existing About notices in the same tab; public website/app
updates remain held until the separately requested promotion.

## Public2.5.1 promotion, November27

Promotes the reviewed fixed Counties/Contacts/Both exports and same-tab licenses
route. Two access descriptions use public account-free wording. Local checks
are rerun November27; the county-source check remains November23. No new data
service, record-editing, persistence or messaging behavior is introduced.
