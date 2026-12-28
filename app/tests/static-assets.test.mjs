import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import http from 'node:http';
import {brotliDecompressSync,gunzipSync} from 'node:zlib';
import {createStaticAssetResponder,negotiateEncoding,matchesEntityTag} from '../static-assets.mjs';
test('weighted encoding negotiation respects q=0 and conditional tags',()=>{
 for(const [header,compressible,want] of [[undefined,true,'identity'],['gzip, br',true,'br'],['br;q=0, gzip;q=1',true,'gzip'],['gzip;q=1, identity;q=0.2',true,'gzip'],['br;q=0, *;q=1',true,'gzip'],['br;q=0, gzip;q=0, identity;q=0',true,null],['br,gzip',false,'identity'],['identity;q=0,br',false,null],['br;q=bad',true,'identity']])assert.equal(negotiateEncoding(header,compressible),want);
 assert.equal(matchesEntityTag('W/"abc", "xyz"','"abc"'),true);assert.equal(matchesEntityTag('*','"abc"'),true);assert.equal(matchesEntityTag('"abcx"','"abc"'),false);
});
test('public shell HTTP encodes exact bytes, variants, HEAD, 304, immediate edits; API no-store',async()=>{
 const root=await fs.mkdtemp(path.join(os.tmpdir(),'studio-static-test-')),directory=path.join(root,'public');await fs.mkdir(directory);
 const original=Buffer.from('Пример только тестовой публичной оболочки. '.repeat(1000),'utf8');
 await fs.writeFile(path.join(directory,'app.js'),original);await fs.writeFile(path.join(directory,'icon.ico'),'fixture');await fs.writeFile(path.join(root,'outside.js'),'synthetic outside data');
 const files=new Map([['/app.js','app.js'],['/icon.ico','icon.ico'],['/missing','missing.js'],['/outside','../outside.js'],['/symlink','link.js']]);
 let linked=false;try{await fs.symlink(path.join(root,'outside.js'),path.join(directory,'link.js'),'file');linked=true}catch(e){if(!['EPERM','EACCES','ENOTSUP'].includes(e.code))throw e}
 const serve=createStaticAssetResponder({directory,files,types:{'.js':'text/javascript; charset=utf-8','.ico':'image/x-icon'}});
 const server=http.createServer(async(req,res)=>{
  res.setHeader('Cache-Control','no-store');res.setHeader('Content-Security-Policy',"default-src 'self'");
  try{if(await serve(req,res,new URL(req.url,'http://127.0.0.1').pathname))return;res.statusCode=401;res.end('fixture API')}
  catch(e){res.statusCode=e.status||500;res.end('fixture error')}
 });
 await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
 const ask=(url,headers={},method='GET')=>new Promise((resolve,reject)=>{
  const req=http.request({hostname:'127.0.0.1',port:server.address().port,path:url,method,headers},res=>{
   const chunks=[];res.on('data',c=>chunks.push(c));res.on('end',()=>resolve({status:res.statusCode,headers:res.headers,bytes:Buffer.concat(chunks)}));
  });req.on('error',reject);req.end();
 });
 try{
  const a=await ask('/app.js',{'Accept-Encoding':'br, gzip'}),b=await ask('/app.js',{'Accept-Encoding':'gzip'}),c=await ask('/app.js');
  assert.equal(a.status,200);assert.equal(a.headers['content-encoding'],'br');assert.deepEqual(brotliDecompressSync(a.bytes),original);
  assert.equal(b.headers['content-encoding'],'gzip');assert.deepEqual(gunzipSync(b.bytes),original);
  assert.deepEqual(c.bytes,original);assert.equal(c.headers['content-encoding'],undefined);
  assert.ok(a.bytes.length<original.length/5&&b.bytes.length<original.length/5);
  assert.equal(new Set([a.headers.etag,b.headers.etag,c.headers.etag]).size,3);
  assert.equal(a.headers['cache-control'],'private, max-age=0, must-revalidate');assert.equal(a.headers.vary,'Accept-Encoding');
  assert.equal(a.headers['content-security-policy'],"default-src 'self'");
  const notModified=await ask('/app.js',{'Accept-Encoding':'br','If-None-Match':'W/'+a.headers.etag});
  assert.equal(notModified.status,304);assert.equal(notModified.bytes.length,0);assert.equal(notModified.headers['content-length'],undefined);
  assert.equal((await ask('/app.js',{'Accept-Encoding':'gzip','If-None-Match':a.headers.etag})).status,200);
  const head=await ask('/app.js',{'Accept-Encoding':'gzip'},'HEAD');assert.equal(head.status,200);assert.equal(head.bytes.length,0);assert.equal(Number(head.headers['content-length']),b.bytes.length);assert.equal(head.headers.etag,b.headers.etag);
  const api=await ask('/v1/system/status',{'Accept-Encoding':'br','If-None-Match':'*'});assert.equal(api.status,401);assert.equal(api.headers['cache-control'],'no-store');assert.equal(api.headers.etag,undefined);
  assert.equal((await ask('/missing')).status,404);assert.equal((await ask('/outside')).status,404);if(linked)assert.equal((await ask('/symlink')).status,404);
  assert.equal((await ask('/icon.ico',{'Accept-Encoding':'br, identity;q=0'})).status,406);assert.equal((await ask('/icon.ico',{'Accept-Encoding':'br'})).headers['content-encoding'],undefined);
  const next=Buffer.from(original);next[0]=0x20;await fs.writeFile(path.join(directory,'app.js'),next);
  const fresh=await ask('/app.js',{'Accept-Encoding':'br','If-None-Match':a.headers.etag});
  assert.equal(fresh.status,200);assert.notEqual(fresh.headers.etag,a.headers.etag);assert.deepEqual(brotliDecompressSync(fresh.bytes),next);
  const repeated=await Promise.all(Array.from({length:8},()=>ask('/app.js',{'Accept-Encoding':'br','If-None-Match':fresh.headers.etag})));assert.ok(repeated.every(r=>r.status===304&&r.bytes.length===0));
  await fs.unlink(path.join(directory,'app.js'));assert.equal((await ask('/app.js')).status,404);
 }finally{
  server.closeAllConnections();await new Promise(r=>server.close(r));
  const actual=await fs.realpath(root),parent=await fs.realpath(os.tmpdir());if(path.dirname(actual)===parent&&path.basename(actual).startsWith('studio-static-test-'))await fs.rm(actual,{recursive:true,force:true});
 }
});

test('every local script, stylesheet and icon linked in the real shell is explicitly served', async()=>{
 const html=await fs.readFile(new URL('../public/index.html',import.meta.url),'utf8');
 const server=await fs.readFile(new URL('../server.mjs',import.meta.url),'utf8');
 const manifest=server.slice(server.indexOf('const staticFiles = new Map(['),server.indexOf('const serveStatic='));
 const paths=[...html.matchAll(/(?:src|href)="(\/[^?#"]+)(?:[?#][^"]*)?"/g)].map(m=>m[1]);
 for(const asset of new Set(paths)){
   assert.ok(manifest.includes("'"+asset+"'"),'Missing static route '+asset);
   await fs.access(new URL('../public'+asset,import.meta.url));
 }
});
