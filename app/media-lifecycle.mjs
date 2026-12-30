import fs from 'node:fs/promises';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import { setTimeout as wait } from 'node:timers/promises';

// A private, fixed-path worker, never started by status polling.
// On cold Windows starts PyTorch alone can take 90+ seconds. Allow a
// bounded five-minute startup; cancellation still interrupts each poll.
export function createMediaLifecycle({root,base='http://127.0.0.1:8188',launch=spawn,fetcher=fetch,timeoutMs=300000,pollMs=1000,policyTtlMs=24*60*60*1000,now=Date.now}) {
  let owned=null, starting=null,policyReceipt=null;
  const pythonRoot=path.join(root,'local-ai','tools','ComfyUI_windows_portable','python_embeded');
  const torchRoot=path.join(pythonRoot,'Lib','site-packages','torch'),torchLib=path.join(torchRoot,'lib');
  const blockedDll=path.join(torchLib,'shm.dll'),errorLog=path.join(root,'logs','comfyui.error.log'),receiptFile=path.join(root,'logs','torch-policy-denial.json');
  const integrityError=()=>new Error('Windows заблокировала библиотеку медиадвижка политикой целостности (4551). Защита не изменена; для работы требуется доверенная совместимая сборка.');
  const samePath=(a,b)=>path.resolve(a).toLowerCase()===path.resolve(b).toLowerCase();
  async function runtimeReceipt(){
    try{
      const names=[pythonRoot,path.join(pythonRoot,'python.exe'),torchRoot,torchLib,path.join(torchRoot,'__init__.py'),blockedDll];
      const stats=await Promise.all(names.map(async name=>{const s=await fs.lstat(name);if(s.isSymbolicLink()||!samePath(await fs.realpath(name),name))throw Error('Invalid runtime path');return s}));
      if(!stats[0].isDirectory()||!stats[1].isFile()||!stats[2].isDirectory()||!stats[3].isDirectory()||!stats[4].isFile()||!stats[5].isFile())return null;
      return {signature:stats.map(s=>[s.dev,s.ino,s.size,s.mtimeMs,s.ctimeMs].join(':')).join('|'),newest:Math.max(...stats.map(s=>Math.max(s.mtimeMs,s.ctimeMs)))};
    }catch{return null}
  }
  function exactPolicyBlock(stderr){
    const text=String(stderr||''),last=text.slice(text.lastIndexOf('Traceback (most recent call last):')<0?0:text.lastIndexOf('Traceback (most recent call last):'));
    return last.split(/\r?\n/).some(line=>/(?:WinError\s*4551|ERROR_SYSTEM_INTEGRITY_POLICY_VIOLATION)/i.test(line)&&line.toLowerCase().includes(blockedDll.toLowerCase()));
  }
  const logKey=s=>s?[s.dev,s.ino,s.size,s.mtimeMs,s.ctimeMs].join(':'):null;
  // The rejection is an availability hint, never a permission grant. Persist
  // only bounded runtime identity and timestamps (no paths, input, or stderr).
  // A full day avoids repeated multi-minute stalls on an unchanged, denied
  // Windows build even when the user or Studio restarts between requests.
  const validReceipt=(receipt,runtime,current,s)=>Boolean(receipt&&receipt.signature===runtime.signature&&
    Number.isFinite(receipt.at)&&current>=receipt.at&&current-receipt.at<=policyTtlMs&&
    runtime.newest<=receipt.at&&receipt.logKey===logKey(s));
  async function readPolicyReceipt(){
    let fd;
    try{
      const s=await fs.lstat(receiptFile);
      if(!s.isFile()||s.isSymbolicLink()||s.nlink!==1||s.size>4096||!samePath(await fs.realpath(receiptFile),receiptFile))return null;
      fd=await fs.open(receiptFile,'r');const actual=await fd.stat();
      if(actual.dev!==s.dev||actual.ino!==s.ino||actual.size!==s.size||actual.mtimeMs!==s.mtimeMs)return null;
      const buf=Buffer.alloc(s.size);if((await fd.read(buf,0,buf.length,0)).bytesRead!==buf.length)return null;
      const value=JSON.parse(buf.toString('utf8'));
      return value?.version===1&&typeof value.signature==='string'&&value.signature.length<=2048&&
        (value.logKey===null||typeof value.logKey==='string'&&value.logKey.length<=512)?value:null;
    }catch{return null}finally{await fd?.close().catch(()=>{})}
  }
  async function persistPolicyReceipt(receipt){
    const dir=path.dirname(receiptFile),temporary=path.join(dir,'torch-policy-denial-'+randomUUID()+'.tmp');
    let ownsTemp=false;
    try{
      await fs.mkdir(dir,{recursive:true});
      const parent=await fs.lstat(dir);
      if(!parent.isDirectory()||parent.isSymbolicLink()||!samePath(await fs.realpath(dir),dir))return;
      const previous=await fs.lstat(receiptFile).catch(e=>{if(e.code==='ENOENT')return null;throw e});
      if(previous&&(!previous.isFile()||previous.isSymbolicLink()||previous.nlink!==1||!samePath(await fs.realpath(receiptFile),receiptFile)))return;
      await fs.writeFile(temporary,JSON.stringify({version:1,...receipt}),{flag:'wx',mode:0o600});ownsTemp=true;
      await fs.rename(temporary,receiptFile);ownsTemp=false;
    }catch{}finally{if(ownsTemp)await fs.unlink(temporary).catch(()=>{})}
  }
  async function noteTorchPolicyBlock(stderr){
    if(!exactPolicyBlock(stderr))return;
    const runtime=await runtimeReceipt(),s=await fs.lstat(errorLog).catch(()=>null);
    if(runtime){policyReceipt={signature:runtime.signature,at:now(),logKey:logKey(s)};await persistPolicyReceipt(policyReceipt)}
  }
  // Reuse only fresh, exact-runtime Windows denial evidence. Runtime updates
  // immediately invalidate it; unrelated startup failures never count.
  async function recentTorchPolicyBlock(){
    const runtime=await runtimeReceipt();if(!runtime)return false;
    const current=now(),s=await fs.lstat(errorLog).catch(()=>null);
    if(validReceipt(policyReceipt,runtime,current,s))return true;
    policyReceipt=null;
    const stored=await readPolicyReceipt();
    if(validReceipt(stored,runtime,current,s)){policyReceipt=stored;return true}
    let fd;
    try{
      if(!s)return false;
      if(!s.isFile()||s.isSymbolicLink()||s.nlink!==1||!samePath(await fs.realpath(errorLog),errorLog)||current<s.mtimeMs||current-s.mtimeMs>policyTtlMs||runtime.newest>s.mtimeMs)return false;
      fd=await fs.open(errorLog,'r');const actual=await fd.stat();if(actual.ino!==s.ino||actual.dev!==s.dev||actual.size!==s.size||actual.mtimeMs!==s.mtimeMs)return false;
      const length=Math.min(s.size,24*1024),buf=Buffer.alloc(length);const read=await fd.read(buf,0,length,s.size-length);if(read.bytesRead!==length||!exactPolicyBlock(buf.toString('utf8')))return false;
      policyReceipt={signature:runtime.signature,at:s.mtimeMs,logKey:logKey(s)};return true;
    } catch{return false}finally{await fd?.close().catch(()=>{})}
  }
  async function assertAvailable(signal){
    signal?.throwIfAborted();if(await recentTorchPolicyBlock()&&!await ready(signal))throw integrityError();signal?.throwIfAborted();
  }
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
      if(/WinError\s*4551|ERROR_SYSTEM_INTEGRITY_POLICY_VIOLATION/i.test(buf.toString('utf8'))){await noteTorchPolicyBlock(buf.toString('utf8'));return integrityError()}
    }catch{}finally{await fd?.close().catch(()=>{})}
    return new Error('ComfyUI не запустился. Проверьте журнал медиадвижка.');
  }
  async function start(signal) {
    signal?.throwIfAborted();
    if(await ready(signal))return;
    if(await recentTorchPolicyBlock())throw integrityError();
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
  return {ensure(signal){if(!starting)starting=start(signal).finally(()=>{starting=null});return starting;},release,assertAvailable,recentTorchPolicyBlock,noteTorchPolicyBlock,get pid(){return owned?.pid??null}};
}