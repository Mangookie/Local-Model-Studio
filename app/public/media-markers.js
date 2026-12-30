/* Local prompt and setting shortcuts, never send a request automatically. */
(()=>{
'use strict';
const voiceOptions=[['aidar','Айдар · мужской'],['eugene','Евгений · мужской'],['baya','Бая · женский'],['xenia','Ксения 1 · женский'],['kseniya','Ксения 2 · женский']];
let voiceGroups=[{engine:'silero-v5-ru',label:'Основные русские',language:'ru',voices:voiceOptions.map(([id,label])=>({id,label,language:'ru',engine:'silero-v5-ru'}))}];
let voicesLoaded=false,voicesLoading=null;
function voiceLabel(id){return voiceGroups.flatMap(group=>group.voices).find(voice=>voice.id===id)?.label??null}
async function loadVoiceOptions(){
 if(voicesLoaded)return false;
 if(voicesLoading)return voicesLoading;
 if(typeof api!=='function')return false;
 voicesLoading=(async()=>{try{
   const data=await api('/speech/voices');
   if(!Array.isArray(data?.groups)||data.groups.length>8)return false;
   const groups=data.groups.filter(group=>['ru','en'].includes(group?.language)&&typeof group.label==='string'&&Array.isArray(group.voices)).map(group=>({...group,voices:group.voices.filter(voice=>typeof voice?.id==='string'&&/^[a-z0-9_]{1,40}$/.test(voice.id)&&typeof voice.label==='string'&&voice.label.length<=120&&voice.language===group.language)})).filter(group=>group.voices.length);
   if(!groups.length||groups.reduce((n,g)=>n+g.voices.length,0)>200)return false;
   voiceGroups=groups;voiceOptions.splice(0,voiceOptions.length,...groups.flatMap(g=>g.voices.map(v=>[v.id,v.label])));voicesLoaded=true;return true;
 }catch{return false}finally{voicesLoading=null}})();
 return voicesLoading;
}
const styles=[['Фотореализм','Фотореализм'],['Кинематографический','Кино'],['Акварель','Акварель'],['Пиксель-арт','Пиксель-арт'],['3D-иллюстрация','3D-иллюстрация'],['Минимализм','Минимализм']];
const langs=[['auto','Автоматически'],['ru','Русский'],['en','English']];
const spec={
 image:{label:'Изображение',hint:'Стиль изображения',options:styles},
 edit:{label:'Редактировать фото',hint:'Стиль обработки',options:styles},
 speech:{label:'Озвучка',hint:'Выбери голос',options:voiceOptions},
 transcription:{label:'Речь в текст',hint:'Язык распознавания',options:langs},
 upscale:{label:'Улучшение фото',hint:'Увеличение разрешения',options:[['2','2× · компактнее'],['4','4× · детальнее']]},
 ocr:{label:'Текст с фото',hint:'Что сделать с текстом',options:[['text','Извлечь текст'],['explain','Разобрать в чате'],['solve','Решить задачу с фото']]},
 chart:{label:'График / визуализация',hint:'Тип графика',options:[['2d','График 2D'],['3d','Поверхность 3D']]},
 video:{label:'Видео',hint:'Визуальный стиль',options:styles},
 interpolate:{label:'Плавность видео',hint:'Обработка видео',options:[['default','Повысить частоту кадров']]},
};
const prefixes={image:'Создай изображение: ',edit:'Отредактируй изображение: ',speech:'Озвучь: ',video:'Создай видео: ',ocr:'Распознай текст на фото: ',interpolate:'Сделай видео плавнее: '};
const markerPattern=/^\(\s*(?:голос|voice)\s*:\s*[^()\r\n]{1,80}\)\s*/iu;
const stripGeneratedPrefix=value=>value.replace(/^(?:Создай изображение|Отредактируй изображение|Озвучь|Создай видео|Распознай текст на фото|Сделай видео плавнее|Улучши фото \([24]×\)|Распознай речь \(язык: (?:ru|en|auto)\)|Построй график функции|Построй 3D-поверхность):\s*/u,'');
function styled(text,style){const clean=text.replace(/^Стиль: (?:Фотореализм|Кинематографический|Акварель|Пиксель-арт|3D-иллюстрация|Минимализм)\s*\n?/u,'').replace(/\nСтиль: (?:Фотореализм|Кинематографический|Акварель|Пиксель-арт|3D-иллюстрация|Минимализм)\s*$/u,'').trimEnd();return clean?clean+'\nСтиль: '+style:('Стиль: '+style+'\n');}
function detectIntent(text){
 const q=String(text||'').trim();if(!q)return null;
 // A mixed film already contains its requested settings; don't offer to turn
 // the whole draft into a single video/voice marker.
 if(window.StudioCompoundMediaIntent?.isCompoundMediaRequest(q)||window.StudioChatIntent?.autoVideoWorkflow?.(q))return null;
 const direct=window.StudioChatIntent?.explicitMediaIntent?.(q);
 if(direct&&spec[direct])return direct;
 if(window.StudioChart3D?.wantsSurface?.(q)||window.StudioChatIntent?.chartIntent?.(q))return 'chart';
 return null;
}
function stripNaturalLead(text,kind){
 if(detectIntent(text)!==kind)return text;
 const leads={
  speech:/^озвуч(?:ь|ьте|ить)\s*(?:(?:этот\s+)?текст|фразу)?(?:\s*[:：])?\s*/iu,
  image:/^(?:создай|сделай|сгенерируй|нарисуй)\s+(?:изображение|фото|картинку)\s*[:：]?\s*/iu,
  video:/^(?:создай|сделай|сгенерируй)\s+видео\s*[:：]?\s*/iu,
  edit:/^(?:отредактируй|измени|обработай)\s+(?:изображение|фото|картинку)\s*[:：]?\s*/iu,
  upscale:/^(?:улучши|увеличь)\s+(?:фото|изображение)\s*[:：]?\s*/iu,
  ocr:/^распознай\s+текст\s+на\s+фото\s*[:：]?\s*/iu,
  transcription:/^распознай\s+речь\s*[:：]?\s*/iu,
  interpolate:/^сделай\s+видео\s+плавнее\s*[:：]?\s*/iu,
  chart:/^(?:построй|создай|сделай)\s+(?:3D[- ]поверхность|график(?:\s+функции)?)\s*[:：]?\s*/iu
 };
 return leads[kind]?text.replace(leads[kind],''):text;
}
function hasSettings(text,kind){
 if(kind==='speech')return /\(\s*(?:голос|voice)\s*:/iu.test(text);
 if(['image','video','edit'].includes(kind))return /(?:^|\n)Стиль\s*:/iu.test(text);
 if(kind==='transcription')return /\(язык\s*:/iu.test(text);
 if(kind==='upscale')return /\([24]×\)/u.test(text);
 return false;
}
function markVoiceSelection(text,voice,start,end){
 const before=text.slice(0,start),selected=text.slice(start,end),after=text.slice(end);
 if(!selected.trim())return '(голос: '+voice+') '+text.replace(markerPattern,'');
 const previous=[...before.matchAll(/\((?:голос|voice):\s*([^()\r\n]{1,80})\)/giu)].at(-1)?.[1]||(voice.startsWith('en_')?'en_0':'xenia');
 return before+' (голос: '+voice+') '+selected+(/[\p{L}\p{N}]/u.test(after)?' (голос: '+previous+') '+after:after);
}
function speechTarget(text,caret){
 let blocks=window.StudioChatIntent?.speechBlocks?.(text)||[];
 // For a natural instruction header followed by supplied text, retain the
 // existing literal extractor instead of treating the header as narration.
 const literal=window.StudioChatIntent?.speechLiteral?.(text)||'';
 if(blocks.length===1&&blocks[0].terminated&&!blocks[0].voice&&literal&&!blocks[0].body.includes(literal))blocks=[];
 const block=blocks.find(b=>caret>=b.start&&caret<=b.end);
 return {blocks,block};
}
function assignBlockVoice(text,block,voice){
 const trailing=block.body.match(/[ \t]*$/u)?.[0]||'';
 const clean=block.body.trim().replace(/\(\s*(?:голос|voice)\s*:\s*[^()\r\n]{1,80}\)\s*/iu,'').trimStart();
 return text.slice(0,block.start)+'Озвучь: (голос: '+voice+') '+clean+(clean?trailing:'')+text.slice(block.end);
}
function makePrompt(scope,kind,value,text,selectionStart=0,selectionEnd=selectionStart){
 const current=String(text||'');
 if(kind==='speech'&&scope==='chat'){
   const {blocks,block}=speechTarget(current,selectionStart);
   if(block&&(blocks.length>1||block.terminated))return assignBlockVoice(current,block,value);
   if(blocks.length&&!block){const head=current.slice(0,selectionStart),tail=current.slice(selectionEnd);return head+(head&&!/\s$/u.test(head)?'\n':'')+prefixes.speech+'(голос: '+value+') '+current.slice(selectionStart,selectionEnd)+tail;}
 }
 if(scope==='speech'){
   const marker='(голос: '+value+') ';
   if(selectionEnd>selectionStart)return markVoiceSelection(current,value,selectionStart,selectionEnd);
   return marker+current.replace(markerPattern,'');
 }
 if(scope==='image'||scope==='video')return styled(current,value);
 let body=stripGeneratedPrefix(current).trim();if(body===current.trim())body=stripNaturalLead(body,kind).trim();
 if(kind==='speech'&&!window.StudioChatIntent?.mediaCompound?.(current)){const literal=window.StudioChatIntent?.speechLiteral?.(current);if(literal)body=literal;}
 if(kind==='speech'){const offset=body?current.lastIndexOf(body):-1;if(offset>=0&&selectionEnd>selectionStart&&selectionEnd>offset){return prefixes.speech+markVoiceSelection(body,value,Math.max(0,selectionStart-offset),Math.min(body.length,selectionEnd-offset))}return prefixes.speech+'(голос: '+value+') '+body.replace(markerPattern,'');}
 if(kind==='image'||kind==='edit'||kind==='video')return prefixes[kind]+styled(body,value);
 if(kind==='chart')return (value==='3d'?'Построй 3D-поверхность: ':'Построй график функции: ')+body;
 if(kind==='ocr'){if(value==='explain')return 'Распознай текст на фото: '+body+'\nЗатем объясни содержание простыми словами.';if(value==='solve')return 'Реши задачу по приложенной фотографии. '+body;return prefixes.ocr+body;}
 if(kind==='upscale')return 'Улучши фото ('+value+'×): '+body;
 if(kind==='transcription')return 'Распознай речь (язык: '+value+'): '+body;
 return (prefixes[kind]||'')+body;
}
function element(tag,cls,text){const x=document.createElement(tag);if(cls)x.className=cls;if(text!==undefined)x.textContent=text;return x}
function mount({scope,input,apply,auto=false}){
 const btn=element('button','ghost studio-marker-trigger'),glyph=document.createElementNS('http://www.w3.org/2000/svg','svg'),path=document.createElementNS(glyph.namespaceURI,'path');
 btn.type='button';btn.title=scope==='chat'?(globalThis.StudioI18n?.t('Медиа и параметры')??'Медиа и параметры'):'Маркеры и параметры';btn.setAttribute('aria-label',btn.title);btn.setAttribute('aria-haspopup','dialog');btn.setAttribute('aria-expanded','false');glyph.setAttribute('viewBox','0 0 24 24');glyph.setAttribute('fill','none');glyph.setAttribute('stroke','currentColor');glyph.setAttribute('stroke-width','1.7');glyph.setAttribute('stroke-linecap','round');glyph.setAttribute('stroke-linejoin','round');glyph.setAttribute('aria-hidden','true');path.setAttribute('d','M4 8h16M4 16h16M9 5v6M15 13v6');glyph.append(path);btn.append(glyph,element('span','studio-marker-label',scope==='chat'?'Медиа':'Маркеры'));
  const suggestion=auto?element('button','ghost studio-auto-marker','✦'):null;
 if(suggestion){suggestion.type='button';suggestion.hidden=true;suggestion.setAttribute('aria-haspopup','dialog');suggestion.setAttribute('aria-expanded','false')}
 const popup=element('div','studio-marker-popup hidden');popup.setAttribute('role','dialog');popup.setAttribute('aria-label',(globalThis.StudioI18n?.t('Медиа и параметры')??'Медиа и параметры'));document.body.append(popup);
 let opened=false,disposed=false,page=scope==='chat'?null:scope,selection=[0,0],anchorButton=btn,detected=null,dismissed=null,fromAuto=false,intentKey=null;
 function place(){
   if(!opened)return;
   const r=anchorButton.getBoundingClientRect(),w=Math.min(296,innerWidth-16);
   popup.style.width=w+'px';const height=popup.getBoundingClientRect().height;
   // The chat always opens from the same floating marker. Prefer the room to
   // its left; on narrow screens keep the panel above, inside the viewport.
   const rail=anchorButton.closest('.studio-composer-rail');const side=(rail?.dataset.placement==='side'||anchorButton===suggestion&&suggestion?.dataset.placement==='side')&&r.left>=w+16;
   const above=r.top>=height+16;
   const left=side?r.left-w-8:r.left,top=side?r.bottom-height:above?r.top-height-8:r.bottom+8;
   popup.dataset.markerPlacement=side?'left':'above';
   popup.dataset.markerAnchor=rail||anchorButton===suggestion?'floating':'button';
   popup.style.left=Math.max(8,Math.min(innerWidth-w-8,left))+'px';
   popup.style.top=Math.max(8,Math.min(innerHeight-height-8,top))+'px';
 }
 function close(focus=false){if(!opened)return;const target=fromAuto?suggestion:btn;opened=false;popup.classList.add('hidden');btn.setAttribute('aria-expanded','false');suggestion?.setAttribute('aria-expanded','false');refreshIntent(btn.disabled);if(focus&&target?.isConnected&&!target.hidden)target.focus()}
 function choose(kind,value){if(fromAuto)dismissed=intentKey;close();if(apply)apply({kind,value,selectionStart:selection[0],selectionEnd:selection[1],makePrompt});else if(input){input.value=makePrompt(scope,kind,value,input.value,...selection);input.dispatchEvent(new Event('input',{bubbles:true}));input.focus();}}
 function drawVoiceOptions(list){
   const search=element('input','studio-marker-search');search.type='search';search.placeholder=(globalThis.StudioI18n?.t('Поиск голосов')??'Поиск голосов');search.setAttribute('aria-label',(globalThis.StudioI18n?.t('Поиск голосов')??'Поиск голосов'));
   const results=element('div','studio-marker-voice-groups');list.append(search,results);
   const render=()=>{
     results.replaceChildren();const query=search.value.trim().toLowerCase();
     for(const [index,group] of voiceGroups.entries()){
       const rows=group.voices.filter(v=>!query||(v.id+' '+v.label+' '+group.label).toLowerCase().includes(query));if(!rows.length)continue;
       const details=element('details','studio-marker-voice-group'),summary=element('summary','studio-marker-option',group.label+' · '+rows.length);
       details.open=Boolean(query)||index===0;details.append(summary);
       for(const voice of rows){const b=element('button','studio-marker-option',voice.label);b.type='button';b.dataset.markerOption=voice.id;b.title=voice.id;b.onclick=()=>choose('speech',voice.id);details.append(b)}
       details.addEventListener('toggle',place);results.append(details);
     }
     if(!results.children.length)results.append(element('p','studio-auto-hint','Голоса не найдены.'));
     if(opened)place();
   };
   search.addEventListener('input',render);render();
   void loadVoiceOptions().then(changed=>{if(changed&&opened&&page==='speech'&&list.isConnected)render()});
 }

 function draw(){popup.replaceChildren();if(fromAuto){const notice=element('p','studio-auto-hint','Распознано: '+(spec[page]?.label||'')+(page==='speech'&&/^speech:\d+$/.test(intentKey||'')?' · фрагмент '+(Number(intentKey.split(':')[1])+1):''));popup.append(notice)}const head=element('div','studio-marker-head'),title=element('strong',null,page?spec[page]?.hint:'Выбери действие');if(page&&scope==='chat'&&!fromAuto){const back=element('button','ghost studio-marker-back','←');back.type='button';back.setAttribute('aria-label',(globalThis.StudioI18n?.t('Назад к инструментам')??'Назад к инструментам'));back.onclick=()=>{page=null;draw();place();popup.querySelector('button')?.focus()};head.append(back)}head.append(title);const dismiss=element('button','ghost studio-marker-back','×');dismiss.type='button';dismiss.setAttribute('aria-label',(globalThis.StudioI18n?.t('Закрыть')??'Закрыть'));dismiss.onclick=()=>{if(fromAuto){dismissed=intentKey;close();refreshIntent()}else close(true)};head.append(dismiss);popup.append(head);const list=element('div','studio-marker-list');if(!page){for(const [kind,data] of Object.entries(spec)){const b=element('button','studio-marker-option',data.label);b.type='button';b.dataset.markerCategory=kind;b.onclick=()=>{page=kind;draw();place();popup.querySelector('[data-marker-option]')?.focus()};list.append(b)}}else if(page==='speech'){drawVoiceOptions(list)}else{const data=spec[page];for(const [value,label] of data?.options||[]){const b=element('button','studio-marker-option',label);b.type='button';b.dataset.markerOption=value;b.onclick=()=>choose(page,value);list.append(b)}}popup.append(list);if(fromAuto){const skip=element('button','ghost studio-marker-dismiss','Не предлагать для этого запроса');skip.type='button';skip.onclick=()=>{dismissed=intentKey;close();refreshIntent();input?.focus()};popup.append(skip)}}
  function openPanel(isAuto=false){
   if(opened&&fromAuto===isAuto){close();return}
   if(opened)close();fromAuto=isAuto;anchorButton=isAuto?suggestion:btn;
   selection=[input?.selectionStart??0,input?.selectionEnd??0];page=isAuto?detected:scope==='chat'?null:scope;
   if(isAuto&&!page)return;opened=true;refreshIntent(btn.disabled);draw();popup.classList.remove('hidden');btn.setAttribute('aria-expanded','true');anchorButton.setAttribute('aria-expanded','true');place();popup.querySelector('[data-marker-category],[data-marker-option]')?.focus();
 }
 btn.onclick=()=>openPanel(false);
 if(suggestion)suggestion.onclick=()=>{openPanel(true)};
 function refreshIntent(disabled=false){
   if(!suggestion)return;
   const text=String(input?.value||'');const next=detectIntent(text);
   const target=next==='speech'?speechTarget(text,input?.selectionStart??text.length):null;
   const key=target?.blocks.length?(target.block?'speech:'+target.block.index:null):next;
   if(key!==intentKey){dismissed=null;intentKey=key}
   if(next!==detected){detected=next;if(opened&&fromAuto)close()}
   if(!text.trim())dismissed=null;
   const rail=suggestion.closest('.studio-composer-rail'),composer=suggestion.closest('.chat-composer'),main=composer?.closest('.chat-main');
   if(composer){const left=composer.getBoundingClientRect().left-Math.max(0,main?.getBoundingClientRect().left??0);suggestion.dataset.placement=left>=48?'side':'above';if(rail)rail.dataset.placement=suggestion.dataset.placement}
   const configured=target?.blocks.length?(!target.block||!!target.block.voice):hasSettings(text,next);
   const visible=!!key&&!disabled&&!composer?.classList.contains("input-collapsed")&&dismissed!==key&&!configured;
   suggestion.hidden=!visible;
   if(next){suggestion.title='Предложить параметры: '+spec[next].label+(target?.block?' · фрагмент '+(target.block.index+1):'');suggestion.setAttribute('aria-label',suggestion.title)}
   if(!visible&&opened&&fromAuto)close();
 }
 function outside(e){if(opened&&!popup.contains(e.target)&&!btn.contains(e.target)&&!suggestion?.contains(e.target))close()}
 function key(e){if(opened&&e.key==='Escape'){e.preventDefault();close(true)}}
 function dispose(){if(disposed)return;disposed=true;close();popup.remove();document.removeEventListener('pointerdown',outside,true);document.removeEventListener('keydown',key,true);window.removeEventListener('resize',onResize);window.removeEventListener('scroll',place,true);watch.disconnect();resize?.disconnect();input?.removeEventListener('click',onCaret);input?.removeEventListener('keyup',onCaret);input?.removeEventListener('select',onCaret)}
 const watch=new MutationObserver(()=>{if(!btn.isConnected)dispose()});watch.observe(document.body,{subtree:true,childList:true});
 function onCaret(){if(!opened)refreshIntent(btn.disabled)}input?.addEventListener('click',onCaret);input?.addEventListener('keyup',onCaret);input?.addEventListener('select',onCaret);
 function onResize(){refreshIntent(btn.disabled);place()}const resize=auto&&typeof ResizeObserver==='function'?new ResizeObserver(onResize):null;if(input)resize?.observe(input);document.addEventListener('pointerdown',outside,true);document.addEventListener('keydown',key,true);window.addEventListener('resize',onResize);window.addEventListener('scroll',place,true);
 return {button:btn,suggestion,refreshIntent,close,dispose};
}
window.StudioMediaMarkers=Object.freeze({mount,makePrompt,detectIntent,voiceLabel,loadVoiceOptions});
})();