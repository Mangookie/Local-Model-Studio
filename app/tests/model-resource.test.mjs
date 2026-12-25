import test from 'node:test';
import assert from 'node:assert/strict';
import {modelResource,assertModelResources,generationLimits,classifyEngineError} from '../model-resource.mjs';
test('observed low-RAM failures do not start massive CPU models',()=>{
 for(const id of ['qwen3.5:9b','gpt-oss:20b','qwen4:35b-a3b','gemma4:12b-it-q4_K_M'])assert.equal(modelResource(id,5.5).available,false);
 assert.equal(modelResource('qwen3.5:0.8b',5.5).available,true);
 assert.equal(modelResource('qwen3.5:4b',5.5,{vision:true}).available,false);
 assert.equal(modelResource('qwen3.5:4b',6,{vision:true}).available,true);
 assert.throws(()=>assertModelResources('qwen3.5:9b',5.5),{status:503,code:'LOCAL_MODEL_MEMORY'});
});
test('limits retain selected model but lower memory pressure and never silently substitute',()=>{
 const r=generationLimits('qwen3.5:0.8b',3.3,{vision:true,resolution:99999,requestedTokens:1000});
 assert.equal(r.num_ctx,4096);assert.equal(r.num_batch,128);assert.equal(r.num_predict,1000);
 const heavy=generationLimits('qwen3.5:9b',10,{resolution:4096,requestedTokens:1024});
 assert.equal(heavy.num_ctx,2048);assert.equal(heavy.num_predict,1024);assert.equal(heavy.num_batch,256);
 assert.throws(()=>generationLimits('qwen4:35b-a3b',10),{status:503});
});
test('error categorization never leaks raw command, token, or path',()=>{
 const oom=classifyEngineError(Error('Local engine failed to allocate CPU_REPACK buffer D:\\private\\secret.txt bearer secret'),{id:'gpt-oss:20b',freeGiB:5.5});
 assert.equal(oom.status,503);assert.match(oom.message,/память/);assert.doesNotMatch(oom.message,/secret|private|bearer/);
 const timeout=classifyEngineError(Object.assign(Error('request secret'),{name:'TimeoutError'}));assert.equal(timeout.status,504);assert.doesNotMatch(timeout.message,/secret/);
 const generic=classifyEngineError(Error('Локальный движок: HTTP 500 {"error":"private text"}'),{id:'qwen3.5:9b'});assert.equal(generic.status,503);assert.doesNotMatch(generic.message,/private text/);
});
