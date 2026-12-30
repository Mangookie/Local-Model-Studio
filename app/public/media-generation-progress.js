/* Studio's media placeholder. No timers, network, fake progress or animation
   frames are created; only the job's actual telemetry controls the number. */
(()=>{
'use strict';
const cards=new WeakMap(),phases=new Set(['queued','preparing','translation','engine-start','sampling','encoding','speech','planning','upscale','assembly','download','cancelling','reconnecting']);
const visualKinds=new Set(['image','video']);
const language=()=>window.StudioI18n?.language||document.documentElement.lang||'ru';
const localized=(ru,en)=>language()==='en'?en:ru;
const text={
 image:()=>localized('Создаём изображение','Creating image'),
 video:()=>localized('Создаём видео','Creating video'),
 queued:()=>localized('В очереди на компьютере Studio','Waiting in the Studio queue'),
 preparing:()=>localized('Подготавливаем запрос','Preparing your request'),
 translation:()=>localized('Подготавливаем описание','Preparing the description'),
 'engine-start':()=>localized('Запускаем локальный медиадвижок','Starting the local media engine'),
 sampling:()=>localized('Модель рассчитывает результат','The model is generating the result'),
 encoding:()=>localized('Сохраняем готовый файл','Saving the generated file'),
 speech:()=>localized('Синтезируем речь','Synthesizing speech'),
 planning:()=>localized('Подготавливаем запрос','Preparing the request'),
 upscale:()=>localized('Увеличиваем разрешение изображения','Upscaling the image'),
 assembly:()=>localized('Собираем готовое видео','Assembling the video'),
 download:()=>localized('Открываем готовый результат','Opening the generated result'),
 cancelling:()=>localized('Останавливаем генерацию','Stopping generation'),
 reconnecting:()=>localized('Восстанавливаем связь со Studio','Reconnecting to Studio'),
 waiting:()=>localized('В процессе','In progress')
};
const safeInt=(n,min,max)=>Number.isSafeInteger(n)&&n>=min&&n<=max;
function normalize(raw,kind){
 if(!raw||typeof raw!=='object'||!visualKinds.has(kind)||raw.kind!==kind||!['sampling','frames'].includes(raw.scope)||!safeInt(raw.total,1,100000)||!safeInt(raw.completed,0,raw.total))return null;
 const result={kind,scope:raw.scope,completed:raw.completed,total:raw.total,percent:Math.floor(100*raw.completed/raw.total)};
 if(raw.scope==='sampling'&&safeInt(raw.batchIndex,1,100000)&&safeInt(raw.batchCount,raw.batchIndex,100000)){result.batchIndex=raw.batchIndex;result.batchCount=raw.batchCount}
 return result;
}
function infer(prompt){
 const p=String(prompt||'').trim();if(!p)return null;
 try{
  const compound=window.StudioCompoundMediaIntent?.parseCompoundMediaRequest?.(p);const media=compound?.stages?.find(s=>s.task==='image'||s.task==='video');if(media)return media.task;
  if(window.StudioChatIntent?.autoVideoWorkflow?.(p))return 'video';
  const intent=window.StudioChatIntent?.explicitMediaIntent?.(p)||window.StudioChatIntent?.autoMediaIntent?.(p);
  return intent==='video'?'video':intent==='image'||intent==='edit'?'image':null;
 }catch{return null;}
}
function visualFileKind(filename){return typeof filename!=='string'?null:/\.png$/i.test(filename)?'image':/\.mp4$/i.test(filename)?'video':null}
function capture(job,prompt,preferredKind){
 if(!job||!['queued','running','cancelling'].includes(job.state))return null;
 const plan=Array.isArray(job.workflow?.plan)?job.workflow.plan:[];
 const active=plan.find(s=>s?.state==='running'),taskKind=task=>task==='video'?'video':task==='image'||task==='edit'||task==='upscale'?'image':null;
 const waiting=plan.filter(s=>['pending','planned','queued'].includes(s?.state));
 const pendingVisual=waiting.find(s=>taskKind(s?.task)),activeVisual=taskKind(active?.task);
 const plannedVisual=plan.some(s=>taskKind(s?.task));
 // The placeholder represents the current/upcoming visual, but a real speech
 // or text step must have its own honest label. Never carry old image telemetry
 // into another stage or resurrect a completed visual while audio is running.
 let kind=activeVisual||taskKind(job.kind)||taskKind(pendingVisual?.task);
 if(!kind&&!active&&visualKinds.has(job.mediaKind)&&phases.has(job.mediaPhase))kind=job.mediaKind;
 if(!kind&&plannedVisual)return null;
 if(!kind&&job.kind==='workflow')kind=visualKinds.has(preferredKind)?preferredKind:infer(prompt);
 if(!kind&&visualKinds.has(preferredKind))kind=preferredKind;
 if(!kind)return null;
 const activity=active?.task==='speech'?'speech':active?.task==='chat'||active?.task==='code'?'text':active?.task==='upscale'?'upscale':null;
 const next=[...new Set(waiting.map(s=>s?.task==='speech'?'speech':taskKind(s?.task)).filter(Boolean))];
 let phase=job.state==='queued'?'queued':job.state==='cancelling'?'cancelling':job.saving?'encoding':null;
 if(!phase){if(active?.phase==='assembly'||active?.selection?.model==='ffmpeg')phase=kind==='video'?'assembly':'preparing';else if(activity==='speech')phase='speech';else if(activity==='text'||job.workflow?.phase==='analyzing')phase='planning';else if(activity==='upscale')phase='upscale';else if(phases.has(job.mediaPhase)&&(!job.mediaKind||job.mediaKind===kind)&&!['speech','planning','assembly','upscale'].includes(job.mediaPhase))phase=job.mediaPhase;else phase='preparing'}
 const progress=['sampling','encoding'].includes(phase)&&!activity?normalize(job.mediaProgress,kind):null;
 const elapsed=Number.isFinite(job.metrics?.totalMs)?Math.max(0,Math.floor(job.metrics.totalMs/1000)):undefined;
 return {kind,phase,activity,next,progress,elapsed};
}
function signature(value){return value?JSON.stringify([value.kind,value.phase,value.progress?.scope,value.progress?.completed,value.progress?.total,value.progress?.batchIndex,value.progress?.batchCount,value.activity,value.next,value.elapsed]):''}
function chatInfo(chat){
 if(!chat?.pending||chat.voiceTask)return null;
 let info=Object.hasOwn(chat,'mediaGeneration')?chat.mediaGeneration:null;
 if(!Object.hasOwn(chat,'mediaGeneration')){
  const latest=String(chat.draft||'').trim()||chat.messages?.findLast?.(m=>m?.role==='user')?.content;
  const kind=infer(latest);if(kind)info={kind,phase:'preparing',progress:null};
 }
 if(info){info={...info,elapsed:Number.isFinite(chat.elapsedSeconds)?Math.max(0,chat.elapsedSeconds):info.elapsed};if(/(?:останов|отмен|stopping|cancell)/iu.test(String(chat.status||'')))return {...info,phase:'cancelling',progress:null};}
 return info;
}
function node(tag,cls){const n=document.createElement(tag);if(cls)n.className=cls;return n}
function titleFor(info){if(info.phase==='download')return info.kind==='video'?localized('Открываем видео','Opening video'):localized('Открываем изображение','Opening image');if(info.phase==='speech')return localized('Создаём озвучку','Creating narration');if(info.phase==='planning')return info.activity==='text'?localized('Создаём текст','Creating text'):localized('Готовим запрос','Preparing request');if(info.phase==='upscale')return localized('Улучшаем изображение','Upscaling image');if(info.phase==='assembly'&&info.kind==='video')return localized('Собираем видео','Assembling video');return info.kind==='video'?text.video():text.image()}
function hintFor(info){
 const p=normalize(info.progress,info.kind),seconds=Number.isFinite(info.elapsed)?Math.max(0,Math.floor(info.elapsed)):null,suffix=seconds===null?'':' · '+(seconds>=60?Math.floor(seconds/60)+':'+String(seconds%60).padStart(2,'0'):seconds+localized(' с',' s'));
 if(p?.scope==='sampling'){
   const part=p.batchCount>1?localized('Блок ','Batch ')+p.batchIndex+'/'+p.batchCount+' · ':'';
   return part+localized('Шаг модели ','Model step ')+p.completed+'/'+p.total+suffix;
 }
 if(p?.scope==='frames')return localized('Получено кадров ','Frames saved ')+p.completed+'/'+p.total+suffix;
 const upcoming=(Array.isArray(info.next)?info.next:[]).filter(s=>s==='speech'||visualKinds.has(s)).map(s=>s==='speech'?localized('озвучка','narration'):s==='video'?localized('видео','video'):localized('изображение','image'));
 if(['speech','planning'].includes(info.phase)&&upcoming.length)return localized('Далее: ','Next: ')+upcoming.join(' → ')+suffix;
 if(info.phase==='planning')return (info.kind==='video'?localized('Подготавливаем план ролика','Preparing the video plan'):localized('Подготавливаем описание изображения','Preparing the image description'))+suffix;
 return (text[info.phase]||text.preparing)()+suffix;
}
let observer;
const watch=card=>{
 if(!('IntersectionObserver' in window))return;
 observer||=new IntersectionObserver(entries=>{for(const entry of entries){if(!entry.target.isConnected){observer.unobserve(entry.target);continue}entry.target.dataset.visible=String(entry.isIntersecting)}},{rootMargin:'60px'});
 observer.observe(card);
};
function unwatch(card){observer?.unobserve(card)}
function setPageVisibility(){document.documentElement.toggleAttribute('data-studio-media-hidden',document.hidden)}
document.addEventListener('visibilitychange',setPageVisibility,{passive:true});setPageVisibility();
function createCard(context){
 const card=node('div','studio-media-generation'),field=node('div','studio-media-generation-field'),dots=node('span','studio-media-dot-grid'),wave=node('span','studio-media-dot-wave'),wave2=node('span','studio-media-dot-wave studio-media-dot-wave-secondary');
 card.dataset.context=context||'chat';card.dataset.visible='true';field.setAttribute('aria-hidden','true');field.append(dots,wave,wave2);
 const foot=node('div','studio-media-generation-footer'),identity=node('div','studio-media-generation-identity'),symbol=node('span','studio-media-generation-symbol'),copy=node('div','studio-media-generation-copy'),title=node('strong','studio-media-generation-title'),hint=node('span','studio-media-generation-hint'),chip=node('span','studio-media-generation-chip'),num=node('span','studio-media-generation-number');
 symbol.setAttribute('aria-hidden','true');copy.append(title,hint);identity.append(symbol,copy);chip.append(num);foot.append(identity,chip);card.append(field,foot);
 // Screen readers receive an indeterminate progressbar until a provider
 // actually reports steps; the number never claims a job-wide estimate.
 card.setAttribute('role','progressbar');card.setAttribute('aria-valuemin','0');card.setAttribute('aria-valuemax','100');card.setAttribute('aria-busy','true');
 cards.set(card,{title,hint,chip,num,last:''});return card;
}
function update(card,info){
 const entry=cards.get(card);if(!entry)return;
 const phase=phases.has(info.phase)?info.phase:'preparing',progress=['sampling','encoding'].includes(phase)?normalize(info.progress,info.kind):null;
 const value={kind:info.kind,phase,activity:info.activity,next:info.next,progress,elapsed:info.elapsed};const sig=signature(value)+'|'+language();
 if(entry.last===sig)return;entry.last=sig;
 card.dataset.kind=value.kind;card.dataset.phase=phase;card.dataset.determinate=String(!!progress);
 const title=titleFor(value),hint=hintFor(value);
 entry.title.textContent=title;entry.hint.textContent=hint;
 card.setAttribute('aria-label',title);card.setAttribute('aria-valuetext',hint+(progress?' · '+progress.percent+'%':''));
 if(progress){entry.num.textContent=progress.percent+'%';entry.chip.title=hint;card.setAttribute('aria-valuenow',String(progress.percent));}
 else{entry.num.textContent='';entry.chip.title=text.waiting();card.removeAttribute('aria-valuenow');}
}
function mount(container,info,{context='chat',replace=false}={}){
 if(!container||!info||!visualKinds.has(info.kind))return null;
 let card=Array.from(container.children).find(n=>n.classList.contains('studio-media-generation'));
 if(!card||!cards.has(card)){
  card=createCard(context);if(replace)container.replaceChildren(card);else container.append(card);watch(card);
 }
 update(card,info);return card;
}
// Called by drawConversation and the in-place polling update. The wrapper is
// the existing .generating insertion anchor, so streaming text can still use it.
function renderChat(log,chat){
 const info=chatInfo(chat);if(!info)return false;
 let holder=Array.from(log.children).find(n=>n.classList.contains('generating'));
 if(!holder){holder=node('div','generating studio-media-generation-host');log.append(holder)}
 else if(!holder.classList.contains('studio-media-generation-host')){holder.classList.add('studio-media-generation-host');holder.replaceChildren();holder.removeAttribute('role')}
 mount(holder,info,{context:'chat',replace:true});return true;
}
function resetChat(log){
 const holder=Array.from(log.children).find(n=>n.classList.contains('studio-media-generation-host'));
 if(holder){const card=holder.querySelector('.studio-media-generation');if(card)unwatch(card);holder.remove();}
}
function loading(container,kind,context='result'){return mount(container,{kind,phase:'download',progress:null},{context})}
function settleVisual(visual,ms){
 return new Promise((resolve,reject)=>{
  let done=false,timer;
  const finish=error=>{if(done)return;done=true;clearTimeout(timer);visual.removeEventListener('loadedmetadata',ok);visual.removeEventListener('load',ok);visual.removeEventListener('error',bad);error?reject(error):resolve()};
  const ok=()=>finish(),bad=()=>finish(Error(localized('Не удалось открыть готовый медиафайл.','Could not open the generated media file.')));
  visual.addEventListener('loadedmetadata',ok,{once:true});visual.addEventListener('load',ok,{once:true});visual.addEventListener('error',bad,{once:true});
  if(visual.tagName==='IMG'&&visual.complete){if(visual.naturalWidth)ok();else if(visual.getAttribute('src'))bad();}
  else if(visual.tagName==='VIDEO'&&visual.readyState>=1)ok();
  if(!done){if(visual.tagName==='IMG'&&typeof visual.decode==='function')visual.decode().then(ok,()=>{if(visual.complete&&!visual.naturalWidth)bad()});timer=setTimeout(ok,ms);}
 });
}
async function reveal(card,visual){
 if(!card||!visual)return false;
 try{await settleVisual(visual,950);}catch(error){unwatch(card);card.remove();throw error}
 if(!card.isConnected){unwatch(card);return false;}unwatch(card);visual.classList.add('studio-media-result-reveal');card.replaceWith(visual);return true;
}
window.StudioMediaGenerationProgress=Object.freeze({normalize,capture,signature,infer,visualFileKind,chatInfo,mount,renderChat,resetChat,loading,reveal});
})();
