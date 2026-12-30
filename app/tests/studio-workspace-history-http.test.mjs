import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import http from 'node:http';
import {spawn} from 'node:child_process';
import crypto from 'node:crypto';
import {fileURLToPath} from 'node:url';
import {createWorkspaceJobArchive} from '../job-workspace-history.mjs';
const app=path.dirname(path.dirname(fileURLToPath(import.meta.url))),wait=ms=>new Promise(r=>setTimeout(r,ms));
async function getPort(){const s=http.createServer();await new Promise(r=>s.listen(0,'127.0.0.1',r));const n=s.address().port;await new Promise(r=>s.close(r));return n}
test('real HTTP workspace results survive restart; exact idempotency and private chat receipts', {timeout:90000},async()=>{
 const base=await fs.realpath(os.tmpdir()),fixture=await fs.mkdtemp(path.join(base,'studio-workspace-http-test-'));
 let child=null;let engineCalls=0;
 const mock=http.createServer((req,res)=>{engineCalls++;res.setHeader('content-type','application/json');res.end('{}')});
 await new Promise(r=>mock.listen(0,'127.0.0.1',r));
 try{
  const dir=path.join(fixture,'app');await fs.mkdir(path.join(dir,'public'),{recursive:true});await fs.mkdir(path.join(fixture,'data'));for(const name of ['To Local Model','From Local Model','Files'])await fs.mkdir(path.join(fixture,'Files To(or)Frow Local Model',name),{recursive:true});
  for(const name of (await fs.readdir(app)).filter(n=>n.endsWith('.mjs')&&n!=='server.mjs'||['catalog.json','speech-voices.json'].includes(n)))await fs.copyFile(path.join(app,name),path.join(dir,name));
  await fs.copyFile(path.join(app,'public','studio-charts.js'),path.join(dir,'public','studio-charts.js'));
  const port=await getPort(),engine=mock.address().port,url='http://127.0.0.1:'+port;
  let code=await fs.readFile(path.join(app,'server.mjs'),'utf8');
  code=code.replace("server.listen(8787,'127.0.0.1'","server.listen("+port+",'127.0.0.1'").replace("const ollama = 'http://127.0.0.1:11434';","const ollama = 'http://127.0.0.1:"+engine+"';").replace("const comfy = 'http://127.0.0.1:8188';","const comfy = 'http://127.0.0.1:"+engine+"';").replace(/void startSecretVault\(\{data,authorized,getSecret:target=>[\s\S]*?\.catch\(\(\)=>console\.error\('Local secret panel unavailable'\)\);/,'');
  code=code.replace('const queue = [];',"jobs.set('beef0000-0000-4000-8000-000000000001',{id:'beef0000-0000-4000-8000-000000000001',kind:'image',state:'running',created:Date.now(),request:{historyScope:'workspace'}});const queue = [];");
  code=code.replace('async function recordJobHistory(job){return historySerial(async()=>{','async function recordJobHistory(job){return historySerial(async()=>{await new Promise(r=>setTimeout(r,700));');
  const failRequest='bbbbbbbb-1111-4111-8111-111111111111';code=code.replace('const receipt=await workspaceArchive.add(publicJob(job,true));','if(job.request?.clientRequestId===\"'+failRequest+'\")throw Error(\"Synthetic archive write failure\");const receipt=await workspaceArchive.add(publicJob(job,true));');
  // Use synthetic media execution only in this isolated fixture. The real
  // gateway still computes route, parameters, job receipts and history.
  // Exercise the real inventory and automatic routing. Only the two mocked
  // workers below have synthetic model markers, no other engines are installed.
  const models=path.join(fixture,'local-ai','models');
  for(const [folder,name] of [['image-generation/checkpoints','DreamShaper_8_pruned.safetensors'],['speech-synthesis','silero-v5-ru.pt']]){
    await fs.mkdir(path.join(models,folder),{recursive:true});
    await fs.writeFile(path.join(models,folder,name),'synthetic inventory marker');
  }
  code=code.replace('async function runImage(input, job, video=false) {','async function runImage(input, job, video=false) { if(input.prompt==="fixture-cat. Стиль: акварель"){const file=job.id+".png";await fs.writeFile(path.join(outputs,file),Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+a0uUAAAAASUVORK5CYII=","base64"));return {file,width:1,height:1};}');

  code=code.replace('async function runAudio(kind,input,job) {','async function runAudio(kind,input,job) { if(kind==="speech"&&input.prompt==="Привет, тест."&&input.speechCompare===true){const file=job.id+".wav";await fs.writeFile(path.join(outputs,file),Buffer.from("synthetic speech comparison"));return {file,speech:{language:"ru",requestedLanguage:"auto",engine:"silero-multi",voice:"aidar,baya,ru_alexandr",mixedScript:false,comparison:true,segments:[{voice:"aidar",label:"Айдар",startSeconds:0,durationSeconds:1},{voice:"baya",label:"Бая",startSeconds:1.5,durationSeconds:1},{voice:"ru_alexandr",label:"Александр",startSeconds:3,durationSeconds:1}]}};}');

  await fs.writeFile(path.join(dir,'server.mjs'),code);
  async function start(){child=spawn(process.execPath,[path.join(dir,'server.mjs')],{cwd:fixture,windowsHide:true,stdio:['ignore','pipe','pipe']});let log='';child.stdout.on('data',d=>log+=d.toString().slice(0,2000));child.stderr.on('data',d=>log+=d.toString().slice(0,2000));for(let i=0;i<250;i++){if(child.exitCode!==null)break;try{if((await fetch(url+'/healthz')).ok)return}catch{}await wait(100)}throw Error('Fixture gateway failed to start: '+log.slice(0,4000))}
  async function stop(){if(child&&child.exitCode===null){const exited=new Promise(r=>child.once('exit',r));child.kill();await exited}child=null}
  await start();
  const key=(await fs.readFile(path.join(fixture,'data','access-token.txt'),'utf8')).trim(),headers={Authorization:'Bearer '+key,'Content-Type':'application/json'};
  const requestId=crypto.randomUUID(),body={mode:'quick',priority:'fast',prompt:'Solve (x-2)(x+3)=0',clientRequestId:requestId,historyScope:'workspace'};
  const submit=async input=>{const r=await fetch(url+'/v1/workflow/jobs',{headers,method:'POST',body:JSON.stringify(input)});assert.equal(r.status,202);return r.json()};
  async function finished(id){for(let i=0;i<100;i++){const j=await (await fetch(url+'/v1/jobs/'+id,{headers})).json();if(j.finished&&['done','error','cancelled'].includes(j.state))return j;await wait(100)}throw Error('Fixture job did not finish')}
  const first=await submit(body),duplicate=await submit(body);assert.equal(first.id,duplicate.id);assert.equal(first.request.clientRequestId,requestId);
  let sawSaving=false;for(let i=0;i<20;i++){const j=await(await fetch(url+'/v1/jobs/'+first.id,{headers})).json();if(j.saving){assert.equal(j.state,'running');assert.equal(j.finished,undefined);assert.equal(j.result,undefined);sawSaving=true;break}if(j.finished)break;await wait(25)}assert.equal(sawSaving,true,'saving must be observable before terminal response');
  let live=await finished(first.id);assert.equal(live.state,'done');assert.ok(live.result.text);const exactResult=live.result.text;assert.equal(engineCalls,0);
  const liveRows=await(await fetch(url+'/v1/jobs',{headers})).json(),liveRow=liveRows.find(j=>j.id===first.id);assert.ok(liveRow);assert.equal(liveRow.result,undefined);assert.equal(liveRow.resultAvailable,true);
  const exactRows=await(await fetch(url+'/v1/jobs?requestId='+requestId,{headers})).json();assert.deepEqual(exactRows.map(j=>j.id),[first.id]);assert.equal(exactRows[0].result,undefined);
  assert.equal((await fetch(url+'/v1/jobs?requestId=bad',{headers})).status,400);
  assert.deepEqual(await(await fetch(url+'/v1/jobs?requestId='+crypto.randomUUID(),{headers})).json(),[]);
  const c=await submit({...body,historyScope:'chat',clientRequestId:crypto.randomUUID()});assert.notEqual(c.id,first.id);assert.equal(c.request.prompt,undefined);await finished(c.id);
  // Archive writes are awaited in the worker cleanup. Verify metadata file before stopping.
  const metaPath=path.join(fixture,'data','workspace-jobs',first.id+'.meta.enc');for(let i=0;i<30;i++){try{await fs.stat(metaPath);break}catch{}await wait(100)}
  await fs.stat(metaPath);await stop();
  // More than 100 newer synthetic receipts must not hide the older workflow.
  const seedArchive=createWorkspaceJobArchive(path.join(fixture,'data')),speechIds=[];
  for(let i=0;i<105;i++){const id=crypto.randomUUID(),created=Date.now()+1000+i;speechIds.push(id);await seedArchive.add({id,kind:'speech',state:'done',created,finished:created+1,request:{historyScope:'workspace',clientRequestId:crypto.randomUUID()},result:{text:'Synthetic speech receipt'}})}
  const chainId=crypto.randomUUID(),childId=crypto.randomUUID(),unrelatedId=crypto.randomUUID(),chainCreated=Date.now()-10000;
  await seedArchive.add({id:chainId,kind:'workflow',state:'done',created:chainCreated,finished:chainCreated+1,request:{historyScope:'workspace'},result:{steps:[{task:'speech',state:'done',result:{file:childId+'.wav'}},{task:'chat',state:'done',result:{file:unrelatedId+'.wav'}},{task:'image',state:'done',result:{file:'../outside.png'}}]}});
  const childPath=path.join(fixture,'data','outputs',childId+'.wav'),otherPath=path.join(fixture,'data','outputs',unrelatedId+'.wav'),childInput=path.join(fixture,'data','outputs',childId+'-input.wav');await fs.writeFile(childPath,'generated child');await fs.writeFile(otherPath,'other result');await fs.writeFile(childInput,'source');
  await start();
  const chainDelete=await fetch(url+'/v1/jobs/history/delete',{method:'POST',headers,body:JSON.stringify({scope:'workflow',ids:[chainId],deleteOutputs:true,device:'host'})});assert.equal(chainDelete.status,200);assert.equal((await chainDelete.json()).deletedFiles,1);await assert.rejects(fs.stat(childPath),{code:'ENOENT'});assert.equal(await fs.readFile(otherPath,'utf8'),'other result');assert.equal(await fs.readFile(childInput,'utf8'),'source');
  const sameDelete=await fetch(url+'/v1/jobs/history/delete',{method:'POST',headers,body:JSON.stringify({scope:'workflow',ids:[chainId],deleteOutputs:true,device:'host'})});assert.deepEqual(await sameDelete.json(),{removed:[],missing:[chainId],deletedFiles:0});
  let cursor=null;const seen=new Set();for(let i=0;i<6;i++){
    const response=await fetch(url+'/v1/jobs?scope=speech&limit=20'+(cursor?'&cursor='+encodeURIComponent(cursor):''),{headers});assert.equal(response.status,200);const page=await response.json();assert.ok(page.rows.every(j=>j.kind==='speech'&&!j.result));for(const row of page.rows){assert.ok(!seen.has(row.id));seen.add(row.id)}cursor=page.nextCursor;if(!cursor)break;
  }assert.equal(seen.size,speechIds.length);assert.equal(cursor,null);
  for(const query of ['scope=unknown','limit=0','limit=100','cursor=bad'])assert.equal((await fetch(url+'/v1/jobs?'+query,{headers})).status,400);
  const oldExact=await(await fetch(url+'/v1/jobs?requestId='+requestId,{headers})).json();assert.deepEqual(oldExact.map(j=>j.id),[first.id]);assert.equal(oldExact[0].result,undefined);
  const summary=await(await fetch(url+'/v1/jobs/'+first.id+'?summary=1',{headers})).json();assert.equal(summary.id,first.id);assert.equal(summary.result,undefined);assert.equal(summary.resultAvailable,true);
  const repeated=await submit(body);assert.equal(repeated.id,first.id);assert.equal(repeated.archived,true);assert.equal(repeated.result.text,exactResult);
  const history=await(await fetch(url+'/v1/jobs?scope=workflow&limit=20',{headers})).json();assert.deepEqual(history.rows.map(j=>j.id),[first.id]);
  const searched=await(await fetch(url+'/v1/jobs?kind=workflow&state=done&limit=20&q='+encodeURIComponent('Solve'),{headers})).json();assert.deepEqual(searched.rows.map(j=>j.id),[first.id]);
  const byLabel=await(await fetch(url+'/v1/jobs?kind=speech&limit=2&q='+encodeURIComponent('озвучка'),{headers})).json();assert.equal(byLabel.rows.length,2);assert.ok(byLabel.nextCursor);
  const wrongKind=await(await fetch(url+'/v1/jobs?kind=image&limit=20&q='+encodeURIComponent('Solve'),{headers})).json();assert.deepEqual(wrongKind.rows,[]);

  const archived=await (await fetch(url+'/v1/jobs/'+first.id,{headers})).json();assert.equal(archived.archived,true);assert.equal(archived.resultAvailable,true);assert.equal(archived.result.text,exactResult);
  const saved=await fetch(url+'/v1/exchange/save-result',{method:'POST',headers,body:JSON.stringify({jobId:first.id,name:'archive-fixture.md'})});assert.equal(saved.status,201);
  const rows=await (await fetch(url+'/v1/jobs?scope=workflow',{headers})).json();const row=rows.find(j=>j.id===first.id);assert.equal(row.resultAvailable,true);assert.equal(row.result,undefined);
  assert.equal((await fetch(url+'/v1/jobs/'+c.id,{headers})).status,404);assert.equal((await fetch(url+'/v1/jobs/'+first.id)).status,401);
  const deleteHistory=async (scope,ids,auth=headers)=>fetch(url+'/v1/jobs/history/delete',{method:'POST',headers:auth,body:JSON.stringify({scope,ids})});
  assert.equal((await deleteHistory('workflow',[first.id],{'Content-Type':'application/json'})).status,401);
  assert.equal((await deleteHistory('image',[first.id])).status,403);
  assert.equal((await deleteHistory('home',[first.id,'beef0000-0000-4000-8000-000000000001'])).status,409);
  assert.equal((await fetch(url+'/v1/jobs/'+first.id,{headers})).status,200);
  const second=await submit({...body,clientRequestId:crypto.randomUUID()});await finished(second.id);
  const invalid=await deleteHistory('workflow',[first.id,'invalid']);assert.equal(invalid.status,400);
  const firstFile=path.join(fixture,'data','outputs',first.id+'.txt'),secondFile=path.join(fixture,'data','outputs',second.id+'.txt'),sourceFile=path.join(fixture,'data','outputs',second.id+'-input.png');
  await fs.writeFile(firstFile,'fixture one');await fs.writeFile(secondFile,'fixture two');await fs.writeFile(sourceFile,'source untouched');
  const privateDelete=await deleteHistory('workflow',[c.id]);assert.equal(privateDelete.status,403);
  const third=await submit({...body,clientRequestId:crypto.randomUUID()});await finished(third.id);
  const failedArchive=await submit({...body,clientRequestId:failRequest});const failedSaved=await finished(failedArchive.id);assert.equal(failedSaved.state,'done');assert.ok(failedSaved.result.text);assert.match(failedSaved.historyWarning,/архив недоступен/);assert.equal(failedSaved.resultAvailable,true);
  const deleted=await deleteHistory('workflow',[first.id,third.id]);assert.equal(deleted.status,200);assert.deepEqual((await deleted.json()).removed,[first.id,third.id]);assert.equal(await fs.readFile(firstFile,'utf8'),'fixture one');
  const deviceDelete=async device=>fetch(url+'/v1/jobs/history/delete',{method:'POST',headers,body:JSON.stringify({scope:'workflow',ids:[second.id],deleteOutputs:true,device})});
  assert.equal((await deviceDelete('client')).status,400);assert.equal(await fs.readFile(secondFile,'utf8'),'fixture two');
  const device=await deviceDelete('host');assert.equal(device.status,200);assert.equal((await device.json()).deletedFiles,1);await assert.rejects(fs.stat(secondFile),{code:'ENOENT'});assert.equal(await fs.readFile(sourceFile,'utf8'),'source untouched');
  assert.equal((await fetch(url+'/v1/jobs/'+first.id,{headers})).status,404);
  assert.equal((await fetch(url+'/v1/jobs/'+second.id,{headers})).status,404);
  const repeat=await deleteHistory('workflow',[first.id,second.id]);assert.equal(repeat.status,200);
  await stop();await start();
  assert.equal((await fetch(url+'/v1/jobs/'+failedArchive.id,{headers})).status,404);
  assert.ok(!(await (await fetch(url+'/v1/jobs',{headers})).json()).some(j=>j.id===first.id||j.id===second.id));
  assert.equal((await fetch(url+'/v1/jobs/'+first.id,{headers})).status,404);
  assert.equal(engineCalls,0); // calculator path did not load any AI model
  // A media result commissioned in ordinary chat goes to the same workflow
  // entry point, remains visible from the chat job, and has a sanitized tool receipt.
  const mediaPrompt='Создай изображение: fixture-cat. Стиль: акварель',mediaChatId=crypto.randomUUID();
  const media=await submit({mode:'quick',priority:'balanced',prompt:mediaPrompt,userPrompt:mediaPrompt,historyScope:'chat',clientRequestId:mediaChatId});
  const completed=await finished(media.id);assert.equal(completed.state,'done');assert.equal(completed.result.planSource,'direct_media');
  const artifact=completed.result.steps[0].result.file;
  const imageHistory=await (await fetch(url+'/v1/jobs?scope=image&limit=20',{headers})).json();
  const mediaRow=imageHistory.rows.find(j=>j.request?.mediaReceipt);assert.ok(mediaRow);assert.notEqual(mediaRow.id,media.id);
  const archivedMedia=await (await fetch(url+'/v1/jobs/'+mediaRow.id,{headers})).json();assert.deepEqual(archivedMedia.result,{file:artifact,width:1,height:1});
  assert.equal(archivedMedia.request.prompt,undefined);assert.equal(archivedMedia.request.clientRequestId,undefined);
  const actualFile=await fetch(url+'/v1/files/'+artifact,{headers});assert.equal(actualFile.status,200);
  assert.equal((await fetch(url+'/v1/files/'+artifact)).status,401);
  const payloadBytes=Buffer.from(await actualFile.arrayBuffer());assert.deepEqual(payloadBytes,await fs.readFile(path.join(fixture,'data','outputs',artifact)));
  assert.equal(archivedMedia.resultAvailable,true);
  const exported=await fetch(url+'/v1/exchange/save-result',{method:'POST',headers,body:JSON.stringify({file:archivedMedia.result.file,name:'chat-media-fixture.png'})});assert.equal(exported.status,201);
  assert.deepEqual(await fs.readFile(path.join(fixture,'Files To(or)Frow Local Model','From Local Model','chat-media-fixture.png')),payloadBytes);

  await stop();await start();
  assert.equal((await fetch(url+'/v1/jobs/'+media.id,{headers})).status,404);
  assert.equal((await fetch(url+'/v1/jobs/'+mediaRow.id,{headers})).status,200);
  const shared=await fetch(url+'/v1/jobs/history/delete',{method:'POST',headers,body:JSON.stringify({scope:'image',ids:[mediaRow.id],deleteOutputs:true,device:'host'})});assert.equal(shared.status,409);
  const record=await fetch(url+'/v1/jobs/history/delete',{method:'POST',headers,body:JSON.stringify({scope:'image',ids:[mediaRow.id]})});assert.equal(record.status,200);
  assert.equal((await fs.stat(path.join(fixture,'data','outputs',artifact))).isFile(),true);
  const naturalPrompt='Смотри, я хочу, чтобы ты сделал мне звучку вот этой фразы различными голосами, которые сам выберешь.\nПривет, тест.';
  const speechJob=await submit({mode:'quick',priority:'balanced',prompt:naturalPrompt,userPrompt:naturalPrompt,historyScope:'chat',clientRequestId:crypto.randomUUID()});
  const speechDone=await finished(speechJob.id);assert.equal(speechDone.state,'done');assert.equal(speechDone.result.planSource,'direct_media');
  assert.equal(speechDone.result.steps[0].result.speech.segments.length,3);assert.match(speechDone.result.text,/0:00 · Айдар/);assert.match(speechDone.result.text,/0:03 · Александр/);
  assert.match(speechDone.result.text,/Привет, тест/);assert.ok(!speechDone.result.text.includes('которые сам выберешь'));
  const speechRows=await(await fetch(url+'/v1/jobs?scope=speech&limit=99',{headers})).json();
  const speechReceipt=speechRows.rows.find(row=>row.request?.mediaReceipt&&row.selection?.model==='silero-ru');assert.ok(speechReceipt);
  const savedSpeech=await(await fetch(url+'/v1/jobs/'+speechReceipt.id,{headers})).json();
  assert.equal(savedSpeech.result.speech.comparison,true);assert.equal(savedSpeech.result.speech.segments.length,3);
  assert.equal(savedSpeech.result.file,speechDone.result.steps[0].result.file);assert.equal(savedSpeech.result.text,undefined);assert.ok(!JSON.stringify(savedSpeech).includes('Привет, тест.'));


 }finally{if(child&&child.exitCode===null){child.kill();await new Promise(r=>child.once('exit',r))}await new Promise(r=>mock.close(r));const real=await fs.realpath(fixture);assert.equal(path.dirname(real),base);assert.match(path.basename(real),/^studio-workspace-http-test-/);await fs.rm(real,{recursive:true,force:true})}
});
