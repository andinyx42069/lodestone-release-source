# Saved-file forward compatibility

This browser test writes a synthetic saved file with the current release, opens and saves it twice with the verified cleaned November 4 baseline, and reopens it with the current release. It checks preservation of later settings, task aliases and confirmation records. It uses Test, Resident 01, TESTRES01, Test User and Lodestone Commons only.

The historical baseline is private-repository commit `b46f08b8918ba3f077a6de6ef9056d546e05a9d6`. No retained map establishes the deleted fixture citation's exact counterpart. This is an explicitly verified clean baseline, not an asserted old-to-new mapping. The four exact source hashes are pinned in `forward-compatibility.cjs`; its original build.py and python.cjs hashes and the absence of the later settings establish the boundary.

Build the current source before the normal test, or set `FALLS_TEST_HTML` to an existing matching customer release. From a public source folder or Native source checkout, set `FALLS_COMPAT_HISTORY_REPOSITORY` to an existing local clean clone of `andinyx42069/falls-management-system`. In that private clone, its own Git history is the default. Alternatively, `FALLS_COMPAT_FIXTURE_DIR` can contain the exact four pinned files, preserving their relative paths.

Then run `node test/forward-compatibility.cjs` with the installed Playwright runtime and browser. The test does not clone, fetch or read credentials. Historical compilation uses only a bounded temporary test directory. It does not build or deploy a customer app release. Current live and dev are unchanged by this test.
