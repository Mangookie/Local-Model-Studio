/* One bounded process owned by Studio; only the model remains warm.
 * Audio files and output lifecycle remain the server's responsibilities. */
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import crypto from 'node:crypto';
import {spawn} from 'node:child_process';
const MAX_INPUT=12*1024*1024;
const same=(a,b)=>path.resolve(a).toLowerCase()===path.resolve(b).toLowerCase();
const unavailable=message=>Object.assign(new Error(message),{status:503});
const bad=message=>Object.assign(new Error(message),{status:400});
export function createCallAsr({root,python=path.join(root,'local-ai','tools','ComfyUI_windows_portable','python_embeded','python.exe'),outputDir=path.join(root,'data','outputs'),privateOutputDir=null,freeGiB=()=>os.freemem()/2**30,spawnWorker=spawn,ttlMs=30000,pollMs=750,timeoutMs=50000,coldFloor=5,warmFloor=3.5}={}){
 if(!path.isAbsolute(root)||!path.isAbsolute(python)||!path.isAbsolute(outputDir)||privateOutputDir!==null&&!path.isAbsolute(privateOutputDir)||!Number.isFinite(ttlMs)||ttlMs<1||ttlMs>45000||pollMs<1||timeoutMs<100||timeoutMs>90000||coldFloor<4||warmFloor<3||warmFloor>coldFloor)throw Error('Invalid call ASR configuration');
 let owner=null,busy=false,idleTimer=null,watchdog=null;
 const free=()=>Number(freeGiB());
 const safe=(n)=>Number.isFinite(n)&&n>=warmFloor;
 const clearIdle=()=>{clearTimeout(idleTimer);idleTimer=null};
 const clearWatch=()=>{clearInterval(watchdog);watchdog=null};
 function releaseOwner(o,reason=unavailable('Call ASR released')){
  if(!o)return Promise.resolve();
  clearIdle();clearWatch();if(!o.failure)o.failure=reason;
  o.rejectReady?.(o.failure);o.rejectRequest?.(o.failure);
  if(!o.ending){o.ending=true;try{o.child.kill()}catch{}}
  return o.closed;
 }
 async function release(){const o=owner;if(o)await releaseOwner(o)}
 function scheduleIdle(o){
  clearIdle();if(owner!==o||o.ending||busy)return;
  idleTimer=setTimeout(()=>{if(owner===o&&!busy)void releaseOwner(o)},ttlMs);idleTimer.unref?.();
 }
 function spawnOwned(){
  const o={child:null,ending:false,failure:null,ready:false,request:null,buffer:'',startup:{},closed:null};
  const child=spawnWorker(python,[path.join(root,'app','call_asr_worker.py')],{cwd:root,windowsHide:true,stdio:['pipe','pipe','pipe'],env:{...process.env,PYTHONUTF8:'1',PYTHONDONTWRITEBYTECODE:'1',HF_HUB_OFFLINE:'1',TRANSFORMERS_OFFLINE:'1'}});o.child=child;owner=o;
  o.readyPromise=new Promise((resolve,reject)=>{o.resolveReady=resolve;o.rejectReady=reject});o.readyPromise.catch(()=>{});
  o.closed=new Promise(resolve=>{
   let closed=false;
   const finish=()=>{if(closed)return;closed=true;const e=o.failure||unavailable('Call ASR worker ended');o.rejectReady?.(e);o.rejectRequest?.(e);if(owner===o){owner=null;clearIdle();clearWatch()}resolve()};
   child.once('close',finish);child.once('error',finish);
  });
  child.stdin.on('error',()=>{void releaseOwner(o,unavailable('Call ASR input failed'))});
  // Stderr is deliberately not stored, to avoid retaining sensitive paths.
  child.stderr.resume();
  child.stdout.on('data',chunk=>{
   if(o.ending)return;o.buffer+=chunk.toString('utf8');
   if(o.buffer.length>32768){void releaseOwner(o,unavailable('Call ASR output limit'));return}
   let i;while((i=o.buffer.indexOf('\n'))>=0){
    const line=o.buffer.slice(0,i).trim();o.buffer=o.buffer.slice(i+1);let msg;
    try{msg=JSON.parse(line)}catch{void releaseOwner(o,unavailable('Call ASR invalid response'));return}
    if(!o.ready&&msg.type==='ready'){o.ready=true;o.startup=msg.timings||{};o.baseAvailable=msg.baseAvailable===true;o.resolveReady(msg);continue}
    if(!o.request||msg.id!==o.request||!['result','error'].includes(msg.type)){void releaseOwner(o,unavailable('Call ASR response mismatch'));return}
    const resolve=o.resolveRequest,reject=o.rejectRequest;o.request=null;o.resolveRequest=o.rejectRequest=null;
    if(msg.type==='error'){reject(msg.code==='duration'?bad('Call voice turn exceeds 21 seconds'):unavailable('Call ASR failed'))}
    else resolve(msg);
   }
  });
  watchdog=setInterval(()=>{if(owner===o&&!safe(free()))void releaseOwner(o,unavailable('Call ASR memory guard'))},pollMs);watchdog.unref?.();
  return o;
 }
 async function validate(input,target,language){
  if(!['auto','ru','en'].includes(language)||!path.isAbsolute(input)||!path.isAbsolute(target)||path.extname(target).toLowerCase()!=='.txt'||same(input,target))throw bad('Invalid call audio paths');const base=privateOutputDir&&same(path.dirname(input),privateOutputDir)&&same(path.dirname(target),privateOutputDir)?privateOutputDir:same(path.dirname(input),outputDir)&&same(path.dirname(target),outputDir)?outputDir:null;if(!base)throw bad('Invalid call audio paths');if(base===privateOutputDir&&(!/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}-input\.(?:wav|webm|ogg|mp4|m4a|mp3|aac|flac|mov)$/.test(path.basename(input))||path.basename(target)!==path.basename(input).slice(0,36)+'.txt'))throw bad('Invalid private call audio paths');
  const dir=await fs.lstat(base),real=await fs.realpath(base);if(!dir.isDirectory()||dir.isSymbolicLink()||!same(real,base))throw bad('Invalid call audio directory');
  const src=await fs.lstat(input);if(!src.isFile()||src.isSymbolicLink()||src.nlink!==1||src.size<1||src.size>MAX_INPUT||!same(await fs.realpath(input),input))throw bad('Invalid call audio input');
  if(await fs.lstat(target).catch(e=>{if(e.code==='ENOENT')return null;throw e}))throw bad('Call ASR output exists');
 }
 async function transcribe({input,target,language='auto',signal}={}){
  signal?.throwIfAborted();if(busy)throw Object.assign(Error('Call ASR already processing'),{status:409});busy=true;clearIdle();let o=null,timer=null,abort=null,success=false;const begin=performance.now();
  try{
   await validate(input,target,language);signal?.throwIfAborted();
   if(owner?.ending)await owner.closed;
   const warm=!!owner?.ready;
   if(!safe(free())||!warm&&free()<coldFloor)throw unavailable('Insufficient memory for call ASR');
   o=owner||spawnOwned();
   abort=()=>{void releaseOwner(o,signal.reason||new DOMException('Aborted','AbortError'))};
   signal?.addEventListener('abort',abort,{once:true});if(signal?.aborted)abort();
   timer=setTimeout(()=>{void releaseOwner(o,unavailable('Call ASR timed out'))},timeoutMs);timer.unref?.();
   await o.readyPromise;signal?.throwIfAborted();if(o.ending)throw o.failure;
   if(!safe(free()))throw unavailable('Call ASR memory guard');
   const id=crypto.randomUUID();o.request=id;
   const reply=new Promise((resolve,reject)=>{o.resolveRequest=resolve;o.rejectRequest=reject});
   o.child.stdin.write(JSON.stringify({id,input,target,language})+'\n');
   const msg=await reply;signal?.throwIfAborted();
   const st=await fs.lstat(target);if(!st.isFile()||st.isSymbolicLink()||st.nlink!==1||st.size>16000||!same(await fs.realpath(target),target))throw unavailable('Invalid call transcript');
   const t=msg.transcription;if(!t||t.requestedLanguage!==language||!(t.language===null||typeof t.language==='string'&&/^[a-z]{2,3}$/.test(t.language))||!(t.languageProbability===null||Number.isFinite(t.languageProbability)&&t.languageProbability>=0&&t.languageProbability<=1))throw unavailable('Invalid call ASR metadata');
   success=true;
   const tier=['base','small'].includes(msg.tier)?msg.tier:null,reason=['base-unavailable','long-turn','base-load-failed','empty','complex','language-confidence','recognition-confidence'].includes(msg.fallbackReason)?msg.fallbackReason:null;return {timings:{...(warm?{}:o.startup),...msg.timings,totalMs:Math.round(performance.now()-begin)},transcription:t,warm:typeof msg.modelWarm==='boolean'?msg.modelWarm:warm,workerWarm:warm,tier,model:tier?'whisper-'+tier:null,fallbackReason:reason,attempts:[0,1,2].includes(msg.attempts)?msg.attempts:undefined,quality:msg.quality&&Object.fromEntries(['avgLogprob','maxNoSpeech','maxCompression'].filter(k=>Number.isFinite(msg.quality[k])).map(k=>[k,msg.quality[k]])),decoder:['pyav','ffmpeg'].includes(msg.decoder)?msg.decoder:undefined};
  }finally{
   clearTimeout(timer);if(abort)signal?.removeEventListener('abort',abort);
   if(o&&!success)await releaseOwner(o);busy=false;if(success&&o&&!o.ending)scheduleIdle(o);
  }
 }
 return {transcribe,release,state:()=>({busy,warm:!!owner?.ready&&!owner?.ending,pid:owner?.child.pid||null})};
}
