# Falls Management System source

This folder contains the current editable source as plain files. The main source is `src/Falls_Master.html`. Build the offline app without installing dependencies:

```
python tools/build.py
python tools/build.py --check
```

See `BUILD-SOURCE.txt` for HTTP-delivery instructions, `SOURCE-MANIFEST.json` for file fingerprints and `DEPENDENCY-SOURCE-LINKS.json` for exact preferred third-party source references and checksums. The three unchanged preferred-source archives are published on main under `falls/third-party-source/` with exact checksums. All bundled component licenses, notices and authorship remain included. Application and delivery code use AGPL-3.0-or-later.

The sample uses numbered Test residents, synthetic TESTRES identifiers, Test User and Lodestone Commons. Retired URL labels in delivery compatibility rules are historical artifact identifiers, not claims about Git commit IDs.

This is the live corresponding source. Its existing source-download workflow remains until the separate dev source-link change is promoted.
