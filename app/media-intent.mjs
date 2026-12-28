// Conservative deterministic routing: the latest user's explicit request authorizes
// a local tool. Descriptive text, quoted commands and conversation history do not.
import {visualRequest} from './visual-instructions.mjs';
import {explicitSpeechText,startsSpeechRequest,speechRequestDetails} from './speech-text.mjs';
const requestPrefix=/^(?:(?:пожалуйста|please)\s*,?\s*)?(?:(?:я\s+)?(?:хочу|хотел[а]?\s+бы|мне\s+(?:нужно|надо))\s*,?\s*(?:чтобы\s+(?:ты|вы)\s+)?|(?:а\s+)?(?:можешь|можете|сможешь|мог\s+бы|могла\s+бы)\s+(?:ты\s+)?|(?:i\s+(?:want|would\s+like)\s+(?:you\s+)?to\s+|(?:can|could|would)\s+you\s+))?/iu;
const creation=/^(?:созда(?:й|йте|ть|л[аи]?)|сдела(?:й|йте|ть|л[аи]?)|сгенериру(?:й|йте)|сгенерирова(?:ть|л[аи]?)|нарису(?:й|йте)|нарисова(?:ть|л[аи]?)|подготов(?:ь|ьте|ить|ил[аи]?)|generate|create|draw|make)\s+([\s\S]+)$/iu;
const imageNoun=/^(?:изображени[еяю]|картинк[ауие]|картин[ауеы]|фото(?:графи[юяи])?|арт|иллюстраци[юяи]|рендер|постер|image|picture|photo|illustration|poster)(?=$|[\s,:.!?])/iu;
const videoNoun=/^(?:видео(?:ролик)?|ролик|анимаци[юяи]|клип|video|animation|clip)(?=$|[\s,:.!?])/iu;
const blockedLead=/^(?:промпт|описани[ея]|инструкци[юя]|план|код|текст|пример|шаблон|обзор|урок|prompt|description|tutorial|code|text|instructions?|example|plan|template)(?=$|[\s,:.!?])/iu;
function targetNoun(value){
 let v=value.trim();
 for(let i=0;i<5;i++){
  if(blockedLead.test(v))return null;
  if(imageNoun.test(v))return 'image';
  if(videoNoun.test(v))return 'video';
  const m=/^[\p{L}-]+\s+/u.exec(v);if(!m)return null;
  v=v.slice(m[0].length);
 }
 return null;
}
export function latestMediaPrompt(input){
 const raw=typeof input?.userPrompt==='string'?input.userPrompt:String(input?.prompt||'');
 return raw.split(/\n\s*\[(?:Предыдущий диалог|Текст файла|Данные приложенного изображения|Веб-источники)(?=$|[\s\]])/iu,1)[0].trim();
}
const imageCue=/(?:фото|картинк|изображени|picture|image|photo)/iu;
const audioCue=/(?:аудио|запис[ьи]|реч[ьи]|голос|звук|видео|audio|speech|recording|voice|video)/iu;
const videoCue=/(?:видео|ролик|video|clip|fps|кадр)/iu;
const textCue=/(?:текст|надпис|букв|text|caption|letters)/iu;
export function explicitMediaIntent(prompt){
 const raw=String(prompt||'').trim();
 if(!raw)return null;
 // Explicit composer markers override a coincidental chart/image word in their content.
 // Only anchored, user-authored commands authorize these operations.
 const marker=/^создай\s+(изображение|видео)\s*[:：]\s*\S/iu.exec(raw);
 if(marker)return marker[1].toLowerCase()==='видео'?'video':'image';
 if(startsSpeechRequest(raw))return 'speech';
 if(/^распознай\s+текст\s+на\s+фото(?=$|[\s,:.!?])/iu.test(raw))return 'ocr';
 if(/^распознай\s+речь(?=$|[\s,:.!?])/iu.test(raw))return 'transcription';
 if(/^улучши\s+фото(?=$|[\s,:.!?])/iu.test(raw))return 'upscale';
 if(/^сделай\s+видео\s+плавнее(?=$|[\s,:.!?])/iu.test(raw))return 'interpolate';
 if(['chart','surface3d'].includes(visualRequest(raw)))return null;
 let s=raw.replace(/^(?:(?:а\s+теперь|теперь|а\s+ещ[её]|затем|потом|сначала|после этого|then|first|now)\s*,?\s+)/iu,'').replace(requestPrefix,'').replace(/^(?:мне|для\s+меня|пожалуйста)\s*,?\s+/iu,'').trim();
 if(!s||/^(?:не\s|don't\s|do\s+not\s|no\s|как\s|почему\s|расскажи|объясни|опиши|how\s|why\s|explain\b|describe\b)/iu.test(s))return null;
 if(/^(?:озвуч(?:ь|ьте|ить|ил[аи]?)(?=$|[\s:«"“])|прочита(?:й|йте|ть|л[аи]?)\s+вслух|read\s+aloud|voice(?=$|[\s:]))/iu.test(s))return 'speech';
 if(/^(?:распозна(?:й|йте|ть|л[аи]?)|расшифру(?:й|йте)|расшифрова(?:ть|л[аи]?)|перевед(?:и|ите)|перевести|перев[её]л[аи]?|транскрибиру(?:й|йте)|транскрибирова(?:ть|л[аи]?)|transcribe|convert)\s+/iu.test(s)&&audioCue.test(s))return 'transcription';
 if(/^(?:прочита(?:й|йте|ть|л[аи]?)|перенес(?:и|ите)|перенести|распозна(?:й|йте|ть|л[аи]?)|извлек(?:и|ите|ать)|извлечь|извл[её]к[аи]?|перепиш(?:и|ите)|перепис(?:ать|ал[аи]?)|счита(?:й|йте|ть|л[аи]?)|extract|recognize|read)\s+/iu.test(s)&&textCue.test(s)&&imageCue.test(s))return 'ocr';
 if(/^(?:увелич(?:ь|ьте|ить|ил[аи]?)|улучш(?:и|ите|ить|ил[аи]?)|повыс(?:ь|ьте|ить|ил[аи]?)|сдела(?:й|йте|ть|л[аи]?)|интерполиру(?:й|йте)|интерполирова(?:ть|л[аи]?)|increase|improve|enhance|interpolate|smooth)\s+/iu.test(s)&&videoCue.test(s)&&/(?:fps|плавн|интерполяц|частот|кадр|smooth|frame.?rate|interpolat)/iu.test(s))return 'interpolate';
 if(/^(?:увелич(?:ь|ьте|ить|ил[аи]?)|улучш(?:и|ите|ить|ил[аи]?)|повыс(?:ь|ьте|ить|ил[аи]?)|апскейл|upscale|enhance|improve|increase)\s+/iu.test(s)&&(imageCue.test(s)||/(?:разрешени|качество|resolution)/iu.test(s)))return 'upscale';
 if(/^(?:сдела(?:й|йте|ть|л[аи]?)|make)\s+/iu.test(s)&&imageCue.test(s)&&/(?:ч[её]т[кч]|качественнее|более\s+качествен|выше\s+разрешени|sharper|higher\s+resolution)/iu.test(s))return 'upscale';
 if(/^(?:анимиру(?:й|йте)|анимирова(?:ть|л[аи]?)|animate)\s+/iu.test(s)&&imageCue.test(s))return 'video';
 if(/^(?:измени(?:те|ть|л[аи]?)?|отредактиру(?:й|йте)|отредактирова(?:ть|л[аи]?)|передела(?:й|йте|ть|л[аи]?)|обработа(?:й|йте|ть|л[аи]?)|убер(?:и|ите)|убрать|убрал[аи]?|добав(?:ь|ьте|ить|ил[аи]?)|edit|modify|remove|replace|add)\s+/iu.test(s)&&imageCue.test(s))return 'edit';
 const label=/^(изображение|фото|картинка|image|picture|photo|видео|ролик|video)\s*:\s*\S/iu.exec(s);if(label)return /^(?:видео|ролик|video)$/iu.test(label[1])?'video':'image';
 const m=creation.exec(s);
 if(m){
   if(/^(?:(?:мне|для\s+меня|пожалуйста)\s+)*(?:из|на\s+основе|from)\s+.{1,120}(?:фото|картинк|изображени|picture|image|photo).{0,80}(?:видео|ролик|анимаци|video|animation)/iu.test(m[1]))return 'video';
   if(/^(?:(?:мне|для\s+меня|пожалуйста|a|an|the|me)\s+)*(?:расшифровк[ау]|транскрипци[юя]|transcription)/iu.test(m[1])&&audioCue.test(m[1]))return 'transcription';
   if(/^(?:(?:мне|для\s+меня|пожалуйста|a|an|the|me)\s+)*(?:аудио|аудиозапис[ьи]|голосов(?:ое|ую)|озвучк[ау]|реч[ьи]|audio|speech)(?=$|[\s,:.!?])/iu.test(m[1]))return 'speech';
   const target=targetNoun(m[1]);if(target)return target;
   if(/^(?:нарису(?:й|йте)|нарисова(?:ть|л[аи]?)|draw)\s+/iu.test(s)&&!blockedLead.test(m[1])&&!/(?:\b(?:html|css|svg|ascii|code)\b|(?:^|\s)код(?:$|[\s,:.!?])|график|диаграмм|формул)/iu.test(m[1]))return 'image';
   return null;
 }
 return null;
}
export function mediaCompound(prompt){
 // A second explicit action must remain a real multi-stage task, not disappear
 // into CLIP's prompt. Ignore "and" linking scene objects.
 const s=String(prompt||'').replace(/[«“"][^»”"\n]*[»”"]/gu,'');
 return /(?:затем|потом|после\s+этого|(?:^|[\s,;])then\s+|(?:^|[\s,;])and\s+then\s+)/iu.test(s)||
 /(?:[.!?;]\s*|(?:^|[,;\s])и\s+|(?:^|[,;\s])and\s+)(?:реши|объясни|проанализируй|напиши|проверь|опиши|расскажи|создай|сгенерируй|сделай|нарисуй|озвучь|прочитай|отредактируй|улучши|увеличь|распознай|расшифруй|solve|explain|analyze|write|verify|describe|generate|create|draw|make|edit|transcribe|read\s+aloud)(?=$|[\s,:.!?])/iu.test(s);
}
export const FILE_MEDIA_TASKS=new Set(['edit','upscale','ocr','transcription','interpolate']);
export function directMediaIntent(input,{allowPlanOnly=false}={}){
 if(!['quick','deep'].includes(input?.mode)||(!allowPlanOnly&&input.planOnly===true)||typeof input.prompt!=='string')return null;
 const prompt=latestMediaPrompt(input),task=explicitMediaIntent(prompt);
 if(!task)return null;
 if(['image','video'].includes(task)&&Array.isArray(input.selectedFiles)&&input.selectedFiles.length&&!input.mediaAttachment)return null;
 if(task==='speech'){const speech=speechRequestDetails(prompt);if(!speech?.literal||speech.compound)return null;}else if(mediaCompound(prompt))return null;
 // Legacy quick callers attach a prepared JPEG. The current client supplies
 // only a fresh original attachment reference; prior context never turns
 // an otherwise textual generation into an edit.
 if(task==='image'&&(input.mediaAttachment?.kind==='image'||(!input.userPrompt&&input.image)))return 'edit';
 return task;
}

const extOf=name=>String(name||'').split('.').at(-1).toLowerCase();
const extKinds={image:new Set(['png','jpg','jpeg','webp','heic','heif','gif','bmp']),video:new Set(['mp4','mov','webm']),audio:new Set(['wav','mp3','m4a','aac','ogg','flac'])};
const attachmentError=message=>Object.assign(Error(message),{status:400});
// Explicit composer options are read only from the latest user request, never
// historical text, OCR, attached documents, or a language model's plan.
export function directMediaPayload(input,task){
 const description=latestMediaPrompt(input);
 let prompt=task==='speech'?explicitSpeechText(description):description;
 const options={};
 if(task==='speech')options.speechCompare=speechRequestDetails(description)?.comparison===true;
 if(['image','edit','video'].includes(task)){
   prompt=description.replace(/^создай\s+(?:изображение|видео)\s*[:：]\s*/iu,'').trim();
   if(!prompt)throw attachmentError('Укажите, что нужно создать.');
 }
 if(task==='upscale'){
   const scale=/^улучши\s+фото\s*\(\s*([24])\s*[×xх]\s*\)/iu.exec(description);
   if(scale)options.scale=Number(scale[1]);
 }
 if(task==='transcription'){
   const language=/^распознай\s+речь\s*\(\s*(?:язык|language)\s*:\s*([^()]+)\)/iu.exec(description);
   if(language){
     const value=language[1].trim().toLowerCase();
     if(!['auto','ru','en'].includes(value))throw attachmentError('Выберите автоопределение языка, русский или английский.');
     options.language=value;
   }
 }
 return {...input,...options,prompt};
}
export function validateWorkflowMediaInput(input){
 if(input.userPrompt!==undefined&&(typeof input.userPrompt!=='string'||!input.userPrompt.trim()||input.userPrompt.length>4000||!input.prompt.startsWith(input.userPrompt)))throw attachmentError('Исходный запрос не соответствует началу задания.');
 const ref=input.mediaAttachment,count=input.mediaAttachmentCount;
 if(count!==undefined&&(!Number.isInteger(count)||count<0||count>4||(ref&&count!==1)))throw attachmentError('Некорректное число медиавложений.');
 if(ref===undefined)return;
 if(!ref||typeof ref!=='object'||Array.isArray(ref)||!['library','project','chat'].includes(ref.storage)||typeof ref.name!=='string'||ref.name.length>160||!ref.name||ref.name!==ref.name.trim()||ref.name.startsWith('.')||/[\\/:*?"<>|\u0000-\u001f]/.test(ref.name)||!Object.hasOwn(extKinds,ref.kind)||!extKinds[ref.kind].has(extOf(ref.name))||!Number.isSafeInteger(ref.size)||ref.size<1||ref.size>100*1024*1024)throw attachmentError('Некорректное медиавложение.');
 if(ref.storage==='library'&&(typeof ref.category!=='string'||ref.category.length>100||/[\\/:*?"<>|\u0000-\u001f]/.test(ref.category)||['.','..'].includes(ref.category)))throw attachmentError('Некорректная категория медиавложения.');
 if(ref.storage==='chat'&&(typeof ref.chatId!=='string'||!/^[A-Za-z0-9_-]{1,80}$/.test(ref.chatId)||String(ref.projectId||'')!==String(input.projectId||'')))throw attachmentError('Некорректное вложение чата.');
 if(ref.storage==='project'&&(typeof ref.projectId!=='string'||!/^[A-Za-z0-9_-]{1,80}$/.test(ref.projectId)||ref.path!=='Attachments/'+ref.name||ref.projectId!==input.projectId||ref.size>20*1024*1024||ref.kind==='audio'))throw attachmentError('Некорректное медиавложение проекта.');
}
export function workflowMediaSource(input,task){
 const ref=input.mediaAttachment,expected=['edit','upscale','ocr'].includes(task)?['image']:task==='transcription'?['audio','video']:task==='interpolate'?['video']:[];
 if(!expected.length){
   if(task==='video'&&(ref?.kind==='image'||(!input.userPrompt&&input.image)))throw attachmentError('Локальный видеорежим пока создаёт ролики по описанию, а не анимирует исходное фото.');
   if((task==='image'||task==='video')&&Number(input.mediaAttachmentCount||0)>1)throw attachmentError('Для медиазадачи прикрепите один исходный файл или отправьте только текст.');
   if((task==='image'||task==='video')&&ref)throw attachmentError('Для генерации по тексту отправьте описание без неподходящего исходного медиа.');
   return null;
 }
 if(Number(input.mediaAttachmentCount||0)>1)throw attachmentError('Для этой операции прикрепите только один исходный файл.');
 if(ref){
   if(!expected.includes(ref.kind))throw attachmentError('Для этой операции нужен исходный файл: '+(expected.includes('image')?'изображение':expected.includes('audio')?'аудио или видео':'видео')+'.');
   let extension=extOf(ref.name);if(extension==='jpeg')extension='jpg';
   if(expected.includes('image')&&!['png','jpg','webp'].includes(extension)){
     if(input.image)return {extension:'jpg',preparedImage:true,ref};
     throw attachmentError('Исходное изображение должно иметь формат PNG, JPEG или WebP.');
   }
   return {extension,ref};
 }
 // Backward compatibility with previously prepared image payloads. The
 // explicit current-client source reference prevents historical images being
 // silently mistaken for an original selected now.
 if(!input.userPrompt&&expected.includes('image')&&input.image)return {extension:'jpg',preparedImage:true};
 throw attachmentError('Для этой операции прикрепите исходный '+(expected.includes('image')?'PNG, JPEG или WebP':expected.includes('audio')?'аудиофайл или видео':'видеофайл MP4, MOV или WebM')+'.');
}
