(() => {
'use strict';
const SK='studio.online.v1', MAX=60000, sessions=new Map();
let modelData=null, ctx=null, mounted=null, pending=false, loadError='';
// Direct official web links require neither an API key nor automatic data transfer.
const webExtras=Object.freeze([
 {id:'qwen-web',name:'Qwen',mark:'QW',url:'https://chat.qwen.ai/chat',docs:'https://qwen.ai/qwenchat',tag:'Веб · базовый доступ',note:'Задачи, код, визуализация и работа с файлами в официальном чате.'},
 {id:'kimi-web',name:'Kimi',mark:'KI',url:'https://www.kimi.com/',docs:'https://www.kimi.com/en/help/new-user-guide/overview',tag:'Веб · аккаунт',note:'Рассуждения, длинные документы, поиск и код. Возможности зависят от аккаунта.'},
 {id:'deepseek-web',name:'DeepSeek',mark:'DS',url:'https://chat.deepseek.com/',docs:'https://www.deepseek.com/en/',tag:'Веб · базовый доступ',note:'Решение задач, программирование и рассуждения.'},
 {id:'perplexity-web',name:'Perplexity',mark:'PX',url:'https://www.perplexity.ai/',docs:'https://www.perplexity.ai/help-center/en/articles/11187416-which-perplexity-subscription-plan-is-right-for-you',tag:'Веб · поиск',note:'Поиск с источниками; расширенные режимы имеют отдельные лимиты.'}
]);
const quickWeb=Object.freeze([
 {id:'chatgpt',name:'ChatGPT',mark:'GPT',url:'https://chatgpt.com/'},
 {id:'codex',name:'Codex',mark:'CX',url:'https://chatgpt.com/codex'},
 {id:'claude',name:'Claude',mark:'CL',url:'https://claude.ai/'},
 {id:'gemini-web',name:'Gemini',mark:'GE',url:'https://gemini.google.com/'},
 ...webExtras,
 {id:'groq-web',name:'Groq',mark:'GR',url:'https://console.groq.com/playground'},
 {id:'openrouter-web',name:'OpenRouter',mark:'OR',url:'https://openrouter.ai/chat'}
]);
const defaults={provider:'openrouter',model:'openrouter/free',custom:[],prompt:'',history:[],brief:'',rules:'',target:'chatgpt',received:'',pending:false};
let s={...defaults};
try{const saved=JSON.parse(sessionStorage.getItem(SK)||'null');if(saved&&typeof saved==='object')s={...defaults,...saved};if(s.pending){loadError='Предыдущая отправка могла завершиться у провайдера. Автоповтора нет.';s.pending=false}}catch{}
const save=()=>{try{sessionStorage.setItem(SK,JSON.stringify({...s,history:s.history.slice(-12).map(x=>({...x,prompt:x.prompt.slice(0,60000),answer:x.answer.slice(0,30000)}))}))}catch{}};
const el=(tag,cls='',text='')=>{const x=document.createElement(tag);if(cls)x.className=cls;if(text)x.textContent=text;return x};
const btn=(text,fn,cls='')=>{const x=el('button','oa-button '+cls,text);x.type='button';x.addEventListener('click',fn);return x};
const link=(text,url)=>{const a=el('a','oa-link',text);a.href=url;a.target='_blank';a.rel='noopener noreferrer';return a};
const label=(t,control)=>{const x=el('label','oa-field');x.append(el('span','oa-label',t),control);return x};
const input=(type='text',ph='')=>{const x=el('input','oa-input');x.type=type;x.placeholder=ph;return x};
const box=(title,desc='')=>{const x=el('section','oa-card');x.append(el('h3','oa-title',title));if(desc)x.append(el('p','oa-muted',desc));return x};
const field=(v,ph,onInput)=>{const x=el('textarea','oa-input oa-textarea');x.value=v||'';x.placeholder=ph;x.maxLength=MAX;x.addEventListener('input',()=>{onInput(x.value);save()});return x};
const select=()=>el('select','oa-input');
const option=(v,t)=>{const x=el('option','',t);x.value=v;return x};
const post=(path,data)=>ctx.api(path,{method:'POST',body:JSON.stringify(data)});
const status=(n,t,bad=false)=>{n.textContent=t;n.classList.toggle('oa-error',bad)};
const copy=async t=>{try{await navigator.clipboard.writeText(t);ctx.toast?.('Скопировано')}catch{ctx.toast?.('Буфер обмена недоступен. Выделите текст вручную.',true)}};
const ask=(a,b)=>ctx.confirmAction?ctx.confirmAction(a,b):Promise.resolve(window.confirm(b));
const valid=id=>/^[A-Za-z0-9][A-Za-z0-9._/-]{0,150}(?::free)?$/.test(id)&&!id.includes('..')&&!id.includes('//')&&!id.endsWith('/');
const free=id=>id==='openrouter/free'||id.endsWith(':free');
const modelsFor=p=>[...(modelData?.models||[]),...s.custom].filter(x=>x.provider===p).filter((x,i,a)=>a.findIndex(y=>y.id===x.id)===i);
const human=n=>Number.isFinite(n)?Number(n).toLocaleString('ru-RU'):'—';
function heading(title,desc,other,route){const h=el('div','oa-hero');const a=el('div');a.append(el('span','oa-kicker','LOCAL AI STUDIO / CONNECT'),el('h2','oa-heading',title),el('p','oa-muted',desc));h.append(a,btn(other,()=>ctx.go(route)));return h}
function drawOnline(root){
 root.replaceChildren(heading('Онлайн AI','Облачные модели, отдельно от локального вычислительного контура. Передача текста только после подтверждения.','ChatGPT / Codex','handoff'));
 const web=box('Открыть веб-чат','Без ключа API Studio: открывается официальный сервис. Вход, доступные модели и лимиты определяет сам сервис; ваши материалы не отправляются.');
 const quick=el('div','oa-web-grid');for(const a of quickWeb){const l=link(a.name,a.url);l.classList.add('oa-web-tile');l.prepend(el('span','oa-mark',a.mark));l.append(el('span','oa-web-arrow','↗'));quick.append(l)}web.append(quick);root.append(web);
 const grid=el('div','oa-grid'), catalog=box('Подключение API','Выберите провайдера и модель. Ключ API не сохраняется в браузере или на диске Studio.'), chat=box('Запрос','Можно вставить текст, выбрать небольшой текстовый файл или перенести выбранные материалы из раздела обмена.');
 root.append(grid);grid.append(catalog,chat);
 const p=select(),m=select(), pNote=el('p','oa-muted'),links=el('div','oa-row'), st=el('p','oa-status'), custom=input('text','provider/model-id'), key=input('password','API-ключ'), add=btn('Добавить модель',()=>{const id=custom.value.trim();if(!valid(id)||(s.provider==='openrouter'&&!free(id))||(s.provider==='gemini'&&!/^gemini-[A-Za-z0-9._-]+$/.test(id))){status(st,'Неверный ID или модель не входит в бесплатный маршрут.',true);return}if(!modelsFor(s.provider).some(x=>x.id===id)){if(s.custom.length>=40){status(st,'Достигнут лимит добавленных моделей.',true);return}s.custom.push({provider:s.provider,id,name:id,free:s.provider==='openrouter',context:null})}s.model=id;custom.value='';fillModels();save();status(st,'Модель добавлена. Доступность проверится при отправке.')});
 key.autocomplete='off';key.spellcheck=false;key.setAttribute('aria-label','API-ключ провайдера');
 const connect=btn('Подключить ключ',async()=>{let secret=key.value;key.value='';if(!secret.trim()){status(st,'Введите ключ API.',true);return}const provider=s.provider;connect.disabled=true;try{const old=sessions.get(provider);if(old)await post('/online/disconnect',{session:old.session}).catch(()=>{});sessions.delete(provider);const r=await post('/online/session',{provider,key:secret});sessions.set(provider,r);status(st,'Ключ принят в память ПК. Действует до 2 часов.');update()}catch(e){status(st,e.message,true)}finally{secret='';connect.disabled=false;update()}},'oa-primary');
 const disconnect=btn('Отключить',async()=>{const selected=s.provider,old=sessions.get(selected);sessions.delete(selected);if(old)await post('/online/disconnect',{session:old.session}).catch(()=>{});status(st,'Ключ отключён.');update()});
 const refresh=btn('Обновить список бесплатных',async()=>{refresh.disabled=true;try{modelData=await post('/online/catalog/refresh',{});fillProviders();status(st,'Список обновлён по официальному каталогу OpenRouter.')}catch(e){status(st,e.message,true)}finally{refresh.disabled=false}});
 const keyrow=el('div','oa-row');keyrow.append(connect,disconnect);
 const customrow=el('div','oa-row');customrow.append(custom,add);
 catalog.append(label('Провайдер',p),pNote,links,label('Модель',m),refresh,label('Свой ID модели',customrow),label('Ключ API',key),keyrow,st);
 const t=field(s.prompt,'Напишите вопрос для выбранной модели…',v=>s.prompt=v);t.rows=9;
 const hist=el('div','oa-history'), historyToggle=input('checkbox');historyToggle.checked=true;
 const billing=input('checkbox'), billrow=label('Понимаю: этот запрос может расходовать кредит моего аккаунта.',billing);billrow.classList.add('oa-check');
 const historyLabel=label('Включить последние сообщения этой же модели',historyToggle);historyLabel.classList.add('oa-check');
 const err=el('p','oa-status',loadError), info=el('p','oa-muted'), send=btn('Отправить запрос',sendRequest,'oa-primary');
 const file=input('file');file.multiple=true;file.accept='.txt,.md,.csv,.json,.xml,.js,.ts,.py,.cs,.html,.css,.log,.yaml,.yml,.tex';
 file.addEventListener('change',async()=>{try{let contents='';const files=[...file.files];if(files.length>4)throw Error('Не более 4 текстовых файлов.');for(const f of files){if(f.size>100000)throw Error('Текстовый файл слишком большой.');const data=new TextDecoder('utf-8',{fatal:true}).decode(await f.arrayBuffer());if(data.includes('\0'))throw Error('Выберите текстовый файл.');contents+='\n\n--- '+f.name+' ---\n'+data;}if(t.value.length+contents.length>MAX)throw Error('Итоговый текст слишком длинный.');t.value+=contents;s.prompt=t.value;save();status(err,'Файлы добавлены в поле. Они ещё не отправлены.')}catch(e){status(err,e.message,true)}finally{file.value=''}});
 const controls=el('div','oa-row');controls.append(send,btn('Очистить черновик',async()=>{if(await ask('Очистить черновик?','Удалить текст из поля ввода?')){s.prompt='';t.value='';save()}}));
 chat.append(label('Текст запроса',t),label('Прикрепить текст локально',file),historyLabel,billrow,controls,info,err);
 const bottom=box('История этой вкладки','Локальный черновик и последние ответы остаются при переходах. Ключи и идентификаторы сеанса не сохраняются.');
 bottom.append(hist,btn('Очистить историю',async()=>{if(!s.history.length)return;if(await ask('Очистить историю?','Удалить ответы онлайн AI из этой вкладки?')){s.history=[];save();drawHistory()}}));root.append(bottom);
 function drawHistory(){hist.replaceChildren();if(!s.history.length){hist.append(el('p','oa-muted','Здесь появятся ответы облачных моделей.'));return}for(const h of [...s.history].reverse()){const item=el('article','oa-response');const head=el('div','oa-response-head');head.append(el('strong','',h.model||h.provider),el('span','oa-muted',new Date(h.at).toLocaleString('ru-RU')));const prompt=el('details','oa-prompt');prompt.append(el('summary','','Ваш запрос'),el('pre','oa-text',h.prompt));const answer=el('pre','oa-text',h.answer), metadata=el('p','oa-muted',Math.round((h.elapsedMs||0)/1000)+' с · вход '+human(h.usage?.inputTokens)+' · выход '+human(h.usage?.outputTokens)+' токенов · стоимость '+(Number.isFinite(h.usage?.costUSD)?'$'+h.usage.costUSD:'не сообщена'));const row=el('div','oa-row');row.append(btn('Копировать',()=>copy(h.answer)),btn('Скачать текст',()=>ctx.downloadBlob(new Blob([h.answer],{type:'text/plain;charset=utf-8'}),'online-answer.txt')),btn('В проект',()=>{s.received=h.answer;save();ctx.go('handoff')}));item.append(head,prompt,answer,metadata,row);hist.append(item)}}
 function fillProviders(){p.replaceChildren();for(const x of modelData?.providers||[])p.append(option(x.id,x.name));if(![...p.options].some(x=>x.value===s.provider))s.provider=p.options[0]?.value||'openrouter';p.value=s.provider;fillModels()}
 function fillModels(){m.replaceChildren();for(const x of modelsFor(s.provider))m.append(option(x.id,x.name+' · '+x.id));if(![...m.options].some(x=>x.value===s.model))s.model=m.options[0]?.value||'';m.value=s.model;save();update()}
 function update(){const spec=modelData?.providers.find(x=>x.id===s.provider),session=sessions.get(s.provider);if(session&&session.expiresAt<=Date.now())sessions.delete(s.provider);pNote.textContent=spec?.note||'Загружаем официальный каталог…';links.replaceChildren();if(spec)links.append(link('Получить ключ',spec.keyUrl),link('Лимиты и цены',spec.docs));billrow.hidden=s.provider==='openrouter';key.placeholder=sessions.has(s.provider)?'Ключ подключён; можно заменить':'API-ключ';disconnect.disabled=!sessions.has(s.provider);send.disabled=pending||!sessions.has(s.provider)||!s.model;p.disabled=pending;m.disabled=pending;info.textContent=pending?'Выполняется запрос. Можно перейти в другой раздел.':sessions.has(s.provider)?'Ключ подключён. Отправка только после подтверждения.':'Сначала подключите собственный ключ API.'}
 p.addEventListener('change',()=>{s.provider=p.value;s.model='';billing.checked=false;key.value='';fillModels()});m.addEventListener('change',()=>{s.model=m.value;billing.checked=false;save();update()});
 async function sendRequest(){if(pending)return;const prompt=t.value.trim(),provider=s.provider,model=s.model,session=sessions.get(provider);if(!session||!prompt){status(err,'Введите запрос и подключите ключ.',true);return}const cost=provider!=='openrouter';if(cost&&!billing.checked){status(err,'Подтвердите возможное расходование кредита.',true);return}let messages=[{role:'user',content:prompt}];if(historyToggle.checked){let count=prompt.length;const previous=s.history.filter(x=>x.provider===provider&&x.model===model).slice(-3);for(const h of previous.reverse()){if(count+h.prompt.length+h.answer.length>90000||h.answer.length>MAX)break;messages.unshift({role:'user',content:h.prompt},{role:'assistant',content:h.answer});count+=h.prompt.length+h.answer.length}}
 if(!await ask('Передать текст внешнему AI?',provider+' / '+model+'\nСообщений: '+messages.length+'. Весь выбранный текст покинет ПК, включая добавленные файлы и контекст. '+(cost?'Аккаунт может тарифицировать запрос.':'Только бесплатный маршрут, без платного переключения.')+'\nПродолжить?'))return;
 pending=true;s.pending=true;billing.checked=false;save();update();status(err,'Запрос отправляется…');try{const r=await post('/online/completions',{provider,model,session:session.session,messages,consent:true,billingConsent:cost,maxOutput:2048});s.history.push({at:Date.now(),provider,model:r.model||model,prompt,answer:r.text,elapsedMs:r.elapsedMs,usage:r.usage});s.history=s.history.slice(-12);if(s.prompt.trim()===prompt){s.prompt='';if(t.isConnected)t.value=''}status(err,'Ответ получен.');loadError='';drawHistory()}catch(e){loadError=e.message;status(err,e.message,true);if(e.status===401)sessions.delete(provider)}finally{pending=false;s.pending=false;save();update();if(mounted?.root!==root&&mounted?.page==='online')drawOnline(mounted.root)}}
 fillProviders();drawHistory();if(!modelData){ctx.api('/online/catalog').then(r=>{modelData=r;if(root.isConnected){fillProviders();status(st,'Каталог готов.')}}).catch(e=>status(st,e.message,true))}
}
const safePath=p=>typeof p==='string'&&p.length<=500&&!/[\\\0:]/.test(p)&&p.split('/').every(x=>x&&x!=='.'&&x!=='..');
const enc=new TextEncoder(),crcTable=Uint32Array.from({length:256},(_,i)=>{let c=i;for(let j=0;j<8;j++)c=c&1?0xedb88320^(c>>>1):c>>>1;return c>>>0});
const crc=b=>{let c=0xffffffff;for(const x of b)c=crcTable[(c^x)&255]^(c>>>8);return (c^0xffffffff)>>>0};
function zip(files){const local=[],central=[];let offset=0,cs=0;for(const f of files){const n=enc.encode(f.name),b=f.data,chk=crc(b);const h=new Uint8Array(30+n.length),v=new DataView(h.buffer);v.setUint32(0,0x04034b50,true);v.setUint16(4,20,true);v.setUint16(6,0x800,true);v.setUint16(12,33,true);v.setUint32(14,chk,true);v.setUint32(18,b.length,true);v.setUint32(22,b.length,true);v.setUint16(26,n.length,true);h.set(n,30);local.push(h,b);const d=new Uint8Array(46+n.length),w=new DataView(d.buffer);w.setUint32(0,0x02014b50,true);w.setUint16(4,20,true);w.setUint16(6,20,true);w.setUint16(8,0x800,true);w.setUint16(14,33,true);w.setUint32(16,chk,true);w.setUint32(20,b.length,true);w.setUint32(24,b.length,true);w.setUint16(28,n.length,true);w.setUint32(42,offset,true);d.set(n,46);central.push(d);offset+=h.length+b.length;cs+=d.length}const end=new Uint8Array(22),v=new DataView(end.buffer);v.setUint32(0,0x06054b50,true);v.setUint16(8,files.length,true);v.setUint16(10,files.length,true);v.setUint32(12,cs,true);v.setUint32(16,offset,true);return new Blob([...local,...central,end],{type:'application/zip'})}
function drawHandoff(root){
 root.replaceChildren(heading('ChatGPT / Codex','Официальные онлайн-сервисы вместе с вашими проектами. Studio не получает доступ к аккаунтам и не выгружает материалы автоматически.','Онлайн AI','online'));
 const services=box('Сервисы','Выбор места работы. Веб-версии могут иметь свои бесплатные лимиты, подписки и ограничения.');
 const tiles=el('div','oa-services');services.append(tiles);root.append(services);
 function showServices(){tiles.replaceChildren();for(const a of [...(modelData?.services||[]),...webExtras]){const tile=el('div','oa-service');tile.classList.toggle('oa-selected',s.target===a.id);const b=btn(a.name,()=>{s.target=a.id;save();showServices()});b.setAttribute('aria-pressed',String(s.target===a.id));const links=el('div','oa-service-links');const open=link('Открыть '+a.name,a.url);open.classList.add('oa-service-open');links.append(open,link('Условия',a.docs));tile.append(el('span','oa-mark',a.mark),b,el('small','oa-muted',a.tag),el('p','oa-muted',a.note),links);tiles.append(tile)}}
 showServices();if(!modelData)ctx.api('/online/catalog').then(r=>{modelData=r;if(root.isConnected)showServices()}).catch(e=>tiles.append(el('p','oa-error',e.message)));
 const grid=el('div','oa-grid'), task=box('Передать задачу','Соберите локальный комплект и самостоятельно прикрепите его в выбранном сервисе.'), project=box('Файлы проектов','Отметьте только те файлы, которые хотите включить. Ничего не отправляется автоматически.');grid.append(task,project);root.append(grid);
 const brief=field(s.brief,'Цель, требования, контекст',v=>s.brief=v), rules=field(s.rules,'Правила агента / AGENTS.md / инструкции',v=>s.rules=v);brief.rows=5;rules.rows=5;
 const st=el('p','oa-status'), p=select(), filesList=el('div','oa-file-list'), fileStatus=el('p','oa-muted');let files=[],selected=new Set();
 const readPath=(route,path,projectId=p.value)=>route+'?project='+encodeURIComponent(projectId)+'&path='+encodeURIComponent(path);
 async function loadFiles(){const id=p.value;selected.clear();files=[];filesList.replaceChildren();if(!id)return;try{const r=await ctx.api('/projects/files?project='+encodeURIComponent(id));if(p.value!==id)return;files=(r.files||[]).filter(f=>safePath(f.path)&&Number.isFinite(f.size)&&f.size>=0);for(const f of files){const c=input('checkbox');c.addEventListener('change',()=>{if(c.checked)selected.add(f.path);else selected.delete(f.path);fileStatus.textContent='Выбрано: '+selected.size});const row=label(f.path+' · '+human(Math.ceil(f.size/1024))+' КБ',c);row.classList.add('oa-check','oa-file');filesList.append(row)}fileStatus.textContent=files.length?'Выбрано: 0':'Нет файлов для выбора.'}catch(e){status(fileStatus,e.message,true)}}
 p.append(option('','Выберите проект'));ctx.api('/projects').then(r=>{for(const a of r.projects||[])p.append(option(a.id,a.name));}).catch(e=>status(fileStatus,e.message,true));p.addEventListener('change',loadFiles);
 async function packageTask(){const projectId=p.value;const selectedFiles=files.filter(f=>selected.has(f.path));if(selectedFiles.length>20||selectedFiles.some(f=>f.size>20*1024*1024)||selectedFiles.reduce((n,f)=>n+f.size,0)>50*1024*1024){status(st,'Лимит: 20 файлов, до 20 МБ каждый, до 50 МБ суммарно.',true);return}if(!brief.value.trim()&&!rules.value.trim()&&!selectedFiles.length){status(st,'Добавьте задачу, правила или файлы.',true);return}if(!await ask('Скачать комплект?','Будет собран ZIP на вашем устройстве: задача, правила и '+selectedFiles.length+' выбранных файлов. Сторонним сервисам ничего не передаётся.'))return;packageButton.disabled=true;try{const data=[{name:'TASK.md',data:enc.encode(brief.value)},{name:'AGENTS.md',data:enc.encode(rules.value)},{name:'README.txt',data:enc.encode('Local AI Studio: локальный комплект для ручной передачи. Проверьте конфиденциальность файлов перед загрузкой сторонним сервисам.')}];let size=0;for(const f of selectedFiles){const r=await ctx.raw(readPath('/projects/download',f.path,projectId));const b=new Uint8Array(await r.arrayBuffer());size+=b.length;if(b.length>20*1024*1024||size>50*1024*1024)throw Error('Размер файла изменился, комплект не создан.');data.push({name:'project/'+f.path,data:b})}ctx.downloadBlob(zip(data),'Studio-AI-package.zip');status(st,'ZIP готов. Проверьте содержимое перед ручной отправкой.')}catch(e){status(st,e.message,true)}finally{packageButton.disabled=false}}
 const packageButton=btn('Собрать локальный ZIP',packageTask,'oa-primary');
 const textButton=btn('Перенести текст в Онлайн AI',async()=>{const projectId=p.value;const chosen=files.filter(f=>selected.has(f.path));if(chosen.some(f=>f.binary||f.textEditable===false)||chosen.length>10){status(st,'Для переноса выберите до 10 текстовых файлов.',true);return}if(!await ask('Перенести текст?','Текст будет только вставлен в черновик Онлайн AI. Ничего не отправляется.'))return;textButton.disabled=true;try{let content=[brief.value,rules.value&&'Правила агента:\n'+rules.value].filter(Boolean).join('\n\n');for(const f of chosen){const r=await ctx.api(readPath('/projects/read',f.path,projectId));if(r.truncated||typeof r.content!=='string')throw Error('Не удалось прочитать файл полностью: '+f.path);content+='\n\n--- '+f.path+' ---\n'+r.content;if(content.length>MAX)throw Error('Слишком много текста.')}if(content.length>MAX)throw Error('Слишком много текста.');s.prompt=content;save();ctx.go('online')}catch(e){status(st,e.message,true)}finally{textButton.disabled=false}});
 task.append(label('Задача',brief),label('Правила и инструкции агента',rules),packageButton,btn('Копировать задачу и правила',()=>copy([brief.value,rules.value].filter(Boolean).join('\n\n'))),textButton,st);
 project.append(label('Проект',p),fileStatus,filesList,btn('Обновить список',loadFiles));
 const incoming=box('Возврат результата в проект','Вставьте полученный ответ или код вручную. Создаётся новый текстовый файл, существующие не перезаписываются. Для изображений и архивов используйте импорт в проектах.');
 const received=field(s.received,'Ответ из ChatGPT, Claude, Codex или другого сервиса',v=>s.received=v);received.rows=6;const dest=input('text','online-answer.md');dest.value='online-answer.md';const ret=el('p','oa-status');
 const write=btn('Сохранить новый файл',async()=>{const path=dest.value.trim(),projectId=p.value;if(!projectId||!received.value.trim()||!safePath(path)){status(ret,'Выберите проект, введите результат и безопасное имя нового файла.',true);return}if(!await ask('Сохранить результат?','Создать новый файл '+path+' в выбранном проекте?'))return;write.disabled=true;try{await post('/projects/write',{project:projectId,path,text:received.value,expectedSha256:null});status(ret,'Файл сохранён.');await loadFiles()}catch(e){status(ret,e.message,true)}finally{write.disabled=false}});
 incoming.append(label('Ответ',received),label('Имя нового файла',dest),write,btn('Открыть проекты для импорта',()=>ctx.go('projects')),ret);root.append(incoming)
}

/* Main-chat bridge: explicit online choice, per-request consent, no implicit
   context/file forwarding. The API key and opaque session remain module-local. */
function chatConfig(){
 const provider=s.provider,model=s.model,session=sessions.get(provider);
 if(session&&session.expiresAt<=Date.now()){sessions.delete(provider)}
 return {provider,model,connected:sessions.has(provider)&&valid(model||''),pending};
}
function requestChoices(){
 const now=Date.now(),out=[];
 for(const [provider,session] of sessions){if(session.expiresAt<=now){sessions.delete(provider);continue}
  const available=[...modelsFor(provider),...(provider===s.provider?[{id:s.model,name:s.model}]:[])];
  for(const m of available){const id=m.id;if(!valid(id||'')||(provider==='openrouter'&&!free(id))||(provider==='gemini'&&!/^gemini-[A-Za-z0-9._-]+$/.test(id))||out.some(x=>x.provider===provider&&x.model===id))continue;out.push({provider,model:id,label:provider+' / '+String(m.name||id).slice(0,160)})}
 }
 return out;
}
async function sendFromChat(options,prompt){
 if(!options||typeof options.api!=='function'||typeof options.confirmAction!=='function')throw Error('Подтверждение онлайн-запроса недоступно.');
 if(typeof prompt!=='string'||!prompt.trim()||prompt.length>MAX)throw Error('Введите текст запроса длиной до 60 000 символов.');
 if(pending)throw Error('Дождитесь окончания предыдущего онлайн-запроса.');
 const picked=options.choice?requestChoices().find(x=>x.provider===options.choice.provider&&x.model===options.choice.model):null;
 if(options.choice&&!picked)throw Error('Выбранная онлайн-модель недоступна. Проверьте подключение.');
 const {provider,model,connected}=picked?{...picked,connected:true}:chatConfig(),session=sessions.get(provider);
 if(!connected||!session){
   if(await options.confirmAction('Подключить Онлайн AI?','Для онлайн-режима нужен ваш API-ключ и выбранная модель. Открыть раздел подключения? Текст никуда не отправится.'))options.go?.('online');
   return null;
 }
 if(!['openrouter','groq','gemini'].includes(provider)||!valid(model)||(provider==='openrouter'&&!free(model))||(provider==='gemini'&&!/^gemini-[A-Za-z0-9._-]+$/.test(model)))throw Error('Выберите допустимую онлайн-модель в разделе Онлайн AI.');
 const billable=provider!=='openrouter',message=[{role:'user',content:prompt}];
 pending=true;
 try{
  const consent=await options.confirmAction('Передать запрос внешнему AI?',provider+' / '+model+'\nБудет передан только введённый текст ('+prompt.length+' символов), без истории, файлов и материалов проекта. '+(billable?'Подтверждая, вы также разрешаете возможное списание средств с вашего аккаунта за этот запрос.':'Только бесплатный маршрут, без платного переключения.')+'\nПродолжить?');
  if(!consent)return null;
  if(sessions.get(provider)!==session||session.expiresAt<=Date.now()||(!picked&&(provider!==s.provider||model!==s.model))||(picked&&!requestChoices().some(x=>x.provider===provider&&x.model===model)))throw Error('Выбор или срок действия сеанса изменился. Проверьте подключение и повторите вручную.');
  const result=await options.api('/online/completions',{method:'POST',body:JSON.stringify({provider,model,session:session.session,messages:message,consent:true,billingConsent:billable,maxOutput:2048})});
  if(!result||typeof result.text!=='string'||!result.text.trim())throw Error('Онлайн-модель не вернула текст. Повторите вручную.');
  return {text:result.text,model:result.model||model,provider,usage:result.usage||null,elapsedMs:result.elapsedMs??null,billing:result.billing||(billable?'account-dependent':'free-only')};
 }catch(error){if(error?.status===401&&sessions.get(provider)===session)sessions.delete(provider);throw error}
 finally{pending=false;if(mounted?.page==='online'&&mounted.root?.isConnected)drawOnline(mounted.root)}
}
window.StudioOnline={chatConfig,requestChoices,sendFromChat,render(workspace,options,page){ctx=options;const root=el('div','oa-root');workspace.append(root);mounted={root,page};(page==='handoff'?drawHandoff:drawOnline)(root)},async clearSession(){const ids=[...sessions.values()];sessions.clear();if(ctx)await Promise.allSettled(ids.map(x=>post('/online/disconnect',{session:x.session})));s={...defaults,history:[],custom:[]};try{sessionStorage.removeItem(SK)}catch{} }};
})();