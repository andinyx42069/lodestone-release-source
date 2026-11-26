"""Build the reproducible Falls public HTTP delivery Worker."""
from pathlib import Path
import base64,gzip,hashlib,html,json,re,time

HERE=Path(__file__).resolve().parent
ROOT=HERE.parents[1]
CANDIDATE=ROOT/'hover-video-2026-11-22/candidate-falls'
IDENTITY=ROOT/'mps/.sites-checkout/.openai/hosting.json'
PROJECT='appgprj_6afa5b6116cc81918f7348b24a7d9a96'

def sha(data):return hashlib.sha256(data).hexdigest()

identity=json.loads(IDENTITY.read_text(encoding='utf8'))
if identity.get('project_id')!=PROJECT:raise SystemExit('Existing Site identity differs; refusing proposal.')
release=(CANDIDATE/'Lodestone_Falls_RELEASE.html').read_bytes()
for name in ['index.html','app.html']:
    if (CANDIDATE/name).read_bytes()!=release:raise SystemExit('Candidate HTML bodies differ.')
build_info=json.loads((CANDIDATE/'build-info.json').read_text(encoding='utf8'))
if build_info['applicationSha256']!=sha(release):raise SystemExit('Release digest differs from build info.')
release_text=release.decode('utf8')
match=re.search(r'<meta\s+http-equiv="Content-Security-Policy"\s+content="([^"]+)"',release_text,re.I)
if not match:raise SystemExit('Release meta CSP absent.')
csp=html.unescape(match.group(1))
if re.search(r'(?:^|;)\s*frame-ancestors\s',csp):raise SystemExit('Unexpected preexisting frame-ancestors directive.')
csp+='; frame-ancestors \'none\''

small=['favicon-day.ico','favicon-night.ico','LICENSE','LICENSE.txt','THIRD-PARTY-NOTICES.txt','build-info.json']
small+=['vendor/'+name for name in sorted([
    'BROTLI-MIT.txt','COREJS-MIT.txt','CORMORANT-GARAMOND-OFL.txt','IBM-PLEX-MONO-OFL.txt',
    'IBM-PLEX-SANS-OFL.txt','IM-FELL-ENGLISH-OFL.txt','JPGJS-APACHE-NOTICE.txt','LORA-OFL.txt',
    'PDFJS-JBIG2-APACHE.txt','PDFJS-LICENSE.txt','PDFJS-OPENJPEG-BSD.txt','PDFJS-QCMS-MIT.txt',
    'SHEETJS-LICENSE.txt','SPECTRAL-OFL.txt','TINOS-OFL.txt','integrity.json',
])]
assets={}; manifest=[]
for name in small:
    file=CANDIDATE/name
    data=file.read_bytes()
    if len(data)>131072:raise SystemExit('Small-asset whitelist limit exceeded: '+name)
    mime='image/x-icon' if name.endswith('.ico') else 'application/json; charset=utf-8' if name.endswith('.json') else 'text/plain; charset=utf-8'
    assets['/'+name]={'type':mime,'base64':base64.b64encode(data).decode('ascii')}
    manifest.append({'path':'/'+name,'candidateFile':str(file.relative_to(ROOT)),'bytes':len(data),'sha256':sha(data),'mime':mime,'handling':'embedded exact bytes'})

