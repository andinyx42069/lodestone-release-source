import assert from 'node:assert/strict';
import { readdirSync } from 'node:fs';
import { join, relative } from 'node:path';
import { fileURLToPath } from 'node:url';

export const root=fileURLToPath(new URL('..',import.meta.url));
export function sourceFiles(directory=root){
  const found=[];
  for(const entry of readdirSync(directory,{withFileTypes:true})){
    if(['.git','node_modules','.verification'].includes(entry.name))continue;
    const path=join(directory,entry.name),name=relative(root,path).replaceAll('\\','/');
    if(entry.isDirectory()&&/^packages\/[^/]+\/dist$/.test(name))continue;
    assert(!entry.isSymbolicLink(),'Source symlinks are not accepted.');
    if(entry.isDirectory())found.push(...sourceFiles(path));
    else if(entry.isFile())found.push({path,name});
  }
  return found.sort((a,b)=>a.name.localeCompare(b.name));
}
