(()=>{
'use strict';
const ACTIONS={idle:'Покой',thinking:'Размышление',working:'Выполнение',success:'Успех',error:'Ошибка',recording:'Запись речи'};
const BUILTINS={orbit:'Орбита',lumen:'Люмен',crystal:'Кристалл',spark:'Искра',pixelCat:'Пиксельный кот',pixelFox:'Пиксельный лис',pixelBot:'Мини-робот',pixelSlime:'Слизень',pixelGhost:'Привидение'};
const POSITIONS={right:'Справа (предпочтительно)',left:'Слева (предпочтительно)',center:'Автоматически по центру края',custom:'Положение на этом экране'};
const reduced=matchMedia('(prefers-reduced-motion: reduce)'),urls=new Map(),drafts=new Map();
let state=null,loading=null,epoch=0,busy=false,editor=null,companion=null,action='idle',actionTimer=0,previewAction='idle',drag=null,suppressClick=false,flinging=false,flightAnimation=null;
const el=(tag,cls='',text='')=>{const n=document.createElement(tag);if(cls)n.className=cls;if(text)n.textContent=text;return n};
const btn=(text,onClick,cls='ghost persona-button')=>{const b=el('button',cls,text);b.type='button';b.addEventListener('click',onClick);return b};
const field=(label,control)=>{const n=el('label','persona-field');n.append(el('span','persona-label',label),control);return n};
const selected=()=>state?.profiles?.find(p=>p.id===state.activeId);
const validAction=a=>Object.hasOwn(ACTIONS,a);

// Local vector signs and distinct reaction motifs, also used with custom avatars.
const REACTION_PATHS={
 idle:'M19 15A8 8 0 0 1 9 5a8 8 0 1 0 10 10ZM18 3v6M15 6h6',
 thinking:'M5 10a7 7 0 1 1 14 0c0 3-2 4-4 5l-1 3h-4l-1-3c-2-1-4-2-4-5ZM10 21h4M10 10l2 2 2-2',
 working:'M12 3v3M12 18v3M3 12h3M18 12h3M5.6 5.6l2.2 2.2m8.4 8.4 2.2 2.2m0-12.8-2.2 2.2m-8.4 8.4-2.2 2.2M12 6.5a5.5 5.5 0 1 1 0 11 5.5 5.5 0 0 1 0-11ZM12 10a2 2 0 1 1 0 4 2 2 0 0 1 0-4Z',
 success:'M4 13l5 5L20 6M4 4v4M2 6h4m12 13v3m-1.5-1.5h3',
 error:'M12 3 2 21h20L12 3ZM12 9v5m0 3v.2',
 recording:'M9 5a3 3 0 0 1 6 0v6a3 3 0 0 1-6 0V5ZM5 11a7 7 0 0 0 14 0M12 18v4m-4 0h8'
};
const REACTION_MOTIFS={
 idle:'M11 68q5-4 9 0t9 0M75 82q5-4 9 0t9 0M14 30h1',
 thinking:'M7 39a4 4 0 1 1 8 0 4 4 0 0 1-8 0ZM17 28a6 6 0 1 1 12 0 6 6 0 0 1-12 0ZM30 16a8 8 0 1 1 16 0 8 8 0 0 1-16 0Z',
 working:'M8 36h17M4 47h14M11 58h13M78 77h18m-14-6 6 6-6 6M28 88h44',
 success:'M13 21v14m-7-7h14m-12-5 10 10m0-10-10 10M83 56v16m-8-8h16m-13-5 10 10m0-10-10 10M24 80l-6 8m16-3 3 7m31-11 5 7',
 error:'M8 28l9 8-7 6 10 9M92 46l-9 7 7 5-10 8M34 79l-6 9m40-9 6 9',
 recording:'M2 46v8M8 40v20M14 34v32M20 43v14M80 42v16M86 34v32M92 40v20M98 46v8'
};
function reactionSvg(tag,attrs){const n=document.createElementNS('http://www.w3.org/2000/svg',tag);for(const [k,v] of Object.entries(attrs))n.setAttribute(k,String(v));return n}
function reactionIcon(act){
 const icon=reactionSvg('svg',{viewBox:'0 0 24 24',class:'persona-reaction-icon','aria-hidden':'true',focusable:'false'});icon.append(reactionSvg('path',{d:REACTION_PATHS[act]||REACTION_PATHS.idle}));return icon
}
function reactionEffect(act){
 const svg=reactionSvg('svg',{viewBox:'0 0 100 100',class:'persona-action-effect','data-reaction':act,'aria-hidden':'true',focusable:'false'});
 const motif=reactionSvg('g',{class:'persona-effect-motif'});motif.append(reactionSvg('path',{d:REACTION_MOTIFS[act]||REACTION_MOTIFS.idle}));
 const sign=reactionSvg('g',{class:'persona-effect-sign',transform:'translate(76 4)'});sign.append(reactionSvg('rect',{x:-2,y:-2,width:28,height:28,rx:9,class:'persona-effect-back'}),reactionSvg('path',{d:REACTION_PATHS[act]||REACTION_PATHS.idle}));svg.append(motif,sign);return svg
}


const PERSONA_EN={
 'Персонажи':'Characters','Персонаж':'Character','Студия персонажей':'Character studio','Выберите образ и настройте, как он будет реагировать на вашу работу.':'Choose an appearance and customize how it responds to your work.',
 'Локальное хранилище':'Local storage','Сохранено в Studio и доступно с подключённых устройств.':'Saved in Studio and available on connected devices.',
 'Предпросмотр':'Preview','Активный образ':'Active character','На экране':'On screen','Скрыт':'Hidden','Показать на экране':'Show on screen','Скрыть с экрана':'Hide from screen','Скрыть на этом экране':'Hide on this screen','Показать на этом экране':'Show on this screen','Профили':'Profiles','Активный':'Active','AI-персонаж':'AI character','Выберите персонажа, чтобы использовать его.':'Select a character to use it.',
 'Новый персонаж':'New character','Имя нового персонажа':'New character name','Создать':'Create','Создать с AI':'Create with AI','Библиотека образов':'Appearance library','Настроить образ':'Customize','Реакции':'Reactions','Импорт анимаций':'Import animations','AI-генератор':'AI generator',
 'Не удалось загрузить создание персонажа.':'Character creation is unavailable.','Выбран образ':'Selected appearance','Закрыть':'Close','Голос персонажа':'Character voice','Этим голосом персонаж отвечает во время голосового звонка. Настройка сохраняется отдельно для каждого профиля.':'The character uses this voice during voice calls. Each character has its own setting.','Быстрый · Windows':'Fast · Windows','Обычный · Silero':'Natural · Silero','Автоматически':'Automatic','Русский':'Russian','Загружаем локальные голоса…':'Loading local voices…','Сохранить голос':'Save voice','По умолчанию':'Default','Движок озвучки':'Speech engine','Язык ответа':'Response language','Голос':'Voice','Автоматический голос':'Automatic voice','Сохранённый голос недоступен':'Saved voice unavailable','Выберите другой доступный голос или автоматический режим.':'Choose an available voice or automatic mode.','Silero сейчас недоступен из-за политики Windows; настройку можно сохранить, но голос не будет звучать до восстановления доступа.':'Silero is currently blocked by Windows policy. Selection will be saved but cannot speak until available.','Доступные локальные голоса · ':'Available local voices · ','Для этого языка нет подтверждённых локальных голосов.':'No verified local voices for this language.','Голос сохранён.':'Voice saved.','Не удалось получить каталог голосов. Попробуйте открыть настройки повторно.':'Could not load voices. Reopen character settings and try again.','Покой':'Idle','Размышление':'Thinking','Выполнение':'Working','Успех':'Success','Ошибка':'Error','Запись речи':'Recording','Орбита':'Orbit','Люмен':'Lumen','Кристалл':'Crystal','Искра':'Spark','Пиксельный кот':'Pixel cat','Пиксельный лис':'Pixel fox','Мини-робот':'Mini robot','Слизень':'Slime','Привидение':'Ghost',
 'Справа (предпочтительно)':'Prefer right edge','Слева (предпочтительно)':'Prefer left edge','Автоматически по центру края':'Auto, centered along edge','Положение на этом экране':'Position on this screen','На узком экране размер адаптируется, чтобы персонаж не перекрывал элементы.':'On narrow screens the character adapts its size to avoid covering controls.','Имя':'Name','Образ':'Appearance','Расположение':'Position','Размер':'Size','Настройки образа':'Appearance settings','Настройки персонажа':'Character settings','Текущий образ':'Current appearance','Применить образ':'Apply appearance','Имя и размер сохраняются в Studio. Положение и видимость относятся к этому экрану.':'Name and size are saved in Studio. Position and visibility are specific to this screen.','Пользовательские реакции и AI-дизайн сохраняются; выбранный встроенный образ используется как запасной.':'Custom reactions and AI design are retained; the selected built-in appearance is a fallback.',
 'Имя, встроенный образ и положение персонажа на экране.':'Name, built-in appearance and on-screen position.',
 'Показывать персонажа поверх разделов':'Show character above pages','Сохранить настройки':'Save settings','Вернуть положение':'Reset position','Удалить персонажа':'Delete character','Удалить персонажа?':'Delete character?','Будут удалены его настройки и загруженные реакции. Это действие нельзя отменить.':'Its settings and imported reactions will be deleted permanently.',
 'Убрать AI-дизайн':'Remove AI design','Убрать AI-дизайн?':'Remove AI design?','Персонаж вернётся к встроенному образу. Загруженные реакции сохранятся.':'The character will return to its built-in appearance. Imported reactions will be kept.',
 'Анимации и аватары':'Animations and avatars','PNG, JPEG, GIF или WebP · до 2 МБ на действие · до 1024×1024.':'PNG, JPEG, GIF or WebP · up to 2 MB per action · up to 1024×1024.',
 'Встроенная реакция':'Built-in response','AI-реакция':'AI response','Загрузить':'Upload','Заменить':'Replace','Убрать':'Remove','Убрать изображение?':'Remove image?',
 'Файлы реакций можно заменить отдельно. При уменьшении движения используется статичный образ.':'Reaction files can be replaced individually. Reduced motion uses a static appearance.',
 'Персонаж выбран.':'Character selected.','Персонаж создан.':'Character created.','Настройки сохранены.':'Settings saved.','Положение сброшено.':'Position reset.','Персонаж удалён.':'Character deleted.','Аватар сохранён.':'Avatar saved.','Реакция удалена.':'Reaction removed.','AI-дизайн удалён.':'AI design removed.','Загрузка персонажей…':'Loading characters…',
 'Галерея встроенных образов':'Built-in appearance gallery','На экране отображается выбранный персонаж.':'The selected character appears on screen.',
 'Доступные реакции':'Available reactions','Профиль':'Profile','Файлы реакций':'Reaction files'
};
const tx=s=>typeof s==='string'&&(document.documentElement.lang||'ru').startsWith('en')?(PERSONA_EN[s]??globalThis.StudioI18n?.t?.(s)??s):s;
const personaChange=()=>window.dispatchEvent(new CustomEvent('studio:persona-change'));

const apiContext=()=>editor?.ctx||companion?.ctx;
function note(message,isError=false){
 const target=editor?.root?.isConnected?editor.status:null;
 if(target){target.textContent=message;target.classList.toggle('persona-error',isError)}
 else apiContext()?.toast?.(message,isError);
}
function clearURLs(){
 for(const [k,v] of urls){URL.revokeObjectURL(v);urls.delete(k)}
}
function pruneURLs(){
 const active=new Set();for(const p of state?.profiles||[])for(const [a,asset] of Object.entries(p.assets||{}))active.add(p.id+':'+a+':'+asset.id);
 for(const [k,v] of urls)if(!active.has(k)){URL.revokeObjectURL(v);urls.delete(k)}
 if(urls.size>16){for(const [k,v] of urls){if(urls.size<=12)break;URL.revokeObjectURL(v);urls.delete(k)}}
}
async function load(ctx,force=false){
 if(state&&!force)return state;
 if(loading)return loading;
 const generation=epoch;const pending=(async()=>{const r=await ctx.api('/personas');if(!r||!Array.isArray(r.profiles)||!r.profiles.length||!Number.isSafeInteger(r.revision))throw Error('Не удалось загрузить персонажей.');
  if(generation!==epoch)throw Error('Сеанс завершён.');state=r;pruneURLs();personaChange();return r})().finally(()=>{if(loading===pending)loading=null});loading=pending;
 return loading;
}
function updateCompanion(){
 const c=companion;if(!c?.root.isConnected)return;const p=selected();c.root.hidden=!p||!p.visible;if(!p){closePanel(c);return}
 c.name.textContent=p.name;c.status.textContent=ACTIONS[action];c.button.setAttribute('aria-label',p.name+'. '+ACTIONS[action]+'. Открыть меню спутника.');c.root.dataset.action=action;
 if(c.panelName)c.panelName.textContent=p.name;
 if(c.panelStatus)c.panelStatus.textContent=ACTIONS[action];
 if(!p.visible)closePanel(c);
 if(!drag&&!flinging)place(c.root,p);
 paintAvatar(c.avatar,p,action,c.ctx);
 if(c.panel&&!c.panel.hidden)placePanel(c);
}
function renderViews(){
 updateCompanion();if(editor?.root?.isConnected)draw(editor);
}
async function mutate(input,ctx=apiContext(),{redraw=true,route='/personas/change'}={}){
 if(!ctx||!state||busy)throw Error('Дождитесь завершения сохранения.');
 busy=true;if(editor?.root?.isConnected)editor.root.classList.add('persona-saving');
 try{
  state=await ctx.api(route,{method:'POST',body:JSON.stringify({...input,revision:state.revision})});pruneURLs();
  if(redraw)renderViews();else updateCompanion();personaChange();return state
 }catch(e){if(e.status===409){await load(ctx,true);renderViews()}throw e}
 finally{busy=false;if(editor?.root?.isConnected)editor.root.classList.remove('persona-saving')}
}
// Original, self-contained 16x16 pixel characters; each rectangle is an integer pixel block.
const PIXELS={
 pixelCat:{body:[
  [2,2,2,5,'ink'],[4,3,2,5,'ink'],[10,3,2,5,'ink'],[12,2,2,5,'ink'],
  [2,3,2,4,'base'],[4,4,2,3,'accent'],[10,4,2,3,'accent'],[12,3,2,4,'base'],
  [3,6,10,1,'ink'],[2,7,12,5,'ink'],[3,12,10,2,'ink'],
  [4,7,8,1,'light'],[3,8,10,4,'base'],[4,12,8,1,'shade'],
  [3,13,3,1,'shade'],[10,13,3,1,'shade'],[7,10,2,1,'accent'],
  [5,11,6,1,'light'],[1,9,2,1,'light'],[13,10,2,1,'light']
 ],eyes:[[5,9,1,2],[10,9,1,2]],colors:{ink:'#37304d',base:'#a69bd5',light:'#d7d0f0',shade:'#6b5c9b',accent:'#e9a6b6',eye:'#352840'}},
 pixelFox:{body:[
  [2,1,1,6,'ink'],[3,2,1,5,'ink'],[4,3,2,5,'ink'],[10,3,2,5,'ink'],[12,2,1,5,'ink'],[13,1,1,6,'ink'],
  [3,3,1,5,'base'],[4,4,2,4,'accent'],[10,4,2,4,'accent'],[12,3,1,5,'base'],
  [5,5,6,1,'ink'],[3,6,10,2,'ink'],[2,8,12,3,'ink'],[3,11,10,1,'ink'],[5,12,6,1,'ink'],[7,13,2,1,'ink'],
  [4,7,8,1,'light'],[3,8,10,3,'base'],[4,10,3,2,'cream'],[9,10,3,2,'cream'],[6,11,4,2,'cream'],[7,12,2,1,'ink'],[4,5,1,2,'base'],[11,5,1,2,'base'],
  [1,11,2,1,'shade'],[13,11,2,1,'shade']
 ],eyes:[[5,8,1,2],[10,8,1,2]],colors:{ink:'#4b2d2b',base:'#df905d',light:'#ffd2a0',shade:'#ad563d',accent:'#9a574c',cream:'#fff0df',eye:'#4b2d2b'}},
 pixelBot:{body:[
  [7,1,2,2,'ink'],[7,1,1,1,'accent'],[7,3,2,1,'light'],[4,4,8,1,'ink'],[3,5,10,8,'ink'],
  [2,7,2,4,'shade'],[12,7,2,4,'shade'],[4,5,8,1,'light'],[4,6,8,6,'base'],[5,7,6,4,'screen'],
  [5,11,6,1,'shade'],[5,13,2,1,'ink'],[9,13,2,1,'ink'],[7,12,2,1,'accent'],[4,6,1,1,'accent']
 ],eyes:[[6,8,1,2],[9,8,1,2]],colors:{ink:'#25494b',base:'#83b9b1',light:'#c8f1e2',shade:'#548e88',accent:'#f2ce86',screen:'#263d49',eye:'#c0ffe0'}},
 pixelSlime:{body:[
  [6,4,4,1,'ink'],[4,5,8,1,'ink'],[3,6,10,1,'ink'],[2,7,12,6,'ink'],[3,13,10,1,'ink'],
  [6,5,4,1,'light'],[4,6,8,1,'base'],[3,7,10,5,'base'],[4,12,8,1,'shade'],[4,7,2,2,'light'],
  [7,11,2,1,'ink'],[3,10,2,1,'accent'],[11,10,2,1,'accent'],[7,2,2,1,'light']
 ],eyes:[[5,9,1,2],[10,9,1,2]],colors:{ink:'#28513f',base:'#83c8a4',light:'#c7f7d8',shade:'#4e9c78',accent:'#f2d594',eye:'#28513f'}},
 pixelGhost:{body:[
  [6,2,4,1,'ink'],[4,3,8,1,'ink'],[3,4,10,1,'ink'],[2,5,12,7,'ink'],[2,12,3,2,'ink'],[6,12,4,2,'ink'],[11,12,3,2,'ink'],
  [4,4,8,1,'light'],[3,5,10,7,'base'],[3,12,2,1,'shade'],[6,12,4,1,'base'],[11,12,2,1,'shade'],
  [4,5,2,2,'light'],[4,10,2,1,'accent'],[10,10,2,1,'accent'],[7,10,2,1,'ink']
 ],eyes:[[5,7,2,2],[9,7,2,2]],colors:{ink:'#55516a',base:'#d6d5ed',light:'#f7f4ff',shade:'#a8a2c6',accent:'#eeb7d2',eye:'#49415e'}}
};

// Lightweight 24x24 stage. Pixel props sit in front of the character and the
// three work poses rotate on a single CSS timeline; no jobs or timers are made.
function pixelScene(svg,act,colors={}){
 const palette={ink:'#302833',case:'#756987',rim:'#c4b1ce',screen:'#293d48',line:'#9ce3ce',blue:'#74afd5',warm:'#f5c27c',paper:'#f3ded0',paw:colors.base||'#cca783',shade:colors.shade||'#936c61',alarm:'#e5a292'};
 function group(parent,cls,attrs={}){const g=reactionSvg('g',{class:cls,...attrs});parent.append(g);return g}
 function pixels(g,items){for(const [x,y,w,h,key] of items)g.append(reactionSvg('rect',{x,y,width:w,height:h,fill:palette[key]}))}
 function laptop(parent,broken=false){
  pixels(parent,[[5,12,14,9,'ink'],[6,13,12,7,'rim'],[7,14,10,5,'screen'],[4,20,16,2,'ink'],[5,20,14,1,'case'],[9,20,6,1,'rim']]);
  const lines=group(parent,'persona-scene-screen');
  if(broken)pixels(lines,[[10,14,1,1,'alarm'],[11,15,2,1,'alarm'],[13,14,1,1,'alarm'],[12,16,1,2,'alarm'],[11,18,3,1,'alarm']]);
  else pixels(lines,[[8,15,4,1,'line'],[8,17,7,1,'blue'],[13,15,3,1,'warm']]);
  const hands=group(parent,'persona-scene-paws');pixels(hands,[[4,18,3,2,'shade'],[4,17,3,2,'paw'],[17,17,3,2,'paw'],[17,18,3,2,'shade']]);
 }
 if(act==='working'){
  const desk=group(svg,'persona-scene-desk');
  pixels(desk,[[2,22,20,1,'ink'],[3,21,18,1,'case']]);
  const a=group(svg,'persona-work-scene',{'data-scene':'laptop'});laptop(a);
  const b=group(svg,'persona-work-scene',{'data-scene':'desktop'});
  if(colors.base)pixels(b,[[5,13,7,8,'shade'],[6,14,5,5,'paw'],[7,19,3,2,'paw'],[4,20,3,1,'ink'],[10,20,3,1,'ink'],[10,15,2,4,'shade'],[11,16,2,3,'paw']]);
  pixels(b,[[13,9,10,9,'ink'],[14,10,8,7,'rim'],[15,11,6,5,'screen'],[17,18,2,2,'case'],[15,20,6,1,'ink'],[8,20,8,2,'ink'],[9,20,6,1,'rim'],[20,19,2,2,'case']]);
  const screen=group(b,'persona-scene-screen');pixels(screen,[[16,12,3,1,'line'],[16,14,4,1,'blue'],[19,12,1,1,'warm']]);
  pixels(group(b,'persona-scene-paws'),[[10,17,3,2,'paw'],[11,19,3,1,'shade']]);
  const c=group(svg,'persona-work-scene',{'data-scene':'tablet'});
  if(colors.base)pixels(c,[[11,13,8,8,'shade'],[12,14,6,6,'paw'],[11,20,3,1,'ink'],[16,20,3,1,'ink']]);
  pixels(c,[[3,12,12,9,'ink'],[4,13,10,7,'rim'],[5,14,8,5,'screen'],[6,15,5,1,'paper'],[6,17,4,1,'blue'],[12,16,1,3,'line']]);
  pixels(group(c,'persona-scene-screen'),[[6,18,6,1,'line']]);
  pixels(group(c,'persona-scene-paws'),[[13,17,4,2,'paw'],[14,16,2,1,'shade'],[15,14,1,3,'warm'],[16,13,1,2,'paper']]);
 }else if(act==='thinking'){
  const notes=group(svg,'persona-scene-notes');pixels(notes,[[4,16,16,6,'ink'],[5,15,6,1,'paper'],[13,15,6,1,'paper'],[5,16,6,5,'paper'],[13,16,6,5,'paper'],[11,16,2,5,'case'],[6,17,4,1,'case'],[6,19,3,1,'case'],[14,17,4,1,'case'],[14,19,3,1,'case'],[4,18,2,2,'paw'],[18,18,2,2,'paw']]);
  pixels(group(notes,'persona-scene-pencil'),[[16,13,1,4,'warm'],[17,12,1,2,'paper']]);
 }else if(act==='success'){
  const trophy=group(svg,'persona-scene-trophy');pixels(trophy,[[15,12,7,5,'warm'],[14,13,2,3,'warm'],[21,13,2,3,'warm'],[16,13,5,3,'paper'],[17,17,3,2,'warm'],[16,19,5,2,'case'],[15,20,7,1,'warm'],[13,16,3,2,'paw']]);
 }else if(act==='error'){
  const broken=group(svg,'persona-scene-broken');laptop(broken,true);
 }else if(act==='recording'){
  const mic=group(svg,'persona-scene-mic');pixels(mic,[[17,11,4,1,'ink'],[16,12,6,5,'ink'],[17,12,4,4,'rim'],[18,13,2,2,'case'],[18,17,2,4,'case'],[17,19,4,1,'paw'],[17,21,4,1,'ink']]);
  pixels(group(svg,'persona-scene-wave'),[[2,12,1,3,'blue'],[4,10,1,7,'line'],[6,12,1,3,'blue']]);
 }
}
function genericScene(act){
 const svg=reactionSvg('svg',{viewBox:'0 0 24 24',class:'persona-generic-scene','data-scene-action':act,'shape-rendering':'crispEdges','aria-hidden':'true',focusable:'false'});pixelScene(svg,act);return svg
}

function pixelArt(node,kind){
 const data=PIXELS[kind],ns='http://www.w3.org/2000/svg',svg=document.createElementNS(ns,'svg');svg.setAttribute('viewBox','0 0 16 16');svg.setAttribute('shape-rendering','crispEdges');svg.classList.add('persona-pixel-sprite');svg.setAttribute('aria-hidden','true');
 const rect=(parent,x,y,w,h,fill)=>{const n=document.createElementNS(ns,'rect');for(const [k,v] of Object.entries({x,y,width:w,height:h,fill}))n.setAttribute(k,String(v));parent.append(n)};
 const body=document.createElementNS(ns,'g'),eyes=document.createElementNS(ns,'g');eyes.classList.add('persona-pixel-eyes');
 for(const [x,y,w,h,color] of data.body)rect(body,x,y,w,h,data.colors[color]);
 for(const [x,y,w,h] of data.eyes)rect(eyes,x,y,w,h,data.colors.eye);
 const act=node.dataset.action;
 if(act==='idle')svg.append(body,eyes);
 else{svg.setAttribute('viewBox','0 0 24 24');const actor=reactionSvg('g',{transform:'translate(4 0)',class:act==='working'?'persona-work-actor':'persona-scene-actor'});actor.append(body,eyes);svg.append(actor);pixelScene(svg,act,data.colors)}
 node.classList.add('persona-pixel-art');node.append(svg);
 // Reaction motifs are rendered separately for the avatar host.
}
function builtinArt(kind,act='idle'){
 const node=el('div','persona-art');node.dataset.builtin=Object.hasOwn(BUILTINS,kind)?kind:'orbit';node.dataset.action=validAction(act)?act:'idle';
 if(Object.hasOwn(PIXELS,kind))pixelArt(node,kind);else for(const cls of ['persona-ring','persona-core','persona-eye persona-eye-a','persona-eye persona-eye-b','persona-signal persona-signal-a','persona-signal persona-signal-b','persona-signal persona-signal-c','persona-sparkle'])node.append(el('i',cls));
 node.setAttribute('aria-hidden','true');return node
}
function assetChoice(p,act){
 const exact=p.assets?.[act],idle=p.assets?.idle;
 if(exact&&(!reduced.matches||exact.frames===1))return {act,asset:exact};
 if(!p.design&&idle&&(!reduced.matches||idle.frames===1))return {act:'idle',asset:idle};
 return null
}
async function paintAvatar(container,p,act,ctx,{assetOnly=false}={}){
 const choice=assetOnly?(p.assets?.[act]&&(!reduced.matches||p.assets[act].frames===1)?{act,asset:p.assets[act]}:null):assetChoice(p,act);
 const key=choice?p.id+':'+choice.act+':'+choice.asset.id:p.design?'ai:'+p.id:'builtin:'+p.builtin;
 const mark=p.id+':'+act+':'+key;
 if(container.dataset.mark===mark)return;
 const fallback=()=>p.design&&window.StudioPersonaGenerator?.art(p.design,act)||builtinArt(p.builtin,act);
 const showArt=node=>{const staged=act!=='idle'&&!node.classList.contains('persona-pixel-art')&&!(node.tagName==='IMG'&&choice?.act===act);container.classList.toggle('persona-scene-staged',staged);const parts=[node];if(staged)parts.push(genericScene(act));parts.push(reactionEffect(act));container.replaceChildren(...parts)};
 container.dataset.mark=mark;container.dataset.action=act;showArt(fallback());
 if(!choice||!ctx?.raw)return;
 try{
  let u=urls.get(key);
  if(!u){
   const q=new URLSearchParams({profile:p.id,action:choice.act,id:choice.asset.id});
   const response=await ctx.raw('/personas/asset?'+q);if(!response.ok)throw Error('Изображение недоступно.');
   const blob=await response.blob();if(blob.size!==choice.asset.bytes||blob.type!==choice.asset.mime)throw Error('Изображение изменилось.');
   if(!state?.profiles?.some(p=>Object.values(p.assets||{}).some(a=>a.id===choice.asset.id)))return;
   u=URL.createObjectURL(blob);urls.set(key,u)
  }
  await Promise.resolve();if(container.dataset.mark!==mark||!container.isConnected)return;
  const image=el('img','persona-avatar-image');image.alt='';image.decoding='async';image.draggable=false;image.src=u;
  image.addEventListener('load',()=>{if(container.dataset.mark===mark&&container.isConnected)showArt(image)},{once:true});
  image.addEventListener('error',()=>{if(container.dataset.mark===mark)showArt(fallback())},{once:true});
  if(image.complete&&image.naturalWidth&&container.dataset.mark===mark)showArt(image)
 }catch{}
}
function place(root,p){
 root.dataset.position=p.position;root.style.setProperty('--persona-size',p.size+'px');
 if(p.position==='custom'){
  const pos=clampXY(p.x*innerWidth,p.y*innerHeight,root);root.style.left=pos.x+'px';root.style.top=pos.y+'px'
 }else{root.style.left='';root.style.top=''}
}
function clampXY(x,y,node){
 const w=node.offsetWidth||88,h=node.offsetHeight||100;
 const halfW=Math.min(w/2,innerWidth/2),halfH=Math.min(h/2,innerHeight/2);
 return {x:Math.min(Math.max(x,halfW+3),Math.max(halfW+3,innerWidth-halfW-3)),y:Math.min(Math.max(y,halfH+3),Math.max(halfH+3,innerHeight-halfH-3))}
}
function placePanel(c){
 const panel=c.panel;if(!panel||panel.hidden)return;
 const r=c.root.getBoundingClientRect(),v=window.visualViewport,minX=(v?.offsetLeft||0)+8,minY=(v?.offsetTop||0)+8,maxX=minX+(v?.width||innerWidth)-16,maxY=minY+(v?.height||innerHeight)-16;
 panel.style.maxWidth=Math.max(120,maxX-minX)+'px';panel.style.maxHeight=Math.max(80,maxY-minY)+'px';
 const w=panel.offsetWidth,h=panel.offsetHeight,gap=9;
 const preferLeft=r.left+r.width/2>innerWidth/2;
 let x=preferLeft?r.left-w-gap:r.right+gap,y=r.top+Math.min(10,r.height/4);
 if(x<minX||x+w>maxX){x=Math.min(Math.max(r.left+(r.width-w)/2,minX),Math.max(minX,maxX-w));y=r.bottom+gap;if(y+h>maxY)y=r.top-h-gap}
 panel.style.left=Math.max(minX,Math.min(x,maxX-w))+'px';panel.style.top=Math.max(minY,Math.min(y,maxY-h))+'px';
}
function closePanel(c=companion,restore=false){
 if(!c||!c.panel||c.panel.hidden)return;
 c.panel.hidden=true;c.button.setAttribute('aria-expanded','false');if(restore)c.button.focus({preventScroll:true});
}
function openPanel(c){
 if(c.panel.hidden===false){closePanel(c,true);return}
 if(!selected()?.visible)return;
 c.panel.hidden=false;c.button.setAttribute('aria-expanded','true');c.panelName.textContent=selected()?.name||'Спутник';c.panelStatus.textContent=ACTIONS[action];placePanel(c);c.panelInput.focus({preventScroll:true});requestAnimationFrame(()=>placePanel(c));
}
function makeQuickPanel(shell,c){
 const panel=el('section','persona-quick-panel');panel.hidden=true;panel.setAttribute('role','dialog');panel.setAttribute('aria-label',(globalThis.StudioI18n?.t('Быстрый запрос спутнику')??'Быстрый запрос спутнику'));panel.id='persona-quick-panel';
 const head=el('header','persona-quick-head'),titles=el('div','persona-quick-title'),panelName=el('strong','',selected()?.name||'Спутник'),panelStatus=el('small','',ACTIONS[action]);titles.append(panelName,panelStatus);
 const close=btn('×',()=>closePanel(c,true),'ghost persona-quick-close');close.setAttribute('aria-label',(globalThis.StudioI18n?.t('Закрыть меню персонажа')??'Закрыть меню персонажа'));head.append(titles,close);
 const form=el('form','persona-quick-form'),input=el('textarea','persona-quick-input');input.placeholder=(globalThis.StudioI18n?.t('Что нужно сделать?')??'Что нужно сделать?');input.rows=3;input.maxLength=8000;input.setAttribute('aria-label',(globalThis.StudioI18n?.t('Запрос локальной модели')??'Запрос локальной модели'));input.required=true;
 const status=el('p','persona-quick-status');status.setAttribute('role','status');
 const send=el('button','persona-quick-send','Отправить');send.type='submit';send.disabled=true;
 const actions=el('div','persona-quick-actions');
 const openChat=btn((globalThis.StudioI18n?.t('Открыть чат')??'Открыть чат'),()=>{closePanel(c);c.ctx.go?.('chat')},'ghost persona-quick-link');
 const settings=btn((globalThis.StudioI18n?.t('Настроить')??'Настроить'),()=>{closePanel(c);c.ctx.go?.('personas')},'ghost persona-quick-link');
 actions.append(openChat,settings);form.append(input,send,status);panel.append(head,el('p','persona-quick-copy','Запрос откроется отдельным локальным диалогом.'),form,actions);shell.append(panel);
 Object.assign(c,{panel,panelName,panelStatus,panelInput:input});c.button.setAttribute('aria-controls',panel.id);c.button.setAttribute('aria-expanded','false');
 const refresh=()=>{send.disabled=!input.value.trim()||typeof c.ctx.askCompanion!=='function';if(typeof c.ctx.askCompanion!=='function')status.textContent='Используйте «Открыть чат» для запроса.'};
 input.addEventListener('input',refresh);input.addEventListener('keydown',e=>{if(e.key==='Enter'&&(e.ctrlKey||e.metaKey)){e.preventDefault();form.requestSubmit()}});
 form.addEventListener('submit',async e=>{e.preventDefault();const text=input.value.trim();if(send.disabled||!text)return;send.disabled=true;input.disabled=true;status.textContent='Открываем локальный чат…';
  try{await c.ctx.askCompanion(text);input.value='';status.textContent='';closePanel(c)}catch(err){status.textContent=String(err?.message||'Не удалось открыть запрос.').slice(0,200)}
  finally{input.disabled=false;refresh()}
 });refresh();
 const outside=e=>{if(!panel.hidden&&!panel.contains(e.target)&&!c.root.contains(e.target))closePanel(c)},escape=e=>{if(e.key==='Escape'&&!panel.hidden){e.preventDefault();e.stopPropagation();closePanel(c,true)}},reposition=()=>placePanel(c);
 document.addEventListener('pointerdown',outside,true);document.addEventListener('keydown',escape,true);window.visualViewport?.addEventListener('resize',reposition);window.visualViewport?.addEventListener('scroll',reposition);
 c.panelDispose=()=>{document.removeEventListener('pointerdown',outside,true);document.removeEventListener('keydown',escape,true);window.visualViewport?.removeEventListener('resize',reposition);window.visualViewport?.removeEventListener('scroll',reposition);panel.remove()};
}
function mountCompanion(shell,ctx){
 if(!shell||!ctx||typeof ctx.api!=='function')return;
 if(companion?.root?.isConnected){companion.ctx=ctx;updateCompanion();return companion.root}
 const root=el('div','persona-companion'),button=btn('',()=>{if(!suppressClick&&companion)openPanel(companion)},'persona-companion-button'),avatar=el('div','persona-companion-avatar'),name=el('strong','persona-companion-name'),status=el('small','persona-companion-status');
 button.title='Нажмите для запроса. Перетащите, чтобы переместить.';button.setAttribute('aria-haspopup','dialog');button.addEventListener('dragstart',e=>e.preventDefault());button.append(avatar,name,status);root.append(button);root.hidden=true;root.setAttribute('aria-label',(globalThis.StudioI18n?.t('Персонаж Studio')??'Персонаж Studio'));shell.append(root);companion={root,button,avatar,name,status,ctx};makeQuickPanel(shell,companion);
 button.addEventListener('pointerdown',e=>{
  if(!selected()||busy||e.button!==0||!e.isPrimary)return;
  suppressClick=false;flightAnimation?.cancel();flightAnimation=null;root.classList.remove('persona-flinging');const r=root.getBoundingClientRect();drag={id:e.pointerId,x:e.clientX,y:e.clientY,dx:r.left+r.width/2-e.clientX,dy:r.top+r.height/2-e.clientY,moved:false,profile:selected().id,lastX:e.clientX,lastY:e.clientY,lastTime:performance.now(),vx:0,vy:0};
  e.preventDefault();button.focus({preventScroll:true});try{button.setPointerCapture?.(e.pointerId)}catch{} 
 });
 const onMove=e=>{
  if(!drag||e.pointerId!==drag.id)return;
  if(!drag.moved&&Math.hypot(e.clientX-drag.x,e.clientY-drag.y)<6)return;
  e.preventDefault();if(!drag.moved)closePanel(companion);drag.moved=true;suppressClick=true;const now=performance.now(),dt=Math.max(12,now-drag.lastTime);drag.vx=Math.max(-2.2,Math.min(2.2,(e.clientX-drag.lastX)/dt));drag.vy=Math.max(-2.2,Math.min(2.2,(e.clientY-drag.lastY)/dt));drag.lastX=e.clientX;drag.lastY=e.clientY;drag.lastTime=now;const pos=clampXY(e.clientX+drag.dx,e.clientY+drag.dy,root);root.dataset.position='custom';root.style.left=pos.x+'px';root.style.top=pos.y+'px';root.classList.add('persona-dragging')
 };
 const finish=async(e,cancel=false)=>{
  if(!drag||e.pointerId!==drag.id)return;const d=drag;drag=null;root.classList.remove('persona-dragging');if(!d.moved||cancel){updateCompanion();return}
  suppressClick=true;setTimeout(()=>{suppressClick=false},500);
  const px=Number.parseFloat(root.style.left),py=Number.parseFloat(root.style.top),fresh=performance.now()-d.lastTime<115,coast=!reduced.matches&&fresh?Math.min(32,innerWidth*.075):0;
  let vx=d.vx*16,vy=d.vy*16,len=Math.hypot(vx,vy);if(len>coast&&len){vx*=coast/len;vy*=coast/len}
  const dest=clampXY(px+vx,py+vy,root);root.style.left=dest.x+'px';root.style.top=dest.y+'px';const x=dest.x/innerWidth,y=dest.y/innerHeight;
  flinging=true;if(Math.hypot(px-dest.x,py-dest.y)>1&&!reduced.matches&&button.animate){root.classList.add('persona-flinging');flightAnimation=button.animate([{transform:'translate('+(px-dest.x)+'px,'+(py-dest.y)+'px) scale(.98)'},{transform:'translate('+((dest.x-px)*.08)+'px,'+((dest.y-py)*.08)+'px) scale(1.025)',offset:.75},{transform:'translate(0,0) scale(1)'}],{duration:280,easing:'cubic-bezier(.15,.7,.25,1)'});const fly=flightAnimation;fly.finished.catch(()=>{}).finally(()=>{if(flightAnimation===fly){flightAnimation=null;root.classList.remove('persona-flinging')}})}
  try{if(selected()?.id===d.profile){const editDraft=drafts.get(d.profile);if(editDraft)editDraft.position='custom';await mutate({op:'update',profile:d.profile,changes:{position:'custom',x:Math.max(0,Math.min(1,x)),y:Math.max(0,Math.min(1,y))}},companion.ctx,{redraw:false})}else updateCompanion()}catch(err){note(err.message,true)}finally{flinging=false;updateCompanion()}
 };
 const onUp=e=>void finish(e),onCancel=e=>void finish(e,true);window.addEventListener('pointermove',onMove,{capture:true,passive:false});window.addEventListener('pointerup',onUp,true);window.addEventListener('pointercancel',onCancel,true);companion.dispose=()=>{flightAnimation?.cancel();flightAnimation=null;drag=null;flinging=false;companion?.panelDispose?.();window.removeEventListener('pointermove',onMove,true);window.removeEventListener('pointerup',onUp,true);window.removeEventListener('pointercancel',onCancel,true)};
 load(ctx).then(updateCompanion).catch(()=>{root.hidden=true});
 return root
}
addEventListener('resize',()=>{if(companion?.root?.isConnected&&selected()&&!drag&&!flinging){place(companion.root,selected());placePanel(companion)}});
reduced.addEventListener?.('change',()=>{for(const n of document.querySelectorAll('.persona-avatar,.persona-companion-avatar'))delete n.dataset.mark;renderViews()});
document.addEventListener('visibilitychange',()=>{if(document.hidden&&drag){drag=null;companion?.root?.classList.remove('persona-dragging');updateCompanion()}});
function setAction(next){
 if(!validAction(next))next='idle';
 if(action===next)return;
 clearTimeout(actionTimer);action=next;updateCompanion();personaChange();
 if(next==='success'||next==='error')actionTimer=setTimeout(()=>{if(action===next){action='idle';updateCompanion();personaChange()}},2600)
}
const selectOptions=(choices,value)=>{const n=el('select','persona-input');for(const [id,title] of Object.entries(choices)){const o=el('option','',tx(title));o.value=id;n.append(o)}n.value=value;return n};

function avatarGallery(value,onChange,{compact=false}={}){
 const group=el('div',compact?'persona-create-gallery':'persona-gallery');group.setAttribute('role','group');group.setAttribute('aria-label',tx('Галерея встроенных образов'));
 let selectedId=value;
 const label=el('p','persona-gallery-selected',tx('Выбран образ')+': '+tx(BUILTINS[value]));label.setAttribute('aria-live','polite');
 const select=(id,notify=true)=>{selectedId=id;for(const b of group.children)b.setAttribute('aria-pressed',String(b.dataset.builtin===id));label.textContent=tx('Выбран образ')+': '+tx(BUILTINS[id]);if(notify)onChange(id)};
 for(const [id,title] of Object.entries(BUILTINS)){
  const choice=btn('',()=>select(id),compact?'ghost persona-create-choice':'ghost persona-gallery-choice');
  choice.dataset.builtin=id;choice.setAttribute('aria-pressed',String(id===selectedId));choice.setAttribute('aria-label',tx(title));choice.title=tx(title);
  const avatar=el('div','persona-avatar '+(compact?'persona-create-avatar':'persona-gallery-avatar'));avatar.append(builtinArt(id));choice.append(avatar);
  if(!compact)choice.append(el('span','persona-choice-name',tx(title)));
  group.append(choice);
 }
 return {group,label,setValue:id=>{if(BUILTINS[id])select(id,false)}};
}

function inputText(value='',placeholder=''){const n=el('input','persona-input');n.type='text';n.maxLength=40;n.value=value;n.placeholder=placeholder;return n}
function card(title,sub){const n=el('section','persona-card');n.append(el('h3','persona-card-title',title));if(sub)n.append(el('p','persona-muted',sub));return n}
async function ask(ctx,title,detail){return typeof ctx.confirmAction==='function'?ctx.confirmAction(title,detail):false}
function runTask(fn,message){return async()=>{try{await fn();if(message)note(message)}catch(e){note(e.message||'Не удалось сохранить.',true)}}}
function previewFor(profile,act,ctx){const n=el('div','persona-avatar');paintAvatar(n,profile,act,ctx,{assetOnly:true});return n}
async function fileBase64(file){
 if(!file||file.size<1||file.size>2*1024*1024)throw Error('Загрузите изображение до 2 МБ.');
 if(!['image/png','image/jpeg','image/webp','image/gif'].includes(file.type)&&!/\.(png|jpe?g|webp|gif)$/i.test(file.name))throw Error('Разрешены PNG, JPEG, GIF и WebP. SVG запрещён.');
 const url=URL.createObjectURL(file);
 try{
  const image=new Image(),ready=new Promise((resolve,reject)=>{const timer=setTimeout(()=>reject(Error('Не удалось открыть изображение.')),7000);image.onload=()=>{clearTimeout(timer);resolve()};image.onerror=()=>{clearTimeout(timer);reject(Error('Не удалось открыть изображение.'))}});
  image.src=url;await ready;if(!image.naturalWidth||!image.naturalHeight||image.naturalWidth>1024||image.naturalHeight>1024)throw Error('Размер изображения — не более 1024×1024.');
 }finally{URL.revokeObjectURL(url)}
 const bytes=new Uint8Array(await file.arrayBuffer());let str='';for(let i=0;i<bytes.length;i+=0x8000)str+=String.fromCharCode(...bytes.subarray(i,i+0x8000));return btoa(str)
}
function refreshViewVisibility(view=editor){
 const button=view?.visibilityButton;if(!button)return;const shown=globalThis.StudioAgentCompanion?.isVisible?.()??true;
 button.textContent=tx(shown?'Скрыть на этом экране':'Показать на этом экране');button.setAttribute('aria-pressed',String(shown));const control=view.root.querySelector('.persona-checkbox input');if(control)control.checked=shown;const current=drafts.get(selected()?.id);if(current)current.visible=shown;
}
window.addEventListener('studio:companion-visibility-change',()=>refreshViewVisibility());
window.addEventListener('studio:persona-change',()=>queueMicrotask(()=>refreshViewVisibility()));



let voiceDialog=null;
function closeVoiceDialog(){if(!voiceDialog)return;const d=voiceDialog;voiceDialog=null;d.querySelector('.persona-voice-card')?.disposeVoicePreview?.();if(d.open)d.close();window.StudioModalMotion.remove(d);}
function openVoiceDialog(view,p,opener){
 closeVoiceDialog();const dialog=el('dialog','persona-voice-dialog');dialog.setAttribute('aria-label',tx('Голос персонажа'));voiceDialog=dialog;
 const card=voiceCard(view,p,()=>{if(dialog.open)dialog.close();else closeVoiceDialog()});
 const title=card.querySelector('.persona-card-title'),head=el('header','persona-voice-dialog-header'),titleWrap=el('div','persona-voice-dialog-title');
 titleWrap.append(title,el('p','persona-muted',p.name));const close=btn('×',()=>dialog.close(),'ghost persona-voice-close');close.setAttribute('aria-label',tx('Закрыть'));head.append(titleWrap,close);card.prepend(head);
 dialog.append(card);view.root.append(dialog);
 dialog.addEventListener('click',e=>{if(e.target===dialog){const r=card.getBoundingClientRect();if(e.clientX<r.left||e.clientX>r.right||e.clientY<r.top||e.clientY>r.bottom)dialog.close()}});
 dialog.addEventListener('close',()=>{if(voiceDialog===dialog)voiceDialog=null;card.disposeVoicePreview?.();window.StudioModalMotion.remove(dialog);if(opener?.isConnected)opener.focus({preventScroll:true})},{once:true});
 if(typeof dialog.showModal==='function')dialog.showModal();else dialog.setAttribute('open','');
}

let voiceCatalogRead=null;
function voiceCard(view,p,onSaved){
 const {ctx}=view,box=card(tx('Голос персонажа'),tx('Этим голосом персонаж отвечает во время голосового звонка. Настройка сохраняется отдельно для каждого профиля.'));
 const en=()=>document.documentElement.lang.startsWith('en'),t=(ru,eng)=>en()?eng:ru,locale=en()?'en':'ru';
 const phrases={ru:['Привет! Я твой помощник. Чем могу помочь?','Готово! Если хочешь, вместе разберёмся в следующей задаче.'],en:['Hello! I am your assistant. How can I help?','All done! Let us work on the next task together.']};
 box.classList.add('persona-voice-card');const form=el('form','persona-voice-form');
 const defaultVoice={speechEngine:'fast',voice:'',language:'auto'},saved={...defaultVoice,...p.voice},draft={...saved};
 const overview=el('div','persona-voice-overview'),availableCount=el('strong','persona-voice-available-count');const countBlock=el('div','persona-voice-count-block');countBlock.append(el('small','persona-muted',t('Библиотека голосов','Voice library')),availableCount);overview.append(countBlock);
 const engine=selectOptions({fast:'Быстрый · Windows',natural:'Обычный · Silero',custom:t('Персональный','Personal')},draft.speechEngine),language=selectOptions({auto:'Автоматически',ru:'Русский',en:'English'},draft.language),voice=el('select','persona-input');
 engine.hidden=voice.hidden=true;engine.tabIndex=voice.tabIndex=-1;engine.setAttribute('aria-hidden','true');voice.setAttribute('aria-hidden','true');
 const search=el('input','persona-input');search.type='search';search.placeholder=t('Поиск по имени, языку или номеру','Search name, language or number');search.setAttribute('aria-label',search.placeholder);
 let gender='all';const filters=el('div','persona-voice-filters'),genderButtons={};for(const [id,title] of Object.entries({all:t('Все','All'),female:t('Женские','Female'),male:t('Мужские','Male')})){const b=btn(title,()=>{gender=id;refresh(false)},'ghost persona-voice-filter');b.type='button';b.setAttribute('aria-pressed',String(id==='all'));genderButtons[id]=b;filters.append(b)}
 const filterRow=el('div','persona-voice-filter-row');filterRow.append(search,filters);
 const availableList=el('div','persona-voice-available-list'),blockedDetails=el('details','persona-voice-blocked'),blockedSummary=el('summary','persona-voice-blocked-summary'),blockedList=el('div','persona-voice-blocked-list');blockedDetails.hidden=true;blockedDetails.append(blockedSummary,el('p','persona-muted',t('Silero установлен, но Windows заблокировала его библиотеку. Это не означает, что данные голосов потеряны. Защиту мы не отключаем.','Silero is installed, but Windows blocked its runtime library. Voice data has not been lost. Security remains enabled.')),blockedList);blockedDetails.addEventListener('toggle',()=>refresh(false));
 const notice=el('p','persona-muted persona-voice-note',tx('Загружаем локальные голоса…'));notice.setAttribute('role','status');
 const ctl=el('div','persona-voice-controls'),save=el('button','persona-button',tx('Сохранить голос'));save.type='submit';save.disabled=true;const reset=btn(tx('По умолчанию'),()=>{Object.assign(draft,defaultVoice);engine.value=draft.speechEngine;language.value=draft.language;gender='all';search.value='';refresh()});ctl.append(save,reset);
 const samples=el('section','persona-voice-samples'),sampleHead=el('div','persona-voice-samples-head'),sampleTitle=el('strong','',t('Примеры звучания','Voice samples')),sampleHint=el('p','persona-muted');const altLanguage=btn('',()=>{stopSamples();previewLanguage=previewLanguage==='ru'?'en':'ru';refreshSamples()},'ghost persona-voice-alt-language');sampleHead.append(sampleTitle,altLanguage);
 const sampleRows=el('div','persona-voice-sample-rows'),players=[],samplePlayers=[],sampleButtons=[],sampleTexts=[];
 for(let i=0;i<2;i++){const row=el('article','persona-voice-sample-row'),text=el('span','persona-voice-sample-text'),b=btn(t('Прослушать','Listen'),()=>void listen(i),'ghost persona-voice-sample-play'),audio=el('audio');audio.preload='none';audio.setAttribute('aria-label',t('Пример ','Sample ')+(i+1));const player=StudioAudioPlayer.create(audio);player.hidden=true;row.append(text,b,player);sampleRows.append(row);players.push(audio);samplePlayers.push(player);sampleButtons.push(b);sampleTexts.push(text)}
  const phrase=el('details','persona-voice-phrase'),phraseSummary=el('summary','',t('Озвучить свою фразу','Speak your own phrase')),phraseText=el('textarea','persona-input'),phraseNote=el('p','persona-muted'),phraseActions=el('div','persona-voice-phrase-actions'),phrasePlay=btn(t('Озвучить','Speak'),()=>void listen(2,phraseText.value.trim()),'persona-button'),phraseCancel=btn(t('Отменить','Cancel'),()=>{stopSamples();refreshSamples()},'ghost persona-button'),phraseAudio=el('audio'),phrasePlayer=StudioAudioPlayer.create(phraseAudio);
 phraseText.maxLength=1500;phraseText.rows=4;phraseText.placeholder=t('Введите текст до 1500 символов','Text up to 1500 characters');phraseText.setAttribute('aria-label',phraseText.placeholder);phraseNote.setAttribute('role','status');phrasePlayer.hidden=true;phraseCancel.hidden=true;phraseActions.append(phrasePlay,phraseCancel);phrase.append(phraseSummary,phraseText,phraseActions,phraseNote,phrasePlayer);phrase.hidden=true;
 phraseText.addEventListener('input',()=>{refreshSamples()});phrase.addEventListener('toggle',()=>{if(!phrase.open&&busyPhrase){stopSamples();refreshSamples()}});
 players.push(phraseAudio);samplePlayers.push(phrasePlayer);samples.append(sampleHead,sampleHint,sampleRows,phrase);
 const own=el('section','persona-custom-voices'),ownHead=el('strong','',t('Персональные голоса','Personal voices')),ownList=el('div','persona-custom-list'),ownStatus=el('p','persona-muted');ownStatus.setAttribute('role','status');
 const ownImport=el('details','persona-custom-import'),ownSummary=el('summary','',t('Добавить голос из записи','Add voice from recording')),ownName=el('input','persona-input'),ownGender=selectOptions({'':t('Не указан','Unspecified'),female:t('Женский','Female'),male:t('Мужской','Male')},''),ownFile=el('input','persona-input'),ownConsent=el('input'),ownConsentLabel=el('label','persona-custom-consent'),ownFields=el('div','persona-custom-fields'),ownUpload=btn(t('Добавить голос','Add voice'),()=>void importVoice(),'persona-button');
 ownName.maxLength=80;ownFile.type='file';ownFile.accept='.ogg,.wav,.mp3,.m4a,.flac,.webm,.aac';ownConsent.type='checkbox';ownConsentLabel.append(ownConsent,el('span','',t('У меня есть согласие владельца голоса на его использование.','I have the voice owner’s consent to use this recording.')));
 ownFields.append(field(t('Имя','Name'),ownName),field(t('Пол','Gender'),ownGender));ownImport.append(ownSummary,el('p','persona-muted',t('Готовая модель, без обучения с нуля. Лучше чистая речь 5–20 секунд; допустимо 3–180 секунд, до 15 МБ.','Pretrained model; no training from scratch. Clean speech of 5–20 seconds recommended; accepted duration 3–180 seconds, up to 15 MB.')),ownFields,field(t('Аудиозапись','Recording'),ownFile),ownConsentLabel,ownUpload);
 own.append(ownHead,ownStatus,ownList,ownImport);let ownBusy=false;
 async function reloadCatalog(){voiceCatalogRead=null;const v=await ctx.api('/personas/voices?locale='+locale);if(disposed)return;catalog=v;refresh()}
 function ownMessage(message,error=false){ownStatus.textContent=message;ownStatus.classList.toggle('persona-error',error)}
 async function importVoice(){
  if(ownBusy||disposed)return;const f=ownFile.files?.[0],name=ownName.value.trim(),ext=f?.name.split('.').pop().toLowerCase();
  if(!name||!f||!ownConsent.checked){ownMessage(t('Укажите имя, запись и подтвердите согласие.','Enter a name, recording and consent.'),true);return}
  if(!['ogg','wav','mp3','m4a','flac','webm','aac'].includes(ext)||f.size<=0||f.size>15*1024*1024){ownMessage(t('Выберите поддерживаемый аудиофайл до 15 МБ.','Choose a supported audio file up to 15 MB.'),true);return}
  ownBusy=true;ownUpload.disabled=true;ownMessage(t('Загружаем голос…','Uploading voice…'));
  try{const audio=await new Promise((resolve,reject)=>{const reader=new FileReader();reader.onload=()=>resolve(String(reader.result).split(',')[1]);reader.onerror=()=>reject(Error(t('Не удалось прочитать запись.','Could not read recording.')));reader.readAsDataURL(f)});if(disposed)return;
   await ctx.api('/personas/custom-voices',{method:'POST',body:JSON.stringify({name,gender:ownGender.value,consent:true,extension:ext,audio})});await reloadCatalog();ownName.value='';ownFile.value='';ownConsent.checked=false;ownImport.open=false;
   ownMessage(t('Голос добавлен. Выберите его и сохраните настройки.','Voice added. Select it and save settings.'));
  }catch(e){if(!disposed)ownMessage(String(e?.message||e).slice(0,200),true)}finally{ownBusy=false;ownUpload.disabled=false}
 }
 function deleteVoice(item,button){
  if(ownBusy||disposed)return;const row=button.parentElement;if(row.querySelector('.persona-custom-confirm'))return;
  const confirm=el('div','persona-custom-confirm'),yes=btn(t('Удалить','Delete'),async()=>{if(ownBusy||disposed)return;ownBusy=true;yes.disabled=true;stopSamples();for(const [k,url] of cache)if(k.startsWith('custom:'+item.id+':')){URL.revokeObjectURL(url);cache.delete(k)}
   try{await ctx.api('/personas/custom-voices?id='+encodeURIComponent(item.id),{method:'DELETE',body:JSON.stringify({confirm:true})});await reloadCatalog();ownMessage(t('Голос удалён. Если он был выбран, укажите другой вручную.','Voice deleted. If selected, choose another voice manually.'))}catch(e){if(!disposed){ownMessage(String(e?.message||e).slice(0,200),true);yes.disabled=false}}finally{ownBusy=false}
  }),no=btn(t('Отмена','Cancel'),()=>confirm.remove());confirm.append(el('span','',t('Удалить запись? В профилях она станет недоступна.','Delete recording? It will become unavailable in profiles.')),yes,no);row.append(confirm)
 }
 const languageField=field(tx('Язык ответа'),language);languageField.classList.add('persona-voice-language');overview.append(languageField);form.append(engine,overview,voice,filterRow,notice,availableList,own,samples,blockedDetails,ctl);box.append(form);
 let catalog=null,previewLanguage=locale,generation=0,previewJob='',disposed=false,busySample=false,busyPhrase=false,phraseUrl='';const cache=new Map();
 function stopSamples(){generation++;for(const a of players){a.pause();a.removeAttribute('src');a.load();a.hidden=true}for(const player of samplePlayers)player.hidden=true;if(previewJob){const id=previewJob;previewJob='';void ctx.api('/jobs/'+id,{method:'DELETE'}).catch(()=>{})}busySample=false;busyPhrase=false;if(phraseUrl){URL.revokeObjectURL(phraseUrl);phraseUrl=''}phraseNote.textContent=''}
 box.disposeVoicePreview=()=>{disposed=true;stopSamples();for(const url of cache.values())URL.revokeObjectURL(url);cache.clear()};
 function supports(item,lang){return lang==='auto'||item.language===lang||item.languages?.includes(lang)}
 function selectedPreview(){if(!catalog)return null;const rows=catalog[draft.speechEngine]||[];return draft.voice?rows.find(v=>v.id===draft.voice):rows.find(v=>v.language===previewLanguage&&(draft.language==='auto'||v.language===draft.language))||(draft.language!=='auto'?rows.find(v=>v.language===draft.language):null)}
 function refreshSamples(){
  const item=selectedPreview(),blocked=draft.speechEngine==='natural'&&catalog?.naturalBlocked||draft.speechEngine==='custom'&&!catalog?.customAvailable,wrong=item&&!supports(item,previewLanguage),available=Boolean(item&&!wrong&&!blocked&&item.available!==false&&!disposed);
  altLanguage.textContent=previewLanguage==='ru'?t('Русский','Russian'):'English';altLanguage.setAttribute('aria-label',previewLanguage==='ru'?t('Русский. Переключить на English','Russian. Switch to English'):t('English. Переключить на русский','English. Switch to Russian'));altLanguage.title=altLanguage.getAttribute('aria-label');for(let i=0;i<2;i++){sampleTexts[i].textContent=phrases[previewLanguage][i];sampleButtons[i].disabled=!available||busySample}
  phrase.hidden=!(draft.speechEngine==='custom'&&item);phrasePlay.disabled=!available||busySample||!phraseText.value.trim();phraseCancel.hidden=!busyPhrase;
  sampleHint.textContent=blocked?t('Выберите один из работающих голосов для прослушивания.','Choose an available voice to listen.'):wrong?t('Этот голос не поддерживает выбранный язык. Выберите другой голос или переключите язык.','This voice does not support the selected language. Choose another voice or switch language.'):!item?t('Выберите конкретный голос или другой язык ответа.','Select a specific voice or another response language.'):previewLanguage!==locale?t('Примеры на родном языке этого голоса; подмены нет.','Samples use this voice’s own language; no substitution.'):t('Два коротких примера. Запись создаётся локально при первом прослушивании.','Two short samples. Audio is generated locally on first play.');
 }
 async function listen(i,customText=null){
  if(busySample||disposed||!catalog||customText!==null&&(draft.speechEngine!=='custom'||!customText||customText.length>1500))return;const item=selectedPreview();if(!item||!supports(item,previewLanguage)||item.available===false||draft.speechEngine==='natural'&&catalog.naturalBlocked||draft.speechEngine==='custom'&&!catalog.customAvailable)return;
  stopSamples();const run=generation,engineId=draft.speechEngine,lang=previewLanguage,key=[engineId,item.id,lang,i].join(':');busySample=true;busyPhrase=customText!==null;refreshSamples();const replyNote=busyPhrase?phraseNote:sampleHint;replyNote.textContent=t('Подготавливаем этот голос…','Preparing this voice…');
  try{
   let url=customText===null?cache.get(key):null;
   if(!url){
    let blob;
    if(engineId==='fast'){
     const x=await ctx.api('/personas/voice-preview',{method:'POST',body:JSON.stringify({engine:engineId,voice:item.id,language:lang,phrase:i})});
     if(x.voice!==item.id||x.language!==lang||x.phrase!==i||x.mime!=='audio/wav'||typeof x.audio!=='string'||x.audio.length>2800000)throw Error(t('Неверный результат примера.','Invalid sample result.'));
     blob=new Blob([Uint8Array.from(atob(x.audio),c=>c.charCodeAt(0))],{type:x.mime});
    }else{
     // Only uses the standard, guarded Studio TTS queue when policy allows it. Never substitutes voices.
     const payload={prompt:engineId==='custom'?(customText??phrases[lang][i]):'(voice: '+item.id+') '+phrases[lang][i],voice:item.id,language:lang,speechEngine:engineId,safeMode:true,historyScope:'chat',clientRequestId:crypto.randomUUID()};
     let j=await ctx.api('/audio/speech',{method:'POST',body:JSON.stringify(payload)});if(!/^[a-f0-9-]{36}$/i.test(j?.id||''))throw Error(t('Не получен номер задания.','Missing job ID.'));
     if(disposed||generation!==run){if(['queued','running','cancelling'].includes(j.state))void ctx.api('/jobs/'+j.id,{method:'DELETE'}).catch(()=>{});return}previewJob=j.id;
     for(let k=0;k<(customText===null?120:240)&&['queued','running','cancelling'].includes(j.state);k++){await new Promise(r=>setTimeout(r,850));if(disposed||generation!==run)return;j=await ctx.api('/jobs/'+j.id)}
     if(['queued','running','cancelling'].includes(j.state))void ctx.api('/jobs/'+j.id,{method:'DELETE'}).catch(()=>{});previewJob='';if(j.state!=='done'||j.result?.fallbackReason||(engineId==='custom'?(j.result?.speech?.voiceId!==item.id||j.result?.speech?.engine!=='chatterbox-onnx'):(!String(j.result?.speech?.voice||'').split(',').map(s=>s.trim()).includes(item.id)||!String(j.result?.speech?.engine||'').startsWith('silero-'))))throw Error(t('Выбранный голос недоступен. Другой не будет использован.','Selected voice unavailable. No substitute will be used.'));
     const file=j.result?.file;if(!/^[a-f0-9-]{36}\.wav$/i.test(file||'')||typeof ctx.raw!=='function')throw Error(t('Не удалось получить аудио.','Could not retrieve audio.'));
     const response=await ctx.raw('/files/'+file);if(!response.ok)throw Error(t('Не удалось получить аудио.','Could not retrieve audio.'));blob=await response.blob()
    }
    if(!blob.size||blob.size>(customText===null?2:32)*1024*1024)throw Error(t('Некорректный аудиофайл.','Invalid sample audio.'));if(disposed||generation!==run)return;
    url=URL.createObjectURL(blob);if(customText===null)cache.set(key,url);else phraseUrl=url;while(cache.size>12){const k=cache.keys().next().value;URL.revokeObjectURL(cache.get(k));cache.delete(k)}
   }
   if(disposed||generation!==run)return;const a=players[i];a.src=url;samplePlayers[i].hidden=false;await a.play().catch(()=>{});if(customText!==null)replyNote.textContent=t('Готово','Ready');
  }catch(e){if(!disposed&&generation===run)replyNote.textContent=String(e?.message||e).slice(0,200)}
  finally{if(!disposed&&generation===run){busySample=false;busyPhrase=false;const message=replyNote.textContent;refreshSamples();if(message&&!message.includes(t('Подготавливаем','Preparing')))replyNote.textContent=message}}
 }
 function refresh(resetPreview=true){
  if(resetPreview){stopSamples();previewLanguage=locale}
  voice.replaceChildren();if(!catalog){voice.disabled=true;save.disabled=true;refreshSamples();return}
  const windows=catalog.fast||[],natural=catalog.natural||[],available=[...windows.map(v=>({...v,engine:'fast'})),...(!catalog.naturalBlocked?natural.filter(v=>v.available!==false).map(v=>({...v,engine:'natural'})):[])],blocked=natural.filter(v=>catalog.naturalBlocked||v.available===false);
  availableCount.textContent=t('Доступные сейчас','Available now')+' · '+(available.length+(catalog.customAvailable?(catalog.custom||[]).filter(v=>v.available!==false).length:0));
  const custom=(catalog.custom||[]).map(v=>({...v,engine:'custom'}));const values=catalog[draft.speechEngine]||[],matches=values.filter(v=>supports(v,draft.language)),chosen=draft.voice?values.find(v=>v.id===draft.voice):null,missing=draft.speechEngine==='custom'&&!chosen||Boolean(draft.voice&&!matches.some(v=>v.id===draft.voice)),selectedUnavailable=draft.speechEngine==='natural'&&(catalog.naturalBlocked||chosen?.available===false)||draft.speechEngine==='custom'&&(!catalog.customAvailable||chosen?.available===false);
  if(resetPreview){previewLanguage=chosen?.language&&chosen.language!=='auto'?chosen.language:(draft.language!=='auto'?draft.language:locale)}
  // Native controls are retained internally for the established profile mutation API, not shown to users.
  voice.disabled=false;const automatic=el('option','',tx('Автоматический голос'));automatic.value='';voice.append(automatic);
  for(const item of values){const o=el('option','',item.label);o.value=item.id;voice.append(o)}
  if(missing&&!values.some(v=>v.id===draft.voice)){const o=el('option','',tx('Сохранённый голос недоступен'));o.value=draft.voice;o.disabled=true;voice.append(o)}voice.value=draft.voice;
  const query=search.value.trim().toLowerCase(),itemGender=v=>v.gender||(/(?:female|женский)$/u.test(v.label)?'female':/(?:male|мужской)$/u.test(v.label)?'male':''),genderLabel=v=>itemGender(v)==='female'?t('Женский','Female'):itemGender(v)==='male'?t('Мужской','Male'):t('Не указан','Unspecified'),langLabel=v=>v.engine==='custom'?t('Русский / English','Russian / English'):v.language==='ru'?t('Русский','Russian'):'English';
  const matchesFilter=v=>(gender==='all'||itemGender(v)===gender)&&(!query||[v.label,v.id,v.language,langLabel(v),genderLabel(v)].some(x=>String(x).toLowerCase().includes(query)));
  const displayName=v=>v.name||v.label.replace(/\s*·\s*(?:male|female|мужской|женский)$/u,'');
  function chooseVoice(v){draft.speechEngine=v.engine;draft.voice=v.id;if(v.language&&draft.language!=='auto'&&!supports(v,draft.language))draft.language='auto';engine.value=draft.speechEngine;language.value=draft.language;refresh();const next=(v.engine==='custom'?ownList:availableList).querySelector('[data-voice-id="'+CSS.escape(v.id)+'"]');next?.focus({preventScroll:true})}
  function voiceCard(item,isBlocked=false){
   const b=isBlocked?el('div','persona-voice-choice is-unavailable'):btn('',()=>chooseVoice(item),'ghost persona-voice-choice');
   const copy=el('span','persona-voice-choice-copy');copy.append(el('strong','',displayName(item)),el('small','',genderLabel(item)+' · '+langLabel(item)+' · '+(item.engine==='custom'?'Chatterbox':item.engine==='natural'||isBlocked?'Silero':'Windows')));
   b.append(copy);b.dataset.voiceId=item.id;
   if(isBlocked)b.append(el('span','persona-voice-choice-status',t('Недоступен','Unavailable')));
   else{const active=draft.speechEngine===item.engine&&draft.voice===item.id;b.setAttribute('aria-pressed',String(active));b.append(el('span','persona-voice-choice-status',active?t('Выбран','Selected'):t('Выбрать','Choose')))}
   return b
  }
  availableList.replaceChildren();
  if(!query&&gender==='all'){const auto=btn('',()=>chooseVoice({engine:'fast',id:''}),'ghost persona-voice-choice persona-voice-auto');auto.dataset.voiceId='';auto.setAttribute('aria-pressed',String(draft.speechEngine==='fast'&&!draft.voice));const copy=el('span','persona-voice-choice-copy');copy.append(el('strong','',t('Автоматический голос','Automatic voice')),el('small','',t('Выбор доступного Windows-голоса по языку ответа','Available Windows voice based on reply language')));auto.append(copy,el('span','persona-voice-choice-status',draft.speechEngine==='fast'&&!draft.voice?t('Выбран','Selected'):t('Выбрать','Choose')));availableList.append(auto)}
  for(const lng of [locale,locale==='ru'?'en':'ru']){const group=available.filter(v=>v.language===lng&&matchesFilter(v));if(group.length){availableList.append(el('p','persona-voice-group-title',lng==='ru'?t('Русский','Russian'):'English'));group.sort((a,b)=>a.engine.localeCompare(b.engine)).forEach(v=>availableList.append(voiceCard(v)))}}
  if(!available.some(matchesFilter)&&(query||gender!=='all'))availableList.append(el('p','persona-muted',t('Нет работающих голосов по этому фильтру.','No available voices match this filter.')));
  ownList.replaceChildren();
  if(!catalog.customAvailable&&!ownBusy)ownMessage(String(catalog.customStatus||t('Локальный движок персональных голосов недоступен.','Personal voice engine unavailable.')).slice(0,200));
  for(const item of custom.filter(matchesFilter)){const row=el('div','persona-custom-row');row.append(voiceCard(item,!catalog.customAvailable||item.available===false),btn(t('Удалить','Delete'),e=>deleteVoice(item,e.currentTarget),'ghost persona-custom-delete'));ownList.append(row)}
  if(!ownList.children.length)ownList.append(el('p','persona-muted',custom.length?t('Нет совпадений.','No matches.'):t('Добавьте согласованную запись голоса.','Add a recording with consent.')));
  blockedDetails.hidden=!blocked.length;blockedSummary.textContent=t('Установлены, временно недоступны','Installed, temporarily unavailable')+' · '+blocked.length;blockedList.replaceChildren();
  if(blocked.length&&blockedDetails.open){for(const lng of [locale,locale==='ru'?'en':'ru']){const group=blocked.filter(v=>v.language===lng&&matchesFilter(v));if(group.length){blockedList.append(el('p','persona-voice-group-title',lng==='ru'?t('Русский','Russian'):'English'));group.forEach(v=>blockedList.append(voiceCard({...v,engine:'natural'},true)))}}if(!blockedList.children.length)blockedList.append(el('p','persona-muted',t('Нет совпадений.','No matches.')))}
  for(const [id,b] of Object.entries(genderButtons))b.setAttribute('aria-pressed',String(id===gender));
  save.disabled=Boolean(missing||selectedUnavailable);
  notice.hidden=!missing&&!selectedUnavailable;
  notice.textContent=draft.speechEngine==='custom'&&(missing||selectedUnavailable)?t('Персональный голос недоступен. Выберите другой голос вручную; подмены не будет.','Personal voice unavailable. Select another voice manually; no substitution.'):selectedUnavailable?t('Сохранённый голос '+(chosen?displayName(chosen):'Silero')+' сейчас заблокирован Windows. Выберите работающий голос; прежний профиль не изменится без сохранения.','The saved voice '+(chosen?displayName(chosen):'Silero')+' is blocked by Windows. Choose an available voice; the old profile stays unchanged until you save.'):missing?t('Сохранённый голос не поддерживает выбранный язык. Выберите другой голос или автоматический режим.','The saved voice does not support the selected language. Choose another voice or automatic mode.'):'';
  notice.classList.toggle('persona-error',Boolean(missing||selectedUnavailable));refreshSamples();
 }

 search.addEventListener('input',()=>refresh(false));engine.addEventListener('change',()=>{draft.speechEngine=engine.value;draft.voice='';refresh()});
 language.addEventListener('change',()=>{draft.language=language.value;refresh()});voice.addEventListener('change',()=>{draft.voice=voice.value;refresh()});
 form.addEventListener('submit',async e=>{e.preventDefault();if(!catalog||save.disabled||selected()?.id!==p.id)return;save.disabled=true;try{await mutate({op:'update',profile:p.id,changes:{voice:{...draft}}},ctx,{redraw:false});note(tx('Голос сохранён.'));onSaved?.()}catch(err){notice.textContent=err.message;notice.classList.add('persona-error');if(box.isConnected)save.disabled=false}});
 const stamp=epoch;{const read=Promise.resolve().then(()=>ctx.api('/personas/voices?locale='+locale)).then(v=>{if(!v||!Array.isArray(v.fast)||!Array.isArray(v.natural))throw Error('catalog');return v});voiceCatalogRead={locale,at:Date.now(),read};read.catch(()=>{if(voiceCatalogRead?.read===read)voiceCatalogRead=null})}
 voiceCatalogRead.read.then(v=>{if(stamp===epoch&&box.isConnected){catalog=v;refresh()}}).catch(()=>{if(box.isConnected){notice.textContent=tx('Не удалось получить каталог голосов. Попробуйте открыть настройки повторно.');notice.classList.add('persona-error')}});
 refresh();return box;
}

function openRulesDialog(view,p,opener){
 const en=document.documentElement.lang.startsWith('en'),t=(ru,eng)=>en?eng:ru;
 const dialog=el('dialog','persona-voice-dialog persona-rules-dialog'),box=card(t('Правила персонажа','Character rules')),head=el('header','persona-voice-dialog-header'),title=box.querySelector('h3'),close=btn('×',()=>dialog.close(),'ghost persona-voice-close');
 close.setAttribute('aria-label',t('Закрыть','Close'));head.append(title,close);box.prepend(head);box.classList.add('persona-voice-card');dialog.setAttribute('aria-label',title.textContent);
 const identity=el('p','persona-muted',t('Текущее имя: ','Current name: ')+p.name),base=el('pre','persona-rules-base',p.baseRules||t('Базовые правила будут загружены с сервера.','Base rules are loaded from the server.'));
 const label=el('label','persona-rules-label',t('Дополнительные правила (до 800 символов)','Additional rules (up to 800 characters)')),extra=el('textarea','persona-input persona-rules-extra');extra.maxLength=800;extra.rows=5;extra.value=p.rules||'';label.append(extra);
 const hint=el('p','persona-muted',t('Базовые правила подключаются автоматически и меняют имя вместе с профилем. Дополнительные правила действуют для этого персонажа в Studio.','Base rules are applied automatically and follow the profile name. Additional rules apply to this character in Studio.'));
 const status=el('p','persona-muted');status.setAttribute('role','status');const save=btn(t('Сохранить','Save'),async()=>{save.disabled=true;try{await mutate({op:'update',profile:p.id,changes:{rules:extra.value}},view.ctx,{redraw:false});dialog.close()}catch(e){status.textContent=e.message;save.disabled=false}},'persona-button');
 box.append(identity,base,label,hint,status,save);dialog.append(box);view.root.append(dialog);
 dialog.addEventListener('close',()=>{window.StudioModalMotion.remove(dialog);if(opener.isConnected)opener.focus({preventScroll:true})},{once:true});dialog.showModal();
}
function draw(view){
 const {root,ctx}=view,p=selected();if(!p)return;closeVoiceDialog();root.replaceChildren();let draft=drafts.get(p.id);if(!draft){draft={name:p.name,builtin:p.builtin,visible:globalThis.StudioAgentCompanion?.isVisible?.()??true,position:globalThis.StudioAgentCompanion?.getPlacement?.()??'right',size:p.size};drafts.set(p.id,draft)}else{draft.visible=globalThis.StudioAgentCompanion?.isVisible?.()??true;draft.position=globalThis.StudioAgentCompanion?.getPlacement?.()??'right'}
 const sectionLink=(label,selector)=>btn(tx(label),()=>{const target=root.querySelector(selector);target?.scrollIntoView({block:'start',behavior:reduced.matches?'auto':'smooth'});target?.querySelector('input,button')?.focus({preventScroll:true})},'ghost persona-section-link');
 const hero=el('header','persona-hero'),copy=el('div','persona-hero-copy');
 copy.append(el('span','persona-kicker','LOCAL AI STUDIO / COMPANION'),el('h2','persona-hero-title',tx('Студия персонажей')),el('p','persona-muted',tx('Выберите образ и настройте, как он будет реагировать на вашу работу.')));
 const headerTools=el('div','persona-hero-tools');
 const headerLinks=el('nav','persona-section-links');headerLinks.setAttribute('aria-label',tx('Настройки образа'));
 const voiceButton=btn(tx('Голос персонажа'),()=>openVoiceDialog(view,p,voiceButton),'ghost persona-section-link persona-voice-trigger');voiceButton.setAttribute('aria-haspopup','dialog');
 const wizardButton=btn(tx('Создать с AI'),()=>{const creation=window.StudioPersonaCreation;if(!creation?.open){note(tx('Не удалось загрузить создание персонажа.'),true);return}creation.open(ctx,{capacity:()=>state.profiles.length<state.limits.profiles,save:d=>mutate({op:'createGenerated',name:d.name,size:d.size,design:d.design},ctx),importPackage:d=>mutate({op:'createImported',name:d.name,size:d.size,assets:d.assets},ctx,{route:'/personas/import'}),onClose:()=>{const trigger=root.querySelector('.persona-create-trigger');if(trigger?.isConnected)trigger.focus({preventScroll:true})}})},'persona-button persona-section-link persona-create-trigger');wizardButton.setAttribute('aria-haspopup','dialog');
 const rulesButton=btn(document.documentElement.lang.startsWith('en')?'Rules':'Правила',()=>openRulesDialog(view,p,rulesButton),'ghost persona-section-link persona-rules-trigger');rulesButton.setAttribute('aria-haspopup','dialog');headerLinks.append(sectionLink('Настройки персонажа','.persona-appearance'),voiceButton,rulesButton,wizardButton);headerTools.append(headerLinks);hero.append(copy,headerTools);root.append(hero);
 view.status=el('p','persona-status');view.status.setAttribute('role','status');view.status.setAttribute('aria-live','polite');root.append(view.status);
 const main=el('div','persona-grid persona-primary'),stage=card(tx('Предпросмотр')),side=card(tx('Профили'),tx('Выберите персонажа, чтобы использовать его.'));
 stage.classList.add('persona-stage');side.classList.add('persona-library');main.append(stage,side);root.append(main);
 const list=el('div','persona-profiles');
 for(const profile of state.profiles){
  const active=profile.id===p.id;
  const b=btn('',runTask(async()=>{if(profile.id===state.activeId)return;previewAction='idle';await mutate({op:'select',profile:profile.id},ctx)},tx('Персонаж выбран.')),'ghost persona-profile');
  b.setAttribute('aria-pressed',String(active));const mini=el('div','persona-avatar persona-profile-avatar');paintAvatar(mini,profile,'idle',ctx);const txt=el('span','persona-profile-copy');txt.append(el('strong','',profile.name),el('small','persona-muted',tx(profile.design?'AI-персонаж':BUILTINS[profile.builtin])));b.append(mini,txt);
  if(active){const mark=el('span','persona-profile-active');mark.title=tx('Активный');mark.setAttribute('aria-hidden','true');mark.textContent='✓';b.append(mark)}list.append(b)
 }
 const libraryHead=el('div','persona-library-heading'),counter=el('span','persona-count',state.profiles.length+' / '+state.limits.profiles);libraryHead.append(el('span','',tx('Персонажи')),counter);
 const create=el('form','persona-create persona-shared-editor'),newName=inputText('',tx('Имя нового персонажа')),createButton=el('button','persona-button persona-create-submit',tx('Применить образ'));let mode='edit',newKind='pixelCat';createButton.type='submit';newName.required=false;
 const modes=el('div','persona-gallery-modes'),editMode=btn(tx('Текущий образ'),()=>switchMode('edit'),'ghost persona-gallery-mode'),newMode=btn(tx('Новый персонаж'),()=>switchMode('new'),'ghost persona-gallery-mode');newMode.disabled=state.profiles.length>=state.limits.profiles;
 modes.append(editMode,newMode);const newField=field(tx('Имя'),newName);newField.hidden=true;
 const customHint=el('p','persona-muted persona-custom-hint',tx('Пользовательские реакции и AI-дизайн сохраняются; выбранный встроенный образ используется как запасной.'));
 customHint.hidden=!(p.design||Object.keys(p.assets||{}).length);
 const gallery=avatarGallery(draft.builtin,id=>{if(mode==='new'){newKind=id;return}draft.builtin=id;createButton.disabled=id===p.builtin;refreshPreview()},{compact:true});
 function switchMode(next){mode=next;const creating=next==='new';editMode.setAttribute('aria-pressed',String(!creating));newMode.setAttribute('aria-pressed',String(creating));newField.hidden=!creating;newName.required=creating;customHint.hidden=creating||!(p.design||Object.keys(p.assets||{}).length);gallery.setValue(creating?newKind:draft.builtin);createButton.textContent=tx(creating?'Создать':'Применить образ');createButton.disabled=creating?state.profiles.length>=state.limits.profiles:draft.builtin===p.builtin;if(creating)newName.focus({preventScroll:true})}
 create.append(modes,newField,gallery.group,gallery.label,customHint,createButton);switchMode('edit');
 create.addEventListener('submit',async e=>{e.preventDefault();if(mode==='new'){await runTask(()=>mutate({op:'create',name:newName.value,builtin:newKind},ctx),tx('Персонаж создан.'))();return}
  if(draft.builtin===p.builtin)return;await runTask(async()=>{await mutate({op:'update',profile:p.id,changes:{builtin:draft.builtin}},ctx,{redraw:false});draw(view)},tx('Настройки сохранены.'))()});
 const libraryBottom=el('div','persona-library-bottom');libraryBottom.append(el('p','persona-muted',tx('Сохранено в Studio и доступно с подключённых устройств.')));
 side.append(libraryHead,list,create,libraryBottom);
 // The large live stage is the selected character, not another independent agent.
 const big=el('div','persona-preview-box'),stageTop=el('div','persona-stage-top'),currentBadge=el('span','persona-active-tag');currentBadge.append(el('i','persona-indicator'),el('span','',tx('Активный образ')));
 const desiredVisibility=()=>globalThis.StudioAgentCompanion?.isVisible?.()??true;
 const visibleButton=btn('',runTask(async()=>{
   const next=!desiredVisibility();draft.visible=next;
   globalThis.StudioAgentCompanion?.setVisible?.(next);const control=root.querySelector('.persona-checkbox input');if(control)control.checked=next;refreshViewVisibility(view);
 },tx('Настройки сохранены.')),'ghost persona-visibility');view.visibilityButton=visibleButton;refreshViewVisibility(view);stageTop.append(currentBadge,visibleButton);
 const display=el('div','persona-stage-display'),orbitA=el('div','persona-stage-orbit persona-stage-orbit-a'),orbitB=el('div','persona-stage-orbit persona-stage-orbit-b');orbitA.setAttribute('aria-hidden','true');orbitB.setAttribute('aria-hidden','true');
 const avatar=el('div','persona-avatar persona-preview-avatar');display.append(orbitA,orbitB,el('div','persona-stage-floor'),avatar);
 const profileInfo=el('div','persona-stage-info'),previewName=el('strong','persona-preview-name',p.name),label=el('span','persona-preview-label',tx(ACTIONS[previewAction]));
 label.setAttribute('role','status');label.setAttribute('aria-live','polite');profileInfo.append(previewName,label);big.append(stageTop,display,profileInfo);

 const previewProfile=()=>draft.builtin===p.builtin?p:{...p,builtin:draft.builtin};
 const refreshPreview=()=>{previewName.textContent=draft.name.trim()||p.name;paintAvatar(avatar,previewProfile(),previewAction,ctx)};refreshPreview();
 const reactions=el('div','persona-reactions');
 for(const [act,title] of Object.entries(ACTIONS)){const b=btn(tx(title),()=>{previewAction=act;label.textContent=tx(title);refreshPreview();for(const n of reactions.children)n.setAttribute('aria-pressed',String(n===b))},'ghost persona-reaction');b.dataset.action=act;b.prepend(reactionIcon(act));b.setAttribute('aria-pressed',String(act===previewAction));reactions.append(b)}
 stage.append(big,el('p','persona-reaction-heading',tx('Доступные реакции')),reactions,el('p','persona-muted persona-stage-caption',tx('Файлы реакций можно заменить отдельно. При уменьшении движения используется статичный образ.')));
 const settings=card(tx('Настройки персонажа'),tx('Имя и размер сохраняются в Studio. Положение и видимость относятся к этому экрану.')),f=el('form','persona-settings');
 settings.classList.add('persona-appearance');
 const name=inputText(draft.name),position=selectOptions(POSITIONS,draft.position),visible=el('input');visible.type='checkbox';visible.checked=draft.visible;
 const size=el('input','persona-size');size.type='range';size.min='48';size.max='112';size.step='4';size.value=String(draft.size);const sizeLabel=el('span','persona-range-value',draft.size+' px');
 const sizeWrap=el('div','persona-range-wrap');sizeWrap.append(size,sizeLabel);const checkbox=el('label','persona-checkbox');checkbox.append(visible,el('span','',tx('Показывать персонажа поверх разделов')));
 name.addEventListener('input',()=>{draft.name=name.value;refreshPreview()});position.addEventListener('change',()=>{draft.position=position.value;globalThis.StudioAgentCompanion?.setPlacement?.(position.value)});visible.addEventListener('change',()=>{draft.visible=visible.checked;globalThis.StudioAgentCompanion?.setVisible?.(visible.checked);refreshViewVisibility(view)});size.addEventListener('input',()=>{draft.size=Number(size.value);sizeLabel.textContent=size.value+' px'});
 const reset=btn(tx('Вернуть положение'),runTask(async()=>{draft.position='right';position.value='right';globalThis.StudioAgentCompanion?.setPlacement?.('right')},tx('Положение сброшено.')),'ghost persona-reset-position');const positionField=field(tx('Расположение'),position),localRow=el('div','persona-local-controls');localRow.append(checkbox,reset);f.append(field(tx('Имя'),name),positionField,field(tx('Размер'),sizeWrap),localRow);

 const controls=el('div','persona-controls'),save=el('button','persona-button',tx('Сохранить настройки'));save.type='submit';controls.append(save);
 const del=btn(tx('Удалить персонажа'),async()=>{if(state.profiles.length<=1)return;if(!await ask(ctx,tx('Удалить персонажа?'),tx('Будут удалены его настройки и загруженные реакции. Это действие нельзя отменить.')))return;await runTask(async()=>{drafts.delete(p.id);previewAction='idle';await mutate({op:'delete',profile:p.id,confirm:true},ctx)},tx('Персонаж удалён.'))()},'danger persona-button');del.disabled=state.profiles.length<=1;controls.append(del);
 if(p.design){const ai=el('p','persona-ai-note persona-muted',(document.documentElement.lang==='en'?'Generated: ':'Сгенерировано: ')+p.design.source.model+' · 16×16 · '+(document.documentElement.lang==='en'?'6 reactions':'6 реакций'));f.append(ai);controls.append(btn(tx('Убрать AI-дизайн'),async()=>{if(await ask(ctx,tx('Убрать AI-дизайн?'),tx('Персонаж вернётся к встроенному образу. Загруженные реакции сохранятся.')))await runTask(()=>mutate({op:'clearDesign',profile:p.id,confirm:true},ctx),tx('AI-дизайн удалён.'))()}))}
 f.append(controls);f.addEventListener('submit',async e=>{e.preventDefault();const changes={name:draft.name,builtin:draft.builtin,size:draft.size};await runTask(async()=>{if(changes.name!==p.name||changes.builtin!==p.builtin||changes.size!==p.size)await mutate({op:'update',profile:p.id,changes},ctx,{redraw:false});globalThis.StudioAgentCompanion?.setVisible?.(draft.visible);if(draft.position!==(globalThis.StudioAgentCompanion?.getPlacement?.()??'right'))globalThis.StudioAgentCompanion?.setPlacement?.(draft.position);drafts.delete(p.id);draw(view)},tx('Настройки сохранены.'))()});settings.append(f);
 const images=card(tx('Анимации и аватары'),tx('PNG, JPEG, GIF или WebP · до 2 МБ на действие · до 1024×1024.'));
 images.classList.add('persona-animation-card');
 const rows=el('div','persona-action-list');
 for(const [act,title] of Object.entries(ACTIONS)){
  const asset=p.assets?.[act],row=el('article','persona-action-row'),thumb=previewFor(p,act,ctx);thumb.classList.add('persona-action-thumb');
  const desc=el('div','persona-action-copy');desc.append(el('strong','',tx(title)),el('small','persona-muted',asset?asset.mime.replace('image/','').toUpperCase()+' · '+asset.width+'×'+asset.height+' · '+asset.frames+(document.documentElement.lang==='en'?' frames':' кадр.')+' · '+Math.ceil(asset.bytes/1024)+(document.documentElement.lang==='en'?' KB':' КБ'):p.design?tx('AI-реакция')+' · '+p.design.motions[act].ms+' ms':tx('Встроенная реакция')));
  const actions=el('div','persona-action-buttons'),file=el('input');file.type='file';file.accept='image/png,image/jpeg,image/gif,image/webp,.png,.jpg,.jpeg,.gif,.webp';file.hidden=true;file.setAttribute('aria-label',(document.documentElement.lang==='en'?'File for ':'Файл для состояния ')+tx(title));
  const upload=btn(tx(asset?'Заменить':'Загрузить'),()=>{if(!busy)file.click()});file.addEventListener('change',async()=>{const selectedFile=file.files?.[0];file.value='';if(!selectedFile)return;await runTask(async()=>{const data=await fileBase64(selectedFile);await mutate({op:'asset',profile:p.id,action:act,data},ctx)},tx('Аватар сохранён.'))()});
  actions.append(file,upload);if(asset)actions.append(btn(tx('Убрать'),async()=>{if(await ask(ctx,tx('Убрать изображение?'),tx(title)))await runTask(()=>mutate({op:'clearAsset',profile:p.id,action:act,confirm:true},ctx),tx('Реакция удалена.'))()}));
  row.append(thumb,desc,actions);rows.append(row)
 }
 images.append(rows);const lower=el('div','persona-grid persona-lower');lower.append(settings,images);root.append(lower);
}

function render(workspace,ctx){
 const root=el('div','persona-root'),status=el('p','persona-status',tx('Загрузка персонажей…'));status.setAttribute('role','status');root.append(status);workspace.append(root);editor={root,ctx,status};
 load(ctx,true).then(()=>{if(root.isConnected){draw(editor);updateCompanion()}}).catch(e=>{status.textContent=e.message;status.classList.add('persona-error')});return root
}
function clearSession(){closeVoiceDialog();voiceCatalogRead=null;window.StudioPersonaCreation?.close?.(true);window.StudioPersonaGenerator?.clearSession();epoch++;clearTimeout(actionTimer);action='idle';state=null;loading=null;drafts.clear();clearURLs();if(companion?.root){companion.dispose?.();companion.root.remove();companion=null}editor=null;personaChange()}
window.StudioPersonas={render,mountCompanion,setAction,clearSession,initialize:ctx=>load(ctx),getActive:()=>({profile:selected()?structuredClone(selected()):null,action}),renderAvatar:(host,profile,act,ctx)=>paintAvatar(host,profile||{id:'studio-fallback',builtin:'pixelCat',assets:{}},validAction(act)?act:'idle',ctx||apiContext())};
})();