import fs from 'node:fs/promises';
import path from 'node:path';
import crypto from 'node:crypto';
import {comfyModelDirectories} from './model-layout.mjs';

const GiB=1024**3, MAX=128;
function fail(status,message){return Object.assign(new Error(message),{status});}
// Only local names from Ollama's public registry; disallow URLs, remote hosts,
// cloud variants, path traversal, control characters, and shell metacharacters.
export function normalizeOllamaModel(value){
  if(typeof value!=='string')throw fail(400,'Укажите имя модели Ollama.');
  let name=value.trim();
  if(name.length>150||!/^([a-z0-9][a-z0-9_-]*\/)?[a-z0-9][a-z0-9_.-]*(?::[a-z0-9][a-z0-9_.-]*)?$/.test(name.toLowerCase())||name.includes('..')||/(?:^|[:-])cloud(?:[-:]|$)/i.test(name))throw fail(400,'Укажите локальную модель Ollama, например llama3.2:1b.');
  if(!name.includes(':'))name+=':latest';
  if(name.toLowerCase().startsWith('library/'))name=name.slice(8);
  return name;
}
export function normalizeImageModel(value){
  if(typeof value!=='string'||value.length>150||!(/^[a-zA-Z0-9][a-zA-Z0-9._ -]*\.safetensors$/i.test(value))||value.includes('..'))throw fail(400,'Укажите имя файла SD 1.5 в формате .safetensors, без пути.');
  return value;
}
const fileSafe=async file=>{try{const st=await fs.lstat(file);return st.isFile()&&!st.isSymbolicLink()?st:null;}catch{return null;}};
const dirs=async file=>{try{const st=await fs.lstat(file);if(st.isSymbolicLink()||!st.isDirectory())return [];return await fs.readdir(file,{withFileTypes:true});}catch{return [];}};
const modelSize=bytes=>bytes>0?(bytes/GiB).toLocaleString('ru-RU',{maximumFractionDigits:2})+' ГиБ':'—';
export async function scanOllamaModels(root){
  const registry=path.join(root,'local-ai','models','ollama','manifests','registry.ollama.ai');
  const results=[];
  for(const ns of (await dirs(registry)).slice(0,MAX)){
    if(!ns.isDirectory()||ns.isSymbolicLink()||! /^[A-Za-z0-9][A-Za-z0-9_-]*$/.test(ns.name))continue;
    for(const repo of (await dirs(path.join(registry,ns.name))).slice(0,MAX)){
      if(!repo.isDirectory()||repo.isSymbolicLink())continue;
      for(const tag of (await dirs(path.join(registry,ns.name,repo.name))).slice(0,MAX)){
        if(results.length>=MAX)return results;
        if(!tag.isFile()||tag.isSymbolicLink())continue;
        let name;try{name=normalizeOllamaModel(ns.name+'/'+repo.name+':'+tag.name);}catch{continue;}
        // Preserve the actual manifest spelling (quantization names may have upper case).
        name=(ns.name==='library'?'':ns.name+'/')+repo.name+':'+tag.name;
        const manifestFile=path.join(registry,ns.name,repo.name,tag.name);
        try{
          const st=await fileSafe(manifestFile);if(!st||st.size>256*1024)continue;
          const manifest=JSON.parse(await fs.readFile(manifestFile,'utf8'));
          const layers=manifest.layers;if(!Array.isArray(layers)||layers.length<1||layers.length>32)continue;
          // Real manifest plus complete content-addressed blobs, not just a placeholder tag.
          const objects=[manifest.config,...layers];let bytes=0,complete=true;
          for(const obj of objects){
            if(!obj||!/^sha256:[a-f0-9]{64}$/.test(obj.digest)||!Number.isSafeInteger(obj.size)||obj.size<0){complete=false;break;}
            const blob=await fileSafe(path.join(root,'local-ai','models','ollama','blobs',obj.digest.replace(':','-')));
            if(!blob||blob.size!==obj.size){complete=false;break;}
            bytes+=obj.size;
          }
          if(complete)results.push({name,kind:'chat',size:modelSize(bytes),bytes,suggestedGiB:Math.max(2,Math.ceil(bytes/GiB*1.35+2))});
        }catch{/* malformed/incomplete manifest is not ready */}
      }
    }
  }
  return results;
}
export async function scanImageModels(root){
  const rows=[],seen=new Set();
  for(const base of comfyModelDirectories(root,'checkpoints')){
    try{if(!pathEqual(await fs.realpath(base),base))continue}catch{continue}
    for(const entry of (await dirs(base)).slice(0,MAX)){
      if(rows.length>=MAX)return rows;
      if(!entry.isFile()||entry.isSymbolicLink())continue;
      try{const id=normalizeImageModel(entry.name),k=id.toLowerCase(),st=await fileSafe(path.join(base,id));if(st&&pathEqual(await fs.realpath(path.join(base,id)),path.join(base,id))&&!seen.has(k)){seen.add(k);rows.push({name:id,kind:'image',size:modelSize(st.size),bytes:st.size})}}catch{}
    }
  }
  return rows;
}

