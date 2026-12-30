import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import http from 'node:http';
import crypto from 'node:crypto';
import {spawn} from 'node:child_process';
import {fileURLToPath} from 'node:url';
const app=path.dirname(path.dirname(fileURLToPath(import.meta.url))),sleep=ms=>new Promise(r=>setTimeout(r,ms));
async function listen(s){await new Promise((resolve,reject)=>{s.once('error',reject);s.listen(0,'127.0.0.1',resolve)});return s.address().port}
test('real HTTP call session routes isolate raw turns, preserve call context, generate only local summary and recover repeat hangup',{timeout:90000},async t=>{
 const base=await fs.realpath(os.tmpdir()),fixture=await fs.mkdtemp(path.join(base,'studio-agent-call-http-')),dir=path.join(fixture,'app');
 await fs.mkdir(path.join(dir,'public'),{recursive:true});await fs.mkdir(path.join(fixture,'data'));
 for(const f of await fs.readdir(app))if((f.endsWith('.mjs')&&f!=='server.mjs')||['catalog.json','speech-voices.json'].includes(f))await fs.copyFile(path.join(app,f),path.join(dir,f));
 await fs.copyFile(path.join(app,'public','studio-charts.js'),path.join(dir,'public','studio-charts.js'));
 const received=[];const mock=http.createServer(async(req,res)=>{const cs=[];for await(const c of req)cs.push(c);const b=cs.length?JSON.parse(Buffer.concat(cs).toString('utf8')):null;res.setHeader('content-type','application/json');if(req.url==='/api/tags')res.end(JSON.stringify({models:[{name:'qwen3.5:0.8b'},{name:'qwen3.5:4b'}]}));else if(req.url==='/api/show')res.end(JSON.stringify({capabilities:['completion','vision','tools']}));else if(req.url==='/api/chat'){received.push(b);const last=b.messages.findLast(m=>m.role==='user')?.content||'',isSummary=last.includes('Стенограмма / промежуточные итоги');const result={message:{content:isSummary?'Итог: обсуждены два синтетических вопроса.':'Ответ на синтетическую реплику.'},done:true,done_reason:'stop',eval_count:7,prompt_eval_count:20};if(b.stream){res.setHeader('content-type','application/x-ndjson');res.end(JSON.stringify(result)+'\n')}else res.end(JSON.stringify(result));}else if(req.url==='/api/ps')res.end('{"models":[]}');else res.end('{}')});
 const mockPort=await listen(mock),guard=http.createServer(),port=await listen(guard);await new Promise(r=>guard.close(r));let child,log='';
 t.after(async()=>{if(child&&child.exitCode===null){child.kill();await Promise.race([new Promise(r=>child.once('exit',r)),sleep(2500)])}mock.closeAllConnections();await new Promise(r=>mock.close(r));const real=await fs.realpath(fixture);assert.equal(path.dirname(real),base);assert.match(path.basename(real),/^studio-agent-call-http-/);await fs.rm(real,{recursive:true,force:true,maxRetries:3})});
 let code=await fs.readFile(path.join(app,'server.mjs'),'utf8');
 code=code.replace("server.listen(8787,'127.0.0.1'","server.listen("+port+",'127.0.0.1'").replace("const ollama = 'http://127.0.0.1:11434';","const ollama = 'http://127.0.0.1:"+mockPort+"';").replace("const comfy = 'http://127.0.0.1:8188';","const comfy = 'http://127.0.0.1:"+mockPort+"';").replace('const runtimeFreeGiB = ()=>os.freemem()/1024**3;','const runtimeFreeGiB = ()=>10;').replace(/void startSecretVault\(\{data,authorized,getSecret:target=>[\s\S]*?\.catch\(\(\)=>console\.error\('Local secret panel unavailable'\)\);/,'');
 const speechStub="speech:(input,job)=>runAudio('speech',input,job)";
 assert.ok(code.includes(speechStub));code=code.replace(speechStub,"speech:async(input,job)=>{const file=job.id+'.wav';await fs.writeFile(path.join(outputs,file),Buffer.from('fixture-wav'));return {file}}");
 await fs.writeFile(path.join(dir,'server.mjs'),code);child=spawn(process.execPath,[path.join(dir,'server.mjs')],{cwd:fixture,windowsHide:true,stdio:['ignore','pipe','pipe']});child.stdout.on('data',d=>log+=String(d).slice(0,2000));child.stderr.on('data',d=>log+=String(d).slice(0,2000));
 const url='http://127.0.0.1:'+port;let ready=false;for(let i=0;i<250;i++){if(child.exitCode!==null)break;try{if((await fetch(url+'/healthz')).ok){ready=true;break}}catch{}await sleep(100)}assert.ok(ready,log.slice(0,4000));
 const key=(await fs.readFile(path.join(fixture,'data','access-token.txt'),'utf8')).trim(),headers={Authorization:'Bearer '+key,'Content-Type':'application/json','X-Studio-Browser-Session':crypto.randomBytes(32).toString('hex')};
 const headersB={...headers,'X-Studio-Browser-Session':crypto.randomBytes(32).toString('hex')};
 async function req(route,body,expected=200,sessionHeaders=headers){const r=await fetch(url+'/v1'+route,{headers:sessionHeaders,...(body===undefined?{}:{method:'POST',body:JSON.stringify(body)})});const j=await r.json();assert.equal(r.status,expected,route+' '+JSON.stringify(j));return j}
 await req('/language',{language:'ru'});
 const id=crypto.randomUUID(),t1=crypto.randomUUID(),t2=crypto.randomUUID();
 assert.equal((await fetch(url+'/v1/agent-dialog/call?id='+id)).status,401);assert.equal((await fetch(url+'/v1/agent-dialog/call/transcript?id='+id)).status,401);
 let started=await req('/agent-dialog/call/begin',{callId:id});assert.equal(started.call.status,'active');assert.deepEqual(started.state.messages,[]);
 assert.equal((await req('/agent-dialog/call/begin',{callId:id})).call.id,id);await req('/agent-dialog/call/transcript?id='+id,undefined,409);
 await req('/agent-dialog/send',{expectedRevision:0,turnId:crypto.randomUUID(),content:'regular during call'},409);
 await req('/agent-dialog/send',{expectedRevision:0,turnId:crypto.randomUUID(),content:'old route',callTurn:true},400);
 const bId=crypto.randomUUID(),bTurn=crypto.randomUUID();
 assert.equal((await req('/agent-dialog',undefined,200,headersB)).callActivity,null);
 await req('/agent-dialog/call/begin',{callId:crypto.randomUUID()},409);
 assert.equal((await req('/agent-dialog/call/begin',{callId:bId},200,headersB)).call.id,bId);
 assert.equal((await req('/agent-dialog',undefined,200,headersB)).callActivity.id,bId);
 await req('/agent-dialog/call?id='+id,undefined,404,headersB);
 await req('/agent-dialog/call/end',{callId:id},404,headersB);
 await req('/agent-dialog/call/begin',{callId:id},404,headersB);
 await req('/audio/speech',{callSessionId:id,prompt:'synthetic'},404,headersB);
 const audio=await req('/audio/speech',{callSessionId:id,prompt:'synthetic spoken response',text:'synthetic spoken response'},202);
 const audioId=audio.id||audio.job?.id;assert.ok(audioId);
 await req('/jobs/'+audioId,undefined,404,headersB);
 const crossCancel=await fetch(url+'/v1/jobs/'+audioId,{method:'DELETE',headers:headersB});assert.equal(crossCancel.status,404);
 let audioDone;for(let i=0;i<100;i++){audioDone=await req('/jobs/'+audioId);if(audioDone.state==='done'||audioDone.status==='done')break;if(audioDone.state==='error')throw Error(JSON.stringify(audioDone));await sleep(100)}assert.equal(audioDone.result.file,audioId+'.wav');
 assert.equal((await fetch(url+'/v1/files/'+audioId+'.wav',{headers:headersB})).status,404);
 const audioFile=await fetch(url+'/v1/files/'+audioId+'.wav',{headers});assert.equal(audioFile.status,200);assert.equal(await audioFile.text(),'fixture-wav');
 await sleep(900);assert.equal((await fetch(url+'/v1/files/'+audioId+'.wav',{headers})).status,404);
 const bJob=await req('/agent-dialog/call/send',{callId:bId,turnId:bTurn,content:'DEVICE_B_SYNTHETIC'},202,headersB);
 const one=await req('/agent-dialog/call/send',{callId:id,turnId:t1,content:'PRIVATE_MARKER_FIRST synthetic conversation'},202);assert.ok(one.call.pending||one.call.lastReply?.turnId===t1);assert.equal('state' in one,false);assert.equal('messages' in one.call,false);
 async function pollTurn(tid){let c;for(let i=0;i<150;i++){c=(await req('/agent-dialog/call?id='+id)).call;if(c.lastReply?.turnId===tid&&!c.pending)return c;await sleep(100)}throw Error('Call reply timeout: '+JSON.stringify(c))}
 let c=await pollTurn(t1);assert.equal(c.lastReply.status,'done');assert.equal(c.lastReply.content,'Ответ на синтетическую реплику.');
 const main=await req('/agent-dialog');assert.deepEqual(main.messages,[]);assert.equal(main.callActivity.id,id);assert.ok(!JSON.stringify(main).includes('PRIVATE_MARKER'));
 assert.equal((await req('/agent-dialog/call/send',{callId:id,turnId:t1,content:'PRIVATE_MARKER_FIRST synthetic conversation'},202)).call.lastReply.turnId,t1);
 const two=await req('/agent-dialog/call/send',{callId:id,turnId:t2,content:'PRIVATE_MARKER_SECOND synthetic conversation'},202);c=await pollTurn(t2);assert.equal(c.lastReply.status,'done');assert.ok(received.some(r=>r.messages.some(m=>m.content.includes('PRIVATE_MARKER_FIRST'))&&r.messages.some(m=>m.content.includes('PRIVATE_MARKER_SECOND'))),'call context includes previous turn');
 assert.ok(received.some(r=>r.messages.some(m=>m.content.includes('DEVICE_B_SYNTHETIC'))&&!r.messages.some(m=>m.content.includes('PRIVATE_MARKER'))),'browser B isolated model context');
 assert.ok(received.filter(r=>r.messages.some(m=>m.content.includes('PRIVATE_MARKER'))).every(r=>!r.messages.some(m=>m.content.includes('DEVICE_B_SYNTHETIC'))),'browser A isolated model context');
 const ending=await req('/agent-dialog/call/end',{callId:id});assert.ok(['summarizing','ended'].includes(ending.call.status));
 let final;for(let i=0;i<180;i++){final=await req('/agent-dialog');if(final.messages.some(m=>m.kind==='call-summary'))break;await sleep(100)}
 assert.equal(final.messages.length,2,JSON.stringify(final));assert.equal(final.messages[1].kind,'call-summary');assert.match(final.messages[1].content,/Итог/);assert.equal(final.messages[1].turnCount,2);assert.ok(!JSON.stringify(final).includes('PRIVATE_MARKER'));
 assert.equal((await req('/agent-dialog',undefined,200,headersB)).callActivity.id,bId);
 assert.deepEqual((await req('/agent-dialog',undefined,200,headersB)).messages,[]);
 await req('/agent-dialog/call/transcript?id='+id,undefined,404,headersB);
 await req('/agent-dialog/call/end',{callId:bId},200,headersB);
 let bFinal;for(let i=0;i<180;i++){bFinal=await req('/agent-dialog',undefined,200,headersB);if(bFinal.messages.some(m=>m.kind==='call-summary'))break;await sleep(100)}
 assert.ok(bFinal.messages.some(m=>m.kind==='call-summary'&&m.callId===bId));
 assert.ok(!bFinal.messages.some(m=>m.callId===id));assert.ok(!(await req('/agent-dialog')).messages.some(m=>m.callId===bId));
 await req('/agent-dialog/call/transcript?id='+bId,undefined,404);
 assert.match((await req('/agent-dialog/call/transcript?id='+bId,undefined,200,headersB)).messages[0].content,/DEVICE_B_SYNTHETIC/);
 const again=await req('/agent-dialog/call/end',{callId:id});assert.equal(again.call.summaryStatus,'saved');assert.equal((await req('/agent-dialog')).messages.length,2);
 const transcript=await req('/agent-dialog/call/transcript?id='+id);assert.deepEqual(transcript.messages.map(m=>m.role),['user','assistant','user','assistant']);assert.match(transcript.messages[0].content,/PRIVATE_MARKER_FIRST/);assert.match(transcript.messages[2].content,/PRIVATE_MARKER_SECOND/);assert.ok(transcript.messages.every(m=>!('files' in m)&&!('attachmentLabel' in m)&&!('images' in m)));assert.equal(transcript.turnCount,2);assert.equal(final.messages[1].startedAt,transcript.created);assert.equal(final.messages[1].endedAt,transcript.endedAt);await req('/agent-dialog/call/transcript?id='+crypto.randomUUID(),undefined,404);await req('/agent-dialog/call/transcript?id=..%2f',undefined,400);
 assert.ok(received.some(r=>r.messages.some(m=>m.content.includes('Стенограмма')&&m.content.includes('PRIVATE_MARKER_FIRST')&&m.content.includes('PRIVATE_MARKER_SECOND'))),'summarizer receives all call transcript locally');
 if(one.job)await req('/jobs/'+one.job.id,undefined,404);if(two.job)await req('/jobs/'+two.job.id,undefined,404);
 const encrypted=await fs.readFile(path.join(fixture,'data','agent-calls',id+'.enc'));assert.equal(encrypted.includes(Buffer.from('PRIVATE_MARKER')),false);
 for(const fname of ['job-history.json','chat-history.enc']){const file=await fs.readFile(path.join(fixture,'data',fname)).catch(()=>null);if(file)assert.equal(file.includes(Buffer.from('PRIVATE_MARKER')),false)}
 const empty=crypto.randomUUID();await req('/agent-dialog/call/begin',{callId:empty});const e=await req('/agent-dialog/call/end',{callId:empty});assert.equal(e.call.status,'ended');assert.equal(e.call.summaryStatus,'skipped');assert.equal((await req('/agent-dialog')).messages.length,2);
 let dialog=await req('/agent-dialog');const summary=dialog.messages.find(m=>m.kind==='call-summary'&&m.role==='assistant');assert.ok(summary);
 const unauthorized=await fetch(url+'/v1/agent-dialog/visibility',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({expectedRevision:dialog.revision,turnId:summary.turnId,messageId:summary.id,mode:'message',hidden:true})});assert.equal(unauthorized.status,401);
 dialog=await req('/agent-dialog/visibility',{expectedRevision:dialog.revision,turnId:summary.turnId,messageId:summary.id,mode:'message',hidden:true});assert.equal(dialog.messages.length,0);assert.equal(dialog.hiddenCount,1);const hidden=await req('/agent-dialog/hidden');assert.equal(hidden.messages.length,1);assert.equal(hidden.messages[0].callId,id);assert.equal((await req('/agent-dialog/call/transcript?id='+id)).messages.length,4);
 await req('/agent-dialog/visibility',{expectedRevision:dialog.revision-1,turnId:summary.turnId,messageId:summary.id,mode:'message',hidden:false},409);
 dialog=await req('/agent-dialog/visibility',{expectedRevision:dialog.revision,turnId:summary.turnId,messageId:summary.id,mode:'message',hidden:false});assert.equal(dialog.messages.length,2);
 const normalId=crypto.randomUUID();await req('/agent-dialog/send',{expectedRevision:dialog.revision,turnId:normalId,content:'PRIVATE_HIDDEN_REQUEST synthetic ordinary turn'},202);
 for(let i=0;i<80;i++){dialog=await req('/agent-dialog');if(!dialog.pending&&dialog.messages.some(m=>m.turnId===normalId&&m.role==='assistant'))break;await sleep(100)}assert.ok(!dialog.pending);const request=dialog.messages.find(m=>m.turnId===normalId&&m.role==='user');
 dialog=await req('/agent-dialog/visibility',{expectedRevision:dialog.revision,turnId:normalId,messageId:request.id,mode:'message',hidden:true});assert.ok(!dialog.messages.some(m=>m.id===request.id));assert.ok(dialog.messages.some(m=>m.turnId===normalId&&m.role==='assistant'&&m.partialTurn));
 const nextId=crypto.randomUUID();await req('/agent-dialog/send',{expectedRevision:dialog.revision,turnId:nextId,content:'Synthetic next question'},202);
 for(let i=0;i<80;i++){dialog=await req('/agent-dialog');if(!dialog.pending&&dialog.messages.some(m=>m.turnId===nextId&&m.role==='assistant'))break;await sleep(100)}
 assert.ok(!received.at(-1).messages.some(m=>m.content.includes('PRIVATE_HIDDEN_REQUEST')));assert.ok(received.at(-1).messages.some(m=>m.role==='assistant'&&m.content==='Ответ на синтетическую реплику.'));

});
