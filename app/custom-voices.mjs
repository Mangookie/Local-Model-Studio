import fs from 'node:fs/promises';
import path from 'node:path';
import crypto from 'node:crypto';
import {spawn} from 'node:child_process';
import {inspectPersonaVoiceWav} from './persona-voice.mjs';

export const CUSTOM_VOICE_ID=/^clone_[a-f0-9]{32}$/;
const MAX_INPUT=15*1024*1024,MAX_PROFILES=32,RATE=24000,MAX_SECONDS=180;
const FORMATS={ogg:'ogg',wav:'wav',mp3:'mp3',m4a:'mov',flac:'flac',webm:'matroska',aac:'aac'};
const err=(status,message)=>Object.assign(new Error(message),{status});
const equalPath=(a,b)=>path.resolve(a).toLowerCase()===path.resolve(b).toLowerCase();
const validName=v=>typeof v==='string'&&v.trim().length>=1&&v.trim().length<=60&&!/[\x00-\x1f\x7f]/.test(v);
function guardedProcess(exe,args,input,{signal,timeout=60000,maxOutput=1024*1024,cwd}={}){
 return new Promise((resolve,reject)=>{
  if(signal?.aborted)return reject(signal.reason);
  const c=spawn(exe,args,{cwd,windowsHide:true,stdio:['pipe','pipe','pipe'],signal,env:{...process.env,PYTHONUTF8:'1',HF_HUB_OFFLINE:'1',TRANSFORMERS_OFFLINE:'1'}});
  let done=false,size=0;const chunks=[];const timer=setTimeout(()=>{c.kill();finish(err(504,'Локальная обработка превысила лимит времени.'))},timeout);
  const finish=(e,v)=>{if(done)return;done=true;clearTimeout(timer);e?reject(e):resolve(v)};
  c.stdout.on('data',d=>{size+=d.length;if(size>maxOutput){c.kill();finish(err(413,'Превышен допустимый размер результата.'))}else chunks.push(d)});
  c.stderr.resume();c.on('error',e=>finish(signal?.aborted?signal.reason:err(503,'Локальный аудиодвижок не запустился.')));c.on('close',code=>code===0?finish(null,Buffer.concat(chunks)):finish(signal?.aborted?signal.reason:err(502,'Локальный аудиодвижок не смог обработать запись или текст.')));
  c.stdin.on('error',()=>{});c.stdin.end(input);
 });
}
function wav(pcm){const b=Buffer.alloc(44+pcm.length);b.write('RIFF',0);b.writeUInt32LE(b.length-8,4);b.write('WAVEfmt ',8);b.writeUInt32LE(16,16);b.writeUInt16LE(1,20);b.writeUInt16LE(1,22);b.writeUInt32LE(RATE,24);b.writeUInt32LE(2*RATE,28);b.writeUInt16LE(2,32);b.writeUInt16LE(16,34);b.write('data',36);b.writeUInt32LE(pcm.length,40);pcm.copy(b,44);return b}
// Prefer a contiguous reference with sustained speech and little clipping, not silence.
// This heuristic does not determine speaker identity or guarantee recording quality.
export function selectReference(pcm){
 if(!Buffer.isBuffer(pcm)||pcm.length%2||pcm.length<3*RATE*2||pcm.length>MAX_SECONDS*RATE*2)throw err(400,'Запись должна длиться от 3 до 180 секунд.');
 const frames=[],stride=RATE/10;
 for(let i=0;i<pcm.length/2;i+=stride){let sum=0,clips=0,n=Math.min(stride,pcm.length/2-i);for(let j=0;j<n;j++){const v=pcm.readInt16LE(2*(i+j))/32768;sum+=v*v;clips+=Math.abs(v)>.985?1:0}frames.push({rms:Math.sqrt(sum/n),clipped:clips/n})}
 const peak=Math.max(...frames.map(f=>f.rms));if(peak<.004)throw err(400,'Запись слишком тихая. Запишите речь в тихом месте.');
 const threshold=Math.max(.003,Math.min(.045,peak*.12)),speech=frames.filter(f=>f.rms>=threshold).length;
 if(speech<25)throw err(400,'Не найдено достаточно слышимой речи. Нужно не менее трёх секунд.');
 const width=Math.min(120,frames.length);let best=0,bestScore=-Infinity;
 for(let k=0;k+width<=frames.length;k++){let score=0;for(const f of frames.slice(k,k+width))score+=(f.rms>=threshold?1:0)-f.clipped*15;if(score>bestScore){bestScore=score;best=k}}
 const end=Math.min(pcm.length,(best+width)*stride*2),clip=pcm.subarray(best*stride*2,end);
 return {wav:wav(clip),durationSeconds:pcm.length/(RATE*2),referenceSeconds:clip.length/(RATE*2),referenceStartSeconds:best/10};
}
export function createCustomVoices({dataDirectory,studioRoot=path.dirname(path.resolve(dataDirectory)),decode=null,worker=null,workerStatus=null}){
 const data=path.resolve(dataDirectory),root=path.join(data,'custom-voices'),keyPath=path.join(root,'store.key');
 const py=path.join(studioRoot,'local-ai','tools','ComfyUI_windows_portable','python_embeded','python.exe'),script=path.join(studioRoot,'app','voice_clone_worker.py'),ffmpeg=path.join(studioRoot,'local-ai','tools','ffmpeg','ffmpeg.exe');
 let sequence=Promise.resolve(),statusCache=null,statusPromise=null;
 const serial=fn=>{const task=sequence.then(fn,fn);sequence=task.catch(()=>{});return task};
 async function safeDir(dir,create=false){if(create)await fs.mkdir(dir,{mode:0o700}).catch(e=>{if(e.code!=='EEXIST')throw e});const st=await fs.lstat(dir);if(!st.isDirectory()||st.isSymbolicLink()||!equalPath(await fs.realpath(dir),dir))throw err(503,'Хранилище голосов недоступно.');}
 async function init(create=false){await safeDir(data);try{await safeDir(root,create);return true}catch(e){if(e.code==='ENOENT'&&!create)return false;throw e}}
 async function readChecked(file,max){const s=await fs.lstat(file);if(!s.isFile()||s.isSymbolicLink()||s.nlink!==1||s.size>max||!equalPath(await fs.realpath(file),file))throw err(503,'Хранилище голосов недоступно.');return fs.readFile(file)}
 async function key(create=false){try{const k=await readChecked(keyPath,32);if(k.length!==32)throw err(503,'Хранилище голосов недоступно.');return k}catch(e){if(e.code!=='ENOENT'||!create)throw e;const k=crypto.randomBytes(32);await fs.writeFile(keyPath,k,{flag:'wx',mode:0o600});return k}}
 function seal(k,id,type,bytes){const iv=crypto.randomBytes(12),c=crypto.createCipheriv('aes-256-gcm',k,iv);c.setAAD(Buffer.from('studio-custom-voice:'+id+':'+type));return Buffer.concat([iv,c.update(bytes),c.final(),c.getAuthTag()])}
 function open(k,id,type,bytes){if(bytes.length<29)throw err(503,'Хранилище голосов недоступно.');const d=crypto.createDecipheriv('aes-256-gcm',k,bytes.subarray(0,12));d.setAAD(Buffer.from('studio-custom-voice:'+id+':'+type));d.setAuthTag(bytes.subarray(-16));return Buffer.concat([d.update(bytes.subarray(12,-16)),d.final()])}
 async function profile(id){if(!CUSTOM_VOICE_ID.test(id||''))throw err(400,'Некорректный идентификатор голоса.');const dir=path.join(root,id);try{await safeDir(dir);const k=await key(),payload=JSON.parse(open(k,id,'profile',await readChecked(path.join(dir,'profile.enc'),1024*1024)).toString('utf8'));if(payload.meta?.id!==id||!validName(payload.meta?.name)||typeof payload.reference!=='string')throw Error('bad profile');return {dir,meta:payload.meta,reference:payload.reference}}catch(e){if(e.code==='ENOENT')throw err(404,'Пользовательский голос не найден.');throw err(503,'Хранилище голосов недоступно.')}}
 async function status(refresh=false){if(!refresh&&statusCache&&Date.now()-statusCache.at<30000)return statusCache.value;if(statusPromise)return statusPromise;statusPromise=(async()=>{let value;try{const r=workerStatus?await workerStatus():JSON.parse((await guardedProcess(py,[script,'--status'],'',{timeout:45000,cwd:studioRoot})).toString('utf8'));value={available:r.available===true,status:r.available===true?'ready':'not_installed'}}catch{value={available:false,status:'not_installed'}}statusCache={at:Date.now(),value};return value})();try{return await statusPromise}finally{statusPromise=null}}
 const view=(meta,available)=>({...meta,label:meta.name,language:'auto',languages:['ru','en'],provider:'chatterbox',available});
 async function list(){const s=await status();return serial(async()=>{if(!await init())return {custom:[],customAvailable:s.available,customStatus:s.status};const dirs=(await fs.readdir(root,{withFileTypes:true})).filter(d=>CUSTOM_VOICE_ID.test(d.name));if(dirs.length>MAX_PROFILES)throw err(503,'Хранилище голосов недоступно.');const custom=[];for(const d of dirs){if(!d.isDirectory()||d.isSymbolicLink())throw err(503,'Хранилище голосов недоступно.');custom.push(view((await profile(d.name)).meta,s.available))}custom.sort((a,b)=>a.name.localeCompare(b.name));return {custom,customAvailable:s.available,customStatus:s.status}})}
 async function importVoice(input){if(!input||typeof input!=='object'||Array.isArray(input)||Object.keys(input).some(k=>!['name','gender','consent','extension','audio'].includes(k))||!validName(input.name)||!['male','female',''].includes(input.gender)||input.consent!==true||!Object.hasOwn(FORMATS,input.extension)||typeof input.audio!=='string'||input.audio.length>Math.ceil(MAX_INPUT/3)*4)throw err(400,'Укажите имя, аудиофайл до 15 МБ и подтвердите согласие владельца голоса.');
  const raw=Buffer.from(input.audio,'base64');if(!raw.length||raw.length>MAX_INPUT||raw.toString('base64')!==input.audio)throw err(400,'Некорректный аудиофайл.');
  return serial(async()=>{await init(true);const dirs=(await fs.readdir(root)).filter(n=>CUSTOM_VOICE_ID.test(n));if(dirs.length>=MAX_PROFILES)throw err(413,'Достигнут предел 32 голосовых профилей.');
   for(const id of dirs){const p=await profile(id);if(p.meta.name.toLocaleLowerCase()===input.name.trim().toLocaleLowerCase())throw err(409,'Голос с таким именем уже существует.');}
   const pcm=decode?await decode(raw,input.extension):await guardedProcess(ffmpeg,['-hide_banner','-loglevel','error','-nostdin','-protocol_whitelist','pipe','-f',FORMATS[input.extension],'-i','pipe:0','-map','0:a:0','-vn','-t','181','-ac','1','-ar',String(RATE),'-c:a','pcm_s16le','-f','s16le','pipe:1'],raw,{timeout:45000,maxOutput:RATE*2*181,cwd:studioRoot});
   const ref=selectReference(pcm),id='clone_'+crypto.randomBytes(16).toString('hex'),meta={id,name:input.name.trim(),gender:input.gender,durationSeconds:ref.durationSeconds,referenceSeconds:ref.referenceSeconds,referenceStartSeconds:ref.referenceStartSeconds,created:Date.now(),consent:true};
   const k=await key(true),dir=path.join(root,id);await fs.mkdir(dir,{mode:0o700});
   try{await fs.writeFile(path.join(dir,'source.enc'),seal(k,id,'source',raw),{flag:'wx',mode:0o600});await fs.writeFile(path.join(dir,'profile.enc'),seal(k,id,'profile',Buffer.from(JSON.stringify({meta,reference:ref.wav.toString('base64')}))),{flag:'wx',mode:0o600})}
   catch(e){await fs.unlink(path.join(dir,'profile.enc')).catch(()=>{});await fs.unlink(path.join(dir,'source.enc')).catch(()=>{});await fs.rmdir(dir).catch(()=>{});throw e}
   return view(meta,(await status()).available);
  })
 }
 async function remove(id,confirm){if(confirm!==true)throw err(400,'Подтвердите удаление пользовательского голоса.');return serial(async()=>{if(!await init())throw err(404,'Пользовательский голос не найден.');const p=await profile(id);const files=await fs.readdir(p.dir);if(files.length!==2||!files.includes('profile.enc')||!files.includes('source.enc'))throw err(503,'Хранилище голосов изменилось.');for(const name of files)await readChecked(path.join(p.dir,name),MAX_INPUT+1024);for(const name of files)await fs.unlink(path.join(p.dir,name));await fs.rmdir(p.dir);return {deleted:true,id}})}
 async function synthesize({voice,language='auto',text,target,privateCall=false,signal}){if(!CUSTOM_VOICE_ID.test(voice||'')||!['auto','ru','en'].includes(language)||typeof text!=='string'||!text.trim()||text.length>3600||text.includes('\0')||typeof target!=='string'||!path.isAbsolute(target)||path.extname(target)!=='.wav')throw err(400,'Некорректный запрос пользовательского голоса.');const p=await serial(()=>profile(voice));if(!(await status()).available)throw err(503,'Движок пользовательских голосов не установлен или недоступен.');const lang=language==='auto'?(/[А-Яа-яЁё]/u.test(text)?'ru':'en'):language;
  const parent=path.dirname(target);if(privateCall&&(!equalPath(parent,path.join(data,'call-media'))||!/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}\.wav$/.test(path.basename(target))))throw err(400,'Некорректный путь временной озвучки.');await safeDir(parent);if(await fs.lstat(target).catch(e=>e.code==='ENOENT'?null:Promise.reject(e)))throw err(409,'Выходной файл уже существует.');
  const start=performance.now();try{const args={reference:p.reference,text,language:lang,target};const result=worker?await worker(args,signal):JSON.parse((await guardedProcess(py,[script,...(privateCall?['--private-call-output']:[])],JSON.stringify(args),{signal,timeout:600000,maxOutput:65536,cwd:studioRoot})).toString('utf8'));const bytes=await readChecked(target,8000000);const info=inspectPersonaVoiceWav(bytes);return {file:path.basename(target),timings:{totalMs:Math.round(performance.now()-start)},speech:{engine:'chatterbox-onnx',voice:p.meta.name,voiceId:voice,language:lang,requestedLanguage:language,mixedScript:/[А-Яа-яЁё]/u.test(text)&&/[a-z]/i.test(text),synthetic:true},durationSeconds:info.durationSeconds};}catch(e){const st=await fs.lstat(target).catch(()=>null);if(st?.isFile()&&!st.isSymbolicLink()&&st.nlink===1)await fs.unlink(target).catch(()=>{});throw e}
 }
 return {list,status,importVoice,remove,synthesize};
}
