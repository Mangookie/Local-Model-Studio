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
 await evaluate(`(()=>{const c=currentChat();c.messages=[{role:'user',content:'Первый запрос'},{role:'assistant',content:'Первый ответ'},{role:'user',content:'Второй запрос'},{role:'assistant',content:'Второй ответ'},{role:'user',content:'Третий запрос'},{role:'assistant',content:'Третий ответ'}];activeChatView.update();return true})()`);
 await until("document.querySelectorAll('.user-message-menu').length===3");
 await evaluate("document.querySelectorAll('.user-message-menu')[1].click();true");await until("document.querySelector('.chat-message-actions-dialog[open]')");
 await evaluate("Array.from(document.querySelectorAll('.chat-message-actions-dialog button')).find(b=>b.textContent.includes('Изменить')).click();true");await until("document.querySelector('.chat-composer textarea').value==='Второй запрос'");assert.equal(await evaluate("currentChat().messages.length"),6);
 await evaluate("document.querySelectorAll('.chat-outline-tick')[1].dispatchEvent(new MouseEvent('contextmenu',{bubbles:true,cancelable:true,button:2}));true");await until("document.querySelector('.chat-message-actions-dialog[open]')");assert.ok(await evaluate("Array.from(document.querySelectorAll('.chat-message-actions-dialog button')).some(b=>b.textContent.includes('Перейти к запросу'))"));await evaluate("Array.from(document.querySelectorAll('.chat-message-actions-dialog button')).find(b=>b.textContent.includes('Удалить')).click();true");
 await until("Array.from(document.querySelectorAll('button')).some(b=>b.textContent==='Отмена'&&b.getBoundingClientRect().width>0)");await evaluate("Array.from(document.querySelectorAll('button')).find(b=>b.textContent==='Отмена'&&b.getBoundingClientRect().width>0).click();true");await wait(300);assert.equal(await evaluate("currentChat().messages.length"),6);
 await evaluate("document.querySelectorAll('.chat-outline-tick')[1].dispatchEvent(new MouseEvent('contextmenu',{bubbles:true,cancelable:true,button:2}));true");await until("document.querySelector('.chat-message-actions-dialog[open]')");assert.ok(await evaluate("Array.from(document.querySelectorAll('.chat-message-actions-dialog button')).some(b=>b.textContent.includes('Перейти к запросу'))"));await evaluate("Array.from(document.querySelectorAll('.chat-message-actions-dialog button')).find(b=>b.textContent.includes('Удалить')).click();true");
 await until("Array.from(document.querySelectorAll('button')).some(b=>b.textContent==='Подтвердить'&&b.getBoundingClientRect().width>0)");await evaluate("Array.from(document.querySelectorAll('button')).find(b=>b.textContent==='Подтвердить'&&b.getBoundingClientRect().width>0).click();true");
 await until("currentChat().messages.length===4");assert.deepEqual(await evaluate("currentChat().messages.map(m=>m.content)"),['Первый запрос','Первый ответ','Третий запрос','Третий ответ']);assert.equal(await evaluate("document.querySelectorAll('.chat-outline-tick').length"),2);
 await send('Emulation.setDeviceMetricsOverride',{width:320,height:844,mobile:true,deviceScaleFactor:1});await wait(300);await evaluate("document.querySelector('.user-message-menu').click();true");await until("document.querySelector('.chat-message-actions-dialog[open]')");const mobile=await evaluate(`(()=>{const d=document.querySelector('.chat-message-actions-dialog'),b=document.querySelector('.user-message-menu'),r=d.getBoundingClientRect();return {width:r.width,left:r.left,right:r.right,target:b.getBoundingClientRect().width,overflow:document.documentElement.scrollWidth-document.documentElement.clientWidth}})()`);assert.ok(mobile.left>=0&&mobile.right<=321&&mobile.target>=44&&mobile.overflow<=1,JSON.stringify(mobile));await evaluate("document.querySelector('.chat-message-actions-dialog .chat-dialog-close').click();true");
 console.log(JSON.stringify({passed:true,editPreservesOriginal:true,cancelPreserves:true,deleteOnlySelectedTurn:true,outlineUpdates:true,mobile}));
}finally{
 server.close();server.closeAllConnections();
 try{if(ws?.readyState===WebSocket.OPEN){ws.send(JSON.stringify({id:9000,method:'Browser.close'}));await wait(700);ws.close()}}catch{}
 if(child&&child.exitCode===null){child.kill();await new Promise(r=>child.once('exit',r)).catch(()=>{})}
 const realBase=await fs.realpath(temp),realProfile=await fs.realpath(profile).catch(()=>null);
 if(realProfile&&path.dirname(realProfile)===realBase&&path.basename(realProfile)==='profile')await fs.rm(realProfile,{recursive:true,force:true,maxRetries:3}).catch(()=>{});
}