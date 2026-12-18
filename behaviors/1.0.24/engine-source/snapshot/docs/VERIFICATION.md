# Verification boundary

`npm run verify` is the complete gate for this engine-only export. It checks
scope, privacy, engine boundaries and the source manifest, compiles both
workspaces, discovers all self-contained public test runners, and verifies the
recovery package and a fresh package build.

Version 0.1.14 adds the strict PRN geometry resolver and extracts the unchanged
canonical projection for use by both PRN paths. The PDF-reader source, PDF.js
dependency and other parser/clinical source are unchanged from the accepted
upstream commit. New public runners cover independently authored geometry and
in-memory PDFs. Wrapper tooling, this documentation, restricted-text hashes and
the minimal workspace lockfile are specific to the clean source export. The
original multi-workspace verification remains historical evidence; it is not
represented as this smaller repository's current test suite.

Only the selected workspaces and synthetic tests are included. Application UI,
hosting, login, deployment and private corpus tests are outside this snapshot.
PDF.js is pinned to 6.5.438. The root lockfile retains the exact public dependency
versions and integrity values selected by the accepted source commit.

The engine package version advances to 0.1.14 and its repository URL points to
the engine-only public source. Registry access policy and other package metadata
retain the baseline values. Registry publication remains pending; the immutable
0.1.13 archive and its original metadata are preserved separately.
Legacy private-test entries intentionally have no corresponding corpus or
runner here. No private test is discovered or skipped by the public gate.

The recovery checks validate every pinned archive and member. The 0.1.13 hash
and byte length have an independent immutable assertion; the current version's
fresh `npm pack` must exactly match its recovery archive. Privacy checks inspect
the uncompressed text of all recovery members as well as preferred source.
