
/* Conversation jump-to-latest: independent mounted view, no new requests. */
(()=>{
 'use strict';
 const mounted=new WeakMap();
 const SHOW_DISTANCE=120,HIDE_DISTANCE=72,MIN_VIEW_HEIGHT=84;
 function mount(log,main){
  if(!(log instanceof HTMLElement)||!(main instanceof HTMLElement))return {update(){},dispose(){}};
  if(mounted.has(log))return mounted.get(log);
  const reduce=matchMedia('(prefers-reduced-motion: reduce)');
  const button=document.createElement('button');button.type='button';
  button.className='ghost chat-scroll-jump';
  button.setAttribute('aria-label','Перейти к последнему сообщению');button.title='К последнему сообщению';
  button.setAttribute('aria-hidden','true');button.tabIndex=-1;button.inert=true;
  const svg=document.createElementNS('http://www.w3.org/2000/svg','svg');
  svg.setAttribute('viewBox','0 0 24 24');svg.setAttribute('fill','none');svg.setAttribute('stroke','currentColor');svg.setAttribute('stroke-width','1.8');svg.setAttribute('aria-hidden','true');
  const path=document.createElementNS('http://www.w3.org/2000/svg','path');path.setAttribute('d','M12 5v13m-5-5 5 5 5-5');path.setAttribute('stroke-linecap','round');path.setAttribute('stroke-linejoin','round');svg.append(path);
  const dots=document.createElement('span');dots.className='chat-scroll-dots';dots.setAttribute('aria-hidden','true');
  for(let i=0;i<3;i++){const dot=document.createElement('i');dots.append(dot)}
  button.append(svg,dots);main.classList.add('chat-scroll-host');main.append(button);
  let frame=0,visible=false,pending=false,unread=false,countChanged=false,lastCount=null,disposed=false;
  const distance=()=>Math.max(0,log.scrollHeight-log.scrollTop-log.clientHeight);
  function paint(){
   frame=0;if(disposed||!log.isConnected||!button.isConnected)return;
   const away=distance();
   if(countChanged&&away>HIDE_DISTANCE)unread=true;countChanged=false;
   if(away<HIDE_DISTANCE)unread=false;
   const show=log.clientHeight>=MIN_VIEW_HEIGHT&&(visible?away>=HIDE_DISTANCE:away>SHOW_DISTANCE);
   if(show){
    // Position relative to the scroll viewport, not bottom of the composer.
    button.style.left=(log.offsetLeft+log.clientWidth/2)+'px';
    button.style.top=(log.offsetTop+log.clientHeight-12)+'px';
   }
   if(show!==visible){
    visible=show;
    if(!show&&document.activeElement===button){if(!log.hasAttribute('tabindex'))log.tabIndex=-1;log.focus({preventScroll:true})}
    button.classList.toggle('visible',show);button.setAttribute('aria-hidden',String(!show));button.inert=!show;button.tabIndex=show?0:-1;
   }
   const state=show?(pending?'pending':unread?'unread':'idle'):'idle';button.dataset.state=state;
   const label='Перейти к последнему сообщению'+(state==='pending'?' · готовится ответ':state==='unread'?' · есть новый ответ':'');
   if(button.getAttribute('aria-label')!==label){button.setAttribute('aria-label',label);button.title=label}
  }
  function schedule(){if(!frame&&!disposed)frame=requestAnimationFrame(paint)}
  function update({count,pending:busy}={}){
   if(disposed)return;pending=Boolean(busy);
   if(Number.isSafeInteger(count)&&count>=0){if(lastCount!==null&&count>lastCount)countChanged=true;else if(lastCount!==null&&count<lastCount){unread=false;countChanged=false}lastCount=count}
   schedule();
  }
  button.addEventListener('click',()=>{
   if(!visible)return;
   try{log.scrollTo({top:log.scrollHeight,behavior:reduce.matches?'instant':'smooth'})}catch{log.scrollTop=log.scrollHeight}
   schedule();
  });
  log.addEventListener('scroll',schedule,{passive:true});
  log.addEventListener('load',schedule,true);
  window.addEventListener('resize',schedule,{passive:true});
  window.visualViewport?.addEventListener('resize',schedule,{passive:true});
  const resize=typeof ResizeObserver==='function'?new ResizeObserver(schedule):null;resize?.observe(log);resize?.observe(main);
  const children=typeof MutationObserver==='function'?new MutationObserver(schedule):null;children?.observe(log,{childList:true});
  const api={update,dispose(){
   if(disposed)return;disposed=true;if(frame)cancelAnimationFrame(frame);frame=0;
   resize?.disconnect();children?.disconnect();log.removeEventListener('scroll',schedule);log.removeEventListener('load',schedule,true);
   window.removeEventListener('resize',schedule);window.visualViewport?.removeEventListener('resize',schedule);
   button.remove();main.classList.remove('chat-scroll-host');mounted.delete(log);
  }};
  mounted.set(log,api);schedule();return api;
 }
 window.StudioChatScroll={mount};
})();

