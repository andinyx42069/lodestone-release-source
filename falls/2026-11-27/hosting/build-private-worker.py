"""Build public or private Falls delivery from the same editable Master.

No installation or network access is needed. Unchanged upstream dependency
archives are linked with exact checksums, rather than embedded in the Worker.
"""
from pathlib import Path
import argparse,base64,contextlib,gzip,hashlib,html,io,json,os,re,runpy,struct,zipfile

def xp(value):
 text=str(Path(value).resolve())
 return Path('\\\\?\\'+text) if os.name=='nt' and not text.startswith('\\\\?\\') else Path(text)

parser=argparse.ArgumentParser(description=__doc__)
parser.add_argument('--output',type=Path,required=True)
parser.add_argument('--audience',choices=('public','private'),default='private')
args=parser.parse_args()
APP=xp(Path(__file__).resolve().parent.parent)
OUT=xp(args.output)
INPUTS=json.loads((APP/'hosting/delivery-inputs.json').read_text(encoding='utf8'))
sha=lambda data:hashlib.sha256(data).hexdigest()
def zipped(entries,method=zipfile.ZIP_DEFLATED):
 buffer=io.BytesIO()
 with zipfile.ZipFile(buffer,'w',compression=method,compresslevel=9 if method==zipfile.ZIP_DEFLATED else None) as z:
  for name,data in sorted(entries.items()):
   info=zipfile.ZipInfo(name,date_time=(2026,11,26,0,0,0));info.external_attr=0o644<<16
   z.writestr(info,data,compress_type=method,compresslevel=9 if method==zipfile.ZIP_DEFLATED else None)
 return buffer.getvalue()

with contextlib.redirect_stdout(io.StringIO()):
 build=runpy.run_path(str(APP/'tools/build.py'),run_name='falls_builder')
 build['publish']();build['check_existing']()
release=(APP/'dist/Lodestone_Falls_RELEASE.html').read_bytes()
manifest=json.loads((APP/'dist/build_manifest.json').read_text(encoding='utf8'))
assert sha(release)==manifest['sha256']['release']
omitted={row['path'] for row in INPUTS['unchangedDependencySources']}
assert len(omitted)==3
for row in INPUTS['unchangedDependencySources']:
 local=APP/row['path']
 if local.exists():assert sha(local.read_bytes())==row['sha256'] and local.stat().st_size==row['bytes']
links={'scope':'Only these three unchanged preferred dependency archives are omitted from the lean source ZIP. The editable app, builder, tests, bundled runtime and notices remain included.','unchangedDependencySources':INPUTS['unchangedDependencySources'],'publicBaselineCompleteSource':INPUTS['publicBaselineCompleteSource'],'networkNeededForAppBuild':False,'networkNeededToObtainOmittedPreferredDependencyArchives':True}
(APP/'DEPENDENCY-SOURCE-LINKS.json').write_text(json.dumps(links,indent=2)+'\n',encoding='utf8')
guidance=('Falls Management System corresponding source\n\nLicense: AGPL-3.0-or-later. Read LICENSE and THIRD-PARTY-NOTICES.txt.\n\n'
 'The Licenses menu opens the notices included in this app.\n'
 'Its editable application is src/Falls_Master.html. Rebuild offline with:\n'
 '  python tools/build.py\n  python tools/build.py --check\n'
 'Expected customer RELEASE SHA256: '+sha(release)+'\n'
 'Public and private acceptance hosts use this same customer RELEASE, not the separate historical testing build.\n\n'
 'This lean archive includes the app, build instructions, bundled runtime, tests and notices.\n'
 'Three unchanged compressed preferred dependency-source archives are supplied by public main links and exact checksums in DEPENDENCY-SOURCE-LINKS.json.\n'
 'They are not embedded in this archive. They are not required to rebuild the app HTML or its HTTP delivery.\n'
 'Download them to their listed upstream/ paths if you need the unchanged preferred dependency source or want to run tools/package-source.py.\n\n'
 'Rebuild this private HTTP delivery and current offline kit with:\n'
 '  python hosting/build-private-worker.py --audience public --output rebuilt-delivery\n'
 'Use --audience private for the separate owner-private acceptance host. The legacy builder filename is retained.\n'
 'The builder writes index.js, the matching lean source ZIP and current RELEASE ZIP.\n'
 'No package installation, report file, credential, storage binding or network call is needed.\n'
 'The public app opens without an app account. The separate private acceptance host uses owner sign-in supplied outside this Worker; an offline copy does not inherit that sign-in.\n')
