# Falls Management System

This source revision upgrades the embedded PDF.js to 6.5.438. The rebuilt Master SHA-256 is `8d9d03f571a51fbd6087d984e3d6ed69f60c7973a0028f2289f8feb8fd307a2c` and customer RELEASE HTML SHA-256 is `7ca7459f7e2ac4d0d57c86abd97d9378689728af4cb96e547f4e8604cb0f06d1`. The delivery artifacts are built locally; publishing this source does not deploy a live or dev app.

Versioned public source: https://github.com/andinyx42069/lodestone-release-source/tree/main/falls/2026-12-01/

Edit `src/Falls_Master.html`. `python tools/build.py` builds the offline HTML; `python tools/build.py --check` verifies it. The current shared delivery builder is `hosting/build-private-worker.py`, with explicit public/private audience flags. `BUILD-SOURCE.txt` has full source/build instructions and `DEPENDENCY-SOURCE-LINKS.json` has exact third-party archive links and checksums. Archives are on public main under `falls/third-party-source/`.

For the focused saved-file round-trip test, see `test/COMPATIBILITY.md`. It can use existing local clean history or exact pinned files and never fetches or reads credentials. Test data uses numbered Test residents, TESTRES identifiers, Test User and Lodestone Commons. Copyright notices and official geographic source data remain accurate.

The existing design branches remain available. Work on the selected design without changing live or dev until the owner authorizes an app release. This source synchronization does not deploy an app.
