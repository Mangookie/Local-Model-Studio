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
 const cwd=path.join(root,'local-ai','tools','ComfyUI_windows_portable'),python=path.join(cwd,'python_embeded'),lib=path.join(python,'Lib'),packages=path.join(lib,'site-packages'),torch=path.join(packages,'torch'),dllDir=path.join(torch,'lib'),dll=path.join(dllDir,'shm.dll'),init=path.join(torch,'__init__.py');await fs.mkdir(dllDir,{recursive:true});await fs.writeFile(path.join(python,'python.exe'),'synthetic placeholder');await fs.writeFile(dll,'synthetic placeholder');await fs.writeFile(init,'synthetic placeholder');
 t.after(async()=>{for(const f of [path.join(root,'logs','comfyui.log'),path.join(root,'logs','comfyui.error.log'),path.join(root,'logs','torch-policy-denial.json'),path.join(python,'python.exe'),dll,init])await fs.unlink(f).catch(e=>{if(e.code!=='ENOENT')throw e});for(const d of [path.join(root,'logs'),dllDir,torch,packages,lib,python,cwd,path.join(root,'local-ai','tools'),path.join(root,'local-ai'),root])await fs.rmdir(d).catch(e=>{if(e.code!=='ENOENT')throw e})});
 let children=[];const launch=()=>{const child=new EventEmitter();child.exitCode=null;child.signalCode=null;child.pid=999+children.length;child.kill=()=>{child.signalCode='SIGTERM';child.emit('exit',null,'SIGTERM');return true};children.push(child);return child};
 return {root,launch,children,dll};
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

test('fresh exact shared Torch policy denial prevents repeated worker launch and preflight, but runtime changes or healthy external service permit retry',async t=>{
 const f=await fixture(t);let ready=false;
 await fs.mkdir(path.join(f.root,'logs'),{recursive:true});await new Promise(r=>setTimeout(r,25));
 const denial='Traceback (most recent call last):\nOSError: [WinError 4551] Error loading "'+f.dll+'" or one of its dependencies.';
 const log=path.join(f.root,'logs','comfyui.error.log');await fs.writeFile(log,denial);
 let clock=Date.now()+50;
 const life=createMediaLifecycle({...f,now:()=>clock,policyTtlMs:1000,timeoutMs:40,pollMs:5,fetcher:async()=>({ok:ready,json:async()=>({system:{}})})});
 assert.equal(await life.recentTorchPolicyBlock(),true);
 await assert.rejects(life.assertAvailable(),/4551/);await assert.rejects(life.ensure(),/4551/);assert.equal(f.children.length,0);
 ready=true;await life.assertAvailable();await life.ensure();assert.equal(f.children.length,0);
 ready=false;await new Promise(r=>setTimeout(r,25));await fs.writeFile(f.dll,'changed runtime');
 clock=Date.now()+50;assert.equal(await life.recentTorchPolicyBlock(),false);await life.assertAvailable();
 await assert.rejects(life.ensure(),/холодный запуск/);assert.equal(f.children.length,1);
});
test('policy receipt is bounded in time and unrelated or superseded errors must not block worker',async t=>{
 const f=await fixture(t);const log=path.join(f.root,'logs','comfyui.error.log');
 await fs.mkdir(path.dirname(log),{recursive:true});await new Promise(r=>setTimeout(r,25));await fs.writeFile(log,'Traceback (most recent call last):\nOSError: [WinError 4551] Error loading "'+f.dll+'"');
 let clock=Date.now()+50;
 const life=createMediaLifecycle({...f,now:()=>clock,policyTtlMs:200,fetcher:async()=>({ok:false})});
 assert.equal(await life.recentTorchPolicyBlock(),true);
 await fs.appendFile(log,'\nTraceback (most recent call last):\nRuntimeError: unrelated non-policy error');clock=Date.now()+50;assert.equal(await life.recentTorchPolicyBlock(),false);
 await life.noteTorchPolicyBlock('WinError 4551 Error loading unrelated.dll');assert.equal(await life.recentTorchPolicyBlock(),false);
 await life.noteTorchPolicyBlock('WinError 4551 Error loading '+f.dll);assert.equal(await life.recentTorchPolicyBlock(),true);clock+=201;assert.equal(await life.recentTorchPolicyBlock(),false);
});

test('unchanged denial survives the exact real-world 1h37m wait and a restart, without leaking stderr',async t=>{
 const f=await fixture(t),log=path.join(f.root,'logs','comfyui.error.log'),receipt=path.join(f.root,'logs','torch-policy-denial.json');
 await fs.mkdir(path.dirname(log),{recursive:true});await new Promise(r=>setTimeout(r,25));await fs.writeFile(log,'Traceback (most recent call last):\nOSError: [WinError 4551] Error loading "'+f.dll+'"');
 let clock=Date.now()+50+97*60*1000;
 const options={...f,now:()=>clock,fetcher:async()=>({ok:false})};
 const life=createMediaLifecycle(options);
 assert.equal(await life.recentTorchPolicyBlock(),true);await assert.rejects(life.ensure(),/4551/);assert.equal(f.children.length,0);
 await life.noteTorchPolicyBlock('Traceback (most recent call last):\nOSError: [WinError 4551] Error loading "'+f.dll+'" synthetic private input');
 const stored=JSON.parse(await fs.readFile(receipt,'utf8'));assert.equal(stored.version,1);assert.equal(JSON.stringify(stored).includes('synthetic private input'),false);assert.equal(JSON.stringify(stored).includes('shm.dll'),false);
 clock+=2*60*60*1000;
 const restarted=createMediaLifecycle(options);assert.equal(await restarted.recentTorchPolicyBlock(),true);
 assert.equal(f.children.length,0);
 await fs.appendFile(log,'\nTraceback (most recent call last):\nRuntimeError: newer unrelated failure');
 assert.equal(await createMediaLifecycle(options).recentTorchPolicyBlock(),false);
 await life.noteTorchPolicyBlock('WinError 4551 Error loading '+f.dll);
 clock+=24*60*60*1000+1;
 assert.equal(await createMediaLifecycle(options).recentTorchPolicyBlock(),false);
});
test('a speech-only denial is retained across restart without a Comfy log, and runtime modification invalidates it',async t=>{
 const f=await fixture(t);let clock=Date.now()+50;
 const options={...f,now:()=>clock,fetcher:async()=>({ok:false})};
 const life=createMediaLifecycle(options);await life.noteTorchPolicyBlock('WinError 4551 Error loading '+f.dll);
 clock+=3600000;
 assert.equal(await createMediaLifecycle(options).recentTorchPolicyBlock(),true);
 await fs.writeFile(f.dll,'new binary');
 assert.equal(await createMediaLifecycle(options).recentTorchPolicyBlock(),false);
});
