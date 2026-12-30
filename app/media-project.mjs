import crypto from 'node:crypto';
import {explicitMediaIntent, latestMediaPrompt} from './media-intent.mjs';
import {speechRequestDetails} from './speech-text.mjs';

const builtinModels=[
 {id:'DreamShaper_8_pruned.safetensors',label:'DreamShaper 8',kind:'image'},
 {id:'Realistic_Vision_V6.0_NV_B1.safetensors',label:'Realistic Vision V6',kind:'image'},
 {id:'qwen_image_2.1_turbo_int8_convrot.safetensors',label:'Qwen-Image 2.1 Turbo',kind:'image'},
 {id:'animatediff',label:'AnimateDiff',kind:'video'}
];
const knownVoices=[
 {id:'aidar',label:'Айдар',aliases:['айдара','айдаром']},
 {id:'eugene',label:'Евгений',aliases:['евгения','евгением']},
 {id:'baya',label:'Бая',aliases:['байя','баю','байю','баей','баёй','байей','байёй','баи','байи']},
 {id:'xenia',label:'Ксения 1',aliases:['ксения','ксении','ксению','ксенией']},
 {id:'kseniya',label:'Ксения 2',aliases:['ксюша','ксюшу','ксюшей']}
];
const fail=(message,status=400)=>Object.assign(new Error(message),{status,mediaProjectSafe:true});
function publicFailure(error){
 if(error?.mediaProjectSafe)return String(error.message).slice(0,600);
 const message=String(error?.message||'');
 if(Number.isInteger(error?.status)&&error.status>=400&&error.status<600&&!error.cmd&&!error.stderr&&!error.stdout&&message.length<=600&&!/[\r\n]|[A-Za-z]:[\\/]|(?:^|\s)\/(?:tmp|home|var|mnt|Users)\//u.test(message))return message;
 return 'Не удалось выполнить этап локального медиапроекта. Проверьте доступность выбранного инструмента.';
}
const norm=s=>String(s||'').trim().normalize('NFKC').toLowerCase().replace(/ё/g,'е');
const unquote=s=>String(s||'').trim().replace(/^[«“"'']+|[»”"'']+$/gu,'').trim();
const quoted=/«[^»\r\n]*»|“[^”\r\n]*”|"[^"\r\n]*"/gu;
const invisible=s=>String(s||'').replace(quoted,m=>' '.repeat(m.length));
// A quoted model or voice name immediately following an explicit selector is
// an option, but ordinary quotations are literal creative/narration content.
function selectorMask(value){const s=String(value||'');return s.replace(quoted,(m,at)=>{const lead=s.slice(Math.max(0,at-60),at);return /(?:модел(?:ь|ью|и)|checkpoint|model|голос(?:ом)?|voice|используй|используя|use|using|с\s+помощью)\s*[:=]?\s*$/iu.test(lead)?' '+m.slice(1,-1)+' ':' '.repeat(m.length);});}
const wordBoundary=(s,i,len)=>!(/[\p{L}\p{N}_]/u.test(s[i-1]||'')||/[\p{L}\p{N}_]/u.test(s[i+len]||''));
const includesName=(s,name)=>{const a=norm(s),b=norm(name);if(!b)return false;let i=-1;while((i=a.indexOf(b,i+1))>=0){if(wordBoundary(a,i,b.length))return true;}return false};
const videoCue=/(?:ролик|видео|клип|анимаци|video|clip|animation|movie)/iu;
const imageCue=/(?:изображени|иллюстраци|картинк|постер|image|illustration|poster)/iu;
const voiceCue=/(?:озвуч|голос|диктор|аудиодорожк|звуков(?:ая|ой|ую)\s+дорожк|voice[\s-]*over|narrat|voice|spoken|speech|audio\s+track)/iu;
const musicCue=/(?:фонов(?:ая|ую|ой)\s+музык|саундтрек|background\s+music|soundtrack)/iu;
const imageAction=/(?:создай|сделай|сгенерируй|нарисуй|подготовь|generate|create|draw|make)\s+(?:(?:отдельн\p{L}*|дополнительн\p{L}*|мне|a|an|the|separate|additional)\s+){0,3}(?:изображени[еяю]|иллюстраци[юяи]|картинк[ауи]|постер|image|illustration|poster)(?=$|[\s,:.!?])/iu;
const sceneMarkers=/(?<![\p{L}\p{N}])(?:сцена|scene)\s+(\d+)\s*(?:\(\s*(\d+(?:[.,]\d+)?)\s*(?:сек(?:унд[уы]?|\.?)?|s(?:ec(?:onds?)?)?)\s*\)\s*)?[:：]/giu;
const assembleCue=/(?:собери|смонтируй|монтаж|объедини|единый\s+mp4|в\s+один\s+файл|combine|assemble|mux|single\s+mp4|final\s+mp4)/iu;
const creationCue=/^(?:(?:смотри|слушай|так|а\s+еще|а\s+ещё|look|okay)\s*[,:\s]+)?(?:(?:пожалуйста|please)\s*[,:\s]+)?(?:(?:я\s+хочу|мне\s+(?:нужен|нужно|надо)|можешь|можете|can\s+you|could\s+you|i\s+want\s+(?:you\s+to)?|i\s+need)\s*[,]?\s*)?(?:чтобы\s+(?:ты|вы)\s+)?(?:созда\p{L}*|сдела\p{L}*|сгенериру\p{L}*|сними|подготов\p{L}*|create|make|generate|produce|render)(?=$|[\s,:])/iu;
const negativeVoice=/(?:без\s+(?:озвуч\p{L}*|голос\p{L}*|диктор\p{L}*|звук\p{L}*|ауди\p{L}*|закадров\p{L}*)|(?:no|without)\s+(?:voice(?:over)?|narration|speech|audio|sound))/iu;