/* Progressive chat output: immediate content, paint-only reveal and bounded scroll following. */
(()=>{
'use strict';
const bodies=new WeakMap(),logs=new WeakMap(),reduced=matchMedia('(prefers-reduced-motion: reduce)');
function motionEnabled(){
 const h=document.documentElement;
 return !document.hidden&&!reduced.matches&&!h.classList.contains('motion-off')&&!['off','reduced'].includes(h.dataset.motion);
}
const distance=log=>Math.max(0,log.scrollHeight-log.scrollTop-log.clientHeight);
function scrollState(log){
 let state=logs.get(log);if(state)return state;
 state={frame:0,following:false,start:0,pauseUntil:0};logs.set(log,state);
 const pause=()=>{state.pauseUntil=performance.now()+550;state.following=false;if(state.frame)cancelAnimationFrame(state.frame);state.frame=0};
 log.addEventListener('wheel',pause,{passive:true});log.addEventListener('touchstart',pause,{passive:true});
 log.addEventListener('pointerdown',pause,{passive:true});
 log.addEventListener('keydown',e=>{if(['ArrowUp','ArrowDown','PageUp','PageDown','Home','End',' '].includes(e.key))pause()});
 return state;
}
function follow(log,near){
 if(!log?.isConnected)return;
 const s=scrollState(log);
 if(!near&&!s.following)return;
 if(performance.now()<s.pauseUntil)return;
 if(!motionEnabled()){if(s.frame)cancelAnimationFrame(s.frame);s.frame=0;s.following=false;log.scrollTop=log.scrollHeight;return}
 s.following=true;
 if(s.frame)return;
 const frame=now=>{
  s.frame=0;
  if(!log.isConnected||!s.following||now<s.pauseUntil){s.following=false;return}
  const rest=distance(log);
  // Keep the latest text readable without repeatedly restarting native smooth scrolling.
  if(rest<1||now-s.start>200){log.scrollTop=log.scrollHeight;s.following=false;return}
  log.scrollTop+=Math.max(1,rest*.34);s.frame=requestAnimationFrame(frame);
 };
 s.start=performance.now();s.frame=requestAnimationFrame(frame);
}
function cancelFollow(log){
 const s=logs.get(log);if(!s)return;
 if(s.frame)cancelAnimationFrame(s.frame);s.frame=0;s.following=false;
}
function hasSelection(body){
 const selection=window.getSelection();
 return !!selection&&!selection.isCollapsed&&(body.contains(selection.anchorNode)||body.contains(selection.focusNode));
}
function settle(span,body){
 if(!span.isConnected||span.parentNode!==body)return;
 if(hasSelection(body)){span.classList.remove('studio-stream-chunk');return}
 const text=span.textContent,prev=span.previousSibling,next=span.nextSibling;
 if(prev?.nodeType===Node.TEXT_NODE){prev.appendData(text);span.remove();if(next?.nodeType===Node.TEXT_NODE&&next.parentNode===body){prev.appendData(next.data);next.remove()}}
 else span.replaceWith(document.createTextNode(text));
}
function write(body,value,log,near){
 if(!body)return false;
 const text=String(value??''),previous=body.textContent;
 if(previous===text)return false;
 const animate=motionEnabled(),append=text.startsWith(previous),delta=append?text.slice(previous.length):text;
 if(!append){body.textContent=text}
 else if(delta){
  if(animate&&delta.length<=1200){
   const state=bodies.get(body)||{active:new Set()};bodies.set(body,state);
   // Limit simultaneous inline fades even when a provider emits very small chunks.
   if(!hasSelection(body))for(const old of state.active){if(state.active.size<8)break;state.active.delete(old);settle(old,body)}
   const span=document.createElement('span');span.className='studio-stream-chunk';span.textContent=delta;body.append(span);state.active.add(span);
   let done=false;const complete=()=>{if(done)return;done=true;state.active.delete(span);settle(span,body)};
   span.addEventListener('animationend',complete,{once:true});setTimeout(complete,235);
  }else if(body.lastChild?.nodeType===Node.TEXT_NODE)body.lastChild.appendData(delta);
  else body.append(document.createTextNode(delta));
 }
 // No visibility delays: the new suffix is in the DOM before the next animation frame.
 follow(log,near);return true;
}
function decorate(item,replacesLive=false){
 if(!item||!item.classList.contains('assistant'))return;
 item.classList.add('studio-chat-new-result');
 if(replacesLive)item.classList.add('studio-chat-finalized');
}
window.StudioChatStreamMotion={write,follow,cancelFollow,decorate};
})();
