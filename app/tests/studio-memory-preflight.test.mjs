import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import http from 'node:http';
import {spawn} from 'node:child_process';
import {fileURLToPath} from 'node:url';
const app=path.dirname(path.dirname(fileURLToPath(import.meta.url)));
const delay=ms=>new Promise(r=>setTimeout(r,ms));
async function listen(server){await new Promise((resolve,reject)=>{server.once('error',reject);server.listen(0,'127.0.0.1',resolve)});return server.address().port;}
test('impossible explicit model rejected at queue start without contacting engine or project', {timeout:60000},async()=>{
 const base=await fs.realpath(os.tmpdir()),fixture=await fs.mkdtemp(path.join(base,'local-ai-memory-test-'));
 let engineRequests=0,child;
 const mock=http.createServer((req,res)=>{engineRequests++;res.writeHead(200,{'Content-Type':'application/json'});res.end('{"models":[]}')});
 try{
  const mockPort=await listen(mock),guard=http.createServer(),port=await listen(guard);await new Promise(r=>guard.close(r));
  await fs.mkdir(path.join(fixture,'app','public'),{recursive:true});await fs.mkdir(path.join(fixture,'data'),{recursive:true});
  const names=(await fs.readdir(app)).filter(n=>n==='catalog.json'||n.endsWith('.mjs')&&n!=='server.mjs');
  for(const name of names)await fs.copyFile(path.join(app,name),path.join(fixture,'app',name));
  await fs.copyFile(path.join(app,'public','studio-charts.js'),path.join(fixture,'app','public','studio-charts.js'));
  let code=await fs.readFile(path.join(app,'server.mjs'),'utf8');
  code=code.replace("server.listen(8787,'127.0.0.1'","server.listen("+port+",'127.0.0.1'").replace("const ollama = 'http://127.0.0.1:11434';","const ollama = 'http://127.0.0.1:"+mockPort+"';").replace("const comfy = 'http://127.0.0.1:8188';","const comfy = 'http://127.0.0.1:"+mockPort+"';").replace('const runtimeFreeGiB = ()=>os.freemem()/1024**3;','const runtimeFreeGiB = ()=>4.3;');
  code=code.replace(/void startSecretVault\(\{data,authorized,getSecret:target=>[\s\S]*?\.catch\(\(\)=>console\.error\('Local secret panel unavailable'\)\);/,'');
  await fs.writeFile(path.join(fixture,'app','server.mjs'),code);
  child=spawn(process.execPath,[path.join(fixture,'app','server.mjs')],{cwd:fixture,windowsHide:true,stdio:['ignore','pipe','pipe']});
  let startupLog='';child.stdout.on('data',d=>startupLog+=String(d).slice(0,2000));child.stderr.on('data',d=>startupLog+=String(d).slice(0,2000));
  const url='http://127.0.0.1:'+port;
  let ready=false;for(let i=0;i<250;i++){if(child.exitCode!==null)break;try{if((await fetch(url+'/healthz')).ok){ready=true;break}}catch{}await delay(100)}
  assert.ok(ready,'fixture startup: '+startupLog.slice(0,4000));
  const key=(await fs.readFile(path.join(fixture,'data','access-token.txt'),'utf8')).trim();
  const start=Date.now();
  const response=await fetch(url+'/v1/chat/completions',{method:'POST',headers:{Authorization:'Bearer '+key,'Content-Type':'application/json'},body:JSON.stringify({model:'qwen4:35b-a3b',messages:[{role:'user',content:'Synthetic impossible model'}],projectId:'nonexistent-synthetic-project',async:true})});
  assert.equal(response.status,202);
  let job=await response.json();
  for(let i=0;i<20&&job.state!=='error';i++){await delay(50);job=await (await fetch(url+'/v1/jobs/'+job.id,{headers:{Authorization:'Bearer '+key}})).json();}
  assert.equal(job.state,'error');assert.match(job.error,/42,0 ГиБ.*4,3 ГиБ/);assert.equal(job.model,'qwen4:35b-a3b');
  assert.equal(engineRequests,0);assert.ok(Date.now()-start<5000);
  // A standalone opt-in chat calculation does not load the selected language model.
  const arithmetic=await fetch(url+'/v1/chat/completions',{method:'POST',headers:{Authorization:'Bearer '+key,'Content-Type':'application/json'},body:JSON.stringify({model:'qwen4:35b-a3b',messages:[{role:'user',content:'Answer only with the number: 17 + 25.'}],useExactCalculator:true,async:true})});
  assert.equal(arithmetic.status,202);let arithmeticJob=await arithmetic.json();for(let i=0;i<20&&['queued','running'].includes(arithmeticJob.state);i++){await delay(50);arithmeticJob=await (await fetch(url+'/v1/jobs/'+arithmeticJob.id,{headers:{Authorization:'Bearer '+key}})).json();}
  assert.equal(arithmeticJob.state,'done',arithmeticJob.error);assert.equal(arithmeticJob.model,'local-exact-calculator');assert.equal(arithmeticJob.result.text,'42');assert.equal(arithmeticJob.metrics.usage,null);assert.equal(engineRequests,0);
  // A standalone exact equation in actual UI quick/balanced mode bypasses the model entirely.
  const calcStart=Date.now();
  const calc=await fetch(url+'/v1/workflow/jobs',{method:'POST',headers:{Authorization:'Bearer '+key,'Content-Type':'application/json'},body:JSON.stringify({mode:'quick',priority:'balanced',prompt:'Реши уравнение x^2+x-6=0',planOnly:false})});
  assert.equal(calc.status,202);let exact=await calc.json();
  for(let i=0;i<20&&['queued','running'].includes(exact.state);i++){await delay(50);exact=await (await fetch(url+'/v1/jobs/'+exact.id,{headers:{Authorization:'Bearer '+key}})).json();}
  assert.equal(exact.state,'done',exact.error);assert.deepEqual(exact.result.verification.algebra.roots,['-3','2']);
  assert.equal(exact.result.planSource,'calculator');assert.equal(exact.result.analyzer.state,'skipped');assert.equal(exact.metrics.usage,null);assert.deepEqual(exact.metrics.stages,[]);
  assert.equal(engineRequests,0);assert.ok(Date.now()-calcStart<5000);
 }finally{
  if(child&&!child.killed){child.kill();await Promise.race([new Promise(r=>child.once('exit',r)),delay(2000)]);}
  await new Promise(r=>mock.close(r));
  const resolved=await fs.realpath(fixture);assert.equal(path.dirname(resolved),base);assert.match(path.basename(resolved),/^local-ai-memory-test-/);await fs.rm(resolved,{recursive:true,force:true});
 }
});
