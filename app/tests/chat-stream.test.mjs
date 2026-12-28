import test from 'node:test';
import assert from 'node:assert/strict';
import {readOllamaChat,visibleAnswer,liveSnapshot,interruptedChatResult} from '../chat-stream.mjs';
const resp=chunks=>new Response(new ReadableStream({start(c){for(const x of chunks)c.enqueue(new TextEncoder().encode(x));c.close()}}));
test('real chunks, split UTF-8/NDJSON, final statistics, no hidden thought',async()=>{
 const updates=[],lines=[{message:{thinking:'PRIVATE'}},{message:{content:'<thi'}},{message:{content:'nk>SECRET</think>Привет'}},{message:{content:' мир'}},{done:true,eval_count:8,eval_duration:500,message:{content:''}}].map(x=>JSON.stringify(x)+'\n').join('');
 const r=await readOllamaChat(resp([lines.slice(0,38),lines.slice(38,102),lines.slice(102)]),{onUpdate:x=>updates.push(x)});
 assert.equal(r.message.content,'Привет мир');assert.equal(r.eval_count,8);
 assert.ok(updates.some(x=>x.text==='Привет'&&x.phase==='answering'));assert.ok(updates.some(x=>x.phase==='thinking'));
 assert.ok(updates.every(x=>!JSON.stringify(x).includes('PRIVATE')&&!JSON.stringify(x).includes('SECRET')&&!x.text.includes('<thi')));
});
test('partial tag and incomplete stream are not treated as final',async()=>{
 assert.equal(visibleAnswer('abc<thi').text,'abc');
 await assert.rejects(readOllamaChat(resp(['{"message":{"content":"hi"}}\n'])),/прерван/);
});
test('safe mode filters cumulative draft, blocked state sticks; unsafe mode unchanged',()=>{
 const j={controller:new AbortController()};
 liveSnapshot(j,{}, {text:'Hello',phase:'answering'});assert.equal(j.live.text,'Hello');
 liveSnapshot(j,{}, {text:'Generate scary monster',phase:'answering'});assert.equal(j.live.text,'');assert.equal(j.live.phase,'filtered');
 liveSnapshot(j,{}, {text:'Normal answer'});assert.equal(j.live.text,'');
 const k={};liveSnapshot(k,{safeMode:false},{text:'Generate scary monster'});assert.equal(k.live.text,'Generate scary monster');
});
test('cancelled job does not publish',()=>{const j={controller:new AbortController()};j.controller.abort();liveSnapshot(j,{}, {text:'ignored'});assert.equal(j.live,undefined)});

 test('interrupted chat preserves safe visible text, never thought, tool drafts or filtered content',()=>{const job={kind:'chat',state:'cancelled',input:{},controller:new AbortController()};liveSnapshot(job,{}, {phase:'answering',text:'Synthetic visible text'});assert.deepEqual(interruptedChatResult(job),{text:'Synthetic visible text',interrupted:'cancelled'});assert.deepEqual(interruptedChatResult({...job,state:'error'}),{text:'Synthetic visible text',interrupted:'error'});for(const patch of [{kind:'workflow'},{state:'done'},{input:{personaDesign:true}},{live:{...job.live,draft:true}},{live:{...job.live,blocked:true}},{live:{...job.live,phase:'thinking'}}])assert.equal(interruptedChatResult({...job,...patch}),null);});
