# Resident Directory 2.5.1 source

Corresponding application and HTTP delivery source for Resident Directory 2.5.1.
This is the public live release with corrected artwork and dataset provenance citations.

Source for this version:
https://github.com/andinyx42069/lodestone-release-source/tree/main/resident-directory/2.5.1/

## Build

Use Node.js 22 or later and Python 3.10 or later. From this version folder:

```sh
node scripts/build.cjs
python delivery-source/build-release.py --app-root . --output output
```

No dependency installation or network access is required. The first command
creates the standalone app in `dist/`. The second creates the HTTP Worker at
`output/index.js`, the offline app at `output/Resident_Directory_RELEASE.zip`,
and `output/package-record.json` with checksums.

The live app retains its existing source ZIP links until the dev source-link
release is promoted. This delivery builder also reconstructs those existing
application and delivery source ZIPs; they are generated outputs, not files
stored in this GitHub folder.
The application modules, styles and HTML template are in `src/`. The deterministic
builder and sample generator are in `scripts/`; tests and invented fixtures are
in `test/`. `delivery-source/` contains the delivery builder, its instructions
and an identifier-free deployment template. Hosted Site identity and credentials
are excluded. Keep each deployment's existing audience and access controls.

## Samples and licenses

Examples use numbered `Test, Resident 01` and `Test Contact 01` labels, `Test User`,
and the exact sample building `Lodestone Commons`. They contain no patient data.
Official county and postal-city reference labels remain geographic data.

Application and delivery source are AGPL-3.0-or-later; see `LICENSE`.
Bundled components keep their notices in `vendor/`. Copied artwork provenance
and exact asset hashes are in `vendor/frame/`; font hashes and licenses are in
`vendor/font-manifest.json` and the matching vendor notices. These are content
digests, not Git commit IDs. Lodestone names and logos remain trademarks.
PDF.js 6.5.438 preferred source: https://github.com/mozilla/pdf.js/tree/v6.5.438.
