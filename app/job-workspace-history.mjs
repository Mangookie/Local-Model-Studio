import fs from 'node:fs/promises';
import path from 'node:path';
import crypto from 'node:crypto';
import {historyScopeMatch,historyCompare} from './job-history-query.mjs';

const UUID=/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i;
const KINDS=new Set(['agent','workflow','image','upscale','speech','ocr','transcription','video','interpolate','chat']);
const DONE=new Set(['done','error','cancelled']);
const LIMIT=100;
const MAX_RECORD=6*1024*1024,MAX_META=160*1024;
const equalPath=(a,b)=>process.platform==='win32'?path.resolve(a).toLowerCase()===path.resolve(b).toLowerCase():path.resolve(a)===path.resolve(b);
const plain=v=>v!==null&&typeof v==='object'&&!Array.isArray(v);
const text=(v,max)=>typeof v==='string'?v.slice(0,max):undefined;
const time=n=>Number.isSafeInteger(n)&&n>=0?n:null;
const publicString=s=>typeof s==='string'?s.replace(/\b(?:sk-[A-Za-z0-9_-]{20,}|gh[pousr]_[A-Za-z0-9]{20,}|Bearer [A-Za-z0-9._~-]{20,}|[A-Fa-f0-9]{64})\b/g,'[скрыто]').slice(0,4000):undefined;

