(()=>{
'use strict';
const mounted=new WeakMap(),MAX=6000;
const el=(tag,cls,text)=>{const node=document.createElement(tag);if(cls)node.className=cls;if(text!==undefined)node.textContent=text;return node};
const button=(text,cls)=>{const node=el('button',cls,text);node.type='button';return node};
const copiedStyles=['fontFamily','fontSize','fontWeight','fontStyle','fontVariant','letterSpacing','lineHeight','wordSpacing','textIndent','textTransform','textAlign','direction','tabSize','paddingTop','paddingRight','paddingBottom','paddingLeft','borderTopWidth','borderRightWidth','borderBottomWidth','borderLeftWidth','borderRadius','overflowWrap','wordBreak','whiteSpace'];
function mount(textarea,{api,statusHost,debounce=550}={}){
 if(!textarea||typeof api!=='function')return {update(){},dispose(){}};
 if(mounted.has(textarea))return mounted.get(textarea);
 const parent=textarea.parentElement;if(!parent)return {update(){},dispose(){}};
 const oldPosition=parent.style.position,changedPosition=getComputedStyle(parent).position==='static';
 if(changedPosition)parent.style.position='relative';
 const attrs=['spellcheck','autocorrect','autocapitalize'].map(name=>[name,textarea.getAttribute(name)]);
 textarea.setAttribute('spellcheck','false');
 textarea.setAttribute('autocorrect','off');
 const mirror=el('div','studio-spell-mirror');mirror.setAttribute('aria-hidden','true');parent.append(mirror);
 const badge=button('Орфография','ghost studio-spell-status hidden');badge.setAttribute('aria-label','Показать подсказки орфографии');badge.hidden=true;
 (statusHost||parent).append(badge);
 let timer=0,controller=null,disposed=false,composing=false,checkedValue=null,issues=[],ignored=new Set(),dialog=null,serial=0;
 function syncGeometry(){
  if(disposed||!textarea.isConnected)return;
  const r=textarea.getBoundingClientRect(),p=parent.getBoundingClientRect(),style=getComputedStyle(textarea);
  mirror.hidden=!issues.length||r.width<=0||r.height<=0||style.display==='none'||style.visibility==='hidden';
  if(mirror.hidden)return;
  for(const name of copiedStyles)mirror.style[name]=style[name];
  mirror.style.left=(r.left-p.left-parent.clientLeft+parent.scrollLeft)+'px';
  mirror.style.top=(r.top-p.top-parent.clientTop+parent.scrollTop)+'px';
  mirror.style.width=(textarea.clientWidth+parseFloat(style.borderLeftWidth||0)+parseFloat(style.borderRightWidth||0))+'px';
  mirror.style.height=(textarea.clientHeight+parseFloat(style.borderTopWidth||0)+parseFloat(style.borderBottomWidth||0))+'px';
  mirror.scrollTop=textarea.scrollTop;mirror.scrollLeft=textarea.scrollLeft;
 }
 function updateBadge(limited=false){
  badge.hidden=!issues.length;badge.classList.toggle('hidden',!issues.length);
  badge.disabled=false;badge.textContent='Орфография · '+issues.length;
  badge.title=(limited?'Проверена только часть длинного запроса. ':'')+'Подсказки локальных словарей RU / EN';
 }
 function paint(){
  mirror.replaceChildren();
  const text=textarea.value;
  if(text!==checkedValue){issues=[];updateBadge();mirror.hidden=true;return}
  let offset=0;
  for(const issue of issues){
   mirror.append(document.createTextNode(text.slice(offset,issue.start)));
   mirror.append(el('span','studio-spell-error',text.slice(issue.start,issue.start+issue.length)));
   offset=issue.start+issue.length;
  }
  mirror.append(document.createTextNode(text.slice(offset)+'\u200b'));
  syncGeometry();
 }
 function clear(){
  checkedValue=null;issues=[];mirror.replaceChildren();mirror.hidden=true;updateBadge();
 }
 function closeDialog(){if(!dialog)return;const d=dialog;dialog=null;if(d.open)d.close();d.remove();}
 function showDialog(){
  if(!issues.length||checkedValue!==textarea.value)return;
  closeDialog();
  const snapshot=checkedValue,d=el('dialog','studio-spell-dialog');dialog=d;d.setAttribute('aria-label','Локальная проверка орфографии');
  const head=el('div','chat-dialog-head studio-spell-heading'),intro=el('div');intro.append(el('h3',null,'Орфография'),el('p',null,'Локальные словари RU / EN. Замена только по нажатию.'));const close=button('×','ghost chat-dialog-close');close.setAttribute('aria-label','Закрыть подсказки');close.onclick=()=>closeDialog();head.append(intro,close);d.append(head);
  const list=el('div','studio-spell-list');
  function choose(issue,replacement){
   if(textarea.value!==snapshot){closeDialog();schedule();return}
   textarea.setRangeText(replacement,issue.start,issue.start+issue.length,'end');
   closeDialog();textarea.focus();textarea.dispatchEvent(new Event('input',{bubbles:true}));
  }
  for(const issue of issues.slice(0,100)){
   const word=snapshot.slice(issue.start,issue.start+issue.length),row=el('section','studio-spell-row'),label=el('div','studio-spell-word');label.append(el('strong',null,word),el('small',null,issue.language==='ru'?'Русский':'English'));row.append(label);
   const actions=el('div','studio-spell-suggestions');
   for(const suggestion of issue.suggestions){const b=button(suggestion,'ghost small-button studio-spell-suggestion');b.onclick=()=>choose(issue,suggestion);actions.append(b)}
   if(!issue.suggestions.length)actions.append(el('small',null,'Нет готового варианта'));
   const ignore=button('Пропустить','ghost small-button studio-spell-ignore');ignore.onclick=()=>{
    ignored.add(issue.language+':'+word);issues=issues.filter(x=>!(x.language===issue.language&&snapshot.slice(x.start,x.start+x.length)===word));updateBadge();paint();closeDialog();if(issues.length)showDialog();else textarea.focus();
   };actions.append(ignore);row.append(actions);list.append(row);
  }
  d.append(list);document.body.append(d);
  d.addEventListener('cancel',e=>{e.preventDefault();closeDialog();textarea.focus()});
  d.addEventListener('click',e=>{if(e.target===d){const r=d.getBoundingClientRect();if(e.clientX<r.left||e.clientX>r.right||e.clientY<r.top||e.clientY>r.bottom){closeDialog();textarea.focus()}}});
  if(typeof d.showModal==='function'){d.showModal();close.focus()}else{closeDialog()}
 }
 badge.onclick=showDialog;
 async function check(attempt=0){
  if(disposed||composing||!textarea.isConnected||document.hidden)return;
  const snapshot=textarea.value;
  if(!/\p{L}/u.test(snapshot)){clear();return}
  let offset=Math.max(0,snapshot.length-MAX);if(offset&&/\p{L}/u.test(snapshot[offset-1])&&/\p{L}/u.test(snapshot[offset])){const m=/\s/.exec(snapshot.slice(offset,offset+80));offset+=m?m.index+1:80}
  const text=snapshot.slice(offset),ticket=++serial,current=new AbortController();controller=current;
  try{
   const data=await api('/spellcheck',{method:'POST',body:JSON.stringify({text}),signal:current.signal});
   if(disposed||current.signal.aborted||ticket!==serial||snapshot!==textarea.value)return;
   if(!data||!Array.isArray(data.errors))throw Error('Недоступно');
   const found=[];
   for(const item of data.errors.slice(0,350)){
    if(!Number.isSafeInteger(item.start)||!Number.isSafeInteger(item.length)||item.start<0||item.length<1||item.start+item.length>text.length||!['ru','en'].includes(item.language))continue;
    const start=offset+item.start,word=snapshot.slice(start,start+item.length);
    if(ignored.has(item.language+':'+word))continue;
    const suggestions=Array.isArray(item.suggestions)?item.suggestions.filter(v=>typeof v==='string'&&v.trim()&&v.length<=80&&v!==word).slice(0,5):[];
    found.push({start,length:item.length,suggestions,language:item.language});
   }
   found.sort((a,b)=>a.start-b.start);
   let until=-1;issues=found.filter(i=>{if(i.start<until)return false;until=i.start+i.length;return true});
   checkedValue=snapshot;updateBadge(data.limited||offset>0);paint();
  }catch(error){
   if(disposed||current.signal.aborted||ticket!==serial)return;
   if(error?.status===429&&attempt===0){timer=setTimeout(()=>check(1),450);return}
   // Do not turn on a browser cloud spelling service as a fallback.
   clear();
  }finally{if(controller===current)controller=null}
 }
 function schedule(){
  if(disposed||composing)return;
  clearTimeout(timer);controller?.abort();controller=null;serial++;
  if(checkedValue!==textarea.value)clear();
  timer=setTimeout(()=>check(),debounce);
 }
 const onInput=()=>{if(dialog)closeDialog();schedule()};
 const onCompositionStart=()=>{composing=true;clearTimeout(timer);controller?.abort();clear()};
 const onCompositionEnd=()=>{composing=false;schedule()};
 const onVisibility=()=>{if(document.hidden){clearTimeout(timer);controller?.abort()}else schedule()};
 textarea.addEventListener('input',onInput);textarea.addEventListener('compositionstart',onCompositionStart);textarea.addEventListener('compositionend',onCompositionEnd);textarea.addEventListener('scroll',syncGeometry,{passive:true});
 document.addEventListener('visibilitychange',onVisibility);window.addEventListener('resize',syncGeometry,{passive:true});
 const resize=typeof ResizeObserver==='function'?new ResizeObserver(syncGeometry):null;resize?.observe(textarea);resize?.observe(parent);
 let removal; if(typeof MutationObserver==='function'){removal=new MutationObserver(()=>{if(!textarea.isConnected)dispose();else syncGeometry()});removal.observe(parent,{attributes:true,childList:true});}
 function dispose(){
  if(disposed)return;disposed=true;clearTimeout(timer);controller?.abort();resize?.disconnect();removal?.disconnect();closeDialog();
  textarea.removeEventListener('input',onInput);textarea.removeEventListener('compositionstart',onCompositionStart);textarea.removeEventListener('compositionend',onCompositionEnd);textarea.removeEventListener('scroll',syncGeometry);
  document.removeEventListener('visibilitychange',onVisibility);window.removeEventListener('resize',syncGeometry);
  mirror.remove();badge.remove();for(const [name,value] of attrs){if(value===null)textarea.removeAttribute(name);else textarea.setAttribute(name,value)}
  if(changedPosition&&parent.style.position==='relative')parent.style.position=oldPosition;
  mounted.delete(textarea);ignored.clear();issues=[];checkedValue=null;
 }
 const handle={update:schedule,dispose};mounted.set(textarea,handle);schedule();return handle;
}
window.StudioSpellcheck={mount};
})();
