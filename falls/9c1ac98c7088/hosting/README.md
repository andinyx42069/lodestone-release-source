# HTTP delivery source

The JavaScript files here are the exact Cloudflare Worker ES modules used for this source-hosting release. They export a fetch handler and embed the matching released HTML and public component bytes. Deploy the appropriate module using the existing Worker hosting configuration; the app source and build instructions remain in the parent snapshot. Source-route changes do not change the application HTML or offline app download.

The immutable Falls source-hosting release tag is `source-hosting-2026-11-26-r2`. Jack Directory retains its matching `source-hosting-2026-11-26` tag. Historical source redirects use the immutable initial repository commit. Source redirects discard incoming query strings. Offline Jack Directory downloads continue to bundle their matching source ZIP.

`live-index.js` is public delivery. `dev-index.js` adds the existing private acceptance route and noindex header. The owner sign-in gate is enforced by the hosting platform outside these modules; no owner credentials are included.
