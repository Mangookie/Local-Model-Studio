(()=>{
'use strict';
const mounted=new WeakMap(),MAX=6000;
const el=(tag,cls,text)=>{const node=document.createElement(tag);if(cls)node.className=cls;if(text!==undefined)node.textContent=text;return node};
const button=(text,cls)=>{const node=el('button',cls,text);node.type='button';return node};
const copiedStyles=['fontFamily','fontSize','fontWeight','fontStyle','fontVariant','letterSpacing','lineHeight','wordSpacing','textIndent','textTransform','textAlign','direction','tabSize','paddingTop','paddingRight','paddingBottom','paddingLeft','borderTopWidth','borderRightWidth','borderBottomWidth','borderLeftWidth','borderRadius','overflowWrap','wordBreak','whiteSpace'];
const wordChar=/[\p{L}\p{M}\p{N}_@'’\-]/u;
// Shift unchanged spans on edits; drop only affected words or words whose boundaries changed.
function remapIssues(issues,before,after){
 if(before===after)return issues;
 let prefix=0,suffix=0;while(prefix<before.length&&prefix<after.length&&before[prefix]===after[prefix])prefix++;
 while(suffix<before.length-prefix&&suffix<after.length-prefix&&before[before.length-1-suffix]===after[after.length-1-suffix])suffix++;
 const delta=after.length-before.length,oldEnd=before.length-suffix;
 return issues.flatMap(i=>{
  const end=i.start+i.length,start=end<=prefix?i.start:i.start>=oldEnd?i.start+delta:-1;
  if(start<0||after.slice(start,start+i.length)!==before.slice(i.start,end))return [];
  if(wordChar.test(after[start-1]||'')!==wordChar.test(before[i.start-1]||'')||wordChar.test(after[start+i.length]||'')!==wordChar.test(before[end]||''))return [];
  return [{...i,start}];
 });
}
function mount(textarea,{api,statusHost,debounce=210}={}){
 if(!textarea||typeof api!=='function')return {update(){},dispose(){}};
 if(mounted.has(textarea))return mounted.get(textarea);
 const parent=textarea.parentElement;if(!parent)return {update(){},dispose(){}};
 const oldPosition=parent.style.position,changedPosition=getComputedStyle(parent).position==='static';
 if(changedPosition)parent.style.position='relative';
 const attrs=['spellcheck','autocorrect','autocapitalize'].map(name=>[name,textarea.getAttribute(name)]);
 textarea.setAttribute('spellcheck','false');textarea.setAttribute('autocorrect','off');
 const mirror=el('div','studio-spell-mirror');mirror.setAttribute('aria-hidden','true');parent.append(mirror);
 const badge=button('!','ghost studio-spell-status');badge.setAttribute('aria-haspopup','dialog');badge.setAttribute('aria-expanded','false');
 (statusHost||parent).append(badge);
 let timer=0,controller=null,disposed=false,composing=false,checkedValue=null,issues=[],ignored=new Set(),dialog=null,serial=0,queued=false,limited=false,applying=false,focusIssue=null,anchor=null;
 function placeDialog(){
  if(!dialog?.open)return;
  if(!badge.isConnected||!textarea.getBoundingClientRect().width)return closeDialog();
  const r=badge.getBoundingClientRect(),width=Math.min(focusIssue?310:410,innerWidth-24),point=anchor||{x:r.left,y:r.top};
  dialog.style.width=width+'px';dialog.style.left=Math.max(12,Math.min(innerWidth-width-12,point.x))+'px';
  const above=point.y-12,below=innerHeight-(anchor?point.y:r.bottom)-12;
  const upward=above>=Math.min(250,below)||above>below;
  const space=Math.max(100,upward?above-6:below-8);
  dialog.style.maxHeight=Math.min(450,space,innerHeight-24)+'px';
  const h=dialog.getBoundingClientRect().height,top=upward?point.y-h-8:(anchor?point.y:r.bottom)+8;
  dialog.style.top=Math.max(12,Math.min(innerHeight-h-12,top))+'px';
 }
 function syncGeometry(){
  if(disposed||!textarea.isConnected)return;
  const r=textarea.getBoundingClientRect(),p=parent.getBoundingClientRect(),style=getComputedStyle(textarea);
  const main=parent.closest('.chat-main'),boundary=main?.getBoundingClientRect().left??0;badge.dataset.placement=p.left-Math.max(0,boundary)>=48?'side':'above';if(statusHost)statusHost.dataset.placement=badge.dataset.placement;
  mirror.hidden=!issues.length||r.width<=0||r.height<=0||style.display==='none'||style.visibility==='hidden';
  if(mirror.hidden){if(dialog)closeDialog();return}
  for(const name of copiedStyles)mirror.style[name]=style[name];
  mirror.style.left=(r.left-p.left-parent.clientLeft+parent.scrollLeft)+'px';mirror.style.top=(r.top-p.top-parent.clientTop+parent.scrollTop)+'px';
  mirror.style.width=(textarea.clientWidth+parseFloat(style.borderLeftWidth||0)+parseFloat(style.borderRightWidth||0))+'px';
  mirror.style.height=(textarea.clientHeight+parseFloat(style.borderTopWidth||0)+parseFloat(style.borderBottomWidth||0))+'px';
  mirror.scrollTop=textarea.scrollTop;mirror.scrollLeft=textarea.scrollLeft;
  if(dialog&&!anchor)placeDialog();
 }
 function updateBadge(){
  badge.dataset.empty=String(!issues.length);badge.disabled=!issues.length;badge.tabIndex=issues.length?0:-1;
  badge.setAttribute('aria-label',issues.length?'Орфография: '+issues.length+' · Показать подсказки':'Нет ошибок орфографии');
  badge.setAttribute('aria-hidden',String(!issues.length));
  badge.title=(limited?'Проверена только часть длинного запроса. ':'')+'Орфография · '+issues.length;
 }
 function paint(){
  mirror.replaceChildren();let offset=0;const text=textarea.value;
  if(checkedValue!==text){mirror.hidden=true;return}
  for(const issue of issues){
   mirror.append(document.createTextNode(text.slice(offset,issue.start)));const mark=el('span','studio-spell-error',text.slice(issue.start,issue.start+issue.length));
   mark.dataset.start=String(issue.start);mirror.append(mark);offset=issue.start+issue.length;
  }
  mirror.append(document.createTextNode(text.slice(offset)+'\u200b'));syncGeometry();
 }
 function clear(){checkedValue=textarea.value;issues=[];limited=false;mirror.replaceChildren();mirror.hidden=true;updateBadge();closeDialog();}
 function closeDialog(restoreFocus=false){if(!dialog)return;const d=dialog;dialog=null;focusIssue=null;anchor=null;badge.setAttribute('aria-expanded','false');if(d.open)d.close();window.StudioModalMotion.remove(d);if(restoreFocus&&textarea.isConnected)textarea.focus();}
 function renderDialog(){
  if(!dialog)return;
  if(checkedValue!==textarea.value)return closeDialog();
  const selected=focusIssue===null?issues:issues.filter(i=>i.start===focusIssue);
  if(!selected.length)return closeDialog();
  const d=dialog,snapshot=checkedValue,oldScroll=d.scrollTop;
  d.replaceChildren();
  const head=el('div','chat-dialog-head studio-spell-heading'),intro=el('div');
  intro.append(el('h3',null,focusIssue===null?'Орфография · '+issues.length:'Исправить слово'),el('p',null,'Локальные словари RU / EN. Замена только по нажатию.'));
  const close=button('×','ghost chat-dialog-close');close.setAttribute('aria-label',(globalThis.StudioI18n?.t('Закрыть подсказки')??'Закрыть подсказки'));close.onclick=()=>closeDialog(true);head.append(intro,close);d.append(head);
  function apply(replacements){
   if(textarea.value!==snapshot){closeDialog();schedule();return}
   const previous=snapshot,from=focusIssue;
   let retained=issues.slice(),text=snapshot;
   for(const {issue,replacement} of [...replacements].sort((a,b)=>b.issue.start-a.issue.start)){
    const end=issue.start+issue.length,shift=replacement.length-issue.length;
    text=text.slice(0,issue.start)+replacement+text.slice(end);
    retained=retained.filter(i=>i.start!==issue.start).map(i=>i.start>=end?{...i,start:i.start+shift}:i);
   }
   if(previous===text)return;
   applying=true;
   // setRangeText preservers native editing semantics and caret without replacing the textarea.
   for(const {issue,replacement} of [...replacements].sort((a,b)=>b.issue.start-a.issue.start))textarea.setRangeText(replacement,issue.start,issue.start+issue.length,'preserve');
   checkedValue=textarea.value;issues=retained;updateBadge();paint();
   textarea.dispatchEvent(new Event('input',{bubbles:true}));applying=false;
   if(from!==null||!issues.length){closeDialog(true)}else renderDialog();
  }
  const available=selected.filter(i=>i.suggestions.length);
  if(focusIssue===null&&available.length>1){
   const all=button('Применить первые подсказки ('+available.length+')','ghost studio-spell-all');
   all.title='Применить первый вариант локального словаря для всех предложенных исправлений';
   all.onclick=()=>apply(available.map(issue=>({issue,replacement:issue.suggestions[0]})));d.append(all);
  }
  const list=el('div','studio-spell-list');
  for(const issue of selected.slice(0,350)){
   const word=snapshot.slice(issue.start,issue.start+issue.length),row=el('section','studio-spell-row'),label=el('div','studio-spell-word');
   label.append(el('strong',null,word),el('small',null,issue.language==='ru'?'Русский':'English'));row.append(label);
   const actions=el('div','studio-spell-suggestions');
   for(const suggestion of issue.suggestions){const b=button(suggestion,'ghost small-button studio-spell-suggestion');b.onclick=()=>apply([{issue,replacement:suggestion}]);actions.append(b)}
   if(!issue.suggestions.length)actions.append(el('small',null,'Нет готового варианта'));
   const ignore=button((globalThis.StudioI18n?.t('Пропустить')??'Пропустить'),'ghost small-button studio-spell-ignore');ignore.onclick=()=>{
    ignored.add(issue.language+':'+word);issues=issues.filter(x=>!(x.language===issue.language&&snapshot.slice(x.start,x.start+x.length)===word));updateBadge();paint();if(dialog)renderDialog();
   };actions.append(ignore);row.append(actions);list.append(row);
  }
  d.append(list);d.scrollTop=oldScroll;placeDialog();
 }
 function showDialog(start=null,point=null){
  if(!issues.length||checkedValue!==textarea.value)return;
  if(dialog&&start===null&&focusIssue===null){closeDialog(true);return}
  closeDialog();focusIssue=start;anchor=point;
  const d=el('dialog','studio-spell-dialog');dialog=d;d.setAttribute('aria-label',(globalThis.StudioI18n?.t('Локальная проверка орфографии')??'Локальная проверка орфографии'));d.setAttribute('aria-modal','false');document.body.append(d);
  badge.setAttribute('aria-expanded','true');
  d.addEventListener('keydown',e=>{if(e.key==='Escape'){e.preventDefault();closeDialog(true)}});
  if(typeof d.show==='function'){d.show();renderDialog();d.querySelector('.chat-dialog-close')?.focus();placeDialog()}else closeDialog();
 }
 badge.onclick=()=>showDialog();
 function onContextMenu(e){
  if(checkedValue!==textarea.value||mirror.hidden)return;
  const bounds=textarea.getBoundingClientRect();if(e.clientX<bounds.left||e.clientX>bounds.right||e.clientY<bounds.top||e.clientY>bounds.bottom)return;
  const mark=[...mirror.querySelectorAll('.studio-spell-error')].find(m=>[...m.getClientRects()].some(r=>e.clientX>=r.left&&e.clientX<=r.right&&e.clientY>=r.top-2&&e.clientY<=r.bottom+3));
  if(!mark)return; // Keep ordinary browser context menus on unmarked text.
  e.preventDefault();showDialog(Number(mark.dataset.start),{x:e.clientX,y:e.clientY});
 }
 const onOutside=e=>{if(dialog&&!dialog.contains(e.target)&&!badge.contains(e.target))closeDialog()};
 const onEscape=e=>{if(dialog&&e.key==='Escape'){e.preventDefault();closeDialog(true)}};
 function acceptReply(data,snapshot,text,offset){
  if(!data||!Array.isArray(data.errors))throw Error('Недоступно');
  const found=[];for(const item of data.errors.slice(0,350)){
   if(!Number.isSafeInteger(item.start)||!Number.isSafeInteger(item.length)||item.start<0||item.length<1||item.start+item.length>text.length||!['ru','en'].includes(item.language))continue;
   const start=offset+item.start,word=snapshot.slice(start,start+item.length);if(ignored.has(item.language+':'+word))continue;
   const suggestions=Array.isArray(item.suggestions)?item.suggestions.filter(v=>typeof v==='string'&&v.trim()&&v.length<=80&&v!==word).slice(0,5):[];
   found.push({start,length:item.length,suggestions,language:item.language});
  }
  found.sort((a,b)=>a.start-b.start);let until=-1;return found.filter(i=>{if(i.start<until)return false;until=i.start+i.length;return true});
 }
 async function check(attempt=0){
  if(disposed||composing||!textarea.isConnected||document.hidden)return;
  if(controller){queued=true;return}
  const snapshot=textarea.value;
  if(!/\p{L}/u.test(snapshot)){clear();return}
  let offset=Math.max(0,snapshot.length-MAX);if(offset&&/\p{L}/u.test(snapshot[offset-1])&&/\p{L}/u.test(snapshot[offset])){const m=/\s/.exec(snapshot.slice(offset,offset+80));offset+=m?m.index+1:80}
  const text=snapshot.slice(offset),ticket=serial,current=new AbortController();controller=current;queued=false;
  try{
   const data=await api('/spellcheck',{method:'POST',body:JSON.stringify({text}),signal:current.signal});
   if(disposed||current.signal.aborted||composing)return;
   let found=acceptReply(data,snapshot,text,offset);
   // A check may finish while the user continues typing. Keep verified,
   // unaffected findings and immediately schedule the latest draft instead of cancelling COM.
   if(snapshot!==textarea.value){found=remapIssues(found,snapshot,textarea.value);queued=true}
   checkedValue=textarea.value;issues=found;limited=!!data.limited||offset>0;updateBadge();paint();if(dialog)renderDialog();
  }catch(error){
   if(disposed||current.signal.aborted)return;
   if(error?.status===429&&attempt===0){clearTimeout(timer);timer=setTimeout(()=>check(1),200)}
   // Do not turn on a browser cloud spelling service or clear known errors on transient failure.
  }finally{
   if(controller===current)controller=null;
   if(!disposed&&!composing&&(queued||ticket!==serial)){queued=false;clearTimeout(timer);timer=setTimeout(()=>check(),Math.min(80,debounce))}
  }
 }
 function schedule(){
  if(disposed||composing)return;clearTimeout(timer);serial++;
  const current=textarea.value;
  if(checkedValue!==current){issues=checkedValue===null?[]:remapIssues(issues,checkedValue,current);checkedValue=current;updateBadge();paint()}
  if(controller){queued=true;return}
  timer=setTimeout(()=>check(),debounce);
 }
 const onInput=()=>{if(dialog&&!applying)closeDialog();schedule()};
 const onCompositionStart=()=>{composing=true;clearTimeout(timer);closeDialog()};
 const onCompositionEnd=()=>{composing=false;schedule()};
 const onVisibility=()=>{if(document.hidden){clearTimeout(timer);closeDialog()}else schedule()};
 const onResize=()=>{syncGeometry();placeDialog()};
 textarea.addEventListener('input',onInput);textarea.addEventListener('compositionstart',onCompositionStart);textarea.addEventListener('compositionend',onCompositionEnd);textarea.addEventListener('scroll',syncGeometry,{passive:true});textarea.addEventListener('contextmenu',onContextMenu);
 document.addEventListener('visibilitychange',onVisibility);document.addEventListener('pointerdown',onOutside,true);document.addEventListener('keydown',onEscape);window.addEventListener('resize',onResize,{passive:true});
 const resize=typeof ResizeObserver==='function'?new ResizeObserver(syncGeometry):null;resize?.observe(textarea);resize?.observe(parent);
 let removal;if(typeof MutationObserver==='function'){removal=new MutationObserver(()=>{if(!textarea.isConnected)dispose();else syncGeometry()});removal.observe(parent,{attributes:true,childList:true})}
 function dispose(){
  if(disposed)return;disposed=true;clearTimeout(timer);controller?.abort();resize?.disconnect();removal?.disconnect();closeDialog();
  textarea.removeEventListener('input',onInput);textarea.removeEventListener('compositionstart',onCompositionStart);textarea.removeEventListener('compositionend',onCompositionEnd);textarea.removeEventListener('scroll',syncGeometry);textarea.removeEventListener('contextmenu',onContextMenu);
  document.removeEventListener('visibilitychange',onVisibility);document.removeEventListener('pointerdown',onOutside,true);document.removeEventListener('keydown',onEscape);window.removeEventListener('resize',onResize);
  mirror.remove();badge.remove();for(const [name,value] of attrs){if(value===null)textarea.removeAttribute(name);else textarea.setAttribute(name,value)}
  if(changedPosition&&parent.style.position==='relative')parent.style.position=oldPosition;
  mounted.delete(textarea);ignored.clear();issues=[];checkedValue=null;
 }
 const handle={update:schedule,dispose};mounted.set(textarea,handle);updateBadge();schedule();return handle;
}
window.StudioSpellcheck={mount};
})();