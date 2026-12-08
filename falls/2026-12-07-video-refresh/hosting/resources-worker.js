// Exact own-origin training files. Generated from the unchanged media audit.
const RESOURCE_MEDIA = Object.freeze({
  "/resources/falls-getting-started.mp4": {
    "asset": "/resource-files/falls-getting-started.mp4",
    "bytes": 15582271,
    "type": "video/mp4"
  },
  "/resources/falls-getting-started.vtt": {
    "asset": "/resource-files/falls-getting-started.vtt",
    "bytes": 2661,
    "type": "text/vtt; charset=utf-8"
  },
  "/resources/falls-coming-back.mp4": {
    "asset": "/resource-files/falls-coming-back.mp4",
    "bytes": 11979682,
    "type": "video/mp4"
  },
  "/resources/falls-coming-back.vtt": {
    "asset": "/resource-files/falls-coming-back.vtt",
    "bytes": 2267,
    "type": "text/vtt; charset=utf-8"
  },
  "/resources/falls-backups.mp4": {
    "asset": "/resource-files/falls-backups.mp4",
    "bytes": 8678587,
    "type": "video/mp4"
  },
  "/resources/falls-backups.vtt": {
    "asset": "/resource-files/falls-backups.vtt",
    "bytes": 1354,
    "type": "text/vtt; charset=utf-8"
  },
  "/resources/falls-setting-up.mp4": {
    "asset": "/resource-files/falls-setting-up.mp4",
    "bytes": 20444774,
    "type": "video/mp4"
  },
  "/resources/falls-setting-up.vtt": {
    "asset": "/resource-files/falls-setting-up.vtt",
    "bytes": 5824,
    "type": "text/vtt; charset=utf-8"
  },
  "/resources/falls-setting-up-follow-up.mp4": {
    "asset": "/resource-files/falls-setting-up-follow-up.mp4",
    "bytes": 14648453,
    "type": "video/mp4"
  },
  "/resources/falls-setting-up-follow-up.vtt": {
    "asset": "/resource-files/falls-setting-up-follow-up.vtt",
    "bytes": 4928,
    "type": "text/vtt; charset=utf-8"
  },
  "/resources/falls-adding-interventions.mp4": {
    "asset": "/resource-files/falls-adding-interventions.mp4",
    "bytes": 7536443,
    "type": "video/mp4"
  },
  "/resources/falls-adding-interventions.vtt": {
    "asset": "/resource-files/falls-adding-interventions.vtt",
    "bytes": 1526,
    "type": "text/vtt; charset=utf-8"
  },
  "/resources/falls-follow-up.mp4": {
    "asset": "/resource-files/falls-follow-up.mp4",
    "bytes": 18247798,
    "type": "video/mp4"
  },
  "/resources/falls-follow-up.vtt": {
    "asset": "/resource-files/falls-follow-up.vtt",
    "bytes": 4968,
    "type": "text/vtt; charset=utf-8"
  },
  "/resources/falls-reviewing-a-resident.mp4": {
    "asset": "/resource-files/falls-reviewing-a-resident.mp4",
    "bytes": 12515588,
    "type": "video/mp4"
  },
  "/resources/falls-reviewing-a-resident.vtt": {
    "asset": "/resource-files/falls-reviewing-a-resident.vtt",
    "bytes": 2470,
    "type": "text/vtt; charset=utf-8"
  },
  "/resources/falls-spotting-patterns.mp4": {
    "asset": "/resource-files/falls-spotting-patterns.mp4",
    "bytes": 14884060,
    "type": "video/mp4"
  },
  "/resources/falls-spotting-patterns.vtt": {
    "asset": "/resource-files/falls-spotting-patterns.vtt",
    "bytes": 2871,
    "type": "text/vtt; charset=utf-8"
  },
  "/resources/falls-qapi.mp4": {
    "asset": "/resource-files/falls-qapi.mp4",
    "bytes": 10257895,
    "type": "video/mp4"
  },
  "/resources/falls-qapi.vtt": {
    "asset": "/resource-files/falls-qapi.vtt",
    "bytes": 2002,
    "type": "text/vtt; charset=utf-8"
  }
});

function resourceResponse(request, securityHeaders, status, message, extra) {
  const bytes = new TextEncoder().encode(message);
  const headers = new Headers(securityHeaders);
  headers.set('content-type', 'text/plain; charset=utf-8');
  headers.set('content-length', String(bytes.byteLength));
  headers.set('cache-control', 'no-store, no-transform');
  if (extra) for (const [name, value] of Object.entries(extra)) headers.set(name, value);
  return new Response(request.method === 'HEAD' ? null : bytes, {status, headers});
}

