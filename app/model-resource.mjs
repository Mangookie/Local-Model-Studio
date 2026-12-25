// Conservative CPU-only resource admission for this 16 GiB Windows host.
// Floors are practical RAM estimates, not model-file sizes or guarantees.
const floors=new Map([
 ['qwen3.5:0.8b',[2.4,.3]],['qwen3.5:4b',[5.2,.6]],['qwen3.5:9b',[9,.8]],
 ['qwen2.5-coder:1.5b',[2.2,0]],['qwen2.5-coder:7b',[6.4,0]],['qwen2.5-coder:14b',[11.5,0]],
 ['gemma4:12b-it-q4_K_M',[10.4,.8]],['gpt-oss:20b',[17,0]],['qwen3.8:27b-q2',[14.5,0]],
 ['qwen4:35b-a3b',[42,1]],['qwen3-embedding:0.6b',[2,0]]
]);
export function registerLocalModelResource(id,requiredGiB){
 if(typeof id!=='string'||!Number.isFinite(requiredGiB)||requiredGiB<2||requiredGiB>512)return false;
 if(!floors.has(id))floors.set(id,[requiredGiB,1]);else if(customFloors.has(id))floors.set(id,[requiredGiB,1]);else return false;
 customFloors.add(id);return true;
}
const customFloors=new Set();
const fmt=n=>n.toFixed(1).replace('.',',');
export function modelResource(id,freeGiB,{vision=false}={}){
 const free=Number.isFinite(freeGiB)&&freeGiB>=0?Math.floor(freeGiB*10)/10:0;
 const limits=floors.get(id);
 if(!limits)return {available:false,requiredGiB:null,freeGiB:free,reason:'Оценка памяти модели отсутствует; запуск не подтверждён.'};
 const requiredGiB=Math.round((limits[0]+(vision?limits[1]:0))*10)/10;
 const available=freeGiB>=requiredGiB;
 return {available,requiredGiB,freeGiB:free,reason:available?'':('Для '+id+' нужно примерно '+fmt(requiredGiB)+' ГиБ свободной ОЗУ, сейчас '+fmt(free)+' ГиБ. Освободите память или выберите более лёгкую модель (например Qwen 3.5 · 0.8B).')};
}
export function assertModelResources(id,freeGiB,options){
 const resource=modelResource(id,freeGiB,options);
 if(!resource.available)throw Object.assign(new Error(resource.reason),{status:503,code:'LOCAL_MODEL_MEMORY',resource});
 return resource;
}
export function generationLimits(id,freeGiB,{vision=false,resolution=2048,requestedTokens=768}={}){
 const memory=assertModelResources(id,freeGiB,{vision});
 const light=id==='qwen3.5:0.8b'||id==='qwen2.5-coder:1.5b';
 const maxContext=(light&&freeGiB>=3.2)||(id==='qwen3.5:4b'&&freeGiB>=6.5)?4096:2048;
 const suggested=light&&freeGiB<4?512:768;
 return {memory,num_ctx:Math.max(1024,Math.min(maxContext,Number(resolution)||2048)),num_predict:Math.max(1,Math.min(1024,Number(requestedTokens)||suggested)),num_batch:freeGiB<6?128:256};
}
export function classifyEngineError(error,{id,freeGiB}={}){
 const msg=String(error?.message||'');
 if(error?.code==='LOCAL_MODEL_MEMORY')return error;
 let text,status=502;
 if(/CUDA error|unsupported toolchain|no kernel image|0xc0000409|Vulkan error/i.test(msg))text='Видеодрайвер не совместим с локальным движком. Не удалось завершить запуск модели на доступном устройстве.';
 else if(/out of memory|failed to allocate|unable to allocate|insufficient memory|not enough memory|requires more system memory|CPU_REPACK|bad_alloc/i.test(msg)){
   const resource=id?modelResource(id,freeGiB):null;
   text='Модель '+(id||'')+' не смогла выделить память. '+(resource?.requiredGiB!=null?'Ориентир — '+fmt(resource.requiredGiB)+' ГиБ свободной ОЗУ; сейчас '+fmt(resource.freeGiB)+' ГиБ. ':'')+'Закройте тяжёлые программы или выберите более лёгкую модель.';status=503;
 }
 else if(error?.name==='TimeoutError'||/timed? ?out|deadline exceeded|load timeout|context deadline|timeout/i.test(msg)){text='Локальная модель не успела завершить вычисления. Попробуйте более короткий запрос, отключите глубокое рассуждение или выберите более лёгкую модель.';status=504;}
 else if(/model .*not found|model .*does not exist|HTTP 404/i.test(msg)){text='Выбранная модель не найдена в локальном движке. Проверьте раздел моделей.';status=404;}
 else if(/fetch failed|ECONNREFUSED|ECONNRESET|network error/i.test(msg)){text='Локальный движок не ответил. Очередь будет освобождена; повторите запрос.';status=503;}
 else if(/HTTP 500|llama-server.*terminated|runner.*terminated/i.test(msg)){text='Локальная модель '+(id||'')+' остановилась при вычислении. Повторите с более лёгкой моделью или отключите глубокое рассуждение; состояние предыдущей задачи будет освобождено.';status=503;}
 else if(/^Локальный движок: HTTP \d+/.test(msg))text='Локальный движок отклонил запрос. Проверьте поддержку формата выбранной моделью.';
 else return error;
 return Object.assign(new Error(text),{status,code:'LOCAL_ENGINE_FAILURE'});
}
