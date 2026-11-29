# Falls Management System source

Source snapshot 2026-11-29-incident-columns: https://github.com/andinyx42069/lodestone-release-source/tree/main/falls/2026-11-29-incident-columns/

The source for this version is on GitHub as plain editable files. The application is `src/Falls_Master.html`. Build it without installing dependencies:

```
python tools/build.py
python tools/build.py --check
```

Build public HTTP delivery and the matching offline app download:

```
python hosting/build-private-worker.py --audience public --output public-output
```

Build the owner-private acceptance delivery from the same Master:

```
python hosting/build-private-worker.py --audience private --output private-output
```

Both build modes produce the same customer HTML and offline app download. Public delivery is open without an app account. Private delivery retains noindex and its acceptance alias; owner sign-in is supplied separately by the host. Offline copies do not inherit hosted sign-in.

`DELIVERY-ARTIFACTS.json` binds the public and private Worker fingerprints, common release and offline download. `SOURCE-MANIFEST.json` and `EXPORT-MANIFEST.json` record corresponding-source file fingerprints. `BUILD-SOURCE.txt` contains additional instructions. Exact unchanged preferred third-party source references and checksums are in `DEPENDENCY-SOURCE-LINKS.json`; those archives are available on public main under `falls/third-party-source/` with exact checksums. No network access or preferred-source download is needed to rebuild the app or Worker.

All bundled licenses, copyright notices and authorship remain included. Application and delivery code use AGPL-3.0-or-later. The sample uses numbered Test residents, synthetic TESTRES identifiers, Test User and Lodestone Commons. Retired route labels are artifact identifiers, not Git commit claims.

The source menu and About link open this version folder. Old source ZIP URLs redirect here. The offline app download remains available, containing the HTML, license, third-party notices and source guidance.
