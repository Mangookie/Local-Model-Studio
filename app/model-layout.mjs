import path from 'node:path';
import fsp from 'node:fs/promises';
import crypto from 'node:crypto';
import {lstatSync,realpathSync,existsSync} from 'node:fs';

export const MODEL_CATEGORIES=Object.freeze({
 language:'Language models',code:'Coding models',vision:'Visual understanding',embedding:'Semantic search',
 'speech-recognition':'Speech recognition','speech-synthesis':'Speech synthesis','image-generation':'Image generation',
 'image-recognition':'Image OCR','image-enhancement':'Image enhancement','video-generation':'Video generation','video-enhancement':'Video enhancement'
});
const KNOWN=Object.freeze({'whisper-small':'speech-recognition','whisper-base':'speech-recognition','silero-v5-ru.pt':'speech-synthesis','silero-v5-cis-base-nostress.pt':'speech-synthesis','silero-v3-en.pt':'speech-synthesis','Qwen3.8-27B-Q2_K.gguf':'language','sd15-onnx-microsoft-d7c229b':'image-generation'});
export const COMFY_GROUPS=Object.freeze({checkpoints:'image-generation',loras:'image-generation',vae:'image-generation',text_encoders:'image-generation',diffusion_models:'image-generation',clip:'image-generation',clip_vision:'vision',controlnet:'image-generation',embeddings:'image-generation',upscale_models:'image-enhancement',animatediff_models:'video-generation',animatediff_motion_lora:'video-generation',frame_interpolation:'video-enhancement'});
const plainName=name=>typeof name==='string'&&name.length>0&&name.length<=200&&!/[\\/\u0000-\u001f]/u.test(name)&&!name.includes(':')&&!name.includes('..')&&!/[. ]$/.test(name);
const same=(a,b)=>process.platform==='win32'?path.resolve(a).toLowerCase()===path.resolve(b).toLowerCase():path.resolve(a)===path.resolve(b);
function present(p){
 try{const st=lstatSync(p);return !st.isSymbolicLink()&&(st.isDirectory()||st.isFile())&&same(realpathSync(p),p)}catch{return false}
}
function select(primary,legacy){if(present(primary))return primary;if(existsSync(primary))throw Error('Unsafe model category path');if(present(legacy))return legacy;if(existsSync(legacy))throw Error('Unsafe legacy model path');return primary}
export function localModelPath(root,name){
 if(!plainName(name)||!Object.hasOwn(KNOWN,name))throw Error('Unsupported model artifact');
 const base=path.join(root,'local-ai','models');
 return select(path.join(base,KNOWN[name],name),path.join(base,name));
}
export function comfyModelDirectories(root,folder){
 if(!plainName(folder)||!Object.hasOwn(COMFY_GROUPS,folder))throw Error('Unsupported Comfy model group');
 return [path.join(root,'local-ai','models',COMFY_GROUPS[folder],folder),path.join(root,'local-ai','tools','ComfyUI_windows_portable','ComfyUI','models',folder)];
}
export function comfyModelPath(root,folder,name){
 if(!plainName(name))throw Error('Invalid model filename');const [primary,legacy]=comfyModelDirectories(root,folder);
 return select(path.join(primary,name),path.join(legacy,name));
}
export function modelCategories(model){
 const kind=model?.kind,id=String(model?.id||'');
 if(kind==='chat'){
  const code=/coder|(?:^|[-_])code(?:[-_]|$)|starcoder|deepseek-coder/i.test(id+' '+String(model.label||''));
  return [...new Set([code?'code':'language',...(model.capabilities?.includes('vision')?['vision']:[])])];
 }
 if(kind==='embedding')return ['embedding'];
 const map={transcription:'speech-recognition',speech:'speech-synthesis',image:'image-generation','image-addon':'image-generation',ocr:'image-recognition',upscale:'image-enhancement',video:'video-generation',interpolate:'video-enhancement'};
 return map[kind]?[map[kind]]:[];
}
export function modelLocation(model){
 const categories=modelCategories(model),kind=model?.kind;
 if(['chat','embedding'].includes(kind))return {categories,storage:'ollama-shared'};
 if(['upscale','interpolate','ocr'].includes(kind))return {categories,storage:'engine-managed'};
 if(['image','image-addon','video'].includes(kind)&&model.id!=='sd15-onnx-dml')return {categories,storage:'comfy-category-or-legacy'};
 return {categories,storage:'category'};
}

const indexRuns=new Map();
export function syncModelCategoryIndexes(root,models){
 const base=path.join(root,'local-ai','models');
 const grouped=Object.fromEntries(Object.keys(MODEL_CATEGORIES).map(k=>[k,[]]));
 for(const model of models||[]){const info=modelLocation(model);for(const category of info.categories){
   grouped[category].push({id:String(model.id).slice(0,160),label:String(model.label||model.id).slice(0,160),installed:model.installed===true,storage:info.storage});
 }}
 for(const list of Object.values(grouped))list.sort((a,b)=>a.id.localeCompare(b.id));
 const signature=JSON.stringify(grouped),prev=indexRuns.get(base);
 if(prev?.signature===signature)return prev.promise;
 const promise=(prev?.promise||Promise.resolve()).catch(()=>{}).then(async()=>{
  if(!present(base))return;
  for(const category of Object.keys(grouped)){
   const dir=path.join(base,category);if(!present(dir))continue;
   const file=path.join(dir,'.studio-category.json'),next=JSON.stringify({format:'studio-model-category-v1',category,models:grouped[category]},null,2)+'\n';
   let previous=null;try{
    const stat=await fsp.lstat(file);if(!stat.isFile()||stat.isSymbolicLink()||stat.nlink!==1||stat.size>256*1024||!present(file))continue;
    previous=await fsp.readFile(file,'utf8');const old=JSON.parse(previous);if(old?.format!=='studio-model-category-v1'||old.category!==category)continue;
   }catch(e){if(e.code!=='ENOENT')continue}
   if(previous===next)continue;
   const tmp=path.join(dir,'.studio-category-'+crypto.randomUUID()+'.tmp');
   try{await fsp.writeFile(tmp,next,{flag:'wx',mode:0o600});if(!present(dir))throw Error('Unsafe category directory');
    if(previous===null){if(existsSync(file))continue}else{if(!present(file)||await fsp.readFile(file,'utf8')!==previous)continue}
    await fsp.rename(tmp,file);
   }finally{if(present(tmp))await fsp.unlink(tmp).catch(()=>{})}
  }
 });
 indexRuns.set(base,{signature,promise});
 promise.catch(()=>{if(indexRuns.get(base)?.promise===promise)indexRuns.delete(base)});
 return promise;
}
