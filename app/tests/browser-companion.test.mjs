import test from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import {prepareCompanionRequest,createBrowserCompanion,companionOrigin} from '../browser-companion.mjs';
const uuid=()=>crypto.randomUUID();
const ext='chrome-extension://'+'a'.repeat(32);
test('strict request and safe scoped text/image input',()=>{
 const id=uuid(),x=prepareCompanionRequest({clientRequestId:id,text:'Explain this',attachment:{kind:'selection',text:'Untrusted sample',origin:'https://example.test'}});
 assert.equal(x.input.model,'auto');assert.equal(x.input.safeMode,true);assert.equal(x.input.historyScope,'chat');assert.equal(x.input.requireVision,false);assert.equal(x.input.messages.length,2);assert.match(x.input.messages[1].content,/Untrusted sample/);
 for(const bad of [{clientRequestId:id,text:'x',tools:['shell']},{clientRequestId:id,text:'x',attachment:{kind:'selection',text:'x',origin:'https://example.test/private'}},{clientRequestId:id,text:'x',attachment:{kind:'screenshot',mime:'image/png',base64:'abcd'}},{clientRequestId:id,text:'x',attachment:{kind:'selection',text:'x',url:'https://evil.test'}}])assert.throws(()=>prepareCompanionRequest(bad),e=>e.status===400);
 assert.equal(companionOrigin({headers:{origin:'https://evil.test','sec-fetch-site':'cross-site'}}),false);
 assert.equal(companionOrigin({headers:{origin:ext,'sec-fetch-site':'cross-site'}}),true);
 assert.equal(companionOrigin({headers:{}}),true);
});
test('job ownership, revocation, dedupe, and event bridge are isolated',async()=>{
 const jobs=new Map(),ev=[],calls=[],a=uuid(),b=uuid();let now=1000;
 const api=createBrowserCompanion({json:(_,status,data)=>({status,data}),body:async req=>req.input,clock:()=>now,getJob:id=>jobs.get(id),profile:async()=>({displayName:'Fixture',profile:{builtin:'pixelFox',size:76}}),ingestBrowserEvent:async v=>{ev.push(v);return {matched:v.scope==='scope123',accepted:v.scope==='scope123'}},enqueue:async(input,owner)=>{calls.push(input);const id=uuid(),j={id,state:'queued',companionId:owner,controller:new AbortController(),input};jobs.set(id,j);return j}});
 const call=(method,endpoint,input=null,principal={type:'companion',id:a},origin=ext)=>api.handle({method,headers:origin?{origin}:{},input},{setHeader(){}},new URL('/v1/browser-companion'+endpoint,'http://127.0.0.1'),principal);
 assert.equal((await call('GET','/status',null,{type:'owner'})).status,403);assert.equal((await call('GET','/status',null,{type:'device',id:a})).status,403);assert.equal((await call('GET','/status',null,{type:'companion',id:a},'https://evil.test')).status,403);
 assert.equal((await call('GET','/status')).data.profile.builtin,'pixelFox');
 const input={clientRequestId:uuid(),text:'test'},r=await call('POST','/send',input),id=r.data.job.id;assert.equal(r.status,202);assert.equal(calls.length,1);assert.equal((await call('POST','/send',input)).data.job.id,id);assert.equal(calls.length,1);
 await assert.rejects(call('POST','/send',{...input,text:'changed'}),e=>e.status===409);await assert.rejects(call('GET','/jobs/'+id,null,{type:'companion',id:b}),e=>e.status===404);
 await assert.rejects(call('POST','/send',{clientRequestId:uuid(),text:'second'}),e=>e.status===409);
 api.revoke(a);assert.equal(jobs.get(id).state,'cancelled');assert.equal(jobs.get(id).controller.signal.aborted,true);assert.equal(jobs.get(id).input,undefined);
 const event=await call('POST','/events',{eventId:uuid(),scope:'scope123',content:'Explicit data'});assert.deepEqual(event.data,{matched:true,accepted:true});assert.equal(ev.length,1);
 const off=await call('POST','/events',{eventId:uuid(),scope:'different',content:'Explicit data'});assert.deepEqual(off.data,{matched:false,accepted:false});
});
