# Behavior Management System 1.0.36

Version 1.0.36 checks each alert for its own clearance and progress note. The behavior log shows PRNs on the same shift with their time relative to the entry. A matching shift alone cannot establish why a medication was given. Eligible doses need an earlier effective intervention entry on that shift to clear the timing check. Same-minute, later and unknown times remain visible for review. Printing includes every row matching the selected filters.

A new monitoring report replaces the covered dates only for residents in that report. Omitted residents retain earlier observations and gain no extra days of monitoring. An approved name from a previous report on the same date cannot silently reverse the current saved spelling. Downloading a backup leaves a connected file's existing save state intact. These changes use the existing V2 file format.

Version 1.0.35 highlights an intervention only after at least three tries and more Better outcomes than Worsened outcomes. Among qualifying interventions, the highest Better rate wins. Ties favor more tries. All interventions and their recorded outcomes remain available. If a saved file cannot be opened, the app directs you to the current Behaviors site. The file format and resident matching rules are unchanged.

Version 1.0.34 compares a new first or last name with the current saved name. A previously confirmed spelling on an older report is recognized without rolling back the name. When you select several reports, a later question uses the preceding answers. Cancel discards all pending decisions. Add reports lists each skipped resident ID, the saved name if one exists, and each name on that report. Rejected names are shown only during intake and are not added to the saved file. Existing V2 confirmations still work.

Version 1.0.33 adds “Same resident?” to all four report imports. If the building and resident ID match and one name changed, select only the residents you can verify. Kept-separate or conflicting IDs leave the other residents available to add. Cancel to discard the selection. If one report gives incompatible names for an ID, check the source and add a corrected report. To recover skipped records, add the report again. Rooms and units never establish identity.

The V2 file accepts optional identityMatches for confirmed name pairs scoped to a building and resident ID, nameVariants for compatible resident labels, and coverageGaps for dates skipped by resident. Earlier files can omit these fields. The build adapter in scripts/resident-intake.mjs defers two cross-row PDF name checks in the pinned 0.1.22 report engine to the same resident review used by the other readers. It checks for the expected code before bundling and leaves the vendor files intact.

Lodestone's browser-local review app for PointClickCare Behavior Monitoring and Interventions, Order Listing, PRN Medication Audit, and Alert Audit reports. The public build links to the corresponding Behaviors 1.0.36 source folder. The offline ZIP includes the same source.

GDR scheduling uses entered Started dates and GDR attempted/contraindicated marks. Order Listings establish current medications and resident-scoped gaps, but do not infer GDR starts or attempts. Only the quiet No start date flag is uncounted; other flags on the same row count normally. Only a row whose sole flag is No start date sorts last on the dashboard. An unchanged scheduled order returning after a listing gap keeps its Started date. A changed Order Date or order text establishes a new course; new Started marks on or before that course's missing-drug listing date are rejected. Started opens with a blank date, with admission/start guidance in its hover; GDR attempts and contraindications reject future dates and dates before the applicable start. Printed Order Date remains available for PRN timing. Older V1 files open for viewing without an automatic write. Their first upgraded copy retains the original saved history, closed rows and verification marks. Later ordinary V2 saves retain the existing history-compaction rules.

Extract the offline ZIP and open Lodestone_Behaviors_RELEASE.html directly in Edge. The embedded classic PDF worker supports file:// as well as the hosted app; no local server is required. Each selected report has a 30-second read limit. Cancel or Escape in Add reports stops the read, restores the header state and prevents late results from being imported. If a file cannot finish, try again or use the hosted app.

Install the locked build/test dependencies with `npm ci`, then run `npm run verify`. `npm run dev` serves the built app at http://127.0.0.1:8763. `?sample=1` uses authored numbered fictional residents at Lodestone Commons. No report collection or original clinical report is included.

