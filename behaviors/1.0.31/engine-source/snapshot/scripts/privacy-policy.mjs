import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';

export const restrictedSignatures=JSON.parse(readFileSync(new URL('../source-policy.json',import.meta.url),'utf8')).restrictedSignatures;
export function restrictedTextCount(text,rules=restrictedSignatures){
  const value=text.toLowerCase().replace(/\s+/g,' '),groups=new Map();
  for(const rule of rules){if(!groups.has(rule.length))groups.set(rule.length,new Set());groups.get(rule.length).add(rule.sha256);}
  let count=0;
  for(const[length,hashes]of groups)for(let i=0;i+length<=value.length;i++){
    const digest=createHash('sha256').update(value.slice(i,i+length)).digest('hex');
    if(hashes.has(digest))count++;
  }
  return count;
}
export function forbiddenSourcePath(name){
  return /(?:^|\/)(?:private|private-fixtures|private-reports|\.private-samples|temp|source-reports|report-inventory|holdout-corpus|fixtures)(?:\/|$)/i.test(name)||
    /(?:^|\/)\.env(?:\.local|\.[^.]+\.local)$/i.test(name)||/\.(?:log|trace|pdf|xls|xlsx|csv|zip)$/i.test(name);
}
