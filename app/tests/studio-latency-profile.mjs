// Opt-in Windows benchmark. Use a private copy of the HTTP gateway, random
// loopback ports and new credentials. No Studio sessions, prompts or outputs.
import fs from 'node:fs/promises';
import {readdirSync,lstatSync} from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import net from 'node:net';
import {randomBytes,randomUUID} from 'node:crypto';
import {pathToFileURL,fileURLToPath} from 'node:url';
import {setTimeout as delay} from 'node:timers/promises';
import {execFileSync} from 'node:child_process';
import assert from 'node:assert/strict';

const home=fileURLToPath(new URL('../../',import.meta.url));
const app=path.join(home,'app');
const mode=process.argv[2],model=process.argv[3]||'qwen2.5-coder:1.5b';
assert.ok(['chat','audio','ocr','vision','blocked','image','verify'].includes(mode),'Choose chat, audio, ocr, vision, blocked, image or verify');
assert.ok(['auto','qwen2.5-coder:1.5b','qwen2.5-coder:7b','qwen3.5:0.8b','qwen3.5:4b'].includes(model));
function idle(){
 const out=execFileSync(path.join(process.env.SystemRoot,'System32','netstat.exe'),['-ano','-p','tcp'],{windowsHide:true,encoding:'utf8'});
 if(!/TCP/.test(out)||/^\s*TCP\s+\S+:(?:11434|8188)\s+0\.0\.0\.0:0/m.test(out))throw Error('Cannot confirm idle workers');
 const ps='pwsh.exe';
 const state=execFileSync(ps,['-NoProfile','-NonInteractive','-Command',
  "$s=& './scripts/cli/Invoke-LocalAI.ps1' -Task status | ConvertFrom-Json; if($s.running -eq $false -and $s.queue -eq 0){'idle'}"],
  {cwd:home,windowsHide:true,encoding:'utf8',timeout:15000,stdio:['ignore','pipe','ignore']});
 assert.ok(state.trim()==='idle','Studio is busy or unreachable');
 // Every active call is persisted at creation and on touch. Refuse even
 // recently ended calls for longer than the 15 minute idle timeout.
 const calls=path.join(home,'data/agent-calls');
 if(lstatSync(calls,{throwIfNoEntry:false})){
  assert.ok(lstatSync(calls).isDirectory());
  for(const name of readdirSync(calls).filter(n=>/\.(enc|tmp)$/i.test(n))){
   const st=lstatSync(path.join(calls,name));
   assert.ok(st.isFile()&&Date.now()-st.mtimeMs>16*60000,'Possible active call');
  }
 }
}
async function reserve(){
 const sock=net.createServer(s=>s.destroy());
 await new Promise((ok,fail)=>sock.once('error',fail).listen(0,'127.0.0.1',ok));
 return sock;
}
const ms=()=>Math.round(performance.now());
const ram=()=>Math.round(os.freemem()/2**30*100)/100;
idle();
if(mode==='verify'){
 const {createOnnxImageEngine}=await import('../onnx-image.mjs');
 const python=path.join(home,'local-ai/tools/ComfyUI_windows_portable/python_embeded/python.exe');
 const engine=createOnnxImageEngine({root:home,python,freeGiB:ram});
 for(const pass of ['first','repeat']){
  const start=ms();
  await engine.ensure(AbortSignal.timeout(90000));
  console.log({pass,verifyMs:ms()-start});
 }
 process.exit(0);
}
// The installed OCR worker only admits synthetic files under its selftest
// root. Keep its file allowlist intact and use a separate unique fixture.
const tmp=mode==='ocr'?path.join(home,'local-ai/tools/ocr/selftest'):os.tmpdir();
const base=await fs.realpath(tmp);
if(mode==='ocr')assert.equal(base.toLowerCase(),tmp.toLowerCase());
const dir=await fs.mkdtemp(path.join(base,'studio-latency-'));
const copy=path.join(dir,'app'),token=randomBytes(32).toString('hex');
let gateway,engine,comfy;
try{
 process.env.LOCAL_AI_CPU_ONLY='1';
 process.env.PYTHONDONTWRITEBYTECODE='1';
 await fs.mkdir(path.join(dir,'data'));
 await fs.writeFile(path.join(dir,'data/access-token.txt'),token,{flag:'wx'});
 await fs.mkdir(path.join(copy,'public'),{recursive:true});
 engine=await reserve();comfy=await reserve();
 const port=engine.address().port,comfyPort=comfy.address().port;
 for(const name of await fs.readdir(app)){
  if(!name.endsWith('.mjs')&&name!=='catalog.json')continue;
  let code=await fs.readFile(path.join(app,name),'utf8');
  if(['chat','vision'].includes(mode)&&process.argv[4]==='baseline'){
   if(name==='visual-instructions.mjs'){
    const marker="if(resolved==='auto'&&source.length<=120)";
    assert.ok(code.includes(marker));
    code=code.replace(marker,'if(false)');
   }
   if(name==='text-lifecycle.mjs')code=code.replace('let interval=Math.min(75,pollMs)','let interval=pollMs');
  }
  if(name==='server.mjs'){
   const at=code.indexOf("server.listen(8787,'127.0.0.1'");
   assert.ok(at>0&&code.indexOf('void startSecretVault(')>at);
   code=code.slice(0,at).replaceAll('127.0.0.1:11434','127.0.0.1:'+port)
    .replaceAll('127.0.0.1:8188','127.0.0.1:'+comfyPort)
    .replaceAll("path.join(root,'local-ai'","path.join(install,'local-ai'")
    .replaceAll('localModelPath(root,','localModelPath(install,').replaceAll('comfyModelPath(root,','comfyModelPath(install,')
    .replace("path.join(root,'app','audio_worker.py')","path.join(install,'app','audio_worker.py')")
    .replace('createMediaLifecycle({root,','createMediaLifecycle({root:install,')
    .replace('createCallAsr({root,','createCallAsr({root:install,')
    .replace('createOnnxImageEngine({root,','createOnnxImageEngine({root:install,');
   code='const install='+JSON.stringify(home)+';\n'+code+`
export const times={};
export function reset(){for(const key of Object.keys(times))delete times[key]}
function timed(label,fn){
 return async function(...args){
  const t=performance.now();
  try{return await fn.apply(this,args)}
  finally{times[label]=Math.round((times[label]||0)+performance.now()-t)}
 };
}
projectWorkspace.context=timed('contextMs',projectWorkspace.context);
modelStatus=timed('catalogMs',modelStatus);
recordJobHistory=timed('historyMs',recordJobHistory);
unloadOllama=timed('unloadOllamaMs',unloadOllama);
unloadComfy=timed('unloadComfyMs',unloadComfy);
textLifecycle.ensure=timed('ensureMs',textLifecycle.ensure);
textLifecycle.release=timed('releaseMs',textLifecycle.release);
onnxImageEngine.ensure=timed('verifyMs',onnxImageEngine.ensure);
onnxImageEngine.generate=timed('renderMs',onnxImageEngine.generate);
export const retained=()=>textWarm.retained;
export const blocked=()=>mediaLifecycle.recentTorchPolicyBlock();
export async function stop(){
 await callAsr.release();await textWarm.evict();await textLifecycle.release();
 await new Promise(ok=>server.close(ok));
}
export {server};
await new Promise((ok,fail)=>server.once('error',fail).listen(0,'127.0.0.1',ok));
`;
  }
  if(name==='text-lifecycle.mjs'){
   code=code.replaceAll('127.0.0.1:11434','127.0.0.1:'+port)
    .replaceAll("path.join(root,'local-ai'","path.join("+JSON.stringify(home)+",'local-ai'");
  }
  await fs.writeFile(path.join(copy,name),code);
 }
 await fs.copyFile(path.join(app,'public/studio-charts.js'),path.join(copy,'public/studio-charts.js'));
 await Promise.all([engine,comfy].map(s=>new Promise(ok=>s.close(ok))));
 gateway=await import(pathToFileURL(path.join(copy,'server.mjs')));
 const origin='http://127.0.0.1:'+gateway.server.address().port+'/v1/';
 async function api(route,body){
  const res=await fetch(origin+route,{headers:{Authorization:'Bearer '+token,'Content-Type':'application/json'},...(body?{method:'POST',body:JSON.stringify(body)}:{}),signal:AbortSignal.timeout(30000)});
  if(!res.ok)throw Error('HTTP '+res.status+' during '+route.split('/')[0]);
  return res.json();
 }
 const begin=ms(),catalog=(await api('models')).data;
 console.log({catalogMs:ms()-begin,installed:catalog.filter(m=>m.installed).length,freeGiB:ram()});
 async function run(route,input){
  idle();
  const freeGiB=ram();
  gateway.reset();
  const start=Date.now();
  let j=await api(route,{historyScope:'chat',clientRequestId:randomUUID(),async:true,safeMode:true,...input});
  const ackMs=Date.now()-start;
  let firstMs=null;
  while(['queued','running','cancelling'].includes(j.state)){
   await delay(50);j=await api('jobs/'+j.id);
   if(firstMs===null&&j.live?.text)firstMs=Date.now()-start;
  }
  const end=Date.now();
  if(route==='images/ocr'||input.requireVision)console.log({recognized:/test\s*123/i.test(j.result?.text),segments:j.result?.continuationSegments||1});
  if(input.callProfile)console.log({asr:j.result?.asr});
  const {queuedMs,preparationMs,handlerMs,cleanupMs,usage,workerTimings}=j.metrics;
  console.log(JSON.stringify({route,state:j.state,model:j.model,freeGiB,admissionMs:j.created-start,ackMs,queuedMs,preparationMs,handlerMs,cleanupMs,...gateway.times,usage,workerTimings,firstMs,afterFinishedMs:end-j.finished,wallMs:end-start,retained:gateway.retained(),hasText:!!j.result?.text?.trim(),policy4551:/4551/.test(j.error),historyWarning:!!j.historyWarning}));
  return j;
 }
 if(mode==='chat'){
  assert.ok(model==='auto'||catalog.some(m=>m.id===model&&m.installed&&m.resource.available));
  const req={model,messages:[{role:'user',content:'привет'}],reasoning:false,useExactCalculator:true,webSources:[]};
  const first=await run('chat/completions',req);
  if(first.state==='done'&&gateway.retained())await run('chat/completions',req);
 }
 if(mode==='audio'){
  const t=await run('audio/speech',{model:'silero-ru',language:'ru',speechEngine:'fast',prompt:'Привет. Проверка звука. Сегодня хорошая погода.'});
  assert.equal(t.state,'done');
  const bytes=await fs.readFile(path.join(dir,'data/outputs',t.id+'.wav'));
  const wav={file:'data:audio/wav;base64,'+bytes.toString('base64'),extension:'wav',language:'ru',ephemeralInput:true};
  for(const callProfile of [undefined,true,true]){
   assert.ok(ram()>=5);
   await run('audio/transcriptions',{...wav,model:'whisper-small',callProfile});
  }
 }
 if(mode==='blocked'){
  assert.ok(await gateway.blocked(),'No current policy denial');
  await run('audio/speech',{model:'silero-ru',prompt:'Привет.',language:'ru',speechEngine:'natural'});
  for(const route of ['images/generations','video/generate']){
   assert.ok(await gateway.blocked());
   await run(route,{model:'DreamShaper_8_pruned.safetensors',prompt:'A green hill',duration:2});
  }
 }
 if(mode==='image'){
  assert.ok(catalog.some(m=>m.id==='sd15-onnx-dml'&&m.installed&&m.resource.available));
  await run('images/generations',{model:'sd15-onnx-dml',prompt:'A green hill under blue sky',seed:1234,width:512,height:512});
 }
 if(mode==='vision'||mode==='ocr'){
  const python=path.join(home,'local-ai/tools/ComfyUI_windows_portable/python_embeded/python.exe');
  const png=execFileSync(python,['-I','-c','from PIL import Image,ImageDraw,ImageFont;import sys;im=Image.new("RGB",(384,144),"white");ImageDraw.Draw(im).text((20,30),"TEST 123",font=ImageFont.truetype("arial.ttf",56),fill="black");im.save(sys.stdout.buffer,"PNG")'],{windowsHide:true}).toString('base64');
  if(mode==='ocr')await run('images/ocr',{model:'pp-ocrv5-mobile-ru',file:'data:image/png;base64,'+png,extension:'png'});
  else await run('chat/completions',{model:'qwen3.5:0.8b',messages:[{role:'user',content:'Read the text.',images:[png]}],requireVision:true,max_tokens:32});
 }
}finally{
 await gateway?.stop();
 if(engine?.listening)engine.close();
 comfy?.close();
 const resolved=await fs.realpath(dir);
 assert.equal(path.dirname(resolved),base);assert.match(path.basename(resolved),/^studio-latency-[A-Za-z0-9]+$/);
 await fs.rm(resolved,{recursive:true,force:true,maxRetries:3});
}
