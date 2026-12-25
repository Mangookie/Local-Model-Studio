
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
