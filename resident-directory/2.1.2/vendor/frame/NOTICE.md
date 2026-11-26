# Falls frame artwork

Copied from Falls Management System `src/Falls_Master.html` under GNU AGPL v3. The strip images and source strip/title/dialog styles are verified against the active public Falls source snapshot `9c1ac98c7088` (master SHA-256 `21b5d334868ad5a83a7981b3d9ec5c724665d6fcef242b39b4680aaac1a7a011`). See the application LICENSE.

All twelve collage WEBP images and both strip JPEGs retain their exact prior source bytes. SVG wrappers retain source image placement, transforms and orbit geometry. The banner viewport retains its earlier 1350 px crop and horizontal repetition for Resident Directory wide screens. The strip now uses the source background and full-height strip-art layer instead of the former development pseudo-elements.

The only strip-specific adaptation is `white-space: nowrap` on Resident Directory links, as explicitly required for its different link labels. Title/strip source CSS retains the Falls 600 px mobile rules. Assets and fonts are embedded locally, with no image/font requests. Tinos is distributed under `vendor/TINOS-OFL.txt`.