redirects={'/source/falls-corresponding-source.zip': 'https://lodestoneclinicalsystems.com/source/falls/v5/falls-corresponding-source.zip', '/source/falls-source-9b6fb2d19005.zip': 'https://lodestoneclinicalsystems.com/source/falls/9b6fb2d19005/falls-source-9b6fb2d19005.zip', '/source/falls-source-2359101c82cc.zip': 'https://lodestoneclinicalsystems.com/source/falls/2359101c82cc/falls-source-2359101c82cc.zip', '/source/falls-source-afea8b750d1f.zip': 'https://lodestoneclinicalsystems.com/source/falls/afea8b750d1f/falls-source-afea8b750d1f.zip', '/source/falls-source-594cbfc5b7b5.zip': 'https://lodestoneclinicalsystems.com/source/falls/594cbfc5b7b5/falls-source-594cbfc5b7b5.zip', '/source/falls-source-340aeff5eee2.zip': 'https://lodestoneclinicalsystems.com/source/falls/340aeff5eee2/falls-source-340aeff5eee2.zip', '/source/falls-source-6ac4e85f71fe.zip': 'https://lodestoneclinicalsystems.com/source/falls/6ac4e85f71fe/falls-source-6ac4e85f71fe.zip', '/source/falls-source-5eb95027cb86.zip': 'https://lodestoneclinicalsystems.com/source/falls/5eb95027cb86/falls-source-5eb95027cb86.zip', '/source/falls-source-e69b43b5dfd6.zip': 'https://lodestoneclinicalsystems.com/source/falls/e69b43b5dfd6/falls-source-e69b43b5dfd6.zip', '/source/falls-source-55bf6d2fd06c.zip': 'https://lodestoneclinicalsystems.com/source/falls/55bf6d2fd06c/falls-source-55bf6d2fd06c.zip', '/source/falls-source-66855cb48f29.zip': 'https://lodestoneclinicalsystems.com/source/falls/66855cb48f29/falls-source-66855cb48f29.zip', '/source/falls-source-0c5b12342d6d.zip': 'https://lodestoneclinicalsystems.com/source/falls/0c5b12342d6d/falls-source-0c5b12342d6d.zip', '/source/falls-source-50617f615c70.zip': 'https://lodestoneclinicalsystems.com/source/falls/50617f615c70/falls-source-50617f615c70.zip', '/source/falls-source-fd976b291b4c.zip': 'https://lodestoneclinicalsystems.com/source/falls/fd976b291b4c/falls-source-fd976b291b4c.zip', '/source/falls-source-4f6bc4e891e4.zip': 'https://lodestoneclinicalsystems.com/source/falls/4f6bc4e891e4/falls-source-4f6bc4e891e4.zip', '/source/falls-source-51016aa3602e.zip': 'https://lodestoneclinicalsystems.com/source/falls/51016aa3602e/falls-source-51016aa3602e.zip', '/Lodestone_Falls_RELEASE.zip': 'https://lodestoneclinicalsystems.com/downloads/falls/9c1ac98c7088/Lodestone_Falls_RELEASE.zip', '/source/falls-source-9c1ac98c7088.zip': 'https://lodestoneclinicalsystems.com/source/falls/9c1ac98c7088/falls-source-9c1ac98c7088.zip'}
for path,target in redirects.items():
    data=(CANDIDATE/path.lstrip('/')).read_bytes()
    manifest.append({'path':path,'candidateFile':str((CANDIDATE/path.lstrip('/')).relative_to(ROOT)),'bytes':len(data),'sha256':sha(data),'mime':'application/zip','handling':'fixed redirect, not embedded','target':target,'immutableTarget':True})
html_routes=['/','/index.html','/app.html','/Lodestone_Falls_RELEASE.html']
for path in html_routes:
    manifest.append({'path':path,'candidateFile':str((CANDIDATE/('index.html' if path=='/' else path.lstrip('/'))).relative_to(ROOT)),'bytes':len(release),'sha256':sha(release),'mime':'text/html; charset=utf-8','handling':'shared single embedded RELEASE body'})

