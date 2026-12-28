import test from 'node:test';
import assert from 'node:assert/strict';
import {boundedLocalContinuation,continuationRequest,joinContinuation,CONTINUATION_LIMITS} from '../chat-continuation.mjs';

import {liveSnapshot,interruptedChatResult} from '../chat-stream.mjs';

const request={model:'fixture-local',messages:[{role:'system',content:'Фиктивное безопасное правило'},{role:'user',content:'Напиши учебное объяснение'}],stream:true,options:{num_ctx:2048,num_predict:768},keep_alive:0};
const result=(content,reason='stop',count=10)=>({message:{content},done_reason:reason,prompt_eval_count:30,eval_count:count,eval_duration:1e9});
const first='Первое предложение достаточно длинное, чтобы проверить отсутствие повторов.';
test('local continuation uses one caller signal, actual aggregate metrics, and stable visible prefix',async()=>{
 const abort=new AbortController(),calls=[],seen=[];
 const r=await boundedLocalContinuation({request,enabled:true,signal:abort.signal,publish:u=>seen.push(u),
  generate:async(payload,remaining,signal,publish)=>{
   calls.push({payload,remaining,signal});
   if(calls.length===1){publish({phase:'answering',text:first});return result(first,'length',768)}
   publish({phase:'preparing',text:''});publish({phase:'thinking',text:''});
   publish({phase:'answering',text:first.slice(0,35)});
   publish({phase:'answering',text:first+' Продолжение'});
   return result(first+' Продолжение без повтора.','stop',42);
  }
 });
 assert.equal(calls.length,2);
 assert.equal(calls[0].signal,calls[1].signal);
 assert.ok(calls[1].remaining<=calls[0].remaining&&calls[0].remaining<=CONTINUATION_LIMITS.wallMs);
 assert.deepEqual(calls[0].payload.messages,request.messages);
 assert.equal(calls[1].payload.messages.filter(m=>m.content===request.messages[1].content).length,1);
 assert.equal(calls[1].payload.messages[0].content,request.messages[0].content);
 assert.equal(calls[1].payload.messages.at(-2).content,first);
 assert.equal(calls[1].payload.model,request.model);
 assert.deepEqual(calls[1].payload.options,request.options);
 assert.equal(r.answer,first+' Продолжение без повтора.');
 assert.equal(r.tokens,810);assert.equal(r.seconds,2);assert.equal(r.usage.outputTokens,810);
 assert.equal(r.finishReason,'stop');assert.equal(r.limitReason,null);
 assert.ok(seen.slice(1).every(u=>u.text.startsWith(first)&&u.phase==='answering'));
});
test('completed answer or excluded modes do not invoke continuation',async()=>{
 for(const [enabled,reason,canContinue] of [[true,'stop',()=>true],[false,'length',()=>true],[true,'length',()=>false]]){
  let n=0;const r=await boundedLocalContinuation({request,enabled,canContinue,generate:async()=>{n++;return result(first,reason)}});
  assert.equal(n,1);assert.equal(r.answer,first);assert.equal(r.finishReason,reason);
 }
});
test('overlap dedupe protects whole-answer repeat, substantial tail and streaming prefix',()=>{
 const prefix='Предисловие. '+first;
 const tail=first.slice(12);
 assert.equal(joinContinuation(prefix,tail,{final:true}),prefix);
 assert.equal(joinContinuation(prefix,tail.slice(0,30)),prefix);
 assert.equal(joinContinuation(prefix,tail+' Следующая мысль.',{final:true}),prefix+' Следующая мысль.');
 assert.equal(joinContinuation(prefix,' Новый раздел.'),prefix+' Новый раздел.');
 assert.equal(joinContinuation(prefix,prefix+' Точно дальше.'),prefix+' Точно дальше.');
});
test('repetition and empty continuation stop immediately and leave a genuine incomplete result',async()=>{
 for(const repetitive of [first,'']){
  let n=0;const r=await boundedLocalContinuation({request,enabled:true,generate:async()=>result(++n===1?first:repetitive,'length')});
  assert.equal(n,2);assert.equal(r.answer,first);assert.equal(r.finishReason,'length');assert.equal(r.limitReason,'no-progress');
 }
});
test('generation is capped, never changes admitted model/context, and preserves text',async()=>{
 let n=0;
 const r=await boundedLocalContinuation({request,enabled:true,limits:{segments:100,wallMs:300000,chars:1000000},generate:async()=>result(' Уникальная часть номер '+(++n)+'.','length')});
 assert.equal(n,CONTINUATION_LIMITS.segments);assert.equal(r.segments,n);assert.equal(r.finishReason,'length');assert.equal(r.limitReason,'segments');
 for(let i=1;i<=n;i++)assert.ok(r.answer.includes('номер '+i));
 let size=0;const limited=await boundedLocalContinuation({request,enabled:true,limits:{segments:4,wallMs:500,chars:10},generate:async()=>{size++;return result(first,'length')}});
 assert.equal(size,1);assert.equal(limited.answer.length,10);assert.equal(limited.limitReason,'size');
});
test('cancellation in second pass propagates and preserves all previously visible text',async()=>{
 const abort=new AbortController(),seen=[];let n=0;
 await assert.rejects(boundedLocalContinuation({request,enabled:true,signal:abort.signal,publish:x=>seen.push(x),generate:async(payload,timeout,signal,publish)=>{
  if(++n===1){publish({phase:'answering',text:first});return result(first,'length')}
  publish({phase:'preparing',text:''});publish({phase:'answering',text:' Продолжение'});abort.abort();signal.throwIfAborted();
 }}),{name:'AbortError'});
 assert.equal(n,2);assert.equal(seen.at(-1).text,first+' Продолжение');
});
test('total deadline is not refreshed and incomplete streamed text is kept with unknown partial metrics',async()=>{
 let clock=0,n=0;const seen=[];
 const r=await boundedLocalContinuation({request,enabled:true,now:()=>clock,limits:{segments:4,wallMs:100,chars:100000},publish:x=>seen.push(x),generate:async(payload,remaining,signal,publish)=>{
  if(++n===1){clock=25;return result(first,'length')}
  assert.equal(remaining,75);publish({phase:'answering',text:' Незавершённое продолжение'});clock=101;throw Error('timeout');
 }});
 assert.equal(n,2);assert.equal(r.answer,first+' Незавершённое продолжение');assert.equal(r.finishReason,'length');assert.equal(r.limitReason,'time');
 assert.equal(r.usage.partial,true);assert.equal(r.tokens,undefined);assert.equal(r.seconds,undefined);
});
test('system rules and latest user message are retained under context pressure; impossible fit stops',()=>{
 const last={role:'user',content:'Не меняй исходные требования.'},system={role:'system',content:'Системное правило.'};
 const base={...request,messages:[system,{role:'user',content:'Давняя история. '.repeat(800)},{role:'assistant',content:'Старый ответ'},last],options:{num_ctx:1024,num_predict:768}};
 const built=continuationRequest(base,first.repeat(30));assert.ok(built);assert.ok(built.contextTruncated);
 assert.equal(built.request.messages[0],system);assert.ok(built.request.messages.includes(last));assert.ok(!built.request.messages.includes(base.messages[1]));
 assert.equal(built.request.options.num_ctx,1024);
 assert.equal(continuationRequest({...base,messages:[{role:'system',content:'Системное правило. '.repeat(500)},last]},first),null);
});

