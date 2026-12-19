'use strict';
const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),os=require('node:os'),crypto=require('node:crypto');
const {spawnSync}=require('node:child_process'),{pathToFileURL}=require('node:url');
const root=path.resolve(__dirname,'..'),inputs=JSON.parse(fs.readFileSync(path.join(root,'hosting/delivery-inputs.json'),'utf8'));
const expected=fs.readFileSync(path.join(root,'dist/Lodestone_Falls_RELEASE.html'));
const digest=bytes=>crypto.createHash('sha256').update(bytes).digest('hex');
const required={'x-frame-options':'DENY','x-content-type-options':'nosniff','referrer-policy':'no-referrer','cache-control':'no-store, no-transform','strict-transport-security':'max-age=31536000'};
for(const [key,value]of Object.entries(required))assert.equal(inputs.headers[key],value,'Delivery input '+key);
const entities={amp:'&',quot:'"',apos:"'",lt:'<',gt:'>'};
const policy=expected.toString('utf8').match(/http-equiv="Content-Security-Policy" content="([^"]+)"/)[1]
  .replace(/&(#x[\da-f]+|#\d+|amp|quot|apos|lt|gt);/gi,(_,entity)=>entity[0]==='#'?String.fromCodePoint(parseInt(entity.slice(entity[1].toLowerCase()==='x'?2:1),entity[1].toLowerCase()==='x'?16:10)):entities[entity.toLowerCase()]);
required['content-security-policy']=policy+"; frame-ancestors 'none'";
function checkHeaders(response){
  for(const [key,value]of Object.entries(required))assert.equal(response.headers.get(key),value,'Response header '+key);
  for(const [key,value]of Object.entries(inputs.headers))if(!['content-security-policy','x-robots-tag'].includes(key))assert.equal(response.headers.get(key),value,'Configured response header '+key);
}
function checkBytes(actual){assert(actual.equals(expected),'Served HTML differs from RELEASE. Served SHA256 '+digest(actual)+'; expected '+digest(expected));}
function isolatedBuild(temp){
  const source=path.join(temp,'application-source'),output=path.join(temp,'delivery');
  for(const name of ['src/Falls_Master.html','tools/build.py','tools/dev_overlay.py','hosting/build-private-worker.py','hosting/delivery-inputs.json','hosting/resources-worker.js','hosting/resources-manifest.json','LICENSE','THIRD-PARTY-NOTICES.txt']){
    const target=path.join(source,name);fs.mkdirSync(path.dirname(target),{recursive:true});fs.copyFileSync(path.join(root,name),target);
  }
  const candidates=process.platform==='win32'?[['py','-3'],['python']]:[['python3'],['python']];
  const python=candidates.find(([command,...prefix])=>spawnSync(command,[...prefix,'--version'],{encoding:'utf8',windowsHide:true}).status===0);
  assert(python,'Python 3 is required for the isolated Worker delivery test.');
  const [command,...prefix]=python,result=spawnSync(command,[...prefix,'-I','-S',path.join(source,'hosting/build-private-worker.py'),'--audience','private','--output',output],{cwd:temp,encoding:'utf8',windowsHide:true,timeout:120000,env:{...process.env,PYTHONUTF8:'1'}});
  assert.equal(result.status,0,result.error?.message||result.stderr||'Isolated Worker build failed.');
  const record=JSON.parse(fs.readFileSync(path.join(output,'package-record.json'),'utf8'));
  assert.equal(record.releaseSha256,digest(expected),'Isolated builder uses the current RELEASE');
  assert.equal(record.workerSha256,digest(fs.readFileSync(path.join(output,'index.js'))));
  return path.join(output,'index.js');
}
(async()=>{
  const arg=process.argv[2];
  if(arg&&arg!=='--worker'){
    assert.equal(process.argv.length,3,'Use an explicit HTTPS URL or --worker <path>.');
    assert.equal(new URL(arg).protocol,'https:','Use the approved HTTPS deployment URL.');
    const response=await fetch(arg,{headers:{'accept-encoding':'identity'},redirect:'follow',signal:AbortSignal.timeout(30000)});
    assert(response.ok,'HTTP '+response.status);assert.equal(new URL(response.url).protocol,'https:');
    checkBytes(Buffer.from(await response.arrayBuffer()));checkHeaders(response);
    console.log('PASS: HTTPS HTML is byte-identical to RELEASE ('+digest(expected)+') with the current Worker security and no-store/no-transform headers.');return;
  }
  if(arg==='--worker')assert.equal(process.argv.length,4,'Use --worker <path>.');
  const temp=fs.mkdtempSync(path.join(os.tmpdir(),'lodestone-served-release-'));
  try{
    const supplied=arg==='--worker'?process.argv[3]:process.env.FALLS_TEST_WORKER;
    const workerFile=supplied?path.resolve(supplied):isolatedBuild(temp);
    const moduleFile=path.join(temp,'worker.mjs');fs.copyFileSync(workerFile,moduleFile);
    const worker=(await import(pathToFileURL(moduleFile).href)).default;
    for(const method of ['GET','HEAD']){
      const response=await worker.fetch(new Request('https://falls-test.example/',{method}));
      assert.equal(response.status,200);checkHeaders(response);
      assert.match(response.headers.get('content-type'),/^text\/html;/);
      assert.equal(Number(response.headers.get('content-length')),expected.length);
      const actual=Buffer.from(await response.arrayBuffer());
      if(method==='GET')checkBytes(actual);else assert.equal(actual.length,0,'HEAD has no response body');
      if(!supplied)assert.equal(response.headers.get('x-robots-tag'),'noindex, nofollow','Private test build keeps noindex');
    }
    console.log('PASS: '+(supplied?'packaged':'isolated builder')+' Worker GET/HEAD serves exact RELEASE ('+digest(expected)+') with current configured security and no-store/no-transform headers.');
  }finally{
    const resolved=fs.realpathSync(temp),parent=fs.realpathSync(os.tmpdir());
    assert(path.dirname(resolved)===parent&&path.basename(resolved).startsWith('lodestone-served-release-'),'Refusing unexpected temporary-directory cleanup');
    fs.rmSync(resolved,{recursive:true,force:true});
  }
})().catch(error=>{console.error(error.message);process.exitCode=1;});