export function workspaceRequest(input,kind,{source}={}){
  const scope=input?.historyScope==='chat'||(kind==='chat'&&source!=='assistant')?'chat':'workspace';
  const clientRequestId=typeof input?.clientRequestId==='string'&&UUID.test(input.clientRequestId)?input.clientRequestId.toLowerCase():undefined;
  const meta={historyScope:scope,...(clientRequestId?{clientRequestId}:{}),...(source==='assistant'?{source}:{})};
  // Ordinary conversation history remains under the browser's tab/sync policy.
  if(scope==='chat')return meta;
  const prompt=input?.prompt??input?.text??input?.input;
  if(typeof prompt==='string')meta.prompt=publicString(prompt);
  if(typeof input?.negative_prompt==='string')meta.negativePrompt=publicString(input.negative_prompt).slice(0,2000);
  for(const name of ['model','mode','priority','projectId','voice','language','speechEngine','quality','intent','extension']){
    if(typeof input?.[name]==='string')meta[name]=publicString(input[name]).slice(0,160);
  }
  for(const name of ['planOnly','reasoning','webEnabled','edit','deep','safeMode','fast']){
    if(typeof input?.[name]==='boolean')meta[name]=input[name];
  }
  for(const name of ['width','height','steps','seed','fps','frames','scale','speed','duration','factor','strength']){
    if(typeof input?.[name]==='number'&&Number.isFinite(input[name]))meta[name]=input[name];
  }
  if(Array.isArray(input?.selectedFiles))meta.selectedFiles=input.selectedFiles.filter(v=>typeof v==='string'&&v.length<=400&&!/^[\\/]|[:\u0000-\u001f]/.test(v)&&!v.split('/').includes('..')).slice(0,20);
  if(input?.file||input?.image||input?.audio||input?.mediaAttachment)meta.hasInput=true;
  const inputName=text(input?.sourceName??input?.inputName??input?.fileName,160);
  if(inputName&&!/[\\/:*?"<>|\u0000-\u001f]/.test(inputName)){meta.inputName=inputName;meta.sourceName=inputName;}
  return meta;
}


const chatMediaExtensions={image:'png',edit:'png',upscale:'png',speech:'wav',video:'mp4',interpolate:'mp4'};
const mediaReceiptName=(id,step)=>{const hex=crypto.createHash('sha256').update('chat-media-receipt/v1/'+id+'/'+step).digest('hex');return hex.slice(0,8)+'-'+hex.slice(8,12)+'-5'+hex.slice(13,16)+'-a'+hex.slice(17,20)+'-'+hex.slice(20,32)};
// A media receipt is not chat history: no prompt, text output, input, context,
// client request ID or messages are copied. Reuse the already-generated file.
export function chatMediaReceipts(job){
 if(job?.kind!=='workflow'||job.request?.historyScope!=='chat'||!['done','error','cancelled'].includes(job.state)||!UUID.test(job.id||'')||!Number.isSafeInteger(job.finished)||!Array.isArray(job.result?.steps))return [];
 const receipts=[],seen=new Set();
 for(const step of job.result.steps){
   if(step?.state!=='done'||!plain(step.result)||step.result.safetyFiltered)continue;
   const task=step.task,ext=chatMediaExtensions[task],privateText=task==='ocr'||task==='transcription';
   if(!ext&&!privateText)continue;
   const file=step.result.file;
   if(ext&&(typeof file!=='string'||!file.endsWith('.'+ext)||!UUID.test(file.slice(0,-ext.length-1))))continue;
   const key=task+'/'+(privateText?step.id||receipts.length:file);
   if(seen.has(key))continue;seen.add(key);
   const kind=task==='edit'?'image':task,model=publicString(step.actualModel||step.selection?.model||job.model)?.slice(0,160);
   const selection={task:kind,model,label:publicString(step.actualLabel||step.selection?.label||model)?.slice(0,160)};
   const result=privateText?{text:'Распознавание выполнено в чате. Распознанный текст хранится только в чате.'}:{file};
   if(!privateText)for(const name of ['width','height','scale','fps','inputFps','frames','duration','seed']){
      const value=step.result[name];if(typeof value==='number'&&Number.isFinite(value))result[name]=value;
   }
   if(kind==='speech'&&plain(step.result.speech)){
      const v=step.result.speech;
      if(['ru','en'].includes(v.language)&&['windows-sapi','silero-v5-ru','silero-v5-cis','silero-v3-en','silero-multi'].includes(v.engine)&&typeof v.voice==='string'&&v.voice.length<=400){
        result.speech={language:v.language,engine:v.engine,voice:publicString(v.voice)};
        if(v.comparison===true&&Array.isArray(v.segments)&&v.segments.length<=24&&v.segments.every(s=>typeof s.voice==='string'&&/^[a-z0-9_]{1,40}$/.test(s.voice)&&typeof s.label==='string'&&s.label.length<=120&&!/[\r\n]/.test(s.label)&&Number.isFinite(s.startSeconds)&&s.startSeconds>=0&&Number.isFinite(s.durationSeconds)&&s.durationSeconds>0)){
          result.speech.comparison=true;result.speech.segments=v.segments.map(s=>({voice:s.voice,label:publicString(s.label),startSeconds:s.startSeconds,durationSeconds:s.durationSeconds}));
        }
      }
   }
   receipts.push({id:mediaReceiptName(job.id,key),kind,state:'done',model,selection,created:job.created,started:job.started,finished:job.finished,request:{historyScope:'workspace',source:'assistant',mediaReceipt:true},result});
 }
 return receipts;
}

export function createWorkspaceJobArchive(dataDirectory){
  const root=path.resolve(dataDirectory),dir=path.join(root,'workspace-jobs'),keyFile=path.join(root,'workspace-jobs.key');
  let chain=Promise.resolve(),cachedKey=null,index=null;
  function serial(action){const p=chain.then(action,action);chain=p.catch(()=>{});return p}
  async function checkDirectory(p,create=false){
    try{if(create)await fs.mkdir(p,{recursive:false,mode:0o700})}catch(e){if(e.code!=='EEXIST')throw e}
    let s;try{s=await fs.lstat(p)}catch(e){if(e.code==='ENOENT')return false;throw e}
    if(!s.isDirectory()||s.isSymbolicLink()||!equalPath(await fs.realpath(p),p))throw Error('Protected workspace history directory unavailable');
    return true;
  }
  async function inspect(p,max){
    let st;try{st=await fs.lstat(p)}catch(e){if(e.code==='ENOENT')return null;throw e}
    if(!st.isFile()||st.isSymbolicLink()||st.nlink!==1||st.size>max||!equalPath(await fs.realpath(p),p))throw Error('Protected workspace history file unavailable');
    return st;
  }
  async function getKey(create=false){
    if(cachedKey)return cachedKey;
    await checkDirectory(root);
    let st=await inspect(keyFile,32);
    if(!st){
      if(!create)return null;
      // Do not replace a lost key if encrypted records already exist.
      const exists=await checkDirectory(dir);
      if(exists&&(await fs.readdir(dir)).some(n=>/\.enc$/.test(n)))throw Error('Workspace history key is unavailable');
      const value=crypto.randomBytes(32);
      try{await fs.writeFile(keyFile,value,{flag:'wx',mode:0o600});cachedKey=value;return value}catch(e){if(e.code!=='EEXIST')throw e}
      st=await inspect(keyFile,32);
    }
    if(!st||st.size!==32)throw Error('Workspace history key is unavailable');
    const value=await fs.readFile(keyFile);if(value.length!==32)throw Error('Workspace history key is unavailable');
    cachedKey=value;return value;
  }
  function encode(key,id,type,value,max){
    const p=Buffer.from(JSON.stringify(value),'utf8');if(p.length>max)throw Error('Workspace history record exceeds limit');
    const iv=crypto.randomBytes(12),c=crypto.createCipheriv('aes-256-gcm',key,iv);
    c.setAAD(Buffer.from('local-ai-studio/workspace-history/v1/'+type+'/'+id));
    const data=Buffer.concat([c.update(p),c.final()]);return Buffer.concat([iv,c.getAuthTag(),data]);
  }
  async function read(key,id,type,max){
    const filename=path.join(dir,id+'.'+type+'.enc');const st=await inspect(filename,max+28);
    if(!st)return null;const p=await fs.readFile(filename);if(p.length<29)throw Error('Invalid workspace history record');
    const d=crypto.createDecipheriv('aes-256-gcm',key,p.subarray(0,12));
    d.setAAD(Buffer.from('local-ai-studio/workspace-history/v1/'+type+'/'+id));d.setAuthTag(p.subarray(12,28));
    return JSON.parse(Buffer.concat([d.update(p.subarray(28)),d.final()]).toString('utf8'));
  }
  async function write(key,id,type,value,max){
    const file=path.join(dir,id+'.'+type+'.enc');await inspect(file,max+28);
    const tmp=path.join(dir,'.history-'+crypto.randomUUID()+'.tmp'),bytes=encode(key,id,type,value,max);
    let written=false;try{await fs.writeFile(tmp,bytes,{flag:'wx',mode:0o600});written=true;await fs.rename(tmp,file)}finally{if(written)await fs.unlink(tmp).catch(e=>{if(e.code!=='ENOENT')throw e})}
  }
  function validRow(row,id){
    return plain(row)&&row.id===id&&UUID.test(id)&&KINDS.has(row.kind)&&DONE.has(row.state)&&time(row.created)!==null&&time(row.finished)!==null&&row.request?.historyScope==='workspace';
  }
  async function ensureIndex(){
    if(index)return index;
    index=new Map();
    try{
      if(!await checkDirectory(dir))return index;
      const key=await getKey();if(!key){if((await fs.readdir(dir)).some(n=>/\.enc$/.test(n)))throw Error('Workspace history key is unavailable');return index}
      const items=(await fs.readdir(dir)).filter(n=>/^[a-f0-9-]{36}\.meta\.enc$/i.test(n));
      for(const name of items){
        const id=name.slice(0,36);if(!UUID.test(id))continue;
        // A corrupt record is left untouched; don't publish its private content or overwrite it.
        try{const row=await read(key,id,'meta',MAX_META);if(validRow(row,id))index.set(id,row)}catch{}
      }
      return index;
    }catch(e){index=null;throw e}
  }
  function resultSafe(result){
    if(!plain(result))return null;
    // Results originate from local handlers; don't archive binary payloads or credentials.
    // The full text, plots, traces and output file receipt are retained as encrypted JSON.
    const raw=JSON.stringify(result,(name,value)=>/^(?:apiKey|accessToken|controlKey|authorization|credentials|headers|base64|fileData|inputImage)$/i.test(name)?undefined:value);
    if(Buffer.byteLength(raw)>MAX_RECORD-4096)return null;
    return JSON.parse(raw);
  }
  return {
    add:job=>serial(async()=>{
      if(!job||!UUID.test(job.id)||!KINDS.has(job.kind)||!DONE.has(job.state)||job.request?.historyScope!=='workspace'||time(job.finished)===null)return null;
      const map=await ensureIndex();await checkDirectory(dir,true);const key=await getKey(true),id=job.id.toLowerCase();
      const result=resultSafe(job.result),row={id,kind:job.kind,state:job.state,model:text(job.model,160),selection:plain(job.selection)?{label:text(job.selection.label,160),model:text(job.selection.model,160),task:text(job.selection.task,40)}:undefined,created:time(job.created),started:time(job.started),finished:time(job.finished),request:job.request,metrics:job.metrics,error:text(job.error,400),archived:true,resultAvailable:!!result};
      if(job.result&&!result)row.resultUnavailableReason='Результат не помещается в защищённый архив. Сохраните его из текущей задачи.';
      if(result)await write(key,id,'result',{id,result,workflow:job.workflow},MAX_RECORD);
      await write(key,id,'meta',row,MAX_META);map.set(id,row);return {saved:true,resultAvailable:row.resultAvailable};
    }),
    remove:ids=>serial(async()=>{
      const map=await ensureIndex();let count=0;
      for(const id of ids){
        if(typeof id!=='string'||!UUID.test(id)||!map.has(id))continue;
        // Only the two authenticated archive files for the exact ID, never output media or source files.
        await checkDirectory(dir);
        const result=path.join(dir,id+'.result.enc'),meta=path.join(dir,id+'.meta.enc');
        const resultStat=await inspect(result,MAX_RECORD+28),metaStat=await inspect(meta,MAX_META+28);
        if(resultStat)await fs.unlink(result);
        if(metaStat)await fs.unlink(meta);
        map.delete(id);count++;
      }
      return count;
    }),
    list:({kind,scope,requestId,before,limit=LIMIT,excludeIds,match}={})=>serial(async()=>{
      const take=Number.isSafeInteger(limit)?Math.max(1,Math.min(LIMIT,limit)):LIMIT;
      return [...(await ensureIndex()).values()].filter(r=>(!kind||r.kind===kind)&&historyScopeMatch(r,scope)&&(!requestId||r.request?.clientRequestId===requestId)&&(!excludeIds||!excludeIds.has(r.id))&&(!match||match(r))&&(!before||r.created<before.created||r.created===before.created&&r.id<before.id)).sort(historyCompare).slice(0,take).map(r=>({...r}));
    }),
    getMeta:id=>serial(async()=>{if(typeof id!=='string'||!UUID.test(id))return null;const row=(await ensureIndex()).get(id.toLowerCase());return row?{...row}:null}),
    get:id=>serial(async()=>{
      if(typeof id!=='string'||!UUID.test(id))return null;id=id.toLowerCase();const map=await ensureIndex();const row=map.get(id);if(!row)return null;
      if(!row.resultAvailable)return {...row};
      try{const value=await read(await getKey(),id,'result',MAX_RECORD);if(!value||value.id!==id||!plain(value.result))throw Error();return {...row,result:value.result,workflow:value.workflow}}
      catch{return {...row,resultAvailable:false,resultUnavailableReason:'Не удалось прочитать сохранённый результат. Исходный файл архива не изменён.'}}
    })
  };
}
