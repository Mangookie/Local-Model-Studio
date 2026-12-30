import {modelResource} from './model-resource.mjs';

// A model is not interchangeable merely because it has the same media kind.
// IDs below identify tested local engines; workers enforce their own resource
// admission as a second check immediately before loading weights.
const general=['qwen3.5:4b','qwen3.5:9b'];
const coder=['qwen2.5-coder:7b','qwen2.5-coder:14b'];
const checkpoints=['DreamShaper_8_pruned.safetensors','Realistic_Vision_V6.0_NV_B1.safetensors'];
const onnx='sd15-onnx-dml',qwenImage='qwen_image_2.1_turbo_int8_convrot.safetensors';
const fixed={upscale:['realesrgan-x4plus'],speech:['silero-ru'],transcription:['whisper-small'],video:['animatediff'],interpolate:['rife-v4'],ocr:['pp-ocrv5-mobile-ru']};
const knownText=[...general,...coder,'qwen3.5:0.8b','qwen2.5-coder:1.5b','gemma4:12b-it-q4_K_M','gpt-oss:20b','qwen3.8:27b-q2','qwen4:35b-a3b'];
const knownKind=id=>knownText.includes(id)?'chat':[...checkpoints,onnx,qwenImage].includes(id)?'image':Object.keys(fixed).find(k=>fixed[k].includes(id));
const fail=(message,status=503)=>Object.assign(new Error(message),{status,code:'LOCAL_MODEL_ROUTING'});
const textTasks=new Set(['chat','code','vision','agent']);
const lastUser=input=>Array.isArray(input.messages)?input.messages.filter(m=>m?.role==='user').at(-1):null;
const promptOf=input=>String(lastUser(input)?.content??input.userPrompt??input.prompt??'').trim();
const has=(x)=>Array.isArray(x)?x.length>0:!!x;
function contextSensitive(input){
 return !!(input.reasoning||input.requireTools||input.agentDialogContext||input.personaDesign||input.agentCallSummary||input.projectId||input.webEnabled||input.webSearch||input.format||input.schema||input.visualIntent||input.fileText||input.file||input.filename||input.mediaAttachment||has(input.selectedFiles)||has(input.attachmentRefs)||has(input.attachments)||has(input.webSources)||has(input.sources)||has(input.tools)||has(input.context?.files)||has(input.context?.attachments)||Number(input.max_tokens)>1024||(input.messages||[]).filter?.(m=>m?.role==='assistant'||m?.role==='user')?.length>1);
}
const greeting=/^(?:привет(?:ик)?|здравствуй(?:те)?|доброе утро|добрый (?:день|вечер)|спокойной ночи|спасибо(?: большое)?|благодарю|пока|до свидания|hello|hi|hey|good (?:morning|evening|night)|thanks(?: a lot)?|thank you|bye)[!.?…\s]*$/iu;
const tinyTransform=/^(?:(?:исправь (?:опечатки|орфографию)|поставь знаки препинания|перепиши (?:строчными|прописными|заглавными) буквами|переведи (?:на русский|на английский)|translate (?:to|into) (?:english|russian)|(?:correct|fix) (?:the )?(?:spelling|typos)|(?:convert|change) (?:to|into) (?:upper|lower)case)\s*[:—-]\s*)([\p{L}\p{M} ,.!?'’«»\-]{1,80})$/iu;
const simpleCode=/^(?:напиши|покажи|write|show)(?:\s+(?:мне|a|an))?\s+(?:программу|пример|код|program|example|code)\s+(?:на|in)\s+(?:python|javascript|typescript|c#)\s*[:—,\-]?\s*(?:hello world|вывод\s+[«"']?hello world[»"']?|(?:print|output)\s+[«"']?hello world[»"']?)[.!\s]*$/iu;
const visionCoarse=/^(?:(?:какого цвета|what color is)\s+(?:фон|стена|круг|квадрат|background|wall|circle|square)\s*[?!.]*|(?:назови|name)\s+(?:главный цвет|the dominant color)\s*[?!.]*)$/iu;
const fineVision=/(?:прочит|распозна|букв|текст|формул|уравнен|математ|надпис|сколько|детал|лиц[оа]|read|ocr|text|formula|equation|details|count|face)/iu;
const complex=/(?:реши|докажи|вычисл|уравнен|интеграл|график|формул|математ|алгоритм|рефактор|исправь\s+(?:код|ошибк)|отлад|security|debug|solve|prove|calculate|integral|equation|algorithm|refactor|formula|analy[sz]e|анализ|объясни|пошаг|подробн|(?:медицин|финанс|юридич|diagnos|medical|legal|financial)|[=^{}\[\]<>\\`])/iu;
// Text endpoints may use this classifier without authorizing any media action.
export function localTextTask(input={}){
 const p=promptOf(input);if(input.requireVision===true||(Array.isArray(input.messages)&&input.messages.some(m=>has(m?.images))))return 'vision';
 return /(?:напиши|создай|покажи|исправь|проверь|объясни|оптимизируй|write|create|show|fix|review|explain|optimi[sz]e)\s+.{0,48}(?:код(?:а|ом)?(?=$|[\s,.!?:;])|скрипт|функци|программ|алгоритм|\bcode\b|\bscript\b|\bfunction\b|\bprogram\b|\balgorithm\b)|(?:рефактор|отлад|debug|refactor|код на|code in)/iu.test(p)?'code':'chat';
}
export function classifyLocalTask(task,input={}){
 const p=promptOf(input),images=!!(input.requireVision||input.image||(input.messages||[]).some?.(m=>has(m?.images)));
 if(input.quality==='quality'||input.priority==='quality'||input.reasoning||task==='agent'||input.requireTools)return 'complex';
 if(task==='vision'||images){return task==='vision'&&!contextSensitive(input)&&!fineVision.test(p)&&visionCoarse.test(p)&&(!input.messages||input.messages.filter(m=>m.role==='user').length<=1)?'coarse-vision':'complex'}
 if(contextSensitive(input)||complex.test(p)||p.length>180||p.includes('\n'))return 'complex';
 if(task==='chat'&&(greeting.test(p)||tinyTransform.test(p)))return 'simple-chat';
 if(task==='code'&&simpleCode.test(p))return 'simple-code';
 return 'standard';
}
function mediaCompatible(m,task,input){
 if(task==='video')return m.id==='animatediff';
 if(task==='edit')return m.id!==onnx&&m.id!==qwenImage;
 if(task==='image'&&m.id===onnx)return !input.file&&!input.verifiedMediaBytes&&(input.width??512)===512&&(input.height??512)===512;
 return true;
}
function eligibility(m,task,input,freeGiB,{explicit=false}={}){
 if(!m||m.installed!==true||m.resource?.available===false||m.available===false||['failed','error'].includes(m.validation?.state))return false;
 const kind=m.kind||knownKind(m.id),expected=textTasks.has(task)?'chat':task==='edit'?'image':task;
 if(kind!==expected)return false;
 if(textTasks.has(task)){
  const vision=task==='vision'||input.requireVision===true,tools=task==='agent'||input.requireTools===true;
  if(vision&&(!m.capabilities?.includes('vision')||m.visionResource?.available===false))return false;
  if(tools&&m.supportsTools!==true&&!m.capabilities?.includes('tools'))return false;
  return modelResource(m.id,freeGiB,{vision}).available;
 }
 if(!mediaCompatible(m,task,input))return false;
 if(m.id===onnx&&!explicit&&m.validation?.state!=='passed')return false;
 return true;
}
// Token-normalized engine time for a comparable short text workload. Never
// compare queue time, partial responses, long prompts, or mixed media durations.
// The caller passes only bounded metadata, never conversation contents.
export function comparableLatency(model,metrics,{task='chat'}={}){
 if(task!=='chat'&&task!=='code')return null;
 const samples=[];
 for(const row of (Array.isArray(metrics)?metrics:[]).slice(0,100)){
  if(row?.state!=='done'||row.model!==model||row.kind!=='chat')continue;
  const m=row.metrics,u=m?.usage;
  if(!u||u.partial||m.stages?.length||!Number.isFinite(u.inputTokens)||u.inputTokens<4||u.inputTokens>160||!Number.isFinite(u.outputTokens)||u.outputTokens<4||u.outputTokens>80||!Number.isFinite(u.generationMs)||u.generationMs<=0||!Number.isFinite(u.promptEvalMs)||u.promptEvalMs<0||!Number.isFinite(u.engineLoadMs)||u.engineLoadMs<0||Number(u.cachedInputTokens||0)>u.inputTokens*.2)continue;
  // Standardized cold/warm mix is *not* compared: current server unloads
  // weights for ordinary tasks, so a warm sample isn't predictive of load.
  if(u.engineLoadMs<500)continue;
  samples.push(u.engineLoadMs+u.promptEvalMs/u.inputTokens*64+u.generationMs/u.outputTokens*24);
 }
 if(samples.length<3)return null;samples.sort((a,b)=>a-b);return {medianMs:samples[Math.floor(samples.length/2)],samples:samples.length};
}
function pickMeasured(models,metrics,task){
 const first=models[0];if(!first)return {model:null};const baseline=comparableLatency(first.id,metrics,{task});if(!baseline)return {model:first};
 let best={model:first,latency:baseline};for(const model of models.slice(1)){const l=comparableLatency(model.id,metrics,{task});if(l&&l.medianMs<best.latency.medianMs*.85)best={model,latency:l}}
 return best.model!==first?{...best,measured:true}: {model:first};
}
export function selectLocalModel({task='chat',input={},catalog=[],freeGiB=0,metrics=[]}={}){
 if(!textTasks.has(task)&&task!=='image'&&task!=='edit'&&!Object.hasOwn(fixed,task))throw fail('Неизвестный тип задачи.',400);
 const inv=Array.isArray(catalog)?catalog:[],complexity=classifyLocalTask(task,input),explicit=typeof input.model==='string'&&input.model!==''&&input.model!=='auto';
 const find=id=>inv.find(m=>m.id===id),eligible=(id,opts)=>{const m=find(id);return eligibility(m,task,input,freeGiB,opts)?m:null};
 let selected,mode='automatic',reason='',measured,explicitExecution;
 if(explicit){if(task==='video'&&checkpoints.includes(input.model)){const checkpoint=find(input.model);if(eligibility(checkpoint,'image',input,freeGiB,{explicit:true})&&eligible('animatediff',{explicit:true})){selected=eligible('animatediff',{explicit:true});explicitExecution=checkpoint.id}}else selected=eligible(input.model,{explicit:true});if(!selected)throw fail('Выбранная модель недоступна, не подходит для задачи или не помещается в память. Автоматическая замена ручного выбора отключена.',find(input.model)?503:400);mode='explicit';reason='Сохранён ваш выбор модели.'}
 else if(textTasks.has(task)){
  const preferred=typeof input.defaultModel==='string'?eligible(input.defaultModel):null;
  const quality=input.quality==='quality'||input.priority==='quality';
  let ids;
  if(task==='agent')ids=['qwen3.5:4b','qwen3.5:9b','qwen2.5-coder:7b'];
  else if(task==='code')ids=complexity==='simple-code'?['qwen2.5-coder:1.5b',...coder]:(quality||complexity==='complex')?coder.slice().reverse():coder;
  else if(task==='vision')ids=complexity==='coarse-vision'?['qwen3.5:0.8b',...general]:(quality||complexity==='complex')?general.slice().reverse():general;
  else ids=complexity==='simple-chat'?['qwen3.5:0.8b',...general]:quality?general.slice().reverse():general;
  const narrow=['simple-chat','simple-code','coarse-vision'].includes(complexity);
  // Do not lower the user's baseline on ambiguous or context-sensitive tasks.
  const order=[...(preferred&&!narrow&&!quality?[preferred.id]:[]),...ids,...(preferred&&(narrow||quality)?[preferred.id]:[])];
  const candidates=[...new Set(order)].map(id=>eligible(id)).filter(Boolean);
  const choice=narrow&&task!=='vision'?pickMeasured(candidates,metrics,task):{model:candidates[0]};selected=choice.model;measured=choice.measured;
  reason=measured?'По сопоставимым замерам выбрана модель с меньшим расчётным временем обработки.':narrow?'Короткий самостоятельный запрос: подходит облегчённая модель.':'Сохранена модель для полноценного ответа; запрос не отнесён к простым.';
 }else{
  const photo=/фото|фотореал|photoreal|realistic|portrait|портрет/iu.test(promptOf(input)),quality=input.quality==='quality'||input.priority==='quality';
  const ids=task==='image'?(photo?[checkpoints[1],checkpoints[0]]:quality?checkpoints:[onnx,...checkpoints]):task==='edit'?[checkpoints[1],checkpoints[0]]:fixed[task];
  const order=[...(typeof input.defaultModel==='string'?[input.defaultModel]:[]),...ids];selected=[...new Set(order)].map(id=>eligible(id)).find(Boolean);
  reason='Выбрана установленная специализированная модель для этой операции; параметры качества сохранены.';
 }
 if(!selected)throw fail(textTasks.has(task)?'Подходящая модель нужного качества или возможностей недоступна. Освободите память либо явно выберите установленную альтернативу.':'Подходящая модель для этой операции недоступна.');
 const execution=task==='video'?(explicitExecution||checkpoints.map(find).find(m=>eligibility(m,'image',input,freeGiB))?.id):selected.id;
 if(!execution)throw fail('Для видео недоступна совместимая базовая модель изображения.');
 return {model:selected,executionModel:execution,complexity,mode,reason,...(measured?{measured:true}:{})};
}
