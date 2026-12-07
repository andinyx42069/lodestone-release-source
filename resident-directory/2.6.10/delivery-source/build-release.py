"""Build Resident Directory HTTP delivery and the offline app without networking."""
from pathlib import Path
import argparse, base64, gzip, hashlib, html, io, json, os, re, struct, zipfile

def extended(value):
    text = str(value)
    return Path('\\\\?\\' + text) if os.name == 'nt' and not text.startswith('\\\\?\\') else Path(value)

parser = argparse.ArgumentParser(description=__doc__)
parser.add_argument('--app-root', type=Path, required=True)
parser.add_argument('--output', type=Path, required=True)
parser.add_argument('--audience', choices=('private', 'public'), default='public')
args = parser.parse_args()
APP, OUT = extended(args.app_root.resolve()), extended(args.output.resolve())
sha = lambda data: hashlib.sha256(data).hexdigest()
release = (APP / 'dist/Resident_Directory_RELEASE.html').read_bytes()
build = json.loads((APP / 'dist/build-info.json').read_text(encoding='utf8'))
assert sha(release) == build['releaseSha256']
assert build.get('audience') == args.audience, 'Build the app with the same --audience before delivery packaging.'
assert release == (APP / 'dist/index.html').read_bytes()
version = build['version']
assert re.fullmatch(r'\d+\.\d+\.\d+', version)
source_url = 'https://github.com/andinyx42069/lodestone-release-source/tree/main/resident-directory/' + version + '/'
sample = (APP / 'test/fixtures/Lodestone-Commons-Admission-Record.pdf').read_bytes()
license_bytes = (APP / 'LICENSE').read_bytes()
download_entries = {'Resident_Directory_RELEASE.html': release, 'LICENSE': license_bytes, 'Lodestone-Commons-Admission-Record.pdf': sample}
buffer = io.BytesIO()
with zipfile.ZipFile(buffer, 'w', compression=zipfile.ZIP_STORED) as archive:
    for name, data in sorted(download_entries.items()):
        archive.writestr(zipfile.ZipInfo(name, date_time=(2026, 11, 28, 0, 0, 0)), data)
download = buffer.getvalue()
parts, cursor = [], 0
with zipfile.ZipFile(io.BytesIO(download)) as archive:
    for entry in sorted(archive.infolist(), key=lambda item: item.header_offset):
        assert entry.compress_type == zipfile.ZIP_STORED
        filename_bytes, extra_bytes = struct.unpack_from('<HH', download, entry.header_offset + 26)
        start = entry.header_offset + 30 + filename_bytes + extra_bytes
        parts.extend([{'base64': base64.b64encode(download[cursor:start]).decode()}, {'ref': entry.filename}])
        assert download[start:start + entry.file_size] == download_entries[entry.filename]
        cursor = start + entry.file_size
parts.append({'base64': base64.b64encode(download[cursor:]).decode()})
assert b''.join(download_entries[part['ref']] if 'ref' in part else base64.b64decode(part['base64']) for part in parts) == download
assets = {
    '/Lodestone-Commons-Admission-Record.pdf': {'type': 'application/pdf', 'name': 'Lodestone-Commons-Admission-Record.pdf', 'base64': base64.b64encode(sample).decode()},
    '/LODESTONE-STYLE.md': {'type': 'text/plain; charset=utf-8', 'base64': base64.b64encode((APP / 'LODESTONE-STYLE.md').read_bytes()).decode()},
    '/COUNTY-DATA.md': {'type': 'text/plain; charset=utf-8', 'base64': base64.b64encode((APP / 'docs/COUNTY-DATA.md').read_bytes()).decode()},
    '/build-info.json': {'type': 'application/json; charset=utf-8', 'base64': base64.b64encode((APP / 'dist/build-info.json').read_bytes()).decode()}
}
release_text = release.decode('utf8')
csp = html.unescape(re.search(r'http-equiv="Content-Security-Policy" content="([^"]+)"', release_text).group(1)) + "; frame-ancestors 'none'"
headers = {'content-security-policy': csp, 'strict-transport-security': 'max-age=31536000', 'x-content-type-options': 'nosniff', 'referrer-policy': 'no-referrer', 'x-frame-options': 'DENY', 'cache-control': 'no-store, no-transform', 'permissions-policy': 'camera=(), microphone=(), geolocation=()'}
if args.audience == 'private':
    headers['x-robots-tag'] = 'noindex, nofollow, noarchive'
resource_spec = json.loads((APP / 'delivery-source/resources-manifest.json').read_bytes())
resource_known = {row['file']: row for row in resource_spec['files']}
resource_documents = {}
resource_types = {'.pdf':'application/pdf','.txt':'text/plain; charset=utf-8','.mp4':'video/mp4','.vtt':'text/vtt; charset=utf-8'}
for resource_file in sorted((APP / 'resources').iterdir(), key=lambda f:f.name):
    assert resource_file.is_file() and not resource_file.is_symlink(), 'Resources must be ordinary files'
    resource_bytes = resource_file.read_bytes()
    if resource_file.name in resource_known:
        expected = resource_known[resource_file.name]
        assert len(resource_bytes) == expected['bytes'] and sha(resource_bytes) == expected['sha256']
    else:
        resource_documents['/resources/' + resource_file.name] = {'asset':'/resource-files/' + resource_file.name,'bytes':len(resource_bytes),'type':resource_types.get(resource_file.suffix.lower(),'application/octet-stream')}
    resource_target = OUT / 'client/resource-files' / resource_file.name
    resource_target.parent.mkdir(parents=True, exist_ok=True)
    resource_target.write_bytes(resource_bytes)
