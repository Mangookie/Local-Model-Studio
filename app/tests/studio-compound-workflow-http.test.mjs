// Real HTTP gateway + real workflow orchestration, with media engines replaced
// only in an isolated synthetic copy. No heavy generation, local user files,
// credentials, models or running Studio instance are touched.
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
async function listen(server){await new Promise((resolve,reject)=>{server.once('error',reject);server.listen(0,'127.0.0.1',resolve)});return server.address().port}
const prompt='создай небольшое стихотворение и по нему же сделай его озвучку различных его частей различными голосами, а так же картинку по его мотивам 2048на2048 пикселей';
const poem='Снег ложится на крыши домов,\nНочь зажигает фонарь.\n\nСвет возвращается в тихий сад,\nУтро рисует январь.';
function replaceFunction(code,first,next,replacement){
 const a=code.indexOf(first),b=code.indexOf(next,a+first.length);assert.ok(a>=0&&b>a,first+' fixture boundary missing');return code.slice(0,a)+replacement+'\n'+code.slice(b)
}
test('real HTTP compound auto/team dispatch, planOnly and dependent mocked media stages',{timeout:150000},async()=>{
 const base=await fs.realpath(os.tmpdir()),fixture=await fs.mkdtemp(path.join(base,'studio-compound-http-test-'));
 const textIds=['qwen3.5:0.8b','qwen3.5:4b','qwen2.5-coder:1.5b','qwen2.5-coder:7b'];
 const inputs=[];let child;
 const mock=http.createServer(async(req,res)=>{
  const chunks=[];for await(const c of req)chunks.push(c);const input=chunks.length?JSON.parse(Buffer.concat(chunks).toString('utf8')):null;res.setHeader('content-type','application/json');
  if(req.url==='/api/tags')res.end(JSON.stringify({models:textIds.map(name=>({name}))}));
  else if(req.url==='/api/show')res.end(JSON.stringify({capabilities:['completion','tools']}));
  else if(req.url==='/api/ps')res.end('{"models":[]}');
  else if(req.url==='/api/chat'){inputs.push(input);let content=poem;
   // Deliberately incomplete coordinator answer. Guarded execution must still
   // use every user-authorized real stage (not tell the user to do it externally).
   if(input.format?.properties?.steps)content=JSON.stringify({steps:[{task:'chat',title:'Write external instructions'}]});
   if(input.stream===true){res.setHeader('content-type','application/x-ndjson');res.end(JSON.stringify({message:{content},done:true,prompt_eval_count:5,eval_count:3,eval_duration:1e9})+'\n')}
   else res.end(JSON.stringify({message:{content},prompt_eval_count:5,eval_count:3,eval_duration:1e9}));
  }else res.end('{}');
 });
 try{
  const mockPort=await listen(mock),guard=http.createServer(),port=await listen(guard);await new Promise(r=>guard.close(r));
  await fs.mkdir(path.join(fixture,'app','public'),{recursive:true});await fs.mkdir(path.join(fixture,'data'),{recursive:true});
  for(const name of (await fs.readdir(app)).filter(n=>n==='catalog.json'||n.endsWith('.mjs')&&n!=='server.mjs'))await fs.copyFile(path.join(app,name),path.join(fixture,'app',name));
  await fs.copyFile(path.join(app,'public','studio-charts.js'),path.join(fixture,'app','public','studio-charts.js'));
  const allIds=[...textIds,'DreamShaper_8_pruned.safetensors','silero-ru','realesrgan-x4plus'];
  await fs.writeFile(path.join(fixture,'data','model-validation.json'),JSON.stringify(Object.fromEntries(allIds.map(id=>[id,{state:'passed'}]))));
  const modelsDir=path.join(fixture,'local-ai','models');await fs.mkdir(modelsDir,{recursive:true});
  const manifest=JSON.parse(await fs.readFile(path.join(app,'speech-voices.json'),'utf8'));
  for(const p of manifest.packages){p.size=3;await fs.writeFile(path.join(modelsDir,p.file),'abc');}
  await fs.writeFile(path.join(fixture,'app','speech-voices.json'),JSON.stringify(manifest));
  const checkpoints=path.join(fixture,'local-ai','tools','ComfyUI_windows_portable','ComfyUI','models','checkpoints'),up=path.join(fixture,'local-ai','tools','realesrgan');
  await fs.mkdir(checkpoints,{recursive:true});await fs.mkdir(up,{recursive:true});
  await fs.writeFile(path.join(checkpoints,'DreamShaper_8_pruned.safetensors'),'fixture-only');await fs.writeFile(path.join(up,'realesrgan-ncnn-vulkan.exe'),'fixture-only never executable');
  const pythonDir=path.join(fixture,'local-ai','tools','ComfyUI_windows_portable','python_embeded');await fs.mkdir(pythonDir,{recursive:true});await fs.writeFile(path.join(pythonDir,'python.exe'),'fixture-only never executable');
  let code=await fs.readFile(path.join(app,'server.mjs'),'utf8');
  code=code.replace("server.listen(8787,'127.0.0.1'","server.listen("+port+",'127.0.0.1'").replace("const ollama = 'http://127.0.0.1:11434';","const ollama = 'http://127.0.0.1:"+mockPort+"';").replace("const comfy = 'http://127.0.0.1:8188';","const comfy = 'http://127.0.0.1:"+mockPort+"';").replace('const runtimeFreeGiB = ()=>os.freemem()/1024**3;','const runtimeFreeGiB = ()=>12;');
  code=code.replace(/void startSecretVault\(\{data,authorized,getSecret:target=>[\s\S]*?\.catch\(\(\)=>console\.error\('Local secret panel unavailable'\)\);/,'');
  // PNG fixture writes the real requested dimensions. All media records are
  // marked synthetic and stored only in this test directory.
  code=replaceFunction(code,'async function runImage(','async function ffmpeg(',"async function fixturePng(w,h){\n const {deflateSync}=await import('node:zlib');\n const chunk=(type,bytes)=>{const label=Buffer.from(type),content=Buffer.concat([label,bytes]);let crc=0xffffffff;for(const b of content){crc^=b;for(let i=0;i<8;i++)crc=(crc>>>1)^((crc&1)?0xedb88320:0)}const len=Buffer.alloc(4),tail=Buffer.alloc(4);len.writeUInt32BE(bytes.length);tail.writeUInt32BE((crc^0xffffffff)>>>0);return Buffer.concat([len,content,tail])}; \n const header=Buffer.alloc(13);header.writeUInt32BE(w,0);header.writeUInt32BE(h,4);header[8]=8;header[9]=2;\n return Buffer.concat([Buffer.from([137,80,78,71,13,10,26,10]),chunk('IHDR',header),chunk('IDAT',deflateSync(Buffer.alloc((3*w+1)*h))),chunk('IEND',Buffer.alloc(0))]);\n}\nasync function fixtureReceipt(kind,input){await fs.appendFile(path.join(data,'synthetic-media.jsonl'),JSON.stringify({kind,...input})+'\\n')}\nasync function runImage(input,job,video=false){\n if(video)throw Error('fixture video forbidden');const settings=mediaGenerationSettings(input,false);\n await fixtureReceipt('image',{prompt:input.prompt,width:settings.width,height:settings.height});\n const file=job.id+'.png';await fs.writeFile(path.join(outputs,file),await fixturePng(settings.width,settings.height),{flag:'wx'});\n return {file,width:settings.width,height:settings.height,seed:1};\n}");
  code=replaceFunction(code,'async function runUpscale(','async function upload(',"async function runUpscale(input,job){\n if(!Buffer.isBuffer(input.verifiedMediaBytes))throw Error('fixture expected owned input bytes');\n const bytes=input.verifiedMediaBytes,w=bytes.readUInt32BE(16),h=bytes.readUInt32BE(20);\n await fixtureReceipt('upscale',{scale:input.scale,sourceWidth:w,sourceHeight:h});\n const file=job.id+'.png',width=w*input.scale,height=h*input.scale;await fs.writeFile(path.join(outputs,file),await fixturePng(width,height),{flag:'wx'});\n return {file,width,height,scale:input.scale};\n}");
  code=code.replace('const exec = promisify(execFile);',"const realExec=promisify(execFile);\nfunction fixtureWav(frames){const wav=Buffer.alloc(44+frames*2);wav.write('RIFF',0);wav.writeUInt32LE(wav.length-8,4);wav.write('WAVEfmt ',8);wav.writeUInt32LE(16,16);wav.writeUInt16LE(1,20);wav.writeUInt16LE(1,22);wav.writeUInt32LE(16000,24);wav.writeUInt32LE(32000,28);wav.writeUInt16LE(2,32);wav.writeUInt16LE(16,34);wav.write('data',36);wav.writeUInt32LE(frames*2,40);return wav;}\nconst exec=async(file,args,opts)=>{\n if(typeof args[0]==='string'&&args[0].endsWith('audio_worker.py')&&args[1]==='speech'){\n  await fixtureReceipt('speech',{prompt:args[2],language:args[4],speechEngine:args[5],speechCompare:args[6]==='compare'});\n  if(await fs.stat(path.join(data,'fixture-force-policy')).catch(()=>null))throw Object.assign(Error('Synthetic policy refusal'),{stderr:'WinError 4551: application control policy'});\n  await fs.writeFile(args[3],fixtureWav(16000),{flag:'wx'});\n  return {stdout:JSON.stringify({timings:{totalMs:2},speech:{voice:'aidar, baya',engine:'silero-multi',language:args[4],requestedLanguage:args[4],mixedScript:false}})};\n }\n if(args[0]==='-I'&&typeof args[1]==='string'&&args[1].endsWith('windows_multi_worker.py')){\n  const parts=JSON.parse(args[2]);await fixtureReceipt('windows-fallback',{parts});\n  if(!Array.isArray(parts)||parts.length!==2)throw Error('fixture accepts two parts');\n  await fs.writeFile(args[3],fixtureWav(20800),{flag:'wx'});\n  return {stdout:JSON.stringify({timings:{totalMs:2},speech:{engine:'windows-winrt',language:'ru',requestedLanguage:'ru',mixedScript:false,voice:'Fixture male, Fixture female',multiPart:true,segments:[{voice:'windows_male',label:'Fixture male',startSeconds:0,durationSeconds:.5},{voice:'windows_female',label:'Fixture female',startSeconds:.7,durationSeconds:.6}]}})};\n }\n return realExec(file,args,opts)\n};");

  await fs.writeFile(path.join(fixture,'app','server.mjs'),code);
  child=spawn(process.execPath,[path.join(fixture,'app','server.mjs')],{cwd:fixture,windowsHide:true,stdio:['ignore','pipe','pipe']});
  let log='';child.stdout.on('data',d=>log+=String(d).slice(0,2000));child.stderr.on('data',d=>log+=String(d).slice(0,2000));
  const url='http://127.0.0.1:'+port;let ready=false;
  for(let i=0;i<250;i++){if(child.exitCode!==null)break;try{if((await fetch(url+'/healthz')).ok){ready=true;break}}catch{}await delay(100)}
  assert.ok(ready,'fixture startup: '+log.slice(0,4000));const key=(await fs.readFile(path.join(fixture,'data','access-token.txt'),'utf8')).trim(),headers={Authorization:'Bearer '+key,'Content-Type':'application/json'};
  async function jobFor(body){
   const response=await fetch(url+'/v1/workflow/jobs',{method:'POST',headers,body:JSON.stringify({mode:'deep',priority:'balanced',prompt,userPrompt:prompt,requestedTextModel:'qwen2.5-coder:7b',historyScope:'chat',...body})});
   assert.equal(response.status,202,await response.clone().text());let j=await response.json();
   for(let i=0;i<350&&['queued','running','cancelling'].includes(j.state);i++){await delay(100);j=await (await fetch(url+'/v1/jobs/'+j.id,{headers})).json()}
   return j;
  }
  const plan=await jobFor({workflowDispatch:'auto',planOnly:true});
  assert.equal(plan.state,'done',JSON.stringify(plan));assert.equal(plan.result.planSource,'compound_auto');assert.equal(plan.result.analyzer.state,'skipped');assert.equal(inputs.length,0);assert.deepEqual(plan.result.steps.map(s=>s.task),['chat','speech','image','upscale']);assert.equal(plan.result.steps[3].params.width,2048);
  assert.equal(await fs.stat(path.join(fixture,'data','synthetic-media.jsonl')).catch(()=>null),null,'planOnly must not call media');
  const teamPlan=await jobFor({workflowDispatch:'team',planOnly:true});assert.equal(teamPlan.state,'done');assert.equal(teamPlan.result.analyzer.state,'pending');assert.match(teamPlan.result.analyzer.id,/qwen2.5-coder/);assert.equal(inputs.length,0,'team planOnly never starts coordinator');
  const actual=await jobFor({workflowDispatch:'auto'});
  assert.equal(actual.state,'done',JSON.stringify(actual));assert.equal(actual.result.phase,'done');assert.deepEqual(actual.result.steps.map(s=>s.state),['done','done','done','done']);assert.equal(actual.result.text,poem);assert.equal(inputs.length,1);assert.equal(inputs[0].model,'qwen3.5:4b');
  assert.match(inputs[0].messages.at(-1).content,/сам законченный оригинальный текст/);assert.doesNotMatch(inputs[0].messages.at(-1).content,/2048на2048|различными голосами/);
  assert.doesNotMatch(inputs[0].messages.map(m=>m.content).join(' '),/studio-chart|studio-cards|studio-checklist|studio-diff/,'plain author must not receive the unrelated automatic visual guide');
  const receipts=(await fs.readFile(path.join(fixture,'data','synthetic-media.jsonl'),'utf8')).trim().split('\n').map(l=>JSON.parse(l));assert.deepEqual(receipts.map(r=>r.kind),['speech','image','upscale']);
  assert.match(receipts[0].prompt,/\(голос: aidar\) Снег ложится/);assert.match(receipts[0].prompt,/\(голос: baya\) Свет возвращается/);
  assert.ok(receipts[1].prompt.includes(poem));assert.deepEqual([receipts[1].width,receipts[1].height],[512,512]);assert.deepEqual([receipts[2].sourceWidth,receipts[2].sourceHeight,receipts[2].scale],[512,512,4]);
  const final=await fs.readFile(path.join(fixture,'data','outputs',actual.result.steps[3].result.file));assert.deepEqual([final.readUInt32BE(16),final.readUInt32BE(20)],[2048,2048]);
  assert.deepEqual(actual.metrics.stages.map(s=>s.kind),['chat','speech','image','upscale']);
  const team=await jobFor({workflowDispatch:'team'});assert.equal(team.state,'done',JSON.stringify(team));assert.equal(team.result.analyzer.state,'failed');assert.deepEqual(team.result.steps.map(s=>s.state),['done','done','done','done']);
  assert.equal(inputs.length,3);assert.match(inputs[1].model,/qwen2.5-coder/);assert.ok(inputs[1].options.num_predict<=220);assert.equal(inputs[2].model,'qwen3.5:4b');assert.deepEqual(team.metrics.stages.map(s=>s.kind),['planner','chat','speech','image','upscale']);
  // A selected project file remains available to the actual author, not the
  // fixed-ID coordinator. Team execution, safety, and explicit source data
  // remain unchanged; ordinary chart tests cover the general visual guide.
  const created=await fetch(url+'/v1/projects/create',{method:'POST',headers,body:JSON.stringify({name:'Compound fixture'})});assert.equal(created.status,201);const project=await created.json();
  const saved=await fetch(url+'/v1/projects/write',{method:'POST',headers,body:JSON.stringify({project:project.id,path:'reference.txt',text:'SYNTHETIC_REFERENCE_MARKER: a local reference about a snow garden',expectedSha256:null})});assert.ok(saved.ok,await saved.clone().text());
  const before=inputs.length,projectTeam=await jobFor({workflowDispatch:'team',projectId:project.id,selectedFiles:['reference.txt']});
  assert.equal(projectTeam.state,'done',JSON.stringify(projectTeam));assert.equal(inputs.length,before+2);
  assert.match(inputs[before].model,/qwen2.5-coder/);assert.equal(inputs[before+1].model,'qwen3.5:4b');
  assert.doesNotMatch(inputs[before].messages.map(m=>m.content).join(' '),/SYNTHETIC_REFERENCE_MARKER/);
  assert.match(inputs[before+1].messages.map(m=>m.content).join(' '),/SYNTHETIC_REFERENCE_MARKER/);
  assert.doesNotMatch(inputs[before+1].messages.map(m=>m.content).join(' '),/studio-chart|studio-cards|studio-checklist|studio-diff/);
  // Exercise the real policy catch and fallback validator using mocked subprocess
  // receipts. Two distinct actual-tool labels must survive into the result.
  await fs.writeFile(path.join(fixture,'data','fixture-force-policy'),'synthetic');
  const fallback=await jobFor({workflowDispatch:'auto'});assert.equal(fallback.state,'done',JSON.stringify(fallback));assert.equal(fallback.result.phase,'done');
  const voice=fallback.result.steps[1];assert.equal(voice.actualModel,'windows-winrt');assert.equal(voice.result.speech.multiPart,true);assert.match(voice.result.fallbackReason,/политик/);assert.equal(voice.params.fallbackUsed,true);assert.deepEqual(voice.result.speech.segments.map(v=>v.label),['Fixture male','Fixture female']);
  const wav=await fs.readFile(path.join(fixture,'data','outputs',voice.result.file));assert.equal(wav.readUInt32LE(24),16000);assert.equal((wav.length-44)/32000,1.3);
  const receiptsAfterFallback=(await fs.readFile(path.join(fixture,'data','synthetic-media.jsonl'),'utf8')).trim().split('\n').map(l=>JSON.parse(l));const fallbackReceipt=receiptsAfterFallback.filter(r=>r.kind==='windows-fallback');assert.equal(fallbackReceipt.length,1);assert.equal(fallbackReceipt[0].parts.join('\n\n'),poem);
  const namedPrompt=prompt.replace('различными голосами','различными голосами Бая и Айдар');const named=await jobFor({workflowDispatch:'auto',prompt:namedPrompt,userPrompt:namedPrompt});assert.equal(named.result.phase,'failed');assert.equal(named.result.steps[1].state,'failed');assert.equal(named.result.steps[3].state,'done');assert.ok(!named.result.steps[1].result);
  const finalReceipts=(await fs.readFile(path.join(fixture,'data','synthetic-media.jsonl'),'utf8')).trim().split('\n').map(l=>JSON.parse(l));assert.equal(finalReceipts.filter(r=>r.kind==='windows-fallback').length,1,'explicit voices cannot be replaced');


  // Persistent agent dialog: actual encrypted store + real HTTP queue, only the model/media engines are synthetic.
  const call=async(route,body)=>{const r=await fetch(url+route,{headers,...(body===undefined?{}:{method:'POST',body:JSON.stringify(body)})});return {status:r.status,data:await r.json()}};
  const getDialog=async()=>{const r=await call('/v1/agent-dialog');assert.equal(r.status,200);return r.data};
  let dialog=await getDialog();assert.equal(dialog.messages.length,0);
  const settings=await call('/v1/agent-dialog/settings',{expectedRevision:dialog.revision,patch:{model:'qwen3.5:4b',contextMessages:32,reasoning:false}});assert.equal(settings.status,200);dialog=settings.data;
  const agentProject=await call('/v1/projects/create',{name:'Agent QA'});assert.equal(agentProject.status,201);const agentProjectId=agentProject.data.id;
  const write=await call('/v1/projects/write',{project:agentProjectId,path:'note.txt',text:'agent fixture reference',expectedSha256:null});assert.equal(write.status,200);
  const switchId=crypto.randomUUID(),switchCount=inputs.length,switched=await call('/v1/agent-dialog/send',{expectedRevision:dialog.revision,turnId:switchId,content:'Открой проект Agent QA'});assert.equal(switched.status,202,JSON.stringify(switched.data));dialog=switched.data.state;assert.equal(dialog.projectId,agentProjectId);assert.equal(dialog.pending,null);assert.equal(inputs.length,switchCount,'scope switch does not load model');
  const sentId=crypto.randomUUID(),send=await call('/v1/agent-dialog/send',{expectedRevision:dialog.revision,turnId:sentId,content:'Расскажи о note.txt в проекте Agent QA'});assert.equal(send.status,202,JSON.stringify(send.data));assert.ok(send.data.state.pending||send.data.state.messages.some(m=>m.role==='assistant'&&m.turnId===sentId));
  for(let i=0;i<200;i++){dialog=await getDialog();if(!dialog.pending)break;await delay(100)}
  assert.equal(dialog.pending,null);const reply=dialog.messages.find(m=>m.role==='assistant'&&m.turnId===sentId);assert.equal(reply?.status,'done',JSON.stringify(reply));assert.ok(reply.content);assert.ok(inputs.at(-1).messages.some(m=>m.content.includes('agent fixture reference')));
  const duplicate=await call('/v1/agent-dialog/send',{expectedRevision:dialog.revision,turnId:sentId,content:'Расскажи о note.txt в проекте Agent QA'});assert.equal(duplicate.status,202);assert.equal(duplicate.data.state.messages.filter(m=>m.turnId===sentId).length,2);
  const clearId=crypto.randomUUID(),clear=await call('/v1/agent-dialog/send',{expectedRevision:dialog.revision,turnId:clearId,content:'Без проекта, ответь коротко о погоде'});assert.equal(clear.status,202,JSON.stringify(clear.data));for(let i=0;i<200;i++){dialog=await getDialog();if(!dialog.pending)break;await delay(100)}
  assert.equal(dialog.pending,null);assert.equal(dialog.projectId,'');assert.ok(!JSON.stringify(inputs.at(-1).messages).includes('agent fixture reference'));assert.ok(!JSON.stringify(inputs.at(-1).messages).includes('Расскажи о note.txt'));
  const archive=await call('/v1/agent-dialog/archive',{expectedRevision:dialog.revision});assert.equal(archive.status,200);assert.equal(archive.data.messages.length,0);assert.equal(archive.data.archives.length,1);const archived=await call('/v1/agent-dialog/archive?id='+encodeURIComponent(archive.data.archives[0].id));assert.equal(archived.status,200);assert.ok(archived.data.messages.some(m=>m.turnId===sentId));
  const normal=await call('/v1/chat-history');assert.equal(normal.status,200);assert.equal(normal.data.chats.length,0,'agent chat stays separate from ordinary chats');

 }finally{
  if(child&&child.exitCode===null){child.kill();await Promise.race([new Promise(r=>child.once('exit',r)),delay(2000)])}
  mock.closeAllConnections();await new Promise(r=>mock.close(r));
  const resolved=await fs.realpath(fixture);assert.equal(path.dirname(resolved),base);assert.match(path.basename(resolved),/^studio-compound-http-test-/);await fs.rm(resolved,{recursive:true,force:true});
 }
});

