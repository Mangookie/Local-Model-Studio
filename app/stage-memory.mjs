// Reclaim only memory used by the just-completed serialized text stage.
// Never act on other processes, and never retry indefinitely.
export function createStageMemorySampler({free,unload,recycle,owned=()=>false,signal,wait=(ms)=>new Promise(r=>setTimeout(r,ms)),floor=2.4}){
  let pending=null;
  const check=()=>signal?.throwIfAborted();
  const read=()=>{check();const value=Number(free());return Number.isFinite(value)&&value>=0?value:0;};
  const mark=(before,required=0)=>{
    if(Number.isFinite(before)&&before>=0)pending={before,target:Math.min(before,Math.max(floor,before-.45,Number(required)||0))};
  };
  async function poll(target,tries,delay){
    let value=read();
    for(let i=0;i<tries&&value<target;i++){await wait(delay,signal);value=read();}
    return value;
  }
  async function sample(){
    let value=read();
    const stage=pending;pending=null;
    if(!stage||value>=stage.target)return value;
    // keep_alive:0 can return before the runner actually exits.
    value=await poll(stage.target,2,500);
    if(value>=stage.target)return value;
    try{await unload?.(signal);}catch(error){check();}
    value=await poll(stage.target,4,750);
    if(value>=stage.target)return value;
    // One bounded recycle of a language service owned by this Studio only.
    if(owned()&&(stage.before-value>=.75||value<floor||value<stage.target-.2)){
      try{await recycle?.(signal);}catch(error){check();throw error;}
      value=await poll(stage.target,2,500);
    }
    return value;
  }
  return {sample,mark};
}
