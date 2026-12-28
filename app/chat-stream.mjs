import {protectResult} from './generation-safety.mjs';
const LIMIT=100000;
const TAG=/<\/?think>/ig;
// Only visible assistant output. Separate model thought data is never retained or emitted.
export function visibleAnswer(raw,{final=false}={}){
 let hidden=false,last=0,text='';
 for(const m of raw.matchAll(TAG)){
  if(!hidden)text+=raw.slice(last,m.index);
  hidden=!m[0].startsWith('</');
  last=m.index+m[0].length;
 }
 if(!hidden)text+=raw.slice(last);
 if(!final){
  const suffix=text.match(/<[^<>]{0,8}$/)?.[0];
  if(suffix&&['<think>','</think>'].some(tag=>tag.startsWith(suffix.toLowerCase())))text=text.slice(0,-suffix.length);
 }
 return {text,hidden};
}
export function liveSnapshot(job,input,{text='',phase='preparing',model,stageId=null,draft=false}={}){
 if(!job||job.controller?.signal?.aborted)return;
 const safe=protectResult({text:String(text).slice(0,LIMIT)},input);
 // Once a partial response triggers the safety filter, suppress further draft output.
 const blocked=job.live?.blocked===true||safe.safetyFiltered===true;
 job.live={revision:(job.live?.revision||0)+1,phase:blocked?'filtered':phase,model:String(model||'').slice(0,128),stageId,draft:!!draft,text:blocked?'':safe.text,blocked};
}
// Retain only the safe, visible ordinary-chat answer that has already been published.
export function interruptedChatResult(job){
 const live=job?.live;
 if(job?.kind!=='chat'||!['cancelled','error'].includes(job.state)||job.input?.personaDesign===true||live?.draft||live?.blocked||live?.phase!=='answering'||typeof live.text!=='string'||!live.text.trim())return null;
 return {text:live.text.slice(0,LIMIT),interrupted:job.state};
}
export async function readOllamaChat(response,{onUpdate,signal}={}){
 if(!response.body)throw Error('Локальный движок не вернул поток ответа');
 const reader=response.body.getReader(),decoder=new TextDecoder();
 let pending='',raw='',last=null,thinking=false,total=0;
 const readLine=line=>{
  if(!line.trim())return;
  let v;try{v=JSON.parse(line)}catch{throw Error('Некорректный поток локального движка')}
  if(!v||typeof v!=='object')throw Error('Некорректный ответ локального движка');
  if(v.error)throw Error('Локальный движок: '+String(v.error).slice(0,300));
  if(v.done===true)last=v;
  if(typeof v.message?.thinking==='string'&&v.message.thinking.length)thinking=true;
  if(typeof v.message?.content==='string')raw+=v.message.content;
  if(raw.length>LIMIT)throw Error('Ответ превышает допустимую длину');
  const a=visibleAnswer(raw);
  onUpdate?.({text:a.text,phase:a.text.trim()?'answering':thinking||a.hidden?'thinking':'preparing'});
 };
 try{
  for(;;){
   signal?.throwIfAborted();const {value,done}=await reader.read();if(done)break;
   total+=value.byteLength;if(total>4*1024*1024)throw Error('Поток ответа превышает допустимый размер');
   pending+=decoder.decode(value,{stream:true});
   const lines=pending.split('\n');pending=lines.pop();
   for(const line of lines)readLine(line);
  }
  pending+=decoder.decode();if(pending.trim())readLine(pending);
  signal?.throwIfAborted();
  if(!last)throw Error('Поток ответа прерван до завершения');
  const answer=visibleAnswer(raw,{final:true}).text;
  return {...last,message:{role:'assistant',content:answer}};
 }finally{await reader.cancel().catch(()=>{});reader.releaseLock()}
}
