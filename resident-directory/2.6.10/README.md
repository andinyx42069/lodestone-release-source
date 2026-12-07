# Resident Directory 2.6.10 source

One corresponding-source folder supports the public app and its owner-private
dev copy. Both use numbered Test examples and the sample building Lodestone Commons.

Source: https://github.com/andinyx42069/lodestone-release-source/tree/main/resident-directory/2.6.10/

Use Node.js 22 or later and Python 3.10 or later. No installation or network is
required to build. From this version folder, build the public app and delivery:

```sh
node scripts/build.cjs --audience public
python delivery-source/build-release.py --app-root . --output output-public --audience public
```

For the private dev copy, use matching private flags:

```sh
node scripts/build.cjs --audience private
python delivery-source/build-release.py --app-root . --output output-private --audience private
```

The app builder defaults to public and writes the app HTML and build-info.json in
dist/. The delivery builder requires the same audience, writes index.js,
Resident_Directory_RELEASE.zip and package-record.json, and checks the app hash.
Public opens without an app account. Private dev retains owner sign-in and
noindex through its existing hosting; an offline copy does not inherit sign-in.
Only the two access disclosures differ between audience HTML builds, apart from
the public review date. Source menu and About open this GitHub folder in a new
tab. Old source ZIP URLs redirect here. The offline ZIP contains the app HTML,
license and fictional sample. No source ZIPs are served or bundled.

Editable application code is in src/, deterministic builders in scripts/,
invented fixtures and tests in test/, reference/runtime/assets and notices in
vendor/, and HTTP/offline delivery source in delivery-source/. The source
security-info.private.js supplies the private disclosures; security-info.js
supplies the public disclosures. Official geographic labels remain accurate.
Site identity, credentials and production resident information are excluded.

Application and delivery source are AGPL-3.0-or-later; see LICENSE. Components
retain their vendor notices and original attribution. Artwork and font hashes
identify content, not Git commits. Lodestone names and logos remain trademarks.
PDF.js preferred source: https://github.com/mozilla/pdf.js/tree/v6.5.438.

Training videos and their unchanged captions are in resources/. The delivery
builder stages these own-origin files in client/resource-files/; deploy that
client directory as the Worker ASSETS binding alongside index.js. Resources
requires only media-src self in the existing Content-Security-Policy.
