(()=>{
'use strict';
// AI creates constrained pixel data and motion choices. Actual drawing/animation stays trusted, local and bounded.
const actions={idle:'Покой',thinking:'Размышление',working:'Выполнение',success:'Успех',error:'Ошибка',recording:'Запись речи'};
const motions={idle:['bob','breathe'],thinking:['tilt','blink'],working:['bounce','wiggle'],success:['jump','spin'],error:['shake','droop'],recording:['pulse','hover']};
const shapes={auto:'На выбор модели',cat:'Кот',fox:'Лис',rabbit:'Кролик',robot:'Робот',slime:'Слизень',ghost:'Призрак',bird:'Птица',dragon:'Дракон',custom:'Свободный силуэт (лучше сильная модель)'};
const styles={pixel:'Пиксельный',retro:'Ретро 8-bit',soft:'Мягкий мультяшный'};

const GEN_EN={'Покой':'Idle','Размышление':'Thinking','Выполнение':'Working','Успех':'Success','Ошибка':'Error','Запись речи':'Recording','На выбор модели':'Model chooses','Кот':'Cat','Лис':'Fox','Кролик':'Rabbit','Робот':'Robot','Слизень':'Slime','Призрак':'Ghost','Птица':'Bird','Дракон':'Dragon','Свободный силуэт (лучше сильная модель)':'Free silhouette (stronger model recommended)','Пиксельный':'Pixel art','Ретро 8-bit':'Retro 8-bit','Мягкий мультяшный':'Soft cartoon','Создать персонажа с AI':'Create a character with AI','Укажите форму, цвета и стиль. Модель создаст пиксельные детали и шесть разных реакций; выбранная форма автоматически соблюдается. Размеры и движения ограничены автоматически.':'Choose a shape, colors and style. The model creates pixel details and six animations within safe size and motion limits.','Например: круглые глаза, большие ушки, маленький шарф…':'For example: round eyes, big ears, a small scarf…','Локальная модель на Studio':'Local model in Studio','Подключённая онлайн-модель':'Connected online model','Подключить / выбрать онлайн AI':'Connect / choose online AI','Правила: 16×16, прозрачный фон, 48–112 px на экране; 6 реакций, амплитуда 1–3, длительность 0,6–2,2 сек. Никаких внешних картинок, ссылок или исполняемого кода.':'16×16, transparent background, 48–112 px on screen; six reactions, limited motion and duration (0.6–2.2 s). No external images, links or executable code.','Текстовая модель создаёт пиксельный дизайн и параметры реакций на ПК.':'The text model generates a pixel design and reaction parameters on your PC.','Будет отправлено только описание, с отдельным подтверждением.':'Only the description is sent, and only after separate confirmation.','Сначала подключите модель в разделе «Онлайн AI».':'Connect a model in Online AI first.','Предпросмотр недоступен':'Preview unavailable','Локальная':'Local','Онлайн':'Online','Готово. Проверьте все реакции и сохраните нового персонажа.':'Ready. Preview each reaction, then save the new character.','Имя от 1 до 40 символов.':'Enter a name of 1–40 characters.','Описание изменено. Сгенерируйте новую форму.':'The description changed. Generate a new shape.','Генерация не удалась.':'Generation failed.'};
const trGen=s=>typeof s==='string'&&(document.documentElement.lang||'ru').startsWith('en')?(GEN_EN[s]??globalThis.StudioI18n?.t?.(s)??s):s;

const el=(tag,cls='',text='')=>{const e=document.createElement(tag);if(cls)e.className=cls;if(text)e.textContent=text;return e};
const btn=(text,click,cls='ghost persona-button')=>{const b=el('button',cls,trGen(text));b.type='button';b.addEventListener('click',click);return b};
const field=(label,control)=>{const n=el('label','persona-field');n.append(el('span','persona-label',trGen(label)),control);return n};
const select=(choices,value)=>{const n=el('select','persona-input');for(const [id,title] of Object.entries(choices)){const o=el('option','',trGen(title));o.value=id;n.append(o)}n.value=value;return n};
const plain=v=>v&&typeof v==='object'&&!Array.isArray(v);
const keys=(v,k)=>plain(v)&&Object.keys(v).length===k.length&&k.every(a=>Object.hasOwn(v,a));
const hex=v=>typeof v==='string'&&/^#[a-f0-9]{6}$/i.test(v);
const int=(v,a,b)=>Number.isInteger(v)&&v>=a&&v<=b;
// User-selected silhouette guide; model selects colors/details within it and all motion parameters.
const SHAPES={
 cat:{rows:[[],[[3,3],[12,12]],[[3,4],[11,12]],[[2,5],[10,13]],[[2,13]],[[2,13]],[[1,14]],[[1,14]],[[2,13]],[[3,12]],[[5,10],[13,13]],[[4,11],[13,14]],[[4,14]],[[4,11]],[],[]],eyes:[[5,7],[10,7]],marks:[[7,8],[8,8],[3,8],[12,8]]},
 fox:{rows:[[],[[2,2],[13,13]],[[2,3],[12,13]],[[2,4],[11,13]],[[2,5],[10,13]],[[3,12]],[[3,12]],[[2,13]],[[3,12]],[[4,11]],[[5,10]],[[5,10],[13,14]],[[4,14]],[[4,11]],[],[]],eyes:[[5,7],[10,7]],marks:[[7,9],[8,9],[5,8],[10,8],[13,12]]},
 rabbit:{rows:[[],[[4,5],[10,11]],[[3,6],[9,12]],[[3,6],[9,12]],[[4,6],[9,11]],[[4,11]],[[3,12]],[[2,13]],[[2,13]],[[3,12]],[[4,11]],[[4,11]],[[4,11]],[[4,6],[9,11]],[],[]],eyes:[[5,8],[10,8]],marks:[[5,3],[10,3],[7,9],[8,9]]},
 robot:{rows:[[],[[7,8]],[[7,8]],[[5,10]],[[3,12]],[[2,13]],[[2,13]],[[2,13]],[[2,13]],[[3,12]],[[4,11]],[[3,12]],[[3,12]],[[4,6],[9,11]],[],[]],eyes:[[5,7],[10,7]],marks:[[7,3],[8,3],[7,9],[8,9],[7,11],[8,11]]},
 slime:{rows:[[],[],[],[],[[6,9]],[[4,11]],[[3,12]],[[2,13]],[[1,14]],[[1,14]],[[1,14]],[[2,13]],[[3,12]],[[5,10]],[],[]],eyes:[[5,9],[10,9]],marks:[[7,10],[8,10],[4,10],[11,10]]},
 ghost:{rows:[[],[],[[6,9]],[[4,11]],[[3,12]],[[2,13]],[[2,13]],[[2,13]],[[2,13]],[[2,13]],[[2,13]],[[2,4],[6,9],[11,13]],[[2,3],[7,8],[12,13]],[],[],[]],eyes:[[5,7],[10,7]],marks:[[4,8],[11,8],[7,9],[8,9]]},
 bird:{rows:[[],[[7,8]],[[5,10]],[[4,11]],[[3,12]],[[3,13]],[[2,14]],[[2,13]],[[3,12]],[[3,12]],[[4,11]],[[5,10]],[[5,10]],[[5,6],[9,10]],[],[]],eyes:[[6,5],[10,5]],marks:[[11,6],[12,6],[5,9],[6,9],[7,9]]},
 dragon:{rows:[[],[[3,3],[11,11]],[[3,4],[10,11]],[[3,12]],[[2,13]],[[2,13]],[[2,13]],[[3,12]],[[4,12]],[[4,10],[13,13]],[[3,11],[12,14]],[[3,14]],[[4,12]],[[4,6],[9,11]],[],[]],eyes:[[5,5],[10,5]],marks:[[7,6],[8,6],[4,9],[11,11],[12,11]]}
};
const SHAPE_LIST=Object.keys(SHAPES);
// A selected shape is a hard design constraint, not an invented model answer.
function shapeGrid(raw,shape){
 const spec=SHAPES[shape];if(!spec)return raw;
 const mask=spec.rows.map(r=>Array.from({length:16},(_,x)=>r.some(([a,b])=>x>=a&&x<=b)));
 const out=mask.map((r,y)=>r.map((v,x)=>{
  if(!v)return '.';
  if(!mask[y-1]?.[x]||!mask[y+1]?.[x]||!r[x-1]||!r[x+1])return '0';
  const c=raw[y][x];if(/[1234]/.test(c))return c;
  return y>10?'4':'1';
 }));
 for(const [x,y] of spec.marks)if(mask[y][x])out[y][x]='2';
 for(const [x,y] of spec.eyes)if(mask[y][x])out[y][x]='5';
 return out.map(r=>r.join(''));
}

function validatePlan(p,preferredShape){
 const hasShape=Object.hasOwn(p||{},'shape');if(hasShape&&![...SHAPE_LIST,'custom'].includes(p.shape))throw Error('Недопустимая форма.');
 if(!keys(p,hasShape?['shape','grid','motions']:['grid','motions'])||!Array.isArray(p.grid)||p.grid.length!==16||p.grid.some(r=>typeof r!=='string'||!/^[.0-5]{16}$/.test(r)))throw Error('Модель вернула неправильную сетку 16×16. Попробуйте другую модель.');
 const selected=preferredShape&&preferredShape!=='auto'?preferredShape:hasShape?p.shape:undefined;
 const raw=p.grid.map((r,y)=>y===0||y===15?'.'.repeat(16):'.'+r.slice(1,15)+'.');if(raw.join('').replace(/\./g,'').length<20)throw Error('Модель вернула почти пустой силуэт.');
 const grid=shapeGrid(raw,selected);
 const s=grid.join(''),n=s.replace(/\./g,'').length;if(n<20)throw Error('Модель вернула почти пустой силуэт. Повторите генерацию.');if(selected==='custom'&&n>165)throw Error('Свободная форма слишком заполнена. Выберите более сильную модель или готовый контур.');
 if(!/[12]/.test(s)){const mask=grid.map(r=>r.split(''));for(let y=1;y<15;y++)for(let x=1;x<15;x++)if(mask[y][x]!=='.'&&mask[y-1][x]!=='.'&&mask[y+1][x]!=='.'&&mask[y][x-1]!=='.'&&mask[y][x+1]!=='.')mask[y][x]='1';for(let y=1;y<15;y++)grid[y]=mask[y].join('');}
 if(!/[12]/.test(grid.join('')))throw Error('Силуэт слишком тонкий для отображения.');
 if(!keys(p.motions,Object.keys(actions)))throw Error('Не хватает анимаций всех шести состояний.');
 for(const [a,allowed] of Object.entries(motions)){const m=p.motions[a];if(!keys(m,['kind','ms','power'])||!allowed.includes(m.kind)||!int(m.ms,600,2200)||!int(m.power,1,3))throw Error('Некорректная анимация: '+actions[a])}
 return {...(selected?{shape:selected}:{}),grid,motions:Object.fromEntries(Object.keys(actions).map(a=>[a,{...p.motions[a]}]))};
}
function parsePlan(text,preferredShape){
 if(typeof text!=='string'||text.length>24000)throw Error('Модель не вернула дизайн.');
 const raw=text.trim().replace(/^\x60\x60\x60(?:json)?\s*/i,'').replace(/\s*\x60\x60\x60$/,'');
 let p;try{p=JSON.parse(raw)}catch{throw Error('Модель не вернула корректный JSON. Попробуйте ещё раз или другую модель.')}
 return validatePlan(p,preferredShape);
}
function rgb(s){return [1,3,5].map(i=>parseInt(s.slice(i,i+2),16))}
function mix(a,b,t){return '#'+a.map((v,i)=>Math.round(v+(b[i]-v)*t).toString(16).padStart(2,'0')).join('')}
function art(d,act='idle'){
 let plan;try{plan=validatePlan({...(d.shape?{shape:d.shape}:{}),grid:d.grid,motions:d.motions});if(!hex(d.base)||!hex(d.accent)||!Object.hasOwn(styles,d.style))throw Error()}catch{return null}
 const m=d.motions[act]||d.motions.idle,node=el('div','persona-ai-art'),ns='http://www.w3.org/2000/svg',svg=document.createElementNS(ns,'svg'),g=document.createElementNS(ns,'g');
 node.dataset.motion=m.kind;node.dataset.action=act;node.style.setProperty('--ai-duration',m.ms+'ms');node.style.setProperty('--ai-power',String(m.power));node.style.setProperty('--ai-distance',m.power*3+'%');node.style.setProperty('--ai-angle',m.power*5+'deg');node.style.setProperty('--ai-scale',String(1+m.power*.045));
 const base=rgb(d.base),accent=rgb(d.accent),black=[23,20,28],white=[255,251,244];
 const palette=[mix(base,black,.7),d.base,d.accent,mix(base,white,.58),mix(base,black,.32),mix(accent,black,.84)];
 svg.setAttribute('viewBox','-1 -1 18 18');svg.setAttribute('aria-hidden','true');svg.setAttribute('shape-rendering',d.style==='soft'?'geometricPrecision':'crispEdges');svg.classList.add('persona-ai-sprite');
 for(let y=0;y<16;y++)for(let x=0;x<16;x++){const c=plan.grid[y][x];if(c==='.')continue;const r=document.createElementNS(ns,'rect');r.setAttribute('x',String(x));r.setAttribute('y',String(y));r.setAttribute('width','1');r.setAttribute('height','1');if(d.style==='soft')r.setAttribute('rx','.18');r.setAttribute('fill',palette[Number(c)]);if(c==='5')r.classList.add('persona-ai-eye');g.append(r)}
 svg.append(g);node.append(svg);const fx=el('span','persona-ai-fx');fx.setAttribute('aria-hidden','true');for(let i=0;i<3;i++)fx.append(el('i'));node.append(fx);return node
}
const defaultForm=()=>({name:'',shape:'auto',style:'pixel',base:'#89a8dd',accent:'#f2b77f',size:76,details:'',source:'local',model:'',onlineModel:''});
let form=defaultForm(),draft=null,running=false,saving=false,jobId='',message='',error=false,activeAction='idle',mounted=null,epoch=0,cancelled=false;
function promptFor(f){
 const shape=shapes[f.shape]||shapes.auto,style=styles[f.style]||styles.pixel;
 return 'Create ONE original cute readable pixel-art companion, '+shape+', style '+style+'. User-selected main color '+f.base+', accent '+f.accent+'. Optional description: '+(f.details.trim()||'none')+'. Output only valid JSON with keys shape, grid and motions. shape is one of cat, fox, rabbit, robot, slime, ghost, bird, dragon, custom. Choose the exact requested shape if specified. grid is exactly 16 strings, each exactly 16 characters, transparent .; 0 dark outline, 1 main color, 2 accent, 3 highlight, 4 shadow, 5 eyes. Fill 60 to 140 pixels, not blank; use 1 and 2 inside the silhouette and 5 for eyes. Add distinct accent markings, highlights and shadows using 2,3,4; do not make a single flat color. Example of one 16-character middle row: ...0111551110... . Keep a 1-pixel transparent border, recognizable symmetrical or lively silhouette, face, no text, no background. motions is one object with exactly six keys idle,thinking,working,success,error,recording, each {"kind":"one allowed value","ms": integer 600 to 2200,"power": integer 1 to 3}. Allowed kinds: idle bob/breathe, thinking tilt/blink, working bounce/wiggle, success jump/spin, error shake/droop, recording pulse/hover. Choose fitting motion, speed, intensity for each. Never output code, SVG, links, markdown, or extra fields. Keep design friendly and suitable for all audiences.';
}
function notify(text,isError=false){text=trGen(text);message=text;error=isError;const m=mounted;if(m?.root?.isConnected){m.status.textContent=text;m.status.classList.toggle('persona-error',isError)}}
function refresh(){const m=mounted;if(!m?.root?.isConnected)return;
 m.generate.disabled=running||saving||!m.name.value.trim()||!m.capacity()||(form.source==='local'&&!form.model);
 m.cancel.hidden=!running||form.source!=='local';m.cancel.disabled=!jobId||cancelled;
 m.save.disabled=running||saving||!draft||!draft.name.trim()||!m.capacity();m.preview.hidden=!draft;m.root.classList.toggle('has-preview',!!draft);
 for(const n of m.fields)n.disabled=running||saving;
 const options=window.StudioOnline?.requestChoices?.()||[],signature=JSON.stringify(options);
 if(m.online.dataset.signature!==signature){m.online.dataset.signature=signature;m.online.replaceChildren();for(const o of options){const n=el('option','',o.label);n.value=o.provider+'|'+o.model;m.online.append(n)}}
 const cloud=window.StudioOnline?.chatConfig?.(),picked=options.find(o=>o.provider+'|'+o.model===form.onlineModel)||options.find(o=>o.provider===cloud?.provider&&o.model===cloud?.model)||options[0];
 form.onlineModel=picked?picked.provider+'|'+picked.model:'';m.online.value=form.onlineModel;
 m.provider.textContent=trGen(form.source==='local'?'Текстовая модель создаёт пиксельный дизайн и параметры реакций на ПК.':picked?'Будет отправлено только описание, с отдельным подтверждением.':'Сначала подключите модель в разделе «Онлайн AI».');
 m.onlineSettings.hidden=form.source!=='online';
 m.onlineField.hidden=form.source!=='online'||!picked;
 m.generate.disabled=m.generate.disabled||form.source==='online'&&!picked;
 m.modelField.hidden=form.source!=='local';
 if(draft){const node=art(draft.design,activeAction);m.figure.replaceChildren(node||el('span','',trGen('Предпросмотр недоступен')));m.previewName.textContent=draft.name;m.previewMeta.textContent='16×16 · '+draft.size+' px · '+trGen(draft.design.source.kind==='local'?'Локальная':'Онлайн')+' · '+draft.design.source.model;for(const b of m.reactions.children)b.setAttribute('aria-pressed',String(b.dataset.action===activeAction))}
}
async function generate(ctx){
 if(running)return;if(!form.name.trim()||form.name.trim().length>40){notify('Имя от 1 до 40 символов.',true);return}
 const request={...form,details:form.details.slice(0,240)},run=++epoch;
 running=true;cancelled=false;jobId='';draft=null;activeAction='idle';notify('Подготавливаем описание и ограничения…');refresh();
 try{
  const prompt=promptFor(request);let text,source;
  if(request.source==='online'){
   if(!window.StudioOnline?.sendFromChat)throw Error('Онлайн AI недоступен.');
   const [provider,model]=request.onlineModel.split('|');if(!provider||!model)throw Error('Подключите онлайн-модель.');const result=await window.StudioOnline.sendFromChat({api:ctx.api,confirmAction:ctx.confirmAction,go:ctx.go,choice:{provider,model}},prompt);
   if(run!==epoch)return;if(!result){notify('Онлайн-запрос не был отправлен.');return}
   text=result.text;source={kind:'online',model:String(result.model||result.provider||'AI').slice(0,160)};
  }else{
   if(!request.model)throw Error('Выберите установленную модель.');
   const result=await ctx.api('/chat/completions',{method:'POST',body:JSON.stringify({model:request.model,messages:[{role:'user',content:prompt}],async:true,reasoning:false,historyScope:'chat',clientRequestId:crypto.randomUUID(),visualIntent:'off',personaDesign:true,personaShape:request.shape,max_tokens:1024})});
   if(run!==epoch)return;
   if(!result?.id||!/^[a-f0-9-]{36}$/i.test(result.id))throw Error('Не получен номер задания.');
   jobId=result.id;refresh();let job=result;
   for(let i=0;i<420&&['queued','running','cancelling'].includes(job.state);i++){
    if(run!==epoch)return;
    const phase=job.state==='queued'?'В очереди':job.state==='cancelling'?'Остановка…':job.live?.phase==='answering'?'Модель рисует пиксельную сетку и реакции…':'Модель проектирует персонажа…';
    notify(phase+(job.live?.text?' · '+job.live.text.length+' символов':''));await new Promise(r=>setTimeout(r,850));
    if(run!==epoch)return;job=await ctx.api('/jobs/'+encodeURIComponent(jobId));
   }
   if(job.state!=='done')throw Error(job.state==='cancelled'?'Генерация остановлена.':job.error||'Модель не завершила генерацию.');
   text=job.result?.text;source={kind:'local',model:request.model};
  }
  if(run!==epoch||cancelled)return;
  const design={...parsePlan(text,request.shape),base:request.base,accent:request.accent,style:request.style,source};
  if(!art(design))throw Error('Дизайн не прошёл проверку формата.');
  draft={name:request.name.trim(),size:request.size,design};notify('Готово. Проверьте все реакции и сохраните нового персонажа.');
 }catch(e){if(run===epoch)notify(String(e?.message||'Генерация не удалась.').slice(0,240),!cancelled)}
 finally{if(run===epoch){running=false;jobId='';refresh()}}
}
function mount(parent,ctx,{save,capacity}){
 const root=el('section','persona-card persona-generator');root.append(el('h3','persona-card-title',trGen('Создать персонажа с AI')),el('p','persona-muted',trGen('Укажите форму, цвета и стиль. Модель создаст пиксельные детали и шесть разных реакций; выбранная форма автоматически соблюдается. Размеры и движения ограничены автоматически.')));
 const controls=el('div','persona-gen-fields'),name=el('input','persona-input');name.maxLength=40;name.value=form.name;name.placeholder=(globalThis.StudioI18n?.t('Имя персонажа')??'Имя персонажа');name.required=true;
 const shape=select(shapes,form.shape),style=select(styles,form.style),base=el('input','persona-gen-color'),accent=el('input','persona-gen-color');base.type=accent.type='color';base.value=form.base;accent.value=form.accent;
 const details=el('textarea','persona-input persona-gen-details');details.rows=2;details.maxLength=240;details.placeholder=trGen('Например: круглые глаза, большие ушки, маленький шарф…');details.value=form.details;
 const size=el('input','persona-size');size.type='range';size.min='48';size.max='112';size.step='4';size.value=String(form.size);const number=el('span','persona-range-value',form.size+' px'),sizeWrap=el('div','persona-range-wrap');sizeWrap.append(size,number);
 const source=select({local:'Локальная модель на Studio',online:'Подключённая онлайн-модель'},form.source);
 const model=select({},form.model),modelField=field((globalThis.StudioI18n?.t('Текстовая модель')??'Текстовая модель'),model),online=select({},form.onlineModel),onlineField=field((globalThis.StudioI18n?.t('Онлайн-модель')??'Онлайн-модель'),online),provider=el('p','persona-muted persona-gen-provider');
 const onlineSettings=btn('Подключить / выбрать онлайн AI',()=>ctx.go?.('online'));
 controls.append(field((globalThis.StudioI18n?.t('Имя')??'Имя'),name),field((globalThis.StudioI18n?.t('Форма')??'Форма'),shape),field((globalThis.StudioI18n?.t('Стиль')??'Стиль'),style),field((globalThis.StudioI18n?.t('Основной цвет')??'Основной цвет'),base),field((globalThis.StudioI18n?.t('Акцент')??'Акцент'),accent),field((globalThis.StudioI18n?.t('Размер на экране')??'Размер на экране'),sizeWrap),field((globalThis.StudioI18n?.t('Пожелания к образу')??'Пожелания к образу'),details),field((globalThis.StudioI18n?.t('Источник генерации')??'Источник генерации'),source),modelField,onlineField,provider,onlineSettings);
 const buttons=el('div','persona-controls'),generateButton=btn((globalThis.StudioI18n?.t('Сгенерировать')??'Сгенерировать'),()=>void generate(ctx),'persona-button'),cancel=btn((globalThis.StudioI18n?.t('Остановить')??'Остановить'),async()=>{if(!jobId||cancelled)return;cancelled=true;refresh();try{await ctx.api('/jobs/'+encodeURIComponent(jobId),{method:'DELETE'});notify((globalThis.StudioI18n?.t('Останавливаем генерацию…')??'Останавливаем генерацию…'))}catch(e){cancelled=false;notify(e.message,true);refresh()}});
 buttons.append(generateButton,cancel);
 const status=el('p','persona-status');status.setAttribute('role','status');status.textContent=message;status.classList.toggle('persona-error',error);
 const preview=el('section','persona-gen-preview'),figure=el('div','persona-gen-figure'),previewName=el('strong','persona-preview-name'),previewMeta=el('p','persona-muted'),reactions=el('div','persona-reactions');
 for(const [a,t] of Object.entries(actions)){const b=btn(t,()=>{activeAction=a;refresh()},'ghost persona-reaction');b.dataset.action=a;reactions.append(b)}
 const saveButton=btn((globalThis.StudioI18n?.t('Сохранить нового персонажа')??'Сохранить нового персонажа'),async()=>{if(!draft||running||saving||!capacity())return;saving=true;refresh();try{await save(draft);draft=null;form.name='';if(mounted?.name)mounted.name.value='';notify((globalThis.StudioI18n?.t('Персонаж сохранён.')??'Персонаж сохранён.'))}catch(e){notify(e.message,true)}finally{saving=false;refresh()}} ,'persona-button');
 preview.append(figure,previewName,previewMeta,reactions,saveButton);const layout=el('div','persona-gen-layout'),formWrap=el('div','persona-gen-form-wrap');formWrap.append(controls,el('p','persona-muted',trGen('Правила: 16×16, прозрачный фон, 48–112 px на экране; 6 реакций, амплитуда 1–3, длительность 0,6–2,2 сек. Никаких внешних картинок, ссылок или исполняемого кода.')),buttons,status);layout.append(formWrap,preview);root.append(layout);parent.append(root);
 mounted={root,status,name,generate:generateButton,cancel,save:saveButton,preview,figure,previewName,previewMeta,reactions,provider,onlineSettings,modelField,online,onlineField,fields:[name,shape,style,base,accent,details,size,source,model,online],capacity};
 for(const [key,n] of Object.entries({name,shape,style,base,accent,details,source,model,onlineModel:online})){const edit=()=>{const changed=form[key]!==n.value;form[key]=n.value;if(draft){if(key==='name')draft.name=n.value.trim();else if(['style','base','accent'].includes(key))draft.design[key]=n.value;else if(changed&&['shape','details'].includes(key)){draft=null;notify('Описание изменено. Сгенерируйте новую форму.')}}refresh()};n.addEventListener('input',edit);n.addEventListener('change',edit)}
 size.addEventListener('input',()=>{form.size=Number(size.value);number.textContent=size.value+' px';if(draft)draft.size=form.size;refresh()});
 ctx.api('/models').then(r=>{if(!root.isConnected)return;const models=(r.data||[]).filter(m=>m.kind==='chat'&&m.installed);model.replaceChildren();for(const m of models){const o=el('option','',m.label||m.id);o.value=m.id;o.disabled=m.available===false;model.append(o)}
 const chosen=models.find(m=>m.id===form.model&&m.available!==false)||models.find(m=>m.id==='qwen3.5:4b'&&m.available!==false)||models.find(m=>m.available!==false);
 form.model=chosen?.id||'';model.value=form.model;refresh()
 }).catch(e=>{if(root.isConnected){notify('Не удалось загрузить список моделей: '+e.message,true);refresh()}});
 refresh();return root
}
function clearSession(){epoch++;running=false;saving=false;jobId='';cancelled=false;draft=null;form=defaultForm();message='';error=false;mounted=null}
window.StudioPersonaGenerator={mount,art,clearSession};
})();
