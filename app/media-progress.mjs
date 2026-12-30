// Optional local ComfyUI progress telemetry. A lost WebSocket never interrupts
// generation or invents an estimated percentage. Only the authenticated job
// snapshot exposes normalized counts; provider messages and preview data stay local.
const safeId=value=>typeof value==='string'&&value.length<=128&&/^[a-zA-Z0-9._:-]+$/.test(value);
const positive=value=>Number.isSafeInteger(value)&&value>0&&value<=100000;
const bounded=(value,max)=>Number.isSafeInteger(value)&&value>=0&&value<=max;
export function normalizeMediaProgress(value){
 if(!value||typeof value!=='object'||!['image','video'].includes(value.kind)||!['sampling','frames'].includes(value.scope)||!positive(value.total)||!bounded(value.completed,value.total))return null;
 const result={kind:value.kind,scope:value.scope,completed:value.completed,total:value.total,percent:Math.floor(100*value.completed/value.total)};
 if(value.scope==='sampling'&&positive(value.batchCount)&&positive(value.batchIndex)&&value.batchIndex<=value.batchCount){result.batchIndex=value.batchIndex;result.batchCount=value.batchCount;}
 return result;
}
export function readComfyProgress(message,{promptId,nodeIds}={}){
 if(typeof message!=='string'||message.length>16384||!safeId(promptId)||!Array.isArray(nodeIds)||!nodeIds.length)return null;
 try{
  const event=JSON.parse(message),data=event?.type==='progress'?event.data:null;
  if(!data||data.prompt_id!==promptId||!nodeIds.includes(String(data.node))||!positive(data.max)||!bounded(data.value,data.max))return null;
  return {completed:data.value,total:data.max};
 }catch{return null;}
}
export function monitorComfyProgress({owner,kind,clientId,endpoint='http://127.0.0.1:8188',signal,WebSocketCtor=globalThis.WebSocket}={}){
 if(!owner||!['image','video'].includes(kind)||!safeId(clientId))throw new TypeError('Invalid progress monitor');
 let socket=null,closed=false,current=null,waiter,buffer=[],abortListener;
 const ready=new Promise(resolve=>{waiter=resolve});
 const settle=()=>{waiter?.();waiter=null};
 const set=value=>{const safe=normalizeMediaProgress(value);if(safe)owner.mediaProgress=safe;else delete owner.mediaProgress;};
 const accept=message=>{
  if(closed||!current||typeof message!=='string'||message.length>16384)return;
  if(!current.promptId){if(buffer.length===12)buffer.shift();buffer.push(message);return;}
  const values=readComfyProgress(message,current);if(!values)return;
  // A sampler can change its total when initialized. Once the first
  // valid count is reported, reject regressions for this same batch.
  const previous=current.last;
  if(previous&&(values.total!==previous.total||values.completed<previous.completed))return;
  current.last=values;set({kind,scope:'sampling',...values,batchIndex:current.batchIndex,batchCount:current.batchCount});
 };
 try{
  // Restrict connection to the hard-coded loopback engine (never user URLs).
  const allowed=new URL(endpoint);if(!['http:','ws:'].includes(allowed.protocol)||!['127.0.0.1','localhost','[::1]'].includes(allowed.hostname)||allowed.port!=='8188'||allowed.username||allowed.password||allowed.pathname!=='/'||allowed.search||allowed.hash||typeof WebSocketCtor!=='function')throw Error('Unavailable');
  const url=new URL('/ws',allowed);url.protocol='ws:';url.searchParams.set('clientId',clientId);
  socket=new WebSocketCtor(url.href);
  socket.addEventListener('open',settle,{once:true});socket.addEventListener('message',e=>accept(e.data));
  socket.addEventListener('error',settle);socket.addEventListener('close',settle,{once:true});
 }catch{settle();}
 function close(){
  if(closed)return;closed=true;settle();current=null;buffer=[];delete owner.mediaProgress;
  if(abortListener)signal?.removeEventListener('abort',abortListener);
  try{if(socket&&(socket.readyState===0||socket.readyState===1))socket.close()}catch{}
 }
 abortListener=()=>close();if(signal?.aborted)close();else signal?.addEventListener('abort',abortListener,{once:true});
 return {
  async ready(maxWait=600){let timer;try{await Promise.race([ready,new Promise(resolve=>{timer=setTimeout(resolve,Math.max(0,Math.min(1500,maxWait)));timer.unref?.()})]);}finally{clearTimeout(timer)}},
  beginBatch({index,total,nodeIds}={}){
    if(closed)return;
    buffer=[];current=null;delete owner.mediaProgress;
    if(!positive(total)||!positive(index)||index>total||!Array.isArray(nodeIds)||!nodeIds.length||nodeIds.some(n=>!safeId(n)))return;
    current={batchIndex:index,batchCount:total,nodeIds:[...nodeIds],promptId:null,last:null};
  },
  setPrompt(promptId){
    if(closed||!current||!safeId(promptId))return;current.promptId=promptId;
    const queued=buffer;buffer=[];for(const message of queued)accept(message);
  },
  savedFrames(completed,total){
    if(closed||kind!=='video')return;current=null;buffer=[];set({kind,scope:'frames',completed,total});
  },
  close
 };
}
