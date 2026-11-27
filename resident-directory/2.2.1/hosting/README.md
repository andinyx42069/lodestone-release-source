# Jack Directory 2.2.1 HTTP delivery source

This directory contains the exact public Cloudflare Worker ES module, its readable runtime template, and a checksum-pinned offline delivery builder. The complete application source, vendored runtime, samples, tests, licenses, and app builder are in the parent directory. No private working history, hosting identity, access credentials, reports, or resident data are included.

From the parent snapshot, with Node.js 22+ and Python 3.10+, run:

```text
node scripts/build.cjs
python hosting/build-worker.py
```

No dependency installation or network access is required. The app output is `dist/Resident_Directory_RELEASE.html`. The delivery builder writes the exact released Worker, matching offline RELEASE ZIP and matching application `source.zip` into `hosting/dist/`, checking their hashes before success. The source ZIP deliberately contains only the original 85 application-source files; this hosting directory is supplied alongside it as the complete delivery source.

Deploy `hosting/dist/index.js` as a Worker ES module with a default `fetch` handler. There are no storage, secret, or runtime environment bindings. The public source route redirects to the immutable release source tag `resident-directory-2.2.1-2026-11-26`. The public/private audience gate is a hosting-provider control outside this module; this snapshot contains public delivery only.

Public HTML SHA256: `b2407f56722192ed44c7df71260042bf78a09cb060db05128eab8e5f17505080`.

Offline RELEASE ZIP SHA256: `cbfad38b0f2254c6197c3da5e11900680860b6b925232f3f9428028c35f3c710`.

Application source ZIP SHA256: `f00132b1389e0c31227bcb9a7d047633ed3bbc267c28b304d68a1f1a36ef9bba`.

Public Worker SHA256: `e39c503030004cbcd209df30c82bed0d641a1f8478d78f1f0172ca894526ac71`.

The existing AGPL license and all component notices remain applicable. Tests use fictional demonstration data. CR's sample previous address is the explicitly selected public Kingsbridge Library address.
