# Behavior Management System 1.0.8

Lodestone's browser-local review app for PointClickCare Behavior Monitoring and Interventions, Order Listing, and PRN Medication Audit reports. Its public build points to the corresponding release folder through View source; matching source is also included in the offline ZIP.

Extract the offline ZIP and open Lodestone_Behaviors_RELEASE.html directly in Edge. The embedded classic PDF worker supports file:// as well as the hosted app; no local server is required. Each selected report has a 30-second read limit. Cancel or Escape in Add reports stops the read, restores the header state and prevents late results from being imported. If a file cannot finish, try again or use the hosted app.

Install the locked build/test dependencies with `npm ci`, then run `npm run verify`. `npm run dev` serves the built app at http://127.0.0.1:8763. `?sample=1` uses authored numbered fictional residents at Lodestone Commons. No report collection or original clinical report is included.

The build produces a self-contained `dist/index.html`, an offline HTML ZIP, and `dist/server/index.js` for Worker hosting with exact script hashes and security headers. The HTML uses embedded fonts and libraries, creates its PDF worker from embedded source, and does not upload report content. File references and preferences can remain in the browser; building records use the chosen JSON file or the current tab's memory.

The report-engine 0.1.14 runtime is pinned in `vendor/report-engine`. Its complete matching engine-only preferred source, PDF reader, public synthetic tests and reproduction tooling are in `engine-source/snapshot/`. The app's `engine-source/PREFERRED-SOURCE-MANIFEST.json` remains outside that exact snapshot and records its provenance and integrity. The matching engine-only source and immutable tag are public at https://github.com/andinyx42069/lodestone-report-engine/tree/report-engine-v0.1.14. The app imports the pinned runtime directly; registry installation is not required.

PRN PDFs use the shared engine's complete-document geometry resolver. Printed building identity, report interval and table structure must agree across every page. Horizontal reports must preserve complete Schedule cells as contiguous PDF text-item runs, with their own administration cells before the next Schedule cell. Incomplete, reordered or interleaved cells reject the entire document. The complete printed Schedule and Effective Start establish medication identity. Staff, full schedules, follow-up narrative, the exact recognized intermediate Status and terminal Medication detail columns are excluded from the app's canonical PRN records; those details cannot supply missing order fields or change a resident, medication, date or outcome. A truly blank Facility # slot is permitted only alongside complete explicit PCC header identity and coverage; it never supplies a missing building identifier.

PDF.js 6.5.438 is the only PDF.js version in the delivered app. SheetJS CE 0.20.3 reads Order Listing spreadsheets. Original dependency bytes are checked by `vendor/integrity.json`; engine source/runtime bytes are checked by `vendor/engine-integrity.json`. Upstream source references and licenses are listed in `DEPENDENCY-SOURCES.json` and the app's Licenses page. A Node-only PDF.js test dependency does not add another runtime to the HTML.

See `docs/BEHAVIORS-FILE.md` for the interoperable building-file contract, `docs/TEST-MATRIX.md` for rule coverage, and `docs/MODEL-DECISIONS.md` for the deliberately conservative handling of missing reports and observed order history. Section E output supports chart review; it is not completed MDS coding or a complete CMS quality-measure calculation.

The five upstream external-report corpus runners remain separate private checks with their assertions preserved. Synthetic verification and authored PDF tests do not establish that those private checks passed; their status is recorded separately in release evidence.

Application code: AGPL-3.0-or-later. Bundled dependency notices retain their own terms. No separate upstream license declaration has been invented for the project owner's report engine.

Engine 0.1.13 and its immutable `report-engine-v0.1.13` tag remain preserved. Engine 0.1.14 source and its immutable `report-engine-v0.1.14` tag are published in the engine-only repository. This app vendors the reviewed runtime directly; registry installation is not required. Registry publication is recorded separately in release evidence.
