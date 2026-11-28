# Resident Directory delivery source

The corresponding application and delivery source are plain files in this
version folder on GitHub. No source archive is required.

With Node.js 22 or later and Python 3.10 or later, run from the version folder:

```sh
node scripts/build.cjs
python delivery-source/build-release.py --app-root . --output output --audience private
```

This rebuilds `output/index.js`, `output/Resident_Directory_RELEASE.zip`, and
`output/package-record.json` without installing dependencies or using a network.
The offline app ZIP contains the app HTML, its license, and the fictional sample.
The HTML's source menu and About link open this version folder on GitHub.
Historical same-host source ZIP URLs redirect there instead of serving archives.

`--audience public` changes indexing headers and robots.txt only. The app HTML
comes from the supplied application source; audience disclosures in that source
must match the actual deployment. Hosting identity and owner access controls
are not part of this portable source folder. Keep existing owner-only dev access.

Application and delivery source are AGPL-3.0-or-later. Component licenses and
Lodestone trademark terms remain in the application notices.
