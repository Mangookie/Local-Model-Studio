import test from 'node:test';
import assert from 'node:assert/strict';
import {createTextWarmCache,textWarmProfile,listenerOwnedBy,verifyOwnedTextListener} from '../text-warm-cache.mjs';
import {assertModelResources} from '../model-resource.mjs';

const small='qwen2.5-coder:1.5b',heavy='qwen2.5-coder:7b';
const profile=(model=small,ctx=2048)=>textWarmProfile(model,{num_ctx:ctx,num_batch:256,num_gpu:0});
function fixture(){
  let owner=100,owned=true,free=9.5,resident=null,clock=100000,nextTimer=1,timers=new Map(),loads=0,releases=0,starts=0;
  let inspectRows=null;
  const cache=createTextWarmCache({
    currentPid:()=>owner,
    ownedPid:async()=>owned?owner:null,
    inspect:async()=>inspectRows??(resident?[resident]:[]),
    release:async pid=>{assert.equal(owner,pid);releases++;owner=null;resident=null;free=9.5;},
    free:()=>free,now:()=>clock,ttlMs:30000,pollMs:1500,
    setTimer(fn,delay){const id=nextTimer++;timers.set(id,{fn,at:clock+delay});return id;},
    clearTimer(id){timers.delete(id)}
  });
  async function advance(ms){clock+=ms;for(const [id,t] of [...timers])if(t.at<=clock){timers.delete(id);t.fn();}await new Promise(setImmediate);}
  function ensure(){if(!owner){owner=100+ ++starts;owned=true;}}
  async function request(p=profile(),{postFree=6,success=true}={}){
    const pre=await cache.beforeRequest({model:p.model,profile:p});
    if(pre.restart)ensure();
    assertModelResources(p.model,free);
    const keepAlive=await cache.armRequest(p);
    if(!resident||resident.name!==p.model||resident.context_length!==p.num_ctx)loads++;
    resident=keepAlive?{name:p.model,model:p.model,digest:'a'.repeat(64),size:2e9,size_vram:0,context_length:p.num_ctx,expires_at:new Date(clock+keepAlive*1000).toISOString()}:null;
    free=postFree;
    const retained=await cache.afterRequest({success});
    return {keepAlive,retained,pre};
  }
  async function run(p=profile(),opts){
    await cache.beginJob({eligible:true,model:p.model});ensure();
    const result=await request(p,opts);
    const finished=await cache.finishJob({success:opts?.success!==false});
    return {...result,finished};
  }
  return {cache,run,request,ensure,advance,setFree:v=>free=v,setOwner:(pid,isOwned)=>{owner=pid;owned=isOwned},setInspect:v=>inspectRows=v,
    get loads(){return loads},get releases(){return releases},get starts(){return starts},get timerCount(){return timers.size}};
}
test('same installed light CPU model and exact context keeps one verified runner, avoiding a cold reload',async()=>{
  const f=fixture(),first=await f.run();
  assert.equal(first.keepAlive,30);assert.equal(first.finished,true);assert.equal(f.loads,1);assert.equal(f.releases,0);assert.equal(f.timerCount,1);
  await f.advance(4000);
  const second=await f.run();
  assert.equal(second.pre.warm,true);assert.equal(second.finished,true);assert.equal(f.loads,1);assert.equal(f.releases,0);assert.equal(f.starts,0);
  await f.cache.evict();assert.equal(f.releases,1);assert.equal(f.timerCount,0);
});
test('real 7B memory pressure cannot be disguised as free RAM: no retained runner and next request cold',async()=>{
  const f=fixture();assert.throws(()=>assertModelResources(heavy,4.77),e=>e.code==='LOCAL_MODEL_MEMORY');
  const first=await f.run(profile(heavy),{postFree:4.77});
  assert.equal(first.retained,false);assert.equal(first.finished,false);assert.equal(f.releases,1);
  const second=await f.run(profile(heavy),{postFree:4.77});
  assert.equal(second.pre.warm,false);assert.equal(f.loads,2);assert.equal(f.releases,2);assert.equal(f.starts,1);
});
test('model change, context change, non-chat jobs and local pull evict a prior lease',async()=>{
  const f=fixture();await f.run();
  await f.cache.beginJob({eligible:true,model:heavy});assert.equal(f.releases,1);f.ensure();
  await f.request(profile(heavy),{postFree:7.0});await f.cache.finishJob({success:true});
  await f.cache.beginJob({eligible:true,model:heavy});
  const result=await f.request(profile(heavy,4096),{postFree:7.0});
  assert.equal(result.pre.restart,true);assert.equal(result.pre.warm,false);assert.equal(f.releases,2);await f.cache.finishJob({success:true});
  await f.cache.beginJob({eligible:false,model:heavy});assert.equal(f.releases,3);assert.equal(f.cache.retained,false);
  await f.cache.finishJob({success:true});
  await f.run();await f.cache.evict();assert.equal(f.releases,4);
});
test('TTL and real memory pressure evict only while idle',async()=>{
  const f=fixture();await f.run();await f.advance(31000);assert.equal(f.releases,1);assert.equal(f.cache.retained,false);
  await f.run();f.setFree(2.4);await f.advance(1600);assert.equal(f.releases,2);
  await f.run();await f.cache.beginJob({eligible:true,model:small});f.setFree(2.4);await f.advance(2000);assert.equal(f.releases,2);
  const next=await f.request();assert.equal(next.pre.restart,true);assert.equal(f.releases,3);await f.cache.finishJob({success:false});assert.equal(f.releases,4);
});
test('cancelled or failed generation and incomplete terminal job clear the cache',async()=>{
  const f=fixture();const bad=await f.run(profile(),{success:false});
  assert.equal(bad.finished,false);assert.equal(f.releases,1);
  await f.cache.beginJob({eligible:true,model:small});f.ensure();assert.equal((await f.request()).retained,true);
  assert.equal(await f.cache.finishJob({success:false}),false);assert.equal(f.releases,2);
});
test('unknown ownership never requests keepalive and replacement process is never released',async()=>{
  const f=fixture();f.setOwner(999,false);
  assert.equal((await f.run()).keepAlive,0);assert.equal(f.releases,0);
  f.setOwner(100,true);await f.run();
  f.setOwner(999,false);
  assert.equal(await f.cache.beginJob({eligible:true,model:small}),false);assert.equal(f.releases,0);
  assert.equal((await f.request()).keepAlive,0);await f.cache.finishJob({success:true});assert.equal(f.releases,0);
});
test('incomplete or multiple residency records disable retention without estimating resident RAM',async()=>{
  for(const rows of [[],[{name:small,size:9e9,size_vram:0}],[{name:small},{name:heavy}]]){
    const f=fixture();f.setInspect(rows);assert.equal((await f.run()).finished,false);assert.equal(f.releases,1);
  }
  assert.equal(textWarmProfile(small,{num_ctx:2048,num_batch:256,num_gpu:1}),null);
  assert.equal(textWarmProfile(small,{num_ctx:2048,num_batch:256,num_gpu:0},{vision:true}),null);
  assert.equal(textWarmProfile(small,{num_ctx:2048,num_batch:256,num_gpu:0},{endpoint:'/api/embed'}),null);
});
test('listener ownership must identify one exact IPv4 socket and PID',async()=>{
  const line='  TCP    127.0.0.1:11434   0.0.0.0:0   LISTENING   1234\r\n';
  assert.equal(listenerOwnedBy(line,{pid:1234}),true);
  assert.equal(listenerOwnedBy(line,{pid:4321}),false);
  assert.equal(listenerOwnedBy(line+line,{pid:1234}),false);
  assert.equal(listenerOwnedBy(line.replace('127.0.0.1','0.0.0.0'),{pid:1234}),false);
  let called=0;
  const run=async(exe,args)=>{called++;assert.match(exe,/netstat\.exe$/i);assert.deepEqual(args,['-ano','-p','tcp']);return {stdout:line};};
  assert.equal(await verifyOwnedTextListener('http://127.0.0.1:11434',1234,{platform:'win32',systemRoot:'C:/Windows',run}),true);
  assert.equal(await verifyOwnedTextListener('http://example.test:11434',1234,{platform:'win32',systemRoot:'C:/Windows',run}),false);
  assert.equal(await verifyOwnedTextListener('http://127.0.0.1:11434',1234,{platform:'win32',systemRoot:'C:/Windows',run:async()=>{throw Error('access unavailable')}}),false);
  assert.equal(called,1);
});