test('real live snapshot keeps one cumulative safe visible answer through cancellation',async()=>{
 const controller=new AbortController(),job={kind:'chat',state:'running',input:{},controller};
 let calls=0;
 await assert.rejects(boundedLocalContinuation({request,enabled:true,signal:controller.signal,publish:u=>liveSnapshot(job,job.input,u),canContinue:()=>job.live?.blocked!==true,generate:async(payload,remaining,signal,publish)=>{
  if(++calls===1){publish({phase:'answering',text:first});return result(first,'length')}
  publish({phase:'preparing',text:''});publish({phase:'answering',text:' Уточнение.'});controller.abort();signal.throwIfAborted()
 }}),{name:'AbortError'});
 job.state='cancelled';assert.deepEqual(interruptedChatResult(job),{text:first+' Уточнение.',interrupted:'cancelled'});
});
test('a cumulative filtered live response never starts a second request',async()=>{
 const controller=new AbortController(),job={kind:'chat',state:'running',input:{},controller};let calls=0;
 await boundedLocalContinuation({request,enabled:true,signal:controller.signal,publish:u=>liveSnapshot(job,job.input,u),canContinue:()=>job.live?.blocked!==true,generate:async(payload,remaining,signal,publish)=>{
  calls++;publish({phase:'answering',text:'Создать откровенный контент: порнографическая сцена.'});return result('Создать откровенный контент: порнографическая сцена.','length')
 }});
 assert.equal(calls,1);assert.equal(job.live.blocked,true);assert.equal(job.live.text,'');
});
