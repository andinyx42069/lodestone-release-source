# Behavior Management System 1.0.16

Lodestone's browser-local review app for PointClickCare Behavior Monitoring and Interventions, Order Listing, and PRN Medication Audit reports. Its public build links to the corresponding Behaviors 1.0.16 source folder; matching source is also included in the offline ZIP.

GDR scheduling uses entered Started dates and GDR attempted/contraindicated marks. Order Listings establish current medications and resident-scoped gaps, but do not infer GDR starts or attempts. Printed Order Date remains available for PRN timing. Older files open without an automatic write; legacy history coverage and closed history are removed on the next save while existing verification marks remain.

Extract the offline ZIP and open Lodestone_Behaviors_RELEASE.html directly in Edge. The embedded classic PDF worker supports file:// as well as the hosted app; no local server is required. Each selected report has a 30-second read limit. Cancel or Escape in Add reports stops the read, restores the header state and prevents late results from being imported. If a file cannot finish, try again or use the hosted app.

Install the locked build/test dependencies with `npm ci`, then run `npm run verify`. `npm run dev` serves the built app at http://127.0.0.1:8763. `?sample=1` uses authored numbered fictional residents at Lodestone Commons. No report collection or original clinical report is included.

The build produces a self-contained `dist/index.html`, an offline HTML ZIP, and `dist/server/index.js` for Worker hosting with exact script hashes and security headers. The HTML uses embedded fonts and libraries, creates its PDF worker from embedded source, and does not upload report content. File references and preferences can remain in the browser; building records use the chosen JSON file or the current tab's memory.

The report-engine 0.1.20 runtime is pinned in `vendor/report-engine`. Its complete matching engine-only preferred source, PDF reader, public synthetic tests and reproduction tooling are in `engine-source/snapshot/`. The app's `engine-source/PREFERRED-SOURCE-MANIFEST.json` remains outside that exact snapshot and records its provenance and integrity. The matching engine-only source and immutable report-engine-v0.1.20 tag are public at https://github.com/andinyx42069/lodestone-report-engine/tree/report-engine-v0.1.20. The app vendors the reviewed runtime directly; registry installation is not required.

PDF reader 0.1.1 supplies independent text drawing runs for Order Listing PDFs whose adjacent columns are combined by ordinary text extraction. PDF.js remains 6.5.438.

PRN PDFs use the shared engine's complete-document geometry resolver. Printed building identity, report interval and table structure must agree across every page. Every administration needs a complete source-owned Schedule and Effective Start. The engine contracts in `engine-source/snapshot/docs/PRN-GEOMETRY.md` describe the validated layout profiles; incomplete or ambiguous ownership rejects the entire document. Staff, full schedules, follow-up narrative, the exact recognized intermediate Status and terminal Medication detail columns are excluded from the app's canonical PRN records; those details cannot supply missing order fields or change a resident, medication, date or outcome. A truly blank Facility # slot is permitted only alongside complete explicit PCC header identity and coverage; it never supplies a missing building identifier.

Order Listing PDFs must include Order Summary. A report containing only order IDs and dates cannot supply medication names, doses or schedules; Add reports explains which column to include instead of treating that valid report as the wrong report family. Supported PCC column reports use the shared engine's complete-document geometry resolver and printed building/run-date metadata. A recognized but incomplete column report rejects the entire import. The existing labelled text/PDF, CSV and spreadsheet paths remain available only under their existing contracts; a failed recognized column report never retries through the text parser.

Printed order statuses and optional explicit PCC order IDs remain distinct. When a current snapshot has contradictory statuses without enough identity to distinguish the orders, the app preserves those rows and pauses their medication flags. Exact printed Facility Code and Number values stay in separate namespaces; an explicit matching header can bridge them while preserving an existing building-file ID.

PDF.js 6.5.438 is the only PDF.js version in the delivered app. SheetJS CE 0.20.3 reads Order Listing spreadsheets. Original dependency bytes are checked by `vendor/integrity.json`; engine source/runtime bytes are checked by `vendor/engine-integrity.json`. Upstream source references and licenses are listed in `DEPENDENCY-SOURCES.json` and the app's Licenses page. A Node-only PDF.js test dependency does not add another runtime to the HTML.

See `docs/BEHAVIORS-FILE.md` for the interoperable building-file contract, `docs/TEST-MATRIX.md` for rule coverage, and `docs/MODEL-DECISIONS.md` for the deliberately conservative handling of missing reports and observed order history. Section E output supports chart review; it is not completed MDS coding or a complete CMS quality-measure calculation.

The five upstream external-report corpus runners remain separate private checks with their assertions preserved. Synthetic verification and authored PDF tests do not establish that those private checks passed; their status is recorded separately in release evidence.

Application code: AGPL-3.0-or-later. Bundled dependency notices retain their own terms. No separate upstream license declaration has been invented for the project owner's report engine.

Engine 0.1.13 and its immutable `report-engine-v0.1.13` tag remain preserved; its registry package is unpublished. Engines 0.1.14 and 0.1.15 remain preserved. Engine 0.1.16 remains preserved. Engine 0.1.17 remains preserved. Engine 0.1.20 source and its immutable report-engine-v0.1.20 tag are published in the engine-only repository. Registry publication is tracked separately in release records.
