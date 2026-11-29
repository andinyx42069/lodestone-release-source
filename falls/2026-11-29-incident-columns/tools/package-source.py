"""Prepare a sanitized corresponding-source ZIP without Git history or credentials.

Usage: python tools/package-source.py --upstream PATH --output PATH
The upstream folder contains exact dependency source archives and their manifest.
"""
from pathlib import Path
import argparse, hashlib, json, subprocess, zipfile

ROOT=Path(__file__).resolve().parents[1]
def digest(data):return hashlib.sha256(data).hexdigest()
def prepare(upstream,output):
    subprocess.run(['python',str(ROOT/'tools/build.py'),'--check'],check=True)
    files={}
    for directory in ['src','scripts','test','vendor','assets/favicon']:
        for p in (ROOT/directory).rglob('*'):
            if p.is_file():files[p.relative_to(ROOT).as_posix()]=p.read_bytes()
    for name in ['LICENSE','THIRD-PARTY-NOTICES.txt','package.json','package-lock.json','tools/build.py','tools/dev_overlay.py','tools/package-source.py','docs/CLINICAL-SOURCES.md','docs/CLINICAL-RULES.md','docs/CLINICAL-DEFAULTS-2026-11-05.md']:
        files[name]=(ROOT/name).read_bytes()
    for name in ['pdfjs-6.4.299-preferred-source.tar.gz','xlsx-0.20.3.tgz','core-js-3.50.0-source.tar.gz','upstream-source-manifest.json']:
        data=(upstream/name).read_bytes()
        if name.endswith(('.gz','.tgz')) and not data.startswith(b'\x1f\x8b'):raise ValueError('Not a gzip source archive: '+name)
        files['upstream/'+name]=data
    release=(ROOT/'dist/Lodestone_Falls_RELEASE.html').read_bytes()
    manifest={'application':'Falls Management System','license':'AGPL-3.0-or-later','releaseSha256':digest(release),'masterSha256':digest(files['src/Falls_Master.html']),'files':{name:{'sha256':digest(data),'bytes':len(data)} for name,data in sorted(files.items())},'scope':'Exact candidate source snapshot; no repository history, credentials, saved facility files or real inbox contents.'}
    files['SOURCE-MANIFEST.json']=(json.dumps(manifest,indent=2)+'\n').encode()
    files['BUILD-SOURCE.txt']=('Falls Management System — corresponding source\n\nLicense: AGPL-3.0-or-later. Read LICENSE and THIRD-PARTY-NOTICES.txt.\n\nRebuild with Python3.10 or newer, without fetching any dependencies:\n  python tools/build.py\n  python tools/build.py --check\nThe customer output is dist/Lodestone_Falls_RELEASE.html. It must have SHA-256:\n  '+manifest['releaseSha256']+'\nThe development output is separate and includes historical practice controls.\n\nThe editable application is src/Falls_Master.html. It contains the exact bundled\nfonts, artwork, library payloads and all notices, so the build needs no network.\nDo not edit dist outputs. Build instructions and both output fingerprints are\nin dist/build_manifest.json after rebuilding.\n\nFor the optional synthetic regression suite: npm ci, then npm test.\nPlaywright browser installation is needed for browser checks. The historical\ncompatibility check also needs its exact pinned four-file November 4 source\nfixture through FALLS_COMPAT_FIXTURE_DIR, or a source repository containing that\npinned revision. This current-source archive includes neither Git history nor\nthat older application fixture. Tests use fictional resident fixtures; they are\nnot an independent clinical or security audit.\n\nExact preferred dependency source is in upstream/: PDF.js6.4.299 source/build\nfiles (bulk upstream PDF fixtures omitted; exclusions recorded in manifest),\nSheetJSCE0.20.3 full unminified JS/module sources, core-js3.50.0 sources.\nBundled third-party licenses/copyright notices are in vendor/.\n\nThis is a sanitized source snapshot, with no Git history or production secrets.\nLodestone brand names/logos remain trademarks, separately from software rights.\n').encode()
    output.parent.mkdir(parents=True,exist_ok=True)
    with zipfile.ZipFile(output,'w',compression=zipfile.ZIP_DEFLATED,compresslevel=9) as z:
        for name,data in sorted(files.items()):
            info=zipfile.ZipInfo('falls-source/'+name,date_time=(2026,11,16,0,0,0));info.compress_type=zipfile.ZIP_DEFLATED;info.external_attr=0o644<<16;z.writestr(info,data)
    print(json.dumps({'archive':str(output),'files':len(files),'archiveSha256':digest(output.read_bytes()),'releaseSha256':manifest['releaseSha256']}))
if __name__=='__main__':
    a=argparse.ArgumentParser();a.add_argument('--upstream',type=Path,required=True);a.add_argument('--output',type=Path,required=True);v=a.parse_args();prepare(v.upstream.resolve(),v.output.resolve())
