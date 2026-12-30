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



 await evaluate("go('chat');true");await until("!!document.querySelector('.chat-work-mode')");
 await evaluate(`(()=>{window.onlineCalls=[];window.StudioOnline.sendFromChat=async(_,prompt)=>{onlineCalls.push(prompt);return onlineCalls.length===1?null:{text:'Синтетический онлайн-ответ',model:'fixture/free',provider:'fixture'}};const c=currentChat();c.messages=[{role:'user',content:'Старая фраза'},{role:'assistant',content:'Старый ответ'}];activeChatView.update();c.chatMode='online';activeChatView.update();const p=document.querySelector('.chat-composer textarea');p.value='Только текущий текст';p.dispatchEvent(new Event('input',{bubbles:true}));document.querySelector('.send-button').click();return true})()`);
 await until("onlineCalls.length===1&&!currentChat().pending");assert.equal(await evaluate("currentChat().draft"),'Только текущий текст');assert.equal(await evaluate("currentChat().messages.length"),2);
 await evaluate("document.querySelector('.send-button').click();true");await until("onlineCalls.length===2&&!currentChat().pending");assert.deepEqual(await evaluate('onlineCalls'),['Только текущий текст','Только текущий текст']);assert.equal(await evaluate("currentChat().messages.at(-1).content"),'Синтетический онлайн-ответ');assert.equal(await evaluate("document.querySelector('.chat-composer textarea').value"),'');
 assert.equal(await evaluate("JSON.parse(sessionStorage.getItem('localAIChatHistory.v2')).find(x=>x.id===currentChat().id).chatMode"),'online');
 await evaluate(`(()=>{const c=currentChat();c.projectId='fixture-project';c.projectName='Синтетический проект';const old=window.fetch;window.fetch=async (u,o={})=>{if(String(u).startsWith('/v1/projects/files?'))return new Response(JSON.stringify({files:[{path:'notes.md',textEditable:true},{path:'photo.png',binary:true}]}),{status:200,headers:{'Content-Type':'application/json'}});if(String(u)==='/v1/knowledge'||String(u)==='/v1/knowledge/rules')return new Response(JSON.stringify({revision:1,rules:'Синтетические правила',skills:[]}),{status:200,headers:{'Content-Type':'application/json'}});return old(u,o)};document.querySelector('.chat-active-menu').click();return true})()`);
 await until("document.querySelector('dialog.chat-action-dialog[open]')");await evaluate("Array.from(document.querySelectorAll('dialog[open] button')).find(b=>b.textContent.includes('Правила и файлы')).click();true");await until("document.querySelector('.chat-context-dialog[open] input[type=checkbox]')");assert.equal(await evaluate("document.querySelectorAll('.chat-context-dialog input[type=checkbox]').length"),1);await evaluate("document.querySelector('.chat-context-dialog input[type=checkbox]').click();Array.from(document.querySelectorAll('.chat-context-dialog button')).find(b=>b.textContent==='Применить').click();true");await until("currentChat().selectedFiles?.includes('notes.md')");
 await evaluate("go('agent');true");await until("document.querySelector('.agent-dlg-task-toggle')");await evaluate("document.querySelector('.agent-dlg-task-toggle').click();true");await until("document.querySelector('.agent-rules-link')");await evaluate("document.querySelector('.agent-rules-link').click();true");await until("document.querySelector('.px-rules-input')?.value==='Синтетические правила'");assert.equal(await evaluate("document.querySelector('.px-tab[aria-selected=true]').textContent"),'Правила и навыки');
 console.log(JSON.stringify({passed:true,onlineNoHistory:true,onlineCancelPreservesDraft:true,onlinePersisted:true,contextSelected:true,agentRulesShortcut:true}));
}finally{
 server.close();server.closeAllConnections();
 try{if(ws?.readyState===WebSocket.OPEN){ws.send(JSON.stringify({id:9000,method:'Browser.close'}));await wait(700);ws.close()}}catch{}
 if(child&&child.exitCode===null){child.kill();await new Promise(r=>child.once('exit',r)).catch(()=>{})}
 const realBase=await fs.realpath(temp),realProfile=await fs.realpath(profile).catch(()=>null);
 if(realProfile&&path.dirname(realProfile)===realBase&&path.basename(realProfile)==='profile')await fs.rm(realProfile,{recursive:true,force:true,maxRetries:3}).catch(()=>{});
}