import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
const root=path.resolve(path.dirname(fileURLToPath(import.meta.url)),'..');
const server=http.createServer((request,response)=>{
  const build=JSON.parse(fs.readFileSync(path.join(root,'dist/BUILD.json'),'utf8'));
  const pathname=new URL(request.url,'http://localhost').pathname;
  const target=pathname==='/Lodestone_Behaviors_RELEASE.zip'?'Lodestone_Behaviors_RELEASE.zip':pathname==='/source.zip'?'source.zip':pathname==='/'||pathname==='/index.html'?'index.html':null;
  if(!target){response.writeHead(404,build.headers);response.end('Not found');return;}
  response.writeHead(200,{...build.headers,'Content-Type':target.endsWith('.zip')?'application/zip':'text/html; charset=utf-8'});response.end(fs.readFileSync(path.join(root,'dist',target)));
});server.listen(8763,'127.0.0.1',()=>console.log('Local: http://127.0.0.1:8763'));
