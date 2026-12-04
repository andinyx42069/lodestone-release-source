# Falls delivery source

The source for this development version is published as plain files on GitHub at https://github.com/andinyx42069/lodestone-release-source/tree/main/falls/2026-12-03-follow-up-panel-follow-up-panel-follow-up-panel-follow-up-panel-follow-up-panel. Source links and retired source-archive routes lead to that folder. The offline app download remains available.

Run python hosting/build-private-worker.py --audience public --output rebuilt-delivery from the application source folder. Use --audience private for the owner-private acceptance copy. Python 3.10 or later is sufficient. No package installation, network connection or external preferred source is required to rebuild the customer HTML or Worker.

The unchanged tools/build.py builds the editable Master. The delivery builder preserves security directives and assembles an offline app download containing the app HTML, license, third-party notices and source guidance. It serves no source archive. The private copy retains its prototype alias, noindex header and existing owner-only sign-in supplied by the host. Offline copies do not inherit hosted sign-in.

Exact public references and checksums for three unchanged third-party preferred-source distributions are in DEPENDENCY-SOURCE-LINKS.json. These are published on public main under `falls/third-party-source/`. Application code, bundled runtime, build scripts, tests and notices are included as plain files.

Application and delivery code: AGPL-3.0-or-later. Third-party notices and authorship remain included.

Training videos and captions are exact files in resources/. The Native wrapper stages them in dist/client/resource-files/; the Worker serves their /resources/ URLs with byte ranges and the same security policy.
