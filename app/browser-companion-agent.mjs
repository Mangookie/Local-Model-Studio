import fs from 'node:fs/promises';
import {createReadStream} from 'node:fs';
import path from 'node:path';
const UUID=/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i;
const SCOPE=/^[a-f0-9]{64}$/;
const ACTIVE=new Set(['queued','running','cancelling']);
const PREFIX='/v1/browser-companion/agent';
const fail=(status,message)=>Object.assign(new Error(message),{status});
const fields=(x,keys,required=[])=>{if(!x||typeof x!=='object'||Array.isArray(x)||Object.keys(x).some(k=>!keys.includes(k))||required.some(k=>!Object.hasOwn(x,k)))throw fail(400,'Invalid agent companion request.');return x};
const id=x=>{if(typeof x!=='string'||!UUID.test(x))throw fail(400,'Invalid ID.');return x.toLowerCase()};
const bounded=(x,n)=>{if(typeof x!=='string'||!x.trim()||x.length>n||/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/.test(x))throw fail(400,'Invalid text.');return x.trim()};
export const isSharedAgentRoute=p=>p===PREFIX||p.startsWith(PREFIX+'/');
export const allowedSharedAgent=p=>p?.type==='companion'&&UUID.test(p.id||'')&&p.sharedAgent===true&&SCOPE.test(p.browserScope||'');
const message=m=>{if(!m)return m;const {files,callDeviceScope,error,...safe}=m;return safe};
export function sanitizeDialog(s){if(!s)return s;const {archives,hiddenCount,...safe}=s;return {...safe,messages:(s.messages||[]).map(message),archives:[],hiddenCount:0}}
// Settings surfaces receive counts and configuration, not conversation bodies.
const count=(n,items)=>Number.isSafeInteger(n)&&n>=0?n:Array.isArray(items)?items.length:0;
function sanitizeSettings(s){if(!s)return s;return {revision:s.revision,settings:s.settings,messageCount:count(s.messageCount,s.messages),archiveCount:count(s.archiveCount,s.archives),...(Array.isArray(s.models)?{models:s.models}:{}),...(s.voice?{voice:s.voice}:{})}}
const callView=c=>c?{...c,lastReply:message(c.lastReply)}:c;
function image(v){fields(v,['base64','name'],['base64']);if(typeof v.base64!=='string'||v.base64.length>7*1024*1024||!/^[A-Za-z0-9+/]+={0,2}$/.test(v.base64))throw fail(400,'Invalid JPEG.');const b=Buffer.from(v.base64,'base64');if(b.length<4||b.length>5*1024*1024||b[0]!==255||b[1]!==216||b.at(-2)!==255||b.at(-1)!==217||b.toString('base64')!==v.base64)throw fail(400,'Invalid JPEG.');return {base64:v.base64,name:['camera-snapshot.jpg','screen-snapshot.jpg'].includes(v.name)?v.name:'snapshot.jpg'}}
function attachment(v){fields(v,['kind','text','origin'],['kind','text']);if(!['selection','page-snippet'].includes(v.kind))throw fail(400,'Invalid page attachment.');let origin;if(v.origin!==undefined){try{const u=new URL(v.origin);if(!['http:','https:'].includes(u.protocol)||u.origin!==v.origin||v.origin.length>220)throw Error();origin=u.origin}catch{throw fail(400,'Invalid origin.')}}return {kind:v.kind,text:bounded(v.text,4000),...(origin?{origin}:{})}}
export function prepareSharedAgentTurn(v,{call=false}={}){
 fields(v,['content','turnId',...(call?['callId']:['expectedRevision']),'image','attachment'],['content','turnId',call?'callId':'expectedRevision']);
 if(!call&&(!Number.isSafeInteger(v.expectedRevision)||v.expectedRevision<0))throw fail(400,'Invalid revision.');
 if(v.image!==undefined&&v.attachment!==undefined)throw fail(400,'Use one attachment.');
 return {content:bounded(v.content,4000),turnId:id(v.turnId),...(call?{callId:id(v.callId)}:{expectedRevision:v.expectedRevision}),...(v.image!==undefined?{image:image(v.image)}:{}),...(v.attachment!==undefined?{attachment:attachment(v.attachment)}:{})};
}
export function createSharedAgentCompanion({json,body,dialog,settings,send,beginCall,endCall,sendCall,getCall,transcript,voice,media,jobById,jobPublic,privateMediaDirectory,removeAudio,authorized=allowedSharedAgent,clock=Date.now}){
 const rates=new Map();
 function rate(owner){const now=clock(),r=rates.get(owner);if(!r||now-r.start>=60000)rates.set(owner,{start:now,count:1});else if(r.count>=40)throw fail(429,'Too many requests.');else r.count++}
 const jobOwned=(j,p)=>!!j&&((j.companionId===p.id&&j.kind==='chat'&&j.agentDialogTurnId)||(['speech','transcription'].includes(j.kind)&&j.callMediaScope===p.browserScope&&j.callMediaId));
 function jobSafe(j){const v=jobPublic(j);const {request,selection,workflow,historyWarning,...safe}=v;const r=v.result;if(r){safe.result={...(typeof r.text==='string'?{text:r.text.slice(0,12000)}:{}),...(j.kind==='speech'&&r.file===j.id+'.wav'?{file:r.file}:{}),...(j.kind==='speech'&&r.speech?{speech:{engine:r.speech.engine,voiceId:r.speech.voiceId}}:{}),...(typeof r.fallbackReason==='string'?{fallbackReason:r.fallbackReason.slice(0,200)}:{})};}if(safe.error)safe.error='Local request failed.';return safe}
 async function handle(req,res,url,p){
  const check=()=>{if(!allowedSharedAgent(p)||!authorized(p))throw fail(403,'Shared agent permission is disabled. Enable it in Studio Devices.')};check();const read=async n=>{const v=await body(req,n);check();return v};
  const browser={scope:p.browserScope,legacy:false},route=url.pathname.slice(PREFIX.length),method=req.method,owner=p.id;
  const outputResult=r=>({...r,...(r.state?{state:sanitizeDialog(r.state)}:{}),...(r.call?{call:callView(r.call)}:{})});
  if(method==='GET'&&route==='/dialog')return json(res,200,sanitizeDialog(await dialog(browser)));
  if(method==='GET'&&route==='/dialog/settings')return json(res,200,sanitizeSettings(await settings(null,browser)));
  if(method==='POST'&&route==='/dialog/settings'){rate(owner);const v=fields(await read(8192),['expectedRevision','patch'],['expectedRevision','patch']);fields(v.patch,['model','reasoning','contextMessages','autoArchive','archiveAfter','voiceReply']);return json(res,200,sanitizeSettings(await settings(v,browser,owner)))}
  if(method==='POST'&&route==='/dialog/send'){rate(owner);return json(res,202,outputResult(await send(prepareSharedAgentTurn(await read(8*1024*1024)),browser,owner)))}
  if(method==='POST'&&['/call/begin','/call/end'].includes(route)){rate(owner);const v=fields(await read(8192),['callId'],['callId']);return json(res,200,outputResult(await (route.endsWith('/begin')?beginCall:endCall)({callId:id(v.callId)},browser,owner)))}
  if(method==='POST'&&route==='/call/send'){rate(owner);return json(res,202,outputResult(await sendCall(prepareSharedAgentTurn(await read(8*1024*1024),{call:true}),browser,owner)))}
  if(method==='GET'&&route==='/call')return json(res,200,{call:callView(await getCall(id(url.searchParams.get('id')),browser))});
  if(method==='GET'&&route==='/call/transcript'&&transcript)return json(res,200,await transcript(id(url.searchParams.get('id')),browser));
  if(method==='POST'&&['/audio/transcriptions','/audio/speech'].includes(route)){
   rate(owner);const kind=route.endsWith('/speech')?'speech':'transcription',v=await read(24*1024*1024);
   fields(v,kind==='speech'?['callSessionId','prompt','voice','language','speechEngine','safeMode','historyScope','clientRequestId']:['callSessionId','file','extension','language','ephemeralInput','safeMode','callProfile','historyScope','clientRequestId'],['callSessionId',kind==='speech'?'prompt':'file']);
   const callId=id(v.callSessionId);let input;
   if(kind==='speech'){const chosen=await voice();const lang=['ru','en'].includes(chosen.language)?chosen.language:'auto';const plain=bounded(v.prompt,4000).replace(/\((?:voice|голос)\s*:[^()\r\n]{1,100}\)/giu,'').trim();if(!plain)throw fail(400,'Empty speech text.');const prompt=chosen.speechEngine==='natural'&&chosen.voice?'(voice: '+chosen.voice+') '+plain:plain;input={prompt,voice:chosen.voice||'',language:lang,speechEngine:chosen.speechEngine||'fast',safeMode:true,historyScope:'chat'}}
   else{if(typeof v.file!=='string'||v.file.length>20*1024*1024||!/^data:audio\/(?:wav|x-wav|webm|ogg|mp4|mpeg|m4a)(?:;codecs=opus)?;base64,[A-Za-z0-9+/]+={0,2}$/.test(v.file)||!['wav','webm','ogg','mp4','m4a','mp3'].includes(v.extension))throw fail(400,'Invalid audio.');input={file:v.file,extension:v.extension,language:'auto',ephemeralInput:true,callProfile:true,safeMode:true,historyScope:'chat'}}
   if(v.clientRequestId!==undefined)input.clientRequestId=id(v.clientRequestId);
   check();return json(res,202,jobSafe(await media(kind,input,callId,browser,owner)));
  }
  const jid=route.startsWith('/jobs/')?route.slice(6):'';
  if(UUID.test(jid)&&['GET','DELETE'].includes(method)){const j=jobById(jid);if(!jobOwned(j,p))throw fail(404,'Job not found.');if(method==='DELETE'&&ACTIVE.has(j.state)){j.controller.abort();if(j.state==='queued'){j.state='cancelled';delete j.input;j.finished=clock()}else j.state='cancelling'}return json(res,200,jobSafe(j))}
  const filename=route.startsWith('/files/')?route.slice(7):'';
  if(method==='GET'&&filename.endsWith('.wav')&&UUID.test(filename.slice(0,-4))){const j=jobById(filename.slice(0,-4));if(!jobOwned(j,p)||j.kind!=='speech'||j.state!=='done'||j.finishing||j.result?.file!==filename)throw fail(404,'File not found.');const base=await privateMediaDirectory(),file=path.join(base,filename),stat=await fs.lstat(file).catch(()=>null),actual=await fs.realpath(file).catch(()=>null);if(!stat?.isFile()||stat.isSymbolicLink()||stat.nlink!==1||!actual||path.relative(await fs.realpath(base),actual)!==filename||stat.size>32*1024*1024)throw fail(404,'File not found.');const handle=await fs.open(actual,'r'),st=await handle.stat();if(st.ino!==stat.ino||st.dev!==stat.dev||st.nlink!==1||st.size!==stat.size){await handle.close();throw fail(404,'File not found.')};const stream=handle.createReadStream();stream.on('error',()=>res.destroy());res.on('close',()=>stream.destroy());res.once('finish',()=>setTimeout(()=>void removeAudio(j).catch(()=>{}),500));res.writeHead(200,{'Content-Type':'audio/wav','Content-Length':st.size,'Cache-Control':'no-store','X-Content-Type-Options':'nosniff'});stream.pipe(res);return;}
  throw fail(404,'Agent companion route not found.');
 }
 return {handle};
}
