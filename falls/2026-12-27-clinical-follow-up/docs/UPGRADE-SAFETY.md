# Saved-file upgrades

Current falls data files have the top-level envelope `format: "lodestone.falls"`,
`version: 1`. The older `schemaVersion` field retains its existing meaning:
missing, blank, `0.8.0` and `0.9.0` are supported. Other schema or envelope
versions stop before the open file is replaced or written.

Older files without that envelope open for viewing. Editing and ordinary saving
remain disabled until **Save upgraded copy** creates and verifies a separate
current-format file. The original handle is never attached to the ordinary
writer. The initial copy retains the original JSON fields and values and adds
only the envelope; validation and existing display migrations operate on clones.

Both the save dialog and download use the original filename without its final
`.json` extension and append the local date and time in 24-hour format.
For example, `Lodestone Commons falls.json` suggests
`Lodestone Commons falls - upgraded - 2026-12-22 201253.json`.

For native file access, the destination must be a different empty file. The app
requires an original handle and a definite different-entry result from the browser.
Opening a legacy file without its handle uses the download/reopen flow even when
the browser otherwise supports native saving.
The app
checks the original's exact bytes before and after writing, verifies the complete
destination readback and parses/validates it, then adopts the new copy. Cancellation
or failure leaves the original open for viewing. Existing permissions, browser
locks and external-change checks also apply to subsequent ordinary saves.

When this browser restores a settings profile for the original, the new copy's
content alias is associated with that same validated profile, within the existing
browser-settings limits. This retains the displayed configuration without changing
the original JSON fields. A conflicting association or unconfirmed settings write
stops adoption. A separately created file may remain; it is not reported as an
opened, saved working copy.

Browsers without native saving download a distinct upgraded filename. A download
cannot be verified by the app, so editing stays disabled until the user actually
reopens that current-format copy. A selected File is an immutable snapshot; without
an original file handle the app cannot re-read its path to detect outside changes.

Keep the original as the rollback file for an older app. Forward migration does
not establish that an older app can safely edit a newer file. Current-format
manual **Save a copy** backups continue to work as before. These protections do
not guarantee against every browser, operating-system or storage failure.