The build produces a self-contained `dist/index.html`, an offline HTML ZIP, and `dist/server/index.js` for Worker hosting with exact script hashes and security headers. The HTML uses embedded fonts and libraries, creates its PDF worker from embedded source, and does not upload report content. File references and preferences can remain in the browser; building records use the chosen JSON file or the current tab's memory.

The report-engine 0.1.22 runtime is pinned in `vendor/report-engine`. Its complete matching engine-only preferred source, PDF reader, public synthetic tests and reproduction tooling are in `engine-source/snapshot/`. The app's `engine-source/PREFERRED-SOURCE-MANIFEST.json` remains outside that exact snapshot and records its provenance and integrity. The matching engine-only source and immutable report-engine-v0.1.22 tag are public at https://github.com/andinyx42069/lodestone-report-engine/tree/report-engine-v0.1.22. The app vendors the reviewed runtime directly; registry installation is not required.

PDF reader 0.1.1 supplies independent text drawing runs for Order Listing PDFs whose adjacent columns are combined by ordinary text extraction. PDF.js remains 6.5.438.

PRN PDFs use the shared engine's complete-document geometry resolver. Printed building identity, report interval and table structure must agree across every page. Every administration needs a complete source-owned Schedule and Effective Start. The engine contracts in `engine-source/snapshot/docs/PRN-GEOMETRY.md` describe the validated layout profiles; incomplete or ambiguous ownership rejects the entire document. Staff, full schedules, follow-up narrative, the exact recognized intermediate Status and terminal Medication detail columns are excluded from the app's canonical PRN records; those details cannot supply missing order fields or change a resident, medication, date or outcome. A truly blank Facility # slot is permitted only alongside complete explicit PCC header identity and coverage; it never supplies a missing building identifier.

Order Listing PDFs must include Order Summary. A report containing only order IDs and dates cannot supply medication names, doses or schedules; Add reports explains which column to include instead of treating that valid report as the wrong report family. Supported PCC column reports use the shared engine's complete-document geometry resolver and printed building/run-date metadata. A recognized but incomplete column report rejects the entire import. The existing labelled text/PDF, CSV and spreadsheet paths remain available only under their existing contracts; a failed recognized column report never retries through the text parser.

Printed order statuses and optional explicit PCC order IDs remain distinct. When a current snapshot has contradictory statuses without enough identity to distinguish the orders, the app preserves those rows and pauses their medication flags. Exact printed Facility Code and Number values stay in separate namespaces; an explicit matching header can bridge them while preserving an existing building-file ID.

PDF.js 6.5.438 is the only PDF.js version in the delivered app. SheetJS CE 0.20.3 reads Order Listing spreadsheets. Original dependency bytes are checked by `vendor/integrity.json`; engine source/runtime bytes are checked by `vendor/engine-integrity.json`. Upstream source references and licenses are listed in `DEPENDENCY-SOURCES.json` and the app's Licenses page. A Node-only PDF.js test dependency does not add another runtime to the HTML.

See `docs/BEHAVIORS-FILE.md` for the interoperable building-file contract, `docs/TEST-MATRIX.md` for rule coverage, and `docs/MODEL-DECISIONS.md` for the deliberately conservative handling of missing reports and observed order history. Section E output supports chart review; it is not completed MDS coding or a complete CMS quality-measure calculation.

The five upstream external-report corpus runners remain separate private checks with their assertions preserved. Synthetic verification and authored PDF tests do not establish that those private checks passed; their status is recorded separately in release evidence.

Application code: AGPL-3.0-or-later. Bundled dependency notices retain their own terms. No separate upstream license declaration has been invented for the project owner's report engine.

Engine 0.1.13 and its immutable `report-engine-v0.1.13` tag remain preserved; its registry package is unpublished. Engines 0.1.14 and 0.1.15 remain preserved. Engine 0.1.16 remains preserved. Engine 0.1.17 remains preserved. Engine 0.1.20 source and its immutable report-engine-v0.1.20 tag are published in the engine-only repository. Registry publication is tracked separately in release records.