function cleanText(value,max,fallback=''){
  if(value===undefined||value===null||value==='')return fallback;
  if(typeof value!=='string'||value.trim().length>max||/[\u0000-\u001f\u007f]/.test(value))throw fail(400,'Некорректное название или описание.');
  return value.trim()||fallback;
}
function validate(input){
  if(!input||typeof input!=='object'||Array.isArray(input))throw fail(400,'Ожидаются параметры модели.');
  const kind=input.kind??'chat';
  if(kind!=='chat'&&kind!=='image')throw fail(400,'Поддерживаются Ollama и изображения SD 1.5.');
  const id=kind==='chat'?normalizeOllamaModel(input.id):normalizeImageModel(input.id);
  if(kind==='image'&&input.sd15!==true)throw fail(400,'Подтвердите совместимость checkpoint с Stable Diffusion 1.5.');
  let requiredGiB;
  if(kind==='chat'){
    if(typeof input.requiredGiB!=='number'||!Number.isFinite(input.requiredGiB)||input.requiredGiB<2||input.requiredGiB>512)throw fail(400,'Укажите безопасный минимум свободной ОЗУ: от 2 до 512 ГиБ.');
    requiredGiB=Math.ceil(input.requiredGiB*10)/10;
  }
  return {id,label:cleanText(input.label,80,id),kind,description:cleanText(input.description,240,kind==='chat'?'Пользовательская локальная модель Ollama.':'Пользовательский checkpoint Stable Diffusion 1.5.'),tier:'Пользовательская',size:cleanText(input.size,40,'—'),custom:true,...(kind==='chat'?{requiredGiB}:{sd15:true})};
}
const pathEqual=(a,b)=>process.platform==='win32'?path.resolve(a).toLowerCase()===path.resolve(b).toLowerCase():path.resolve(a)===path.resolve(b);
export function createLocalModelRegistry({root,data=path.join(root,'data'),builtins=[]}){
  const file=path.join(data,'local-models.json'),built=new Set(builtins.map(m=>m.id.toLowerCase()));
  let rows=[],chain=Promise.resolve();
  const serial=fn=>{const p=chain.then(fn,fn);chain=p.catch(()=>{});return p;};
  async function checkRoot(){
    const st=await fs.lstat(data);if(!st.isDirectory()||st.isSymbolicLink()||!pathEqual(await fs.realpath(data),data))throw fail(409,'Каталог локальных настроек недоступен.');
  }
  async function read(){await checkRoot();const st=await fs.lstat(file).catch(e=>{if(e.code==='ENOENT')return null;throw e;});
    if(!st)return [];
    if(!st.isFile()||st.isSymbolicLink()||st.nlink!==1||st.size>256*1024||!pathEqual(await fs.realpath(file),file))throw fail(409,'Файл локальных моделей недоступен.');
    const saved=JSON.parse(await fs.readFile(file,'utf8'));if(saved.v!==1||!Array.isArray(saved.models)||saved.models.length>MAX)throw fail(409,'Некорректный файл локальных моделей.');
    return saved.models.map(validate).filter(m=>!built.has(m.id.toLowerCase()));
  }
  async function write(models){
    const tmp=path.join(data,'.local-models-'+crypto.randomUUID()+'.tmp');let created=false;
    try{await fs.writeFile(tmp,JSON.stringify({v:1,models},null,2)+'\n',{flag:'wx',mode:0o600});created=true;await fs.rename(tmp,file);}
    finally{if(created)await fs.unlink(tmp).catch(e=>{if(e.code!=='ENOENT')throw e;});}
  }
  async function discover(){return [...await scanOllamaModels(root),...await scanImageModels(root)];}
  return {
    load:()=>serial(async()=>{rows=await read();return rows;}),
    get rows(){return rows.map(row=>({...row}));},
    discover,
    save:input=>serial(async()=>{
      const entry=validate(input);
      if(built.has(entry.id.toLowerCase()))throw fail(409,'Эта модель уже входит в основной каталог.');
      const discovered=(await discover()).find(m=>m.kind===entry.kind&&m.name.toLowerCase()===entry.id.toLowerCase());
      if(!discovered)throw fail(404,entry.kind==='chat'?'Модель не найдена в локальном хранилище Ollama. Сначала установите её.':'Checkpoint не найден в папке checkpoints.');
      entry.id=discovered.name;entry.size=discovered.size;
      if(entry.kind==='chat'&&entry.requiredGiB<discovered.suggestedGiB)throw fail(400,'Для этого размера весов безопасный начальный минимум — '+discovered.suggestedGiB+' ГиБ свободной ОЗУ.');
      const next=[...await read()].filter(m=>m.id.toLowerCase()!==entry.id.toLowerCase());
      if(next.length>=MAX)throw fail(409,'Лимит пользовательских моделей достигнут.');
      next.push(entry);await write(next);rows=next;return entry;
    })
  };
}

