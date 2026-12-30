import fs from 'node:fs/promises';
import path from 'node:path';
import crypto from 'node:crypto';
import {spawn} from 'node:child_process';
import {speechVoiceOptions} from './speech-voice-catalog.mjs';

export const DEFAULT_PERSONA_VOICE=Object.freeze({speechEngine:'fast',voice:'',language:'auto'});
const fail=(status,message)=>Object.assign(new Error(message),{status});
const invalid=()=>fail(400,'Некорректная настройка голоса персонажа.');
const FAST=/^(?:winrt|sapi)_[a-f0-9]{16}$/, NATURAL=/^[a-z0-9_]{1,40}$/;
const windowsId=(id,provider='winrt')=>provider+'_'+ crypto.createHash('sha256').update(id,'utf8').digest('hex').slice(0,16);
export function normalizePersonaVoice(value){
 if(!value||typeof value!=='object'||Array.isArray(value)||Object.keys(value).some(k=>!['speechEngine','voice','language'].includes(k)))throw invalid();
 const {speechEngine,voice,language}=value;
 if(!['fast','natural','custom'].includes(speechEngine)||typeof voice!=='string'||(speechEngine==='custom'?!/^clone_[a-f0-9]{32}$/.test(voice):voice&&!(speechEngine==='fast'?FAST:NATURAL).test(voice))||!['auto','ru','en'].includes(language))throw invalid();
 return {speechEngine,voice,language};
}
const PS_PREFIX=String.raw`
$ErrorActionPreference='Stop'
[Console]::InputEncoding=[Text.UTF8Encoding]::new($false)
[Console]::OutputEncoding=[Text.UTF8Encoding]::new($false)
Add-Type -AssemblyName System.Runtime.WindowsRuntime
$null=[Windows.Media.SpeechSynthesis.SpeechSynthesizer,Windows.Media.SpeechSynthesis,ContentType=WindowsRuntime]
$null=[Windows.Media.SpeechSynthesis.SpeechSynthesisStream,Windows.Media.SpeechSynthesis,ContentType=WindowsRuntime]
$null=[Windows.Storage.Streams.DataReader,Windows.Storage.Streams,ContentType=WindowsRuntime]
`;
const PS_CATALOG=PS_PREFIX+String.raw`
$v=@([Windows.Media.SpeechSynthesis.SpeechSynthesizer]::AllVoices | Where-Object {$_.Language -like 'ru-*' -or $_.Language -like 'en-*'} | Select-Object Id,DisplayName,Language,Gender)
[Console]::WriteLine((ConvertTo-Json -InputObject $v -Depth 3 -Compress))
`;
const PS_SAPI_CATALOG=String.raw`
$ErrorActionPreference='Stop'
[Console]::OutputEncoding=[Text.UTF8Encoding]::new($false)
Add-Type -AssemblyName System.Speech
$s=[System.Speech.Synthesis.SpeechSynthesizer]::new()
try {
 $v=@($s.GetInstalledVoices()|Where-Object {$_.Enabled -and ($_.VoiceInfo.Culture.Name -like 'ru-*' -or $_.VoiceInfo.Culture.Name -like 'en-*')}|ForEach-Object {@{Id=$_.VoiceInfo.Id;DisplayName=$_.VoiceInfo.Name;Language=$_.VoiceInfo.Culture.Name;Gender=[string]$_.VoiceInfo.Gender}})
 [Console]::WriteLine((ConvertTo-Json -InputObject $v -Depth 3 -Compress))
} finally {$s.Dispose()}
`;
const PS_SAPI_SPEECH=String.raw`
$ErrorActionPreference='Stop'
[Console]::InputEncoding=[Text.UTF8Encoding]::new($false)
[Console]::OutputEncoding=[Text.UTF8Encoding]::new($false)
Add-Type -AssemblyName System.Speech
$inputJson=ConvertFrom-Json -InputObject ([Console]::In.ReadToEnd())
$s=[System.Speech.Synthesis.SpeechSynthesizer]::new()
$stream=[IO.MemoryStream]::new()
try {
 $v=$s.GetInstalledVoices()|Where-Object {$_.Enabled -and $_.VoiceInfo.Id -ceq [string]$inputJson.id}|Select-Object -First 1
 if(!$v){throw 'TTS_PERSONA_VOICE_UNAVAILABLE'}
 $s.SelectVoice($v.VoiceInfo.Name)
 if($s.Voice.Id -cne $v.VoiceInfo.Id){throw 'TTS_PERSONA_VOICE_MISMATCH'}
 $format=[System.Speech.AudioFormat.SpeechAudioFormatInfo]::new(22050,[System.Speech.AudioFormat.AudioBitsPerSample]::Sixteen,[System.Speech.AudioFormat.AudioChannel]::Mono)
 $s.SetOutputToWaveStream($stream)
 $s.Speak([string]$inputJson.text)
 $s.SetOutputToNull()
 if($stream.Length -le 44 -or $stream.Length -gt 8000000){throw 'TTS_PERSONA_BAD_DURATION'}
 [Console]::WriteLine((ConvertTo-Json -InputObject @{id=$s.Voice.Id;wav=[Convert]::ToBase64String($stream.ToArray())} -Compress))
} finally {$s.Dispose();$stream.Dispose()}
`;
const PS_SPEECH=PS_PREFIX+String.raw`
$inputJson=ConvertFrom-Json -InputObject ([Console]::In.ReadToEnd())
$v=[Windows.Media.SpeechSynthesis.SpeechSynthesizer]::AllVoices | Where-Object {$_.Id -ceq [string]$inputJson.id} | Select-Object -First 1
if(!$v){throw 'TTS_PERSONA_VOICE_UNAVAILABLE'}
$asTask=[System.WindowsRuntimeSystemExtensions].GetMethods()|Where-Object {$_.Name -eq 'AsTask' -and $_.IsGenericMethodDefinition -and $_.GetGenericArguments().Count -eq 1 -and $_.GetParameters().Count -eq 1}|Select-Object -First 1
function Wait-Operation($op,$type){$task=$asTask.MakeGenericMethod($type).Invoke($null,@($op));$task.GetAwaiter().GetResult()}
$s=[Windows.Media.SpeechSynthesis.SpeechSynthesizer]::new()
try {
 $s.Voice=$v
 if($s.Voice.Id -cne $v.Id){throw 'TTS_PERSONA_VOICE_MISMATCH'}
 $stream=Wait-Operation ($s.SynthesizeTextToStreamAsync([string]$inputJson.text)) ([Windows.Media.SpeechSynthesis.SpeechSynthesisStream])
 try {
  if($stream.Size -le 44 -or $stream.Size -gt 8000000){throw 'TTS_PERSONA_BAD_DURATION'}
  $reader=[Windows.Storage.Streams.DataReader]::new($stream.GetInputStreamAt(0))
  try {
   $n=Wait-Operation ($reader.LoadAsync([uint32]$stream.Size)) ([uint32])
   if($n -ne $stream.Size){throw 'TTS_PERSONA_BAD_AUDIO'}
   $bytes=New-Object byte[] $n
   $reader.ReadBytes($bytes)
   [Console]::WriteLine((ConvertTo-Json -InputObject @{id=$s.Voice.Id;wav=[Convert]::ToBase64String($bytes)} -Compress))
  } finally {$reader.Dispose()}
 } finally {$stream.Dispose()}
} finally {$s.Dispose()}
`;
function powershell(script,input='',{signal,timeout=10000,max=64*1024}={}){
 return new Promise((resolve,reject)=>{
  if(process.platform!=='win32')return reject(Error('Unavailable'));
  if(signal?.aborted)return reject(signal.reason);
  const exe=path.join(process.env.SystemRoot||'C:\\Windows','System32','WindowsPowerShell','v1.0','powershell.exe');
  const child=spawn(exe,['-NoLogo','-NoProfile','-NonInteractive','-Command',script],{windowsHide:true,stdio:['pipe','pipe','pipe'],signal});
  let size=0,settled=false;const chunks=[];const timer=setTimeout(()=>{child.kill();finish(Error('Timeout'))},timeout);
  const finish=(err,result)=>{if(settled)return;settled=true;clearTimeout(timer);if(err)reject(err);else resolve(result)};
  child.stdout.on('data',data=>{size+=data.length;if(size>max){child.kill();finish(Error('Output limit'))}else chunks.push(data)});
  child.stderr.resume();child.on('error',e=>finish(e));child.on('close',code=>{if(code!==0)return finish(Error('Offline voice unavailable'));try{finish(null,JSON.parse(Buffer.concat(chunks).toString('utf8')))}catch{finish(Error('Invalid voice result'))}});
  child.stdin.on('error',()=>{});child.stdin.end(input,'utf8');
 });
}
let cache=null;
export async function winrtVoices({refresh=false}={}){
 if(!refresh&&cache&&Date.now()-cache.at<60000)return cache.voices;
 const [winrt,sapi]=await Promise.all([powershell(PS_CATALOG).catch(()=>[]),powershell(PS_SAPI_CATALOG).catch(()=>[])]);const raw=[...(Array.isArray(winrt)?winrt.map(v=>({...v,provider:'winrt'})):[]),...(Array.isArray(sapi)?sapi.map(v=>({...v,provider:'sapi'})):[])];
 if(!Array.isArray(raw))return [];
 const all=[],seen=new Set();
 for(const v of raw.slice(0,64)){
  if(typeof v?.Id!=='string'||!v.Id||v.Id.length>300||/[\r\n\0]/.test(v.Id)||typeof v.DisplayName!=='string'||!v.DisplayName.trim()||v.DisplayName.length>100||/[\r\n\0]/.test(v.DisplayName)||typeof v.Language!=='string'||!/^(ru|en)-[a-zA-Z0-9-]+$/.test(v.Language))continue;
  const id=windowsId(v.Id,v.provider);if(seen.has(id))continue;seen.add(id);
  const language=v.Language.slice(0,2),gender=v.Gender===0||v.Gender==='Male'?'male':v.Gender===1||v.Gender==='Female'?'female':'';
  const name=v.DisplayName.trim();if(all.some(a=>a.language===language&&a.name.replace(/ Desktop$/i,'').toLowerCase()===name.replace(/ Desktop$/i,'').toLowerCase()))continue;all.push({id,systemId:v.Id,name,language,gender,provider:v.provider});
 }
 cache={at:Date.now(),voices:all};return all;
}
const EN_VOICE_NAMES={male:'Liam Noah Oliver Elijah James William Benjamin Lucas Henry Theodore Jack Levi Alexander Jackson Mateo Daniel Michael Sebastian Ethan Owen Samuel Jacob Asher Aiden John Joseph Wyatt David Leo Luke Julian Hudson Ezra Gabriel Isaac Mason Logan Thomas Miles Oscar Adrian Felix Arthur Charlie Hugo Max Adam Finn Dylan Jasper'.split(' '),female:'Olivia Emma Charlotte Amelia Sophia Mia Isabella Ava Evelyn Luna Harper Sofia Camila Eleanor Elizabeth Violet Scarlett Emily Hazel Lily Chloe Nora Aurora Grace Aria Ellie Mila Layla Abigail Ella Isla Ivy Elena Lucy Maya Emilia Stella Naomi Alice Cora Rose Hannah Clara Anna Eva Sadie Ruby Iris Jade Zoe Julia Audrey Leah Eliza Sarah Bella Sienna Freya Daisy Nina Hazel-Rose Tessa Flora Molly Elise Lydia Sophie Poppy Alice-Rose'.split(' ')};
function naturalCatalogVoice(v,en,blocked){
 const gender=v.gender||(/(?:female|женский)$/u.test(v.label)?'female':/(?:male|мужской)$/u.test(v.label)?'male':'');
 let name=v.label.replace(/\s*·.*$/u,'');
 if(v.language==='en'&&/^en_\d+$/.test(v.id)&&gender){const idx=Number(v.id.slice(3)),names=EN_VOICE_NAMES[gender];name=names[idx%names.length]+' · EN '+String(idx+1).padStart(3,'0')}
 const label=name+(gender?' · '+(en?gender:gender==='male'?'мужской':'женский'):'');
 return {id:v.id,name,label,gender,language:v.language,provider:'silero',available:!blocked};
}

