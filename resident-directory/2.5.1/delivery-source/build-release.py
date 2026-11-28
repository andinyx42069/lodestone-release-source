from pathlib import Path
import base64, gzip, hashlib, html, io, json, re, struct, zipfile, os

def extended(value):
    text=str(value)
    return Path("\\\\?\\"+text) if os.name=="nt" and not text.startswith("\\\\?\\") else Path(value)

import argparse
parser=argparse.ArgumentParser(description="Rebuild Resident Directory public delivery without a network connection.")
parser.add_argument('--app-root',type=Path,required=True,help='Extracted application source root after node scripts/build.cjs')
parser.add_argument('--output',type=Path,required=True,help='Directory for the Worker, three ZIPs and generated checksum record')
args=parser.parse_args()
HERE=extended(Path(__file__).resolve().parent)
APP=extended(args.app_root.resolve())
OUT=extended(args.output.resolve())

def sha(data): return hashlib.sha256(data).hexdigest()
def zipped(entries,method=zipfile.ZIP_DEFLATED):
    buffer=io.BytesIO()
    with zipfile.ZipFile(buffer,'w',zipfile.ZIP_DEFLATED,compresslevel=9) as archive:
        for name,data in sorted(entries.items()):
            info=zipfile.ZipInfo(name,date_time=(2026,11,26,0,0,0))
            archive.writestr(info,data,compress_type=method,compresslevel=9)
    return buffer.getvalue()

release=(APP/'dist/Resident_Directory_RELEASE.html').read_bytes()
build=json.loads((APP/'dist/build-info.json').read_text())
assert build['version']=='2.5.1'
assert sha(release)==build['releaseSha256']
assert release==(APP/'dist/index.html').read_bytes()
source={}
for folder in ['src','vendor','scripts','test','docs']:
    for file in (APP/folder).rglob('*'):
        if not file.is_file() or any(p in ['artifacts','results','node_modules','__pycache__'] for p in file.relative_to(APP).parts): continue
        source[file.relative_to(APP).as_posix()]=file.read_bytes()
for name in ['README.md','LICENSE','package.json','LODESTONE-STYLE.md','.gitignore','AGENTS.md']:
    if (APP/name).exists():source[name]=(APP/name).read_bytes()
source_zip=zipped(source)
# The delivery archive contains preferred source, without final output hashes.
# Recreating its own three fixed-name inputs avoids a self-referential checksum.
delivery_names=('README.md','build-release.py','wrangler.toml')
delivery_source=zipped({name:(HERE/name).read_bytes() for name in delivery_names})
sample=(APP/'test/fixtures/Lodestone-Commons-Admission-Record.pdf').read_bytes()
download_entries={'Resident_Directory_RELEASE.html':release,'source.zip':source_zip,'LICENSE':(APP/'LICENSE').read_bytes(),'Lodestone-Commons-Admission-Record.pdf':sample,'delivery-source.zip':delivery_source}
# Reuse the already embedded files when constructing the downloadable archive.
# Stored ZIP entries avoid embedding the HTML and source ZIP a second time.
download=zipped(download_entries,zipfile.ZIP_STORED)
download_parts=[]
cursor=0
with zipfile.ZipFile(io.BytesIO(download)) as archive:
    for entry in sorted(archive.infolist(),key=lambda value:value.header_offset):
        assert entry.compress_type==zipfile.ZIP_STORED
        filename_bytes,extra_bytes=struct.unpack_from('<HH',download,entry.header_offset+26)
        start=entry.header_offset+30+filename_bytes+extra_bytes
        download_parts.extend([{'base64':base64.b64encode(download[cursor:start]).decode()},{'ref':entry.filename}])
        assert download[start:start+entry.file_size]==download_entries[entry.filename]
        cursor=start+entry.file_size
