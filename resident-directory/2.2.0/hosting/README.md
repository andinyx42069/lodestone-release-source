# Jack Directory 2.2.0 HTTP delivery source

This directory contains the exact public Cloudflare Worker ES module, its readable runtime template, and a checksum-pinned offline delivery builder. The complete application source, vendored runtime, samples, tests, licenses, and app builder are in the parent directory. No private working history, hosting identity, access credentials, reports, or resident data are included.

From the parent snapshot, with Node.js 22+ and Python 3.10+, run:

```text
node scripts/build.cjs
python hosting/build-worker.py
```

No dependency installation or network access is required. The app output is `dist/Resident_Directory_RELEASE.html`. The delivery builder writes the exact released Worker, matching offline RELEASE ZIP and matching application `source.zip` into `hosting/dist/`, checking their hashes before success. The source ZIP deliberately contains only the original 85 application-source files; this hosting directory is supplied alongside it as the complete delivery source.

Deploy `hosting/dist/index.js` as a Worker ES module with a default `fetch` handler. There are no storage, secret, or runtime environment bindings. The public source route redirects to the immutable release source tag `resident-directory-2.2.0-2026-11-26`. The public/private audience gate is a hosting-provider control outside this module; this snapshot contains public delivery only.

Public HTML SHA256: `8619d5e82dc06b6ab7b1aa47c96702765c3025963ad583d7a73782fbe8383b56`.

Offline RELEASE ZIP SHA256: `28b49e451414da9c4081905bf6a7b03a6aa1252b9142baab4a7adf7a0643c04e`.

Application source ZIP SHA256: `fdf72bb2cb2bbf6e5bcfbd4b285d5df3c001ea17854683ef98ed9b54339a75b8`.

Public Worker SHA256: `a8cbe8e6612ed99c75062390b39b3b3f57ced873091ca0105c4883410c1381ce`.

The existing AGPL license and all component notices remain applicable. Tests use fictional demonstration data. CR's sample previous address is the explicitly selected public Kingsbridge Library address.
