// Real Projects UI, synthetic local server and isolated Chrome profile. No user data.
import fs from 'node:fs/promises';
import path from 'node:path';
import os from 'node:os';
import {fileURLToPath} from 'node:url';
import {spawn} from 'node:child_process';
import assert from 'node:assert/strict';
import {setTimeout as wait} from 'node:timers/promises';
import {startFixture} from './studio-browser-fixture.mjs';
const root=fileURLToPath(new URL('../../',import.meta.url));
const chrome=process.env.STUDIO_CHROME||'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe';
const temp=await fs.mkdtemp(path.join(os.tmpdir(),'studio-modal-motion-')),profile=path.join(temp,'profile');
const {server,base,setProjects,setHistory,getProjects,getTranscriptGets}=await startFixture(root,{testProjectSearch:true,testProjectSections:true,testHistory:true});
setProjects([{id:'fixture-height',name:'Математика',section:'Учёба',revision:0},{id:'fixture-physics',name:'Физика',section:'Учёба',revision:0},{id:'fixture-dev',name:'Код',section:'Разработка',revision:0},{id:'fixture-loose',name:'Прочее',section:'',revision:0}]);
setHistory([{id:'fixture-math-chat',title:'Интегралы',projectId:'fixture-height',projectName:'Математика',updated:100,messages:[{role:'user',content:'Synthetic math'}]},{id:'fixture-dev-chat',title:'Рефакторинг',projectId:'fixture-dev',projectName:'Код',updated:90,messages:[{role:'user',content:'Synthetic dev'}]}],1);
let child,ws,sequence=0,checks=0;const pending=new Map();
function send(method,params={}){return new Promise((resolve,reject)=>{const id=++sequence;pending.set(id,{resolve,reject});ws.send(JSON.stringify({id,method,params}))})}
async function evaluate(expression){const r=await send('Runtime.evaluate',{expression,returnByValue:true,awaitPromise:true});if(r.exceptionDetails)throw Error(r.exceptionDetails.exception?.description||r.exceptionDetails.text);return r.result.value}
async function until(expression,timeout=14000){const end=Date.now()+timeout;while(Date.now()<end){if(await evaluate(expression))return;await wait(150)}throw Error('UI timeout: '+expression)}
function check(value,label){assert.ok(value,label);checks++}
const geometry=()=>evaluate(`(()=>{const g=document.querySelector('.px-grid'),a=g.querySelector('aside.px-panel'),b=g.querySelector('article.px-panel'),r=[a,b].map(e=>{const x=e.getBoundingClientRect();return {top:x.top,bottom:x.bottom,left:x.left,right:x.right,height:x.height}});return {r,asidePosition:getComputedStyle(a).position,asideOverflow:getComputedStyle(a).overflowY,projectListOverflow:getComputedStyle(a.querySelector('.px-project-list')).overflowY,viewport:innerWidth,scrollWidth:document.documentElement.scrollWidth}})()`);
async function sameHeight(label){await wait(400);const x=await geometry(),[a,b]=x.r;check(Math.abs(a.top-b.top)<=1&&Math.abs(a.bottom-b.bottom)<=1&&Math.abs(a.height-b.height)<=1,label+': '+JSON.stringify(x));check(x.asidePosition==='static'&&x.asideOverflow==='visible'&&x.projectListOverflow==='auto','scope/scroll: '+JSON.stringify(x));return x}
async function image(filename){await fs.writeFile(path.join(temp,filename),Buffer.from((await send('Page.captureScreenshot',{format:'png'})).data,'base64'))}
try{
 child=spawn(chrome,['--headless=new','--disable-gpu','--disable-extensions','--disable-background-networking','--renderer-process-limit=1','--no-first-run','--no-default-browser-check','--remote-debugging-port=0','--user-data-dir='+profile,'--window-size=1440,900','about:blank'],{windowsHide:true,stdio:'ignore'});
 let port;for(let i=0;i<80;i++){try{port=Number((await fs.readFile(path.join(profile,'DevToolsActivePort'),'utf8')).split(/\r?\n/)[0]);if(port)break}catch{}await wait(200)}if(!port)throw Error('Chrome debug port unavailable');
 const tabs=await (await fetch('http://127.0.0.1:'+port+'/json/list')).json(),target=tabs.find(t=>t.type==='page');ws=new WebSocket(target.webSocketDebuggerUrl);
 await new Promise((resolve,reject)=>{ws.addEventListener('open',resolve,{once:true});ws.addEventListener('error',reject,{once:true})});
 ws.addEventListener('message',e=>{const x=JSON.parse(e.data);if(x.id&&pending.has(x.id)){const p=pending.get(x.id);pending.delete(x.id);x.error?p.reject(Error(x.error.message)):p.resolve(x.result)}});
 await send('Page.enable');await send('Runtime.enable');await send('Emulation.setDeviceMetricsOverride',{width:1440,height:900,mobile:false,deviceScaleFactor:1});await send('Page.navigate',{url:base});
 await until("document.readyState==='complete'&&typeof window.StudioCharts==='object'");
 await evaluate("sessionStorage.setItem('localAIKey','audit-fixture');true");await send('Page.reload');
 await until("document.querySelector('#shell')&&!document.querySelector('#shell').classList.contains('hidden')&&window.StudioCharts");
 await evaluate("(()=>{if(![...document.styleSheets].some(x=>x.href?.includes('studio-modal-motion.css'))){const l=document.createElement('link');l.rel='stylesheet';l.href='/studio-modal-motion.css';document.head.append(l)}if(!window.StudioModalMotion){const s=document.createElement('script');s.src='/studio-modal-motion.js';document.head.append(s)}return true})()");
 await until("window.StudioModalMotion&&[...document.styleSheets].some(x=>x.href?.includes('studio-modal-motion.css'))");
 await evaluate(`(()=>{window.callProbe={active:false,spoken:[],turn:null};window.StudioAgentCall={mount:o=>{const panel=document.createElement('div');panel.className='agent-call-panel';panel.hidden=true;o.host.append(panel);let active=false;const say=s=>{window.callProbe.active=active;o.onStatus({state:s,active,muted:false})};window.callProbe.turn=data=>o.onTurn(data);return {active:()=>active,start(){active=true;panel.hidden=false;say('listening')},stop(){active=false;panel.hidden=true;say('idle')},dispose(){active=false;panel.remove()},setBusy(){},playReply:m=>{window.callProbe.spoken.push(m?.content||m);return true},openCamera(){},openScreen(){},toggleMute(){}}}};return true})()`);
 await evaluate("go('agent');true");await until("document.querySelector('.agent-dlg-studio .agent-dlg-log')&&document.querySelector('.agent-dlg-project-select option[value=\x22project:fixture-height\x22]')&&document.querySelector('.agent-dlg-model').options.length>1");
 check(await evaluate("document.querySelector('.agent-dlg-welcome')&&document.querySelector('.agent-dlg-media-host .agent-dialog-media')"),'dialog and media workspace mounted');
 await wait(400);
 await evaluate("document.querySelector('.agent-dlg-call').click();true");await until("callProbe.active&&document.querySelector('.agent-dlg-call').getAttribute('aria-pressed')==='true'");check(await evaluate("document.querySelector('.agent-call-panel:not([hidden])')"),'explicit call session mounted');check(await evaluate("document.querySelector('.agent-dlg-log .agent-dlg-call-notice:not([hidden])')&&!document.querySelector('.agent-dlg-composer .agent-dlg-call-notice')&&document.querySelector('.agent-dlg-call-notice').textContent.includes('Голосовой звонок')"),'active call status appears in chat log, never composer');
 await evaluate("callProbe.turn({text:'Synthetic voice prompt'})");await until("callProbe.spoken.length===1");check(await evaluate("Boolean(callProbe.spoken[0])&&!document.querySelector('.agent-dlg-log').textContent.includes('Synthetic voice prompt')&&!document.querySelector('.agent-dlg-log').textContent.includes('Синтетический голосовой ответ')"),'voice turns stay out of chat during call');await evaluate("document.querySelector('.agent-dlg-call').click();true");await until("document.querySelector('.agent-dlg-log .agent-dlg-call-notice')?.textContent.includes('Звонок завершён. Готовлю сводку')");check(await evaluate("!document.querySelector('.agent-dlg-composer .agent-dlg-call-notice')"),'pending summary is a real log card even if no prior messages');await until("document.querySelector('.agent-dlg-call-summary')?.textContent.includes('Сводка синтетического звонка.')");check(await evaluate("document.querySelectorAll('.agent-dlg-call-summary').length===1&&!document.querySelector('.agent-dlg-user')&&!document.querySelector('.agent-dlg-log').textContent.includes('Synthetic voice prompt')"),'only summary after hangup');check(await evaluate("(()=>{const m=document.querySelector('.agent-dlg-call-summary');return m.querySelector('.agent-dlg-summary-head').getBoundingClientRect().bottom<m.querySelector('.agent-dlg-summary-body').getBoundingClientRect().top&&m.querySelector('.agent-dlg-summary-body').getBoundingClientRect().bottom<m.querySelector('.agent-dlg-summary-actions').getBoundingClientRect().top})()"),'vertical summary layout');check(await evaluate("document.querySelector('.agent-dlg-summary-head .agent-dlg-transcript-open:not(:disabled)').textContent.includes('Полный разговор')"),'full conversation action is prominent at top of summary');await image('call-summary.png');

 const record=[];
 async function modal(name,sel,openExpr,closeExpr,{removed=true,escape=false}={}){
  const before=await evaluate(openExpr+";true");
  await until("document.querySelector("+JSON.stringify(sel)+")?.open");
  const opening=await evaluate("(()=>{const d=document.querySelector("+JSON.stringify(sel)+");return {open:d.open,opacity:Number(getComputedStyle(d).opacity),animations:d.getAnimations().map(a=>a.transitionProperty)}})()");
  check(opening.open&&opening.animations.includes('--studio-modal-alpha'),name+' opening transition: '+JSON.stringify(opening));
  await until("Number(getComputedStyle(document.querySelector("+JSON.stringify(sel)+")).opacity)===1",3000);checks++;
  if(escape){await send('Input.dispatchKeyEvent',{type:'keyDown',key:'Escape',code:'Escape',windowsVirtualKeyCode:27});await send('Input.dispatchKeyEvent',{type:'keyUp',key:'Escape',code:'Escape',windowsVirtualKeyCode:27})}
  else await evaluate(closeExpr+";true");
  const fading=await evaluate("(()=>{const d=document.querySelector("+JSON.stringify(sel)+");return d?{connected:d.isConnected,open:d.open,opacity:Number(getComputedStyle(d).opacity),display:getComputedStyle(d).display,pointer:getComputedStyle(d).pointerEvents,animations:d.getAnimations().map(a=>a.transitionProperty),children:d.childElementCount}:null})()");
  check(fading&&!fading.open&&fading.display!=='none'&&fading.pointer==='none'&&fading.children>0,name+' native close is immediate but paint retained: '+JSON.stringify(fading));
  await evaluate("new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(()=>setTimeout(resolve,65))))");
  const mid=await evaluate("(()=>{const d=document.querySelector("+JSON.stringify(sel)+");return d?{opacity:Number(getComputedStyle(d).opacity),animations:d.getAnimations().map(a=>({type:a.transitionProperty,state:a.playState,time:a.currentTime,progress:a.effect?.getComputedTiming().progress}))}:null})()");
  // Keep the measured transition timeline in the final report.
  check(mid!==null&&mid.opacity<1&&mid.opacity>=0,name+' closing opacity: '+mid);
  await until(
removed?"!document.querySelector("+JSON.stringify(sel)+")":"!document.querySelector("+JSON.stringify(sel)+")?.open&&getComputedStyle(document.querySelector("+JSON.stringify(sel)+")).display===\"none\"",2000);
  check(await evaluate(removed?"!document.querySelector("+JSON.stringify(sel)+")":"!document.querySelector("+JSON.stringify(sel)+")?.open&&getComputedStyle(document.querySelector("+JSON.stringify(sel)+")).display==='none'"),name+' no lingering painted overlay');
  record.push({name,opening,fading,mid});
 }
 await modal('transcript desktop','.agent-dlg-transcript-dialog',"document.querySelector('.agent-dlg-summary-head .agent-dlg-transcript-open').click()","document.querySelector('.agent-dlg-transcript-close').click()");
 await modal('history confirmation cancel','.agent-dlg-history-confirm',"document.querySelector('.agent-dlg-summary-actions .agent-dlg-message-more').click();document.querySelector('.agent-dlg-message-menu .is-danger').click()","document.querySelector('.agent-dlg-history-confirm .ghost').click()");
 check(await evaluate("Boolean(document.querySelector('.agent-dlg-call-summary'))"),'cancel confirmation preserves summary');
 await modal('agent model picker','.agent-dlg-model-picker',"document.querySelector('.agent-dlg-studio .chat-model-trigger').click()",'',{removed:false,escape:true});
 await modal('memory settings','.agent-dlg-memory',"document.querySelector('.agent-dlg-memory-toggle').click()","document.querySelector('.agent-dlg-memory').close()",{removed:false});
 await send('Emulation.setDeviceMetricsOverride',{width:390,height:844,mobile:true,deviceScaleFactor:1});
 await modal('transcript mobile Escape','.agent-dlg-transcript-dialog',"document.querySelector('.agent-dlg-summary-head .agent-dlg-transcript-open').click()",'',{escape:true});
 await evaluate("go('chat');true");
 await until("document.querySelector('.chat-model-trigger')");
 await modal('chat model picker backdrop','.chat-model-dialog',"document.querySelector('.chat-model-trigger').click()","document.querySelector('.chat-model-dialog').dispatchEvent(new MouseEvent('click',{bubbles:true,clientX:-1,clientY:-1}))",{removed:false});
 // Closing and reopening in the same frame must not hide a new dialog or
 // allow the old close callback to move focus back outside.
 await evaluate("(()=>{const b=document.querySelector('.chat-model-trigger');b.click();const d=document.querySelector('.chat-model-dialog');d.close();b.click();return true})()");
 await wait(250);check(await evaluate("document.querySelector('.chat-model-dialog').open&&document.querySelector('.chat-model-trigger').getAttribute('aria-expanded')==='true'"),'rapid reopen preserved native model picker');
 await evaluate("document.querySelector('.chat-model-dialog').close();true");await wait(250);
 await send('Emulation.setDeviceMetricsOverride',{width:1440,height:900,mobile:false,deviceScaleFactor:1});
 await evaluate("document.documentElement.classList.add('light');document.querySelector('#shell [data-theme-toggle]').click();true");
 await wait(260);
 check(await evaluate("!document.querySelector('#shell .theme-menu').classList.contains('hidden')"),'theme mini-menu opened');
 console.log(await evaluate("(()=>{const m=document.querySelector('#shell .theme-menu'),s=getComputedStyle(m);return {alpha:s.getPropertyValue('--studio-modal-alpha'),opacity:s.opacity,transition:s.transitionProperty,root:document.documentElement.className,motion:document.documentElement.dataset.motion}})()"));
 await evaluate("document.querySelector('#shell [data-theme-toggle]').click();true");
 const menuClose=await evaluate("(()=>{const m=document.querySelector('#shell .theme-menu');return {hidden:m.classList.contains('hidden'),inert:m.inert,display:getComputedStyle(m).display,animations:m.getAnimations().map(a=>a.transitionProperty),alpha:getComputedStyle(m).getPropertyValue('--studio-modal-alpha'),opacity:getComputedStyle(m).opacity,transition:getComputedStyle(m).transitionProperty}})()");
 check(menuClose.hidden&&menuClose.inert&&menuClose.display!=='none'&&menuClose.animations.length>0,'theme menu closing retained but inert: '+JSON.stringify(menuClose));
 await until("getComputedStyle(document.querySelector('#shell .theme-menu')).display==='none'");
 await evaluate("document.documentElement.classList.remove('light');true");
 await evaluate("go('personas');true");
 await until("document.querySelector('.persona-create-trigger')");
 await modal('character AI/import','.persona-creation-dialog',"document.querySelector('.persona-create-trigger').click()","document.querySelector('.persona-creation-close').click()");
 if(await evaluate("Boolean(document.querySelector('.persona-voice-trigger'))"))await modal('voice profile','.persona-voice-dialog',"document.querySelector('.persona-voice-trigger').click()","document.querySelector('.persona-voice-close').click()");
 if(await evaluate("Boolean(document.querySelector('.persona-rules-trigger'))"))await modal('profile rules','.persona-rules-dialog',"document.querySelector('.persona-rules-trigger').click()","document.querySelector('.persona-rules-dialog').close()");
 await evaluate("go('projects');true");await until("document.querySelector('.px-project-list button')");
 await evaluate("document.querySelector('.px-project-list button').dispatchEvent(new MouseEvent('contextmenu',{bubbles:true,clientX:240,clientY:240}));true");
 await until("document.querySelector('.px-project-context-menu:popover-open')");await wait(260);
 await evaluate("document.querySelector('.px-project-context-menu').hidePopover();true");
 const menu=await evaluate("(()=>{const m=document.querySelector('.px-project-context-menu');return m&&{open:m.matches(':popover-open'),display:getComputedStyle(m).display,animations:m.getAnimations().map(a=>a.transitionProperty),alpha:getComputedStyle(m).getPropertyValue('--studio-modal-alpha'),opacity:getComputedStyle(m).opacity,transition:getComputedStyle(m).transitionProperty}})()");
 check(menu&&!menu.open&&menu.display!=='none'&&menu.animations.includes('--studio-modal-alpha'),'project popover close fades: '+JSON.stringify(menu));await until("!document.querySelector('.px-project-context-menu')");
 await evaluate("go('home');true");
 // Real lightbox with synthetic image; no external media or user data.
 await modal('media lightbox','.creative-viewer',"(()=>{const i=document.createElement('img');i.src='data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAACklEQVR4nGNgAAIAAAUAAarVyFEAAAAASUVORK5CYII=';document.querySelector('#workspace').append(i);creativeViewer(i,'Fixture image')})()","document.querySelector('.creative-viewer').close()");
 await send('Emulation.setEmulatedMedia',{features:[{name:'prefers-reduced-motion',value:'reduce'}]});
 await evaluate("go('agent');true");await until("document.querySelector('.agent-dlg-summary-head .agent-dlg-transcript-open')");
 await evaluate("document.querySelector('.agent-dlg-summary-head .agent-dlg-transcript-open').click();true");await until("document.querySelector('.agent-dlg-transcript-dialog[open]')");
 check(await evaluate("document.querySelector('.agent-dlg-transcript-dialog').getAnimations().length===0"),'reduced motion opening immediate');
 await evaluate("document.querySelector('.agent-dlg-transcript-close').click();true");await wait(60);check(await evaluate("!document.querySelector('.agent-dlg-transcript-dialog')"),'reduced motion immediate close/removal');
 console.log(JSON.stringify({passed:true,checks,record,screenshots:temp}));

}finally{
 server.close();server.closeAllConnections();
 try{if(ws?.readyState===WebSocket.OPEN){ws.send(JSON.stringify({id:9000,method:'Browser.close'}));await wait(700);ws.close()}}catch{}
 if(child&&child.exitCode===null){child.kill();await new Promise(r=>child.once('exit',r)).catch(()=>{})}
 const realBase=await fs.realpath(temp),realProfile=await fs.realpath(profile).catch(()=>null);
 if(realProfile&&path.dirname(realProfile)===realBase&&path.basename(realProfile)==='profile')await fs.rm(realProfile,{recursive:true,force:true,maxRetries:3}).catch(()=>{});
}