download_parts.append({'base64':base64.b64encode(download[cursor:]).decode()})
assert b''.join(download_entries[part['ref']] if 'ref'in part else base64.b64decode(part['base64']) for part in download_parts)==download
OUT.mkdir(parents=True,exist_ok=True)
(OUT/'source.zip').write_bytes(source_zip)
(OUT/'delivery-source.zip').write_bytes(delivery_source)
(OUT/'Resident_Directory_RELEASE.zip').write_bytes(download)
assets={
 '/delivery-source.zip':{'type':'application/zip','name':'Resident_Directory_delivery_source.zip','base64':base64.b64encode(delivery_source).decode()},
 '/source.zip':{'type':'application/zip','name':'Resident_Directory_source.zip','base64':base64.b64encode(source_zip).decode()},
 '/Lodestone-Commons-Admission-Record.pdf':{'type':'application/pdf','name':'Lodestone-Commons-Admission-Record.pdf','base64':base64.b64encode(sample).decode()},
 '/LODESTONE-STYLE.md':{'type':'text/plain; charset=utf-8','base64':base64.b64encode((APP/'LODESTONE-STYLE.md').read_bytes()).decode()},
 '/COUNTY-DATA.md':{'type':'text/plain; charset=utf-8','base64':base64.b64encode((APP/'docs/COUNTY-DATA.md').read_bytes()).decode()},
 '/build-info.json':{'type':'application/json; charset=utf-8','base64':base64.b64encode((APP/'dist/build-info.json').read_bytes()).decode()}
}
release_text=release.decode('utf8')
csp=html.unescape(re.search(r'http-equiv="Content-Security-Policy" content="([^"]+)"',release_text).group(1))+"; frame-ancestors 'none'"
headers={'content-security-policy':csp,'strict-transport-security':'max-age=31536000','x-content-type-options':'nosniff','referrer-policy':'no-referrer','x-frame-options':'DENY','cache-control':'no-store, no-transform','permissions-policy':'camera=(), microphone=(), geolocation=()','x-robots-tag':'noindex, nofollow, noarchive'}
headers.pop('x-robots-tag')
worker=('''// Public Resident Directory release. No report uploads, storage or upstream requests.
const HTML='''+json.dumps(release_text,ensure_ascii=False)+''';
const BODY=new TextEncoder().encode(HTML);
const EMBEDDED='''+json.dumps(assets,separators=(',',':'))+''';
const ASSETS=new Map(Object.entries(EMBEDDED).map(([path,a])=>[path,{...a,bytes:Uint8Array.from(atob(a.base64),c=>c.charCodeAt(0))}]));
const ZIP_INPUTS=new Map([['Resident_Directory_RELEASE.html',BODY],['source.zip',ASSETS.get('/source.zip').bytes],['delivery-source.zip',ASSETS.get('/delivery-source.zip').bytes],['Lodestone-Commons-Admission-Record.pdf',ASSETS.get('/Lodestone-Commons-Admission-Record.pdf').bytes],['LICENSE',Uint8Array.from(atob('''+json.dumps(base64.b64encode(download_entries['LICENSE']).decode())+'''),c=>c.charCodeAt(0))]]);
const ZIP_PARTS='''+json.dumps(download_parts,separators=(',',':'))+''';
const DOWNLOAD=new Uint8Array('''+str(len(download))+''');let offset=0;
for(const part of ZIP_PARTS){const bytes=part.ref?ZIP_INPUTS.get(part.ref):Uint8Array.from(atob(part.base64),c=>c.charCodeAt(0));DOWNLOAD.set(bytes,offset);offset+=bytes.byteLength;}
if(offset!==DOWNLOAD.byteLength)throw Error('Invalid bundled download assembly.');
ASSETS.set('/Resident_Directory_RELEASE.zip',{type:'application/zip',name:'Resident_Directory_RELEASE.zip',bytes:DOWNLOAD});
const HEADERS='''+json.dumps(headers,separators=(',',':'))+''';
function reply(request,body,status,type,extra={}){const size=typeof body==='string'?new TextEncoder().encode(body).byteLength:body?.byteLength||0;return new Response(request.method==='HEAD'?null:body,{status,headers:{...HEADERS,'content-type':type,'content-length':String(size),...extra}});}
export default {fetch(request){
 if(!['GET','HEAD'].includes(request.method))return reply(request,'Method not allowed.',405,'text/plain; charset=utf-8',{'allow':'GET, HEAD'});
 const path=new URL(request.url).pathname;
 if(['/', '/index.html','/app.html','/Resident_Directory_RELEASE.html','/Admission_Record_Parser_RELEASE.html'].includes(path))return reply(request,BODY,200,'text/html; charset=utf-8');
 if(path==='/robots.txt')return reply(request,'User-agent: *\\nAllow: /\\n',200,'text/plain; charset=utf-8');
 const asset=ASSETS.get(path==='/Admission_Record_Parser_RELEASE.zip'?'/Resident_Directory_RELEASE.zip':path);if(asset)return reply(request,asset.bytes,200,asset.type,asset.name?{'content-disposition':'attachment; filename="'+asset.name+'"'}:{});
 return reply(request,'Page not found.',404,'text/plain; charset=utf-8');
}};
''').encode('utf8')
OUT.mkdir(parents=True,exist_ok=True)
(OUT/'index.js').write_bytes(worker)
record={**build,'target':'public Resident Directory delivery','workerSha256':sha(worker),'workerBytes':len(worker),'workerGzipBytes':len(gzip.compress(worker,mtime=0)),'sourceZipSha256':sha(source_zip),'deliverySourceZipSha256':sha(delivery_source),'deliverySourceZipBytes':len(delivery_source),'deliverySourceEntries':len(delivery_names),'downloadZipSha256':sha(download),'downloadZipBytes':len(download),'downloadAssembly':'Stored ZIP members reuse the identical embedded HTML, app-source, delivery-source, sample and license bytes','styleGuideSha256':sha((APP/'LODESTONE-STYLE.md').read_bytes()),'sourceEntries':len(source)}
assert len(source)==90
assert record['workerGzipBytes']<10*1024*1024
(OUT/'package-record.json').write_text(json.dumps(record,indent=2)+'\n',encoding='utf8')
print(json.dumps({k:record[k] for k in ['version','releaseSha256','workerSha256','sourceZipSha256','deliverySourceZipSha256','downloadZipSha256','sourceEntries','deliverySourceEntries']}))
