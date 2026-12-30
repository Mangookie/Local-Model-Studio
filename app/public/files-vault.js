(function(){
'use strict';
const AUTO='auto', ALL='__all__', NONE=''; 
function partIcon(name){
 const paths={folder:'M3 7a2 2 0 0 1 2-2h4l2 2h8a2 2 0 0 1 2 2v9a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z',files:'M9 3h7l4 4v13a1 1 0 0 1-1 1H9a1 1 0 0 1-1-1V4a1 1 0 0 1 1-1zM16 3v5h5M5 6H4a1 1 0 0 0-1 1v12a2 2 0 0 0 2 2',doc:'M6 3h8l4 4v13a1 1 0 0 1-1 1H7a1 1 0 0 1-1-1V4a1 1 0 0 1 1-1zM14 3v5h5M9 12h6M9 16h6',file:'M6 3h8l4 4v13a1 1 0 0 1-1 1H7a1 1 0 0 1-1-1V4a1 1 0 0 1 1-1zM14 3v5h5',code:'M8 6 2 12l6 6M16 6l6 6-6 6M14 5l-4 14',data:'M5 4c-2 0-2 2-2 4v1c0 2-1 3-2 3 1 0 2 1 2 3v1c0 2 0 4 2 4M19 4c2 0 2 2 2 4v1c0 2 1 3 2 3-1 0-2 1-2 3v1c0 2 0 4-2 4M9 12h6',image:'M3 5h18v14H3zM4 17l5-5 4 4 3-3 5 5M15 8h.1',video:'M3 5h13v14H3zM16 9l5-3v12l-5-3',audio:'M9 18V5l12-3v13M9 18a3 3 0 1 1-3-3h3M21 15a3 3 0 1 1-3-3h3',archive:'M3 4h18v4H3zM5 8v12h14V8M10 12h4',upload:'M12 16V4M7 9l5-5 5 5M4 17v3h16v-3',download:'M12 4v12M7 11l5 5 5-5M4 17v3h16v-3',refresh:'M20 7v5h-5M4 17v-5h5M5.5 9a7 7 0 0 1 12-3L20 9M4 15l2.5 3a7 7 0 0 0 12-3',list:'M8 5h13M8 12h13M8 19h13M3 5h.1M3 12h.1M3 19h.1',grid:'M3 3h7v7H3zM14 3h7v7h-7zM3 14h7v7H3zM14 14h7v7h-7z',up:'M12 20V4m-6 6 6-6 6 6',down:'M12 4v16m-6-6 6 6 6-6',plus:'M12 5v14M5 12h14',close:'M6 6l12 12M18 6 6 18',search:'M10 3a7 7 0 1 0 0 14 7 7 0 0 0 0-14zM15 15l6 6',spark:'M12 3l2.3 6.7L21 12l-6.7 2.3L12 21l-2.3-6.7L3 12l6.7-2.3z',shield:'M12 3l8 3v6c0 5-3.5 8-8 9-4.5-1-8-4-8-9V6zM9 12l2 2 4-4',check:'M5 12l4 4 10-10',hook:'M12 3v11a4 4 0 1 1-4-4M8 6l4-3 4 3',book:'M12 6c-3-3-6-3-9-2v15c3-1 6-1 9 2 3-3 6-3 9-2V4c-3-1-6-1-9 2zM12 6v15',globe:'M12 2a10 10 0 1 0 0 20 10 10 0 0 0 0-20zM2 12h20M12 2a16 16 0 0 1 0 20M12 2a16 16 0 0 0 0 20',external:'M13 3h8v8M21 3l-9 9M10 5H5a2 2 0 0 0-2 2v12a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-5',chevron:'m9 6 6 6-6 6',copy:'M8 8h12v13H8zM16 8V3H3v13h5',chat:'M4 4h16v12H9l-5 5zM8 8h8M8 12h5',arrow:'M3 12h17m-6-6 6 6-6 6'};
 const ns='http://www.w3.org/2000/svg',svg=document.createElementNS(ns,'svg'),p=document.createElementNS(ns,'path');svg.setAttribute('viewBox','0 0 24 24');svg.setAttribute('width','24');svg.setAttribute('height','24');svg.setAttribute('aria-hidden','true');svg.setAttribute('focusable','false');svg.setAttribute('class','ui-part-icon');p.setAttribute('d',paths[name]||paths.file);p.setAttribute('fill','none');p.setAttribute('stroke','currentColor');p.setAttribute('stroke-width','1.65');p.setAttribute('stroke-linecap','round');p.setAttribute('stroke-linejoin','round');svg.append(p);return svg
}
function iconLabel(node,name,text){node.replaceChildren(partIcon(name));if(text)node.append(document.createTextNode(text));node.classList.add('ui-part-label');return node}
function iconBadge(node,name){node.append(partIcon(name));return node}
const fstate={category:ALL,type:'all',search:'',sort:'date',ascending:false,view:'list',uploadCategory:AUTO};
function el(tag,text,cls){const n=document.createElement(tag);if(text!=null)n.textContent=String(text);if(cls)n.className=cls;return n}
function btn(text,fn,cls='fv-button'){const b=el('button',text,cls);b.type='button';b.addEventListener('click',fn);return b}
function input(type,ph){const n=el('input');n.type=type;if(ph)n.placeholder=ph;return n}
function opt(text,value){const n=el('option',text);n.value=value;return n}
function bytes(n){n=Number(n)||0;return n<1024?n+' Б':n<1048576?(n/1024).toFixed(1)+' КБ':n<1073741824?(n/1048576).toFixed(1)+' МБ':(n/1073741824).toFixed(1)+' ГБ'}
function date(v){const d=new Date(v);return Number.isNaN(d.getTime())?'—':d.toLocaleString('ru-RU',{dateStyle:'short',timeStyle:'short'})}
function err(e){return String(e?.message||'Не удалось выполнить запрос').slice(0,240)}
function status(n,t,bad=false){n.textContent=t;n.classList.toggle('fv-error',bad)}
function toast(o,t,bad=false){if(typeof o.toast==='function')o.toast(t,bad)}
const q=(p,params)=>p+'?'+new URLSearchParams(params).toString();
function ext(name){return String(name).split('.').pop().toLowerCase()}
function fileType(f){
 const e=ext(f.name),t=String(f.type||'').toLowerCase();
 if(/image|изображ|фото/.test(t)||['jpg','jpeg','png','gif','webp','bmp','tif','tiff','svg','heic','avif'].includes(e))return 'image';
 if(/video|видео/.test(t)||['mp4','mkv','mov','avi','webm','m4v','mpeg','mpg'].includes(e))return 'video';
 if(/audio|аудио|музык/.test(t)||['mp3','wav','ogg','m4a','flac','aac'].includes(e))return 'audio';
 if(/archive|архив|zip/.test(t)||['zip','rar','7z','tar','gz','bz2','xz'].includes(e))return 'archive';
 if(/code|source|код/.test(t)||['cs','js','ts','py','java','cpp','c','h','json','yaml','yml','html','css','sql','xml','ps1','sh'].includes(e))return 'code';
 if(/text|document|документ|офис|pdf/.test(t)||['doc','docx','xls','xlsx','ppt','pptx','pdf','md','txt','csv','rtf','odt','ods','odp','epub'].includes(e))return 'doc';
 return 'other'
}
const TITLES={all:'Все типы',image:'Изображения',video:'Видео',audio:'Аудио',archive:'Архивы',code:'Код',doc:'Документы',other:'Другие'};
const ICONS={image:'image',video:'video',audio:'audio',archive:'archive',code:'code',doc:'doc',other:'file'};
function transferGraphic(direction,mode='full'){
 const box=el('div',null,'fv-transfer fv-transfer-'+mode),track=el('div',null,'fv-transfer-track'),start=el('span',null,'fv-transfer-end fv-transfer-from'),end=el('span',null,'fv-transfer-end fv-transfer-to'),lane=el('span',null,'fv-transfer-lane'),ribbon=el('i',null,'fv-transfer-ribbon'),flight=el('i',null,'fv-transfer-flight'),caption=el('span',null,'fv-transfer-caption');
 box.dataset.direction=direction;track.setAttribute('aria-hidden','true');caption.setAttribute('aria-live','polite');
 start.append(partIcon(direction==='upload'?'file':'folder'));end.append(partIcon(direction==='upload'?'folder':'download'));flight.append(partIcon('file'));lane.append(ribbon,flight);track.append(start,lane,end);box.append(track,caption);
 return{box,set(state,label){box.dataset.state=state;caption.textContent=label}};
}
function render(host,o){
 if(!host||typeof o.api!=='function'||typeof o.raw!=='function')throw Error('Не настроено подключение к библиотеке');
 const root=el('section',null,'fv-vault');host.append(root);
 const hero=el('header',null,'fv-hero'),intro=el('div'),mark=el('div',null,'fv-hero-mark');mark.setAttribute('aria-hidden','true');iconBadge(mark,'files');
 intro.append(el('div',(globalThis.StudioI18n?.t('ЛИЧНАЯ БИБЛИОТЕКА / ВАШ ПК')??'ЛИЧНАЯ БИБЛИОТЕКА / ВАШ ПК'),'fv-kicker'),el('h2',(globalThis.StudioI18n?.t('Общие файлы')??'Общие файлы')),el('p',(globalThis.StudioI18n?.t('Переносите файлы между телефоном, ноутбуком и ПК. Всё остаётся в отдельной папке вашей локальной студии.')??'Переносите файлы между телефоном, ноутбуком и ПК. Всё остаётся в отдельной папке вашей локальной студии.')));
 hero.append(intro,mark);root.append(hero);
 const summary=el('div',null,'fv-summary'),num=el('strong','—'),size=el('strong','—'),cats=el('strong','—');
 for(const [n,t] of [[num,'файлов'],[size,'занято'],[cats,'категорий']]){const card=el('div',null,'fv-stat');card.append(n,el('span',t));summary.append(card)}
 root.append(summary);
 const upload=el('section',null,'fv-panel fv-upload'),uphead=el('div',null,'fv-section-head');uphead.append(el('strong',(globalThis.StudioI18n?.t('Добавить файлы')??'Добавить файлы')),el('span',(globalThis.StudioI18n?.t('СОХРАНЕНИЕ НА ПК')??'СОХРАНЕНИЕ НА ПК'),'fv-micro'));upload.append(uphead);
 const row=el('div',null,'fv-name-row'),categorySelect=el('select');categorySelect.setAttribute('aria-label',(globalThis.StudioI18n?.t('Категория загрузки')??'Категория загрузки'));const lbl=el('label',(globalThis.StudioI18n?.t('Куда сохранять')??'Куда сохранять'),'fv-label');lbl.append(categorySelect);
 const picker=input('file');picker.multiple=true;picker.className='fv-hidden';
 const choose=iconLabel(btn('',()=>picker.click(),'fv-primary'),'upload',(globalThis.StudioI18n?.t('Выбрать файлы')??'Выбрать файлы'));row.append(lbl,choose,picker);upload.append(row);
 const drop=el('div',null,'fv-drop');drop.append(iconBadge(el('span',null,'fv-drop-icon'),'upload'),el('strong',(globalThis.StudioI18n?.t('Перетащите файлы сюда')??'Перетащите файлы сюда')),el('span',(globalThis.StudioI18n?.t('Или нажмите «Выбрать файлы» · одинаковые имена не перезаписываются')??'Или нажмите «Выбрать файлы» · одинаковые имена не перезаписываются'),'fv-muted'));upload.append(drop);
 drop.tabIndex=0;drop.append(el('span',(globalThis.StudioI18n?.t('На телефоне — выберите фото или видео; на ПК можно вставить Ctrl+V')??'На телефоне — выберите фото или видео; на ПК можно вставить Ctrl+V'),'fv-muted'));root.addEventListener('paste',e=>{const files=window.transferFiles?window.transferFiles(e.clipboardData):Array.from(e.clipboardData?.files||[]);if(!files.length)return;e.preventDefault();e.stopPropagation();if(!uploading)void sendFiles(files)});
 const upstatus=el('div',null,'fv-upload-status');upstatus.setAttribute('aria-live','polite');upload.append(upstatus);root.append(upload);
 const main=el('section',null,'fv-panel'),head=el('div',null,'fv-section-head');head.append(el('strong',(globalThis.StudioI18n?.t('Библиотека')??'Библиотека')),el('span',(globalThis.StudioI18n?.t('ФАЙЛЫ ВАШЕГО ПК')??'ФАЙЛЫ ВАШЕГО ПК'),'fv-micro'));main.append(head);
 const catbar=el('div',null,'fv-category-bar'),catrow=el('div',null,'fv-category-row'),catinput=input('text',(globalThis.StudioI18n?.t('Название новой категории')??'Название новой категории')),create=iconLabel(el('button',null,'fv-button'),'plus',(globalThis.StudioI18n?.t('Категория')??'Категория'));create.type='submit';catinput.required=true;catinput.maxLength=80;catinput.setAttribute('aria-label',(globalThis.StudioI18n?.t('Название категории')??'Название категории'));const catForm=el('form',null,'fv-cat-form');catForm.append(catinput,create);catrow.append(catbar,catForm);main.append(catrow);
 const controls=el('div',null,'fv-controls'),search=input('search',(globalThis.StudioI18n?.t('Найти по имени…')??'Найти по имени…'));search.className='fv-search';search.setAttribute('aria-label',(globalThis.StudioI18n?.t('Поиск файлов')??'Поиск файлов'));search.value=fstate.search;
 const sort=el('select');sort.setAttribute('aria-label',(globalThis.StudioI18n?.t('Сортировка')??'Сортировка'));for(const [v,t] of [['date','По дате'],['name','По имени'],['size','По размеру'],['type','По типу']])sort.append(opt(t,v));sort.value=fstate.sort;
 const dir=iconLabel(btn('',()=>{fstate.ascending=!fstate.ascending;iconLabel(dir,fstate.ascending?'up':'down');dir.title=fstate.ascending?'По возрастанию':'По убыванию';dir.setAttribute('aria-label',dir.title);draw()},'fv-icon'),fstate.ascending?'up':'down');dir.title=fstate.ascending?'По возрастанию':'По убыванию';dir.setAttribute('aria-label',dir.title);
 const layout=iconLabel(btn('',()=>{fstate.view=fstate.view==='list'?'grid':'list';iconLabel(layout,fstate.view==='list'?'grid':'list');layout.title=fstate.view==='list'?'Сетка':'Список';layout.setAttribute('aria-label',layout.title);draw()},'fv-icon'),fstate.view==='list'?'grid':'list');layout.title=fstate.view==='list'?'Сетка':'Список';layout.setAttribute('aria-label',layout.title);
 const refresh=iconLabel(btn('',()=>void load(),'fv-icon'),'refresh');refresh.setAttribute('aria-label',(globalThis.StudioI18n?.t('Обновить')??'Обновить'));refresh.title=(globalThis.StudioI18n?.t('Обновить')??'Обновить');
 controls.append(search,sort,dir,layout,refresh);main.append(controls);
 const types=el('div',null,'fv-types'),listStatus=el('div',(globalThis.StudioI18n?.t('Загрузка библиотеки…')??'Загрузка библиотеки…'),'fv-status'),list=el('div',null,'fv-list');listStatus.setAttribute('role','status');main.append(types,listStatus,list);root.append(main);
 root.append(el('p','Доступ ограничен общей папкой студии. Файлы не отправляются моделям автоматически и не запускаются.','fv-privacy'));
 let files=[],categories=[],loadSeq=0,busy=false,uploading=false,stop=false;const downloads=new Map(),downloadViews=new Map();
 const alive=()=>root.isConnected;
 function drawCategories(){
  catbar.replaceChildren();let all=[{name:ALL,label:'Все файлы',count:files.length},{name:NONE,label:'Без категории',count:files.filter(f=>!f.category).length},...categories.filter(c=>c.name&&c.name!==ALL).map(c=>({...c,label:c.name}))];
  for(const c of all){const b=btn('',()=>{fstate.category=c.name;drawCategories();draw()},'fv-chip');b.setAttribute('aria-pressed',String(fstate.category===c.name));b.append(el('span',c.label),el('small',Number(c.count)||0));catbar.append(b)}
  if(![AUTO,NONE,...categories.map(x=>x.name)].includes(fstate.uploadCategory))fstate.uploadCategory=AUTO;
  categorySelect.replaceChildren(opt((globalThis.StudioI18n?.t('Определить автоматически')??'Определить автоматически'),AUTO),opt((globalThis.StudioI18n?.t('Без категории')??'Без категории'),NONE));for(const c of categories)if(c.name&&c.name!==AUTO)categorySelect.append(opt(c.name,c.name));categorySelect.value=fstate.uploadCategory;
 }
 function drawTypes(){types.replaceChildren();for(const t of Object.keys(TITLES)){const n=t==='all'?files.length:files.filter(f=>fileType(f)===t).length;if(t!=='all'&&!n&&fstate.type!==t)continue;const b=btn(TITLES[t]+(t==='all'?'':' · '+n),()=>{fstate.type=t;drawTypes();draw()},'fv-type');b.setAttribute('aria-pressed',String(fstate.type===t));types.append(b)}}
 function downloadKey(f){return JSON.stringify([f.category||'',f.name])}
 function paintDownload(id){
  const view=downloadViews.get(id),op=downloads.get(id);if(!view)return;
  const {button,meta,name}=view;
  if(!op){iconLabel(button,'download',(globalThis.StudioI18n?.t('Скачать')??'Скачать'));button.setAttribute('aria-label','Скачать '+name);button.classList.remove('fv-download-cancel');return}
  if(!view.graph){view.graph=transferGraphic('download','mini');meta.append(view.graph.box)}
  view.graph.set(op.state,op.label);
  const active=op.state==='pending'||op.state==='stopping';
  iconLabel(button,active?'close':'download',active?(globalThis.StudioI18n?.t('Отменить')??'Отменить'):(globalThis.StudioI18n?.t('Скачать')??'Скачать'));
  button.setAttribute('aria-label',(active?'Отменить получение ':'Скачать ')+name);
  button.classList.toggle('fv-download-cancel',active);button.disabled=op.state==='stopping';
 }
 async function download(f){
  const id=downloadKey(f),running=downloads.get(id);
  if(running?.state==='pending'){running.state='stopping';running.label='Отменяем получение…';running.controller.abort();paintDownload(id);return}
  if(running?.state==='stopping')return;
  const op={state:'pending',label:'Получаем с ПК…',controller:new AbortController()};downloads.set(id,op);paintDownload(id);
  try{
   const r=await o.raw(q('/file-library/download',{category:f.category||'',name:f.name}),{signal:op.controller.signal});
   if(!r.ok){let m='Ошибка '+r.status;try{m=(await r.json()).error||m}catch{}throw Error(m)}
   const blob=await r.blob();if(op.controller.signal.aborted)throw new DOMException('Отменено','AbortError');
   const url=URL.createObjectURL(blob),a=el('a');a.href=url;a.download=f.name;document.body.append(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(url),10000);
   op.state='done';op.label='Передан браузеру';if(alive())toast(o,'Файл передан браузеру для скачивания');
  }catch(e){if(op.controller.signal.aborted||e?.name==='AbortError'){op.state='stopped';op.label='Получение отменено';if(alive())toast(o,'Получение файла отменено')}else{op.state='error';op.label='Не удалось получить';if(alive())toast(o,err(e),true)}}
  finally{op.controller=null;if(alive())paintDownload(id)}
 }

 function draw(){
  const term=fstate.search.trim().toLowerCase(),visible=files.filter(f=>(fstate.category===ALL||f.category===fstate.category)&&(fstate.type==='all'||fileType(f)===fstate.type)&&(!term||String(f.name).toLowerCase().includes(term)||String(f.category||'').toLowerCase().includes(term)));
  const compare=(a,b)=>{let c=0;if(fstate.sort==='size')c=(Number(a.size)||0)-(Number(b.size)||0);else if(fstate.sort==='date')c=(new Date(a.modified).getTime()||0)-(new Date(b.modified).getTime()||0);else if(fstate.sort==='type')c=TITLES[fileType(a)].localeCompare(TITLES[fileType(b)],'ru');else c=String(a.name).localeCompare(String(b.name),'ru',{numeric:true});return (c||String(a.name).localeCompare(String(b.name),'ru'))*(fstate.ascending?1:-1)};
  visible.sort(compare);list.className='fv-list'+(fstate.view==='grid'?' fv-grid':'');list.replaceChildren();downloadViews.clear();if(!busy)status(listStatus,'Показано '+visible.length+' из '+files.length+' файлов');
  if(!visible.length){list.append(el('div',files.length?'Нет файлов по выбранным фильтрам.':'Добавьте первый файл, чтобы начать обмен между устройствами.','fv-empty'));return}
  if(fstate.view==='list'){const header=el('div',null,'fv-list-header');header.append(el('span',(globalThis.StudioI18n?.t('НАЗВАНИЕ')??'НАЗВАНИЕ')),el('span',(globalThis.StudioI18n?.t('КАТЕГОРИЯ')??'КАТЕГОРИЯ')),el('span',(globalThis.StudioI18n?.t('РАЗМЕР / ДАТА')??'РАЗМЕР / ДАТА')),el('span',''));list.append(header)}
  for(const f of visible){
   const t=fileType(f),card=el('article',null,'fv-file'),name=el('div',null,'fv-file-name'),text=el('div',null,'fv-file-text');text.append(el('strong',f.name),el('span',TITLES[t]+' • '+ext(f.name).toUpperCase(),'fv-muted'));name.append(iconBadge(el('span',null,'fv-file-icon fv-type-'+t),ICONS[t]),text);
   const cat=el('span',f.category||'Без категории','fv-file-cat'),meta=el('div',null,'fv-file-meta');meta.append(el('strong',bytes(f.size)),el('span',date(f.modified),'fv-muted'));
   const down=iconLabel(btn('',()=>void download(f),'fv-button fv-download'),'download',(globalThis.StudioI18n?.t('Скачать')??'Скачать'));down.setAttribute('aria-label','Скачать '+f.name);card.append(name,cat,meta,down);list.append(card);const id=downloadKey(f);downloadViews.set(id,{button:down,meta,name:f.name,graph:null});paintDownload(id)
  }
 }
 function update(){num.textContent=String(files.length);size.textContent=bytes(files.reduce((s,f)=>s+(Number(f.size)||0),0));cats.textContent=String(categories.filter(c=>c.name).length);drawCategories();drawTypes();draw()}
 async function load(){
  const seq=++loadSeq;busy=true;refresh.disabled=true;status(listStatus,(globalThis.StudioI18n?.t('Обновляем список файлов…')??'Обновляем список файлов…'));
  try{const r=await o.api('/file-library');if(!alive()||seq!==loadSeq)return;files=Array.isArray(r.files)?r.files.map(f=>({...f,category:f.category||''})):[];categories=Array.isArray(r.categories)?r.categories:[];if(fstate.category!==ALL&&fstate.category!==NONE&&!categories.some(c=>c.name===fstate.category))fstate.category=ALL;busy=false;update()}
  catch(e){if(alive()&&seq===loadSeq)status(listStatus,err(e),true)}
  finally{if(alive()&&seq===loadSeq){busy=false;refresh.disabled=uploading}}
 }
 catForm.addEventListener('submit',async e=>{e.preventDefault();const name=catinput.value.trim();if(!name||uploading)return;create.disabled=true;try{const r=await o.api('/file-library/category',{method:'POST',body:JSON.stringify({name})});if(!alive())return;catinput.value='';fstate.uploadCategory=r.name||name;await load();toast(o,(globalThis.StudioI18n?.t('Категория создана')??'Категория создана'))}catch(e){if(alive())toast(o,err(e),true)}finally{if(alive())create.disabled=uploading}});
 categorySelect.addEventListener('change',()=>{fstate.uploadCategory=categorySelect.value});
 search.addEventListener('input',()=>{fstate.search=search.value;draw()});sort.addEventListener('change',()=>{fstate.sort=sort.value;draw()});
 for(const event of ['dragenter','dragover'])drop.addEventListener(event,e=>{e.preventDefault();if(!uploading)drop.classList.add('fv-dragging')});
 for(const event of ['dragleave','drop'])drop.addEventListener(event,e=>{e.preventDefault();drop.classList.remove('fv-dragging')});
 drop.addEventListener('drop',e=>{if(!uploading)void sendFiles(Array.from(e.dataTransfer?.files||[]))});
 picker.addEventListener('change',()=>{const v=Array.from(picker.files||[]);picker.value='';void sendFiles(v)});
 async function sendFiles(items){
  if(!items.length||uploading)return;uploading=true;stop=false;const cat=categorySelect.value;
  for(const b of [choose,categorySelect,create,refresh])b.disabled=true;drop.setAttribute('aria-disabled','true');
  const panel=el('div',null,'fv-upload-progress'),header=el('div',null,'fv-progress-head'),text=el('strong',(globalThis.StudioI18n?.t('Подготовка загрузки…')??'Подготовка загрузки…')),visual=transferGraphic('upload'),cancel=btn((globalThis.StudioI18n?.t('Остановить')??'Остановить'),()=>{stop=true;cancel.disabled=true;cancel.textContent=(globalThis.StudioI18n?.t('После текущего')??'После текущего');visual.set('stopping','Завершаем текущую передачу…')},'fv-button fv-small'),progress=el('progress');
  progress.max=Math.max(items.length,1);progress.value=0;progress.setAttribute('aria-label','Обработано файлов из общего числа');visual.set('pending','Телефон или ноутбук → ваш ПК');header.append(text,cancel);panel.append(header,visual.box,progress);upstatus.replaceChildren(panel);
  const skipped=[];let ok=0,done=0;
  for(const f of items){
   if(stop||!alive()){skipped.push({name:f.name,error:'Загрузка остановлена'});continue}
   status(text,'Загрузка '+(done+1)+' / '+items.length+' · '+f.name);visual.set(stop?'stopping':'pending','Передаём файл на ПК…');
   if(f.size>100*1024*1024){skipped.push({name:f.name,error:'Размер больше 100 МиБ'});done++;progress.value=done;continue}
   try{const r=await o.raw(q('/file-library/upload',{category:cat,name:f.name}),{method:'POST',headers:{'Content-Type':'application/octet-stream'},body:f});if(!r.ok){let m='Ошибка '+r.status;try{m=(await r.json()).error||m}catch{}throw Error(m)}await r.json();ok++}
   catch(e){skipped.push({name:f.name,error:err(e)})}done++;progress.value=done
  }
  uploading=false;if(!alive())return;for(const b of [choose,categorySelect,create,refresh])b.disabled=false;drop.removeAttribute('aria-disabled');
  const result=el('div',null,'fv-upload-result'),state=stop?'stopped':skipped.length?(ok?'mixed':'error'):'done';visual.set(state,state==='stopped'?'Остановлено после текущего файла':state==='mixed'?'Часть файлов сохранена':state==='error'?'Файлы не сохранены':'Все файлы сохранены на ПК');result.append(el('strong',stop?'Загрузка остановлена':'Загрузка завершена'),el('span','Сохранено: '+ok+' · Пропущено: '+skipped.length),visual.box);
  if(skipped.length){const more=el('details',null,'fv-skips'),ul=el('ul');more.append(el('summary',(globalThis.StudioI18n?.t('Причины пропуска')??'Причины пропуска')));for(const x of skipped.slice(0,40)){const li=el('li');li.append(el('strong',x.name),el('span',x.error));ul.append(li)}if(skipped.length>40)ul.append(el('li','Ещё '+(skipped.length-40)+' файлов'));more.append(ul);result.append(more)}
  upstatus.replaceChildren(result);await load();toast(o,ok?'Файлов сохранено на ПК: '+ok:'Новые файлы не сохранены',!ok)
 }
 drawCategories();drawTypes();void load()
}
window.LocalAIFileVault=Object.freeze({render,fileType});
})();

