# Content recognition and source selection metadata in 0.1.20

`classifyReportContent(text)` returns `behaviors`, `orders`, `prn` or `null`.
It uses the existing three content recognizers without passing filename hints.
It does not read filenames, files, networks or browser state. Recognition does
not establish completeness: callers still run the strict report normalizer.
Legacy recognizers and their optional filename APIs remain unchanged.

`prepareBehaviorGeometryDocument(document)` retains its existing handling of
the two complete trailing parameter-page schemas. If the validated final page
has the matching title, user, facility, separator and physical-page footer,
then source text below `Filters` beyond the Date Range fields adds optional
`diagnostics` with code `behavior-document.filtered-report`, severity `error`
and the physical page number. The original document is returned unchanged and
that page is not stripped. Diagnostics contain no filter values or identities.
An invalid date alone remains a layout/range failure. Unvalidated or unrelated
pages do not establish the specific filter diagnosis.

For Orders, `parseReportMetadata(text, {family:'orders'})` recognizes an explicit
labelled `Order Status` selection. A selection of `All`, or a recognized list
that includes `Discontinued` or `Completed`, adds `orderHistoryIncluded:true`
and `orderActiveIncluded:true|false`. The latter is true only for `All` or a
selection explicitly including `Active`. Commas, semicolons, slashes and `and`
separate recognized status names. Conflicting or unknown selections add no
history-intent metadata. The strict geometry resolver adds the same properties
only from its own validated header filter and checks agreement across pages.

Ordinary Active-only reports retain their previous metadata shape. An old
Active Order Date does not establish history coverage. Struck out alone does
not establish closed-history intent. Canonical source rows, including closed
and Struck out rows, remain distinct source facts; the caller decides which
ones to use or ignore. An export excluding Active must not advance a caller's
current snapshot or establish medication gaps. Two-year application coverage
and GDR scheduling are caller conventions, not engine calculations.

A missing Order Date column stays supported, with the optional field absent.
The engine does not turn that into an error. A recognized ID-only Order Listing
still rejects atomically with `orders-geometry.order-summary-required` because
it has no Order Summary. PDF reader 0.1.1 and PDF.js 6.5.438 remain unchanged.

`test/synthetic-intake-v20.mjs` contains authored numbered Test source layouts.
`test/run-intake-v20.mjs` covers all three content classifications, unrelated
content, validated filtered Behavior pages, malformed page boundaries, ordinary
and history status selections, closed-only intent, old Active dates, missing
Order Date and missing Summary. Actual authored Behavior and Orders PDFs pass
through the unchanged reader before the new contracts are checked.
