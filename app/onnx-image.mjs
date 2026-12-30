// Optional, explicitly named Microsoft SD 1.5 ONNX engine. All downloaded
// binaries and weights remain in ignored local-ai directories.
import fs from 'node:fs/promises';
import {createReadStream} from 'node:fs';
import path from 'node:path';
import {createHash} from 'node:crypto';
import {spawn} from 'node:child_process';
import {localModelPath} from './model-layout.mjs';
export const ONNX_IMAGE_ID='sd15-onnx-dml';
export const ONNX_IMAGE_MIN_RAM=7;
const VERSION='1.24.4',REVISION='d7c229b23e94f49b4a74c279ba17ff1afb367c31';
const MODEL_FILES=[
 ['Stable-Diffusion-v1.5-text-encoder-float16.onnx',246461779,'52a100df352408d691cd741f9887827cb1e211608cad3ff4f9d85b22127eafee'],
 ['Stable-Diffusion-v1.5-vae-decoder-float16-fp32-instancenorm.onnx',99124333,'b25ae0f7ae9877104fe9bf6e9ca53a0b07562de741c4cd86f16e5205d56b3b6f'],
 ['sd-unet-v1.5-model-b2c4h64w64s77-float16-compute-and-inputs-layernorm.onnx',1719405068,'d680d78f36f5722c0205258337e91c41e0d552d17f812cffbe4f3fb138de3c82'],
 ['safety_checker_int32_reduceSum.onnx',608675745,'0d4bae3e59ebb23193897b60aa554820c60ca8d9b5bd46351b04071488aab14b'],
 ['tokenizer.json',2222656,'5e20ee7c61075a30c2118896987fe13d8b0f8f30a36ba0fbdb0754959c8d0bb4'],
 ['Text_Encoder_LICENSE.txt',214,'15712468f7eaa5e31bab2a2ee7445a301b7cd77e85b7a5378d38fa36a78620e6']
];
const RECORD='onnxruntime_directml-1.24.4.dist-info/RECORD';
const RECORD_SHA='ac45b78b37c0d860d4238549cdd4ac51e67c04ccf50f82cfffd4f8f81c2a3680';
const fail=(status,message)=>Object.assign(Error(message),{status,compoundSafe:true});
const same=(a,b)=>path.resolve(a).toLowerCase()===path.resolve(b).toLowerCase();
const validId=id=>typeof id==='string'&&/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i.test(id);
async function regular(base,name,size){
 const f=path.join(base,name),st=await fs.lstat(f);
 if(!st.isFile()||st.isSymbolicLink()||st.nlink!==1||!same(await fs.realpath(f),f)||size!==undefined&&st.size!==size)throw Error('Unverified local file');
 return {f,stamp:[st.size,st.mtimeMs,st.ctimeMs,st.ino,st.dev].join(':')};
}
async function sha(file,encoding='hex',signal){
 // Verify the same bytes in larger sequential reads. The UNet alone is
 // 1.7 GB, so the default 64 KiB buffer requires over 26,000 read events.
 const h=createHash('sha256');
 for await(const b of createReadStream(file,{signal,highWaterMark:1024*1024}))h.update(b);
 return h.digest(encoding);
}
export function createOnnxImageEngine({root,python,outputs,freeGiB,launch=spawn}){
 const runtime=path.join(root,'local-ai','tools','onnxruntime-directml-'+VERSION);
 const models=localModelPath(root,'sd15-onnx-microsoft-d7c229b');
 const worker=path.join(root,'app','sd15-onnx-worker.py');
 const hashes=new Map();
 let verifying=null;
 const validReceipt=async()=>{
  try{
   const {f}=await regular(models,'ready.json');const r=JSON.parse(await fs.readFile(f,'utf8'));
   if(r.model!==ONNX_IMAGE_ID||r.revision!==REVISION||r.runtime!==VERSION||r.validated!==true||r.width!==512||r.height!==512||r.steps!==20)return false;
   await Promise.all(MODEL_FILES.map(([name,size])=>regular(models,name,size)));
   await regular(runtime,RECORD);await regular(runtime,'onnxruntime/capi/onnxruntime_pybind11_state.pyd');await regular(runtime,'onnxruntime/capi/DirectML.dll');
   await fs.access(python);await fs.access(worker);return true;
  }catch{return false}
 };
 const status=async()=>{
  const ready=await validReceipt(),ram=freeGiB();
  return {installed:ready,resource:{available:ready&&ram>=ONNX_IMAGE_MIN_RAM,requiredGiB:ONNX_IMAGE_MIN_RAM,freeGiB:Math.round(ram*10)/10,reason:!ready?'Требуется установка и проверка Microsoft ONNX DirectML.':ram<ONNX_IMAGE_MIN_RAM?'Для DirectML необходимо не менее 7 ГиБ свободной ОЗУ.':'Проверенная локальная генерация 512×512 через DirectML.'},validation:ready?{state:'passed',reason:'Реальная локальная генерация 512×512, 20 шагов и проверка изображения.'}:null};
 };
 async function check(base,name,size,expected,encoding,signal){
  signal?.throwIfAborted();const {f,stamp}=await regular(base,name,size),key=f+'|'+expected;
  if(hashes.get(key)!==stamp){if(await sha(f,encoding,signal)!==expected)throw Error('Artifact integrity');const after=await regular(base,name,size);if(after.stamp!==stamp)throw Error('Artifact changed');hashes.set(key,stamp)}
 }
 async function verify(signal){
  if(!await validReceipt())throw fail(503,'Локальная модель DirectML не установлена или не проверена.');
  try{
   for(const [name,size,hash] of MODEL_FILES)await check(models,name,size,hash,'hex',signal);
   await check(runtime,RECORD,undefined,RECORD_SHA,'hex',signal);
   const record=await fs.readFile(path.join(runtime,RECORD),'utf8');
   for(const line of record.split(/\r?\n/)){
    if(!line||line===RECORD+',,')continue;
    const match=/^([A-Za-z0-9_.+\/-]+),sha256=([A-Za-z0-9_-]{43}),(\d+)$/.exec(line);
    if(!match||match[1].split('/').some(x=>!x||x==='.'||x==='..')||!match[1].startsWith('onnxruntime'))throw Error('Invalid runtime record');
    await check(runtime,match[1],Number(match[3]),match[2],'base64url',signal);
   }
  }catch(e){signal?.throwIfAborted();throw fail(503,'Контроль целостности Microsoft ONNX не пройден. Повторно установите проверенные файлы.')}
 }
 async function ensure(signal){if(!verifying){verifying=verify(signal).finally(()=>{verifying=null})}return verifying}
 async function generate({job,prompt,negative='',seed,steps=20,guidance=7.5,owner=job}){
  const signal=job.controller.signal;signal.throwIfAborted();
  if(!validId(job.id)||typeof prompt!=='string'||!prompt.trim()||prompt.length>4000||typeof negative!=='string'||negative.length>2000||!Number.isInteger(steps)||steps<12||steps>25||!Number.isSafeInteger(seed)||seed<0||seed>2147483647||!Number.isFinite(guidance)||guidance<1||guidance>12)throw fail(400,'Недопустимые параметры генерации DirectML.');
  if(freeGiB()<ONNX_IMAGE_MIN_RAM)throw fail(503,'Для DirectML необходимо не менее 7 ГиБ свободной ОЗУ.');
  await ensure(signal);
  const base=await fs.realpath(outputs);const filename=job.id+'.png',target=path.join(base,filename);
  if(await fs.lstat(target).catch(()=>null))throw fail(409,'Файл результата уже существует.');
  owner.mediaKind='image';owner.mediaPhase='engine-start';delete owner.mediaProgress;
  let success=false;
  const started=performance.now();
  let loaded=0,sampled=0,loads=0,samples=0;
  try{
   await new Promise((resolve,reject)=>{
    const child=launch(python,['-I','-B',worker,'--runtime',runtime,'--model-dir',models,'--output',target,'--steps',String(steps),'--seed',String(seed),'--deadline-seconds','300'],{cwd:root,windowsHide:true,stdio:['pipe','pipe','pipe'],env:{...process.env,PYTHONUTF8:'1',HF_HUB_OFFLINE:'1',TRANSFORMERS_OFFLINE:'1'},signal});
    let buf='',completed=0,done=false,safe=false,err='',finished=false;
    const timer=setTimeout(()=>{if(!finished)child.kill()},310000);timer.unref?.();
    const settle=(error)=>{if(finished)return;finished=true;clearTimeout(timer);error?reject(error):resolve()};
    const onLine=line=>{try{
     if(line.length>2000)return;const e=JSON.parse(line);
     const measured=Number.isFinite(e.seconds)&&e.seconds>=0&&e.seconds<=310;
     if(e.stage==='loaded'&&measured){loaded+=e.seconds;loads++}
     if(e.stage==='sampling'&&e.total===steps&&Number.isInteger(e.completed)&&e.completed===completed+1&&e.completed<=steps){
      if(measured){sampled+=e.seconds;samples++}
      completed=e.completed;owner.mediaPhase='sampling';owner.mediaProgress={kind:'image',scope:'sampling',completed,total:steps}
     }
     else if(e.stage==='loading'&&completed===steps){owner.mediaPhase='encoding';delete owner.mediaProgress}
     else if(e.stage==='safety_passed'&&completed===steps)safe=true;
     else if(e.stage==='done'&&safe&&e.width===512&&e.height===512&&e.steps===steps)done=true;
     else if(e.stage==='error'&&['MEMORY_GUARD','TIME_LIMIT'].includes(e.code))err=e.code;
    }catch{}};
    child.stdout.setEncoding('utf8');child.stdout.on('data',chunk=>{buf+=chunk;if(buf.length>32768){buf='';return}let ix;while((ix=buf.indexOf('\n'))>=0){onLine(buf.slice(0,ix));buf=buf.slice(ix+1)}});
    child.stderr.on('data',()=>{}); // never expose private paths, prompt, or worker logs
    child.once('error',e=>{if(!signal.aborted)settle(e)});child.once('close',code=>{if(buf)onLine(buf);if(code===0&&done&&safe&&completed===steps)settle();else settle(fail(503,err==='MEMORY_GUARD'?'DirectML остановлен, чтобы сохранить свободную память.':err==='TIME_LIMIT'?'Локальная генерация превысила допустимое время.':'DirectML не завершил генерацию или проверку результата.'))});
    child.stdin.on('error',()=>{});child.stdin.end(JSON.stringify({prompt,negative,guidance})+'\n');
   });
   signal.throwIfAborted();
   const {f}=await regular(base,filename);const fd=await fs.open(f,'r');try{const b=Buffer.alloc(24);if((await fd.read(b,0,24,0)).bytesRead!==24||!b.subarray(0,8).equals(Buffer.from([137,80,78,71,13,10,26,10]))||b.toString('ascii',12,16)!=='IHDR'||b.readUInt32BE(16)!==512||b.readUInt32BE(20)!==512)throw fail(502,'DirectML не вернул PNG 512×512.')}finally{await fd.close()}
   // The worker reports four session loads (including the safety checker).
   // Missing events are unknown timings, never zero-duration operations.
   const timings={totalMs:Math.round(performance.now()-started)};
   if(loads===4)timings.modelLoadMs=Math.round(loaded*1000);
   if(samples===steps)timings.inferenceMs=Math.round(sampled*1000);
   success=true;return {file:filename,seed,width:512,height:512,checkpoint:ONNX_IMAGE_ID,sampling:'euler',steps,engine:'onnx-directml',timings};
  }catch(e){signal.throwIfAborted();if(Number.isInteger(e?.status))throw e;throw fail(503,'Не удалось запустить проверенный локальный движок DirectML.')}
  finally{delete owner.mediaProgress;if(!success){try{const f=await regular(base,filename);await fs.unlink(f.f)}catch{}}}
 }
 return {status,ensure,generate};
}
