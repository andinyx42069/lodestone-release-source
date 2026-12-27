# Lodestone Report Engine 0.1.22

This source snapshot contains the report engine and its PDF reader. It contains
no application shell, hosting configuration, authentication system, saved data,
original reports or original repository history.

The engine parses report data locally. Public tests use authored numbered Test
records. They establish the tested contracts; they do not establish coverage of
every report layout.

## Verify

Use Node 22.13 or later and npm 10:

```sh
npm ci --ignore-scripts
npm run verify
```

The gate checks source privacy, engine boundaries, snapshot scope and source
pins; builds both workspaces; discovers every public `run-*.mjs` test; and checks
the current package against its recovery artifact and checks the retained
immutable 0.1.13 archive. No registry authentication
is needed to install these workspaces and their public dependencies. No publish
or deployment workflow is included.

## Provenance and package identity

The clean engine-only baseline was exported from immutable engine tag `report-engine-v0.1.13`,
commit `68c9e8a1b7e3c952be5cb62e75c618e2b7424f9b`, in the original private
repository. `PROVENANCE.json` and `SOURCE-MANIFEST.json` identify the export.
The original repository and tag are unchanged. Version 0.1.14 adds a strict
positioned PRN document resolver; the legacy text parser and labelled metadata
contracts remain intact. See [the PRN geometry contract](docs/PRN-GEOMETRY.md).
Version 0.1.15 adds positioned PCC Order Listing intake and a specific diagnostic
for exports that omit Order Summary. PDF reader 0.1.1 adds optional Orders drawing
evidence so adjacent source columns remain distinct. PDF.js remains 6.5.438 and
the ordinary reader API is retained. See [the Orders geometry contract](docs/ORDER-GEOMETRY.md).
Version 0.1.16 keeps printed Facility Code separate from Facility Number and
preserves an optional PCC order identifier only from its own validated source
cell. This lets applications retain distinct printed order/status records and
bind matching report families without treating Code and Number as synonyms.
Its additional geometry profiles retain whole wrapped or outdented Order
Summary commands and support end-serialized PRN dose groups. The linked
geometry contracts define the complete-cell and source-ownership checks.

Version 0.1.17 applies medication evidence and printed-indication classification
rules while preserving physical source ownership. Brand-first names retain their
printed strength and share the generic medication key. See
[the medication contract](docs/MEDICATIONS-0.1.17.md).

Version 0.1.18 adds the four requested brand aliases, the first-printed-strength
fallback and mixed-indication precedence. It retains the first recognized
printed name and generic identity. The current follow-up contract is
[medication recognition in 0.1.18](docs/MEDICATIONS-0.1.18.md); the retained
0.1.17 document describes that earlier version.

Version 0.1.19 returns optional `orderDate` from its own printed Order Date
column in CSV and all supported full-Summary PDF layouts. Revision Date remains
separate and exports without Order Date omit the property. The authored
regression includes a medication missing from an intermediate snapshot and
returning with its new printed Order Date; course scheduling belongs to callers.

Version 0.1.20 adds content-only recognition for the three supported intake
families, a source-owned diagnostic for extra Behavior Filters, and explicit
closed-history/Active-inclusion metadata from validated Order Status filters.
The caller keeps strict intake, history coverage and GDR scheduling decisions.
See [the intake contract](docs/INTAKE-0.1.20.md). PDF reader bytes are unchanged.

Version 0.1.21 accepts source-owned alphanumeric Behavior resident identifiers, including leading zeros and case, in the existing full grid and positioned location extractor. No clinical mappings, column geometry, PDF reader, network or persistence behavior changes. See [the identifier contract](docs/BEHAVIOR-IDENTIFIERS-0.1.21.md).

This engine-only history starts at a clean 0.1.13 root; original private
ancestors are excluded. Its repository is
`andinyx42069/lodestone-report-engine` and its snapshot tag is
`report-engine-v0.1.22`. A clean root gives the snapshot different Git identities
from the original tag. The external release record identifies the actual public
commit and annotated tag objects.

The retained unchanged 0.1.13 recovery file is
`releases/report-engine/andinyx42069-report-engine-0.1.13.tgz`:

- 111,528 bytes
- SHA256 `01ba0902b1f6fcc7234db126ec57befdb741d80ad11f1ddf0c44d4a0b56f812d`
- 55 package members

The corresponding 0.1.22 recovery file is
`releases/report-engine/andinyx42069-report-engine-0.1.22.tgz`.
`releases/report-engine-artifacts.json` pins all retained archives, including the
unchanged 0.1.14, 0.1.15, 0.1.16, 0.1.17, 0.1.18, 0.1.19 and 0.1.20 packages. Verification compares
a fresh 0.1.22 package byte for byte with its recovery file and scans every
retained archive member through the source privacy policy.

The current package points to the engine-only public repository. The immutable
0.1.13 archive retains its original private repository URL. Legacy
private-test script entries remain; those private corpus commands are not supplied or
run by this snapshot. The supported command is the root verification gate.
Registry publication remains pending. Verification neither publishes a registry package nor adopts or deploys a
package in any application. Publication identities belong in the external
release record.

## License status

The accepted upstream tag has no engine license declaration. This snapshot does
not infer a license grant from another application or add a replacement license.
See [the license-status record](docs/LICENSE-STATUS.md). Dependency licenses
remain with their upstream packages.

Version 0.1.22 adds the neutral Alert Audit workbook source-fact adapter. Existing parsers, classifications, clinical mappings and PDF reader remain exact to 0.1.21. See [the workbook contract](docs/ALERT-AUDIT-0.1.22.md). This release has no network or persistence behavior.
