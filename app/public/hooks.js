
/* Local AI Studio: explicit public-web research and local hook catalogue.
   This module never sends chat contents, project files or credentials to a provider. */
(() => {
  'use strict';
function partIcon(name){
 const paths={folder:'M3 7a2 2 0 0 1 2-2h4l2 2h8a2 2 0 0 1 2 2v9a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z',files:'M9 3h7l4 4v13a1 1 0 0 1-1 1H9a1 1 0 0 1-1-1V4a1 1 0 0 1 1-1zM16 3v5h5M5 6H4a1 1 0 0 0-1 1v12a2 2 0 0 0 2 2',doc:'M6 3h8l4 4v13a1 1 0 0 1-1 1H7a1 1 0 0 1-1-1V4a1 1 0 0 1 1-1zM14 3v5h5M9 12h6M9 16h6',file:'M6 3h8l4 4v13a1 1 0 0 1-1 1H7a1 1 0 0 1-1-1V4a1 1 0 0 1 1-1zM14 3v5h5',code:'M8 6 2 12l6 6M16 6l6 6-6 6M14 5l-4 14',data:'M5 4c-2 0-2 2-2 4v1c0 2-1 3-2 3 1 0 2 1 2 3v1c0 2 0 4 2 4M19 4c2 0 2 2 2 4v1c0 2 1 3 2 3-1 0-2 1-2 3v1c0 2 0 4-2 4M9 12h6',image:'M3 5h18v14H3zM4 17l5-5 4 4 3-3 5 5M15 8h.1',video:'M3 5h13v14H3zM16 9l5-3v12l-5-3',audio:'M9 18V5l12-3v13M9 18a3 3 0 1 1-3-3h3M21 15a3 3 0 1 1-3-3h3',archive:'M3 4h18v4H3zM5 8v12h14V8M10 12h4',upload:'M12 16V4M7 9l5-5 5 5M4 17v3h16v-3',download:'M12 4v12M7 11l5 5 5-5M4 17v3h16v-3',refresh:'M20 7v5h-5M4 17v-5h5M5.5 9a7 7 0 0 1 12-3L20 9M4 15l2.5 3a7 7 0 0 0 12-3',list:'M8 5h13M8 12h13M8 19h13M3 5h.1M3 12h.1M3 19h.1',grid:'M3 3h7v7H3zM14 3h7v7h-7zM3 14h7v7H3zM14 14h7v7h-7z',up:'M12 20V4m-6 6 6-6 6 6',down:'M12 4v16m-6-6 6 6 6-6',plus:'M12 5v14M5 12h14',close:'M6 6l12 12M18 6 6 18',search:'M10 3a7 7 0 1 0 0 14 7 7 0 0 0 0-14zM15 15l6 6',spark:'M12 3l2.3 6.7L21 12l-6.7 2.3L12 21l-2.3-6.7L3 12l6.7-2.3z',shield:'M12 3l8 3v6c0 5-3.5 8-8 9-4.5-1-8-4-8-9V6zM9 12l2 2 4-4',check:'M5 12l4 4 10-10',hook:'M12 3v11a4 4 0 1 1-4-4M8 6l4-3 4 3',book:'M12 6c-3-3-6-3-9-2v15c3-1 6-1 9 2 3-3 6-3 9-2V4c-3-1-6-1-9 2zM12 6v15',globe:'M12 2a10 10 0 1 0 0 20 10 10 0 0 0 0-20zM2 12h20M12 2a16 16 0 0 1 0 20M12 2a16 16 0 0 0 0 20',external:'M13 3h8v8M21 3l-9 9M10 5H5a2 2 0 0 0-2 2v12a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-5',chevron:'m9 6 6 6-6 6',copy:'M8 8h12v13H8zM16 8V3H3v13h5',chat:'M4 4h16v12H9l-5 5zM8 8h8M8 12h5',arrow:'M3 12h17m-6-6 6 6-6 6'};
 const ns='http://www.w3.org/2000/svg',svg=document.createElementNS(ns,'svg'),p=document.createElementNS(ns,'path');svg.setAttribute('viewBox','0 0 24 24');svg.setAttribute('width','24');svg.setAttribute('height','24');svg.setAttribute('aria-hidden','true');svg.setAttribute('focusable','false');svg.setAttribute('class','ui-part-icon');p.setAttribute('d',paths[name]||paths.file);p.setAttribute('fill','none');p.setAttribute('stroke','currentColor');p.setAttribute('stroke-width','1.65');p.setAttribute('stroke-linecap','round');p.setAttribute('stroke-linejoin','round');svg.append(p);return svg
}
function iconLabel(node,name,text){node.replaceChildren(partIcon(name));if(text)node.append(document.createTextNode(text));node.classList.add('ui-part-label');return node}
function iconBadge(node,name){node.append(partIcon(name));return node}
  const MAX_SOURCES=4, MAX_TEXT=3600, MAX_QUERY=180;
  const txt=(value,limit=400)=>typeof value==='string'?value.trim().slice(0,limit):'';
  const el=(tag,content,cls)=>{
    const node=document.createElement(tag);
    if(content!==undefined&&content!==null)node.textContent=String(content);
    if(cls)node.className=cls;
    return node;
  };
  const button=(label,cls='lh-secondary',click)=>{
    const b=el('button',label,cls);b.type='button';
    if(click)b.addEventListener('click',click);
    return b;
  };
  function httpsURL(value){
    if(typeof value!=='string'||value.length>2048)return null;
    try{const u=new URL(value);return u.protocol==='https:'&&!u.username&&!u.password?u.href:null}catch{return null}
  }
  function link(url,label='Открыть источник'){
    const a=iconLabel(el('a',null,'lh-link'),'external',label);a.href=url;a.target='_blank';a.rel='noopener noreferrer';a.referrerPolicy='no-referrer';
    return a;
  }
  function dateLabel(){
    return new Intl.DateTimeFormat('ru-RU',{dateStyle:'medium',timeStyle:'short'}).format(new Date());
  }
  const shortHost=url=>{try{return new URL(url).hostname}catch{return 'Публичный источник'}};
  async function copyText(value){
    if(navigator.clipboard?.writeText)return navigator.clipboard.writeText(value);
    const input=el('textarea');input.value=value;input.className='lh-copy-fallback';input.setAttribute('readonly','');
    document.body.append(input);input.select();let ok=false;
    try{ok=document.execCommand('copy')}finally{input.remove()}
    if(!ok)throw new Error('Буфер обмена недоступен');
  }
  const defaultHooks=[
    {name:'Общие правила',description:'Перед текстовым ответом: общие правила и навыки, заданные владельцем Studio.',category:'Локально',icon:'01'},
    {name:'Контекст проекта',description:'Перед ответом: выбранные материалы проекта и подходящие фрагменты.',category:'Локально',icon:'02'},
    {name:'Защищённые файлы',description:'Работа только с разрешёнными папками и выбранными файлами.',category:'Локально',icon:'03'},
    {name:'Публичный веб-поиск',description:'По твоему запросу: поиск и чтение публичных источников. Без личных вкладок и аккаунтов.',category:'По запросу',icon:'04'}
  ];
  function providerOptions(data){
    const raw=data?.providers??data?.searchProviders??data?.search?.providers??[];
    const list=Array.isArray(raw)?raw:raw&&typeof raw==='object'?Object.entries(raw).map(([id,v])=>typeof v==='string'?{id,label:v}:{id,...v}):[];
    return list.map(v=>{
      if(typeof v==='string')return{id:v,label:v,enabled:true};
      const id=txt(v?.id??v?.name??v?.provider,40);
      return{id,label:txt(v?.label??v?.title??id,100),description:txt(v?.description,200),enabled:v?.enabled!==false&&v?.available!==false&&v?.configured!==false};
    }).filter(v=>v.id&&/^[a-z0-9_-]+$/i.test(v.id)&&v.enabled);
  }
  function hookOptions(data){
    const raw=Array.isArray(data)?data:data?.hooks;
    if(!Array.isArray(raw)||!raw.length)return defaultHooks;
    return raw.slice(0,12).map((v,i)=>({
      name:txt(typeof v==='string'?v:v?.label??v?.title??v?.name??v?.id,70)||'Хук',
      description:txt(v?.description??v?.summary,280)||'Действие доступно через интерфейс Studio.',
      category:txt(v?.mode??v?.status??v?.category??(String(v?.id??'').includes('web')?'По запросу':'Локально'),40),
      icon:String(i+1).padStart(2,'0')
    }));
  }
  function sourceFrom(raw,full=false){
    const url=httpsURL(raw?.url);if(!url)return null;
    const title=txt(raw?.title,160)||shortHost(url);
    const text=txt(full?raw?.text:raw?.snippet,MAX_TEXT);
    if(!text)return null;
    return{title,url,text,source:txt(raw?.source,80)||shortHost(url),kind:full?'article':'snippet',truncated:!!raw?.truncated};
  }
  function build(host,options,picker=false){
    const {api,toast=()=>{},openChat,onAttach}=options;
    const root=el('section',null,'lh-root'+(picker?' lh-picker':''));
    host.append(root);
    let detached=false, busy=false, searchSeq=0, readSeq=0, sourceMode='search';
    let selected=new Map(), latestSearch=[], lastArticle=null, providerData=null;
    const connected=()=>!detached&&root.isConnected;
    const notify=(message,error=false)=>{try{toast(message,error)}catch{}};
    const hero=el('div',null,'lh-hero');
    const heroCopy=el('div',null,'lh-hero-copy');
    heroCopy.append(el('div',picker?'КОНТЕКСТ · ИНСТРУМЕНТЫ':'WEB LAB · LOCAL AI','lh-eyebrow'),
      el('h1',picker?'Добавить веб-источники':'Инструменты исследования'),
      el('p','Найди актуальные публичные материалы и передай выбранные фрагменты модели как контекст. Ничего не отправляется автоматически.','lh-hero-desc'));
    hero.append(heroCopy);
    if(!picker){
      const orbit=el('div',null,'lh-orbit');orbit.setAttribute('aria-hidden','true');
      orbit.append(el('span',null,'lh-ring lh-ring-a'),el('span',null,'lh-ring lh-ring-b'),iconBadge(el('span',null,'lh-core'),'globe'),el('span',null,'lh-satellite'));
      hero.append(orbit);
    }
    const badges=el('div',null,'lh-badges');
    badges.append(iconLabel(el('span',null,'lh-badge lh-accent'),'shield',(globalThis.StudioI18n?.t('Только по запросу')??'Только по запросу')),iconLabel(el('span',null,'lh-badge'),'spark',(globalThis.StudioI18n?.t('Контекст, не команды')??'Контекст, не команды')));
    heroCopy.append(badges);root.append(hero);

    let catalogue=null;
    function drawCatalog(meta){
      if(picker)return;
      if(!catalogue)return;
      catalogue.replaceChildren();
      for(const h of hookOptions(meta)){
        const item=el('div',null,'lh-hook-card');
        const key=/правил|навык|rule|skill/i.test(h.name)?'book':/проект|project/i.test(h.name)?'folder':/файл|file|защищ/i.test(h.name)?'shield':/поиск|web|веб|search/i.test(h.name)?'globe':'hook';const icon=iconBadge(el('div',null,'lh-hook-icon'),key);
        const copy=el('div',null,'lh-hook-copy');copy.append(el('strong',h.name),el('p',h.description));
        const badge=el('span',h.category||'Разрешённый','lh-hook-mode');
        item.append(icon,copy,badge);catalogue.append(item);
      }
    }
    if(!picker){
      const headline=el('div',null,'lh-section-heading');headline.append(el('h2',(globalThis.StudioI18n?.t('Встроенные хуки')??'Встроенные хуки')),el('span','Ограниченный набор действий · без выполнения произвольного кода'));
      catalogue=el('div',null,'lh-hooks');root.append(headline,catalogue);drawCatalog(null);
    }
    const panel=el('section',null,'lh-panel');
    const panelTop=el('div',null,'lh-panel-head');
    const panelTitle=el('div');panelTitle.append(el('div',(globalThis.StudioI18n?.t('ИСТОЧНИКИ')??'ИСТОЧНИКИ'),'lh-eyebrow'),el('h2',(globalThis.StudioI18n?.t('Исследование в интернете')??'Исследование в интернете')));
    const modeSwitcher=el('div',null,'lh-mode');modeSwitcher.setAttribute('role','group');modeSwitcher.setAttribute('aria-label',(globalThis.StudioI18n?.t('Тип исследования')??'Тип исследования'));
    const searchTab=iconLabel(button('','lh-mode-button'),'search',(globalThis.StudioI18n?.t('Найти')??'Найти')),articleTab=iconLabel(button('','lh-mode-button'),'doc',(globalThis.StudioI18n?.t('Прочитать URL')??'Прочитать URL'));
    modeSwitcher.append(searchTab,articleTab);panelTop.append(panelTitle,modeSwitcher);panel.append(panelTop);
    const privacy=el('div',null,'lh-privacy');
    privacy.append(iconBadge(el('span',null,'lh-privacy-icon'),'shield'),el('p','Поиск передаёт только введённый здесь запрос выбранному публичному источнику; чтение URL обращается только к выбранной публичной странице. Переписки, правила и файлы проекта не отправляются.'));
    panel.append(privacy);
    const searchForm=el('form',null,'lh-form');
    const queryLabel=el('label',(globalThis.StudioI18n?.t('Поисковый запрос')??'Поисковый запрос'),'lh-label'),query=el('input');query.type='search';query.maxLength=MAX_QUERY;query.placeholder='Например: последние версии .NET';query.required=true;query.autocomplete='off';queryLabel.append(query);
    const providerLabel=el('label',(globalThis.StudioI18n?.t('Источник')??'Источник'),'lh-label lh-provider-label'),provider=el('select');provider.setAttribute('aria-label',(globalThis.StudioI18n?.t('Источник поиска')??'Источник поиска'));providerLabel.append(provider);
    const providerDefault=el('option',(globalThis.StudioI18n?.t('Wikipedia · статьи')??'Wikipedia · статьи'));providerDefault.value='wikipedia';provider.append(providerDefault);
    const searchSubmit=iconLabel(el('button',null,'lh-primary'),'search',(globalThis.StudioI18n?.t('Найти')??'Найти'));searchSubmit.type='submit';searchForm.append(queryLabel,providerLabel,searchSubmit);
    const articleForm=el('form',null,'lh-form lh-article-form');
    const urlLabel=el('label',(globalThis.StudioI18n?.t('Публичная HTTPS-ссылка')??'Публичная HTTPS-ссылка'),'lh-label'),urlInput=el('input');urlInput.type='url';urlInput.placeholder='https://example.org/article';urlInput.maxLength=2048;urlInput.required=true;urlInput.autocomplete='off';urlLabel.append(urlInput);
    const articleSubmit=iconLabel(el('button',null,'lh-primary'),'doc',(globalThis.StudioI18n?.t('Прочитать')??'Прочитать'));articleSubmit.type='submit';articleForm.append(urlLabel,articleSubmit);
    panel.append(searchForm,articleForm);
    const status=el('div',null,'lh-status');status.setAttribute('role','status');status.setAttribute('aria-live','polite');panel.append(status);
    const results=el('div',null,'lh-results');panel.append(results);root.append(panel);
    const selection=el('section',null,'lh-selection');
    const selectionHead=el('div',null,'lh-selection-head'),selectionCopy=el('div');
    selectionCopy.append(el('div',(globalThis.StudioI18n?.t('КОНТЕКСТ МОДЕЛИ')??'КОНТЕКСТ МОДЕЛИ'),'lh-eyebrow'),el('h2',(globalThis.StudioI18n?.t('Выбранные источники')??'Выбранные источники')));
    const count=el('span',(globalThis.StudioI18n?.t('0 из 4')??'0 из 4'),'lh-count');selectionHead.append(selectionCopy,count);
    const selectedList=el('div',null,'lh-selected-list');
    const selectionBottom=el('div',null,'lh-selection-footer');
    const sourceNotice=el('div','До 4 источников · не более 3600 знаков текста. Содержание источника может быть непроверенным.','lh-small');
    const actions=el('div',null,'lh-selection-actions');
    const clear=iconLabel(button('','lh-secondary'),'close',(globalThis.StudioI18n?.t('Очистить')??'Очистить'));
    const attach=iconLabel(button('','lh-primary'),'chat',picker?'Прикрепить к чату':'Открыть чат с источниками');
    actions.append(clear,attach);selectionBottom.append(sourceNotice,actions);
    selection.append(selectionHead,selectedList,selectionBottom);root.append(selection);

    function setStatus(message,error=false){
      if(!connected())return;
      status.textContent=message||'';
      status.classList.toggle('lh-error',error);
    }
    function setMode(next){
      sourceMode=next;
      searchTab.setAttribute('aria-pressed',String(next==='search'));articleTab.setAttribute('aria-pressed',String(next==='article'));
      searchTab.classList.toggle('is-active',next==='search');articleTab.classList.toggle('is-active',next==='article');
      searchForm.hidden=next!=='search';articleForm.hidden=next!=='article';
      setStatus('');
      drawResults();
    }
    searchTab.addEventListener('click',()=>setMode('search'));
    articleTab.addEventListener('click',()=>setMode('article'));
    function setBusy(now){
      busy=now;searchSubmit.disabled=now;articleSubmit.disabled=now;searchTab.disabled=now;articleTab.disabled=now;
      iconLabel(searchSubmit,'search',now&&sourceMode==='search'?'Поиск…':(globalThis.StudioI18n?.t('Найти')??'Найти'));
      iconLabel(articleSubmit,'doc',now&&sourceMode==='article'?'Чтение…':(globalThis.StudioI18n?.t('Прочитать')??'Прочитать'));
      results.setAttribute('aria-busy',String(now));
    }
    function selectedPayload(){
      let remaining=MAX_TEXT;const arr=[];
      const values=Array.from(selected.values());
      for(let i=0;i<values.length;i++){
        const s=values[i];
        // Spread the available text budget between sources instead of silently exhausting it on the first.
        const limit=Math.min(s.text.length,Math.floor(remaining/(values.length-i)));
        const text=s.text.slice(0,limit);remaining-=text.length;
        if(text)arr.push({title:s.title,url:s.url,text});
      }
      return arr;
    }
    function drawSelection(){
      selectedList.replaceChildren();
      count.textContent=selected.size+' из '+MAX_SOURCES;
      const payload=selectedPayload(),used=payload.reduce((n,x)=>n+x.text.length,0);
      if(!selected.size)selectedList.append(el('div','Выбери фрагменты поиска или прочитанной статьи. Модель получит только выбранное.','lh-empty lh-empty-compact'));
      for(const s of selected.values()){
        const row=el('div',null,'lh-selected-row');
        const details=el('div');details.append(el('strong',s.title),el('span',(s.kind==='article'?'Статья':'Сниппет')+' · '+shortHost(s.url)));
        const remove=iconLabel(button('','lh-secondary lh-mini',()=>{selected.delete(s.url);drawResults();drawSelection()}),'close',(globalThis.StudioI18n?.t('Убрать')??'Убрать'));
        row.append(details,remove);selectedList.append(row);
      }
      clear.disabled=!selected.size;attach.disabled=!payload.length;
      sourceNotice.textContent=(selected.size?used.toLocaleString('ru-RU')+' / '+MAX_TEXT.toLocaleString('ru-RU')+' знаков. ':'До 4 источников · 3600 знаков. ')+'Содержимое источника может быть непроверенным.';
    }
    function toggleSource(s){
      if(selected.has(s.url)){const old=selected.get(s.url);if(old.kind===s.kind)selected.delete(s.url);else selected.set(s.url,s)}
      else if(selected.size>=MAX_SOURCES){notify('Можно прикрепить не более '+MAX_SOURCES+' источников.',true);return}
      else selected.set(s.url,s);
      drawResults();drawSelection();
    }
    clear.addEventListener('click',()=>{selected.clear();drawResults();drawSelection()});
    attach.addEventListener('click',async()=>{
      const sources=selectedPayload();if(!sources.length)return;
      attach.disabled=true;
      try{
        if(picker){if(typeof onAttach!=='function')throw new Error('Чат недоступен');await onAttach(sources);options.close?.()}
        else {if(typeof openChat!=='function')throw new Error('Чат недоступен');await openChat({sources})}
      }catch(error){setStatus(txt(error?.message,220)||'Не удалось прикрепить источники',true);attach.disabled=false}
    });
    function resultCard(s){
      const card=el('article',null,'lh-result'+(selected.has(s.url)?' is-selected':''));
      const info=el('div',null,'lh-result-info');
      info.append(el('span',s.source,'lh-source-chip'),el('span',shortHost(s.url),'lh-host'));
      const title=el('h3',s.title);card.append(info,title);
      card.append(el('p',s.kind==='article'?s.text.slice(0,MAX_TEXT):s.text,'lh-result-text'+(s.kind==='article'?' lh-article-text':'')));
      if(s.truncated||s.kind==='article')card.append(el('span',s.truncated?'Фрагмент страницы ограничен':'Подготовленный текстовый фрагмент','lh-small'));
      const footer=el('div',null,'lh-result-actions');
      const already=selected.get(s.url)?.kind===s.kind;const upgrade=selected.has(s.url)&&!already;const pickButton=iconLabel(button('',already?'lh-selected-button':'lh-secondary',()=>toggleSource(s)),already?'check':upgrade?'refresh':'plus',already?'Выбрано':upgrade?'Заменить фрагмент':'Выбрать фрагмент');
      pickButton.setAttribute('aria-pressed',String(already));footer.append(pickButton);
      if(s.kind==='snippet')footer.append(button((globalThis.StudioI18n?.t('Прочитать страницу')??'Прочитать страницу'),'lh-secondary',()=>{
        if(busy){notify('Дождись завершения текущего запроса.');return}
        urlInput.value=s.url;setMode('article');void readArticle(s.url);
      }));
      footer.append(link(s.url),button((globalThis.StudioI18n?.t('Копировать ссылку')??'Копировать ссылку'),'lh-link-button',async()=>{try{await copyText(s.url);notify((globalThis.StudioI18n?.t('Ссылка скопирована')??'Ссылка скопирована'))}catch{notify((globalThis.StudioI18n?.t('Не удалось скопировать ссылку')??'Не удалось скопировать ссылку'),true)}}));
      card.append(footer);return card;
    }
    function drawResults(){
      results.replaceChildren();
      if(sourceMode==='search'){
        if(!latestSearch.length){
          results.append(el('div','Введите короткий запрос. Здесь появятся заголовки и сниппеты публичных источников.','lh-empty'));
          return;
        }
        for(const s of latestSearch)results.append(resultCard(s));
      }else if(lastArticle)results.append(resultCard(lastArticle));
      else results.append(el('div','Укажите HTTPS-ссылку на публичную статью. Личные сайты, закрытые адреса и выполнение скриптов недоступны.','lh-empty'));
    }
    async function runSearch(){
      if(busy||!connected())return;
      const value=txt(query.value,MAX_QUERY);
      if(value.length<2){setStatus('Введите хотя бы два символа запроса.',true);return}
      const seq=++searchSeq;
      setBusy(true);setStatus((globalThis.StudioI18n?.t('Ищем в публичных источниках…')??'Ищем в публичных источниках…'));
      try{
        const body={query:value};if(provider.value)body.provider=provider.value;
        const response=await api('/hooks/search',{method:'POST',body:JSON.stringify(body)});
        if(!connected()||seq!==searchSeq)return;
        const seen=new Set();
        latestSearch=(Array.isArray(response?.results)?response.results:[]).slice(0,32).map(item=>sourceFrom(item)).filter(s=>s&&!seen.has(s.url)&&seen.add(s.url));
        setStatus(latestSearch.length?'Найдено: '+latestSearch.length+' · '+dateLabel():'Подходящих результатов не найдено. Попробуй изменить запрос.');
        drawResults();
      }catch(error){if(connected()&&seq===searchSeq)setStatus(txt(error?.message,250)||'Поиск недоступен. Попробуй позже.',true)}
      finally{if(connected()&&seq===searchSeq)setBusy(false)}
    }
    async function readArticle(rawUrl){
      if(busy||!connected())return;
      const url=httpsURL(rawUrl);if(!url){setStatus('Нужна корректная публичная HTTPS-ссылка.',true);return}
      const seq=++readSeq;
      setBusy(true);setStatus('Получаем текст выбранной страницы…');
      try{
        const response=await api('/hooks/read',{method:'POST',body:JSON.stringify({url})});
        if(!connected()||seq!==readSeq)return;
        lastArticle=sourceFrom(response,true);
        if(!lastArticle)throw new Error('Не удалось получить безопасный текстовый фрагмент страницы.');
        // Reading a page does not alter a selected snippet until explicit replacement.
        setStatus('Страница прочитана · '+dateLabel());
        drawResults();drawSelection();
      }catch(error){if(connected()&&seq===readSeq)setStatus(txt(error?.message,250)||'Не удалось прочитать страницу.',true)}
      finally{if(connected()&&seq===readSeq)setBusy(false)}
    }
    searchForm.addEventListener('submit',event=>{event.preventDefault();void runSearch()});
    articleForm.addEventListener('submit',event=>{event.preventDefault();void readArticle(urlInput.value)});
    setMode('search');drawSelection();
    void (async()=>{
      try{
        providerData=await api('/hooks');if(!connected())return;
        drawCatalog(providerData);
        const available=providerOptions(providerData);if(available.length)provider.replaceChildren();for(const p of available){
          const option=el('option',p.label);option.value=p.id;
          if(p.description)option.title=p.description;
          provider.append(option);
        }
      }catch{
        if(connected())setStatus('Каталог хуков временно недоступен; поиск можно попробовать вручную.',true);
      }
    })();
    return {dispose(){detached=true;searchSeq++;readSeq++;root.remove()}};
  }
  function render(host,options={}){
    if(!host||typeof options.api!=='function')return;
    host.replaceChildren();
    return build(host,options);
  }
  function pick(options={}){
    if(typeof options.api!=='function'||typeof options.onAttach!=='function')return;
    const previous=document.querySelector('dialog.lh-dialog');if(previous){previous.close();previous.remove()}
    const dialog=el('dialog',null,'lh-dialog');
    dialog.setAttribute('aria-label',(globalThis.StudioI18n?.t('Публичные веб-источники')??'Публичные веб-источники'));
    const top=el('div',null,'lh-dialog-top');
    top.append(el('strong','Web Lab'),iconLabel(button('','lh-secondary',()=>closePicker()),'close',(globalThis.StudioI18n?.t('Закрыть')??'Закрыть')));
    const host=el('div',null,'lh-dialog-body');dialog.append(top,host);
    document.body.append(dialog);
    let instance,cleaned=false;
    const cleanup=()=>{if(cleaned)return;cleaned=true;instance?.dispose();window.StudioModalMotion.remove(dialog)}; const closePicker=()=>{if(dialog.open)dialog.close();cleanup()};
    dialog.addEventListener('close',cleanup,{once:true});
    try{
      dialog.showModal();
      instance=build(host,{...options,close:closePicker},true);
    }catch(error){cleanup();try{options.toast?.('Не удалось открыть инструмент исследования',true)}catch{}}
    return dialog;
  }
  window.LocalAIHooks=Object.freeze({render,pick});
})();
