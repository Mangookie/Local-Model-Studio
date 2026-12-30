import {explicitSpeechText} from './speech-text.mjs';
import { visualRequest } from './visual-instructions.mjs';
import {selectLocalModel} from './local-model-policy.mjs';
import {explicitMediaIntent,directMediaIntent} from './media-intent.mjs';
const routes = {
  chat: { route:'/chat/completions' },
  vision: { route:'/chat/completions' },
  code: { route:'/chat/completions' },
  image: { route:'/images/generations' },
  edit: { route:'/images/edits' },
  upscale: { route:'/images/upscale' },
  speech: { route:'/audio/speech' },
  transcription: { route:'/audio/transcriptions' },
  video: { route:'/video/generate' },
  interpolate: { route:'/video/enhance' },
  ocr: { route:'/images/ocr' }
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

export function chooseRoute(input,catalog,freeGiB,{metrics=[]}={}) {
  const task = input.task && input.task !== 'auto' ? input.task : input.requireVision===true||(Array.isArray(input.messages)&&input.messages.some(m=>m.images?.length))?'vision':inferTask(input);
  if(!Object.hasOwn(routes,task))throw Object.assign(new Error('Неизвестный тип задачи'),{status:400});
  const {model,executionModel,complexity,mode,reason,measured}=selectLocalModel({task,input,catalog,freeGiB,metrics});
  const quality=input.quality==='quality'||input.priority==='quality';
  return {task,route:routes[task].route,model:model.id,label:model.label||model.id,executionModel,needsFile:['edit','upscale','transcription','interpolate','ocr'].includes(task),quality:quality?'quality':'balanced',complexity,selectionMode:mode,reason,...(measured?{measured:true}:{})};
}

export function buildAssistantInput(input,selection) {
  if(selection.needsFile&&!input.file) throw Object.assign(new Error('Для этой операции нужен исходный файл'),{status:400});
  const payload = {...input,model:selection.executionModel,async:true};
  if(selection.task==='speech')payload.prompt=explicitSpeechText(input.prompt)||input.prompt;
  if(selection.route==='/chat/completions'&&!payload.messages) payload.messages=[{role:'user',content:String(input.prompt||'')}];
  if(selection.task==='vision')payload.requireVision=true;
  delete payload.defaultModel;
  if(selection.task==='image'||selection.task==='edit') payload.fast=input.fast??selection.quality!=='quality';
  return payload;
}

// Explicit standalone media requests, in either workflow mode, need no language planner.
export function directMediaKind(input,options){return directMediaIntent(input,options);}
