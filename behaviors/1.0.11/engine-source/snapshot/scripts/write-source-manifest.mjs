import { readFileSync,writeFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { join } from 'node:path';
import { root,sourceFiles } from './source-files.mjs';

const files={};
for(const file of sourceFiles())if(file.name!=='SOURCE-MANIFEST.json'){
  const bytes=readFileSync(file.path);files[file.name]={bytes:bytes.length,sha256:createHash('sha256').update(bytes).digest('hex')};
}
const version=JSON.parse(readFileSync(join(root,'packages/report-engine/package.json'),'utf8')).version;
writeFileSync(join(root,'SOURCE-MANIFEST.json'),JSON.stringify({formatVersion:1,engineVersion:version,scope:'engine-and-pdf-reader-only',privateGitHistoryIncluded:false,files},null,2)+'\n');
console.log(JSON.stringify({prepared:true,sourceFiles:Object.keys(files).length}));
