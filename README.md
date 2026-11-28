# Lodestone release source

History cleanup, November 27, 2026: resident and contact examples use obviously fictional numbered Test labels, private identifiers were removed, and historical report captures and media were removed. These edited source snapshots differ from earlier release artifacts. Existing release fingerprints below are historical references, not checksums for the edited examples. This repository cleanup did not deploy either hosted app.

Source snapshots for released Lodestone applications, with their existing AGPLv3 license declarations, build tools and third-party notices. Bundled components retain their own licenses. This repository contains release snapshots, not private working history.

Samples included with the applications are fictional demonstration and test data.

## Jack Directory 2.3.0

Source: `resident-directory/2.3.0/`, tagged `resident-directory-2.3.0-2026-11-26`.

With Node.js 22 or later run `node scripts/build.cjs` from that directory.
Run `python hosting/build-worker.py` to reproduce the matching hosted Worker and offline release.
The builds require no dependency installation or network access.

Expected HTML SHA256: `3e227708c9792bff9dec67df90f14076d6321b492aa54db393ac25260013cd0c`.

The sample residents and contacts are fictional; CR uses the public Kingsbridge Library address.

## Earlier Jack Directory 2.2.1

Source: `resident-directory/2.2.1/`, tagged `resident-directory-2.2.1-2026-11-26`.

With Node.js 22 or later run `node scripts/build.cjs` from that directory.
Run `python hosting/build-worker.py` to reproduce the matching hosted Worker and offline release.
The builds require no dependency installation or network access.

Expected HTML SHA256: `b2407f56722192ed44c7df71260042bf78a09cb060db05128eab8e5f17505080`.

The sample residents and contacts are fictional; CR uses the public Kingsbridge Library address.

## Earlier Jack Directory 2.2.0

Source: `resident-directory/2.2.0/`, tagged `resident-directory-2.2.0-2026-11-26`.

With Node.js 22 or later run `node scripts/build.cjs` from that directory.
Run `python hosting/build-worker.py` to reproduce the matching hosted Worker and offline release.
The builds require no dependency installation or network access.

Expected HTML SHA256: `8619d5e82dc06b6ab7b1aa47c96702765c3025963ad583d7a73782fbe8383b56`.

The sample residents and contacts are fictional; CR uses the public Kingsbridge Library address.

## Earlier Jack Directory 2.1.2

Source: `resident-directory/2.1.2/`.

With Node.js 22 or later, run from that directory:

```text
node scripts/build.cjs
```

The build uses the bundled runtime, fonts, artwork, county data and sample. It requires no package installation or network access. The output is `dist/Resident_Directory_RELEASE.html`.

Public HTML: https://residents.lodestoneclinicalsystems.com/

Expected HTML SHA256: `4514f4005b34d897928bc746b4e30d77ca02c1645b3fb5fd368b4ed0b87eaf1d`.

The Jack Directory offline release retains its bundled `source.zip` and component notices. Its relative offline source links continue to use that bundled archive.

## Falls snapshot 9c1ac98c7088

Application source: `falls/9c1ac98c7088/application-source/`.

With Python 3.10 or later, run from that directory:

```text
python tools/build.py
python tools/build.py --check
```

These commands use the single `src/Falls_Master.html` and bundled inputs without fetching dependencies. The customer output is `dist/Lodestone_Falls_RELEASE.html`.

Public HTML: https://falls.lodestoneclinicalsystems.com/

Expected HTML SHA256: `dd577d25f79bba245c5d662ba1c44e6078909f3151f6873e69eb50b25e6a32b1`.

Expected Master SHA256: `21b5d334868ad5a83a7981b3d9ec5c724665d6fcef242b39b4680aaac1a7a011`.

The Falls download contains its standalone HTML, application code and embedded notices. Its complete preferred source, build tools and dependency sources are supplied here. Public delivery-wrapper source and its original input manifests are retained in `falls/9c1ac98c7088/delivery-source/`.

To restore source inputs for that original delivery builder from the local historical archives, run from `falls/9c1ac98c7088/`:

```text
python restore-historical-inputs.py --check-only
python restore-historical-inputs.py
cd delivery-source
python prepare-inputs.py
```

The helper verifies the original manifests and extracts only matching source components into the bounded candidate directory. It makes no network requests. The original input preparation may still fetch the checksum-pinned public application RELEASE ZIP. Keep generated candidate inputs out of source commits.

## Historical source and offline copies

`historical/falls/` retains exact previously distributed source archives. Each snapshot's complete archive contains its application-source and delivery-source component archives; those components are not duplicated as separate historical files. Extract the complete archive, then the component you need. The `v5` legacy archive is preserved as originally distributed and does not include the later delivery wrapper.

Historical build labels identify their own source versions. They are not substitutes for the current matching snapshot above. Existing application downloads remain separate from these source archives.

`SOURCE-MANIFEST.json` records file hashes and the corresponding public release URLs and hashes. Read each application's included build instructions and component notices. Original delivery-wrapper scripts use their original checksum-pinned public inputs; keep the matching input bytes when reproducing historical delivery.

## Current HTTP delivery

The immutable `source-hosting-2026-11-26-r2` tag contains the exact current Falls delivery Worker modules, and Jack Directory retains its matching `source-hosting-2026-11-26` tag. These modules are in each current snapshot’s `hosting/` directory. Source-offer updates preserve the app HTML and offline download bytes. The Falls public and private modules retain their existing access/indexing differences. Both current Falls Source aliases point to its full current source tree. Older fingerprint aliases retain their matching historical archives.
