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
test('HTTP role-aware workflow runs real separate reviewer and reports exact counters', {timeout:90000},async()=>{
 const base=await fs.realpath(os.tmpdir()),fixture=await fs.mkdtemp(path.join(base,'local-ai-team-test-'));
 const models=['qwen3.5:0.8b','qwen3.5:4b','qwen3.5:9b','qwen2.5-coder:1.5b','qwen2.5-coder:7b'];
 const inputs=[];let child;
 const mock=http.createServer(async(req,res)=>{
  const chunks=[];for await(const c of req)chunks.push(c);const input=chunks.length?JSON.parse(Buffer.concat(chunks).toString('utf8')):null;
  res.setHeader('content-type','application/json');
  if(req.url==='/api/tags')res.end(JSON.stringify({models:models.map(name=>({name}))}));
  else if(req.url==='/api/show')res.end(JSON.stringify({capabilities:['completion','tools']}));
  else if(req.url==='/api/ps')res.end('{"models":[]}');
  else if(req.url==='/api/chat'){inputs.push(input);let content='Worker actual fixture response';
   if(input.format?.properties?.verdict)content=JSON.stringify({verdict:'pass',findings:'Reviewed actual worker fixture',answer:''});
   else if(input.format?.properties?.steps)content=JSON.stringify({steps:[{task:'chat',title:'Analyze',prompt:'Outline constraints'},{task:'code',title:'Solve',prompt:'Write function'}]});
   if(input.stream===true){res.setHeader('content-type','application/x-ndjson');res.write(JSON.stringify({message:{thinking:'fixture private analysis'},done:false})+'\n');await delay(160);res.write(JSON.stringify({message:{content:content.slice(0,12)},done:false})+'\n');await delay(350);res.end(JSON.stringify({message:{content:content.slice(12)},done:true,prompt_eval_count:5,eval_count:3,eval_duration:1e9})+'\n')}
   else res.end(JSON.stringify({message:{content},prompt_eval_count:5,eval_count:3,eval_duration:1e9}));
  }else res.end('{}');
 });
 try{
  const mockPort=await listen(mock),guard=http.createServer(),port=await listen(guard);await new Promise(r=>guard.close(r));
  await fs.mkdir(path.join(fixture,'app','public'),{recursive:true});await fs.mkdir(path.join(fixture,'data'),{recursive:true});
  const names=(await fs.readdir(app)).filter(n=>n==='catalog.json'||n.endsWith('.mjs')&&n!=='server.mjs');
  for(const name of names)await fs.copyFile(path.join(app,name),path.join(fixture,'app',name));
  await fs.copyFile(path.join(app,'public','studio-charts.js'),path.join(fixture,'app','public','studio-charts.js'));
  await fs.writeFile(path.join(fixture,'data','model-validation.json'),JSON.stringify(Object.fromEntries(models.map(id=>[id,{state:'passed'}]))));
  let code=await fs.readFile(path.join(app,'server.mjs'),'utf8');
  code=code.replace("server.listen(8787,'127.0.0.1'","server.listen("+port+",'127.0.0.1'").replace("const ollama = 'http://127.0.0.1:11434';","const ollama = 'http://127.0.0.1:"+mockPort+"';").replace("const comfy = 'http://127.0.0.1:8188';","const comfy = 'http://127.0.0.1:"+mockPort+"';").replace('const runtimeFreeGiB = ()=>os.freemem()/1024**3;','const runtimeFreeGiB = ()=>10;');
  code=code.replace(/void startSecretVault\(\{data,authorized,getSecret:target=>[\s\S]*?\.catch\(\(\)=>console\.error\('Local secret panel unavailable'\)\);/,'');
  await fs.writeFile(path.join(fixture,'app','server.mjs'),code);
  child=spawn(process.execPath,[path.join(fixture,'app','server.mjs')],{cwd:fixture,windowsHide:true,stdio:['ignore','pipe','pipe']});
  let startupLog='';child.stdout.on('data',d=>startupLog+=String(d).slice(0,2000));child.stderr.on('data',d=>startupLog+=String(d).slice(0,2000));
  const url='http://127.0.0.1:'+port;
  let ready=false;for(let i=0;i<250;i++){if(child.exitCode!==null)break;try{if((await fetch(url+'/healthz')).ok){ready=true;break}}catch{}await delay(100)}
  assert.ok(ready,'fixture startup: '+startupLog.slice(0,4000));
  const key=(await fs.readFile(path.join(fixture,'data','access-token.txt'),'utf8')).trim(),headers={Authorization:'Bearer '+key,'Content-Type':'application/json'};
  const response=await fetch(url+'/v1/workflow/jobs',{method:'POST',headers,body:JSON.stringify({mode:'deep',priority:'quality',prompt:'Write a function and explain the edge cases',planOnly:false})});
  assert.equal(response.status,202);
  let job=await response.json(),partials=[];for(let i=0;i<300&&['queued','running','cancelling'].includes(job.state);i++){await delay(100);job=await (await fetch(url+'/v1/jobs/'+job.id,{headers})).json();if(job.live?.text)partials.push(job.live);}assert.ok(partials.some(x=>x.text==='Worker actua'&&x.draft===true));assert.ok(partials.every(x=>!x.text.includes('private analysis')));
  assert.equal(job.state,'done',job.error);assert.equal(job.result.steps.length,3);assert.equal(job.result.verification.verdict,'pass');assert.equal(job.result.steps.find(s=>s.role==='review').result.text,'Reviewed actual worker fixture');assert.match(job.result.text,/Worker actual fixture response/);
  const review=inputs.find(x=>x.format?.properties?.verdict);assert.ok(review);assert.match(review.messages.map(m=>m.content).join('\n'),/Worker actual fixture response/);
  assert.equal(inputs.length,4);assert.deepEqual(job.metrics.stages.map(s=>s.kind),['planner','chat','code','review']);assert.equal(job.metrics.usage.inputTokens,20);assert.equal(job.metrics.usage.outputTokens,12);assert.equal(job.metrics.usage.partial,false);assert.ok(job.metrics.stages.every(s=>Number.isFinite(s.wallMs)));
 }finally{
  if(child&&!child.killed){child.kill();await Promise.race([new Promise(r=>child.once('exit',r)),delay(2000)]);}
  await new Promise(r=>mock.close(r));
  const resolved=await fs.realpath(fixture);assert.equal(path.dirname(resolved),base);assert.match(path.basename(resolved),/^local-ai-team-test-/);await fs.rm(resolved,{recursive:true,force:true});
 }
});
