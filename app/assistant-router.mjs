import {explicitSpeechText} from './speech-text.mjs';
import { visualRequest } from './visual-instructions.mjs';
import { modelResource } from './model-resource.mjs';
import {explicitMediaIntent,directMediaIntent} from './media-intent.mjs';
const routes = {
  chat: { route:'/chat/completions', models:['qwen3.5:4b','qwen3.5:0.8b','qwen3.5:9b'] },
  code: { route:'/chat/completions', models:['qwen2.5-coder:1.5b','qwen2.5-coder:7b'] },
  image: { route:'/images/generations', models:['DreamShaper_8_pruned.safetensors','Realistic_Vision_V6.0_NV_B1.safetensors'] },
  edit: { route:'/images/edits', models:['Realistic_Vision_V6.0_NV_B1.safetensors','DreamShaper_8_pruned.safetensors'] },
  upscale: { route:'/images/upscale', models:['realesrgan-x4plus'] },
  speech: { route:'/audio/speech', models:['silero-ru'] },
  transcription: { route:'/audio/transcriptions', models:['whisper-small'] },
  video: { route:'/video/generate', models:['animatediff'] },
  interpolate: { route:'/video/enhance', models:['rife-v4'] },
  ocr: { route:'/images/ocr', models:['pp-ocrv5-mobile-ru'] }
};

function inferTask(input) {
  const prompt = String(input.prompt || '').toLowerCase();
  const ext = String(input.extension || '').toLowerCase();
  const visual=visualRequest(prompt);if(visual)return visual==='diff'?'code':'chat';
  const explicit=explicitMediaIntent(prompt);if(explicit)return explicit==='image'&&(input.file||['png','jpg','jpeg','webp'].includes(ext))?'edit':explicit;
  if(input.file || ext) {
    if(['wav','mp3','m4a','ogg','flac'].includes(ext)) return 'transcription';
    if(['mp4','mov','webm'].includes(ext)) return /fps|плавн|кадр|interpolat/.test(prompt) ? 'interpolate' : 'transcription';
    if(['png','jpg','webp'].includes(ext)) return /увелич|разрешен|upscal|enhance|улучш.*качест/.test(prompt) ? 'upscale' : 'edit';
  }
  if(/озвуч|синтез речи|прочитай вслух|text.to.speech|voice.?over/.test(prompt)) return 'speech';
  if(/расшифр|транскриб|распозна[йть]+.*(?:речь|аудио)|transcrib|speech.to.text/.test(prompt)) return 'transcription';
  if(/(?:улучш|увелич).*?(?:фото|картин|изображ|разрешен)|upscal/.test(prompt)) return 'upscale';
  if(/(?:повыс|увелич).*fps|(?:плавност|интерполяц).*видео|interpolat/.test(prompt)) return 'interpolate';
  if(/(?:отредактируй|обработай|измени).*?(?:фото|картин|изображ)|edit.*image/.test(prompt)) return 'edit';
  if(/генерир.*видео|сделай.*ролик|оживи|анимаци|generate.*video|animate|создай.*видео/.test(prompt)) return 'video';
  if(/нарисуй|сгенерируй.*(?:фото|картин|изображ|арт)|создай.*(?:фото|картин|изображ|арт)|draw|generate.*image/.test(prompt)) return 'image';
  if(/напиши.*(?:код|скрипт|функци|программ)|исправ.*(?:код|ошибк)|python|javascript|typescript|write.*(?:code|function|script)|debug|рефактор/.test(prompt)) return 'code';
  return 'chat';
}

export function chooseRoute(input, catalog, freeGiB) {
  const task = input.task && input.task !== 'auto' ? input.task : inferTask(input);
  const config = routes[task];
  if(!Object.hasOwn(routes,task)) throw Object.assign(new Error('Неизвестный тип задачи'),{status:400});
  const quality = input.quality === 'quality';
  let ordered = [...config.models];
  if(task === 'chat' && quality) ordered=['qwen3.5:9b','qwen3.5:4b','qwen3.5:0.8b'];
  if(task === 'code' && quality) ordered.reverse();
  if(task === 'image' && /фото|фотореал|photoreal|realistic|portrait/i.test(input.prompt||'')) ordered.reverse();
  const installed = ordered.map(id=>catalog.find(m=>m.id===id&&m.installed)).filter(Boolean);
  const textTask=task==='chat'||task==='code';
  const available = installed.filter(m=>!textTask||modelResource(m.id,freeGiB).available);
  const fallback=textTask?catalog.filter(m=>m.custom===true&&m.kind==='chat'&&m.installed&&modelResource(m.id,freeGiB).available&&(task!=='code'||/coder|code/i.test(m.id+' '+m.label))).sort((a,b)=>modelResource(a.id,freeGiB).requiredGiB-modelResource(b.id,freeGiB).requiredGiB)[0]:null;
  const model = available[0]||fallback;
  if(!model) throw Object.assign(new Error(textTask&&installed.length?'Недостаточно свободной оперативной памяти даже для самой лёгкой доступной модели. Освободите ОЗУ.':'Подходящая модель ещё недоступна'),{status:503});
  const needsFile=['edit','upscale','transcription','interpolate','ocr'].includes(task);
  const executionModel = task === 'video' ? ['DreamShaper_8_pruned.safetensors','Realistic_Vision_V6.0_NV_B1.safetensors'].find(id=>catalog.some(m=>m.id===id&&m.installed)) : model.id;
  if(!executionModel)throw Object.assign(new Error('Для видео недоступна базовая модель изображения.'),{status:503});
  return {task,route:config.route,model:model.id,label:model.label,executionModel,needsFile,quality:quality?'quality':'balanced',reason:textTask?('Выбрана '+model.label+' с учётом '+modelResource(model.id,freeGiB).freeGiB+' ГиБ свободной ОЗУ'+(installed[0]?.id!==model.id?' (более тяжёлая модель сейчас не помещается).':'.')):'Модель специально подходит для этой операции.'};
}

export function buildAssistantInput(input,selection) {
  if(selection.needsFile&&!input.file) throw Object.assign(new Error('Для этой операции нужен исходный файл'),{status:400});
  const payload = {...input,model:selection.executionModel,async:true};
  if(selection.task==='speech')payload.prompt=explicitSpeechText(input.prompt)||input.prompt;
  if(selection.route==='/chat/completions'&&!payload.messages) payload.messages=[{role:'user',content:String(input.prompt||'')}];
  if(selection.task==='image'||selection.task==='edit') payload.fast=input.fast??selection.quality!=='quality';
  return payload;
}

// Explicit standalone media requests, in either workflow mode, need no language planner.
export function directMediaKind(input,options){return directMediaIntent(input,options);}
