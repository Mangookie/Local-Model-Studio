/* The standalone task is laid out like Chat & Code. Existing controls, job
 * state, listeners and result renderer are moved as nodes, never cloned. */
(function(global){
'use strict';
const mounted=new WeakMap();
const tr=(s)=>global.StudioI18n?.t?.(s)??s;
const el=(tag,cls,text)=>{const n=document.createElement(tag);if(cls)n.className=cls;if(text!==undefined)n.textContent=text;return n};
function mount(shell,{resources}={}){
 if(!shell||mounted.has(shell))return mounted.get(shell)||null;
 const hero=shell.querySelector(':scope > .agent-hero'),history=shell.querySelector(':scope > .task-resume-panel'),columns=shell.querySelector(':scope > .agent-columns'),settings=columns?.querySelector('.agent-compose'),results=columns?.querySelector('.agent-results'),prompt=settings?.querySelector('textarea'),promptField=prompt?.closest('.field'),actions=settings?.querySelector('.agent-actions'),info=settings?.querySelector('.agent-info'),back=hero?.querySelector('.agent-dialog-return'),resultHead=results?.querySelector('.agent-result-head'),badge=resultHead?.querySelector('.badge');
 if(!hero||!history||!columns||!settings||!results||!promptField||!actions||!info||!back||!badge)return null;
 shell.classList.add('agent-task-studio');
 const rail=el('aside','agent-task-rail'),main=el('section','agent-task-main chat-main'),toolbar=el('header','agent-task-toolbar'),identity=el('div','agent-task-identity'),controls=el('div','agent-task-toolbar-actions'),toggle=el('button','ghost agent-task-rail-toggle',tr('Настройки')),composer=el('section','agent-task-composer chat-composer');
 rail.id='agent-task-rail';rail.setAttribute('aria-label',tr('История задач')+' · '+tr('Настройки'));toggle.type='button';toggle.setAttribute('aria-controls',rail.id);
 const mark=hero.querySelector('.agent-brand');if(mark)identity.append(mark);
 const title=el('div','agent-task-title');title.append(el('h2','',tr('Отдельная задача')),el('small','',tr('Локальный агент')));identity.append(title);
 const backText=back.querySelector('span:last-child');if(backText){back.setAttribute('aria-label',back.textContent.trim());backText.textContent=tr('Диалог')}back.title=tr('Вернуться к диалогу агента');
 controls.append(toggle,badge,back);toolbar.append(identity,controls);resultHead.hidden=true;
 promptField.classList.add('agent-task-prompt-field');prompt.rows=2;composer.append(promptField,actions);
 const resizePrompt=()=>{prompt.style.height='auto';prompt.style.height=Math.min(160,Math.max(58,prompt.scrollHeight))+'px'};prompt.addEventListener('input',resizePrompt);requestAnimationFrame(resizePrompt);
 const run=actions.querySelector('.agent-run'),stop=actions.querySelector('.agent-stop');for(const b of [run,stop])if(b){const name=b.textContent.trim();b.title=name;b.setAttribute('aria-label',name)}
 results.setAttribute('aria-label',tr('Результат задачи'));results.tabIndex=0;results.classList.add('conversation-log');
 const answer=results.querySelector('.agent-answer'),trace=results.querySelector('.agent-trace'),sources=results.querySelector('.agent-sources');
 const empty=el('div','chat-empty agent-task-welcome'),user=el('article','conversation-message user agent-task-user'),generating=el('div','generating agent-task-generating');
 empty.append(el('h2','',tr('Какую задачу выполним?')));generating.setAttribute('role','status');generating.append(el('span','spinner'),el('span','',tr('Агент работает…')));
 let shownPrompt=null,shownModel=null,shownKind=null;
 function presentResult(state,{modelLabel,userMathContent,copyButton}={}){
  const request=state?.job?.request,submitted=typeof request?.prompt==='string'?request.prompt.trim():'',kind=state?.result?'result':state?.pending?'working':submitted?'submitted':'empty';
  const modelText=typeof request?.model==='string'?(modelLabel?.(request.model)||request.model):tr('Локальный агент');const count=(submitted?1:0)+(kind==='result'||kind==='working'?1:0);
  if(results.dataset.messages!==String(count)){global.StudioWelcomeAtmosphere?.beforeRender(results,{messages:count?Array(count).fill(null):[]});results.dataset.messages=String(count)}
  if(submitted){if(shownPrompt!==submitted||!user.isConnected){const head=el('div','message-head');head.append(el('strong','',tr('Запрос задачи')));if(copyButton){const a=el('div','message-actions');a.append(copyButton(submitted));head.append(a)}user.replaceChildren(head,userMathContent?userMathContent(submitted):el('div','user-content',submitted));shownPrompt=submitted}if(user.parentNode!==results)answer.before(user)}else{user.remove();shownPrompt=null}
  if(kind==='empty'){if(empty.parentNode!==results)results.prepend(empty)}else empty.remove();
  if(kind==='working'){if(generating.parentNode!==results)answer.before(generating);generating.lastElementChild.textContent=state.status||tr('Агент работает…')}else generating.remove();
  answer.classList.toggle('conversation-message',kind==='result');answer.classList.toggle('assistant',kind==='result');answer.hidden=kind!=='result';trace.hidden=!trace.childElementCount;sources.hidden=!sources.childElementCount;
  if(kind==='result'){
   let head=answer.querySelector(':scope > .agent-task-message-head');if(!head){head=el('div','message-head agent-task-message-head');head.append(el('div','message-avatar','✳'),el('strong','',modelText));answer.prepend(head)}else if(shownModel!==modelText)head.lastElementChild.textContent=modelText;
   const actions=answer.querySelector(':scope > .result-actions');actions?.classList.add('message-actions','assistant-result-actions');shownModel=modelText;
  }
  if(kind!==shownKind){shownKind=kind;global.StudioWelcomeAtmosphere?.refresh?.()}
 }

 const model=settings.querySelector('select'),modelStatus=el('span','agent-task-model-status');modelStatus.setAttribute('aria-hidden','true');actions.prepend(modelStatus);
 const modelObserver=new MutationObserver(()=>{modelStatus.textContent=model?.selectedOptions?.[0]?.textContent||tr('Модель агента')});if(model)modelObserver.observe(model,{childList:true,subtree:true});const paintModel=()=>{modelStatus.textContent=model?.selectedOptions?.[0]?.textContent||tr('Модель агента')};model?.addEventListener('change',paintModel);paintModel();
 rail.append(history,settings);const originalParent=resources?.parentNode,originalNext=resources?.nextSibling;
 if(resources)rail.append(resources);
 info.classList.add('agent-task-status');main.append(toolbar,results,info,composer);shell.replaceChildren(rail,main);
 const media=matchMedia('(max-width:900px)');let open=!media.matches,disposed=false;
 function setOpen(value){open=!!value;shell.classList.toggle('task-rail-open',open);toggle.setAttribute('aria-expanded',String(open));rail.inert=!open;rail.setAttribute('aria-hidden',String(!open))}
 const onResize=()=>setOpen(!media.matches);const onKey=e=>{if(e.key==='Escape'&&open&&media.matches){setOpen(false);toggle.focus()}else if(e.key==='Enter'&&(e.ctrlKey||e.metaKey)&&e.target===prompt&&!run?.disabled){e.preventDefault();run?.click()}};
 const onClick=e=>{if(media.matches&&open&&!rail.contains(e.target)&&!toggle.contains(e.target))setOpen(false)};
 toggle.onclick=()=>setOpen(!open);media.addEventListener('change',onResize);shell.addEventListener('keydown',onKey);shell.addEventListener('pointerdown',onClick);setOpen(open);
 const dispose=()=>{if(disposed)return;disposed=true;media.removeEventListener('change',onResize);shell.removeEventListener('keydown',onKey);shell.removeEventListener('pointerdown',onClick);model?.removeEventListener('change',paintModel);prompt.removeEventListener('input',resizePrompt);modelObserver.disconnect();if(resources&&rail.contains(resources)&&originalParent?.isConnected){if(originalNext?.parentNode===originalParent)originalParent.insertBefore(resources,originalNext);else originalParent.append(resources)}mounted.delete(shell)};
 const handle={dispose,setOpen,presentResult};mounted.set(shell,handle);return handle;
}
global.StudioAgentTaskStyle=Object.freeze({mount});
})(typeof window==='undefined'?globalThis:window);