export async function personaVoiceOptions(root,{locale='ru',naturalBlocked=false}={}){
 const en=locale==='en';
 const list=await winrtVoices();
 const fast=list.map(v=>({id:v.id,language:v.language,name:v.name,gender:v.gender,provider:v.provider,available:true,label:v.name+(v.gender?' · '+(en?v.gender:v.gender==='male'?'мужской':'женский'):'')}));
 const catalog=await speechVoiceOptions(root,locale).catch(()=>({groups:[]}));
 return {fast,natural:catalog.groups.flatMap(g=>g.voices.map(v=>naturalCatalogVoice(v,en,naturalBlocked))),naturalBlocked:Boolean(naturalBlocked)};
}
export function checkPersonaVoiceCatalog(value,catalog){
 const voice=normalizePersonaVoice(value);
 if(voice.voice){
  const found=catalog?.[voice.speechEngine]?.find(v=>v.id===voice.voice);
  if(!found||voice.language!=='auto'&&voice.language!==found.language&&!found.languages?.includes(voice.language)||voice.speechEngine==='custom'&&found.available!==true)throw fail(400,'Этот голос недоступен для выбранного языка.');
 }
 return voice;
}
export function inspectPersonaVoiceWav(bytes){
 if(!Buffer.isBuffer(bytes)||bytes.length<46||bytes.length>8000000||bytes.toString('ascii',0,4)!=='RIFF'||bytes.toString('ascii',8,12)!=='WAVE'||bytes.readUInt32LE(4)!==bytes.length-8)throw Error('Invalid WAV');
 let pos=12,fmt=null,audio=null;
 while(pos+8<=bytes.length){const tag=bytes.toString('ascii',pos,pos+4),size=bytes.readUInt32LE(pos+4),start=pos+8,end=start+size;if(end>bytes.length)throw Error('Invalid WAV');if(tag==='fmt '){if(fmt||size<16)throw Error('Invalid WAV');fmt=bytes.subarray(start,end)}if(tag==='data'){if(audio)throw Error('Invalid WAV');audio=bytes.subarray(start,end)}pos=end+(size%2)}
 if(pos!==bytes.length||!fmt||!audio||fmt.readUInt16LE(0)!==1||fmt.readUInt16LE(2)!==1||fmt.readUInt16LE(14)!==16||fmt.readUInt16LE(12)!==2||!audio.length||audio.length%2||!audio.some(x=>x!==0))throw Error('Invalid WAV');
 const rate=fmt.readUInt32LE(4);if(rate<8000||rate>48000||audio.length/(2*rate)>240)throw Error('Invalid WAV');return {durationSeconds:audio.length/(2*rate)};
}
export const PERSONA_PREVIEW_PHRASES=Object.freeze({
 ru:Object.freeze(['Привет! Я твой помощник. Чем могу помочь?','Готово! Если хочешь, вместе разберёмся в следующей задаче.']),
 en:Object.freeze(['Hello! I am your assistant. How can I help?','All done! Let us work on the next task together.'])
});
async function synthesizeWindowsBytes(selected,text,signal){
 let data;try{
  data=await powershell(selected.provider==='sapi'?PS_SAPI_SPEECH:PS_SPEECH,JSON.stringify({id:selected.systemId,text}),{signal,timeout:120000,max:12*1024*1024});
  signal?.throwIfAborted();if(data?.id!==selected.systemId||typeof data.wav!=='string'||data.wav.length>11000000)throw Error('Voice mismatch');
  const bytes=Buffer.from(data.wav,'base64');if(bytes.toString('base64')!==data.wav)throw Error('Invalid audio');inspectPersonaVoiceWav(bytes);return bytes;
 }catch(e){if(signal?.aborted)throw signal.reason;throw fail(502,'Не удалось озвучить ответ выбранным локальным голосом Windows.')}
}
// Fixed, non-private phrases only. A bounded in-memory cache has no user data or disk files.
export function createPersonaVoicePreview({getVoices=winrtVoices,naturalBlocked=()=>false,naturalRender=null}={}){
 const cache=new Map(),pending=new Map();let total=0;
 return async function preview({engine,voice,language,phrase}){
  if(!['fast','natural'].includes(engine)||!['ru','en'].includes(language)||!Number.isInteger(phrase)||phrase<0||phrase>1||typeof voice!=='string'||!voice||!(engine==='fast'?FAST:NATURAL).test(voice))throw invalid();
  const text=PERSONA_PREVIEW_PHRASES[language][phrase];
  if(engine==='natural'&&await naturalBlocked())throw fail(503,'Silero недоступен из-за политики Windows; защиту не меняли.');
  let selected;if(engine==='fast'){selected=(await getVoices()).find(v=>v.id===voice&&v.language===language);if(!selected)throw fail(400,'Нет такого голоса для языка примера.')}else if(!naturalRender)throw fail(503,'Предпросмотр Silero временно недоступен.');
  const key=[engine,voice,language,phrase].join(':');
  if(cache.has(key)){const value=cache.get(key);cache.delete(key);cache.set(key,value);return {...value,cached:true}}
  if(pending.has(key))return pending.get(key);
  if(pending.size>=1)throw fail(429,'Дождитесь окончания подготовки предыдущего примера.');
  const task=(async()=>{const bytes=engine==='fast'?await synthesizeWindowsBytes(selected,text):await naturalRender({voice,language,text});const info=inspectPersonaVoiceWav(bytes);if(info.durationSeconds>20||bytes.length>2*1024*1024)throw fail(502,'Некорректная длительность примера.');const value={audio:bytes.toString('base64'),mime:'audio/wav',voice,language,phrase,text,duration:info.durationSeconds};cache.set(key,value);total+=bytes.length;while(cache.size>24||total>8*1024*1024){const k=cache.keys().next().value,old=cache.get(k);cache.delete(k);total-=Buffer.from(old.audio,'base64').length}return {...value,cached:false}})();
  pending.set(key,task);try{return await task}finally{pending.delete(key)}
 }
}

