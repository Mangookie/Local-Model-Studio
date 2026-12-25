import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import http from 'node:http';
import {createVaultHandler,makePINConfig,directStudioRequest} from '../secret-vault.mjs';
test('PIN vault is local, authenticated, no-store and persistent lockout',async()=>{
 const base=os.tmpdir(),data=await fs.mkdtemp(path.join(base,'studio-vault-test-'));assert.equal(path.dirname(data),base);
 const pin='8642',config=await makePINConfig(pin);assert.ok(!JSON.stringify(config).includes('"8642"'));
 await fs.writeFile(path.join(data,'secret-vault.json'),JSON.stringify(config));await fs.writeFile(path.join(data,'secret-vault-state.json'),JSON.stringify({count:0,windowStart:0,lockedUntil:0}));
 let now=Date.now(),handler,server=http.createServer((q,s)=>handler(q,s));await new Promise(r=>server.listen(0,'127.0.0.1',r));const port=server.address().port,baseUrl='http://127.0.0.1:'+port,host='127.0.0.1:'+port;
 const options={data,host,clock:()=>now,authorized:q=>q.headers.authorization==='Bearer fixture',getSecret:t=>(t==='pc'?'b':'a').repeat(64)};handler=createVaultHandler(options);
 const request=(v,headers={})=>fetch(baseUrl+'/reveal',{method:'POST',headers:{Origin:'http://127.0.0.1:8787',Authorization:'Bearer fixture','Content-Type':'application/json',...headers},body:JSON.stringify(v)});
 try{
  assert.equal((await request({target:'pc',pin},{Origin:'https://remote.example'})).status,403);
  assert.equal((await request({target:'pc',pin},{'X-Forwarded-For':'10.0.0.1'})).status,403);
  assert.equal((await request({target:'pc',pin},{Authorization:'Bearer wrong'})).status,401);
  assert.equal((await request({target:'pc',pin:'x'})).status,400);
  const pre=await fetch(baseUrl+'/reveal',{method:'OPTIONS',headers:{Origin:'http://127.0.0.1:8787','Access-Control-Request-Method':'POST','Access-Control-Request-Headers':'authorization,content-type'}});assert.equal(pre.status,204);assert.equal(pre.headers.get('access-control-allow-origin'),'http://127.0.0.1:8787');
  const studio=await request({target:'studio',pin});assert.equal(studio.status,200);assert.match(studio.headers.get('cache-control'),/no-store/);assert.equal((await studio.json()).secret,'a'.repeat(64));
  for(let i=0;i<5;i++){const bad=await request({target:'pc',pin:'1111'});assert.equal(bad.status,403);assert.equal(Object.hasOwn(await bad.json(),'secret'),false)}
  handler=createVaultHandler(options);const locked=await request({target:'pc',pin});assert.equal(locked.status,429);assert.ok(Number(locked.headers.get('retry-after'))>=1700);
  now+=31*60*1000;const good=await request({target:'pc',pin});assert.equal(good.status,200);assert.equal((await good.json()).secret,'b'.repeat(64));assert.equal(JSON.parse(await fs.readFile(path.join(data,'secret-vault-state.json'),'utf8')).count,0);
  assert.ok(directStudioRequest({socket:{remoteAddress:'127.0.0.1'},headers:{host:'127.0.0.1:8787'}}));assert.ok(!directStudioRequest({socket:{remoteAddress:'127.0.0.1'},headers:{host:'127.0.0.1:8787',forwarded:'for=10.0.0.1'}}));
 }finally{await new Promise(r=>server.close(r));for(const n of ['secret-vault.json','secret-vault-state.json'])await fs.unlink(path.join(data,n));await fs.rmdir(data)}
});
