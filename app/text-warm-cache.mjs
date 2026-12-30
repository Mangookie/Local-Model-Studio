import {execFile} from 'node:child_process';
import {promisify} from 'node:util';
import path from 'node:path';
import {modelResource} from './model-resource.mjs';

const exec=promisify(execFile);

// The process handle alone is not proof that the listener belongs to Studio:
// another service could win the port while our child is starting. Fail closed
// unless Windows confirms the exact owned PID on the expected IPv4 address.
export function listenerOwnedBy(lines,{host='127.0.0.1',port=11434,pid}={}) {
  if(!Number.isSafeInteger(pid)||pid<=0||host!=='127.0.0.1'||!Number.isSafeInteger(port))return false;
  const target=host+':'+port;
  const listeners=String(lines).split(/\r?\n/).map(x=>x.trim().split(/\s+/)).filter(x=>x.length===5&&x[0].toUpperCase()==='TCP'&&x[1]===target&&x[2]==='0.0.0.0:0');
  return listeners.length===1&&Number(listeners[0][4])===pid;
}
export async function verifyOwnedTextListener(base,pid,{platform=process.platform,run=exec,systemRoot=process.env.SystemRoot}={}) {
  if(platform!=='win32'||!systemRoot||!pid)return false;
  try{
    const url=new URL(base);
    if(url.protocol!=='http:'||url.hostname!=='127.0.0.1'||!url.port||url.pathname!=='/'||url.username||url.password||url.search||url.hash)return false;
    const {stdout}=await run(path.join(systemRoot,'System32','netstat.exe'),['-ano','-p','tcp'],{windowsHide:true,timeout:2500,maxBuffer:256*1024});
    return listenerOwnedBy(stdout,{host:url.hostname,port:Number(url.port),pid});
  }catch{return false}
}

// Only the actual dispatched CPU context/batch profile is cacheable. The
// configured model is never changed. Vision, agent, and media jobs do not use
// this cache, and unavailable/missing residency fields disable it.
export function textWarmProfile(model,options,{vision=false,endpoint='/api/chat'}={}) {
  const num_ctx=options?.num_ctx,num_batch=options?.num_batch,num_gpu=options?.num_gpu;
  if(vision||endpoint!=='/api/chat'||typeof model!=='string'||!Number.isSafeInteger(num_ctx)||num_ctx<1024||num_ctx>4096||!Number.isSafeInteger(num_batch)||num_batch<1||num_gpu!==0)return null;
  return {model,num_ctx,num_batch,num_gpu,key:JSON.stringify([model,num_ctx,num_batch,num_gpu])};
}

function residentFrom(rows,profile,now) {
  if(!Array.isArray(rows)||rows.length!==1)return null;
  const r=rows[0];if(!r||r.name!==profile.model||r.model!==undefined&&r.model!==profile.model||
    typeof r.digest!=='string'||!/^(?:sha256:)?[a-f0-9]{64}$/i.test(r.digest)||
    r.context_length!==profile.num_ctx||!Number.isFinite(r.size)||r.size<=0||r.size_vram!==0)return null;
  const expires=Date.parse(r.expires_at);
  if(!Number.isFinite(expires)||expires<=now)return null;
  return {digest:r.digest,expires};
}