The 1.0.18 audit fixes also keep resident names, rooms and units from the latest dated source, replace all Behavior entries inside a whole-building rerun's dates, and show first-year, yearly and overdue GDR examples in the sample. Psychotropic links open the matching resident medication row with keyboard focus. Started author hovers follow Show staff names, and the Instructions table is keyboard focusable.

The approved 1.0.19 dashboard flow opens Started directly from No start date with a blank date. A successful save keeps the current row order and focuses the next No start date control using the normal 3px ink outline. Cancel and rejected saves keep the existing behavior. The temporary entry order resets when leaving the dashboard.

The final 1.0.20 correction also preserves resident-history caller focus after ordinary GDR saves while keeping direct dashboard saves in the dashboard flow. The intermediate 1.0.19 candidate was superseded before final acceptance.

Version 1.0.21 gives the resident button a temporary 3px ink focus outline after the final dashboard Started save, including mouse saves. The temporary marker clears on blur. Engine 0.1.20 is unchanged.

Version 1.0.22 contains the three approved audit fixes for phone table scrolling, resident-button focus, and first-year GDR overdue status. Engine 0.1.20 is unchanged.

Version 1.0.23 keeps GDR overdue from the first overdue day and counts first-year contraindications as individual marks. Worsened results use the existing ink or muted outcome colors. Engine 0.1.20 is unchanged.

Version 1.0.24 matches the title-panel background to the existing Falls green. Engine 0.1.20 and application behavior are unchanged.

Version 1.0.25 separates review progress from completion, clarifies comparison tooltips and RAI links, and exposes manual GDR course dates. Engine 0.1.20 is unchanged.

Version 1.0.26 uses five dashboard summary tiles with comparison arrows and a shared-period Behaviors by table. Engine 0.1.20 is unchanged.

Version 1.0.27 implements the approved resident review, psychotropic grouping, sleep-PRN, weekly PRN, practice-report and presentation updates. Engine 0.1.21 fixes the proven source-owned alphanumeric Behavior header and location identifier limitation.

Version 1.0.28 adds source-owned Alert Audit follow-up by resident and exact charting minute, per-role notes/gaps, a No follow-up filter and a black-ink print view. File V2 migration opens old files with empty alerts without an automatic write. New saves use V2. The fourth authored demo workbook matches the existing report residents and times; unseen descriptions default to Nursing, while Try sample has an explicit Social work choice for its authored social-work description. No PCC alert setup or note-writing instructions are provided.

Version 1.0.29 protects an older saved file before the first upgraded save. It keeps the original intact, validates a separate upgraded copy, verifies the write and original bytes, and adopts the copy only after successful verification. Download-only browsers require reopening the actual upgraded copy before editing. The V2 data format and all existing clinical calculations stay unchanged. Its follow-up revision defaults descriptions containing "social work" to Social work unless Settings has a saved choice, floats follow-up hovers outside the scrolling table without changing row height, keeps desktop follow-up lines together, applies Show staff names to follow-up hovers and print, includes Alerts in report status, and starts authored sample alert coverage on November 8. See docs/FOLLOW-UP-FIXES-129.md.

Version 1.0.30 treats an Alert Audit report without Behavior Monitoring task rows as no behavior alerts: it adds neither alerts nor coverage and preserves previously saved alert data. The intake result and Instructions report name share the approved PCC setup guidance and email link. Reports containing behavior alerts retain their existing follow-up behavior. Engine 0.1.22 and the V2 building-file format remain unchanged.

Version 1.0.31 closes Add reports when the selected Alert Audit files have no behavior alerts. The file and coverage stay unchanged. Adding a Behaviors report in the same batch still imports it normally.

Version 1.0.32 shows View only for older files. Hover over or focus Older file for upgrade guidance. In browsers that download the upgraded copy, Copy downloaded shows the file name until you reopen the copy. File protection and verification are unchanged.
