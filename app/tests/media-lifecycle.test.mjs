import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import {EventEmitter} from 'node:events';
import {createMediaLifecycle} from '../media-lifecycle.mjs';
async function fixture(t){
 const temp=await fs.realpath(os.tmpdir()),root=await fs.mkdtemp(path.join(temp,'studio-media-lifecycle-'));
 assert.equal(path.dirname(root),temp);
 const cwd=path.join(root,'local-ai','tools','ComfyUI_windows_portable'),python=path.join(cwd,'python_embeded');await fs.mkdir(python,{recursive:true});await fs.writeFile(path.join(python,'python.exe'),'synthetic placeholder');
 t.after(async()=>{for(const f of [path.join(root,'logs','comfyui.log'),path.join(root,'logs','comfyui.error.log'),path.join(python,'python.exe')])await fs.unlink(f).catch(e=>{if(e.code!=='ENOENT')throw e});for(const d of [path.join(root,'logs'),python,cwd,path.join(root,'local-ai','tools'),path.join(root,'local-ai'),root])await fs.rmdir(d).catch(e=>{if(e.code!=='ENOENT')throw e})});
 let children=[];const launch=()=>{const child=new EventEmitter();child.exitCode=null;child.signalCode=null;child.pid=999+children.length;child.kill=()=>{child.signalCode='SIGTERM';child.emit('exit',null,'SIGTERM');return true};children.push(child);return child};
 return {root,launch,children};
}
test('cold media startup polls until worker is ready, coalesces concurrent ensures, then releases only own worker',async t=>{
 const f=await fixture(t);let checks=0;
 const life=createMediaLifecycle({...f,timeoutMs:1000,pollMs:5,fetcher:async()=>({ok:++checks>=6,json:async()=>({system:{}})})});
 await Promise.all([life.ensure(),life.ensure()]);assert.equal(f.children.length,1);assert.equal(life.pid,f.children[0].pid);assert.ok(checks>=6);assert.equal(await life.release(),true);assert.equal(life.pid,null);assert.equal(f.children[0].signalCode,'SIGTERM');
});
test('failed startup is bounded, releases spawned worker and does not leave a stale start promise',async t=>{
 const f=await fixture(t);let ready=false;const life=createMediaLifecycle({...f,timeoutMs:40,pollMs:5,fetcher:async()=>({ok:ready,json:async()=>({system:{}})})});
 await assert.rejects(life.ensure(),/холодный запуск/);assert.equal(life.pid,null);assert.equal(f.children[0].signalCode,'SIGTERM');
 ready=true;await life.ensure();assert.equal(f.children.length,1);assert.equal(life.pid,null);
});
test('cancelled media startup aborts immediately and stops only the owned child',async t=>{
 const f=await fixture(t);const controller=new AbortController();let n=0;
 const life=createMediaLifecycle({...f,timeoutMs:1000,pollMs:8,fetcher:async()=>{if(++n===3)setTimeout(()=>controller.abort(),0);return {ok:false}}});
 await assert.rejects(life.ensure(controller.signal),e=>e.name==='AbortError');assert.equal(life.pid,null);assert.equal(f.children.length,1);assert.equal(f.children[0].signalCode,'SIGTERM');
});
test('Windows integrity block gets a safe specific message without raw file paths',async t=>{
 const f=await fixture(t);let checks=0;
 const life=createMediaLifecycle({...f,timeoutMs:1000,pollMs:5,fetcher:async()=>{
   if(++checks===2){await fs.writeFile(path.join(f.root,'logs','comfyui.error.log'),'OSError: [WinError 4551] Error loading a synthetic local file');const child=f.children[0];child.exitCode=1;child.emit('exit',1,null)}
   return {ok:false};
 }});
 await assert.rejects(life.ensure(),e=>e.message.includes('4551')&&!e.message.includes('synthetic local file'));
 assert.equal(life.pid,null);
});
