import {fileURLToPath as studioPath} from 'node:url';
import fs from 'node:fs/promises';
import path from 'node:path';
import os from 'node:os';
import {spawn} from 'node:child_process';
import assert from 'node:assert/strict';
import {setTimeout as wait} from 'node:timers/promises';
const root=studioPath(new URL('../../',import.meta.url)),chrome=(process.env.STUDIO_CHROME || 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe');
const temp=await fs.mkdtemp(path.join(os.tmpdir(),'studio-mobile-nav-smoke-')),profile=path.join(temp,'profile');
import {startFixture} from './studio-browser-fixture.mjs';
const {server,base}=await startFixture(root);
let child,ws;const pending=new Map();let sequence=0;
function send(method,params={}){return new Promise((resolve,reject)=>{const id=++sequence;pending.set(id,{resolve,reject});ws.send(JSON.stringify({id,method,params}))})}
async function evaluate(expression){const r=await send('Runtime.evaluate',{expression,returnByValue:true,awaitPromise:true});if(r.exceptionDetails)throw Error('Browser evaluation failed: '+(r.exceptionDetails.text||'runtime error'));return r.result.value;}
async function until(expression,timeout=14000){const end=Date.now()+timeout;while(Date.now()<end){if(await evaluate(expression))return;await wait(250)}throw Error('UI timeout: '+expression)}
try{
 child=spawn(chrome,['--headless=new','--disable-gpu','--disable-extensions','--disable-background-networking','--no-first-run','--no-default-browser-check','--remote-debugging-port=0','--user-data-dir='+profile,'--window-size=1440,900','about:blank'],{windowsHide:true,stdio:'ignore'});
 let port;for(let i=0;i<80;i++){try{port=Number((await fs.readFile(path.join(profile,'DevToolsActivePort'),'utf8')).split(/\r?\n/)[0]);if(port)break}catch{}await wait(250)}if(!port)throw Error('Chrome debug port unavailable');
 const tabs=await (await fetch('http://127.0.0.1:'+port+'/json/list')).json(),target=tabs.find(t=>t.type==='page');ws=new WebSocket(target.webSocketDebuggerUrl);
 await new Promise((resolve,reject)=>{ws.addEventListener('open',resolve,{once:true});ws.addEventListener('error',reject,{once:true})});
 ws.addEventListener('message',e=>{const x=JSON.parse(e.data);if(x.id&&pending.has(x.id)){const p=pending.get(x.id);pending.delete(x.id);x.error?p.reject(Error(x.error.message)):p.resolve(x.result)}});
 await send('Page.enable');await send('Runtime.enable');await send('Page.navigate',{url:base});
 await until("document.readyState==='complete'&&typeof window.StudioCharts==='object'");
 const key='audit-fixture';
 await evaluate("sessionStorage.setItem('localAIKey',"+JSON.stringify(key)+");true");await send('Page.reload');
 await until("document.querySelector('#shell')&&!document.querySelector('#shell').classList.contains('hidden')&&window.StudioCharts");



 await send('Page.bringToFront');
 const checks=[];
 const state=()=>evaluate("(()=>{const l=workspace.querySelector('.conversation-log'),b=workspace.querySelector('.chat-scroll-jump'),c=workspace.querySelector('.chat-composer'),d=b?.querySelector('.chat-scroll-dots');if(!l||!b||!c)return null;const r=b.getBoundingClientRect(),lr=l.getBoundingClientRect(),cr=c.getBoundingClientRect();return {distance:Math.max(0,l.scrollHeight-l.scrollTop-l.clientHeight),top:l.scrollTop,height:l.clientHeight,visible:b.classList.contains('visible'),mode:b.dataset.state,inert:b.inert,tab:b.tabIndex,label:b.getAttribute('aria-label'),dotVisibility:getComputedStyle(d).visibility,dotAnimation:getComputedStyle(d.firstElementChild).animationName,transition:getComputedStyle(b).transitionDuration,composerTop:cr.top,button:[r.left,r.top,r.right,r.bottom],log:[lr.left,lr.top,lr.right,lr.bottom],count:workspace.querySelectorAll('.chat-scroll-jump').length,overflow:document.documentElement.scrollWidth-document.documentElement.clientWidth}})()");
 const scrollTop=()=>evaluate("workspace.querySelector('.conversation-log').scrollTop=0;true");
 async function bottom(){await until("Math.max(0,workspace.querySelector('.conversation-log').scrollHeight-workspace.querySelector('.conversation-log').scrollTop-workspace.querySelector('.conversation-log').clientHeight)<3",4000);await wait(250);const s=await state();assert.ok(!s.visible&&s.inert&&s.tab===-1&&s.distance<3,JSON.stringify(s));return s}
 async function visible(){await until("workspace.querySelector('.chat-scroll-jump')?.classList.contains('visible')");await wait(240);const s=await state();assert.ok(s.visible&&!s.inert&&s.tab===0&&s.distance>120&&s.count===1&&s.overflow<=1,JSON.stringify(s));assert.ok(s.button[0]>=s.log[0]-1&&s.button[2]<=s.log[2]+1&&s.button[1]>=s.log[1]-1&&s.button[3]<s.composerTop+1&&s.button[3]<=s.log[3]+1,JSON.stringify(s));assert.ok(s.button[2]-s.button[0]>=43&&s.button[3]-s.button[1]>=43,JSON.stringify(s));return s}
 async function seed(){
  await evaluate("(()=>{go('chat');const c=currentChat();c.messages=Array.from({length:24},(_,i)=>({role:i%2?'assistant':'user',content:(i%2?'Синтетический ответ ':'Синтетический запрос ')+i+'\\n\\n'+('Проверочный текст для длинной переписки. '.repeat(20)),model:'qwen3.5:0.8b'}));c.pending=false;c.status='';activeChatView.update();return true})()");
  await until("!!workspace.querySelector('.chat-scroll-jump')");
  await evaluate("(()=>{const l=workspace.querySelector('.conversation-log');l.scrollTop=l.scrollHeight;return true})()");await bottom();
 }
 for(const [w,h,mobile] of [[1440,900,false],[390,844,true],[320,680,true]]){
  await send('Emulation.setDeviceMetricsOverride',{width:w,height:h,mobile,deviceScaleFactor:1});
  await send('Emulation.setTouchEmulationEnabled',{enabled:mobile,maxTouchPoints:5});await wait(250);
  for(const theme of ['dark','light']){
   await evaluate("document.documentElement.classList.toggle('light',"+(theme==='light')+");true");await seed();
   await scrollTop();const idle=await visible();assert.equal(idle.mode,'idle');
   await evaluate("(()=>{const c=currentChat();c.pending=true;c.status='Синтетический ответ готовится';activeChatView.update();return true})()");await until("workspace.querySelector('.chat-scroll-jump').dataset.state==='pending'");await wait(200);const busy=await state();assert.ok(busy.top<3&&busy.dotVisibility==='visible'&&busy.dotAnimation==='studio-chat-scroll-dot'&&busy.label.includes('готовится ответ'),JSON.stringify(busy));
   await evaluate("(()=>{const c=currentChat();c.pending=false;c.messages.push({role:'assistant',content:'Новый синтетический ответ',model:'qwen3.5:0.8b'});activeChatView.update();return true})()");await until("workspace.querySelector('.chat-scroll-jump').dataset.state==='unread'");await wait(220);const unread=await state();assert.ok(unread.top<3&&unread.dotVisibility==='visible'&&unread.dotAnimation==='none'&&unread.label.includes('есть новый ответ'),JSON.stringify(unread));
   if(!mobile){
    await evaluate("workspace.querySelector('.chat-scroll-jump').focus();true");
    await send('Input.dispatchKeyEvent',{type:'keyDown',key:'Enter',code:'Enter',text:'\r',unmodifiedText:'\r',windowsVirtualKeyCode:13,nativeVirtualKeyCode:13});await send('Input.dispatchKeyEvent',{type:'keyUp',key:'Enter',code:'Enter',windowsVirtualKeyCode:13,nativeVirtualKeyCode:13});
   }else{
    const x=(unread.button[0]+unread.button[2])/2,y=(unread.button[1]+unread.button[3])/2;
    await send('Input.dispatchTouchEvent',{type:'touchStart',touchPoints:[{x,y,radiusX:2,radiusY:2}]});await send('Input.dispatchTouchEvent',{type:'touchEnd',touchPoints:[]});
   }
   await wait(100);const progress=await state();assert.ok(progress.top>unread.top&&progress.distance>3,JSON.stringify(progress));
   const finished=await bottom();assert.equal(finished.mode,'idle');
   await evaluate("(()=>{const c=currentChat();c.messages.push({role:'assistant',content:'Ответ на нижней позиции',model:'qwen3.5:0.8b'});activeChatView.update();return true})()");await bottom();
   checks.push({w,h,mobile,theme,pendingDots:true,unreadDots:true,positionInsideLog:true,keyboardOrTouch:true,smoothIntermediate:true});
  }
 }
 await send('Emulation.setEmulatedMedia',{features:[{name:'prefers-reduced-motion',value:'reduce'}]});
 await scrollTop();await visible();await evaluate("(()=>{const c=currentChat();c.pending=true;activeChatView.update();return true})()");await until("workspace.querySelector('.chat-scroll-jump').dataset.state==='pending'");const reduced=await state();assert.equal(reduced.dotAnimation,'none');assert.equal(reduced.transition,'0s');
 await evaluate("workspace.querySelector('.chat-scroll-jump').click();true");await wait(100);assert.ok((await state()).distance<3);
 await evaluate("go('models');true");assert.equal(await evaluate("document.querySelectorAll('.chat-scroll-jump').length"),0);
 await evaluate("go('chat');true");await until("document.querySelectorAll('.chat-scroll-jump').length===1");
 console.log(JSON.stringify({passed:true,checks,reducedMotion:true,disposalAndRemount:true}));
}finally{
 server.close();server.closeAllConnections();
 try{if(ws?.readyState===WebSocket.OPEN){ws.send(JSON.stringify({id:9000,method:'Browser.close'}));await wait(700);ws.close()}}catch{}
 if(child&&child.exitCode===null){child.kill();await new Promise(r=>child.once('exit',r)).catch(()=>{})}
 const realBase=await fs.realpath(temp),realProfile=await fs.realpath(profile).catch(()=>null);
 if(realProfile&&path.dirname(realProfile)===realBase&&path.basename(realProfile)==='profile')await fs.rm(realProfile,{recursive:true,force:true,maxRetries:3}).catch(()=>{});
}