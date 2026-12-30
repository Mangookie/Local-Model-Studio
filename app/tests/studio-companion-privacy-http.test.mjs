import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import http from 'node:http';
import {spawn} from 'node:child_process';
import {fileURLToPath} from 'node:url';
const app=path.dirname(path.dirname(fileURLToPath(import.meta.url))),sleep=ms=>new Promise(r=>setTimeout(r,ms));
async function listen(s){await new Promise((resolve,reject)=>{s.once('error',reject);s.listen(0,'127.0.0.1',resolve)});return s.address().port}
test('companion camera requires native vision, never writes frame; transient voice input/output cleaned on success and failure',{timeout:90000},async t=>{
 const base=await fs.realpath(os.tmpdir()),fixture=await fs.mkdtemp(path.join(base,'studio-companion-privacy-'));
 const dir=path.join(fixture,'app'),output=path.join(fixture,'data','outputs');
 await fs.mkdir(path.join(dir,'public'),{recursive:true});await fs.mkdir(path.join(fixture,'data'));
 // Automatic ASR admission checks the offline inventory before dispatching
 // the fake worker. No weights or real voice files enter this fixture.
 const whisper=path.join(fixture,'local-ai','models','speech-recognition','whisper-small');
 await fs.mkdir(whisper,{recursive:true});
 await fs.writeFile(path.join(whisper,'model.bin'),'synthetic inventory marker');
 for(const f of await fs.readdir(app))if((f.endsWith('.mjs')&&f!=='server.mjs')||['catalog.json','speech-voices.json'].includes(f))await fs.copyFile(path.join(app,f),path.join(dir,f));
 await fs.copyFile(path.join(app,'public','studio-charts.js'),path.join(dir,'public','studio-charts.js'));
 const received=[];const mock=http.createServer(async(req,res)=>{const chunks=[];for await(const c of req)chunks.push(c);const b=chunks.length?JSON.parse(Buffer.concat(chunks).toString('utf8')):null;res.setHeader('content-type','application/json');if(req.url==='/api/tags')res.end(JSON.stringify({models:[{name:'qwen3.5:0.8b'},{name:'qwen2.5-coder:1.5b'}]}));else if(req.url==='/api/show')res.end(JSON.stringify({capabilities:b.model.startsWith('qwen3.5')?['completion','vision','tools']:['completion','tools']}));else if(req.url==='/api/chat'){received.push(b);const end={message:{content:'Synthetic circle'},done:true,done_reason:'stop',eval_count:3,prompt_eval_count:8};if(b.stream){res.setHeader('content-type','application/x-ndjson');res.end(JSON.stringify(end)+'\n')}else res.end(JSON.stringify(end));}else if(req.url==='/api/ps')res.end('{"models":[]}');else res.end('{}')});
 const mockPort=await listen(mock),guard=http.createServer(),port=await listen(guard);await new Promise(r=>guard.close(r));
 let child,log='';
 t.after(async()=>{if(child&&child.exitCode===null){child.kill();await Promise.race([new Promise(r=>child.once('exit',r)),sleep(2500)])}mock.closeAllConnections();await new Promise(r=>mock.close(r));const real=await fs.realpath(fixture);assert.equal(path.dirname(real),base);assert.match(path.basename(real),/^studio-companion-privacy-/);await fs.rm(real,{recursive:true,force:true,maxRetries:3})});
 // Only fixture worker is mocked; upload, cleanup, gateway, auth, job and vision path remain production.
 await fs.writeFile(path.join(dir,'fake-audio-worker.mjs'),"import fs from 'node:fs/promises';const [kind,input,output]=process.argv.slice(2);const data=await fs.readFile(input);await fs.writeFile(output,'Fixture transcript');if(data.toString()==='FAIL')process.exit(1);console.log(JSON.stringify({transcription:{requestedLanguage:'auto',language:'en',languageProbability:1}}));");
 let code=await fs.readFile(path.join(app,'server.mjs'),'utf8');
 code=code.replace("server.listen(8787,'127.0.0.1'","server.listen("+port+",'127.0.0.1'").replace("const ollama = 'http://127.0.0.1:11434';","const ollama = 'http://127.0.0.1:"+mockPort+"';").replace("const comfy = 'http://127.0.0.1:8188';","const comfy = 'http://127.0.0.1:"+mockPort+"';").replace('const runtimeFreeGiB = ()=>os.freemem()/1024**3;','const runtimeFreeGiB = ()=>10;').replace(/void startSecretVault\(\{data,authorized,getSecret:target=>[\s\S]*?\.catch\(\(\)=>console\.error\('Local secret panel unavailable'\)\);/,'');
 const a=code.indexOf('async function runAudio(kind,input,job)'),b=code.indexOf('async function localGeneration(',a);assert.ok(a>0&&b>a);
 const audio=code.slice(a,b).replace("const python=path.join(root,'local-ai','tools','ComfyUI_windows_portable','python_embeded','python.exe');","const python=process.execPath;").replace("const worker=path.join(root,'app','audio_worker.py');","const worker=path.join(root,'app','fake-audio-worker.mjs');");assert.match(audio,/fake-audio-worker/);code=code.slice(0,a)+audio+code.slice(b);
 await fs.writeFile(path.join(dir,'server.mjs'),code);
 child=spawn(process.execPath,[path.join(dir,'server.mjs')],{cwd:fixture,windowsHide:true,stdio:['ignore','pipe','pipe']});child.stdout.on('data',d=>log+=String(d).slice(0,2000));child.stderr.on('data',d=>log+=String(d).slice(0,2000));
 const url='http://127.0.0.1:'+port;let ready=false;for(let i=0;i<250;i++){if(child.exitCode!==null)break;try{if((await fetch(url+'/healthz')).ok){ready=true;break}}catch{}await sleep(100)}assert.ok(ready,log.slice(0,4000));
 const key=(await fs.readFile(path.join(fixture,'data','access-token.txt'),'utf8')).trim(),headers={Authorization:'Bearer '+key,'Content-Type':'application/json'};
 async function submit(route,body,expected=202){const r=await fetch(url+'/v1'+route,{headers,method:'POST',body:JSON.stringify(body)});assert.equal(r.status,expected,route);return r.json()}
 async function done(j){for(let i=0;i<120&&['queued','running','cancelling'].includes(j.state);i++){await sleep(100);j=await (await fetch(url+'/v1/jobs/'+j.id,{headers})).json()}return j}
 await submit('/language',{language:'ru'},200);
 const picture='iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+a0uUAAAAASUVORK5CYII=';
 const messages=[{role:'user',content:'Synthetic circle question',images:[picture]}];
 let no=await done(await submit('/chat/completions',{model:'qwen2.5-coder:1.5b',messages,requireVision:true,async:true}));
 assert.equal(no.state,'error');assert.match(no.error,/не поддерживает зрительное/);assert.equal(received.length,0);
 let yes=await done(await submit('/chat/completions',{model:'qwen3.5:0.8b',messages,requireVision:true,historyScope:'workspace',async:true}));
 assert.equal(yes.state,'done',yes.error);assert.equal(yes.result.context.attachments[0].visual,true);assert.equal(yes.request.historyScope,'chat');assert.equal(received.at(-1).messages.findLast(x=>x.role==='user').images[0],picture);assert.ok(!(await fs.readdir(output)).some(n=>n.includes('-chat-ocr')));
 const catalog=(await(await fetch(url+'/v1/models',{headers})).json()).data;assert.ok(catalog.find(m=>m.id==='qwen3.5:0.8b').visionResource.available);
 let stt=await done(await submit('/audio/transcriptions',{file:'data:audio/wav;base64,'+Buffer.from('fixture audio').toString('base64'),extension:'wav',ephemeralInput:true,historyScope:'workspace'}));
 assert.equal(stt.state,'done',stt.error);assert.equal(stt.result.text,'Fixture transcript');assert.equal(stt.result.file,undefined);assert.equal(stt.result.ephemeral,true);assert.equal(stt.request.historyScope,'chat');assert.ok(!(await fs.readdir(output)).some(n=>n.startsWith(stt.id)));
 const codec=await done(await submit('/audio/transcriptions',{file:'data:audio/webm;codecs=opus;base64,'+Buffer.from('fixture recorded webm').toString('base64'),extension:'webm',ephemeralInput:true,historyScope:'chat'}));assert.equal(codec.state,'done',codec.error);assert.equal(codec.result.ephemeral,true);assert.ok(!(await fs.readdir(output)).some(n=>n.startsWith(codec.id)));
 const invalidCodec=await done(await submit('/audio/transcriptions',{file:'data:audio/webm;foo=bad;base64,'+Buffer.from('fixture invalid parameter').toString('base64'),extension:'webm',ephemeralInput:true,historyScope:'chat'}));assert.equal(invalidCodec.state,'error');assert.ok(!(await fs.readdir(output)).some(n=>n.startsWith(invalidCodec.id)));
 let failed=await done(await submit('/audio/transcriptions',{file:'data:audio/wav;base64,'+Buffer.from('FAIL').toString('base64'),extension:'wav',ephemeralInput:true}));
 assert.equal(failed.state,'error');assert.ok(!(await fs.readdir(output)).some(n=>n.startsWith(failed.id)));
});

