import {visibleAnswer} from './chat-stream.mjs';
const MAX_BYTES=2*1024*1024,MAX_CHARS=100000;
const fault=message=>Object.assign(new Error(message),{status:502});
// OpenAI-compatible SSE. Only visible answer deltas are emitted; provider
// errors, reasoning fields and authentication data are never passed through.
export async function readProviderStream(response,{model='',signal,onDelta,onUsage}={}){
 if(!response.body?.getReader)throw fault('Провайдер не вернул поток ответа.');
 const reader=response.body.getReader(),decoder=new TextDecoder('utf-8'),data=[];
 let pending='',raw='',visible='',total=0,terminal=false,finishReason=null,usage=null;
 function publish(final=false){const text=visibleAnswer(raw,{final}).text;if(!text.startsWith(visible))throw fault('Провайдер изменил уже полученный текст.');const delta=text.slice(visible.length);visible=text;if(delta)onDelta?.(delta,model);}
 function event(){if(!data.length)return;const value=data.join('\n');data.length=0;if(value.trim()==='[DONE]'){terminal=true;return;}let chunk;try{chunk=JSON.parse(value)}catch{throw fault('Некорректный поток ответа провайдера.')}if(!chunk||typeof chunk!=='object'||chunk.error)throw fault('Провайдер прервал генерацию. Повтор не выполнялся.');
  if(typeof chunk.model==='string')model=chunk.model.slice(0,180);
  const u=chunk.usage||chunk.x_groq?.usage;if(u&&typeof u==='object'){onUsage?.(u);usage=u;}
  const choice=Array.isArray(chunk.choices)?chunk.choices.find(c=>c?.index===0)||chunk.choices[0]:null;if(!choice)return;
  if(choice.finish_reason==='error'||choice.finish_reason==='content_filter')throw fault('Провайдер прервал генерацию. Повтор не выполнялся.');
  if(typeof choice.delta?.content==='string'){raw+=choice.delta.content;if(raw.length>MAX_CHARS)throw fault('Ответ провайдера превышает допустимую длину.');publish();}
  if(choice.finish_reason==='stop'||choice.finish_reason==='length')finishReason=choice.finish_reason;
 }
 function line(s){if(s.endsWith('\r'))s=s.slice(0,-1);if(!s){event();return;}if(s.startsWith('data:'))data.push(s.slice(5).replace(/^ /,''));}
 try{while(!terminal){signal?.throwIfAborted();const {done,value}=await reader.read();if(done)break;total+=value.byteLength;if(total>MAX_BYTES)throw fault('Ответ провайдера слишком большой.');pending+=decoder.decode(value,{stream:true});const lines=pending.split('\n');pending=lines.pop();for(const row of lines){line(row);if(terminal)break;}}
  if(!terminal){pending+=decoder.decode();if(pending)line(pending);event();}signal?.throwIfAborted();if(!terminal&&!finishReason)throw fault('Поток ответа прерван до завершения. Повтор не выполнялся.');publish(true);if(!visible.trim())throw fault('Провайдер не вернул текстовый ответ.');return {text:visible,model,usage,finishReason};
 }finally{await reader.cancel().catch(()=>{});reader.releaseLock();}
}
