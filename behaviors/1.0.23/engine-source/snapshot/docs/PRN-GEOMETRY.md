# PRN document resolution

`resolvePrnGeometry(document)` accepts the positioned document returned by the
existing PDF reader's `extractBehaviorPdfGeometry`. The reader extracts generic
PDF geometry; its historical name does not restrict its input to one report.
No second PDF read is needed.

The result contains `status`, `metadata`, `report`, `diagnostics` and per-page
diagnostics. Callers must require `status === 'parsed'` before using it. A
rejected document exposes empty metadata and no canonical records. Diagnostic
codes contain no report text, person names, staff names, filenames or dates.

The resolver recognizes complete PRN tables whose required headings establish
the resident, schedule, administration-date, administered-by and follow-up
columns. The printed facility and explicit report interval belong to the header,
not to administration rows. The PCC header's inline Facility Code and User
context must be complete and consistent across the physical document. Unknown,
partial, foreign or conflicting pages reject the complete document.
Printed `Facility Code` is emitted as `metadata.facilityCode`; a separately
printed `Facility #`, `ID` or `Number` is `metadata.facilityId`. These fields
remain independent and both bind the page identity. A Code cannot fill a blank
Number slot or conceal a conflicting Number, or vice versa.

The known PCC template may print one standalone, truly empty `Facility #:`
slot. It is accepted only beside the complete printed Code/User/facility/report
interval context, with no adjacent identifier value or unclassified header
value. Its presence must agree across pages. The blank number stays absent;
unrelated visual-row text never fills it. Empty ID/Number labels, duplicate
slots, shifted values, malformed or conflicting nonempty identities still
reject. Fully labelled raw identity items remain authoritative when unrelated
metadata shares their visual row.

A complete raw report-interval item also remains authoritative when unrelated
metadata shares its visual baseline. Conflicting intervals, invalid calendar
dates and endpoint times reject; date-only coverage is never obtained by
discarding a printed time. A printed Page field may span bounded, adjacent
same-baseline fragments, but its explicit index and optional total must match
the physical document. Missing fragments and duplicate or stray values reject.
Generated `Time:` header detail accepts a validated clock and bounded opaque
alphabetic display suffix. That display detail never changes coverage,
administration timestamps or any canonical field.

In the original, unfenced PCC profile, a printed resident anchor establishes a
section until the next anchor. The
printed name and parenthesized opaque key may occupy consecutive, closely
aligned resident-column lines; both lines are accounted for and the name's
baseline starts the section. Orphan, reversed, competing or misaligned pieces
reject rather than borrowing identity from another row or page. The
section can continue across consecutive physical pages only when their complete
identity, interval and fixed column geometry agree. Each order requires a
complete printed Schedule and Effective Start group; that group may contain
multiple dated administrations. Partial orders and orphan administrations
reject the document. An order is never borrowed from another page or resident.
The fixed `Effective Start Date:` label can wrap across at most three
consecutive Schedule-column lines, with each baseline gap at most 24 points
and left alignment within four points. Its nonempty value must begin on the
final label line; an empty label cannot consume a later state or order. Every
label fragment is accounted for and excluded from the medication Schedule.
The first known label fragment can begin at a word boundary after Schedule
instructions, including immediately after punctuation. The entire preceding
Schedule prefix is retained under the existing whitespace rules. An empty or
unsupported inline label cannot disappear into a later order. The complete
field, measured at its last original source-item baseline, must finish before
the group's second administration band. A later medication's field cannot
retroactively give an earlier administration its order identity.
The first administration and the first retained Schedule line must also share
the same visual baseline within three points in either direction. This binds
even a lone administration to its own printed Schedule block; disconnected or
compact earlier orphan Schedule text cannot acquire a later medication's
identity when its own field and administration are absent. Long descriptions,
wrapped labels and later doses remain valid when their first band is bound.

That unfenced profile additionally requires the PDF reader's unchanged item-array
serialization. A complete Schedule and its entire own field must occupy one
exact maximal contiguous Schedule-column run. Its Date/Author and any printed
follow-up/ancillary cells must finish before Schedule returns for the next
order. Supported transitions are the declared column-major cell sequence or
repeated Date/Author administration rows; missing follow-up remains supported.
Physical order, every source-item ID and every cell's geometric ownership must
agree. Interleaved, reordered, resumed, partial or unowned runs reject the whole
document before canonical projection. Sorting coordinates may reconstruct
printed words; it never repairs or invents cell boundaries. This structural
contract uses no drug dictionary, Status vocabulary, font inference or borrowed
field. The separately declared labelled vertical legacy layout is unchanged.

The additional **end-serialized fenced profile** uses source paths already
returned by the unchanged PDF reader. Closed, non-stroked full-table rectangle
edges define candidate filled and intervening gap bands. Shading alone does
not establish an order: every nonempty band must contain exactly one complete
explicit Resident and its own typed administration and nonempty Author cells.
Every retained body item must belong to exactly one band, including source
detail and every printed follow-up. Paths and source IDs must be valid and
unique; overlapping candidate rectangles, unowned edge items and incomplete
resident or administration cells cannot use this profile.