(APP/'BUILD-SOURCE.txt').write_text(guidance,encoding='utf8',newline='\n')
source={}
for file in APP.rglob('*'):
 if not file.is_file():continue
 name=file.relative_to(APP).as_posix()
 if any(part in ('dist','node_modules','test-results','__pycache__','.git') for part in file.relative_to(APP).parts) or name in omitted or name=='SOURCE-MANIFEST.json':continue
 source[name]=file.read_bytes()
source_manifest={'application':'Falls Management System','license':'AGPL-3.0-or-later','releaseSha256':sha(release),'masterSha256':manifest['master_sha256'],'scope':'Current Falls release source. Unchanged preferred dependency archives are linked explicitly, not included in this lean archive.','omittedUnchangedDependencyArchives':sorted(omitted),'dependencySourceLinks':'DEPENDENCY-SOURCE-LINKS.json','files':{name:{'bytes':len(data),'sha256':sha(data)} for name,data in sorted(source.items())}}
source['SOURCE-MANIFEST.json']=(json.dumps(source_manifest,indent=2)+'\n').encode()
(APP/'SOURCE-MANIFEST.json').write_bytes(source['SOURCE-MANIFEST.json'])
source_zip=zipped({'falls-source/'+name:data for name,data in source.items()})
source_route='/source/falls/2026-11-27/falls-source.zip'
kit_entries={'Lodestone_Falls_RELEASE.html':release,'source/falls/2026-11-27/falls-source.zip':source_zip,'LICENSE':(APP/'LICENSE').read_bytes(),'BUILD-SOURCE.txt':guidance.encode()}
download=zipped(kit_entries,zipfile.ZIP_STORED)
parts=[];cursor=0
with zipfile.ZipFile(io.BytesIO(download)) as z:
 for entry in sorted(z.infolist(),key=lambda e:e.header_offset):
  assert entry.compress_type==zipfile.ZIP_STORED
  n,x=struct.unpack_from('<HH',download,entry.header_offset+26);start=entry.header_offset+30+n+x
  parts.extend([{'base64':base64.b64encode(download[cursor:start]).decode()},{'ref':entry.filename}]);assert download[start:start+entry.file_size]==kit_entries[entry.filename];cursor=start+entry.file_size
