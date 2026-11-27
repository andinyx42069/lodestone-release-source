# Jack Directory 2.3.0 HTTP delivery source

This directory contains the exact public Cloudflare Worker ES module, its readable runtime template, and a checksum-pinned offline delivery builder. The complete application source, vendored runtime, samples, tests, licenses, and app builder are in the parent directory. No private working history, hosting identity, access credentials, reports, or resident data are included.

From the parent snapshot, with Node.js 22+ and Python 3.10+, run:

```text
node scripts/build.cjs
python hosting/build-worker.py
```

No dependency installation or network access is required. The app output is `dist/Resident_Directory_RELEASE.html`. The delivery builder writes the exact released Worker, matching offline RELEASE ZIP and matching application `source.zip` into `hosting/dist/`, checking their hashes before success. The source ZIP deliberately contains only the original 86 application-source files; this hosting directory is supplied alongside it as the complete delivery source.

Deploy `hosting/dist/index.js` as a Worker ES module with a default `fetch` handler. There are no storage, secret, or runtime environment bindings. The public source route redirects to the immutable release source tag `resident-directory-2.3.0-2026-11-26`. The public/private audience gate is a hosting-provider control outside this module; this snapshot contains public delivery only.

Public HTML SHA256: `3e227708c9792bff9dec67df90f14076d6321b492aa54db393ac25260013cd0c`.

Offline RELEASE ZIP SHA256: `fb47bb9dc5a9899b6769fc69cf4e8a3112f1405d7bc10a1352e08cd03fc1ee92`.

Application source ZIP SHA256: `9ad2458acbc9a6a491d891d05e74e5edcce90adc8900f5e260a31fda302c618d`.

Public Worker SHA256: `d9721549642e521a52fae8e4ad028b88f5b9faf1e2fc2b1a3a0d0b0ffa15bdf6`.

The existing AGPL license and all component notices remain applicable. Tests use fictional demonstration data. CR's sample previous address is the explicitly selected public Kingsbridge Library address.