Within a consecutive sequence of exactly the same printed Resident name and
opaque key, each complete Schedule cell **ends** its administration group.
The group starts after the preceding complete cell, or at that Resident
sequence's first band. Earlier group bands must have entirely empty Schedule
cells. The final band must contain one complete Schedule and one whole typed
EffectiveStart field. A shared end cell must equal an exact maximal retained
Schedule-column source run. Nonempty partial Schedule cells, duplicate fields,
source-run fragments, a changed Resident, or trailing doses without their own
ending complete cell reject atomically. A previously ended order never fills
a later empty group. Several different orders for the same Resident are valid
when each has its own complete ending source cell.

A complete independently fenced Schedule cell may print ordinary instructions
below its one EffectiveStart field. All such Schedule text is retained in its
original display order and participates in medication reference generation;
the typed field remains separate opaque identity material. Ancillary columns
never supply a missing field or choose between orders. This profile does not
require the old first-dose/Schedule baseline alignment or assume that a
field's physical baseline precedes every dose: the explicit end-serialized
source grammar supplies ownership. The old unfenced guards remain unchanged.

This is a supported report serialization contract, not a claim that the PDF
contains a tagged or drawn merged-cell span. A wholly erased Schedule cell
can be observationally indistinguishable from empty Schedule rows belonging
to the next complete end cell for the same Resident. The resolver cannot
detect every such corruption or prove that absent source records once existed.
It rejects observable partial, orphan, foreign and unowned source material;
it does not invent absent fields or claim universal corruption detection.

Despite its historical name, this field's **entire printed value is opaque
order-identity material**, exactly as in the existing `parsePrn` contract. After
the same whitespace collapse, all case, punctuation and prefixes remain in
the input hashed into `medRef`. The resolver does not extract or validate a
clinical start date from it, strip a prefix, convert a time or calculate GDR.
The scalar is bounded to 512 characters; empty, nested duplicate-field and
control-character values reject. Administration timestamps and report coverage
retain their strict calendar/clock validation. Synthetic legacy-parity tests
cover decorated, date-like, status-like and drug-like identity values without
allowing them to change any other canonical field.

The optional exact `Medication` heading is a terminal column after Follow-up
Status. Its bounded body cells are recognized noncanonical source detail.
Their text is accounted for but cannot supply or change resident identity,
medication name/class/reference, status, dates or coverage. Complete Schedule
text remains authoritative for medication projection. Source detail containing
header-like or control-like text is never interpreted as a header or clinical
field. Unknown, reordered or ambiguous extra headings reject the document.

The optional exact `Status` heading sits between Schedule and Administered Date.
Its bounded source text has the same noncanonical treatment. It cannot supply
order-state or follow-up semantics; only the separate Follow-up Status column
supplies canonical follow-up. Both ancillary columns are accounted for without
copying their content into canonical records. PDF text fragments retain printed
word boundaries and adjacent fragments can reconstruct a split word.

The confirmed seven-column template can also have a paired secondary heading:
exact `Class` beneath terminal Medication, and an opaque parenthesized
two-word/equal-sign/unsigned-integer descriptor beneath Administered Date.
Recognition requires the complete descriptor inside the Date band, centered
under that heading, within 24 points below the main headings, and on the same
baseline as Class. Each alphabetic word is bounded to 24 letters and the
integer to nine decimal digits. A standalone bounded Date descriptor is also
supported without a Class caption or terminal Medication heading. When Class
is present its matching Date descriptor is required. All original caption IDs are accounted for;
every other item in the extended heading band rejects, including body fields
on a resident-continuation page. The exact normalized descriptor and its
presence bind the internal cross-page signature. Its words and integer have
no inferred clock, timezone, date, identity or count meaning and are absent
from public metadata, diagnostics and canonical records. The independent
synthetic caption uses invented Test words and a value, not copied report text.

A separately validated labelled vertical layout preserves the canonical output
of previously accepted complete synthetic fixtures. The existing `parsePrn`
text API and `parseReportMetadata` labelled-field API remain available with
their existing contracts. The new document resolver does not loosen them.
The declared legacy sequence has exactly one staff line before its first
printed follow-up status; only narrative after that status is noncanonical.
Every administration occurrence must belong to exactly one complete order,
including occurrences near resident and order boundaries.

Resident source keys remain opaque strings, including leading zeros and case.
Only printed medication details and follow-up status enter the existing shared
canonical projection. Full schedules and staff text are not copied into the
observations. Missing follow-up is `Unknown` with source `absent`; an unknown
printed status rejects the document. Coverage is never inferred from row dates,
order-effective dates, filenames, run dates or the current clock. This parser
does not calculate GDR deadlines or other clinical outcomes.
