'use strict';
// Focused import/identity suite; npm test still retains every registered check.
const fs=require('node:fs'),path=require('node:path'),{spawnSync}=require('node:child_process');
const root=path.resolve(__dirname,'..');
const output=process.env.FALLS_PCC_QA_OUT?path.resolve(process.env.FALLS_PCC_QA_OUT):path.join(root,'test-results','pcc-compatibility');
const audiences=process.env.FALLS_PCC_QA_AUDIENCE?[process.env.FALLS_PCC_QA_AUDIENCE]:['RELEASE','DEVELOPMENT'];
if(audiences.some(v=>!['RELEASE','DEVELOPMENT'].includes(v)))throw Error('Unknown build audience');
const tests=['pcc-report-compatibility.cjs','pcc-resident-identity.cjs','parser.cjs','import-reconciliation.cjs','approved-all-fixes-resident-flags.cjs','staged-import.cjs','same-minute-import.cjs','batch-count.cjs','import-workflow.cjs','v1-item-83.cjs','v1-item-84.cjs','v1-item-85.cjs','v1-items-41-48.cjs','v1-items-61-68.cjs','resident-history-refinements.cjs','resident-history-filters.cjs','resident-interventions.cjs'];
const results=[];
for(const audience of audiences)for(const file of tests){
 const dir=path.join(output,audience.toLowerCase());fs.mkdirSync(dir,{recursive:true});
 const html='dist/Lodestone_Falls_'+audience+'.html';
 const result=spawnSync(process.execPath,[path.join(root,'test',file)],{cwd:root,env:{...process.env,TZ:'America/New_York',FALLS_TEST_HTML:html,FALLS_TEST_SKIP_DESCENDANTS:'1'},encoding:'utf8',timeout:240000});
 const log=(result.stdout||'')+(result.stderr||'')+(result.error?'\n'+result.error.message:'');
 fs.writeFileSync(path.join(dir,file.replace(/\.cjs$/,'.txt')),log);
 results.push({audience,test:file,status:result.status,passed:result.status===0&&!result.error});
 console.log(audience+' '+file+': '+(results.at(-1).passed?'PASS':'FAIL'));
}
const summary={skippedDescendantChains:[{parent:'v1-items-41-48.cjs',files:['v1-items-59-60.cjs'],explicitReplacements:['v1-item-83.cjs','v1-items-61-68.cjs']},{parent:'v1-items-61-68.cjs',files:['v1-items-69-74.cjs','v1-items-75-77.cjs','v1-item-78.cjs','v1-fixes-69-77.cjs','v1-item-79.cjs']}],scope:'Focused source-format imports and exact resident identity/review regressions; authored fictional fixtures only.',results,passed:results.filter(r=>r.passed).length,failed:results.filter(r=>!r.passed).length};
fs.writeFileSync(path.join(output,'RESULT.json'),JSON.stringify(summary,null,2)+'\n');
console.log(summary.passed+'/'+results.length+' focused executions passed.');if(summary.failed)process.exitCode=1;
