(()=>{
'use strict';
const ACTIONS={idle:'Покой',thinking:'Размышление',working:'Выполнение',success:'Успех',error:'Ошибка',recording:'Запись речи'};
const BUILTINS={orbit:'Орбита',lumen:'Люмен',crystal:'Кристалл',spark:'Искра',pixelCat:'Пиксельный кот',pixelFox:'Пиксельный лис',pixelBot:'Мини-робот',pixelSlime:'Слизень',pixelGhost:'Привидение'};
const POSITIONS={right:'Справа сверху',left:'Слева сверху',center:'В центре экрана',custom:'Свободная позиция'};
const reduced=matchMedia('(prefers-reduced-motion: reduce)'),urls=new Map(),drafts=new Map();
let state=null,loading=null,epoch=0,busy=false,editor=null,companion=null,action='idle',actionTimer=0,previewAction='idle',drag=null,suppressClick=false,flinging=false,flightAnimation=null;
const el=(tag,cls='',text='')=>{const n=document.createElement(tag);if(cls)n.className=cls;if(text)n.textContent=text;return n};
const btn=(text,onClick,cls='ghost persona-button')=>{const b=el('button',cls,text);b.type='button';b.addEventListener('click',onClick);return b};
const field=(label,control)=>{const n=el('label','persona-field');n.append(el('span','persona-label',label),control);return n};
const selected=()=>state?.profiles?.find(p=>p.id===state.activeId);
const validAction=a=>Object.hasOwn(ACTIONS,a);
const apiContext=()=>editor?.ctx||companion?.ctx;
function note(message,isError=false){
 const target=editor?.root?.isConnected?editor.status:null;
 if(target){target.textContent=message;target.classList.toggle('persona-error',isError)}
 else apiContext()?.toast?.(message,isError);
}
function clearURLs(){
 for(const [k,v] of urls){URL.revokeObjectURL(v);urls.delete(k)}
}
function pruneURLs(){
 const active=new Set();for(const p of state?.profiles||[])for(const [a,asset] of Object.entries(p.assets||{}))active.add(p.id+':'+a+':'+asset.id);
 for(const [k,v] of urls)if(!active.has(k)){URL.revokeObjectURL(v);urls.delete(k)}
 if(urls.size>16){for(const [k,v] of urls){if(urls.size<=12)break;URL.revokeObjectURL(v);urls.delete(k)}}
}
async function load(ctx,force=false){
 if(state&&!force)return state;
 if(loading)return loading;
 const generation=epoch;const pending=(async()=>{const r=await ctx.api('/personas');if(!r||!Array.isArray(r.profiles)||!r.profiles.length||!Number.isSafeInteger(r.revision))throw Error('Не удалось загрузить персонажей.');
  if(generation!==epoch)throw Error('Сеанс завершён.');state=r;pruneURLs();return r})().finally(()=>{if(loading===pending)loading=null});loading=pending;
 return loading;
}
function updateCompanion(){
 const c=companion;if(!c?.root.isConnected)return;const p=selected();c.root.hidden=!p||!p.visible;if(!p){closePanel(c);return}
 c.name.textContent=p.name;c.status.textContent=ACTIONS[action];c.button.setAttribute('aria-label',p.name+'. '+ACTIONS[action]+'. Открыть меню спутника.');c.root.dataset.action=action;
 if(c.panelName)c.panelName.textContent=p.name;
 if(c.panelStatus)c.panelStatus.textContent=ACTIONS[action];
 if(!p.visible)closePanel(c);
 if(!drag&&!flinging)place(c.root,p);
 paintAvatar(c.avatar,p,action,c.ctx);
 if(c.panel&&!c.panel.hidden)placePanel(c);
}
function renderViews(){
 updateCompanion();if(editor?.root?.isConnected)draw(editor);
}
async function mutate(input,ctx=apiContext(),{redraw=true}={}){
 if(!ctx||!state||busy)throw Error('Дождитесь завершения сохранения.');
 busy=true;if(editor?.root?.isConnected)editor.root.classList.add('persona-saving');
 try{
  state=await ctx.api('/personas/change',{method:'POST',body:JSON.stringify({...input,revision:state.revision})});pruneURLs();
  if(redraw)renderViews();else updateCompanion();return state
 }catch(e){if(e.status===409){await load(ctx,true);renderViews()}throw e}
 finally{busy=false;if(editor?.root?.isConnected)editor.root.classList.remove('persona-saving')}
}
// Original, self-contained 16x16 pixel characters; each rectangle is an integer pixel block.
const PIXELS={
 pixelCat:{body:[
  [2,2,2,5,'ink'],[4,3,2,5,'ink'],[10,3,2,5,'ink'],[12,2,2,5,'ink'],
  [2,3,2,4,'base'],[4,4,2,3,'accent'],[10,4,2,3,'accent'],[12,3,2,4,'base'],
  [3,6,10,1,'ink'],[2,7,12,5,'ink'],[3,12,10,2,'ink'],
  [4,7,8,1,'light'],[3,8,10,4,'base'],[4,12,8,1,'shade'],
  [3,13,3,1,'shade'],[10,13,3,1,'shade'],[7,10,2,1,'accent'],
  [5,11,6,1,'light'],[1,9,2,1,'light'],[13,10,2,1,'light']
 ],eyes:[[5,9,1,2],[10,9,1,2]],colors:{ink:'#37304d',base:'#a69bd5',light:'#d7d0f0',shade:'#6b5c9b',accent:'#e9a6b6',eye:'#352840'}},
 pixelFox:{body:[
  [2,1,1,6,'ink'],[3,2,1,5,'ink'],[4,3,2,5,'ink'],[10,3,2,5,'ink'],[12,2,1,5,'ink'],[13,1,1,6,'ink'],
  [3,3,1,5,'base'],[4,4,2,4,'accent'],[10,4,2,4,'accent'],[12,3,1,5,'base'],
  [5,5,6,1,'ink'],[3,6,10,2,'ink'],[2,8,12,3,'ink'],[3,11,10,1,'ink'],[5,12,6,1,'ink'],[7,13,2,1,'ink'],
  [4,7,8,1,'light'],[3,8,10,3,'base'],[4,10,3,2,'cream'],[9,10,3,2,'cream'],[6,11,4,2,'cream'],[7,12,2,1,'ink'],[4,5,1,2,'base'],[11,5,1,2,'base'],
  [1,11,2,1,'shade'],[13,11,2,1,'shade']
 ],eyes:[[5,8,1,2],[10,8,1,2]],colors:{ink:'#4b2d2b',base:'#df905d',light:'#ffd2a0',shade:'#ad563d',accent:'#9a574c',cream:'#fff0df',eye:'#4b2d2b'}},
 pixelBot:{body:[
  [7,1,2,2,'ink'],[7,1,1,1,'accent'],[7,3,2,1,'light'],[4,4,8,1,'ink'],[3,5,10,8,'ink'],
  [2,7,2,4,'shade'],[12,7,2,4,'shade'],[4,5,8,1,'light'],[4,6,8,6,'base'],[5,7,6,4,'screen'],
  [5,11,6,1,'shade'],[5,13,2,1,'ink'],[9,13,2,1,'ink'],[7,12,2,1,'accent'],[4,6,1,1,'accent']
 ],eyes:[[6,8,1,2],[9,8,1,2]],colors:{ink:'#25494b',base:'#83b9b1',light:'#c8f1e2',shade:'#548e88',accent:'#f2ce86',screen:'#263d49',eye:'#c0ffe0'}},
 pixelSlime:{body:[
  [6,4,4,1,'ink'],[4,5,8,1,'ink'],[3,6,10,1,'ink'],[2,7,12,6,'ink'],[3,13,10,1,'ink'],
  [6,5,4,1,'light'],[4,6,8,1,'base'],[3,7,10,5,'base'],[4,12,8,1,'shade'],[4,7,2,2,'light'],
  [7,11,2,1,'ink'],[3,10,2,1,'accent'],[11,10,2,1,'accent'],[7,2,2,1,'light']
 ],eyes:[[5,9,1,2],[10,9,1,2]],colors:{ink:'#28513f',base:'#83c8a4',light:'#c7f7d8',shade:'#4e9c78',accent:'#f2d594',eye:'#28513f'}},
 pixelGhost:{body:[
  [6,2,4,1,'ink'],[4,3,8,1,'ink'],[3,4,10,1,'ink'],[2,5,12,7,'ink'],[2,12,3,2,'ink'],[6,12,4,2,'ink'],[11,12,3,2,'ink'],
  [4,4,8,1,'light'],[3,5,10,7,'base'],[3,12,2,1,'shade'],[6,12,4,1,'base'],[11,12,2,1,'shade'],
  [4,5,2,2,'light'],[4,10,2,1,'accent'],[10,10,2,1,'accent'],[7,10,2,1,'ink']
 ],eyes:[[5,7,2,2],[9,7,2,2]],colors:{ink:'#55516a',base:'#d6d5ed',light:'#f7f4ff',shade:'#a8a2c6',accent:'#eeb7d2',eye:'#49415e'}}
};
function pixelArt(node,kind){
 const data=PIXELS[kind],ns='http://www.w3.org/2000/svg',svg=document.createElementNS(ns,'svg');svg.setAttribute('viewBox','0 0 16 16');svg.setAttribute('shape-rendering','crispEdges');svg.classList.add('persona-pixel-sprite');svg.setAttribute('aria-hidden','true');
 const rect=(parent,x,y,w,h,fill)=>{const n=document.createElementNS(ns,'rect');for(const [k,v] of Object.entries({x,y,width:w,height:h,fill}))n.setAttribute(k,String(v));parent.append(n)};
 const body=document.createElementNS(ns,'g'),eyes=document.createElementNS(ns,'g');eyes.classList.add('persona-pixel-eyes');
 for(const [x,y,w,h,color] of data.body)rect(body,x,y,w,h,data.colors[color]);
 for(const [x,y,w,h] of data.eyes)rect(eyes,x,y,w,h,data.colors.eye);
 svg.append(body,eyes);node.classList.add('persona-pixel-art');node.append(svg);
 const effects=el('span','persona-pixel-effect');for(let i=0;i<3;i++)effects.append(el('i','persona-pixel-dot'));node.append(effects);
}
function builtinArt(kind,act='idle'){
 const node=el('div','persona-art');node.dataset.builtin=Object.hasOwn(BUILTINS,kind)?kind:'orbit';node.dataset.action=validAction(act)?act:'idle';
 if(Object.hasOwn(PIXELS,kind))pixelArt(node,kind);else for(const cls of ['persona-ring','persona-core','persona-eye persona-eye-a','persona-eye persona-eye-b','persona-signal persona-signal-a','persona-signal persona-signal-b','persona-signal persona-signal-c','persona-sparkle'])node.append(el('i',cls));
 node.setAttribute('aria-hidden','true');return node
}
function assetChoice(p,act){
 const exact=p.assets?.[act],idle=p.assets?.idle;
 if(exact&&(!reduced.matches||exact.frames===1))return {act,asset:exact};
 if(!p.design&&idle&&(!reduced.matches||idle.frames===1))return {act:'idle',asset:idle};
 return null
}
async function paintAvatar(container,p,act,ctx,{assetOnly=false}={}){
 const choice=assetOnly?(p.assets?.[act]&&(!reduced.matches||p.assets[act].frames===1)?{act,asset:p.assets[act]}:null):assetChoice(p,act);
 const key=choice?p.id+':'+choice.act+':'+choice.asset.id:p.design?'ai:'+p.id:'builtin:'+p.builtin;
 const mark=p.id+':'+act+':'+key;
 if(container.dataset.mark===mark)return;
 const fallback=()=>p.design&&window.StudioPersonaGenerator?.art(p.design,act)||builtinArt(p.builtin,act);
 container.dataset.mark=mark;container.dataset.action=act;container.replaceChildren(fallback());
 if(!choice||!ctx.raw)return;
 try{
  let u=urls.get(key);
  if(!u){
   const q=new URLSearchParams({profile:p.id,action:choice.act,id:choice.asset.id});
   const response=await ctx.raw('/personas/asset?'+q);if(!response.ok)throw Error('Изображение недоступно.');
   const blob=await response.blob();if(blob.size!==choice.asset.bytes||blob.type!==choice.asset.mime)throw Error('Изображение изменилось.');
   if(!state?.profiles?.some(p=>Object.values(p.assets||{}).some(a=>a.id===choice.asset.id)))return;
   u=URL.createObjectURL(blob);urls.set(key,u)
  }
  await Promise.resolve();if(container.dataset.mark!==mark||!container.isConnected)return;
  const image=el('img','persona-avatar-image');image.alt='';image.decoding='async';image.draggable=false;image.src=u;
  image.addEventListener('load',()=>{if(container.dataset.mark===mark&&container.isConnected)container.replaceChildren(image)},{once:true});
  image.addEventListener('error',()=>{if(container.dataset.mark===mark)container.replaceChildren(fallback())},{once:true});
  if(image.complete&&image.naturalWidth&&container.dataset.mark===mark)container.replaceChildren(image)
 }catch{}
}
function place(root,p){
 root.dataset.position=p.position;root.style.setProperty('--persona-size',p.size+'px');
 if(p.position==='custom'){
  const pos=clampXY(p.x*innerWidth,p.y*innerHeight,root);root.style.left=pos.x+'px';root.style.top=pos.y+'px'
 }else{root.style.left='';root.style.top=''}
}
function clampXY(x,y,node){
 const w=node.offsetWidth||88,h=node.offsetHeight||100;
 const halfW=Math.min(w/2,innerWidth/2),halfH=Math.min(h/2,innerHeight/2);
 return {x:Math.min(Math.max(x,halfW+3),Math.max(halfW+3,innerWidth-halfW-3)),y:Math.min(Math.max(y,halfH+3),Math.max(halfH+3,innerHeight-halfH-3))}
}
function placePanel(c){
 const panel=c.panel;if(!panel||panel.hidden)return;
 const r=c.root.getBoundingClientRect(),v=window.visualViewport,minX=(v?.offsetLeft||0)+8,minY=(v?.offsetTop||0)+8,maxX=minX+(v?.width||innerWidth)-16,maxY=minY+(v?.height||innerHeight)-16;
 panel.style.maxWidth=Math.max(120,maxX-minX)+'px';panel.style.maxHeight=Math.max(80,maxY-minY)+'px';
 const w=panel.offsetWidth,h=panel.offsetHeight,gap=9;
 const preferLeft=r.left+r.width/2>innerWidth/2;
 let x=preferLeft?r.left-w-gap:r.right+gap,y=r.top+Math.min(10,r.height/4);
 if(x<minX||x+w>maxX){x=Math.min(Math.max(r.left+(r.width-w)/2,minX),Math.max(minX,maxX-w));y=r.bottom+gap;if(y+h>maxY)y=r.top-h-gap}
 panel.style.left=Math.max(minX,Math.min(x,maxX-w))+'px';panel.style.top=Math.max(minY,Math.min(y,maxY-h))+'px';
}
function closePanel(c=companion,restore=false){
 if(!c||!c.panel||c.panel.hidden)return;
 c.panel.hidden=true;c.button.setAttribute('aria-expanded','false');if(restore)c.button.focus({preventScroll:true});
}
function openPanel(c){
 if(c.panel.hidden===false){closePanel(c,true);return}
 if(!selected()?.visible)return;
 c.panel.hidden=false;c.button.setAttribute('aria-expanded','true');c.panelName.textContent=selected()?.name||'Спутник';c.panelStatus.textContent=ACTIONS[action];placePanel(c);c.panelInput.focus({preventScroll:true});requestAnimationFrame(()=>placePanel(c));
}
function makeQuickPanel(shell,c){
 const panel=el('section','persona-quick-panel');panel.hidden=true;panel.setAttribute('role','dialog');panel.setAttribute('aria-label','Быстрый запрос спутнику');panel.id='persona-quick-panel';
 const head=el('header','persona-quick-head'),titles=el('div','persona-quick-title'),panelName=el('strong','',selected()?.name||'Спутник'),panelStatus=el('small','',ACTIONS[action]);titles.append(panelName,panelStatus);
 const close=btn('×',()=>closePanel(c,true),'ghost persona-quick-close');close.setAttribute('aria-label','Закрыть меню персонажа');head.append(titles,close);
 const form=el('form','persona-quick-form'),input=el('textarea','persona-quick-input');input.placeholder='Что нужно сделать?';input.rows=3;input.maxLength=8000;input.setAttribute('aria-label','Запрос локальной модели');input.required=true;
 const status=el('p','persona-quick-status');status.setAttribute('role','status');
 const send=el('button','persona-quick-send','Отправить');send.type='submit';send.disabled=true;
 const actions=el('div','persona-quick-actions');
 const openChat=btn('Открыть чат',()=>{closePanel(c);c.ctx.go?.('chat')},'ghost persona-quick-link');
 const settings=btn('Настроить',()=>{closePanel(c);c.ctx.go?.('personas')},'ghost persona-quick-link');
 actions.append(openChat,settings);form.append(input,send,status);panel.append(head,el('p','persona-quick-copy','Запрос откроется отдельным локальным диалогом.'),form,actions);shell.append(panel);
 Object.assign(c,{panel,panelName,panelStatus,panelInput:input});c.button.setAttribute('aria-controls',panel.id);c.button.setAttribute('aria-expanded','false');
 const refresh=()=>{send.disabled=!input.value.trim()||typeof c.ctx.askCompanion!=='function';if(typeof c.ctx.askCompanion!=='function')status.textContent='Используйте «Открыть чат» для запроса.'};
 input.addEventListener('input',refresh);input.addEventListener('keydown',e=>{if(e.key==='Enter'&&(e.ctrlKey||e.metaKey)){e.preventDefault();form.requestSubmit()}});
 form.addEventListener('submit',async e=>{e.preventDefault();const text=input.value.trim();if(send.disabled||!text)return;send.disabled=true;input.disabled=true;status.textContent='Открываем локальный чат…';
  try{await c.ctx.askCompanion(text);input.value='';status.textContent='';closePanel(c)}catch(err){status.textContent=String(err?.message||'Не удалось открыть запрос.').slice(0,200)}
  finally{input.disabled=false;refresh()}
 });refresh();
 const outside=e=>{if(!panel.hidden&&!panel.contains(e.target)&&!c.root.contains(e.target))closePanel(c)},escape=e=>{if(e.key==='Escape'&&!panel.hidden){e.preventDefault();e.stopPropagation();closePanel(c,true)}},reposition=()=>placePanel(c);
 document.addEventListener('pointerdown',outside,true);document.addEventListener('keydown',escape,true);window.visualViewport?.addEventListener('resize',reposition);window.visualViewport?.addEventListener('scroll',reposition);
 c.panelDispose=()=>{document.removeEventListener('pointerdown',outside,true);document.removeEventListener('keydown',escape,true);window.visualViewport?.removeEventListener('resize',reposition);window.visualViewport?.removeEventListener('scroll',reposition);panel.remove()};
}
function mountCompanion(shell,ctx){
 if(!shell||!ctx||typeof ctx.api!=='function')return;
 if(companion?.root?.isConnected){companion.ctx=ctx;updateCompanion();return companion.root}
 const root=el('div','persona-companion'),button=btn('',()=>{if(!suppressClick&&companion)openPanel(companion)},'persona-companion-button'),avatar=el('div','persona-companion-avatar'),name=el('strong','persona-companion-name'),status=el('small','persona-companion-status');
 button.title='Нажмите для запроса. Перетащите, чтобы переместить.';button.setAttribute('aria-haspopup','dialog');button.addEventListener('dragstart',e=>e.preventDefault());button.append(avatar,name,status);root.append(button);root.hidden=true;root.setAttribute('aria-label','Персонаж Studio');shell.append(root);companion={root,button,avatar,name,status,ctx};makeQuickPanel(shell,companion);
 button.addEventListener('pointerdown',e=>{
  if(!selected()||busy||e.button!==0||!e.isPrimary)return;
  suppressClick=false;flightAnimation?.cancel();flightAnimation=null;root.classList.remove('persona-flinging');const r=root.getBoundingClientRect();drag={id:e.pointerId,x:e.clientX,y:e.clientY,dx:r.left+r.width/2-e.clientX,dy:r.top+r.height/2-e.clientY,moved:false,profile:selected().id,lastX:e.clientX,lastY:e.clientY,lastTime:performance.now(),vx:0,vy:0};
  e.preventDefault();button.focus({preventScroll:true});try{button.setPointerCapture?.(e.pointerId)}catch{} 
 });
 const onMove=e=>{
  if(!drag||e.pointerId!==drag.id)return;
  if(!drag.moved&&Math.hypot(e.clientX-drag.x,e.clientY-drag.y)<6)return;
  e.preventDefault();if(!drag.moved)closePanel(companion);drag.moved=true;suppressClick=true;const now=performance.now(),dt=Math.max(12,now-drag.lastTime);drag.vx=Math.max(-2.2,Math.min(2.2,(e.clientX-drag.lastX)/dt));drag.vy=Math.max(-2.2,Math.min(2.2,(e.clientY-drag.lastY)/dt));drag.lastX=e.clientX;drag.lastY=e.clientY;drag.lastTime=now;const pos=clampXY(e.clientX+drag.dx,e.clientY+drag.dy,root);root.dataset.position='custom';root.style.left=pos.x+'px';root.style.top=pos.y+'px';root.classList.add('persona-dragging')
 };
 const finish=async(e,cancel=false)=>{
  if(!drag||e.pointerId!==drag.id)return;const d=drag;drag=null;root.classList.remove('persona-dragging');if(!d.moved||cancel){updateCompanion();return}
  suppressClick=true;setTimeout(()=>{suppressClick=false},500);
  const px=Number.parseFloat(root.style.left),py=Number.parseFloat(root.style.top),fresh=performance.now()-d.lastTime<115,coast=!reduced.matches&&fresh?Math.min(32,innerWidth*.075):0;
  let vx=d.vx*16,vy=d.vy*16,len=Math.hypot(vx,vy);if(len>coast&&len){vx*=coast/len;vy*=coast/len}
  const dest=clampXY(px+vx,py+vy,root);root.style.left=dest.x+'px';root.style.top=dest.y+'px';const x=dest.x/innerWidth,y=dest.y/innerHeight;
  flinging=true;if(Math.hypot(px-dest.x,py-dest.y)>1&&!reduced.matches&&button.animate){root.classList.add('persona-flinging');flightAnimation=button.animate([{transform:'translate('+(px-dest.x)+'px,'+(py-dest.y)+'px) scale(.98)'},{transform:'translate('+((dest.x-px)*.08)+'px,'+((dest.y-py)*.08)+'px) scale(1.025)',offset:.75},{transform:'translate(0,0) scale(1)'}],{duration:280,easing:'cubic-bezier(.15,.7,.25,1)'});const fly=flightAnimation;fly.finished.catch(()=>{}).finally(()=>{if(flightAnimation===fly){flightAnimation=null;root.classList.remove('persona-flinging')}})}
  try{if(selected()?.id===d.profile){const editDraft=drafts.get(d.profile);if(editDraft)editDraft.position='custom';await mutate({op:'update',profile:d.profile,changes:{position:'custom',x:Math.max(0,Math.min(1,x)),y:Math.max(0,Math.min(1,y))}},companion.ctx,{redraw:false})}else updateCompanion()}catch(err){note(err.message,true)}finally{flinging=false;updateCompanion()}
 };
 const onUp=e=>void finish(e),onCancel=e=>void finish(e,true);window.addEventListener('pointermove',onMove,{capture:true,passive:false});window.addEventListener('pointerup',onUp,true);window.addEventListener('pointercancel',onCancel,true);companion.dispose=()=>{flightAnimation?.cancel();flightAnimation=null;drag=null;flinging=false;companion?.panelDispose?.();window.removeEventListener('pointermove',onMove,true);window.removeEventListener('pointerup',onUp,true);window.removeEventListener('pointercancel',onCancel,true)};
 load(ctx).then(updateCompanion).catch(()=>{root.hidden=true});
 return root
}
addEventListener('resize',()=>{if(companion?.root?.isConnected&&selected()&&!drag&&!flinging){place(companion.root,selected());placePanel(companion)}});
reduced.addEventListener?.('change',()=>{for(const n of document.querySelectorAll('.persona-avatar,.persona-companion-avatar'))delete n.dataset.mark;renderViews()});
document.addEventListener('visibilitychange',()=>{if(document.hidden&&drag){drag=null;companion?.root?.classList.remove('persona-dragging');updateCompanion()}});
function setAction(next){
 if(!validAction(next))next='idle';
 if(action===next)return;
 clearTimeout(actionTimer);action=next;updateCompanion();
 if(next==='success'||next==='error')actionTimer=setTimeout(()=>{if(action===next){action='idle';updateCompanion()}},2600)
}
const selectOptions=(choices,value)=>{const n=el('select','persona-input');for(const [id,title] of Object.entries(choices)){const o=el('option','',title);o.value=id;n.append(o)}n.value=value;return n};
function inputText(value='',placeholder=''){const n=el('input','persona-input');n.type='text';n.maxLength=40;n.value=value;n.placeholder=placeholder;return n}
function card(title,sub){const n=el('section','persona-card');n.append(el('h3','persona-card-title',title));if(sub)n.append(el('p','persona-muted',sub));return n}
async function ask(ctx,title,detail){return typeof ctx.confirmAction==='function'?ctx.confirmAction(title,detail):false}
function runTask(fn,message){return async()=>{try{await fn();if(message)note(message)}catch(e){note(e.message||'Не удалось сохранить.',true)}}}
function previewFor(profile,act,ctx){const n=el('div','persona-avatar');paintAvatar(n,profile,act,ctx,{assetOnly:true});return n}
async function fileBase64(file){
 if(!file||file.size<1||file.size>2*1024*1024)throw Error('Загрузите изображение до 2 МБ.');
 if(!['image/png','image/jpeg','image/webp','image/gif'].includes(file.type)&&!/\.(png|jpe?g|webp|gif)$/i.test(file.name))throw Error('Разрешены PNG, JPEG, GIF и WebP. SVG запрещён.');
 const url=URL.createObjectURL(file);
 try{
  const image=new Image(),ready=new Promise((resolve,reject)=>{const timer=setTimeout(()=>reject(Error('Не удалось открыть изображение.')),7000);image.onload=()=>{clearTimeout(timer);resolve()};image.onerror=()=>{clearTimeout(timer);reject(Error('Не удалось открыть изображение.'))}});
  image.src=url;await ready;if(!image.naturalWidth||!image.naturalHeight||image.naturalWidth>1024||image.naturalHeight>1024)throw Error('Размер изображения — не более 1024×1024.');
 }finally{URL.revokeObjectURL(url)}
 const bytes=new Uint8Array(await file.arrayBuffer());let str='';for(let i=0;i<bytes.length;i+=0x8000)str+=String.fromCharCode(...bytes.subarray(i,i+0x8000));return btoa(str)
}
function draw(view){
 const {root,ctx}=view,p=selected();if(!p)return;root.replaceChildren();
 const hero=el('header','persona-hero'),copy=el('div','persona-hero-copy');copy.append(el('span','persona-kicker','LOCAL AI STUDIO / COMPANION'),el('h2','persona-hero-title','Ваш персонаж'),el('p','persona-muted','Выберите образ, имя, расположение и отдельную реакцию для каждого состояния. Профиль хранится на Studio и доступен с ваших устройств.'));const badge=el('span','persona-tag','Локальное защищённое хранилище');copy.append(badge);hero.append(copy);root.append(hero);
 view.status=el('p','persona-status');view.status.setAttribute('role','status');view.status.setAttribute('aria-live','polite');root.append(view.status);
 const main=el('div','persona-grid'),side=card('Персонажи','Создайте до 8 персонажей. Выберите обычный или пиксельный образ.'),stage=card('Предпросмотр','Проверьте реакции до запуска задач.');main.append(side,stage);root.append(main);
 const list=el('div','persona-profiles');
 for(const profile of state.profiles){
  const b=btn('',runTask(async()=>{if(profile.id===state.activeId)return;previewAction='idle';await mutate({op:'select',profile:profile.id},ctx)},'Персонаж выбран.'),'ghost persona-profile');
  b.setAttribute('aria-pressed',String(profile.id===p.id));const mini=el('div','persona-avatar persona-profile-avatar');paintAvatar(mini,profile,'idle',ctx);const txt=el('span','persona-profile-copy');txt.append(el('strong','',profile.name),el('small','persona-muted',profile.id===p.id?'Активный':profile.design?'AI-персонаж':BUILTINS[profile.builtin]));b.append(mini,txt);list.append(b)
 }
 const create=el('form','persona-create'),newName=inputText('','Имя нового персонажа'),newKind=selectOptions(BUILTINS,'pixelCat'),createButton=el('button','persona-button','Создать');createButton.type='submit';createButton.disabled=state.profiles.length>=state.limits.profiles;newName.required=true;
 create.append(field('Имя',newName),field('Образ',newKind),createButton);create.addEventListener('submit',async e=>{e.preventDefault();await runTask(()=>mutate({op:'create',name:newName.value,builtin:newKind.value},ctx),'Персонаж создан.')()});side.append(list,create);
 const big=el('div','persona-preview-box'),avatar=el('div','persona-avatar persona-preview-avatar');big.append(avatar,el('strong','persona-preview-name',p.name));const label=el('span','persona-preview-label',ACTIONS[previewAction]);big.append(label);paintAvatar(avatar,p,previewAction,ctx);
 const reactions=el('div','persona-reactions');for(const [act,title] of Object.entries(ACTIONS)){const b=btn(title,()=>{previewAction=act;label.textContent=title;paintAvatar(avatar,p,act,ctx);for(const n of reactions.children)n.setAttribute('aria-pressed',String(n===b))},'ghost persona-reaction');b.setAttribute('aria-pressed',String(act===previewAction));reactions.append(b)}stage.append(big,reactions,el('p','persona-muted','Если реакция не загружена, используется образ персонажа. В режиме уменьшения движения анимированные файлы заменяются встроенным статичным образом.'));
 const settings=card('Настройки образа','Имя, встроенный образ и положение персонажа на экране.'),f=el('form','persona-settings');
 let draft=drafts.get(p.id);if(!draft){draft={name:p.name,builtin:p.builtin,visible:p.visible,position:p.position,size:p.size};drafts.set(p.id,draft)}
 const name=inputText(draft.name),kind=selectOptions(BUILTINS,draft.builtin),position=selectOptions(POSITIONS,draft.position),visible=el('input');visible.type='checkbox';visible.checked=draft.visible;
 const size=el('input','persona-size');size.type='range';size.min='48';size.max='112';size.step='4';size.value=String(draft.size);const sizeLabel=el('span','persona-range-value',draft.size+' px');
 const sizeWrap=el('div','persona-range-wrap');sizeWrap.append(size,sizeLabel);const checkbox=el('label','persona-checkbox');checkbox.append(visible,el('span','','Показывать персонажа поверх разделов'));
 name.addEventListener('input',()=>{draft.name=name.value});kind.addEventListener('change',()=>{draft.builtin=kind.value});position.addEventListener('change',()=>{draft.position=position.value});visible.addEventListener('change',()=>{draft.visible=visible.checked});size.addEventListener('input',()=>{draft.size=Number(size.value);sizeLabel.textContent=size.value+' px'});
 f.append(field('Имя',name),field('Образ',kind),field('Расположение',position),field('Размер',sizeWrap),checkbox);
 const gallery=el('div','persona-gallery');gallery.setAttribute('role','group');gallery.setAttribute('aria-label','Галерея встроенных образов');
 for(const [id,title] of Object.entries(BUILTINS)){const choice=btn('',()=>{kind.value=id;draft.builtin=id;for(const b of gallery.children)b.setAttribute('aria-pressed',String(b.dataset.builtin===id));paintAvatar(avatar,{...p,design:undefined,builtin:id,assets:{}},previewAction,ctx)},'ghost persona-gallery-choice');choice.dataset.builtin=id;choice.setAttribute('aria-pressed',String(id===draft.builtin));choice.title=title;const miniature=el('div','persona-avatar persona-gallery-avatar');miniature.append(builtinArt(id));choice.append(miniature,el('span','',title));gallery.append(choice)}kind.addEventListener('change',()=>{for(const b of gallery.children)b.setAttribute('aria-pressed',String(b.dataset.builtin===kind.value))});f.append(gallery);
 const controls=el('div','persona-controls'),save=el('button','persona-button','Сохранить настройки');save.type='submit';controls.append(save,btn('Вернуть положение',runTask(async()=>{draft.position='right';position.value='right';await mutate({op:'update',profile:p.id,changes:{position:'right',x:.92,y:.16}},ctx)},'Положение сброшено.')));
 const del=btn('Удалить персонажа',async()=>{if(state.profiles.length<=1)return;if(!await ask(ctx,'Удалить персонажа?','Будут удалены его настройки и загруженные реакции. Это действие нельзя отменить.'))return;await runTask(async()=>{drafts.delete(p.id);previewAction='idle';await mutate({op:'delete',profile:p.id,confirm:true},ctx)},'Персонаж удалён.')()},'danger persona-button');del.disabled=state.profiles.length<=1;controls.append(del);
 if(p.design){const ai=el('p','persona-muted','Сгенерировано: '+p.design.source.model+' · 16×16 · 6 реакций. Встроенный образ остаётся резервным.');f.append(ai);controls.append(btn('Убрать AI-дизайн',async()=>{if(await ask(ctx,'Убрать AI-дизайн?','Персонаж вернётся к встроенному образу. Загруженные реакции сохранятся.'))await runTask(()=>mutate({op:'clearDesign',profile:p.id,confirm:true},ctx),'AI-дизайн удалён.')()}))}
 f.append(controls);f.addEventListener('submit',async e=>{e.preventDefault();const changes={...draft};await runTask(async()=>{await mutate({op:'update',profile:p.id,changes},ctx,{redraw:false});drafts.delete(p.id);draw(view)},'Настройки сохранены.')()});settings.append(f);
 const images=card('Анимации и аватары','PNG, JPEG, GIF или WebP · до 2 МБ на действие · до 1024×1024. Покой используется как основной пользовательский аватар.');
 const rows=el('div','persona-action-list');
 for(const [act,title] of Object.entries(ACTIONS)){
  const asset=p.assets?.[act],row=el('article','persona-action-row'),thumb=previewFor(p,act,ctx);thumb.classList.add('persona-action-thumb');
  const desc=el('div','persona-action-copy');desc.append(el('strong','',title),el('small','persona-muted',asset?asset.mime.replace('image/','').toUpperCase()+' · '+asset.width+'×'+asset.height+' · '+asset.frames+' кадр. · '+Math.ceil(asset.bytes/1024)+' КБ':p.design?'AI-реакция · '+p.design.motions[act].ms+' мс':'Встроенная реакция'));
  const actions=el('div','persona-action-buttons'),file=el('input');file.type='file';file.accept='image/png,image/jpeg,image/gif,image/webp,.png,.jpg,.jpeg,.gif,.webp';file.hidden=true;file.setAttribute('aria-label','Файл для состояния '+title);
  const upload=btn(asset?'Заменить':'Загрузить',()=>{if(!busy)file.click()});file.addEventListener('change',async()=>{const selectedFile=file.files?.[0];file.value='';if(!selectedFile)return;await runTask(async()=>{const data=await fileBase64(selectedFile);await mutate({op:'asset',profile:p.id,action:act,data},ctx)},'Аватар сохранён.')()});
  actions.append(file,upload);if(asset)actions.append(btn('Убрать',async()=>{if(await ask(ctx,'Убрать изображение?',title+' будет использовать встроенную реакцию.'))await runTask(()=>mutate({op:'clearAsset',profile:p.id,action:act,confirm:true},ctx),'Реакция удалена.')()}));
  row.append(thumb,desc,actions);rows.append(row)
 }
 images.append(rows);const lower=el('div','persona-grid persona-lower');lower.append(settings,images);
 window.StudioPersonaGenerator?.mount(root,ctx,{capacity:()=>state.profiles.length<state.limits.profiles,save:d=>mutate({op:'createGenerated',name:d.name,size:d.size,design:d.design},ctx)});root.append(lower);
}
function render(workspace,ctx){
 const root=el('div','persona-root'),status=el('p','persona-status','Загрузка персонажей…');status.setAttribute('role','status');root.append(status);workspace.append(root);editor={root,ctx,status};
 load(ctx,true).then(()=>{if(root.isConnected){draw(editor);updateCompanion()}}).catch(e=>{status.textContent=e.message;status.classList.add('persona-error')});return root
}
function clearSession(){window.StudioPersonaGenerator?.clearSession();epoch++;clearTimeout(actionTimer);action='idle';state=null;loading=null;drafts.clear();clearURLs();if(companion?.root){companion.dispose?.();companion.root.remove();companion=null}editor=null}
window.StudioPersonas={render,mountCompanion,setAction,clearSession};
})();