function resourceByteRange(request, size) {
  if (request.method !== 'GET' || request.headers.has('if-range')) return null;
  const raw = request.headers.get('range');
  if (!raw) return null;
  const match = /^bytes=(\d*)-(\d*)$/i.exec(raw.trim());
  // Unsupported units, malformed syntax and multiple ranges use the full file.
  if (!match || (!match[1] && !match[2])) return null;
  let start, end;
  if (!match[1]) {
    const suffix = Number(match[2]);
    if (!suffix) return {unsatisfiable: true};
    start = Math.max(0, size - suffix);
    end = size - 1;
  } else {
    start = Number(match[1]);
    end = match[2] ? Math.min(Number(match[2]), size - 1) : size - 1;
    if (start >= size || end < start) return {unsatisfiable: true};
  }
  return {start, end, length: end - start + 1};
}

function resourceSliceStream(body, start, length) {
  const reader = body.getReader();
  let skip = start, remaining = length, finished = false;
  function cancelReader(reason) {
    return reader.cancel(reason).catch(function(){}).finally(function(){reader.releaseLock();});
  }
  return new ReadableStream({
    async pull(controller) {
      if (finished) return;
      try {
        while (remaining > 0) {
          const part = await reader.read();
          if (part.done) throw new Error('Resource unavailable.');
          const bytes = part.value;
          if (!(bytes instanceof Uint8Array)) throw new Error('Resource unavailable.');
          if (skip >= bytes.byteLength) { skip -= bytes.byteLength; continue; }
          const offset = skip;
          skip = 0;
          const take = Math.min(remaining, bytes.byteLength - offset);
          if (!take) continue;
          controller.enqueue(bytes.subarray(offset, offset + take));
          remaining -= take;
          if (!remaining) {
            finished = true;
            controller.close();
            void cancelReader();
          }
          return;
        }
      } catch (error) {
        finished = true;
        controller.error(new Error('Resource unavailable.'));
        void cancelReader();
      }
    },
    cancel(reason) {
      if (finished) return;
      finished = true;
      return cancelReader(reason);
    }
  }, {highWaterMark: 0});
}

function resourceFixedLengthBody(body, length) {
  // Workers derives Content-Length from FixedLengthStream, not a manual header.
  // The fallback keeps the helper usable in standards-only local test runners.
  if (typeof FixedLengthStream !== 'function') return body;
  const fixed = new FixedLengthStream(length);
  void body.pipeTo(fixed.writable).catch(function(){});
  return fixed.readable;
}

async function respondResource(request, env, path, securityHeaders) {
  const media = Object.prototype.hasOwnProperty.call(RESOURCE_MEDIA, path) ? RESOURCE_MEDIA[path] :
    (typeof RESOURCE_DOCUMENTS === 'object' && RESOURCE_DOCUMENTS !== null &&
     Object.prototype.hasOwnProperty.call(RESOURCE_DOCUMENTS, path) ? RESOURCE_DOCUMENTS[path] : null);
  if (!media) return null;
  if (request.method !== 'GET' && request.method !== 'HEAD') {
    return resourceResponse(request, securityHeaders, 405, 'Method not allowed.', {allow: 'GET, HEAD'});
  }
  const range = resourceByteRange(request, media.bytes);
  if (range && range.unsatisfiable) {
    return resourceResponse(request, securityHeaders, 416, 'Range not satisfiable.', {'content-range': 'bytes */' + media.bytes, 'accept-ranges': 'bytes'});
  }
  if (!env || !env.ASSETS || typeof env.ASSETS.fetch !== 'function') {
    return resourceResponse(request, securityHeaders, 503, 'Resource unavailable.');
  }
  let upstream;
  try {
    const assetUrl = new URL(request.url);
    assetUrl.pathname = media.asset;
    assetUrl.search = '';
    // Do not pass cookies, authorization, range or cache validators to assets.
    upstream = await env.ASSETS.fetch(new Request(assetUrl, {
      method: request.method,
      headers: {'accept-encoding': 'identity'}
    }));
  } catch (error) {
    return resourceResponse(request, securityHeaders, 503, 'Resource unavailable.');
  }
  const advertisedSize = upstream.headers.get('content-length');
  const encoding = upstream.headers.get('content-encoding');
  if (upstream.status !== 200 ||
      (advertisedSize !== null && advertisedSize !== String(media.bytes)) ||
      (encoding && encoding !== 'identity') ||
      (request.method === 'GET' && !upstream.body)) {
    if (upstream.body) void upstream.body.cancel().catch(function(){});
    return resourceResponse(request, securityHeaders, 503, 'Resource unavailable.');
  }
  const headers = new Headers(securityHeaders);
  const length = range ? range.length : media.bytes;
  headers.set('content-type', media.type);
  headers.set('content-length', String(length));
  headers.set('cache-control', 'no-store, no-transform');
  headers.set('accept-ranges', 'bytes');
  if (range) headers.set('content-range', 'bytes ' + range.start + '-' + range.end + '/' + media.bytes);
  if (request.method === 'HEAD') {
    if (upstream.body) void upstream.body.cancel().catch(function(){});
    return new Response(null, {status: 200, headers});
  }
  const body = resourceSliceStream(upstream.body, range ? range.start : 0, length);
  return new Response(resourceFixedLengthBody(body, length), {status: range ? 206 : 200, headers});
}
