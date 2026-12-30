// Native companion integration with a synthetic loopback server and no visible windows.
import {spawn} from 'node:child_process';import http from 'node:http';import assert from 'node:assert/strict';import {fileURLToPath} from 'node:url';import path from 'node:path';import {once} from 'node:events';
const calls=[],id='11111111-2222-4333-8444-555555555555',server=http.createServer(async(req,res)=>{
 res.setHeader('content-type','application/json');const u=new URL(req.url,'http://127.0.0.1');if(req.headers.authorization!=='Bearer fixture-native-only'){res.writeHead(401);return res.end('{}')}
 let body='';for await(const x of req)body+=x;let parsed=body?JSON.parse(body):null;calls.push({path:u.pathname,method:req.method,body:parsed});
 if(u.pathname==='/v1/browser-companion/status')return res.end(JSON.stringify({ok:true,displayName:'Fixture Fox',model:'fixture',capabilities:{text:true,image:false},profile:{builtin:'pixelFox',size:76}}));
 if(u.pathname==='/v1/browser-companion/send'){assert.equal(parsed.text,'Synthetic desktop message');assert.match(parsed.clientRequestId,/^[0-9a-f-]{36}$/);assert.deepEqual(Object.keys(parsed).sort(),['clientRequestId','text']);return res.end(JSON.stringify({job:{id,state:'queued'}}))}
 if(u.pathname==='/v1/browser-companion/jobs/'+id)return res.end(JSON.stringify({id,state:'done',result:{text:'Synthetic HTTP reply'}}));
 res.writeHead(404);res.end('{}')
});
server.listen(0,'127.0.0.1');await once(server,'listening');const port=server.address().port;assert.notEqual(port,8787);
const exe=process.env.STUDIO_PWSH||'pwsh.exe',script=fileURLToPath(new URL('../../launcher/Open-DesktopCompanion.ps1',import.meta.url));
let output='',errors='';const p=spawn(exe,['-NoLogo','-NoProfile','-NonInteractive','-STA','-File',script,'-SelfTest','-ApiFixture','-Port',String(port)],{windowsHide:true});p.stdout.on('data',x=>output+=x);p.stderr.on('data',x=>errors+=x);const alarm=setTimeout(()=>p.kill(),30000);
try{const [code]=await once(p,'exit');assert.equal(code,0,errors);const result=JSON.parse(output.trim().split(/\r?\n/).at(-1));assert(result.passed&&result.syntheticHttp&&result.offlineDefault&&!result.keyPersisted&&!result.capture);assert.deepEqual(calls.map(x=>[x.method,x.path]),[['GET','/v1/browser-companion/status'],['POST','/v1/browser-companion/send'],['GET','/v1/browser-companion/jobs/'+id]]);console.log('PASS native WPF nine built-ins, offline default, scoped synthetic HTTP status/send/poll, key cleared, no capture or visible windows');}finally{clearTimeout(alarm);server.close();server.closeAllConnections();if(p.exitCode===null)p.kill()}