// A single explicit, cancellable registry pull. It never accepts a URL or
// command, never initiates itself, and leaves incomplete weights to Ollama.
export function createLocalModelPull({root,base='http://127.0.0.1:11434',ensure,release,isBusy=()=>false,onIdle=()=>{},fetcher=fetch,timeoutMs=2*60*60*1000,maxBytes=50*GiB}){
  let controller=null,state={phase:'idle'},busy=false;
  async function run(id,signal){
    const layers=new Map();let lastDiskCheck=0;
    async function checkDisk(force=false){if(!force&&Date.now()-lastDiskCheck<5000)return;lastDiskCheck=Date.now();const stat=await fs.statfs(root);if(stat.bavail*stat.bsize<2*GiB)throw fail(507,'На диске осталось менее 2 ГиБ. Загрузка остановлена.');}
    try{
      await checkDisk(true);await ensure(signal);signal.throwIfAborted();
      const response=await fetcher(base+'/api/pull',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({model:id,stream:true}),signal});
      if(!response.ok||!response.body)throw fail(502,'Ollama не принял загрузку (HTTP '+response.status+').');
      const reader=response.body.getReader(),decoder=new TextDecoder();let buffer='',success=false;
      try{
        const consume=async line=>{
          if(!line.trim())return;
          const part=JSON.parse(line);
          if(part.error)throw fail(502,'Ollama не смог загрузить модель. Проверьте имя модели, сеть и свободное место.');
          if(typeof part.digest==='string'&&/^sha256:[a-f0-9]{64}$/.test(part.digest)&&Number.isSafeInteger(part.total)&&part.total>=0){
            layers.set(part.digest,{total:part.total,completed:Math.min(part.total,Math.max(0,Number(part.completed)||0))});
            const totals=[...layers.values()].reduce((acc,v)=>[acc[0]+v.total,acc[1]+v.completed],[0,0]);
            if(totals[0]>maxBytes)throw fail(413,'Модель превышает лимит загрузки 50 ГиБ.');
            state={phase:'pulling',id,total:totals[0],completed:totals[1]};
          }
          if(part.status==='success')success=true;
          await checkDisk();
        };
        while(true){
          const {value,done}=await reader.read();if(done)break;
          buffer+=decoder.decode(value,{stream:true});
          let end;while((end=buffer.indexOf('\n'))!==-1){const line=buffer.slice(0,end);buffer=buffer.slice(end+1);await consume(line);}
          if(buffer.length>128*1024)throw fail(502,'Некорректный ответ Ollama.');
        }
        buffer+=decoder.decode();if(buffer.trim())await consume(buffer);
        if(!success)throw fail(502,'Ollama не подтвердил завершение загрузки.');
      }finally{await reader.cancel().catch(()=>{});}
      signal.throwIfAborted();
      state={...state,phase:'done'};
    }catch(error){state={...state,phase:signal.aborted?'cancelled':'error',error:signal.aborted?'Загрузка остановлена.':error?.status?error.message:'Не удалось завершить загрузку модели.'};}
    finally{try{await release();}catch{}busy=false;controller=null;onIdle();}
  }
  return {
    get busy(){return busy;},
    status:()=>({...state,busy}),
    start(input){
      const id=normalizeOllamaModel(input?.id);
      if(input?.confirm!==true)throw fail(400,'Подтвердите сетевую загрузку весов.');
      if(busy||isBusy())throw fail(409,'Дождитесь завершения активных задач.');
      controller=new AbortController();busy=true;state={phase:'pulling',id,total:0,completed:0};
      const combined=AbortSignal.any([controller.signal,AbortSignal.timeout(timeoutMs)]);
      void run(id,combined);
      return {...state,busy};
    },
    cancel(){if(controller)controller.abort();return {...state,busy};}
  };
}
