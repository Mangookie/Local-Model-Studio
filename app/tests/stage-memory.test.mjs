import test from 'node:test';
import assert from 'node:assert/strict';
import {createStageMemorySampler} from '../stage-memory.mjs';
function fixture({initial=5.4,owned=true,onWait,onUnload,onRecycle}={}){
 let free=initial,unloads=0,recycles=0,waits=0;
 const ctrl=new AbortController();
 const set=v=>{free=v};
 const sampler=createStageMemorySampler({free:()=>free,owned:()=>owned,signal:ctrl.signal,wait:async()=>{waits++;onWait?.(set,waits)},unload:async()=>{unloads++;onUnload?.(set)},recycle:async()=>{recycles++;onRecycle?.(set)}});
 return {sampler,set,ctrl,counts:()=>({unloads,recycles,waits})};
}
test('healthy initial and between-stage memory avoid engine calls',async()=>{
 const f=fixture();assert.equal(await f.sampler.sample(),5.4);f.sampler.mark(5.4,5.2);assert.equal(await f.sampler.sample(),5.4);assert.deepEqual(f.counts(),{unloads:0,recycles:0,waits:0});
});
test('observed 5.4 to 2.1 GiB stage loss recovers after keep_alive or explicit unload',async()=>{
 const f=fixture({onUnload:set=>set(5.35)});f.sampler.mark(5.4,5.2);f.set(2.1);assert.equal(await f.sampler.sample(),5.35);assert.deepEqual(f.counts(),{unloads:1,recycles:0,waits:2});
 const delayed=fixture({onWait:(set,n)=>{if(n===1)set(5.3)}});delayed.sampler.mark(5.4,5.2);delayed.set(2.1);assert.equal(await delayed.sampler.sample(),5.3);assert.equal(delayed.counts().unloads,0);
});
test('residual memory causes one cold recycle only for Studio-owned service',async()=>{
 const f=fixture({onRecycle:set=>set(5.3)});f.sampler.mark(5.4,5.2);f.set(2.1);assert.equal(await f.sampler.sample(),5.3);assert.equal(f.counts().unloads,1);assert.equal(f.counts().recycles,1);
 f.set(2.1);assert.equal(await f.sampler.sample(),2.1);assert.equal(f.counts().recycles,1);
 const external=fixture({owned:false});external.sampler.mark(5.4,5.2);external.set(2.1);assert.equal(await external.sampler.sample(),2.1);assert.equal(external.counts().recycles,0);assert.equal(external.counts().waits,6);
});
test('cancellation stops recovery before any unload or recycle',async()=>{
 const f=fixture();f.sampler.mark(5.4,5.2);f.set(2.1);f.ctrl.abort();await assert.rejects(f.sampler.sample(),{name:'AbortError'});assert.deepEqual(f.counts(),{unloads:0,recycles:0,waits:0});
});
