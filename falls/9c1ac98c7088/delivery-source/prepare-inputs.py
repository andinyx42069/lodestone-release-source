"""Prepare checksum-verified public inputs for this exact Falls wrapper version."""
from pathlib import Path
import hashlib, io, json, os, urllib.parse, urllib.request, zipfile

ROOT=Path(__file__).resolve().parent
HERE=ROOT/'hover-video-2026-11-22/falls-header-wrapper-proposal'
CANDIDATE=ROOT/'hover-video-2026-11-22/candidate-falls'

def fs(p):
    p=Path(p);prefix=chr(92)*2+'?'+chr(92)
    return p if os.name!='nt' or str(p).startswith(prefix) else Path(prefix+str(p.resolve()))

MANIFEST=json.loads(fs(HERE/'asset-manifest.json').read_text(encoding='utf8'))
ALLOWED_MAIN='https://lodestoneclinicalsystems.com'

def sha(data):return hashlib.sha256(data).hexdigest()

def local(item):
    name='index.html' if item['path']=='/' else item['path'].lstrip('/')
    relative=Path(name)
    if relative.is_absolute() or '..' in relative.parts:raise ValueError('Unsafe manifest path')
    return CANDIDATE/relative

def valid(data,item):return len(data)==item['bytes'] and sha(data)==item['sha256']

def save(item,data):
    if not valid(data,item):raise ValueError('Input digest/size mismatch: '+item['path'])
    path=local(item);fs(path.parent).mkdir(parents=True,exist_ok=True);fs(path).write_bytes(data)

entries=MANIFEST['assets']
for item in entries:
    handling=item['handling']
    if handling=='shared single embedded RELEASE body':continue
    path=local(item)
    if handling=='embedded exact bytes':
        if not fs(path).is_file() or not valid(fs(path).read_bytes(),item):
            raise ValueError('Sealed public input missing or modified; re-extract the source archive: '+item['path'])
        continue
    if handling!='fixed redirect, not embedded':raise ValueError('Unknown source input handling')
    if fs(path).is_file() and valid(fs(path).read_bytes(),item):continue
    url=item['target'];parts=urllib.parse.urlsplit(url)
    if parts.scheme+'://'+parts.netloc!=ALLOWED_MAIN or parts.query or parts.fragment:
        raise ValueError('Unexpected immutable public input URL')
    if not parts.path.startswith(('/source/falls/','/downloads/falls/')):
        raise ValueError('Unexpected immutable public input path')
    request=urllib.request.Request(url,headers={'User-Agent':'Lodestone-public-source-build/1.0','Accept-Encoding':'identity'})
    with urllib.request.urlopen(request,timeout=90) as response:data=response.read(item['bytes']+1)
    save(item,data)

release=next(item for item in entries if item['path']=='/Lodestone_Falls_RELEASE.zip')
with zipfile.ZipFile(io.BytesIO(fs(local(release)).read_bytes())) as archive:
    files=[item for item in archive.infolist() if not item.is_dir()]
    if len(files)!=1 or files[0].filename!='Lodestone_Falls_RELEASE.html':
        raise ValueError('Expected the one-file customer RELEASE ZIP')
    html=archive.read(files[0])
for item in entries:
    if item['handling']=='shared single embedded RELEASE body':save(item,html)
print('Sealed public inputs and immutable software inputs verified; exact HTML prepared.')
