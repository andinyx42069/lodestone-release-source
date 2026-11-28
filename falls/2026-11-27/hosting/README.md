# Falls delivery source

The same editable Master builds the public app and owner-private acceptance copy. The customer RELEASE, notices, lean source archive and current offline kit are identical on both hosts. Private indexing and hosting sign-in are delivery controls outside the application.

Run python hosting/build-private-worker.py --audience public --output rebuilt-delivery from the application source folder. Use --audience private for the owner-private acceptance copy. The legacy builder filename is retained for compatibility. Python 3.10 or later is sufficient; no package installation, network connection or omitted upstream archive is required to rebuild the customer HTML or Worker.

The builder uses unchanged tools/build.py. It preserves HTTP security directives and historical source redirects, and reuses embedded HTML/source bytes to assemble the offline kit. The private copy alone retains its existing prototype alias and noindex header.

Three unchanged preferred dependency-source archives exceed the Worker budget. Their fixed public URLs, original paths and exact checksums are in DEPENDENCY-SOURCE-LINKS.json. They are not bundled in the lean archive. Obtain them at the stated upstream paths if you need that unchanged source or want to run tools/package-source.py. The editable app, bundled runtime, notices, tests and all current changes are included.

The public app needs no app account. The separate private host retains owner-only sign-in supplied by its provider. No credential, report, backend, storage binding or upstream data connection is in this Worker. Offline copies do not inherit hosted sign-in.

Application and delivery code: AGPL-3.0-or-later. Third-party notices and licenses remain included.