export async function synthesizePersonaFastVoice({voice,language='auto',text,target,signal}){
 normalizePersonaVoice({speechEngine:'fast',voice,language});
 if(typeof text!=='string'||!text.trim()||text.length>3600||text.includes('\0')||typeof target!=='string'||!path.isAbsolute(target)||path.extname(target).toLowerCase()!=='.wav')throw invalid();
 const begin=performance.now(),rows=await winrtVoices({refresh:true});
 const detected=/[а-яё]/iu.test(text)?'ru':'en',requested=language==='auto'?detected:language;
 const exact=voice?rows.find(v=>v.id===voice&&v.language===requested):null;
 const selected=exact||rows.find(v=>v.language===requested);
 if(!selected)throw fail(503,'Для выбранного языка нет доступного голоса Windows.');
 try{const bytes=await synthesizeWindowsBytes(selected,text,signal);
  const parent=path.dirname(target),s=await fs.lstat(parent);if(!s.isDirectory()||s.isSymbolicLink()||path.resolve(await fs.realpath(parent)).toLowerCase()!==path.resolve(parent).toLowerCase())throw Error('Invalid output path');
  await fs.writeFile(target,bytes,{flag:'wx',mode:0o600});
 }catch(e){if(signal?.aborted)throw signal.reason;throw fail(502,'Не удалось озвучить ответ выбранным локальным голосом Windows.')}
 return {file:path.basename(target),timings:{totalMs:Math.round(performance.now()-begin)},speech:{engine:selected.provider==='sapi'?'windows-sapi':'windows-winrt',language:requested,requestedLanguage:language,mixedScript:/[а-яё]/iu.test(text)&&/[a-z]/i.test(text),voice:selected.name,voiceId:selected.id},...(voice&&!exact?{fallbackReason:'Выбранный голос недоступен для языка ответа; использован доступный голос Windows.'}:{})};
}
