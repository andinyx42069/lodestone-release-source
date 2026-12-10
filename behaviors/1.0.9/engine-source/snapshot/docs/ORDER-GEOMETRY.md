# Positioned PCC Order Listing reports

`resolveOrderListingGeometry(document)` accepts a positioned PDF document. The
additive reader API `extractOrderListingPdfGeometry` retains the ordinary text
geometry and attaches independent PDF drawing-source evidence. The existing
`extractBehaviorPdfGeometry` and text APIs keep their original output. The
resolver itself does not read files, access a network, persist records or
replace the existing text/CSV Orders APIs. It is exported from both engine
entry points.

The result has a `status` of `parsed`, `error` or `not-applicable`, neutral
`metadata`, canonical Orders `rows`, fixed-code `diagnostics` and physical-page
`pages`. Each accepted row adds `source.pageNumber` and `source.cells`, an exact
ledger of its own source text IDs. Medication fields use the existing
`parseMedicationDetails` implementation. No new medication or clinical rules
are introduced.

## Recognition and atomic results

The printed title `Order Listing Report` establishes applicability. An unrelated
document returns `not-applicable`; a recognized but incomplete, unsupported or
inconsistent document returns `error`. On every error the public metadata is an
empty object and the public rows are empty, including when an earlier physical
page was valid. A caller may try its legacy PDF intake only for
`not-applicable`. A recognized error must not silently try a less strict parser.

The standard ID/date-only variant is recognizable but has no `Order Summary`
column. It returns `orders-geometry.order-summary-required`. An order ID is not
a medication description, and the resolver does not manufacture one.

Diagnostics contain fixed codes, severity and physical page number. They do not
contain source cell contents, facility identifiers, report filenames or paths.
Successful rows and metadata contain the source data intentionally requested by
the caller and must remain subject to that caller's local data handling rules.

## Supported table contract

Headings are resolved from their actual positioned text, including the bounded
two-line heading stack. Supported full column sequences are:

- Resident Name, Order Summary, Order Category, Order Status, Revision Date,
  Supply Last Order Date, Supply Reorder.
- Resident Name, Order Summary, Order ID, Order Category, Order Status,
  Revision Date, Supply Last Order Date, Supply Reorder.
- Resident Name, Order Summary, Order ID, Order Category, Order Status,
  Order Date, Revision Date, Supply Reorder.

Recognizing a column sequence does not establish that every report using that
sequence has a supported body. The entire document must satisfy the rules below.
In particular, a continued row without its own complete identity and typed
fields is rejected. There is no carry between rows or pages.

The PDF reader has already applied the page viewport transform. A quarter-turn
page may therefore report `page.rotation === 90` while its positioned text is
upright. The resolver uses those displayed coordinates without rotating again.
Non-upright text, unsupported page transforms, images, malformed geometry and
duplicate source IDs fail closed.

Complete, same-path closed rectangular geometry supplies candidate horizontal
bands. Both filled rectangles and stroked rectangles can provide these edges;
requiring stroked edges would discard valid PDF shading. Full-width shading
edges and the white gaps between them are candidates, not proof of an order by
themselves. Overlapping or absent candidates, ambiguous ownership and source
text crossing the accepted cell bounds are errors.

Every nonempty candidate band must independently own Resident Name and its
parenthesized opaque resident key, Order Summary, Order Category, Order Status
and Revision Date. A column for Order ID or Order Date also requires its own
nonempty value. Optional supply fields may be blank. The first source baselines
of the required cells must agree within two displayed points. This prevents
complementary missing cells in adjacent orders from becoming one apparently
complete order after a boundary disappears. Category and status use the same
declared PCC vocabulary as the unchanged strict text parser.

Each body item must belong to exactly one band and one column. The retained raw
text-item array must visit bands and columns in their physical order, and each
cell's own wrapped items must remain in order. The resolver never sorts or
repairs that body array, skips an unknown source item, guesses a row boundary
from a drug/status word or joins separate incomplete cells. A complete once-only
body source ledger is required before any rows are returned.

PDF.js can combine adjacent cells into a single ordinary text-content item.
Orders-specific drawing evidence preserves independent positioned source text
commands rather than splitting a string at a category or medication word. The
default title, header and footer geometry remains authoritative. When drawing
evidence is attached, its complete ordered character sequence must match the
retained page text after whitespace removal, and the bounded body must also
match independently. The resolver then owns the drawing body's source IDs.
An unsupported or incomplete attached extraction fails atomically; it never
authorizes a wider text-item boundary or a fallback after recognition.

## Header, filters and dates

The header owns the explicit left `Facility #:`, `Date:` and `Time:` fields and
the centered printed facility name. The independent right `Facility Code:` and
`User:` fields, when present, remain their own internal header context; a code is
never substituted for the left facility number. No facility name is hardcoded.
The separate nonempty `Time:` value is opaque printed display context, compared
across pages without interpreting or emitting a clinical time.

`Date:` is the only snapshot date. Its entire source value must be a supported
numeric, ISO or named-month date with an optional valid clock. The unchanged
neutral metadata parser supplies strict calendar validation. A valid date prefix
followed by another date or unexplained words is rejected. Rows' revision dates
and the report's filter range never become a snapshot or clinical start date.

The complete Resident, Unit, Floor, Status, Order Status and Order Date Range
filters must be source-owned. The range can be inline, or its exact colon-only
label can be followed immediately in the retained raw array by its complete
numeric interval in the bounded left header slot. The resolver does not search
past another source item. These opaque normalized filters, facility context,
printed date/time and columns must agree on every physical page. The printed
`Page N of N` footer must match the actual page index and total.

## Authored verification and limits

`run-order-v15-geometry.mjs` exercises known canonical answers, wrapped cells,
opaque case-sensitive keys, multiple pages, all supported complete column
sequences and atomic rejection of missing, reordered, interleaved, borrowed or
conflicting source cells. Removed-boundary borrowing mutants cover both
directions at normal and compact spacing.

`run-order-v15-pdf.mjs` writes authored Test PDFs in memory, including genuine
raw portrait media boxes with `/Rotate 90`, and reads them with the unchanged
PDF reader. It checks independent canonical answers, source ledgers, filled
shading, metadata, pagination and recognized atomic errors. The fixture module
contains only authored numbered Test records and synthetic facility context.

These tests do not establish support for every PCC export option, arbitrary
continuation layout, scanned report or PDF producer. Unsupported source
ownership is an error, even when the visual table appears understandable. No
original reports or real resident outputs belong in this public source tree.
