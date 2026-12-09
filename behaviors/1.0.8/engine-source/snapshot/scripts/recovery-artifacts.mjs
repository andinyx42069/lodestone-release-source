import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {createHash} from 'node:crypto';
import {gunzipSync} from 'node:zlib';
import {join} from 'node:path';
import {root} from './source-files.mjs';

/** Validate every retained recovery archive, including immutable 0.1.13. */
export function recoveryArtifacts(){
  const manifest=JSON.parse(readFileSync(join(root,'releases/report-engine-artifacts.json'),'utf8'));
  assert(Array.isArray(manifest.artifacts)&&manifest.artifacts.length>0);
  assert.equal(new Set(manifest.artifacts.map(item=>item.version)).size,manifest.artifacts.length);
  const original=manifest.artifacts.find(item=>item.version==='0.1.13');
  assert(original,'Immutable 0.1.13 recovery archive is required.');
  assert.equal(original.sha256,'01ba0902b1f6fcc7234db126ec57befdb741d80ad11f1ddf0c44d4a0b56f812d');
  return manifest.artifacts.map(artifact=>{
    assert(/^report-engine\/andinyx42069-report-engine-\d+\.\d+\.\d+\.tgz$/.test(artifact.file));
    assert.equal(artifact.file,`report-engine/andinyx42069-report-engine-${artifact.version}.tgz`);
    const bytes=readFileSync(join(root,'releases',artifact.file));
    assert.equal(createHash('sha256').update(bytes).digest('hex'),artifact.sha256,'Recovery archive hash differs.');
    if(artifact.version==='0.1.13')assert.equal(bytes.length,111528);
    if(artifact.bytes!=null)assert.equal(bytes.length,artifact.bytes);
    const tar=gunzipSync(bytes),members=[];let cursor=0;
    while(cursor+512<=tar.length){
      const header=tar.subarray(cursor,cursor+512);if(header.every(value=>value===0))break;
      const text=(start,length)=>header.subarray(start,start+length).toString('utf8').split('\0')[0];
      const name=text(0,100),prefix=text(345,155),path=prefix?`${prefix}/${name}`:name;
      const sizeText=text(124,12).trim(),size=Number.parseInt(sizeText||'0',8),type=text(156,1);
      assert(Number.isSafeInteger(size)&&size>=0&&cursor+512+size<=tar.length,'Invalid recovery tar member.');
      assert(!path.split('/').some(part=>part==='..'||part==='.')&&!path.startsWith('/')&&!path.includes('\\'),'Invalid recovery member path.');
      assert(type===''||type==='0','Recovery archive may contain only regular files.');
      assert(path==='package/package.json'||/^package\/dist\/.+\.(?:js|d\.ts)$/.test(path),'Recovery member is outside package scope.');
      members.push({path,bytes:tar.subarray(cursor+512,cursor+512+size)});
      cursor+=512+Math.ceil(size/512)*512;
    }
    assert(members.length>0&&new Set(members.map(member=>member.path)).size===members.length);
    if(artifact.members!=null)assert.equal(members.length,artifact.members);
    const pkg=JSON.parse(members.find(member=>member.path==='package/package.json').bytes.toString('utf8'));
    assert.equal(pkg.version,artifact.version);assert.equal(pkg.name,'@andinyx42069/report-engine');
    return{...artifact,bytes,members};
  });
}
