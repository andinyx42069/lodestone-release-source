"""Restore pinned source inputs for the original Falls delivery builder.

Run --check-only to verify local historical archives without writing anything.
Otherwise source ZIPs are restored only inside the original candidate directory.
This helper never uses the network or executes archive contents. The original
prepare-inputs.py may still fetch the checksum-pinned public app RELEASE ZIP.
"""
from pathlib import Path,PurePosixPath
import argparse,hashlib,io,json,os,re,urllib.parse,zipfile
HERE=Path(__file__).resolve().parent
REPO=HERE.parents[1]
DELIVERY=HERE/'delivery-source'
CANDIDATE=DELIVERY/'hover-video-2026-11-22/candidate-falls'
sha=lambda data:hashlib.sha256(data).hexdigest()
def fs(path):
    value=str(Path(path).resolve())
    return Path('\\\\?\\'+value) if os.name=='nt' and not value.startswith('\\\\?\\') else Path(value)
def load(path):return json.loads(fs(path).read_text(encoding='utf8'))
def bounded_candidate(item):
    relative=PurePosixPath(item['path'].lstrip('/'))
    if relative.is_absolute() or '..' in relative.parts or not relative.parts or any(':' in p for p in relative.parts):
        raise ValueError('Unsafe candidate path')
    target=CANDIDATE.joinpath(*relative.parts).resolve()
    if not target.is_relative_to(CANDIDATE.resolve()):raise ValueError('Candidate path escapes its directory')
    return target
def matches(data,item):return len(data)==item['bytes'] and sha(data)==item['sha256']
def main():
    parser=argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--check-only',action='store_true',help='verify every required local source input without writing files')
    args=parser.parse_args()
    root_manifest=load(REPO/'SOURCE-MANIFEST.json')
    historical={row['snapshot']:row for row in root_manifest['historicalSourceAssets']}
    original=load(DELIVERY/'hover-video-2026-11-22/falls-header-wrapper-proposal/asset-manifest.json')
    prepared=[];archive_cache={}
    for item in original['assets']:
        if item['handling']!='fixed redirect, not embedded':continue
        url=urllib.parse.urlsplit(item['target'])
        if url.scheme!='https' or url.netloc!='lodestoneclinicalsystems.com' or url.query or url.fragment:
            raise ValueError('Unexpected original input URL')
        if url.path.startswith('/downloads/falls/'):continue
        route=re.fullmatch(r'/source/falls/([0-9a-f]{12}|v5)/[^/]+\.zip',url.path)
        if not route:raise ValueError('Unexpected source input route')
        snapshot=route[1]
        if snapshot not in historical:raise ValueError('Required historical snapshot is not retained')
        record=historical[snapshot]
        expected=PurePosixPath('historical/falls')/snapshot/('falls-corresponding-source.zip' if snapshot=='v5' else 'falls-complete-source.zip')
        if record['repositoryPath']!=expected.as_posix():raise ValueError('Unexpected historical archive path')
        if snapshot not in archive_cache:
            data=fs(REPO.joinpath(*expected.parts)).read_bytes()
            if not matches(data,record):raise ValueError('Historical archive checksum differs')
            possibilities=[data]
            if snapshot!='v5':
                with zipfile.ZipFile(io.BytesIO(data)) as archive:
                    names={i.filename for i in archive.infolist() if not i.is_dir()}
                    if names!={'falls-application-source.zip','falls-website-delivery-source.zip'}:
                        raise ValueError('Unexpected complete archive components')
                    possibilities.extend(archive.read(name) for name in sorted(names))
            archive_cache[snapshot]=possibilities
        candidates=[data for data in archive_cache[snapshot] if matches(data,item)]
        if len(candidates)!=1:raise ValueError('No unique checksum-matching original component found')
        target=bounded_candidate(item);data=candidates[0]
        if fs(target).exists() and not matches(fs(target).read_bytes(),item):
            raise ValueError('Existing candidate source input differs; preserve it before restoring')
        prepared.append((target,data))
    if not prepared:raise ValueError('No original source inputs found')
    # All inputs and destinations pass before any output file is created.
    written=0
    if not args.check_only:
        for target,data in prepared:
            if fs(target).exists():continue
            fs(target.parent).mkdir(parents=True,exist_ok=True)
            fs(target).write_bytes(data)
            written+=1
    print(json.dumps({'verifiedSourceInputs':len(prepared),'localHistoricalArchives':len(archive_cache),'sourceNetworkRequests':0,'candidateFilesWritten':written,'checkOnly':args.check_only}))
if __name__=='__main__':main()
