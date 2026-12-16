# Data handling

Report processing stays in the local browser or local command. The shared
engine has no network, telemetry, authentication, upload or storage service.

This source tree contains only code, developer documentation, authored Test
fixtures and pinned engine recovery packages. Public tests run without an
external report corpus. Do not add original reports, extracted records,
identifying filenames or real people to tests, logs, issues or source archives.

The privacy guard rejects private artifact paths, report files, credential
signatures and restricted text. Restricted comparison signatures are stored as
hashes so the policy itself does not reproduce identifying organization text.
It reports counts, never matched content or private filenames. Pattern checks
support review; they cannot prove the absence of every form of identifying data.