for resource_name in resource_known:
    assert (OUT / 'client/resource-files' / resource_name).is_file()
media_headers = ['/resource-files/*', '  ! ETag', '  ! Last-Modified']
for key, value in headers.items():
    assert '\n' not in key + value and '\r' not in key + value
    media_headers.append('  ' + key + ': ' + value)
(OUT / 'client/_headers').write_text('\n'.join(media_headers) + '\n', encoding='utf8')
resource_handler = 'const RESOURCE_DOCUMENTS = Object.freeze(' + json.dumps(resource_documents,separators=(',',':')) + ');\n' + (APP / 'delivery-source/resources-worker.js').read_text(encoding='utf8')
redirects = {route: source_url for route in ['/source.zip', '/delivery-source.zip', '/Resident_Directory_source.zip', '/Resident_Directory_delivery_source.zip', '/Admission_Record_Parser_source.zip']}
worker = ('''// Resident Directory delivery. No report uploads, storage or upstream requests.
const HTML=''' + json.dumps(release_text, ensure_ascii=False) + ''';
const BODY=new TextEncoder().encode(HTML);
const EMBEDDED=''' + json.dumps(assets, separators=(',', ':')) + ''';
const ASSETS=new Map(Object.entries(EMBEDDED).map(([path,a])=>[path,{...a,bytes:Uint8Array.from(atob(a.base64),c=>c.charCodeAt(0))}]));
const ZIP_INPUTS=new Map([['Resident_Directory_RELEASE.html',BODY],['Lodestone-Commons-Admission-Record.pdf',ASSETS.get('/Lodestone-Commons-Admission-Record.pdf').bytes],['LICENSE',Uint8Array.from(atob(''' + json.dumps(base64.b64encode(license_bytes).decode()) + '''),c=>c.charCodeAt(0))]]);
const ZIP_PARTS=''' + json.dumps(parts, separators=(',', ':')) + ''';
const DOWNLOAD=new Uint8Array(''' + str(len(download)) + ''');let offset=0;
for(const part of ZIP_PARTS){const bytes=part.ref?ZIP_INPUTS.get(part.ref):Uint8Array.from(atob(part.base64),c=>c.charCodeAt(0));DOWNLOAD.set(bytes,offset);offset+=bytes.byteLength;}
if(offset!==DOWNLOAD.byteLength)throw Error('Invalid bundled download assembly.');
ASSETS.set('/Resident_Directory_RELEASE.zip',{type:'application/zip',name:'Resident_Directory_RELEASE.zip',bytes:DOWNLOAD});
const HEADERS=''' + json.dumps(headers, separators=(',', ':')) + ''';
const SOURCE_REDIRECTS=''' + json.dumps(redirects, separators=(',', ':')) + ''';
function reply(request,body,status,type,extra={}){const size=typeof body==='string'?new TextEncoder().encode(body).byteLength:body?.byteLength||0;return new Response(request.method==='HEAD'?null:body,{status,headers:{...HEADERS,'content-type':type,'content-length':String(size),...extra}});}
''' + resource_handler + '''
export default {async fetch(request,env){
 if(!['GET','HEAD'].includes(request.method))return reply(request,'Method not allowed.',405,'text/plain; charset=utf-8',{'allow':'GET, HEAD'});
 const path=new URL(request.url).pathname;
 const resource=await respondResource(request,env,path,HEADERS);if(resource)return resource;
 if(Object.hasOwn(SOURCE_REDIRECTS,path))return reply(request,'',302,'text/plain; charset=utf-8',{'location':SOURCE_REDIRECTS[path]});
 if(['/', '/index.html','/app.html','/Resident_Directory_RELEASE.html','/Admission_Record_Parser_RELEASE.html'].includes(path))return reply(request,BODY,200,'text/html; charset=utf-8');
 if(path==='/robots.txt')return reply(request,''' + json.dumps('User-agent: *\nDisallow: /\n' if args.audience == 'private' else 'User-agent: *\nAllow: /\n') + ''',200,'text/plain; charset=utf-8');
 const asset=ASSETS.get(path==='/Admission_Record_Parser_RELEASE.zip'?'/Resident_Directory_RELEASE.zip':path);if(asset)return reply(request,asset.bytes,200,asset.type,asset.name?{'content-disposition':'attachment; filename="'+asset.name+'"'}:{});
 return reply(request,'Page not found.',404,'text/plain; charset=utf-8');
}};
''').encode('utf8')
OUT.mkdir(parents=True, exist_ok=True)
(OUT / 'index.js').write_bytes(worker)
(OUT / 'Resident_Directory_RELEASE.zip').write_bytes(download)
record = {**build, 'target': args.audience + ' Resident Directory delivery', 'sourceUrl': source_url, 'sourceZipRoutes': 'Redirects only; no source ZIP payloads', 'sourceRedirects': redirects, 'headers': headers, 'resources': resource_spec, 'workerSha256': sha(worker), 'workerBytes': len(worker), 'workerGzipBytes': len(gzip.compress(worker, mtime=0)), 'downloadZipSha256': sha(download), 'downloadZipBytes': len(download), 'downloadEntries': sorted(download_entries)}
assert record['workerGzipBytes'] < 10 * 1024 * 1024
(OUT / 'package-record.json').write_text(json.dumps(record, indent=2) + '\n', encoding='utf8')
print(json.dumps({key: record[key] for key in ['version', 'releaseSha256', 'workerSha256', 'downloadZipSha256', 'sourceUrl']}))