parts.append({'base64':base64.b64encode(download[cursor:]).decode()})
assert b''.join(kit_entries[p['ref']] if 'ref' in p else base64.b64decode(p['base64']) for p in parts)==download
assets=json.loads(json.dumps(INPUTS['assets']))
source_b64=base64.b64encode(source_zip).decode()
assets[source_route]={'type':'application/zip','base64':source_b64,'filename':'falls-source.zip'}
build_info=json.loads(base64.b64decode(assets['/build-info.json']['base64']))
build_info.update(applicationSha256=sha(release),masterSha256=manifest['master_sha256'],sourceSnapshotId='2026-11-27-'+manifest['master_sha256'][:12],sourceArchive=source_route,sourceArchiveSha256=sha(source_zip),changes='The sample uses numbered test residents, synthetic IDs, Test User and Lodestone Commons.',sourceCompleteness='Lean current app/build source with exact links to three unchanged preferred dependency-source archives.')
assets['/build-info.json']={'type':'application/json; charset=utf-8','base64':base64.b64encode((json.dumps(build_info,indent=2)+'\n').encode()).decode()}
release_text=release.decode('utf8')
headers=dict(INPUTS['headers'])
if args.audience=='public':headers.pop('x-robots-tag',None)
else:headers['x-robots-tag']='noindex, nofollow'
html_routes=[route for route in INPUTS['htmlRoutes'] if args.audience=='private' or route!='/prototype.html']
headers['content-security-policy']=html.unescape(re.search(r'http-equiv="Content-Security-Policy" content="([^"]+)"',release_text)[1])+"; frame-ancestors 'none'"
worker=('''// Falls customer RELEASE delivery. No report uploads or upstream fetches.
const HTML = '''+json.dumps(release_text,ensure_ascii=False)+''';
const HTML_BYTES = new TextEncoder().encode(HTML);
const HTML_ROUTES = new Set('''+json.dumps(html_routes)+''');
const EMBEDDED_ASSETS = '''+json.dumps(assets,separators=(',',':'))+''';
const ASSETS = new Map(Object.entries(EMBEDDED_ASSETS).map(([path,a])=>[path,{...a,bytes:Uint8Array.from(atob(a.base64),c=>c.charCodeAt(0))}]));
const ZIP_INPUTS = new Map([['Lodestone_Falls_RELEASE.html',HTML_BYTES],['source/falls/2026-11-27/falls-source.zip',ASSETS.get('''+json.dumps(source_route)+''').bytes],['LICENSE',Uint8Array.from(atob('''+json.dumps(base64.b64encode(kit_entries['LICENSE']).decode())+'''),c=>c.charCodeAt(0))],['BUILD-SOURCE.txt',Uint8Array.from(atob('''+json.dumps(base64.b64encode(guidance.encode()).decode())+'''),c=>c.charCodeAt(0))]]);
const ZIP_PARTS = '''+json.dumps(parts,separators=(',',':'))+''';
const DOWNLOAD = new Uint8Array('''+str(len(download))+''');let offset=0;
for(const part of ZIP_PARTS){const bytes=part.ref?ZIP_INPUTS.get(part.ref):Uint8Array.from(atob(part.base64),c=>c.charCodeAt(0));DOWNLOAD.set(bytes,offset);offset+=bytes.byteLength;}
if(offset!==DOWNLOAD.byteLength)throw Error('Invalid current release ZIP assembly.');
const REDIRECTS = '''+json.dumps(INPUTS['redirects'],separators=(',',':'))+''';
const SECURITY_HEADERS = '''+json.dumps(headers,separators=(',',':'))+''';
function respond(request,body,status,type,extra={}){const length=body==null?0:typeof body==='string'?new TextEncoder().encode(body).byteLength:body.byteLength;return new Response(request.method==='HEAD'?null:body,{status,headers:{...SECURITY_HEADERS,'content-type':type,'content-length':String(length),...extra}});}
export default {fetch(request){
 if(request.method!=='GET'&&request.method!=='HEAD')return respond(request,'Method not allowed.',405,'text/plain; charset=utf-8',{allow:'GET, HEAD'});
 const path=new URL(request.url).pathname;
 if(HTML_ROUTES.has(path))return respond(request,HTML_BYTES,200,'text/html; charset=utf-8');
 if(path==='/source/falls-dev-licenses-source.zip')return respond(request,null,301,'application/zip',{location:'/source/falls/2026-11-27/falls-source.zip'});
 if(path==='/Lodestone_Falls_RELEASE.zip')return respond(request,DOWNLOAD,200,'application/zip',{'content-disposition':'attachment; filename="Lodestone_Falls_RELEASE.zip"'});
 if(Object.hasOwn(REDIRECTS,path))return respond(request,null,302,'application/zip',{location:REDIRECTS[path]});
 const asset=ASSETS.get(path);if(asset)return respond(request,asset.bytes,200,asset.type,asset.filename?{'content-disposition':'attachment; filename="'+asset.filename+'"'}:{});
 return respond(request,'Page not found.',404,'text/plain; charset=utf-8');
}};
''').encode('utf8')
compressed=len(gzip.compress(worker,compresslevel=9,mtime=0));assert compressed<10*1024*1024,compressed
OUT.mkdir(parents=True,exist_ok=True)
for name,data in [('index.js',worker),('falls-source.zip',source_zip),('Lodestone_Falls_RELEASE.zip',download)]: (OUT/name).write_bytes(data)
record={'application':'Falls Management System','target':('public Falls customer RELEASE' if args.audience=='public' else 'owner-private dev customer RELEASE acceptance'),'audience':args.audience,'masterSha256':manifest['master_sha256'],'releaseSha256':sha(release),'releaseBytes':len(release),'workerSha256':sha(worker),'workerBytes':len(worker),'workerGzipBytes':compressed,'workerGzipLimitBytes':10*1024*1024,'sourceZipSha256':sha(source_zip),'sourceZipBytes':len(source_zip),'sourceEntries':len(source),'sourceRoute':source_route,'downloadZipSha256':sha(download),'downloadZipBytes':len(download),'downloadMembers':list(kit_entries),'headers':headers,'htmlRoutes':html_routes,'unchangedDependencySources':INPUTS['unchangedDependencySources'],'preferredDependencyArchivesBundled':False,'dependencySourceLinks':'DEPENDENCY-SOURCE-LINKS.json','preservedHistoricalRedirects':INPUTS['redirects'],'currentDevDownloadOverridesPriorPublicRedirect':True,'originalAssets':list(INPUTS['assets']),'assetChanged':['/build-info.json'],'noPublicPublication':args.audience=='private'}
(OUT/'package-record.json').write_text(json.dumps(record,indent=2)+'\n',encoding='utf8')
print(json.dumps({k:record[k] for k in ('masterSha256','releaseSha256','workerSha256','workerGzipBytes','sourceZipBytes','sourceEntries','downloadZipBytes','preferredDependencyArchivesBundled')}))
