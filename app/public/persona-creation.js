(()=>{
'use strict';
const ACTIONS={idle:['Покой','Idle'],thinking:['Размышление','Thinking'],working:['Работа','Working'],success:['Успех','Success'],error:['Ошибка','Error'],recording:['Запись голоса','Recording']};
const KEYS=Object.keys(ACTIONS),LIMIT=2*1024*1024,MAX_PACKAGE=17*1024*1024,FORMAT='studio-persona-package-v1';
const en=()=>document.documentElement.lang.startsWith('en');
const t=(ru,eng)=>en()?eng:ru;
const err=(ru,eng)=>Error(t(ru,eng));
const el=(tag,cls='',text='')=>{const e=document.createElement(tag);if(cls)e.className=cls;if(text)e.textContent=text;return e};
const btn=(text,fn,cls='ghost persona-button')=>{const b=el('button',cls,text);b.type='button';b.addEventListener('click',fn);return b};
const field=(label,node)=>{const f=el('label','persona-field');f.append(el('span','persona-label',label),node);return f};
const strict=(obj,keys)=>obj&&typeof obj==='object'&&!Array.isArray(obj)&&Object.keys(obj).length===keys.length&&keys.every(k=>Object.hasOwn(obj,k));
const named=n=>typeof n==='string'&&n.trim().length>0&&n.trim().length<=40&&!/[\x00-\x1f\x7f]/.test(n);
const sizeOk=s=>Number.isInteger(s)&&s>=48&&s<=112;
function technicalPrompt(description=''){
 const sample={format:'studio-persona-design-v1',name:en()?'Example companion':'Пример персонажа',size:76,design:{shape:'custom',style:'pixel',base:'#89a8dd',accent:'#f2b77f',grid:['................','................','....00....00....','...010....010...','...0110000110...','..011111111110..','..011311113110..','..011511115110..','..011111111110..','...0112222110...','....01111110....','....01444410....','....01111110....','.....00..00.....','................','................'],motions:{idle:{kind:'breathe',ms:1300,power:1},thinking:{kind:'tilt',ms:1050,power:2},working:{kind:'wiggle',ms:800,power:2},success:{kind:'jump',ms:850,power:3},error:{kind:'shake',ms:700,power:2},recording:{kind:'pulse',ms:1100,power:1}}}};
 const json=JSON.stringify(sample,null,2);
 if(!en())return `Создай оригинального персонажа Local AI Studio и СРАЗУ предоставь ОДИН полностью готовый файл UTF-8 JSON с именем character.studio-persona-design.json. В файле должны быть сам образ и параметры всех шести движений. Studio локально отрисует пиксельный персонаж и анимирует его своим безопасным рендерером. Не разделяй результат на файлы, не используй исполняемый код, HTML, JS, SVG, ссылки, видео, markdown-обёртки или base64. Предоставь именно файл для скачивания, а не только объяснение. Если файловый инструмент недоступен, выдай целиком корректный JSON для сохранения под указанным именем.
СТРОГО соблюдай поля формата studio-persona-design-v1: format, name, size, design; design содержит ровно shape, style, base, accent, grid, motions. Пример полностью заполненной структуры (замени имя, цвета, образ и движения по описанию, сохрани точные поля и ограничения):
${json}
name — 1–40 символов; size — целое 48–112 CSS px. shape: cat, fox, rabbit, robot, slime, ghost, bird, dragon, custom (custom для свободного контура; остальные формы подгоняются под шаблон Studio). style: pixel, retro, soft. base и accent — два цвета #RRGGBB. grid — ровно 16 строк по 16 символов; . прозрачность, 0 тёмный контур, 1 основной цвет, 2 акцент, 3 свет, 4 тень, 5 глаза. Прозрачная рамка в один пиксель, 60–140 закрашенных пикселей, обязательно 1/2 для заливки, читаемый силуэт. Один и тот же образ для всех реакций.
motions — ровно шесть объектов с kind, ms (целое 600–2200), power (целое 1–3). Допустимые kind: idle bob/breathe (покой, мягкое дыхание); thinking tilt/blink (размышление, наклон или мигание); working bounce/wiggle (работа, сосредоточенное движение); success jump/spin (радость); error shake/droop (вздрагивание/грусть); recording pulse/hover (слушает). Не добавляй иных движений или полей: рендерер выполняет только эти параметры. Внешние аксессуары/детали рисуй в сетке, они не могут появляться только в отдельном состоянии.
ОПИСАНИЕ ПОЛЬЗОВАТЕЛЯ:
${description.trim()||'[Допиши характеристики персонажа здесь]'}`;
 return `Create an original Local AI Studio companion and immediately return ONE complete downloadable UTF-8 JSON file named character.studio-persona-design.json. It must include the character and all six motion definitions. Studio safely renders the pixel character and animations locally. Do not split files, include executable code, HTML, JS, SVG, URLs, video, markdown wrappers or base64. If a file tool is unavailable, return the complete valid JSON to save under the filename.
Follow exact studio-persona-design-v1 keys format, name, size, design; design contains exactly shape, style, base, accent, grid, motions. Fully filled structural example (replace name, colors, character and motions to fit the description):
${json}
name: 1–40 characters; size: integer 48–112 CSS px. shape: cat, fox, rabbit, robot, slime, ghost, bird, dragon, custom (free silhouette; the others apply Studio shape masks). style: pixel, retro, soft. base and accent: #RRGGBB colors. grid: exactly 16 rows of 16 characters, . transparent, 0 dark outline, 1 main color, 2 accent, 3 highlight, 4 shadow, 5 eyes. Transparent 1-pixel border, 60–140 filled pixels, include 1/2, clear silhouette shared by all reactions.
motions: exactly six objects containing kind, ms (integer 600–2200), power (integer 1–3). Allowed kinds: idle bob/breathe (calm breathing); thinking tilt/blink (thoughtful tilt or blink); working bounce/wiggle (focused motion); success jump/spin (joy); error shake/droop (confusion or sadness); recording pulse/hover (listening). No other motions or fields; the renderer accepts only these parameters. Draw accessories in the shared grid; they cannot appear only in a single reaction.
USER DESCRIPTION:
${description.trim()||'[Describe the character here]'}`;
}
const DESIGN_FORMAT='studio-persona-design-v1',DESIGN_MOTIONS={idle:['bob','breathe'],thinking:['tilt','blink'],working:['bounce','wiggle'],success:['jump','spin'],error:['shake','droop'],recording:['pulse','hover']};
function validateDesignPackage(value){
 const invalid=()=>err('Неверный формат дизайна v1. Нужны сетка 16×16, допустимые цвета, форма, стиль и шесть движений.','Invalid design v1: requires a 16×16 grid, valid colors, shape, style and six motions.');
 if(!strict(value,['format','name','size','design'])||value.format!==DESIGN_FORMAT||!named(value.name)||!sizeOk(value.size))throw invalid();
 const d=value.design;
 if(!strict(d,['shape','style','base','accent','grid','motions'])||!['cat','fox','rabbit','robot','slime','ghost','bird','dragon','custom'].includes(d.shape)||!['pixel','retro','soft'].includes(d.style)||typeof d.base!=='string'||typeof d.accent!=='string'||!/^#[0-9a-f]{6}$/i.test(d.base)||!/^#[0-9a-f]{6}$/i.test(d.accent)||!Array.isArray(d.grid)||d.grid.length!==16||d.grid.some(r=>typeof r!=='string'||!/^[.0-5]{16}$/.test(r))||!strict(d.motions,KEYS))throw invalid();
 for(const k of KEYS){const m=d.motions[k];if(!strict(m,['kind','ms','power'])||!DESIGN_MOTIONS[k].includes(m.kind)||!Number.isInteger(m.ms)||m.ms<600||m.ms>2200||!Number.isInteger(m.power)||m.power<1||m.power>3)throw invalid()}
 const design={shape:d.shape,style:d.style,base:d.base.toLowerCase(),accent:d.accent.toLowerCase(),grid:d.grid.slice(),motions:Object.fromEntries(KEYS.map(k=>[k,{...d.motions[k]}])),source:{kind:'local',model:'Imported design file (no model run)'}};
 if(!globalThis.StudioPersonaGenerator?.art?.(design,'idle'))throw invalid();
 return {name:value.name.trim(),size:value.size,design};
}

function imagePackagePrompt(description=''){
 return t('Создай один готовый файл character.studio-persona-package.json, содержащий шесть реальных изображений/анимаций. Сначала создай бинарные PNG/APNG, GIF, WebP или JPEG, затем закодируй их реальные байты в стандартный base64 (не выдумывай). Формат UTF-8 JSON, без дополнительных полей, data URI, ссылок или исполняемого кода.','Create one complete character.studio-persona-package.json file containing six real images/animations. Generate binary PNG/APNG, GIF, WebP or JPEG files and encode their actual bytes as standard base64 (do not invent it). UTF-8 JSON, no extra fields, data URIs, links or executable code.')+'\n'+JSON.stringify({format:'studio-persona-package-v1',name:t('Имя персонажа','Character name'),size:76,assets:Object.fromEntries(KEYS.map(k=>[k,'BASE64']))},null,2)+'\n'+t('Все 6 реакций: idle — покой, thinking — размышление, working — работа, success — радость, error — ошибка, recording — слушает. Единый образ и центр. До 2 МиБ на реакцию, 1024×1024, 120 кадров, 50,331,648 пикселей всех кадров, JSON до 17 МиБ. Имя 1–40 символов; размер 48–112 CSS px. Если генератор не способен создать настоящие файлы, используй основной промпт дизайна вместо выдуманного base64.','All six reactions: idle, thinking, working, success, error, recording. Consistent character/anchor. Max 2 MiB per reaction, 1024×1024, 120 frames, 50,331,648 aggregate frame pixels, JSON max 17 MiB. Name 1–40 characters, size 48–112 CSS px. If unable to create actual image files, use the primary design prompt rather than fictional base64.')+'\n'+description.trim();
}

function bytesFromBase64(data){
 if(typeof data!=='string'||!data.length||data.length>Math.ceil(LIMIT/3)*4||data.length%4||!/^[A-Za-z0-9+/]+={0,2}$/.test(data))throw err('Недопустимый base64 или размер файла.','Invalid base64 or image size.');
 let decoded;try{decoded=atob(data)}catch{throw err('Некорректный base64.','Invalid base64.')}
 if(decoded.length>LIMIT||btoa(decoded)!==data)throw err('Файл больше 2 МиБ или base64 повреждён.','Image exceeds 2 MiB or base64 is invalid.');
 return Uint8Array.from(decoded,c=>c.charCodeAt(0));
}
function imageMime(bytes){
 const ascii=(start,end)=>String.fromCharCode(...bytes.slice(start,end));
 if(bytes.length>=45&&[137,80,78,71,13,10,26,10].every((v,i)=>bytes[i]===v))return'image/png';
 if(bytes.length>=14&&['GIF87a','GIF89a'].includes(ascii(0,6)))return'image/gif';
 if(bytes.length>=16&&bytes[0]===255&&bytes[1]===216&&bytes.at(-2)===255&&bytes.at(-1)===217)return'image/jpeg';
 if(bytes.length>=20&&ascii(0,4)==='RIFF'&&ascii(8,12)==='WEBP')return'image/webp';
 throw err('Разрешены только настоящие PNG, JPEG, GIF и WebP.','Only actual PNG, JPEG, GIF and WebP files are accepted.');
}
function dimensionsBeforeDecode(bytes,mime){
 const view=new DataView(bytes.buffer,bytes.byteOffset,bytes.byteLength),ascii=(s,e)=>String.fromCharCode(...bytes.slice(s,e)),u16=(p,le=false)=>view.getUint16(p,le),u32=(p,le=false)=>view.getUint32(p,le),u24=p=>bytes[p]+bytes[p+1]*256+bytes[p+2]*65536;
 let w=0,h=0,f=1;const check=()=>{if(!w||!h||w>1024||h>1024||f<1||f>120||w*h*f>50331648)throw err('Превышен размер или лимит кадров изображения.','Image dimensions or frame limit exceeded.')};
 try{
  if(mime==='image/png'){w=u32(16);h=u32(20);check();for(let i=8;i+12<=bytes.length;){const n=u32(i),type=ascii(i+4,i+8),p=i+8;if(n>bytes.length-p-4)throw Error();if(type==='acTL'){if(n!==8)throw Error();f=u32(p);check()}i=p+n+4}}
  else if(mime==='image/gif'){w=u16(6,true);h=u16(8,true);check();let i=13,frames=0;if(bytes[10]&128)i+=3*(2**((bytes[10]&7)+1));const skip=()=>{while(i<bytes.length){const n=bytes[i++];if(!n)return;if(i+n>bytes.length)throw Error();i+=n}throw Error()};while(i<bytes.length){const m=bytes[i++];if(m===0x3b)break;if(m===0x21){i++;skip();continue}if(m!==0x2c||i+9>bytes.length)throw Error();const x=u16(i,true),y=u16(i+2,true),fw=u16(i+4,true),fh=u16(i+6,true),flags=bytes[i+8];if(!fw||!fh||x+fw>w||y+fh>h)throw Error();f=++frames;check();i+=9;if(flags&128)i+=3*(2**((flags&7)+1));i++;skip()}if(!frames)throw Error()}
  else if(mime==='image/jpeg'){for(let i=2;i+4<bytes.length;){if(bytes[i++]!==255)throw Error();while(bytes[i]===255)i++;const m=bytes[i++];if(m===0xda||m===0xd9)break;if(m===1||m>=0xd0&&m<=0xd7)continue;const n=u16(i);if(n<2||i+n>bytes.length)throw Error();if([0xc0,0xc1,0xc2,0xc3,0xc5,0xc6,0xc7,0xc9,0xca,0xcb,0xcd,0xce,0xcf].includes(m)){if(n<8)throw Error();h=u16(i+3);w=u16(i+5);check();break}i+=n}check()}
  else if(mime==='image/webp'){let frames=0;for(let i=12;i+8<=bytes.length;){const type=ascii(i,i+4),n=u32(i+4,true),p=i+8,next=p+n+n%2;if(next>bytes.length)throw Error();if(type==='VP8X'){if(n!==10)throw Error();w=1+u24(p+4);h=1+u24(p+7);check()}else if(type==='VP8 '){if(n<10)throw Error();const iw=u16(p+6,true)&0x3fff,ih=u16(p+8,true)&0x3fff;if(w&&(w!==iw||h!==ih))throw Error();w=iw;h=ih;check()}else if(type==='VP8L'){if(n<5)throw Error();const bits=u32(p+1,true),iw=1+(bits&0x3fff),ih=1+((bits>>>14)&0x3fff);if(w&&(w!==iw||h!==ih))throw Error();w=iw;h=ih;check()}else if(type==='ANMF'){if(n<24||!w||!h)throw Error();f=++frames;check()}i=next}check()}
 }catch(e){if(e.message)throw e;throw err('Повреждён заголовок изображения.','Invalid image header.')}
}

async function inspect(data){
 const bytes=bytesFromBase64(data),mime=imageMime(bytes);dimensionsBeforeDecode(bytes,mime);const url=URL.createObjectURL(new Blob([bytes],{type:mime}));
 try{
  const image=new Image();await new Promise((resolve,reject)=>{const timer=setTimeout(()=>reject(err('Изображение не открылось.','Image could not be opened.')),6000);image.onload=()=>{clearTimeout(timer);resolve()};image.onerror=()=>{clearTimeout(timer);reject(err('Изображение повреждено.','Image is corrupted.'))};image.src=url});
  if(!image.naturalWidth||!image.naturalHeight||image.naturalWidth>1024||image.naturalHeight>1024)throw err('Размер изображения должен быть не более 1024×1024.','Image must be no larger than 1024×1024.');
  return {data,mime,width:image.naturalWidth,height:image.naturalHeight,bytes:bytes.length};
 }finally{URL.revokeObjectURL(url)}
}
async function validatePackage(value){
 if(!strict(value,['format','name','size','assets'])||value.format!==FORMAT||!named(value.name)||!sizeOk(value.size)||!strict(value.assets,KEYS))throw err('Неверная структура пакета v1: проверьте имя, размер и шесть состояний.','Invalid v1 package: check name, size and all six states.');
 const inspected={};for(const k of KEYS){try{inspected[k]=await inspect(value.assets[k])}catch(e){throw Error(k+': '+e.message)}}
 return {name:value.name.trim(),size:value.size,assets:inspected};
}
async function readImage(file){
 if(!file||!file.size||file.size>LIMIT)throw err('Файл должен быть от 1 байта до 2 МиБ.','Image must be between 1 byte and 2 MiB.');
 const bytes=new Uint8Array(await file.arrayBuffer());let str='';for(let i=0;i<bytes.length;i+=0x8000)str+=String.fromCharCode(...bytes.subarray(i,i+0x8000));return inspect(btoa(str));
}
function confirmInside(title,message){
 return new Promise(resolve=>{
  const d=el('dialog','persona-creation-confirm confirm-card'),h=el('h3','',String(title)),p=el('p','',String(message)),row=el('div','persona-creation-panel-head');let agreed=false;
  d.setAttribute('aria-label',String(title));row.append(btn(t('Отмена','Cancel'),()=>d.close(),'ghost'),btn(t('Подтвердить','Confirm'),()=>{agreed=true;d.close()},'danger'));d.append(h,p,row);document.body.append(d);
  d.addEventListener('close',()=>{window.StudioModalMotion.remove(d);resolve(agreed)},{once:true});d.showModal();row.querySelector('button').focus();
 })
}

let current=null;
function close(force=false){if(current){if(current.saving&&!force)return false;current.dialog.close();return true}return true}
function open(ctx,options={}){
 if(current?.dialog?.isConnected&&current.dialog.open){current.dialog.focus();return current.dialog}if(current?.dialog){current.dialog.remove();current=null}
 const {capacity=()=>true,save,importPackage,onClose}=options,dialog=el('dialog','persona-creation-dialog');
 dialog.setAttribute('aria-labelledby','persona-creation-title');
 const modal=el('div','persona-creation-inner'),header=el('header','persona-creation-head'),title=el('div');
 const h=el('h2','',t('Создать с AI','Create with AI'));h.id='persona-creation-title';title.append(el('span','persona-creation-kicker','LOCAL AI STUDIO / COMPANION'),h,el('p','persona-muted',t('Один образ, шесть живых реакций. Выберите способ создания.','One companion, six lively reactions. Choose how to create it.')));
 const cross=btn('×',()=>close(),'ghost persona-creation-close');cross.setAttribute('aria-label',t('Закрыть','Close'));header.append(title,cross);
 const description=el('textarea','persona-input persona-creation-description');description.rows=2;description.maxLength=240;description.placeholder=t('Например: маленькая лиса с тёплым оранжевым шарфом…','For example: a little fox wearing a warm orange scarf…');
 const summary=el('section','persona-creation-description-block');summary.append(field(t('Описание персонажа (общее для двух способов)','Character description (shared by both methods)'),description),el('p','persona-muted',t('До 240 символов. Добавьте характер, цвета, форму и атмосферу.','Up to 240 characters. Add personality, colors, shape and mood.')));
 const tabs=el('div','persona-creation-choices');tabs.setAttribute('role','tablist');
 const external=el('section','persona-creation-external'),studio=el('section','persona-creation-local');external.id='persona-creation-external';studio.id='persona-creation-local';external.setAttribute('role','tabpanel');studio.setAttribute('role','tabpanel');
 let generator=null,mode='external',promptKind='design';const info=el('p','persona-status');info.setAttribute('role','status');
 const state={dialog,saving:false};current=state;
 function report(message,bad=false){info.textContent=message;info.classList.toggle('persona-error',bad)}
 const tab=(label,sub,id)=>{const b=btn('',()=>switchMode(id),'persona-creation-choice');b.setAttribute('role','tab');b.setAttribute('aria-controls','persona-creation-'+id);b.append(el('strong','',label),el('span','',sub));return b};
 const own=tab(t('Самостоятельно / другая AI','Create yourself / another AI'),t('Импорт файлов или технический промпт','Import files or copy technical prompt'),'external');
 const local=tab(t('Создать в Studio','Create in Studio'),t('Генерация образа доступной моделью','Generate with an available model'),'local');tabs.append(own,local);
 function switchMode(next){
  if(state.saving)return;
  if(mode!==next){const scroll=dialog.querySelector('.persona-creation-body');if(scroll)scroll.scrollTop=0}mode=next;external.hidden=next!=='external';studio.hidden=next!=='local';own.setAttribute('aria-selected',String(next==='external'));local.setAttribute('aria-selected',String(next==='local'));
  if(next==='local'&&!generator){
   if(!globalThis.StudioPersonaGenerator?.mount){studio.append(el('p','persona-error',t('Генератор Studio недоступен.','Studio generator unavailable.')));return}
   generator=StudioPersonaGenerator.mount(studio,{...ctx,confirmAction:confirmInside,go:(page)=>{dialog.close();ctx.go?.(page)}},{capacity,save:async draft=>{if(typeof save!=='function')throw err('Сохранение недоступно.','Saving is unavailable.');await save(draft);dialog.close()}});
   const inner=generator.querySelector('.persona-gen-details');if(inner){inner.value=description.value;inner.dispatchEvent(new Event('input',{bubbles:true}));inner.addEventListener('input',()=>{description.value=inner.value;refreshPrompt()})}
  }
 }
 const promptCard=el('div','persona-creation-panel'),promptHead=el('div','persona-creation-panel-head'),promptBox=el('textarea','persona-input persona-creation-prompt');promptBox.readOnly=true;promptBox.rows=7;promptBox.value=technicalPrompt();promptBox.setAttribute('aria-label',t('Базовый технический промпт','Base technical prompt'));
 const copy=btn(t('Скопировать промпт','Copy prompt'),async()=>{try{await navigator.clipboard.writeText(promptBox.value);report(t('Промпт скопирован.','Prompt copied.'))}catch{promptBox.focus();promptBox.select();report(t('Выделен весь промпт. Нажмите Ctrl+C.','The prompt is selected. Press Ctrl+C.'))}},'persona-button');
 const refreshPrompt=()=>{promptBox.value=(promptKind==='design'?technicalPrompt:imagePackagePrompt)(description.value)};const altPrompt=btn(t('Альтернативный промпт изображений','Alternative image prompt'),()=>{promptKind=promptKind==='design'?'images':'design';altPrompt.textContent=promptKind==='design'?t('Альтернативный промпт изображений','Alternative image prompt'):t('Вернуться к промпту дизайна','Back to design prompt');refreshPrompt()});promptHead.append(el('h3','',t('Технический промпт','Technical prompt')),copy);promptCard.append(promptHead,el('p','persona-muted',t('По умолчанию AI создаёт один файл дизайна с сеткой и движениями. Для готовых кадров есть альтернативный промпт пакета изображений.','By default AI returns a single design file with a grid and motions. An alternative image-package prompt supports ready-made frames.')),promptBox,altPrompt);
 description.addEventListener('input',()=>{refreshPrompt();const inner=generator?.querySelector('.persona-gen-details');if(inner&&inner.value!==description.value){inner.value=description.value;inner.dispatchEvent(new Event('input',{bubbles:true}))}});
 const panel=el('div','persona-creation-panel'),pack=el('input');pack.type='file';pack.accept='.json,application/json';pack.hidden=true;
 const name=el('input','persona-input');name.maxLength=40;name.placeholder=t('Имя персонажа','Character name');
 const size=el('input','persona-input');size.type='number';size.min='48';size.max='112';size.step='1';size.value='76';
 const inputs=el('div','persona-creation-meta');inputs.append(field(t('Имя','Name'),name),field(t('Размер на экране, px','Screen size, px'),size));
 const rows=el('div','persona-creation-rows');let assets={},designDraft=null,pending=0,version=0;const controls=[];
 const importButton=btn(t('Создать персонажа','Create character'),async()=>{
  if(state.saving||pending||!capacity()||!named(name.value)||!sizeOk(Number(size.value))||(designDraft?typeof save!=='function':KEYS.some(k=>!assets[k])||typeof importPackage!=='function'))return;
  state.saving=true;update();report(t('Проверяем и сохраняем все шесть реакций…','Validating and saving all six reactions…'));
  try{if(designDraft)await save({name:name.value.trim(),size:Number(size.value),design:designDraft});else await importPackage({name:name.value.trim(),size:Number(size.value),assets:Object.fromEntries(KEYS.map(k=>[k,assets[k].data]))});state.saving=false;dialog.close()}
  catch(e){state.saving=false;report(String(e?.message||e),true);update()}
 },'persona-button persona-creation-submit');
 const status=el('span','persona-muted persona-creation-count');const resetDesign=btn(t('Отменить дизайн','Clear design'),()=>{designDraft=null;for(const redraw of Object.values(renderers))redraw();update()});resetDesign.hidden=true;controls.push(resetDesign);
 function update(){const count=designDraft?6:KEYS.filter(k=>assets[k]).length;status.textContent=count+' / 6 '+t('реакций','reactions');resetDesign.hidden=!designDraft;for(const c of controls)c.disabled=state.saving||pending>0;cross.disabled=state.saving;name.disabled=state.saving;size.disabled=state.saving;own.disabled=local.disabled=state.saving;importButton.disabled=state.saving||pending>0||count!==6||!named(name.value)||!sizeOk(Number(size.value))||!capacity()||(designDraft?typeof save!=='function':typeof importPackage!=='function');if(!capacity()&&!state.saving)report(t('Достигнут лимит профилей.','Character profile limit reached.'),true)}
 const renderers={};
 for(const k of KEYS){
  const row=el('article','persona-creation-row'),icon=el('div','persona-creation-thumb'),desc=el('div'),label=el('strong','',t(...ACTIONS[k])),meta=el('small','persona-muted',k);
  desc.append(label,meta);const file=el('input');file.type='file';file.accept='image/png,image/jpeg,image/gif,image/webp,.png,.apng,.jpg,.jpeg,.gif,.webp';file.hidden=true;file.setAttribute('aria-label',t('Файл: ','File: ')+t(...ACTIONS[k]));
  const pick=btn(t('Выбрать','Choose'),()=>file.click());controls.push(pick);const remove=btn('×',()=>{if(state.saving)return;version++;if(designDraft){designDraft=null;for(const redraw of Object.values(renderers))redraw()}else{delete assets[k];draw()}update()});remove.setAttribute('aria-label',t('Убрать ','Remove ')+t(...ACTIONS[k]));controls.push(remove);
  function draw(){icon.replaceChildren();if(designDraft){const art=StudioPersonaGenerator.art(designDraft,k);if(art)icon.append(art);meta.textContent=k+' · '+designDraft.motions[k].kind+' · '+designDraft.motions[k].ms+' ms'}else if(assets[k]){const img=el('img');img.alt='';img.src='data:'+assets[k].mime+';base64,'+assets[k].data;icon.append(img);meta.textContent=k+' · '+assets[k].width+'×'+assets[k].height+' · '+Math.ceil(assets[k].bytes/1024)+' KB'}else meta.textContent=k;pick.hidden=!!designDraft;remove.hidden=!!designDraft||!assets[k]}
  renderers[k]=draw;file.addEventListener('change',async()=>{const f=file.files?.[0];file.value='';if(!f||state.saving)return;const serial=++version;pending++;update();try{const item=await readImage(f);if(serial===version&&dialog.isConnected){if(designDraft){designDraft=null;for(const redraw of Object.values(renderers))redraw()}assets[k]=item;report(t('Файл готов.','Image ready.'));draw()}}catch(e){if(serial===version)report(k+': '+e.message,true)}finally{pending--;update()}});
  row.append(icon,desc,file,pick,remove);rows.append(row);draw()
 }
 const packButton=btn(t('Загрузить один JSON-пакет','Import one JSON package'),()=>pack.click(),'persona-button');controls.push(packButton);
 pack.addEventListener('change',async()=>{const f=pack.files?.[0];pack.value='';if(!f||state.saving)return;const serial=++version;pending++;update();try{if(!f.size||f.size>MAX_PACKAGE)throw err('Пакет больше 17 МиБ.','Package exceeds 17 MiB.');let json;try{json=JSON.parse(await f.text())}catch{throw err('Не удалось прочитать JSON.','Unable to parse JSON.')};const ready=json?.format===DESIGN_FORMAT?validateDesignPackage(json):await validatePackage(json);if(serial!==version||!dialog.isConnected)return;designDraft=ready.design||null;assets=ready.assets||{};name.value=ready.name;size.value=String(ready.size);for(const draw of Object.values(renderers))draw();report(t('Пакет подготовлен. Проверьте реакции перед сохранением.','Package prepared. Review the reactions before saving.'))}catch(e){if(serial===version)report(e.message,true)}finally{pending--;update()}});
 name.addEventListener('input',update);size.addEventListener('input',update);
 const saveRow=el('div','persona-creation-panel-head');saveRow.append(status,importButton);
 panel.append(el('h3','',t('Готовый персонаж','Ready-made character')),packButton,pack,el('p','persona-muted',t('Загрузите файл дизайна или пакет изображений. Как запасной вариант, выберите по одному изображению на состояние. Предпросмотр локальный; сервер повторно проверяет формат.','Import a design or image package. As a fallback, choose one image per state. Preview is local and the server repeats format validation.')),inputs,resetDesign,rows,saveRow);
 external.append(promptCard,panel);studio.append(el('p','persona-creation-local-note',t('Текстовая модель Studio создаёт оригинальную сетку 16×16, палитру и параметры шести реакций. Это не генерация видео; запуск модели происходит только по вашей кнопке.','Studio’s text model creates an original 16×16 pixel design, palette and motion parameters for six reactions. This is not video generation; the model starts only when you choose Generate.')));
 const body=el('div','persona-creation-body');body.append(summary,tabs,external,studio,info);modal.append(header,body);dialog.append(modal);document.body.append(dialog);
 dialog.addEventListener('cancel',e=>{if(state.saving)e.preventDefault()});
 dialog.addEventListener('close',()=>{const own=current===state;if(own)current=null;window.StudioModalMotion.remove(dialog);if(own)onClose?.()},{once:true});
 switchMode('external');update();dialog.showModal();cross.focus({preventScroll:true});body.scrollTop=0;return dialog
}
globalThis.StudioPersonaCreation={open,close,technicalPrompt,validatePackage,validateDesignPackage};
})();