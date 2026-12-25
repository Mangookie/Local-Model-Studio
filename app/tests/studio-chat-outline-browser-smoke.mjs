import {fileURLToPath as studioPath} from 'node:url';
import fs from 'node:fs/promises';
import path from 'node:path';
import os from 'node:os';
import {spawn} from 'node:child_process';
import assert from 'node:assert/strict';
import {setTimeout as wait} from 'node:timers/promises';
const root=studioPath(new URL('../../',import.meta.url)),chrome=(process.env.STUDIO_CHROME || 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe');
const temp=await fs.mkdtemp(path.join(os.tmpdir(),'studio-chat-keyboard-smoke-')),profile=path.join(temp,'profile');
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



 await evaluate("go('chat');true");await until("!!document.querySelector('.chat-composer')");
 await evaluate(`(()=>{const c=currentChat();c.messages=[];for(let i=1;i<=12;i++){c.messages.push({role:'user',content:'Тестовый запрос '+i},{role:'assistant',content:'Ответ '+i+' '+('Раздел с синтетическим текстом. '.repeat(24))})}activeChatView.update();return true})()`);
 await wait(450);
 const getState=()=>evaluate(`(()=>{const rail=document.querySelector('.chat-outline'),log=document.querySelector('.conversation-log'),ticks=[...rail.querySelectorAll('.chat-outline-tick')];return {count:ticks.length,active:ticks.findIndex(b=>b.getAttribute('aria-current')==='location'),scroll:log.scrollTop,max:log.scrollHeight-log.clientHeight,visible:rail.getBoundingClientRect().width>0,overflow:document.documentElement.scrollWidth-document.documentElement.clientWidth,log:log.getBoundingClientRect().width,rail:rail.getBoundingClientRect().width}})()`);
 let initial=await getState();assert.equal(initial.count,12);assert.ok(initial.visible&&initial.overflow<=1,JSON.stringify(initial));
 await evaluate("document.querySelector('.chat-outline-tick').click();true");await until('document.querySelector(".conversation-log").scrollTop<55',6000);let first=await getState();assert.equal(first.active,0);
 await send('Page.bringToFront');const tick=await evaluate("(()=>{const b=document.querySelectorAll('.chat-outline-tick')[6];b.scrollIntoView({block:'nearest'});const r=b.getBoundingClientRect();return {x:r.left+r.width/2,y:r.top+r.height/2}})()");await send('Input.dispatchMouseEvent',{type:'mouseMoved',x:tick.x,y:tick.y});await wait(250);assert.equal(await evaluate("document.querySelector('.chat-outline-preview strong').textContent"),'Тестовый запрос 7');assert.ok(await evaluate("document.querySelector('.chat-outline-preview').classList.contains('visible')"));await fs.writeFile(path.join(temp,'outline-desktop.png'),Buffer.from((await send('Page.captureScreenshot',{format:'png'})).data,'base64'));
 await evaluate("document.querySelectorAll('.chat-outline-tick')[6].click();true");await wait(850);let middle=await getState();assert.equal(middle.active,6);assert.ok(middle.scroll>first.scroll);
 await evaluate("document.querySelector('.conversation-log').scrollTop=document.querySelector('.conversation-log').scrollHeight;true");await wait(200);assert.equal((await getState()).active,11);
 await send('Emulation.setEmulatedMedia',{features:[{name:'prefers-reduced-motion',value:'reduce'}]});
 const mobile=[];for(const w of [390,320]){await send('Emulation.setDeviceMetricsOverride',{width:w,height:844,mobile:true,deviceScaleFactor:1});await wait(350);const s=await getState();assert.ok(!s.visible&&s.overflow<=1,JSON.stringify(s));await evaluate("document.querySelector('.chat-outline-trigger').click();true");await wait(200);const m=await evaluate(`(()=>{const d=document.querySelector('.chat-outline-dialog'),b=d.querySelector('.chat-outline-mobile-item'),t=document.querySelector('.chat-outline-trigger');const r=d.getBoundingClientRect();return {open:d.open,count:d.querySelectorAll('.chat-outline-mobile-item').length,dialog:[r.left,r.right,r.top,r.bottom],target:b.getBoundingClientRect().height,trigger:t.getBoundingClientRect().width}})()`);assert.ok(m.open&&m.count===12&&m.dialog[0]>=0&&m.dialog[1]<=w+1&&m.target>=44&&m.trigger>=44,JSON.stringify(m));await evaluate("document.querySelectorAll('.chat-outline-mobile-item')[2].click();true");await wait(350);assert.ok(!await evaluate("document.querySelector('.chat-outline-dialog').open"));assert.equal((await getState()).active,2);mobile.push({w,...m});}
 await evaluate("go('home');go('chat');true");await until("document.querySelectorAll('.chat-outline-tick').length===12");
 console.log(JSON.stringify({passed:true,initial,first,middle,mobile,recreated:true,screenshots:temp}));
}finally{
 server.close();server.closeAllConnections();
 try{if(ws?.readyState===WebSocket.OPEN){ws.send(JSON.stringify({id:9000,method:'Browser.close'}));await wait(700);ws.close()}}catch{}
 if(child&&child.exitCode===null){child.kill();await new Promise(r=>child.once('exit',r)).catch(()=>{})}
 const realBase=await fs.realpath(temp),realProfile=await fs.realpath(profile).catch(()=>null);
 if(realProfile&&path.dirname(realProfile)===realBase&&path.basename(realProfile)==='profile')await fs.rm(realProfile,{recursive:true,force:true,maxRetries:3}).catch(()=>{});
}