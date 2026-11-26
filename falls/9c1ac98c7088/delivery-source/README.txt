Falls response delivery wrapper: preferred source

This archive contains the preferred Python builder, JavaScript Request tests,
exact public dependency manifest and configuration for the delivery wrapper
used by https://falls.lodestoneclinicalsystems.com/.

License: GNU Affero General Public License, version 3 or any later version
(AGPL-3.0-or-later). Read LICENSE and NOTICE.txt. The Falls application and its
bundled components retain their original copyright and third-party notices.

Rebuild the exact public Worker
1. Extract the archive into a new folder.
2. With Python 3.10 or later, run: python prepare-inputs.py
   The 22 small public inputs (licenses, favicons and build metadata) are
   sealed in this archive and checked against asset-manifest.json. Only large
   software inputs are downloaded, from checksum-pinned immutable URLs.
   HTML comes from the immutable RELEASE ZIP, not a mutable hosted page.
   The mutable Falls origin is not needed. No account or token is needed.
3. Run: python hover-video-2026-11-22/falls-header-wrapper-proposal/build-proposal.py
4. With Node.js 20 or later, run: node hover-video-2026-11-22/falls-header-wrapper-proposal/test-proposal.cjs
5. The output is hover-video-2026-11-22/falls-header-wrapper-proposal/dist/server/index.js
   Its SHA-256 must be 77776059839b13e8213434188bde65872ebe319adbaafc0b22bbc11339bbd828.

The tests cover exact app bytes, declared headers, embedded public components,
GET/HEAD routes, fixed ZIP redirects, 404/405 responses and no upstream calls.
Delivery uses Cache-Control: no-store, no-transform. This source does not add
a service worker, cache validator, conditional response or resident-data cache.
No command in this archive publishes, signs in or changes hosting or DNS.

The existing public Site identity in mps/.sites-checkout/.openai/hosting.json
lets the builder verify its selected public destination. It is an identifier,
not a credential. No private Site identity or private deployment is included.

Application corresponding source:
https://falls.lodestoneclinicalsystems.com/source/falls-source-9c1ac98c7088.zip
SHA-256 fb67f7d3336dedf7954cfd88847e6ef55d3a2c8ba5d94bb0ea55de4576475733
Current application HTML SHA-256:
dd577d25f79bba245c5d662ba1c44e6078909f3151f6873e69eb50b25e6a32b1

All current and retained fixed ZIP URLs, sizes and checksums are in the manifest.
The legacy source and download inputs are retained unchanged. This package
contains no generated Worker, large application inputs, resident records,
credentials, private browser data or live site submissions.
