import fs from 'node:fs/promises';
import path from 'node:path';
import {spawn} from 'node:child_process';
import {setTimeout as wait} from 'node:timers/promises';

// The launcher defaults to CPU-only on legacy GPUs. Do not spend minutes
// probing CUDA/Vulkan drivers that the configured inference path cannot use.
export function textWorkerEnvironment(root, inherited = process.env) {
  const cpuOnly=inherited.LOCAL_AI_CPU_ONLY==='1';
  return {...inherited,OLLAMA_HOST:'127.0.0.1:11434',OLLAMA_MODELS:path.join(root,'local-ai','models','ollama'),OLLAMA_NO_CLOUD:'1',OLLAMA_MAX_LOADED_MODELS:'1',OLLAMA_NUM_PARALLEL:'1',OLLAMA_CONTEXT_LENGTH:'2048',OLLAMA_KEEP_ALIVE:'0',CUDA_VISIBLE_DEVICES:'-1',...(cpuOnly?{OLLAMA_LLM_LIBRARY:'cpu',OLLAMA_VULKAN:'false',GGML_VK_VISIBLE_DEVICES:'-1'}:{})};
}

export function createTextLifecycle({root,base='http://127.0.0.1:11434',launch=spawn,fetcher=fetch,timeoutMs=120000,pollMs=1000}) {
  let owned=null,starting=null;
  async function ready(signal){
    try{
      const response=await fetcher(base+'/api/tags',{signal:signal?AbortSignal.any([signal,AbortSignal.timeout(2000)]):AbortSignal.timeout(2000)});
      return response.ok&&Array.isArray((await response.json()).models);
    }catch{signal?.throwIfAborted();return false}
  }
  async function release(expectedPid){
    const child=owned;if(!child||expectedPid!==undefined&&child.pid!==expectedPid)return false;
    if(child.exitCode===null&&child.signalCode===null&&!child.failed){
      child.kill();await Promise.race([child.exited,wait(5000,undefined,{ref:false})]);
    }
    if(child.exitCode===null&&child.signalCode===null&&!child.failed)throw Error('Ollama worker did not stop');
    if(owned===child)owned=null;return true;
  }
  async function start(signal){
    signal?.throwIfAborted();if(await ready(signal))return;
    if(owned)await release();
    const executable=path.join(root,'local-ai','tools','ollama','ollama.exe');await fs.access(executable);
    await fs.mkdir(path.join(root,'logs'),{recursive:true});
    const stdout=await fs.open(path.join(root,'logs','ollama.log'),'a');let stderr;
    try{
      stderr=await fs.open(path.join(root,'logs','ollama.error.log'),'a');
      signal?.throwIfAborted();
      const child=launch(executable,['serve'],{cwd:root,windowsHide:true,stdio:['ignore',stdout.fd,stderr.fd],env:textWorkerEnvironment(root)});
      owned=child;child.exited=new Promise(resolve=>{child.once('exit',resolve);child.once('error',()=>{child.failed=true;resolve()})});
    }finally{await stdout.close();await stderr?.close()}
    const deadline=Date.now()+timeoutMs;
    // A CPU worker often binds within a few hundred milliseconds. Probe
    // early, then back off to the normal interval on slower machines.
    let interval=Math.min(75,pollMs);
    try{
      while(Date.now()<deadline){
        signal?.throwIfAborted();
        if(owned?.failed||owned?.exitCode!==null||owned?.signalCode!==null)throw Error('Ollama did not start');
        if(await ready(signal))return;
        await wait(Math.min(interval,Math.max(0,deadline-Date.now())),undefined,{signal});
        interval=Math.min(pollMs,interval*2);
      }
      throw Error('Ollama startup timed out');
    }catch(error){await release();throw error}
  }
  return {ensure(signal){if(!starting)starting=start(signal).finally(()=>{starting=null});return starting;},release,get pid(){return owned&&!owned.failed&&owned.exitCode===null&&owned.signalCode===null?owned.pid??null:null}};
}
