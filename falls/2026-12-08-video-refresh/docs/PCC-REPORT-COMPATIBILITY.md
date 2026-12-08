# PCC report import contract

Falls accepts the full-detail PCC Incident Analysis PDF titled **Incidents By Incident Type**, and the corresponding Incident Analysis Excel export (`.xls` or `.xlsx`). The report settings in the app remain the instructions for producing those inputs. A PCC filename or a matching total does not establish that an arbitrary report layout is supported.

Resident IDs are opaque text. The PDF requires a complete resident-name cell ending in one parenthesized, nonempty identifier of at most 256 characters; ambiguous extra parentheses or a trailing suffix are rejected. Leading zeros, original letter case and punctuation are retained. Spreadsheet imports read displayed cell text, including an explicitly formatted numeric ID such as `000012`. The import cannot recover zeros that were already absent from an export. IDs containing pipes are read using the independently known incident number and timestamp suffix, rather than splitting the identifier at a pipe.

Units, rooms, locations and report unit/floor filters are text, including letters, digits, punctuation and leading zeros. An independent PDF Unit column or an explicit `Room ...` label establishes a unit/room boundary. One legacy combined schema is also supported: a word-only unit label followed by one numeric-leading alphanumeric/hyphen room token, as in `East Wing 0007B`. This fully anchored case retains the exact room token and raw printed value. An unlabelled combined cell such as `A1West 001B` is retained whole in the room fields, with unit unknown. Arbitrary digits do not establish a boundary outside these schemas, and hyphen-adjacent spaces are not removed. PDF extraction still joins layout whitespace between text fragments. Separate Excel Unit and Room columns remain separate. A per-incident Floor table column is currently an unsupported layout and causes rejection; a report's Floor filter is retained as supplied. The app does not infer a resident's floor from a room or unit.

Column positions come from supported header names. Reordering known columns is supported. An unknown PDF table heading is rejected so that its values cannot spill into a neighboring field. Repeated table headers and a record continuing onto another page are supported. Date, Time, User and filter-like text inside a narrative is retained; only text in the report-header region is treated as header furniture. Recognized metadata just above the table heading is not a column; metadata-looking text on the heading baseline remains an unsupported column. The recognized confidentiality/page-count footer and a complete quality-improvement footer in the footer region are ignored. The latter must name the report facility and may carry only the known optional sample watermark. A wrong facility, unrecognized trailing content, a standalone watermark or the same footer text in the body is rejected. A page containing only that footer is accepted. A physical page with no readable text, an unknown text-bearing page, an unclassified extra body, an incomplete record or a missing/unmatched section total rejects the import. Scanned/image-only report pages require a fresh readable export.

Printed section totals must agree with parsed records. Required identifiers, timestamps and incident categories must be valid. A PDF and Excel with a proven identical run and filter scope also reconcile their resident/time/category identities. A failure anywhere in a batch preserves the working file, existing confirmations and selected-file bytes. An explicit zero-total report may establish an empty result; headings alone do not.

Resident grouping uses the exact source ID, including letter case. New resident review and resident worksheet keys use a stable `id-exact:` namespace. Older uppercase review/worksheet keys remain untouched and can be read only when exactly one source ID matches that case-folded alias. If both `abc001` and `ABC001` occur, the old shared history is kept in the file, applied to neither resident, and explained by a persistent notice. New exact reviews do not overwrite that history. No automatic attribution is inferred from a resident's name.

## Regression evidence and limits

`test/pcc-report-compatibility.cjs` runs known-answer PDFs through the embedded PDF.js worker and genuine BIFF8 XLS/XLSX through the real workbook worker and app picker. Independently specified expectations cover complete structured and narrative fields, eight opaque-ID shapes, explicit/ambiguous locations, reordered columns, alphanumeric floor filters, wrapped names, continuations, custom categories, metadata-like narrative, strict footer-only pages, explicit empty reports and ten isolated atomic rejection cases. `test/pcc-resident-identity.cjs` verifies case separation, conservative legacy reads, stable exact storage, visible ambiguity handling, real review save/reopen, and pipe-containing spreadsheet keys.

The existing `sample-data.cjs` test imports both delivered authored reports in both orders and compares all 17 incident fields against the unchanged seed. Eleven neighboring metadata/footer/location cases include six mandatory rejections; all earlier compatibility and identity checks remain.

All new fixtures use authored numbered Test residents, Test User and Lodestone Commons/Test Building 01. No real report, resident row or source-derived fixture is stored. These tests establish the supported synthetic format matrix. Exports from another PCC facility or training database were unavailable, so this is not a claim of cross-facility real-report validation or support for every possible PCC template. Unknown layouts stop with a generic import failure instead of a guessed result.

Run from this project after building:

```powershell
$env:PCC_COMPAT_BROWSER_CHANNEL = 'msedge' # optional; otherwise bundled Chromium
$env:TZ = 'America/New_York'
node test/pcc-report-compatibility.cjs
node test/pcc-resident-identity.cjs
```

`node scripts/test-pcc-compatibility.cjs` runs 17 focused runners on both builds. It sets `FALLS_TEST_SKIP_DESCENDANTS=1` only for that scoped run, retaining every assertion in each requested file while preventing old chained suites from expanding the selection. Item 41–48's descendant wrapper 59–60 is replaced by explicit 83 and 61–68 executions. Descendants 69–74, 75–77, 78, fixes 69–77 and 79 are outside this focused UI run. The default `npm test` chaining is unchanged. The runner writes the explicit scope and per-case logs to `test-results/pcc-compatibility`, or `FALLS_PCC_QA_OUT` when supplied; it is not a full-suite claim.

The existing PDF.js 6.4.299, SheetJS 0.20.3, sample, media, clinical rules and save-file schema remain unchanged.
