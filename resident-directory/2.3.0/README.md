# Jack Directory

A browser-local tool for turning supported PointClickCare Admission Record PDFs
into a resident roster and contact directory, with previous-address counties.
Contact roles and relationships remain as recorded in the report.

Development version 2.3.0 is a private preview at
https://dev.residents.lodestoneclinicalsystems.com. The public live app at
https://residents.lodestoneclinicalsystems.com remains unchanged until a
separately authorized promotion. Development publishing never promotes live.

## A fresh report each time

Choose one or several searchable Admission Record PDFs. An accepted selection
replaces the entire loaded list; several PDFs selected together form one batch.
Repeated resident identities within that batch use the last selected report's
record. A failed or cancelled batch leaves the loaded list unchanged.

The app saves nothing. CSV exports are the only files it creates. There is no
JSON opening or saving, remembered working file, browser record store, merge
dialog, autosave or leave-page warning. County confirmations, Census
results, building naming and Undo last change remain only in the open tab.
Refreshing or closing starts over. Name this building? is asked once per tab;
the banner name never changes facility values in the source records or CSV.

The exact query `?sample=1` opens the embedded fictional Lodestone Commons sample
through the same import path as **Try fictional sample**. Refreshing that link
reloads the original sample. An ordinary URL starts empty.
The sample includes Test, Resident 04 in room 104-B with the fictional previous
address 999 Marble Hill Ave, Bronx, NY 10463. That ZIP has both Bronx and Demo York
County candidates in the bundled crosswalk, so the sample demonstrates the
Split ZIPs dropdown and Undo. The original three sample residents are unchanged.

## Filters and CSV

Contact gaps checks every imported contact for each resident. Blank, dash-only
and N/A placeholders are absent; any other recorded phone or email counts.
Presence does not verify format or reachability. Responsible Party uses only
the explicit report flag and does not establish legal authority.

The Counties checklist shows counties represented under the current state and
County matches setting. Counts use distinct residents. Selected counties use
an OR match. ZIP suggestions + assigned includes unresolved ZIP candidates and
assigned counties. Assigned counties only includes state-consistent single-ZIP
results, accepted Census matches and manual county choices. Automatic results
need no further confirmation; only a Split ZIPs dropdown choice is manually
confirmed. All source candidates remain available, with their actual residential
shares shown highest first.

CSV defaults, header names, presets and fixed on-screen table columns are
preserved. Export CSV asks **Download CSV?**, showing the row count, active
filters and selected preset/columns. Download uses the rows and columns captured
when that window opened. Cancel creates no download. CSV quoting and formula
prefix protection do not alter stored values.

## Previous-address counties and optional Census lookup

The embedded HUD-USPS Q2 2026 crosswalk retains every supplied source row and
ratio, including minority and zero-share candidates. See `docs/COUNTY-DATA.md`.
A ZIP-derived county is not a verified address match. Choose a county in the
Split ZIPs row to confirm it for that resident's previous address, never a
contact, mailing or facility address. Undo last change restores the prior choice.
Imported resident and contact details cannot be changed in the app. Fix a wrong
detail in PointClickCare, run the report again and choose the corrected PDF.

Look up with Census requires a separate explicit confirmation before any
address request. The controller passes only previous-address text to the Census
module. Names and resident IDs are not sent. The Census Bureau also receives
ordinary request details, such as the IP address. Matches outside the ZIP's
candidates and ambiguous/no matches assign nothing; failures leave the record
unchanged. Results stay only in this tab and clear when the previous address
changes. Hosted transport availability is controlled by the Census module;
there is no automatic or import-time lookup.

## Build and check

Node.js 22 or later is recommended. PDF runtime, fonts, artwork and county data
are vendored. Building needs no package installation or network access.

```text
node scripts/build.cjs
node test/parser.test.cjs
node test/address.test.cjs
node test/county.test.cjs
node test/census.test.cjs
node test/contact-workflows.test.cjs
node test/directory-tools.test.cjs
node test/building.test.cjs
node test/security.test.cjs
node test/io-security.test.cjs
node test/security-info.test.cjs
node test/session-security.test.cjs
node test/build-security.test.cjs
```

The three HTML files in `dist/` have identical application bodies. Open
`dist/Resident_Directory_RELEASE.html` in a current browser. The previous
`Admission_Record_Parser_RELEASE.html` name is a compatibility alias. Browser QA
uses Playwright from the surrounding development workspace. The embedded
sample and test fixtures are fictional.

Security & privacy and Print for IT are available through Help and the footer.
Their disclosure source and development check dates are documented separately;
this preview is not an independent clinical/security audit or certification.
CSV files and copied email addresses are unencrypted. Follow your organization's
approved storage and sharing process.

## License

Application source: GNU AGPL version 3; see `LICENSE`. PDF.js 6.5.438 and bundled
components retain their own notices in `vendor/`. Runtime digests are pinned in
`vendor/integrity.json`. PDF.js preferred source:
https://github.com/mozilla/pdf.js/tree/v6.5.438.

Version 2.3.0 moves the Counties checklist to the filter row, county selection
into resident cells, and provides a direct Census lookup button that shows its
outgoing addresses before use. The sample uses a public library address for CR.

Public version 2.3.0 is released at https://residents.lodestoneclinicalsystems.com/.
Development access remains separate and owner-private.

Version 2.3.0 explains unresolved county assignments and labels the resident-cell
control Choose county manually. Lookup, county assignment and export behavior are unchanged.

Version 2.3.0 also reads facility names beside printed-header metadata, keeps
the naming prompt truthful, and lets users copy selected or all filtered emails.
