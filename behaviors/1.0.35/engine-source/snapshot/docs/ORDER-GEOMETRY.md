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

When a complete owned `Order ID` cell is present in a supported full-Summary
PDF, its opaque non-whitespace value is emitted as optional `row.orderId`.
Case, leading zeroes and punctuation are retained without numeric conversion.
An identifier split across drawing commands is joined from the actual source
characters; spaces inserted for display-line reconstruction are not identifier
bytes. Actual internal source whitespace remains invalid for an opaque ID.
Basic exports omit this property. The engine returns separate source rows and
does not choose a status winner or deduplicate orders for an application.

When a validated full-Summary PDF prints `Order Date`, version 0.1.19 emits
optional `row.orderDate` from that owned cell, preserving its printed text.
`revisionDate` remains the distinct Revision Date value. Layouts without the
Order Date column omit the property. CSV Order Listing rows likewise retain a
nonblank printed Order Date under the same optional field. The engine does not
choose medication courses or calculate clinical schedules.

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
The basic profile owns a complete resident identity in every physical row. The
drawing profile with an ID column can use an explicitly printed resident
section for several complete orders, including consecutive validated pages.
It never invents an identity for an orphan section or an incomplete order.

The PDF reader has already applied the page viewport transform. A quarter-turn
page may therefore report `page.rotation === 90` while its positioned text is
upright. The resolver uses those displayed coordinates without rotating again.
Non-upright text, unsupported page transforms, images, malformed geometry and
duplicate source IDs fail closed.

Complete, same-path closed rectangular geometry supplies candidate horizontal
bands. Both filled rectangles and stroked rectangles can provide these edges;
requiring stroked edges would discard valid PDF shading. Full-width shading
edges and the white gaps between them are candidates, not proof of an order by
themselves. Overlapping or absent candidates and ambiguous ownership are errors.
The basic profile retains its strict physical cell bounds. The drawing profile
below can retain an indented Summary command beyond a heading when its complete
source-emission interval proves ownership independently of that heading.

Every nonempty basic-profile candidate band must independently own Resident Name and its
parenthesized opaque resident key, Order Summary, Order Category, Order Status
and Revision Date. A column for Order Date also requires its own nonempty value.
An Order ID cell may be explicitly blank under the same complete source fences;
this omits `row.orderId` and never synthesizes an identifier. A nonempty ID must
be a complete owned opaque token. Optional supply fields may be blank. The first source baselines
of the required cells must agree within two displayed points. This prevents
complementary missing cells in adjacent orders from becoming one apparently
complete order after a boundary disappears. Category and status use the same
declared PCC vocabulary as the unchanged strict text parser.

With an ID column and independent drawing evidence, a complete printed resident
name/key establishes source context. The source region is partitioned uniquely
into complete Order emissions: Summary, optional ID, Category, Status, optional
declared Order Date, Revision Date and optional supply fields. Each scalar cell
retains its own positioned commands, strict column bounds and source ordering.
Every source command on an owned scalar origin track must belong to that cell;
a wrapped ID fragment cannot be left inside Summary to create a shorter ID.
The complete typed values must validate. A nonempty ID cannot silently become
Summary when its own field is ambiguous.

Summary owns the whole drawing commands left after independent Resident and
scalar-cell ownership. No command is split at a word, drug name, status or
category suffix. An explicit Resident name start on the declared origin can
fence a complete source-emission interval through the next such start. This
profile requires its own complete name/key, one uniquely validated scalar core
and optional ID, a Summary-origin command and vertically nonoverlapping source
regions. The complete Resident and scalar cells retain the existing two-point
first-baseline or cell-center alignment; the long Summary need not share that
baseline.

Several complete orders under one printed resident can instead use bounded,
unique physical-band segmentation. Multiple valid cell assignments or source
segmentations fail atomically. A complete physical prefix cannot absorb later
bounded ID/scalar fields to rescue an incomplete order. Its extension requires
independently witnessed Summary-only outdent bands and unchanged non-Summary
source ownership.

A rich Summary can emit whole commands in a different operator order from its
physical reading order. Only after source ownership resolves, an interior
outdent profile can order those commands by physical lines and horizontal
position, with the unchanged two-point line/overlap bound. A same-line overlap
or unresolved ownership fails. Scalar and Resident fields retain their source
ordering; the original input arrays remain unchanged.

The first order owns the printed resident anchor in `source.cells.residentName`.
Later orders have an empty resident ownership cell and an explicit
`source.residentAnchor` containing its original `pageNumber` and `itemIds`.
These context references do not count as duplicate body ownership. A new
printed complete resident anchor resets the context. Cross-page context
requires consecutive valid pages and the same complete header signature.

A Summary-only prefix on a following consecutive page may extend the preceding
complete order when its source position and absence of typed scalar fields
prove that role. A first-page orphan, incomplete scalar prefix or ambiguous
continuation is an error. The original row's Summary source IDs can therefore
include commands on the later page; its `source.pageNumber` remains the page
where the complete order began. No incomplete clinical order is returned.

Each basic-profile body item must belong to exactly one band and one column.
Its retained raw text-item array must visit bands and columns in their physical
order, and each cell's own wrapped items must remain in order. The drawing
profile instead proves each complete source-emission interval and its own cell
ledger, including explicit context references. The resolver never mutates or
repairs the input body array, skips an unknown source item, guesses a row
boundary from a drug/status word or joins separate incomplete cells. Physical
reading order is reconstructed only for the separately owned rich Summary
profile described above. A complete once-only body source ledger is required
before any rows are returned.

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
`User:` fields, when present, remain their own header context. The independently
printed code is exposed as optional `metadata.facilityCode`, while
`metadata.facilityId` remains the left facility number. Neither is substituted
for the other, and the engine does not assert that they are equivalent. No
facility name is hardcoded.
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

`run-order-v16-source-identity.mjs` checks separate number/code metadata, exact
opaque identifiers, source-character wrapping and explicitly blank ID cells.
`run-order-v16-source-cycles.mjs` covers indented Summary commands, multiple
orders under one printed resident, status variants, wrapped IDs, cross-page
resident provenance and Summary continuation. Its counterexamples reject
ambiguous tracks, interleaving, orphans, real ID whitespace, complementary
missing fields and later-page errors without partial rows or metadata.


un-order-v16-reviewed-layout.mjs covers true-origin Resident fragments
interleaved with rich Summary commands, physically ordered outdent text across
shading bands, independent Summary baselines and complete source-name row
fences. It rejects complementary missing cells, incomplete later rows, changed
source ownership and bounded scalar prefixes. Cross-page known answers verify
page order and a separator even when page coordinates coincide.

These tests do not establish support for every PCC export option, arbitrary
continuation layout, scanned report or PDF producer. Unsupported source
ownership is an error, even when the visual table appears understandable. No
original reports or real resident outputs belong in this public source tree.
