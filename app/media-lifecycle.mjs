import fs from 'node:fs/promises';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { setTimeout as wait } from 'node:timers/promises';

// A private, fixed-path worker, never started by status polling.
// On cold Windows starts PyTorch alone can take 90+ seconds. Allow a
// bounded five-minute startup; cancellation still interrupts each poll.
export function createMediaLifecycle({root,base='http://127.0.0.1:8188',launch=spawn,fetcher=fetch,timeoutMs=300000,pollMs=1000}) {
  let owned=null, starting=null;
  async function ready(signal) {
    try {
      const r=await fetcher(base+'/system_stats',{signal:signal?AbortSignal.any([signal,AbortSignal.timeout(2000)]):AbortSignal.timeout(2000)});
      return r.ok && Boolean((await r.json()).system);
    } catch {signal?.throwIfAborted();return false}
  }
  async function release() {
    const child=owned;
    if(!child)return false;
    if(child.exitCode===null&&child.signalCode===null&&!child.failed){
      child.kill();
      await Promise.race([child.exited,wait(5000,undefined,{ref:false})]);
    }
    if(child.exitCode===null&&child.signalCode===null&&!child.failed)throw new Error('Media worker did not stop');
    if(owned===child)owned=null;
    return true;
  }
  async function startupError(offset){
    // Return a safe, specific message, not raw diagnostic data or local paths.
    let fd;
    try{
      fd=await fs.open(path.join(root,'logs','comfyui.error.log'),'r');
      const info=await fd.stat(),length=Math.min(Math.max(0,info.size-offset),24*1024),buf=Buffer.alloc(length);
      await fd.read(buf,0,length,info.size-length);
      if(/WinError\s*4551|ERROR_SYSTEM_INTEGRITY_POLICY_VIOLATION/i.test(buf.toString('utf8')))
        return new Error('Windows заблокировала библиотеку медиадвижка политикой целостности (4551). Защита не изменена; для работы требуется доверенная совместимая сборка.');
    }catch{}finally{await fd?.close().catch(()=>{})}
    return new Error('ComfyUI не запустился. Проверьте журнал медиадвижка.');
  }
  async function start(signal) {
    signal?.throwIfAborted();
    if(await ready(signal))return;
    if(owned)await release();
    const cwd=path.join(root,'local-ai','tools','ComfyUI_windows_portable');
    const executable=path.join(cwd,'python_embeded','python.exe');
    await fs.access(executable);
    await fs.mkdir(path.join(root,'logs'),{recursive:true});
    const stdout=await fs.open(path.join(root,'logs','comfyui.log'),'a');
    let stderr,stderrStart=0;
    try {
      stderr=await fs.open(path.join(root,'logs','comfyui.error.log'),'a');stderrStart=(await stderr.stat()).size;
      signal?.throwIfAborted();
      const child=launch(executable,['-s','..\\..\\..\\app\\comfy_bootstrap.py','--listen','127.0.0.1','--port','8188','--lowvram','--disable-pinned-memory','--disable-async-offload','--disable-auto-launch','--preview-method','none','--disable-all-custom-nodes','--whitelist-custom-nodes','ComfyUI-AnimateDiff-Evolved','--disable-partner-nodes'],{cwd,windowsHide:true,stdio:['ignore',stdout.fd,stderr.fd],env:{...process.env,OPENBLAS_NUM_THREADS:'2',OMP_NUM_THREADS:'4'}});
      owned=child;
      child.exited=new Promise(resolve=>{
        child.once('exit',resolve);
        child.once('error',()=>{child.failed=true;resolve()});
      });
    } finally {await stdout.close();await stderr?.close();}
    const deadline=Date.now()+timeoutMs;
    try {
      while(Date.now()<deadline){
        signal?.throwIfAborted();
        if(owned?.failed||owned?.exitCode!==null||owned?.signalCode!==null)throw await startupError(stderrStart);
        if(await ready(signal))return;
        await wait(pollMs,undefined,{signal});
      }
      throw new Error('ComfyUI: холодный запуск занял более пяти минут. Движок остановлен; повторите запрос после освобождения ресурсов.');
    }catch(error){await release();throw error}
  }
  return {ensure(signal){if(!starting)starting=start(signal).finally(()=>{starting=null});return starting;},release,get pid(){return owned?.pid??null}};
}