worker='''// Exact Falls RELEASE with declared HTTP security headers.
// No data storage, upstream fetching, request-body parsing or external services.
const HTML = '''+json.dumps(release_text,ensure_ascii=False)+''';
const HTML_BYTES = new TextEncoder().encode(HTML);
const HTML_ROUTES = new Set('''+json.dumps(html_routes)+''');
const EMBEDDED_ASSETS = '''+json.dumps(assets,separators=(',',':'))+''';
const ASSETS = new Map(Object.entries(EMBEDDED_ASSETS).map(([path, entry]) =>
  [path, { type: entry.type, bytes: Uint8Array.from(atob(entry.base64), c => c.charCodeAt(0)) }]));
const REDIRECTS = '''+json.dumps(redirects,separators=(',',':'))+''';
const SECURITY_HEADERS = '''+json.dumps({
    'content-security-policy':csp,'strict-transport-security':'max-age=31536000',
    'x-content-type-options':'nosniff','referrer-policy':'no-referrer','x-frame-options':'DENY',
    'cache-control':'no-store, no-transform',
},separators=(',',':'))+''';

function respond(request, body, status, type, extra = {}) {
  const length = body == null ? 0 : typeof body === 'string' ? new TextEncoder().encode(body).byteLength : body.byteLength;
  return new Response(request.method === 'HEAD' ? null : body, {
    status,
    headers: { ...SECURITY_HEADERS, 'content-type': type, 'content-length': String(length), ...extra },
  });
}

export default {
  fetch(request) {
    // Query parameters stay in the browser URL for the existing sample app.
    // They never select an asset or enter a download's redirect target.
    if (request.method !== 'GET' && request.method !== 'HEAD')
      return respond(request, 'Method not allowed.', 405, 'text/plain; charset=utf-8', { allow: 'GET, HEAD' });
    const path = new URL(request.url).pathname;
    if (HTML_ROUTES.has(path)) return respond(request, HTML_BYTES, 200, 'text/html; charset=utf-8');
    if (Object.hasOwn(REDIRECTS, path))
      return respond(request, null, 302, 'application/zip', { location: REDIRECTS[path] });
    const asset = ASSETS.get(path);
    if (asset) return respond(request, asset.bytes, 200, asset.type);
    return respond(request, 'Page not found.', 404, 'text/plain; charset=utf-8');
  },
};
'''

hosting={key:value for key,value in identity.items() if key!='static'}
if hosting!={'project_id':PROJECT}:raise SystemExit('Unexpected Site identity/configuration fields.')
for folder in [HERE/'.openai',HERE/'dist/.openai',HERE/'dist/server']:
    folder.mkdir(parents=True,exist_ok=True)
for dest in [HERE/'.openai/hosting.json',HERE/'dist/.openai/hosting.json']:
    dest.write_text(json.dumps(hosting,indent=2)+'\n',encoding='utf8',newline='\n')
worker_bytes=worker.encode('utf8')
(HERE/'dist/server/index.js').write_bytes(worker_bytes)
compressed=gzip.compress(worker_bytes,compresslevel=9,mtime=0)
summary={
    'status':'LOCAL_WORKER_BUILD','projectId':PROJECT,'preservesPublicDomain':'https://falls.lodestoneclinicalsystems.com',
    'deliveryFormat':'Worker ESM dist/server/index.js',
    'workerBytes':len(worker_bytes),'workerGzipBytes':len(compressed),'workerGzipLimitBytes':10*1024*1024,
    'workerGzipBelow10MiB':len(compressed)<10*1024*1024,'workerSha256':sha(worker_bytes),
    'releaseSha256':sha(release),'releaseBytes':len(release),'singleHtmlLiteral':True,
    'sourceArchiveEmbedded':False,'releaseZipEmbedded':False,
    'fixedPublicZipTargets':list(redirects.values()),
    'assets':manifest,'responseCsp':csp,'dnsChanges':0,'hostingChanges':0,
    'deliveryProperties':['Exact RELEASE bytes and declared security headers.','Fixed ZIP redirects to immutable public software targets.','No request-body parsing, data storage or upstream requests.'],
}
if not summary['workerGzipBelow10MiB']:raise SystemExit('Worker exceeds requested compressed size allowance.')
(HERE/'asset-manifest.json').write_text(json.dumps(summary,indent=2)+'\n',encoding='utf8')
print(json.dumps({key:summary[key] for key in ['status','releaseSha256','workerBytes','workerGzipBytes','workerGzipBelow10MiB']}))
