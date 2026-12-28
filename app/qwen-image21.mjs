export const QWEN_IMAGE21_ID='qwen_image_2.1_turbo_int8_convrot.safetensors';
export const QWEN_IMAGE21_FILES=Object.freeze([
  Object.freeze(['diffusion_models',QWEN_IMAGE21_ID,7256787829]),
  Object.freeze(['text_encoders','qwen3vl_8b_int8_convrot.safetensors',9350798360]),
  Object.freeze(['vae','qwen_image_2.1_vae_bf16.safetensors',675509688])
]);
export const QWEN_IMAGE21_RAM_GIB=24;
export async function qwenImage21Installed(statFor){
  const files=await Promise.all(QWEN_IMAGE21_FILES.map(async ([folder,name,bytes])=>{
    try{const stat=await statFor(folder,name);return stat.isFile()&&stat.size===bytes;}catch{return false;}
  }));
  return files.every(Boolean);
}
export function qwenImage21Resource(freeGiB){
  const free=Number.isFinite(freeGiB)&&freeGiB>=0?Math.floor(freeGiB*10)/10:0;
  const available=free>=QWEN_IMAGE21_RAM_GIB;
  return {available,requiredGiB:QWEN_IMAGE21_RAM_GIB,freeGiB:free,reason:available?'':'Для Qwen-Image 2.1 Turbo требуется не менее 24 ГиБ свободной ОЗУ. Модель скачана, но запуск на этом устройстве небезопасен; выберите DreamShaper или Realistic Vision.'};
}
export function assertQwenImage21Resources(freeGiB,{video=false,edit=false}={}){
  if(video||edit)throw Object.assign(Error('Qwen-Image 2.1 Turbo пока доступна только для генерации изображений по тексту.'),{status:400});
  const resource=qwenImage21Resource(freeGiB);
  if(!resource.available)throw Object.assign(Error(resource.reason),{status:503,code:'LOCAL_MODEL_MEMORY',resource});
  return resource;
}
// Native ComfyUI 0.49 text-to-image graph; eight-step Turbo schedule from its bundled template.
export function qwenImage21Workflow({prompt,negative,width,height,seed,filenamePrefix}){
  const node=(class_type,inputs)=>({class_type,inputs});
  return {
    '1':node('UNETLoader',{unet_name:QWEN_IMAGE21_ID,weight_dtype:'default'}),
    '2':node('CLIPLoader',{clip_name:QWEN_IMAGE21_FILES[1][1],type:'qwen_image',device:'default'}),
    '3':node('VAELoader',{vae_name:QWEN_IMAGE21_FILES[2][1]}),
    '4':node('TextEncodeQwenImage21',{clip:['2',0],prompt,negative_prompt:negative??'',resolution:1024}),
    '5':node('EmptyLatentImage',{width,height,batch_size:1}),
    '6':node('VAEDecode',{samples:['11',0],vae:['3',0]}),
    '7':node('SaveImage',{images:['6',0],filename_prefix:filenamePrefix}),
    '8':node('RandomNoise',{noise_seed:seed}),
    '9':node('QwenImage21Cache',{model:['1',0],device:'auto',dtype:'default'}),
    '10':node('CFGGuider',{model:['9',0],positive:['4',0],negative:['4',1],cfg:1}),
    '11':node('SamplerCustomAdvanced',{noise:['8',0],guider:['10',0],sampler:['12',0],sigmas:['13',0],latent_image:['5',0]}),
    '12':node('KSamplerSelect',{sampler_name:'euler'}),
    '13':node('ManualSigmas',{sigmas:'1.0, 0.978453, 0.95418, 0.926626, 0.89508, 0.845148, 0.704534, 0.414568, 0'})
  };
}