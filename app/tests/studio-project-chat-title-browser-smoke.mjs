// Synthetic project chat titles: local model calls are mocked; no user data.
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
const temp=await fs.mkdtemp(path.join(os.tmpdir(),'studio-project-chat-title-')),profile=path.join(temp,'profile');
const fixture=await startFixture(root,{testHistory:true});
const {server,base}=fixture;
fixture.setProjects([{id:'fixture-math',name:'Mathematics'},{id:'legacy-project',name:'Legacy project'}]);
fixture.setHistory([
 {id:'legacy',title:'Legacy project',projectId:'legacy-project',projectName:'Legacy project',updated:100,messages:[]},
 {id:'historical',title:'Legacy project',projectId:'legacy-project',projectName:'Legacy project',updated:90,messages:[{role:'user',content:'Historical message'}]},
 {id:'manual-legacy',title:'Legacy project',titleManual:true,projectId:'legacy-project',projectName:'Legacy project',updated:80,messages:[]},
 {id:'english-placeholder',title:'New chat',projectId:'legacy-project',projectName:'Legacy project',updated:70,messages:[]},
 {id:'manual-english',title:'New chat',titleManual:true,projectId:'legacy-project',projectName:'Legacy project',updated:60,messages:[]}
],1);
const oldRequest=server.listeners('request')[0];server.removeListener('request',oldRequest);server.on('request',(req,res)=>{
 if(req.url==='/v1/chat/completions'){
  req.resume();req.on('end',()=>{res.writeHead(202,{'Content-Type':'application/json'});res.end(JSON.stringify({id:globalThis.crypto.randomUUID(),kind:'chat',state:'done',model:'fixture',metrics:{totalMs:90988,queuedMs:0,cleanupMs:528,usage:{outputTokens:62,generationMs:12155.8,engineLoadMs:37110.7,promptEvalMs:38918.8}},result:{text:'Synthetic answer',tokens:62,seconds:12.1558}}))});return;
 }
 return oldRequest(req,res);
});
let child,ws,sequence=0;const pending=new Map();
function send(method,params={}){return new Promise((resolve,reject)=>{const id=++sequence;pending.set(id,{resolve,reject});ws.send(JSON.stringify({id,method,params}))})}
async function evaluate(expression){const r=await send('Runtime.evaluate',{expression,returnByValue:true,awaitPromise:true});if(r.exceptionDetails)throw Error(r.exceptionDetails.exception?.description||r.exceptionDetails.text);return r.result.value}
async function until(expression,timeout=14000){const end=Date.now()+timeout;while(Date.now()<end){if(await evaluate(expression))return;await wait(100)}throw Error('UI timeout: '+expression)}
async function screenshot(name){await fs.writeFile(path.join(temp,name),Buffer.from((await send('Page.captureScreenshot',{format:'png'})).data,'base64'))}
try{
 child=spawn(chrome,['--headless=new','--disable-gpu','--disable-extensions','--disable-background-networking','--renderer-process-limit=1','--no-first-run','--no-default-browser-check','--remote-debugging-port=0','--user-data-dir='+profile,'--window-size=1440,900','about:blank'],{windowsHide:true,stdio:'ignore'});
 let port;for(let i=0;i<80;i++){try{port=Number((await fs.readFile(path.join(profile,'DevToolsActivePort'),'utf8')).split(/\r?\n/)[0]);if(port)break}catch{}await wait(200)}if(!port)throw Error('Chrome debug port unavailable');
 const tabs=await (await fetch('http://127.0.0.1:'+port+'/json/list')).json(),target=tabs.find(t=>t.type==='page');ws=new WebSocket(target.webSocketDebuggerUrl);
 await new Promise((resolve,reject)=>{ws.addEventListener('open',resolve,{once:true});ws.addEventListener('error',reject,{once:true})});ws.addEventListener('message',e=>{const x=JSON.parse(e.data);if(x.id&&pending.has(x.id)){const p=pending.get(x.id);pending.delete(x.id);x.error?p.reject(Error(x.error.message)):p.resolve(x.result)}});
 await send('Page.enable');await send('Runtime.enable');await send('Page.navigate',{url:base});
 await until("document.readyState==='complete'");
 await evaluate("sessionStorage.setItem('localAIKey','audit-fixture');true");await send('Page.reload');await until("document.documentElement.dataset.boot==='ready'");await evaluate("go('chat');true");
 await until("document.querySelector('.px-sidebar-select[data-project=fixture-math]')");
 // Existing legacy empty project title is normalized, while past and manual titles survive.
 await until("syncReady&&!syncFlight&&!syncInitFlight");
 assert.ok(await evaluate("chatSessions.find(c=>c.id==='legacy').title===defaultNewChatTitle()&&chatSessions.find(c=>c.id==='historical').title==='Legacy project'&&chatSessions.find(c=>c.id==='manual-legacy').title==='Legacy project'"));
 await evaluate("document.querySelector('.px-sidebar-select[data-project=fixture-math]').click();true");
 await until("currentChat().projectId==='fixture-math'");
 const first=await evaluate("currentChat().id");
 assert.ok(await evaluate("currentChat().title===defaultNewChatTitle()&&document.querySelector('.chat-identity h2').textContent===defaultNewChatTitle()&&document.querySelector('[data-chat-id='+currentChat().id+']').textContent.includes(defaultNewChatTitle())"));
 async function prompt(value){
  await evaluate("(()=>{const t=document.querySelector('.chat-composer textarea');t.value="+JSON.stringify(value)+";t.dispatchEvent(new Event('input',{bubbles:true}));document.querySelector('.send-button').click();return true})()");
  await until("!currentChat().pending&&currentChat().messages.at(-1)?.role==='assistant'");
 }
 await prompt('First meaningful question');
 assert.ok(await evaluate("(()=>{const s=document.querySelector('.chat-message-stats');return s.textContent.includes('Всего: 1 мин 30 с')&&s.textContent.includes('Генерация: 12.2 с')&&s.title.includes('Загрузка модели: 37.1 с')})()"));
 assert.ok(await evaluate("currentChat().title==='First meaningful question'&&document.querySelector('.chat-identity h2').textContent==='First meaningful question'"));
 await prompt('Second message should not rename');
 assert.equal(await evaluate("currentChat().title"),'First meaningful question');
 assert.ok(await evaluate("chatSessions.find(c=>c.id==='english-placeholder').title===defaultNewChatTitle()&&chatSessions.find(c=>c.id==='manual-english').title==='New chat'&&restoredChatTitle({title:'New chat',messages:[]})===defaultNewChatTitle()"));
 // New project chat via the actual plus button, then manual rename before first prompt.
 await evaluate("document.querySelector('.px-sidebar-project-entry:has([data-project=fixture-math]) .px-sidebar-new').click();true");await until("currentChat().projectId==='fixture-math'&&currentChat().id!=="+JSON.stringify(first));
 const manual=await evaluate("currentChat().id");
 assert.ok(await evaluate("currentChat().title===defaultNewChatTitle()"));
 await evaluate("document.querySelector('.chat-active-menu').click();true");await until("document.querySelector('.chat-action-dialog[open]')");
 await evaluate("document.querySelectorAll('.chat-action-list button')[1].click();true");await until("document.querySelector('.dialog-backdrop form input')");
 await evaluate("(()=>{const f=document.querySelector('.dialog-backdrop form');f.querySelector('input').value='Manual custom name';f.requestSubmit();return true})()");
 await until("currentChat().title==='Manual custom name'&&currentChat().titleManual===true&&syncReady&&!syncDirty&&!syncFlight");
 assert.ok(fixture.getHistory().chats.find(c=>c.id===manual)?.titleManual);
 await send('Page.reload');await until("document.documentElement.dataset.boot==='ready'&&syncReady&&currentChat()?.id==="+JSON.stringify(manual));
 await prompt('Do not overwrite my name');
 assert.ok(await evaluate("currentChat().title==='Manual custom name'&&currentChat().titleManual===true"));
 await until("syncReady&&!syncDirty&&!syncFlight");
 assert.equal(fixture.getHistory().chats.find(c=>c.id===manual).title,'Manual custom name');
 assert.equal(fixture.getHistory().chats.find(c=>c.id===first).title,'First meaningful question');
 // Simultaneous manual rename and automatic title for the same first message keep manual title.
 assert.ok(await evaluate("(()=>{const a={id:'merge-fixture',title:'Manual',titleManual:true,updated:1,messages:[]},b={id:'merge-fixture',title:'First prompt',updated:2,messages:[{role:'user',content:'First prompt'}]};const r=mergeRemote([a],[b])[0];return r.title==='Manual'&&r.titleManual===true&&r.messages.length===1})()"));
 console.log(JSON.stringify({passed:true,newProjectChat:true,firstMessage:true,secondMessagePreserved:true,manualRenameAndReload:true,legacyEmpty:true,concurrentManual:true}));
}finally{
 server.close();server.closeAllConnections();try{if(ws?.readyState===WebSocket.OPEN){ws.send(JSON.stringify({id:9000,method:'Browser.close'}));await wait(650);ws.close()}}catch{}
 if(child&&child.exitCode===null){child.kill();await new Promise(r=>child.once('exit',r)).catch(()=>{})}
 const realBase=await fs.realpath(temp),realProfile=await fs.realpath(profile).catch(()=>null);
 if(realProfile&&path.dirname(realProfile)===realBase&&path.basename(realProfile)==='profile')await fs.rm(realProfile,{recursive:true,force:true,maxRetries:3}).catch(()=>{});
}