export function createTextWarmCache({
  currentPid,ownedPid,inspect,release,free,
  ttlMs=45000,marginGiB=0.4,pollMs=1500,now=Date.now,
  setTimer=setTimeout,clearTimer=clearTimeout
}) {
  // Retention is intentionally subordinate to the same cold-start floor on
  // *actual* free RAM, with an added margin. Resident size is never credited
  // back to the host's available memory. On a constrained host the 7B runner
  // may have to unload after every turn; that is the safe outcome.
  if(!Number.isFinite(ttlMs)||ttlMs<1||ttlMs>60000||!Number.isFinite(marginGiB)||marginGiB<0.2||!Number.isFinite(pollMs)||pollMs<1)throw new Error('Invalid warm-cache limits');
  let serial=Promise.resolve(),active=null,pending=null,lease=null,timer=null,needsEnsure=false;
  const seq=action=>{const task=serial.then(action);serial=task.catch(()=>{});return task;};
  const margin=model=>{
    const f=free(),r=modelResource(model,f);
    return r.available&&r.requiredGiB!==null&&Number.isFinite(f)&&f>=r.requiredGiB+marginGiB;
  };
  function stopTimer(){if(timer!==null){clearTimer(timer);timer=null;}}
  async function evictCurrent(){
    stopTimer();const owner=(pending||lease)?.owner;
    if(owner&&currentPid()===owner){
      await release(owner);needsEnsure=true;
    }
    pending=null;lease=null;
  }
  async function verify(candidate,{digest,expiresAt}={}){
    if(!candidate||!margin(candidate.profile.model)||currentPid()!==candidate.owner||expiresAt!==undefined&&now()>=expiresAt)return null;
    try{
      if(await ownedPid()!==candidate.owner)return null;
      const r=residentFrom(await inspect(),candidate.profile,now());
      if(!r||digest&&r.digest!==digest||!margin(candidate.profile.model)||currentPid()!==candidate.owner)return null;
      return r;
    }catch{return null;}
  }
  async function verifyLease(){
    if(!lease)return false;
    const r=await verify(lease,lease);
    return !!r&&r.expires>=Math.min(lease.expiresAt,now()+1);
  }
  function schedule(retry=false){
    stopTimer();if(active||!lease)return;
    const delay=retry?pollMs:Math.max(1,Math.min(pollMs,lease.expiresAt-now()));
    timer=setTimer(()=>{
      timer=null;
      void seq(async()=>{
        if(active||!lease)return;
        if(now()>=lease.expiresAt||!margin(lease.profile.model)||currentPid()!==lease.owner)await evictCurrent();
        else schedule();
      }).catch(()=>{if(!active&&lease)schedule(true)});
    },delay);timer?.unref?.();
  }
  return {
    async beginJob({eligible=false,model}={}){
      return seq(async()=>{
        stopTimer();active={eligible:eligible===true,model};
        if(pending||lease&&(!active.eligible||model!==lease.profile.model||!await verifyLease()))await evictCurrent();
        // Queue admission calls ensure separately, after its normal RAM guard.
        needsEnsure=false;
        return !!lease;
      });
    },
    async beforeRequest({model,profile}={}){
      return seq(async()=>{
        if(lease){
          let candidate=null;
          try{candidate=typeof profile==='function'?profile():profile}catch{}
          if(!active?.eligible||active.model!==model||!candidate||candidate.key!==lease.profile.key||!await verifyLease())await evictCurrent();
        }
        const restart=needsEnsure;needsEnsure=false;return {restart,warm:!!lease};
      });
    },
    async armRequest(profile){
      return seq(async()=>{
        // Called only after the caller's ordinary generationLimits check and
        // engine startup. A non-owned service receives keep_alive:0.
        if(!active?.eligible||!profile||active.model!==profile.model||!margin(profile.model))return 0;
        if(lease&&profile.key!==lease.profile.key)throw new Error('Warm text profile changed before request');
        let owner;
        try{owner=await ownedPid()}catch{return 0;}
        if(!owner||currentPid()!==owner||!margin(profile.model))return 0;
        pending={owner,profile};
        return Math.max(1,Math.floor(ttlMs/1000));
      });
    },
    async afterRequest({success=false}={}){
      return seq(async()=>{
        if(!pending){
          // A prior warm lease may have expired naturally while an ordinary
          // non-retained request completed. Don't claim it is still resident.
          if(lease)await evictCurrent();
          return false;
        }
        const candidate=pending,previous=lease;
        const r=success?await verify(candidate,previous?{digest:previous.digest}:{}):null;
        if(!r){await evictCurrent();return false;}
        lease={...candidate,digest:r.digest,expiresAt:Math.min(now()+ttlMs,r.expires)};
        pending=null;return true;
      });
    },
    async finishJob({success=false}={}){
      return seq(async()=>{
        active=null;
        if(pending||lease&&(!success||!await verifyLease()))await evictCurrent();
        if(lease){schedule();return true;}
        return false;
      });
    },
    async evict(){return seq(async()=>{active=null;await evictCurrent();});},
    get retained(){return !!lease;},
  };
}