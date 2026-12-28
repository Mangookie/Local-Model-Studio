/* One bounded local chat completion: segments share the original queue job and abort signal.
   No browser-side retry, duplicate conversation turn or cloud provider request. */
import {modelUsage,sumUsage} from './job-metrics.mjs';

export const CONTINUATION_LIMITS=Object.freeze({segments:4,wallMs:270000,chars:100000});
const CUE='Продолжи уже начатый ответ с места остановки. Не повторяй написанное, не начинай ответ заново и не добавляй вводную фразу. Сохрани исходную задачу, язык, формат и ограничения. Если ответ завершён, не выдумывай новые сведения.';
const textOf=result=>String(result?.message?.content??'');
const estimate=m=>Math.ceil(String(m?.content??'').length/2.6)+10+(m?.images?.length||0)*256;
const boundary=(a,b)=>a&&b&&!/\s/u.test(a.at(-1))&&!/\s/u.test(b[0])&&/[\p{L}\p{N}]$/u.test(a)&&/^[\p{L}\p{N}]/u.test(b)?' ':'';

// Tolerate a provider re-emitting a full previous answer or a substantial tail.
// Do not guess missing content or delete short coincidental overlaps.
export function joinContinuation(prefix,chunk,{final=false}={}){
 const a=String(prefix??''),b=String(chunk??'');
 if(!a)return b;if(!b)return a;
 if(b.startsWith(a))return b;
 if(a.startsWith(b)&&(!final||b.length>=24))return a;
 const tail=a.slice(-4096),bound=Math.min(tail.length,b.length);
 for(let n=bound;n>=24;n--){
  if(tail.endsWith(b.slice(0,n)))return a+b.slice(n);
 }
 // Delay only an ambiguous repeated tail, never new content. The old answer stays visible.
 if(!final&&tail.includes(b))return a;
 if(final&&b.trim().length>=24&&a.trimEnd().endsWith(b.trim()))return a;
 return a+boundary(a,b)+b;
}

// Retain all system instructions and the last real user message exactly. If
// necessary, drop oldest non-system turns and shorten the *generated* tail,
// never expand the model's admitted context or silently replace the request.
export function continuationRequest(base,answer){
 const ctx=Math.max(1024,Math.min(4096,Number(base.options?.num_ctx)||2048));
 const messages=Array.isArray(base.messages)?base.messages:[];
 const latest=messages.findLastIndex(m=>m.role==='user');
 if(latest<0||!answer.trim())return null;
 const maxTail=Math.max(350,Math.min(2800,Math.floor(ctx*1.35)));
 let tail=answer.slice(-maxTail),trimmed=tail.length<answer.length;
 const retained=messages.slice();
 const assistant={role:'assistant',content:tail},cue={role:'user',content:CUE};
 const budget=Math.floor(ctx*.92);
 const size=()=>retained.reduce((sum,m)=>sum+estimate(m),0)+estimate(assistant)+estimate(cue);
 while(size()>budget){
  const at=retained.findIndex(m=>m.role!=='system'&&m!==messages[latest]);
  if(at<0)break;
  // Drop old exchanges; leave the last user request and every system rule intact.
  retained.splice(at,1);trimmed=true;
 }
 while(size()>budget&&tail.length>250){
  tail=tail.slice(-Math.max(250,Math.floor(tail.length*.75)));assistant.content=tail;trimmed=true;
 }
 // If even the safely admitted minimum context is too large, expose the
 // original incomplete answer instead of beginning an ungrounded new answer.
 if(size()>budget)return null;
 return {request:{...base,messages:[...retained,assistant,cue],options:{...base.options}},contextTruncated:trimmed};
}

export async function boundedLocalContinuation({request,generate,publish,signal,enabled=false,canContinue=()=>true,now=()=>Date.now(),limits=CONTINUATION_LIMITS}){
 const maxSegments=Math.max(1,Math.min(CONTINUATION_LIMITS.segments,Number(limits.segments)||CONTINUATION_LIMITS.segments));
 const wallMs=Math.max(1,Math.min(CONTINUATION_LIMITS.wallMs,Number(limits.wallMs)||CONTINUATION_LIMITS.wallMs));
 const maxChars=Math.max(1,Math.min(CONTINUATION_LIMITS.chars,Number(limits.chars)||CONTINUATION_LIMITS.chars));
 const deadline=now()+wallMs,deadlineSignal=AbortSignal.timeout(wallMs);
 const activeSignal=signal?AbortSignal.any([signal,deadlineSignal]):deadlineSignal;
 let answer='',last=null,next=request,contextTruncated=false,interruptedBudget=false,pass=0;
 const usages=[];
 let finishReason='stop',limitReason=null;
 const emit=(text,phase='answering')=>publish?.({text:text.slice(0,maxChars),phase:text.trim()?'answering':phase});
 while(pass<maxSegments){
  signal?.throwIfAborted();
  const remaining=Math.trunc(deadline-now());
  if(remaining<=0||deadlineSignal.aborted){if(!last)activeSignal.throwIfAborted();finishReason='length';limitReason='time';break}
  const prefix=answer;
  let live='';
  pass++;
  // Re-publish prior text before requesting the next segment. Preparation and
  // hidden reasoning in a later pass never erase the already visible answer.
  if(prefix)emit(prefix);
  try{
   last=await generate(next,remaining,activeSignal,publish?update=>{
    if(activeSignal.aborted)return;
    const chunk=String(update?.text??'');live=prefix?joinContinuation(prefix,chunk):chunk;
    emit(live,update?.phase||'preparing');
   }:undefined);
  }catch(error){
   signal?.throwIfAborted();
   if(prefix&&(deadlineSignal.aborted||now()>=deadline)){
    answer=(live||prefix).slice(0,maxChars);finishReason='length';limitReason='time';interruptedBudget=true;break;
   }
   throw error;
  }
  signal?.throwIfAborted();
  usages.push(modelUsage(last));
  const chunk=textOf(last);
  const merged=prefix?joinContinuation(prefix,chunk,{final:true}):chunk;
  answer=merged.slice(0,maxChars);
  if(prefix||answer.trim())emit(answer);
  finishReason=last?.done_reason==='length'?'length':'stop';
  if(Number(last?.prompt_eval_count)>=Number(next.options?.num_ctx)-32)contextTruncated=true;
  if(merged.length>maxChars||answer.length>=maxChars){finishReason='length';limitReason='size';break}
  // A repeated segment or an empty continuation must never be treated as a
  // newly completed answer, nor start another retry loop.
  if(prefix&&answer.trim()===prefix.trim()){
   finishReason='length';limitReason='no-progress';break
  }
  if(finishReason!=='length'||!enabled||!answer.trim()||!canContinue())break;
  if(pass>=maxSegments){limitReason='segments';break}
  if(now()>=deadline||deadlineSignal.aborted){limitReason='time';break}
  const built=continuationRequest(request,answer);
  if(!built){limitReason='context';break}
  next=built.request;contextTruncated ||= built.contextTruncated;
 }
 signal?.throwIfAborted();
 // A timed-out, unfinished segment has no reliable usage report.
 const usage=sumUsage(usages);if(interruptedBudget&&usage)usage.partial=true;
 const tokens=!interruptedBudget&&usages.length&&usages.every(u=>Number.isSafeInteger(u.outputTokens))?usage.outputTokens:undefined;
 const seconds=!interruptedBudget&&usages.length&&usages.every(u=>typeof u.generationMs==='number'&&Number.isFinite(u.generationMs))?usage.generationMs/1000:undefined;
 return {answer,result:last,usage,tokens,seconds,finishReason,contextTruncated,segments:pass,limitReason};
}
