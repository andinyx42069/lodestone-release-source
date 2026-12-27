"""Build the customer Falls app and offline download with versioned GitHub source.

No installation or network access is needed. Preferred third-party source is
available from the exact upstream references in DEPENDENCY-SOURCE-LINKS.json.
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
SOURCE_URL=INPUTS['sourceFolderUrl']
assert re.fullmatch(r'https://github\.com/andinyx42069/lodestone-release-source/tree/main/falls/\d{4}-\d{2}-\d{2}(?:-(?:incident-columns|note-names|follow-up-panel|open-items-building|resources-batch2|verification-name|four-page-layout|pcc-compatibility|moved-card-headings|video-refresh|audit-trail-dates|comparisons|final-audit|upgrade-safety|older-file-notice|resident-identity|name-history|unreadable-files|clinical-follow-up))?',SOURCE_URL)
sha=lambda data:hashlib.sha256(data).hexdigest()
def zipped(entries):
 buffer=io.BytesIO()
 with zipfile.ZipFile(buffer,'w',compression=zipfile.ZIP_STORED) as z:
  for name,data in sorted(entries.items()):
   info=zipfile.ZipInfo(name,date_time=(2026,11,28,0,0,0));info.external_attr=0o644<<16
   z.writestr(info,data,compress_type=zipfile.ZIP_STORED)
 return buffer.getvalue()

with contextlib.redirect_stdout(io.StringIO()):
 build=runpy.run_path(str(APP/'tools/build.py'),run_name='falls_builder')
 build['publish']();build['check_existing']()
release=(APP/'dist/Lodestone_Falls_RELEASE.html').read_bytes()
manifest=json.loads((APP/'dist/build_manifest.json').read_text(encoding='utf8'))
assert sha(release)==manifest['sha256']['release']
external={row['path'] for row in INPUTS['unchangedDependencySources']}
assert len(external)==3
for row in INPUTS['unchangedDependencySources']:
 local=APP/row['path']
 if local.exists():assert sha(local.read_bytes())==row['sha256'] and local.stat().st_size==row['bytes']
links={'scope':'The editable app, builder, tests, bundled runtime and notices are versioned plain files on GitHub. These three unchanged third-party preferred-source distributions retain their exact public references and checksums.','sourceFolder':SOURCE_URL,'unchangedDependencySources':INPUTS['unchangedDependencySources'],'publicBaselineCompleteSource':INPUTS['publicBaselineCompleteSource'],'networkNeededForAppBuild':False,'networkNeededToObtainExternalPreferredDependencySources':True}
(APP/'DEPENDENCY-SOURCE-LINKS.json').write_text(json.dumps(links,indent=2)+'\n',encoding='utf8',newline='\n')
guidance=('Falls Management System corresponding source\n\nLicense: AGPL-3.0-or-later. Read LICENSE and THIRD-PARTY-NOTICES.txt.\n\n'
 'The source for this version is on GitHub:\n'+SOURCE_URL+'\n\n'
 'The editable application is src/Falls_Master.html. Rebuild offline with:\n'
 '  python tools/build.py\n  python tools/build.py --check\n'
 'Expected customer RELEASE SHA256: '+sha(release)+'\n\n'
 'Bundled runtime, build instructions, tests and notices are included as plain source files.\n'
 'Exact references and checksums for unchanged third-party preferred source are in DEPENDENCY-SOURCE-LINKS.json.\n'
 'They are not required to rebuild the app HTML or its HTTP delivery.\n\n'
 'Rebuild this HTTP delivery and offline app download with:\n'
 '  python hosting/build-private-worker.py --audience public --output rebuilt-delivery\n'
 'Use --audience private for the separate owner-private acceptance host.\n'
 'The builder writes index.js and Lodestone_Falls_RELEASE.zip, containing the offline app and notices.\n'
 'No package installation, report file, credential, storage binding or network call is needed.\n'
 'The public app opens without an app account. The separate private acceptance host uses owner sign-in supplied outside this Worker; an offline copy does not inherit that sign-in.\n')
(APP/'BUILD-SOURCE.txt').write_text(guidance,encoding='utf8',newline='\n')
source={}
for file in APP.rglob('*'):
 if not file.is_file():continue
 name=file.relative_to(APP).as_posix()
 if any(part in ('dist','node_modules','test-results','test-reports','__pycache__','.git') for part in file.relative_to(APP).parts) or name in external or name=='SOURCE-MANIFEST.json':continue
 assert file.suffix.lower()!='.zip','A source ZIP cannot be included in versioned plain source files.'
 source[name]=file.read_bytes()
source_manifest={'application':'Falls Management System','version':INPUTS['sourceVersion'],'license':'AGPL-3.0-or-later','sourceFolder':SOURCE_URL,'releaseSha256':sha(release),'masterSha256':manifest['master_sha256'],'scope':'Versioned plain corresponding source. Unchanged third-party preferred sources are referenced with exact checksums.','externalPreferredDependencySources':sorted(external),'dependencySourceLinks':'DEPENDENCY-SOURCE-LINKS.json','files':{name:{'bytes':len(data),'sha256':sha(data)} for name,data in sorted(source.items())}}
(APP/'SOURCE-MANIFEST.json').write_text(json.dumps(source_manifest,indent=2)+'\n',encoding='utf8',newline='\n')
kit_entries={'Lodestone_Falls_RELEASE.html':release,'LICENSE':(APP/'LICENSE').read_bytes(),'THIRD-PARTY-NOTICES.txt':(APP/'THIRD-PARTY-NOTICES.txt').read_bytes(),'BUILD-SOURCE.txt':guidance.encode()}
download=zipped(kit_entries)
parts=[];cursor=0
with zipfile.ZipFile(io.BytesIO(download)) as z:
 for entry in sorted(z.infolist(),key=lambda e:e.header_offset):
  assert entry.compress_type==zipfile.ZIP_STORED
  n,x=struct.unpack_from('<HH',download,entry.header_offset+26);start=entry.header_offset+30+n+x
  parts.extend([{'base64':base64.b64encode(download[cursor:start]).decode()},{'ref':entry.filename}]);assert download[start:start+entry.file_size]==kit_entries[entry.filename];cursor=start+entry.file_size
parts.append({'base64':base64.b64encode(download[cursor:]).decode()})
assert b''.join(kit_entries[p['ref']] if 'ref' in p else base64.b64decode(p['base64']) for p in parts)==download
assets=json.loads(json.dumps(INPUTS['assets']))
assert not any(route.lower().endswith('.zip') for route in assets)
build_info=json.loads(base64.b64decode(assets['/build-info.json']['base64']))
build_info.update(applicationSha256=sha(release),masterSha256=manifest['master_sha256'],sourceVersion=INPUTS['sourceVersion'],sourceFolder=SOURCE_URL,changes='Prevent premature verification of scheduled post-fall checks. Keep the approved spelling when earlier names share a report timestamp. Bring file opening errors into view.',sourceCompleteness='Editable app, build scripts, tests, runtime and notices, plus exact preferred third-party source references.')
assets['/build-info.json']={'type':'application/json; charset=utf-8','base64':base64.b64encode((json.dumps(build_info,indent=2)+'\n').encode()).decode()}
headers=dict(INPUTS['headers'])
if args.audience=='public':headers.pop('x-robots-tag',None)
else:headers['x-robots-tag']='noindex, nofollow'
html_routes=[route for route in INPUTS['htmlRoutes'] if args.audience=='private' or route!='/prototype.html']
headers['content-security-policy']=html.unescape(re.search(r'http-equiv="Content-Security-Policy" content="([^"]+)"',release.decode('utf8'))[1])+"; frame-ancestors 'none'"
resource_documents={}
resource_spec=json.loads((APP/'hosting/resources-manifest.json').read_text(encoding='utf8'))
resource_known={row['file']:row for row in resource_spec['files']}
resource_types={'.pdf':'application/pdf','.txt':'text/plain; charset=utf-8','.csv':'text/csv; charset=utf-8','.doc':'application/msword','.docx':'application/vnd.openxmlformats-officedocument.wordprocessingml.document','.xls':'application/vnd.ms-excel','.xlsx':'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet','.png':'image/png','.jpg':'image/jpeg','.jpeg':'image/jpeg','.mp4':'video/mp4','.vtt':'text/vtt; charset=utf-8'}
resource_source=APP/'resources'
if resource_source.exists():
 for resource_file in sorted(resource_source.iterdir(),key=lambda f:f.name):
  if resource_file.is_symlink() or not resource_file.is_file():raise ValueError('Resources must be ordinary files')
  resource_bytes=resource_file.read_bytes()
  if resource_file.name in resource_known:
   expected=resource_known[resource_file.name]
   assert len(resource_bytes)==expected['bytes'] and sha(resource_bytes)==expected['sha256']
  else:
   resource_documents['/resources/'+resource_file.name]={'asset':'/resource-files/'+resource_file.name,'bytes':len(resource_bytes),'type':resource_types.get(resource_file.suffix.lower(),'application/octet-stream')}
  resource_target=OUT/'client/resource-files'/resource_file.name
  resource_target.parent.mkdir(parents=True,exist_ok=True);resource_target.write_bytes(resource_bytes)
resource_handler='const RESOURCE_DOCUMENTS = Object.freeze('+json.dumps(resource_documents,separators=(',',':'))+');\n'+(APP/'hosting/resources-worker.js').read_text(encoding='utf8')
worker=('''// Falls customer RELEASE delivery. Source is a versioned GitHub folder.
const HTML = '''+json.dumps(release.decode('utf8'),ensure_ascii=False)+''';
const HTML_BYTES = new TextEncoder().encode(HTML);
const HTML_ROUTES = new Set('''+json.dumps(html_routes)+''');
const SOURCE_URL = '''+json.dumps(SOURCE_URL)+''';
const LEGACY_SOURCE_ROUTES = new Set('''+json.dumps(INPUTS['legacySourceRoutes'])+''');
const EMBEDDED_ASSETS = '''+json.dumps(assets,separators=(',',':'))+''';
const ASSETS = new Map(Object.entries(EMBEDDED_ASSETS).map(([path,a])=>[path,{...a,bytes:Uint8Array.from(atob(a.base64),c=>c.charCodeAt(0))}]));
const ZIP_INPUTS = new Map([['Lodestone_Falls_RELEASE.html',HTML_BYTES],['LICENSE',Uint8Array.from(atob('''+json.dumps(base64.b64encode(kit_entries['LICENSE']).decode())+'''),c=>c.charCodeAt(0))],['THIRD-PARTY-NOTICES.txt',Uint8Array.from(atob('''+json.dumps(base64.b64encode(kit_entries['THIRD-PARTY-NOTICES.txt']).decode())+'''),c=>c.charCodeAt(0))],['BUILD-SOURCE.txt',Uint8Array.from(atob('''+json.dumps(base64.b64encode(guidance.encode()).decode())+'''),c=>c.charCodeAt(0))]]);
const ZIP_PARTS = '''+json.dumps(parts,separators=(',',':'))+''';
const DOWNLOAD = new Uint8Array('''+str(len(download))+''');let offset=0;
for(const part of ZIP_PARTS){const bytes=part.ref?ZIP_INPUTS.get(part.ref):Uint8Array.from(atob(part.base64),c=>c.charCodeAt(0));DOWNLOAD.set(bytes,offset);offset+=bytes.byteLength;}
if(offset!==DOWNLOAD.byteLength)throw Error('Invalid current release ZIP assembly.');
const SECURITY_HEADERS = '''+json.dumps(headers,separators=(',',':'))+''';
function respond(request,body,status,type,extra={}){const length=body==null?0:typeof body==='string'?new TextEncoder().encode(body).byteLength:body.byteLength;return new Response(request.method==='HEAD'?null:body,{status,headers:{...SECURITY_HEADERS,'content-type':type,'content-length':String(length),...extra}});}
'''+resource_handler+'''
export default {async fetch(request,env){
 if(request.method!=='GET'&&request.method!=='HEAD')return respond(request,'Method not allowed.',405,'text/plain; charset=utf-8',{allow:'GET, HEAD'});
 const url=new URL(request.url);let path=url.pathname;try{path=decodeURIComponent(path);}catch{return respond(request,'Page not found.',404,'text/plain; charset=utf-8');}
 const resource=await respondResource(request,env,path,SECURITY_HEADERS);if(resource)return resource;
 if(LEGACY_SOURCE_ROUTES.has(path)||/^\\/source\\/.*\\.zip\\/*$/i.test(path)||/^\\/(?:delivery-)?source\\.zip\\/*$/i.test(path))return respond(request,null,301,'text/plain; charset=utf-8',{location:SOURCE_URL});
 if(HTML_ROUTES.has(path))return respond(request,HTML_BYTES,200,'text/html; charset=utf-8');
 if(path==='/Lodestone_Falls_RELEASE.zip')return respond(request,DOWNLOAD,200,'application/zip',{'content-disposition':'attachment; filename="Lodestone_Falls_RELEASE.zip"'});
 const asset=ASSETS.get(path);if(asset)return respond(request,asset.bytes,200,asset.type,asset.filename?{'content-disposition':'attachment; filename="'+asset.filename+'"'}:{});
 return respond(request,'Page not found.',404,'text/plain; charset=utf-8');
}};
''').encode('utf8')
compressed=len(gzip.compress(worker,compresslevel=9,mtime=0));assert compressed<10*1024*1024,compressed
OUT.mkdir(parents=True,exist_ok=True)
for name,data in [('index.js',worker),('Lodestone_Falls_RELEASE.zip',download)]: (OUT/name).write_bytes(data)
# A source archive from a prior build must never remain in the current delivery output.
old_source=OUT/'falls-source.zip'
if old_source.exists():old_source.unlink()
record={'application':'Falls Management System','target':('public Falls customer RELEASE' if args.audience=='public' else 'owner-private dev customer RELEASE acceptance'),'audience':args.audience,'sourceVersion':INPUTS['sourceVersion'],'sourceFolder':SOURCE_URL,'masterSha256':manifest['master_sha256'],'releaseSha256':sha(release),'releaseBytes':len(release),'workerSha256':sha(worker),'workerBytes':len(worker),'workerGzipBytes':compressed,'workerGzipLimitBytes':10*1024*1024,'sourceEntries':len(source)+1,'sourceManifestSha256':sha((APP/'SOURCE-MANIFEST.json').read_bytes()),'sourceArchiveServed':False,'legacySourceRoutes':INPUTS['legacySourceRoutes'],'downloadZipSha256':sha(download),'downloadZipBytes':len(download),'downloadMembers':list(kit_entries),'headers':headers,'htmlRoutes':html_routes,'unchangedDependencySources':INPUTS['unchangedDependencySources'],'preferredDependencyArchivesBundled':False,'dependencySourceLinks':'DEPENDENCY-SOURCE-LINKS.json','assetChanged':['/build-info.json'],'noPublicPublication':args.audience=='private'}
(OUT/'package-record.json').write_text(json.dumps(record,indent=2)+'\n',encoding='utf8')
print(json.dumps({k:record[k] for k in ('masterSha256','releaseSha256','workerSha256','workerGzipBytes','sourceEntries','downloadZipBytes','sourceArchiveServed')}))
