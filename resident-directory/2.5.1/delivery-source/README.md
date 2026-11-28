# Resident Directory 2.5.1 public delivery source

This archive contains the preferred source for the public HTTP delivery Worker and its offline ZIP assembly. The application source, tests, embedded PDF engine, fonts, artwork and third-party notices are supplied separately in `source.zip`. No private hosting identity, credential, report or resident record is included.

Download both archives from the same Resident Directory release. Extract `source.zip` into `app/` and this archive into `delivery/`. With Node.js 22 or later and Python 3.10 or later, run:

```text
cd app
node scripts/build.cjs
cd ..
python delivery/build-release.py --app-root app --output output
```

No dependency installation or network request is required. The builder reconstructs `index.js`, the matching application `source.zip`, this `delivery-source.zip`, and `Resident_Directory_RELEASE.zip`. The offline RELEASE includes both source archives. The output `package-record.json` reports their SHA256 checksums. Compare them with the published release record. Checksums describe built bytes; they are not digital signatures or an independent security assessment.

The Worker is an ES module with a default `fetch` handler. It has no storage, secret or environment binding. The included `wrangler.toml` is an identifier-free deployment template; configure a name and route for your own deployment. Public/private audience controls supplied by a hosting provider are outside this Worker.

The deterministic ZIP timestamps and input lists are part of the builder. It creates its delivery archive from these three source files before embedding the archive in the Worker, so the source does not require its own final checksum or generated Worker as an input. To change the app or delivery code, edit the appropriate source and rebuild both outputs.

Resident Directory and this delivery code are free software under GNU AGPL version 3 or any later version (AGPL-3.0-or-later), without warranty. The application's full `LICENSE` contains the AGPL version 3 text. Third-party components retain their own notices and licenses.