function hasVideoCreation(prompt){
 const p=latestMediaPrompt({prompt}).trim(),i=invisible(p);
 const intent=explicitMediaIntent(p);if(intent==='video')return true;if(intent)return false;
 if(!creationCue.test(i))return false;
 const target=i.replace(creationCue,'').replace(/^\s*(?:мне|для\s+меня|me|a|an|the)\s+/iu,'').trim().slice(0,100);
 return videoCue.test(target)&&!/(?:промпт|описание|инструкци|пример|код|сценарий|план|prompt|description|instructions|code|script|plan|example)(?=$|[\s,:.!?])/iu.test(target.split(videoCue)[0]);
}
export function isMediaProjectRequest(prompt){
 const p=latestMediaPrompt({prompt}),s=invisible(p);
 return hasVideoCreation(p)&&((voiceCue.test(s)&&!negativeVoice.test(s))||imageAction.test(s)||assembleCue.test(s)||musicCue.test(s)||[...s.matchAll(sceneMarkers)].length>=2);
}
function matchedNumber(s,regex){const m=regex.exec(s);return m?Number(m[1].replace(',','.')):undefined}
function modelOptions(catalog){
 return (Array.isArray(catalog)?catalog:builtinModels).filter(m=>m&&['image','video'].includes(m.kind)&&typeof m.id==='string').map(m=>{
  const id=m.id.replace(/\.safetensors$/i,''),aliases=[m.id,m.label,id,id.replace(/[_-]/g,' ')].filter(Boolean);
  if(/^DreamShaper/i.test(m.id))aliases.push('DreamShaper','DreamShaper 8','дримшейпер','дримшейпер 8');
  if(/^Realistic_Vision/i.test(m.id))aliases.push('Realistic Vision','RealisticVision','реалистик вижн');
  if(/^qwen_image/i.test(m.id))aliases.push('Qwen Image','Qwen-Image','Qwen Image Turbo');
  return {...m,aliases};
 });
}
function resolveModel(name,catalog,video){
 const n=norm(unquote(name)),models=modelOptions(catalog);
 const found=models.find(m=>m.aliases.some(a=>norm(a)===n));
 if(!found)throw fail('Запрошенная модель не найдена: '+unquote(name).slice(0,80));
 if(found.installed===false)throw fail('Запрошенная модель не установлена: '+found.label,503);
 if(video&&found.kind==='image'&&(found.workflow==='qwen-image21'||/^qwen_image/i.test(found.id)))throw fail('Эта модель изображений не поддерживает локальную генерацию видео: '+found.label);
 if(!video&&found.kind!=='image')throw fail('Для изображения требуется модель изображений: '+found.label);
 return found;
}
function extractModel(s,catalog,video){
 // Recognize explicit names regardless of word case, but do not use labels inside quotes or models intended for another operation.
 const entries=modelOptions(catalog), explicit=[
  /(?:модел(?:ь|ью|и)|checkpoint|model)\s*[:=]\s*([^\n,;.!?]{1,100})/iu,
  /(?:модел(?:ь|ью)|checkpoint|model)\s+([A-Za-zА-Яа-яЁё0-9][A-Za-zА-Яа-яЁё0-9_.-]*(?:\s+[A-Za-z0-9_.-]+){0,3})(?=$|[,;.!?\n]|\s+(?:для|of|for|на|с|и|and)(?=$|\s))/iu,
  /(?:используй|используйте|use)\s+(?:модел(?:ь|ью)\s+|model\s+)?([A-Za-z0-9][A-Za-z0-9_.-]*(?:\s+[A-Za-z0-9_.-]+){0,3})\s+(?:для|for)\s+(?:создани[яе]\s+|генераци[ию]\s+|generation\s+of\s+)?(?:видео|ролика|video|clip|изображения|картинки|image|illustration)/iu
 ];
 let candidates=[];
 for(const m of entries)for(const alias of m.aliases.sort((a,b)=>b.length-a.length)){
   if(includesName(s,alias)){candidates.push({entry:m,name:alias});break;}
 }
 const incompatible=candidates.filter(c=>c.entry.kind==='video'&&!video);
 let selected=candidates.filter(c=>c.entry.kind==='image');
 if(selected.length>1)throw fail('Указано несколько моделей для одной генерации; выберите одну.');
 const marker=explicit.map(re=>re.exec(s)).find(Boolean)??/(?:с\s+помощью|using|используя|via)\s+([A-Z][A-Za-z0-9_.-]*(?:\s+[A-Z0-9][A-Za-z0-9_.-]*){0,3})(?=$|[,;.!?\s])/u.exec(s);
 if(marker){
  const wanted=unquote(marker[1]).replace(/\s+(?:для|for|для\s+создания|на|с|and|и)(?=$|\s).*$/iu,'').trim();
  if(wanted&&!candidates.some(c=>includesName(wanted,c.name))){
   // Bare generic descriptions ('модель изображения') are not model identifiers.
   if(!/^(?:видео|изображени[еяю]|картинк[аиу]|video|image|генерации|generation|local|локальн\p{L}*)$/iu.test(wanted))resolveModel(wanted,catalog,video);
  }
 }
 if(incompatible.length)throw fail('Модель '+incompatible[0].entry.label+' не предназначена для изображения.');
 const result={};
 if(selected.length){const m=resolveModel(selected[0].name,catalog,video);result.model=m.id}
 if(video&&candidates.some(c=>c.entry.kind==='video')){const m=resolveModel(candidates.find(c=>c.entry.kind==='video').name,catalog,true);result.videoEngine=m.id}
 return result;
}
function parseNumericOptions(prompt,video){
 const s=selectorMask(prompt);
 const result={};
 const dur=matchedNumber(s,/(?:длительност(?:ь|ью)|продолжительност(?:ь|ью)|duration|length)\s*[:=]?\s*(\d+(?:[.,]\d+)?)\s*(?:сек(?:унд[уы]?|\.?)?|s(?:ec(?:onds?)?)?)(?![\p{L}])/iu)??matchedNumber(s,/(?<![\p{L}\p{N}])(\d+(?:[.,]\d+)?)\s*(?:сек(?:унд[уы]?|\.?)?|s(?:ec(?:onds?)?)?)(?![\p{L}])/iu);
 const fps=matchedNumber(s,/(?<![\p{L}\p{N}])(\d+)\s*(?:fps|кадр(?:ов|а)?\s*(?:\/|в)\s*(?:сек(?:унду)?|с)(?![\p{L}]))/iu)??matchedNumber(s,/(?:fps|частот(?:а|ой)\s+кадров)\s*[:=]\s*(\d+)/iu);
 const size=/(?<!\d)(\d{2,4})\s*[xх×*]\s*(\d{2,4})(?!\d)/iu.exec(s);
 const seed=matchedNumber(s,/(?:\bseed\b|сид|зерно)\s*[:=]?\s*(-?\d+(?:[.,]\d+)?)/iu);
 if(video&&dur!==undefined)result.duration=dur;
 if(video&&fps!==undefined)result.fps=fps;
 if(size){result.width=Number(size[1]);result.height=Number(size[2]);}
 if(seed!==undefined)result.seed=seed;
 return result;
}
export function parseRenderOptions(prompt,{video=false,catalog}={}){
 const s=selectorMask(prompt);return {...parseNumericOptions(prompt,video),...extractModel(s,catalog,video)};
}
function explicitlyAssignedModel(prompt,catalog,video){
 const s=selectorMask(prompt),wanted=video?/(?:видео|ролика|video|clip)/iu:/(?:изображения|картинки|иллюстрации|image|illustration)/iu;
 const matches=[];for(const m of s.matchAll(/(?:используй(?:те)?|используя|use|using|с\s+помощью)\s+(?:модел(?:ь|ью)\s+|model\s+)?((?:(?!\s+(?:для|for)\s+|[.!?]\s)[^,;\n]){1,100})\s+(?:для|for)\s+(?:создани[яе]\s+|генераци[ию]\s+|generation\s+of\s+)?(видео|ролика|video|clip|изображения|картинки|иллюстрации|image|illustration)(?=$|[,;.!?\s])/giu)){if(wanted.test(m[2]))matches.push(m[1].trim());}
 // A single imperative can assign two tools in either order:
 // "используй Баю для озвучки и Realistic Vision для видео".
 for(const m of s.matchAll(/(?:для\s+(?:озвуч\p{L}*|голос\p{L}*|видео|изображения|картинки)|for\s+(?:narration|voiceover|speech|video|image))\s*[,;]?\s+(?:и|and)\s+(?:используй(?:те)?\s+|use\s+)?(?:модел(?:ь|ью)\s+|model\s+)?((?:(?!\s+(?:для|for)\s+|[.!?]\s)[^,;\n]){1,100})\s+(?:для|for)\s+(?:создани[яе]\s+|генераци[ию]\s+|generation\s+of\s+)?(видео|ролика|video|clip|изображения|картинки|иллюстрации|image|illustration)(?=$|[,;.!?\s])/giu)){if(wanted.test(m[2]))matches.push(m[1].trim());}
 if(!matches.length)return null;
 const found=matches.map(name=>resolveModel(name,catalog,video));if(new Set(found.map(m=>m.id)).size!==1)throw fail('Указано несколько моделей для одной генерации; выберите одну.');return found[0];
}
function voiceOptions(voices){
 const entries=[];
 const groups=Array.isArray(voices)?voices:voices?.groups??voices?.packages??[];
 for(const g of groups){
  if(g?.voices){for(const v of g.voices)entries.push(v);}
  else if(g?.id)entries.push(g);
  else if(g?.range){for(let i=g.range.start;i<=g.range.end;i++)entries.push({id:g.range.prefix+i,label:g.range.labelPrefix+' '+String(i+1).padStart(3,'0')});}
 }
 if(!voices){entries.push(...knownVoices);for(let i=0;i<118;i++)entries.push({id:'en_'+i,label:'English '+String(i+1).padStart(3,'0'),aliases:['Английский '+String(i+1).padStart(3,'0')]})}
 return entries.filter(v=>typeof v.id==='string').map(v=>{
  const base=(knownVoices.find(k=>k.id===v.id)?.aliases||[]),label=String(v.label||'').split(' · ')[0];
  const aliases=[v.id,label,...base,...(v.aliases||[])];
  if(/^en_\d+$/u.test(v.id)){const n=Number(v.id.slice(3))+1;aliases.push('English '+n,'Английский '+n,'English '+String(n).padStart(3,'0'),'Английский '+String(n).padStart(3,'0'));}
  return {...v,aliases};
 });
}
function resolveVoice(name,voices){
 const wanted=norm(unquote(name));
 if(!wanted)return null;
 const matches=voiceOptions(voices).filter(v=>v.aliases.some(a=>norm(a)===wanted));
 if(matches.length!==1)throw fail(matches.length?'Название голоса неоднозначно: '+unquote(name).slice(0,80):'Запрошенный голос не найден: '+unquote(name).slice(0,80));
 return matches[0].id;
}
function parseVoice(s,voices){
 s=selectorMask(s);
 // Explicit markers and voice envelopes must not silently fall back.
 const marker=/(?:\(\s*(?:голос|voice)\s*:\s*([^()\r\n]{1,80})\s*\)|(?:голос|voice)\s*[:=]\s*([^,;\n.!?]{1,80}))/iu.exec(s);
 if(marker)return resolveVoice(marker[1]||marker[2],voices);
 const options=voiceOptions(voices),named=options.flatMap(v=>v.aliases.filter(a=>a&&includesName(s,a)).map(a=>({id:v.id,a}))).sort((a,b)=>b.a.length-a.a.length);
 if(named.length){const ids=new Set(named.filter(x=>x.a.length===named[0].a.length).map(x=>x.id));if(ids.size===1)return named[0].id;throw fail('Уточните один голос озвучки.');}
 const explicit=/(?:используй|используйте|use|и|and)\s+((?:(?!\s+(?:для|for)\s+)[^\n,;.!?]){1,60})\s+(?:для\s+озвуч\p{L}*|for\s+(?:the\s+)?(?:voice[\s-]*over|narration|speech))/iu.exec(s)??/(?:голосом|голос\s+диктора|voice\s+of|voiced\s+by|narrated\s+by|voiceover\s+with\s+narrator|narrator)\s+([^\n,;.!?]{1,60})/iu.exec(s);
 if(explicit){const name=unquote(explicit[1]).replace(/\s+(?:и|and|с|with)\s+.*$/iu,'').trim();if(name&&!/^(?:естественн\p{L}*|натуральн\p{L}*|спокойн\p{L}*|мужск\p{L}*|женск\p{L}*|natural|soft|male|female|calm)$/iu.test(name))return resolveVoice(name,voices)}
 return null;
}
// Standalone speech uses the same canonical voice resolution; explicit
// multi-speaker marker blocks are preserved byte-for-byte by speech-text.
export function parseSpeechOptions(prompt,{voices}={}){
 const p=latestMediaPrompt({prompt}),mask=selectorMask(p),details=speechRequestDetails(p);
 const language=/(?:на\s+английском|in\s+english|англоязычн)/iu.test(mask)?'en':/(?:на\s+русском|in\s+russian|русскоязычн)/iu.test(mask)?'ru':'auto';
 const fast=/(?:быстр(?:ая|ую|ой|ым)\s+озвуч\p{L}*|windows[\s-]*sapi|fast\s+(?:speech|voiceover|narration))/iu.test(mask);
 const markers=[...mask.matchAll(/\(\s*(?:голос|voice)\s*:\s*([^()\r\n]{1,80})\)/giu)];
 if(markers.length){
   // Validation of each marker remains delegated to the speech worker,
   // including multilingual and multi-segment speech; never flatten segments.
   return {voice:null,language,speechEngine:fast?'fast':'natural',narrationText:details?.literal||null};
 }
 const voiceEnvelope=/(?:голос(?:ом|\s+диктора|\s*[:=])|voice(?:\s+of|\s*[:=])|voiced\s+by|narrated\s+by|narrator|используй[^.;\n]{0,80}для\s+озвучки|use[^.;\n]{0,80}for\s+(?:narration|voiceover))/iu.test(mask);
 let voice=null;
 if(voiceEnvelope)voice=parseVoice(mask,voices);
 if(voice&&fast)throw fail('Быстрый режим Windows не поддерживает выбранный голос Silero. Выберите естественную озвучку.');
 const literal=voiceEnvelope?[...p.matchAll(quoted)].filter(m=>!/(?:голос(?:ом)?|voice|используй|use)\s*[:=]?\s*$/iu.test(p.slice(Math.max(0,m.index-60),m.index))).map(m=>unquote(m[0])).filter(Boolean).join('\n'):null;
 let narrationText=literal||details?.literal||null;
 if(voice&&voiceEnvelope&&!literal){
   const after=/(?:озвучь|озвучьте|прочитай\s+вслух|read\s+aloud|narrate)[^:\r\n]{0,120}[:：]\s*([\s\S]+)/iu.exec(p);
   if(after)narrationText=after[1].trim();
   else if(narrationText)narrationText=narrationText.replace(/(?:[,;]\s*)?(?:голосом|voice\s+of|voiced\s+by|narrated\s+by)\s+[^,;.!?\r\n]+[.!?]?$/iu,'').trim();
 }
 return {voice,language,speechEngine:fast?'fast':'natural',narrationText};
}
function cleanVisual(s){
 return String(s||'').replace(/^\s*(?:создай|создайте|сделай|сделайте|сгенерируй|create|make|generate|produce)\s+(?:(?:мне|для\s+меня|a|an|the|me|короткий|небольшой|short)\s+){0,5}(?:видео(?:ролик)?|ролик|клип|анимацию|video|clip|animation)\s*[:：]?\s*/iu,'').trim();
}
function segments(prompt){
 const indexes=[];const s=invisible(prompt);
 const voiceCommand=/(?<![\p{L}])(?:озвучь|озвучьте|прочитай\s+вслух|добавь\s+озвуч\p{L}*|добавь\s+голос|с\s+озвучкой|с\s+голосом|с\s+закадровым\s+голосом|voiceover|voice-over|narrate|with\s+voice(?:over)?|with\s+narration|add\s+(?:a\s+)?voiceover|use\s+(?:(?!\s+for\s+)[^,;.!?\n]){1,60}\s+for\s+(?:narration|voiceover)|используй\s+(?:(?!\s+для\s+)[^,;.!?\n]){1,60}\s+для\s+озвучки|(?:и|and)\s+(?:(?!\s+(?:для|for)\s+)[^,;.!?\n]){1,60}\s+(?:для\s+озвучки|for\s+(?:narration|voiceover)))(?=$|[:：\s,.(])/giu;
 for(const m of s.matchAll(voiceCommand))indexes.push({kind:'voice',at:m.index});
 for(const m of s.matchAll(new RegExp(imageAction.source,'giu')))indexes.push({kind:'image',at:m.index});
 for(const m of s.matchAll(new RegExp(assembleCue.source,'giu')))indexes.push({kind:'assembly',at:m.index});
 indexes.sort((a,b)=>a.at-b.at);
 const result={video:[],voice:[],image:[],assembly:[]};
 if(!indexes.length){result.video.push(prompt);return result;}
 result.video.push(prompt.slice(0,indexes[0].at));
 indexes.forEach((v,i)=>result[v.kind].push(prompt.slice(v.at,indexes[i+1]?.at??prompt.length)));
 return result;
}
function splitScenes(visual){
 const marks=[...invisible(visual).matchAll(sceneMarkers)];
 if(!marks.length)return null;
 if(marks.length>3||marks.some((m,i)=>Number(m[1])!==i+1))throw fail('Укажите от одной до трёх сцен по порядку: сцена 1, сцена 2, сцена 3.');
 const scenes=marks.map((m,i)=>{
   const body=visual.slice(m.index+m[0].length,marks[i+1]?.index??visual.length).trim().replace(/[\s;,]+$/gu,'');
   const inBody=parseNumericOptions(body,true).duration, inHeader=m[2]===undefined?undefined:Number(m[2].replace(',','.'));
   if(inHeader!==undefined&&inBody!==undefined&&inHeader!==inBody)throw fail('Указаны противоречивые длительности одной сцены.');
   const duration=inHeader??inBody;
   const prompt=body.replace(/(?:^\s*|[,;(]\s*)(?:длительност(?:ь|ью)\s*[:=]?\s*|duration\s*[:=]?\s*)?\d+(?:[.,]\d+)?\s*(?:сек(?:унд[уы]?|\.?)?|s(?:ec(?:onds?)?)?)(?![\p{L}])\s*[,;):]?/giu,' ').trim();
   if(!prompt||!/[\p{L}\p{N}]/u.test(prompt))throw fail('Опишите содержимое каждой сцены.');
   if(duration!==undefined&&(!Number.isInteger(duration)||duration<1||duration>10))throw fail('Длительность сцены должна быть от 1 до 10 целых секунд.');
   return {index:i+1,prompt,duration};
 });
 return {prefix:visual.slice(0,marks[0].index).trim(),scenes};
}
function allocateScenes(raw,total,fallback){
 if(!raw)return null;
 const supplied=raw.filter(s=>s.duration!==undefined),missing=raw.length-supplied.length,sum=supplied.reduce((a,s)=>a+s.duration,0);
 const duration=total??(missing?Math.max(fallback,sum+missing):sum);
 if(!Number.isInteger(duration)||duration<1||duration>10)throw fail('Общая длительность сцен должна составлять от 1 до 10 секунд.');
 if((!missing&&sum!==duration)||missing&&duration-sum<missing)throw fail('Длительности указанных сцен не совпадают с общей длительностью ролика.');
 let remaining=duration-sum,left=missing;
 const scenes=raw.map(s=>{if(s.duration!==undefined)return s;const seconds=Math.ceil(remaining/left);remaining-=seconds;left--;return {...s,duration:seconds}});
 return {duration,scenes};
}
function narrationLiteral(voiceParts){
 for(const part of voiceParts){
  const q=[...part.matchAll(quoted)].filter(m=>!/(?:модел(?:ь|ью|и)|checkpoint|model|голос(?:ом)?|voice|используй|используя|use|using|с\s+помощью)\s*[:=]?\s*$/iu.test(part.slice(Math.max(0,m.index-60),m.index)));if(q.length)return unquote(q[0][0]);
  const m=/(?:озвучь|озвучьте|прочитай\s+вслух|narrate|read\s+aloud)\s*[:：]\s*(?:\(\s*(?:голос|voice)\s*:\s*[^()]{1,80}\)\s*)?([\s\S]+)/iu.exec(part);
  if(m){const text=m[1].trim().replace(/\(\s*(?:голос|voice)\s*:\s*[^()]{1,80}\)/giu,'').replace(/(?:[,;.]\s+|\s+)(?:голос|voice)\s*[:=]\s*[^,;\n.!?]+[.!?]?$/iu,'').replace(/(?:[,;]\s*)?(?:и|and)\s*$/iu,'').trim();if(text&&!/^(?:это|этот\s+текст|текст\s+про|текст\s+о|сценарий|script|this|it|a\s+text\s+about)\b/iu.test(text))return text;}
 }
 return null;
}
export function parseMediaProject(prompt,{catalog,voices,defaults={}}={}){
 const p=latestMediaPrompt({prompt}),s=invisible(p);
 if(!isMediaProjectRequest(p))return null;
 const parts=segments(p);
 const narr=voiceCue.test(s)&&!negativeVoice.test(s);
 const music=musicCue.test(s)&&!/(?:без\s+(?:музык\p{L}*|саундтрек\p{L}*)|(?:no|without)\s+(?:background\s+)?music)/iu.test(s);
 if(music)throw fail('Локальная сборка ролика пока не поддерживает создание музыкального сопровождения. Укажите ролик без музыки.');
 const visual=parts.video.join(' ').trim();
 const img=parts.image.join(' ').trim();
 const voiceText=parts.voice.join(' ').trim();
 const sceneSplit=splitScenes(visual);
 const videoParams=sceneSplit?sceneSplit.prefix:visual;
 const videoOptions={...parseNumericOptions([videoParams,voiceText,...parts.assembly].join(' '),true),...parseRenderOptions(videoParams,{video:true,catalog})};
 const scenePlan=sceneSplit?allocateScenes(sceneSplit.scenes,videoOptions.duration,defaults.duration??6):null;
 const imageRequested=!!img;
 const imgOpts=imageRequested?parseRenderOptions(img,{catalog}):{};
 const videoAssigned=explicitlyAssignedModel(p,catalog,true),imageAssigned=imageRequested?explicitlyAssignedModel(p,catalog,false):null;
 if(videoAssigned?.kind==='image')videoOptions.model=videoAssigned.id;
 if(videoAssigned?.kind==='video')videoOptions.videoEngine=videoAssigned.id;
 if(imageAssigned)imgOpts.model=imageAssigned.id;
 const voiceCandidates=narr?[...(voiceText||s).matchAll(/\(\s*(?:голос|voice)\s*:\s*([^()\r\n]{1,80})\)/giu)]:[];
 if(voiceCandidates.length>1)throw fail('В автоматическом ролике укажите один голос. Для нескольких голосов создайте озвучку отдельным запросом с маркерами.');
 const voice=narr?parseVoice(voiceText||s,voices):null;
 const spec={
  prompt:p,visualPrompt:cleanVisual(visual)||visual||p,
  duration:scenePlan?.duration??videoOptions.duration??defaults.duration??6,...(scenePlan?{scenes:scenePlan.scenes}:{}),fps:videoOptions.fps??defaults.fps??8,
  width:videoOptions.width??defaults.width??256,height:videoOptions.height??defaults.height??256,
  seed:videoOptions.seed??defaults.seed,videoModel:videoOptions.model??defaults.videoModel??null,videoEngine:videoOptions.videoEngine??'animatediff',
  imageRequested,imagePrompt:img||null,imageModel:imgOpts.model??defaults.imageModel??null,
  imageWidth:imgOpts.width??512,imageHeight:imgOpts.height??512,imageSeed:imgOpts.seed,
  narrationRequested:narr,narrationText:narr?narrationLiteral(parts.voice):null,voice,
  speechEngine:narr&&/(?:быстр(?:ая|ую|ой|ым)\s+озвуч\p{L}*|windows[\s-]*sapi|fast\s+(?:speech|voiceover|narration))/iu.test(s)?'fast':'natural',
  language:/(?:на\s+английском|in\s+english|англоязычн)/iu.test(voiceText)?'en':/(?:на\s+русском|in\s+russian|русскоязычн)/iu.test(voiceText)?'ru':'auto'
 };
 if(!Number.isInteger(spec.duration)||spec.duration<1||spec.duration>10)throw fail('Длительность видео должна быть от 1 до 10 целых секунд.');
 if(!Number.isInteger(spec.fps)||spec.fps<4||spec.fps>24)throw fail('Частота видео должна быть от 4 до 24 кадров/с.');
 const sides=new Set([128,192,256,320,384]);if(!sides.has(spec.width)||!sides.has(spec.height)||spec.width*spec.height>384*256)throw fail('Допустимые стороны видео: 128, 192, 256, 320, 384; площадь не более 384×256.');
 const descriptive=spec.visualPrompt.replace(/(?:\d+(?:[.,]\d+)?\s*(?:сек(?:унд[уы]?|\.?)?|s(?:ec(?:onds?)?)?|fps)|\d{2,4}\s*[xх×*]\s*\d{2,4}|(?:seed|сид)\s*[:=]?\s*\d+)/giu,'').replace(/(?:создай|сделай|сгенерируй|ролик|видео|create|make|generate|video|clip|длительностью|длиной|duration|length)/giu,'').replace(/[^\p{L}]/gu,'');
 if(descriptive.length<3){const scene=/(?:видеоряд|визуал(?:ьная\s+часть)?|сюжет|сцена|visuals?|scene|video)\s*[:：]\s*([^.!?;\n]+)/iu.exec(p);if(scene)spec.visualPrompt=scene[1].trim();else if(spec.narrationText)spec.visualPrompt='Сцена, иллюстрирующая смысл озвучки: '+spec.narrationText+'; без надписей.';else if(spec.narrationRequested)spec.visualFromNarration=true;}
 if(spec.voice&&spec.speechEngine==='fast')throw fail('Быстрый режим Windows не поддерживает выбранный голос Silero. Выберите естественную озвучку.');
 return spec;
}
const filePattern=/^[a-f0-9-]{36}\.(?:wav|png|mp4)$/iu;
function requireArtifact(result,ext){
 if(!result||typeof result.file!=='string'||!filePattern.test(result.file)||!result.file.toLowerCase().endsWith('.'+ext))throw fail('Локальный исполнитель не вернул ожидаемый файл: '+ext,502);
 return result;
}
function checkAbort(job){job?.controller?.signal?.throwIfAborted?.()}
function childJob(job){return {id:crypto.randomUUID(),controller:job.controller,metricsOwner:job,keepTextService:true};}
const stageLabel={narration:'Подготовка текста озвучки',video:'Генерация видео',speech:'Озвучка',image:'Дополнительная иллюстрация',assembly:'Монтаж итогового ролика'};
function stepRow(type,i,spec){
 const model=type==='video'?(spec.videoModel||spec.videoEngine):type==='image'?spec.imageModel:type==='speech'?(spec.speechEngine==='fast'?'windows-sapi':'silero-ru'):null;
 return {id:'step-'+(i+1),task:type==='narration'?'chat':type==='assembly'?'video':type,title:stageLabel[type],role:'specialist',selection:{task:type,model,label:model||stageLabel[type]},state:'pending',inputs:[],attempts:[],phase:type};
}
function ensureProbe(probe,kind){
 if(!probe||!Number.isFinite(probe.duration)||probe.duration<=0||!(kind==='audio'?probe.hasAudio:probe.hasVideo))throw fail('Не удалось подтвердить '+(kind==='audio'?'аудиодорожку':'видеоряд')+' готового файла.',502);
 return probe;
}
export function validateAssembledMedia(probe,{duration,fps,narrationRequested,width,height}={}){
 ensureProbe(probe,'video');
 if(narrationRequested&&!probe.hasAudio)throw fail('Готовый MP4 не содержит запрошенной звуковой дорожки.',502);
 if(!Number.isFinite(duration)||Math.abs(probe.duration-duration)>Math.max(.09,1/fps))throw fail('Длительность готового видео не соответствует запросу.',502);
 if(!Number.isFinite(probe.fps)||Math.abs(probe.fps-fps)>.01)throw fail('Частота кадров готового видео не соответствует запросу.',502);
 if(width!==undefined&&probe.width!==width||height!==undefined&&probe.height!==height)throw fail('Размер готового видео не соответствует запросу.',502);
 return probe;
}
export function ffmpegAssemblyArgs({video,audio,duration,fps,output,videoDuration,audioDuration}){
 if(!Number.isFinite(duration)||duration<=0||duration>10||!Number.isInteger(fps)||fps<4||fps>24||!Number.isFinite(videoDuration)||videoDuration<=0)throw fail('Некорректные параметры монтажа.');
 if(audio&&(!Number.isFinite(audioDuration)||audioDuration<=0))throw fail('Не удалось определить длительность озвучки.');
 if(audio&&audioDuration>duration+.001)throw fail('Озвучка длится '+audioDuration.toFixed(2)+' с, но ролик запрошен на '+duration+' с. Сократите текст или увеличьте длительность; голос не будет обрезан.');
 const args=['-i',video];if(audio)args.push('-i',audio);
 args.push('-map','0:v:0','-vf','fps='+fps+',tpad=stop_mode=clone:stop_duration='+duration,'-c:v','libx264','-pix_fmt','yuv420p');
 if(audio)args.push('-map','1:a:0','-af','apad=whole_dur='+duration,'-c:a','aac');else args.push('-an');
 args.push('-t',String(duration),'-movflags','+faststart',output);
 return args;
}
export async function runMediaProject({spec,job,planOnly=false,adapters,publish=()=>{}}){
 if(!spec||!job?.id||!job.controller||!adapters)throw fail('Некорректный запрос медиапроекта.');
 const stages=[...(spec.narrationRequested&&!spec.narrationText?['narration']:[]),...(spec.narrationRequested?['speech']:[]),'video',...(spec.imageRequested?['image']:[]),'assembly'];
 const steps=stages.map((type,i)=>stepRow(type,i,spec));
 const verification={state:'pending',scope:'artifact_receipt'};
 const mediaSettings={duration:spec.duration,fps:spec.fps,width:spec.width,height:spec.height,seed:spec.seed,videoModel:spec.videoModel,videoEngine:spec.videoEngine,narrationRequested:spec.narrationRequested,voice:spec.voice,speechEngine:spec.speechEngine,language:spec.language,imageRequested:spec.imageRequested,...(spec.scenes?{sceneCount:spec.scenes.length,sceneDurations:spec.scenes.map(s=>s.duration)}:{}),...(spec.imageRequested?{imageModel:spec.imageModel,imageWidth:spec.imageWidth,imageHeight:spec.imageHeight,imageSeed:spec.imageSeed}:{})};
 const analyzer={id:null,label:'Автоматический медиапроект',state:'done',role:'planner',reason:'Параметры извлечены из исходного запроса.'};
 const state=(phase,detail,check=verification)=>publish({phase,detail,planSource:'media_project',mediaSettings,analyzer,plan:steps.map(s=>({id:s.id,title:s.title,task:s.task,role:s.role,state:s.state,model:s.actualModel||s.selection.model,label:s.selection.label})),verification:check});
 const result=(phase,detail,extra={})=>({text:detail,phase,detail,planSource:'media_project',mode:'deep',mediaSettings,analyzer,steps,verification:extra.verification||verification,planOnly,...extra});
 if(planOnly){state('done','План медиапроекта готов; генерация не запускалась.');return result('done','План медиапроекта готов; генерация не запускалась.');}
 let video,audio,videoProbe,audioProbe,final,narration=spec.narrationText;
 for(const step of steps){
  const kind=step.phase;
  try{
   checkAbort(job);step.state='running';state('running',step.title);
   const child=childJob(job);
   if(kind==='narration'){
    if(typeof adapters.planNarration!=='function')throw fail('Для озвучки не предоставлен текст и не доступен планировщик текста.',503);
    const draft=await adapters.planNarration({...spec},child);
    narration=typeof draft==='string'?draft.trim():String(draft?.text||'').trim();
    if(!narration||narration.length>4000)throw fail('Не удалось составить короткий текст озвучки.',502);
    step.result={text:narration};
   }else if(kind==='speech'){
    if(!narration)throw fail('Отсутствует текст озвучки.');
    audio=requireArtifact(await adapters.speak({...spec,narrationText:narration},child),'wav');
    step.result=audio;step.actualModel=audio.speech?.engine||step.selection.model;
    audioProbe=ensureProbe(await adapters.probe(audio.file),'audio');
    if(audioProbe.duration>spec.duration+.001){step.state='done';throw fail('Озвучка длится '+audioProbe.duration.toFixed(2)+' с, но ролик запрошен на '+spec.duration+' с. Сократите текст или увеличьте длительность; голос сохранён без обрезки.');}
   }else if(kind==='video'){
    video=requireArtifact(await adapters.renderVideo(spec.visualFromNarration&&narration?{...spec,visualPrompt:'Сцена, иллюстрирующая смысл озвучки: '+narration+'; без надписей.'}:spec,child),'mp4');
    step.result=video;step.actualModel=video.checkpoint||spec.videoModel||spec.videoEngine;
    videoProbe=ensureProbe(await adapters.probe(video.file),'video');
   }else if(kind==='image'){
    if(typeof adapters.renderImage!=='function')throw fail('Создание дополнительной иллюстрации недоступно.',503);
    const image=requireArtifact(await adapters.renderImage(spec,child),'png');
    step.result=image;step.actualModel=image.checkpoint||spec.imageModel;
   }else{
    if(!video||typeof adapters.assemble!=='function')throw fail('Не доступен монтаж видео.',503);
    const output=job.id+'.mp4';
    const assembled=await adapters.assemble({video:video.file,audio:audio?.file||null,videoDuration:videoProbe.duration,audioDuration:audioProbe?.duration,duration:spec.duration,fps:spec.fps,width:spec.width,height:spec.height,output},child);
    final=requireArtifact(typeof assembled==='string'?{file:assembled}:assembled,'mp4');
    if(final.file!==output)throw fail('Монтаж вернул неожиданный итоговый файл.',502);
    const info=validateAssembledMedia(await adapters.probe(final.file),spec);
    final={...final,duration:info.duration,fps:info.fps,width:info.width,height:info.height,hasAudio:info.hasAudio,...(audio?.speech?{speech:audio.speech}:{}),...(video.checkpoint?{checkpoint:video.checkpoint}:{})};
    step.result=final;
   }
   checkAbort(job);step.state='done';
  }catch(error){
   if(job.controller.signal.aborted){if(step.state!=='done')step.state='cancelled';const detail='Медиапроект остановлен. Уже завершённые этапы сохранены.';const check={state:'cancelled',scope:'artifact_receipt'};state('cancelled',detail,check);return result('cancelled',detail,{verification:check,cancelled:true});}
   if(step.state!=='done')step.state='failed';step.error=publicFailure(error);
   const detail=step.title+': '+step.error;
   const check={state:'failed',scope:'artifact_receipt',notes:detail};state('failed',detail,check);
   return result('failed',detail,{verification:check});
  }
 }
 const check={state:'done',scope:'artifact_receipt',verdict:'pass',notes:'Проверены видеопоток, длительность, размер, частота кадров'+(spec.narrationRequested?' и звуковая дорожка.':'.')};
 const detail='Готовый ролик: '+spec.duration+' с, '+spec.width+'×'+spec.height+', '+spec.fps+' FPS'+(spec.narrationRequested?', с озвучкой.':'.');
 state('done',detail,check);return result('done',detail,{...final,verification:check});
}
