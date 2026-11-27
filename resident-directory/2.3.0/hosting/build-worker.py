"""Reproduce the released HTTP Worker and download from this source snapshot.

Run `node scripts/build.cjs` from the snapshot first, then this script.
Python 3.10+ and the standard library suffice. No network or package install.
"""
from pathlib import Path
import base64, hashlib, io, json, os, re, zipfile

def io_path(value):
    name = str(Path(value).resolve())
    return Path('\\\\?\\' + name) if os.name == 'nt' and not name.startswith('\\\\?\\') else Path(name)

HERE = io_path(Path(__file__).parent)
APP = HERE.parent
sha = lambda data: hashlib.sha256(data).hexdigest()

def fail(message):
    raise SystemExit(message)

def safe_file(name):
    parts = name.split('/')
    if not name or name.startswith('/') or any(p in ('', '.', '..', '.git', 'node_modules') or ':' in p for p in parts):
        fail('Invalid snapshot input path.')
    path = APP.joinpath(*parts)
    if not path.is_file() or path.is_symlink():
        fail('Missing regular snapshot input: ' + name)
    return path

recipe = json.loads((HERE / 'recipe.json').read_text(encoding='utf-8'))
if recipe['formatVersion'] != 1:
    fail('Unsupported delivery recipe.')

# The app ZIP contains only the explicitly listed application-source inputs.
# Adding this hosting directory never changes that matching offline source ZIP.
stream = io.BytesIO()
with zipfile.ZipFile(stream, 'w', compression=zipfile.ZIP_DEFLATED, compresslevel=9) as archive:
    for row in recipe['sourceEntries']:
        data = safe_file(row['name']).read_bytes()
        if sha(data) != row['sha256'] or len(data) != row['bytes']:
            fail('Application source changed: ' + row['name'])
        info = zipfile.ZipInfo(row['name'], date_time=tuple(row['dateTime']))
        for field in ('compress_type', 'create_system', 'create_version', 'extract_version', 'flag_bits', 'volume', 'internal_attr', 'external_attr'):
            setattr(info, field, row[field])
        info.comment = base64.b64decode(row['commentBase64'])
        info.extra = base64.b64decode(row['extraBase64'])
        archive.writestr(info, data, compress_type=info.compress_type, compresslevel=9)
source = stream.getvalue()
if sha(source) != recipe['sourceZipSha256']:
    fail('The reconstructed application-source ZIP does not match the release.')

html = safe_file('dist/Resident_Directory_RELEASE.html').read_bytes()
if sha(html) != recipe['releaseSha256']:
    fail('Build the matching application release before delivery packaging.')

embedded = {}
for route, row in recipe['assets'].items():
    data = source if row['input'] == '@source.zip' else safe_file(row['input']).read_bytes()
    if sha(data) != row['sha256']:
        fail('Delivery asset mismatch: ' + route)
    asset = dict(row['metadata'])
    asset['base64'] = base64.b64encode(data).decode('ascii')
    embedded[route] = asset

template = (HERE / 'runtime-template.js').read_text(encoding='utf-8')
if template.count('@@HTML_LITERAL@@') != 1 or template.count('@@ASSETS_LITERAL@@') != 1:
    fail('Invalid HTTP delivery template.')
worker = template.replace('@@HTML_LITERAL@@', json.dumps(html.decode('utf-8'), ensure_ascii=False)).replace('@@ASSETS_LITERAL@@', json.dumps(embedded, separators=(',', ':'))).encode('utf-8')
if sha(worker) != recipe['workerSha256']:
    fail('The rebuilt HTTP Worker does not match the release.')

# Download headers and central directory are fixed recipe bytes. File payloads
# are the same verified application/source/sample/license bytes used above.
match = re.search(r'^const ZIP_PARTS=(.+);$', template, flags=re.M)
if not match:
    fail('Missing download assembly recipe.')
parts = json.loads(match[1])
inputs = {'Resident_Directory_RELEASE.html': html, 'source.zip': source,
          'Lodestone-Commons-Admission-Record.pdf': safe_file('test/fixtures/Lodestone-Commons-Admission-Record.pdf').read_bytes(),
          'LICENSE': safe_file('LICENSE').read_bytes()}
download = b''.join(inputs[part['ref']] if 'ref' in part else base64.b64decode(part['base64']) for part in parts)
if sha(download) != recipe['downloadZipSha256']:
    fail('The rebuilt offline download does not match the release.')

out = HERE / 'dist'
out.mkdir(exist_ok=True)
(out / 'index.js').write_bytes(worker)
(out / 'source.zip').write_bytes(source)
(out / 'Resident_Directory_RELEASE.zip').write_bytes(download)
print(json.dumps({'passed': True, 'version': recipe['version'], 'releaseSha256': sha(html),
                  'sourceZipSha256': sha(source), 'downloadZipSha256': sha(download),
                  'workerSha256': sha(worker), 'sourceEntries': len(recipe['sourceEntries']),
                  'networkRequests': 0}))
