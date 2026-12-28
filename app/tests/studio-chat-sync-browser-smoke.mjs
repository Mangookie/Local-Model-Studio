import {fileURLToPath as studioPath} from 'node:url';
import fs from 'node:fs/promises';
import path from 'node:path';
import os from 'node:os';
import {spawn} from 'node:child_process';
import assert from 'node:assert/strict';
import {setTimeout as wait} from 'node:timers/promises';
const root=studioPath(new URL('../../',import.meta.url)),chrome=(process.env.STUDIO_CHROME || 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe');
const temp=await fs.mkdtemp(path.join(os.tmpdir(),'studio-model-picker-smoke-')),profile=path.join(temp,'profile');
import {startFixture} from './studio-browser-fixture.mjs';
const {server,base,setFreeGiB,setHistory,getHistory,getHistoryCalls,setProjects,setHistoryOffline}=await startFixture(root,{testHistory:true});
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
 setProjects([{id:'project-host',name:'Проект сервера',origin:{id:'host',name:'Сервер Studio',kind:'desktop'}},{id:'project-pad',name:'Проект ноутбука',origin:{id:'pad-fixture',name:'Ноутбук',kind:'laptop'}}]);
 await evaluate("sessionStorage.setItem('localAIKey',"+JSON.stringify(key)+");localStorage.setItem('localAIHistorySync','off');true");await send('Page.reload');
 await until("document.querySelector('#shell')&&!document.querySelector('#shell').classList.contains('hidden')&&window.StudioCharts");


 const msg=(role,content)=>({role,content,model:role==='assistant'?'qwen2.5-coder:7b':'',hadImage:false,attachmentRefs:[]});
 const chat=(id,updated,messages,title='Fixture '+id)=>({id,title,model:'qwen2.5-coder:7b',chatMode:'chat',reasoning:false,pinned:false,archived:false,updated,messages});
 const local=chat('shared',100,[msg('user','start'),msg('assistant','answer')]),remote=chat('remote',80,[msg('user','other device')]);
 await until("syncReady&&!syncFlight&&!syncInitFlight");assert.ok(getHistoryCalls().gets>=1,'default automatic sync even for old disabled preference');
 setHistory([remote]);
 await evaluate("go('chat');true");
 await evaluate("chatSessions=["+JSON.stringify(local)+"];chatSessions[0].draft='local unsent draft';activeChatId='shared';saveChats(false);go('chat');true");
 await evaluate("window.dispatchEvent(new Event('focus'));true");
 await until("syncEnabled()&&syncReady&&!syncDirty&&!syncFlight&&chatSessions.some(c=>c.id==='remote')");
 assert.equal(await evaluate("document.querySelectorAll('.dialog-backdrop').length"),0);
 assert.equal(await evaluate("chatSessions.find(c=>c.id==='shared').draft"),'local unsent draft');
 assert.deepEqual(new Set(getHistory().chats.map(c=>c.id)),new Set(['shared','remote']));
 // Remote append after a verified shared revision, then reload this very tab.
 const first=getHistory();const changed=first.chats.map(c=>c.id==='shared'?{...c,updated:200,messages:[...c.messages,msg('user','remote append')]}:c);
 setHistory(changed);const rev=getHistory().revision;
 await send('Page.reload');await wait(550);
 await until("typeof syncReady!=='undefined'&&syncReady&&chatSessions.find(c=>c.id==='shared')?.messages.length===3");
 assert.equal(await evaluate("chatSessions.find(c=>c.id==='shared').draft"),'local unsent draft');
 assert.equal(getHistory().revision,rev);assert.equal(await evaluate("document.querySelectorAll('.dialog-backdrop').length"),0);
 // A concurrent disjoint edit triggers the real 409 retry path.
 setHistory([...getHistory().chats,chat('other',300,[msg('user','new remote')])]);
 await evaluate("(()=>{const c=chatSessions.find(c=>c.id==='shared');c.messages.push({role:'assistant',content:'local append',model:'qwen2.5-coder:7b'});c.updated=400;saveChats();return true})()");
 await until("syncReady&&!syncDirty&&!syncFlight&&chatSessions.some(c=>c.id==='other')");
 assert.ok(getHistoryCalls().conflicts>=1);
 assert.equal(getHistory().chats.find(c=>c.id==='shared').messages.length,4);
 assert.ok(getHistory().chats.some(c=>c.id==='other'));
 // Both clients edit the same conversation differently: preserve both branches,
 // then verify a reload never introduces another duplicate.
 setHistory(getHistory().chats.map(c=>c.id==='shared'?{...c,updated:500,messages:[msg('user','remote divergent')]}:c));
 await evaluate("(()=>{const c=chatSessions.find(c=>c.id==='shared');c.messages=[{role:'user',content:'local divergent',model:''}];c.updated=600;saveChats();return true})()");
 await until("syncReady&&!syncDirty&&!syncFlight&&chatSessions.some(c=>c.id.startsWith('conflict-'))");
 const branches=getHistory().chats.filter(c=>c.id==='shared'||c.id.startsWith('conflict-'));assert.equal(branches.length,2);assert.deepEqual(new Set(branches.map(c=>c.messages[0].content)),new Set(['local divergent','remote divergent']));
 const conflictRevision=getHistory().revision;
 await send('Page.reload');await wait(550);await until("typeof syncReady!=='undefined'&&syncReady");
 assert.equal(getHistory().revision,conflictRevision);assert.equal(await evaluate("chatSessions.filter(c=>c.id.startsWith('conflict-')).length"),1);
 // The toolbar title remains left and the privacy status is right-aligned.
 await evaluate("go('chat');true");await until("document.querySelector('.chat-toolbar-status')");
 const header=await evaluate("(()=>{const a=document.querySelector('.chat-identity').getBoundingClientRect(),b=document.querySelector('.chat-toolbar-status').getBoundingClientRect();return {status:document.querySelector('.chat-toolbar-status').title,titleRight:a.right,statusLeft:b.left}})()");
 assert.ok(header.status.includes('Локальный диалог')&&header.statusLeft>=header.titleRight-1);
 await fs.writeFile(path.join(temp,'chat-sync-header.png'),Buffer.from((await send('Page.captureScreenshot',{format:'png'})).data,'base64'));
 await send('Emulation.setDeviceMetricsOverride',{width:390,height:844,mobile:true,deviceScaleFactor:1});await wait(250);
 const mobileHeader=await evaluate("(()=>{const a=document.querySelector('.chat-toolbar-status'),r=a.getBoundingClientRect();return {right:r.right,width:r.width,short:a.dataset.short,overflow:document.documentElement.scrollWidth-innerWidth}})()");
 assert.ok(mobileHeader.right<=391&&mobileHeader.width>0&&mobileHeader.overflow<=1&&mobileHeader.short==='Локально');
 await fs.writeFile(path.join(temp,'chat-sync-header-mobile.png'),Buffer.from((await send('Page.captureScreenshot',{format:'png'})).data,'base64'));
 await send('Emulation.setDeviceMetricsOverride',{width:1440,height:900,mobile:false,deviceScaleFactor:1});
 // A change from another device is pulled on focus without any modal.
 setHistory([...getHistory().chats,chat('focus-remote',700,[msg('user','focus update')])]);
 await evaluate("window.dispatchEvent(new Event('focus'));true");await until("syncReady&&chatSessions.some(c=>c.id==='focus-remote')");
 assert.equal(await evaluate("document.querySelectorAll('.dialog-backdrop').length"),0);
 // Server reset must never be interpreted as deletion of all local chats.
 setHistory([],0);await evaluate("window.dispatchEvent(new Event('focus'));true");await until("syncReady&&!syncDirty&&!syncFlight");
 assert.equal(getHistory().chats.length,5);assert.ok(getHistory().chats.some(c=>c.id==='shared'));
 // Explicit deletion plus a concurrent remote append must not resurrect the
 // deleted conversation or erase the new remote one.
 setHistory([...getHistory().chats,chat('delete-peer',800,[msg('user','concurrent new chat')])]);
 await evaluate("syncDeleted.add('focus-remote');syncRememberBase();chatSessions=chatSessions.filter(c=>c.id!=='focus-remote');saveChats();true");
 await until("syncReady&&!syncDirty&&!syncFlight&&chatSessions.some(c=>c.id==='delete-peer')");
 assert.ok(!getHistory().chats.some(c=>c.id==='focus-remote')&&getHistory().chats.some(c=>c.id==='delete-peer'));
 // An interrupted write is retried on reconnect, with local text intact.
 setHistoryOffline(true);
 await evaluate("(()=>{const c=chatSessions.find(x=>x.id==='shared');c.messages.push({role:'assistant',content:'offline change',model:'qwen2.5-coder:7b'});c.updated=Date.now();saveChats();return true})()");
 await until("syncBlocked&&syncDirty");
 setHistoryOffline(false);await evaluate("window.dispatchEvent(new Event('online'));true");
 await until("syncReady&&!syncDirty&&!syncFlight");
 assert.ok(getHistory().chats.some(c=>c.messages.some(m=>m.content==='offline change')));
 // Visibility is a per-browser presentation choice, never a removal from the shared history.
 await until("document.querySelectorAll('.px-sidebar-select').length===2");
 await evaluate("(()=>{const box=document.querySelector('.px-sidebar-projects .px-device-filter');box.open=true;box.querySelector('[data-project-device=pad-fixture]').click();return true})()");
 await until("document.querySelectorAll('.px-sidebar-select').length===1&&!document.querySelector('[data-project=project-pad]')");
 assert.equal(await evaluate("window.LocalAIProjects.isVisible('project-pad')"),false);
 await fs.writeFile(path.join(temp,'device-filter-desktop.png'),Buffer.from((await send('Page.captureScreenshot',{format:'png'})).data,'base64'));
 const count=getHistory().chats.length;
 await evaluate("document.querySelector('.px-sidebar-projects .px-device-filter-actions button:last-child').click();true");
 await until("document.querySelectorAll('.px-sidebar-select').length===0");
 assert.equal(await evaluate("syncEnabled()&&!document.querySelector('.sync-disable-button')"),true);
 await send('Page.reload');await until("typeof syncReady!=='undefined'&&syncReady&&document.querySelector('.px-sidebar-projects .px-device-filter')");
 assert.equal(await evaluate("document.querySelectorAll('.px-sidebar-select').length"),0);
 assert.equal(getHistory().chats.length,count);
 await evaluate("document.querySelector('.px-sidebar-projects .px-device-filter-actions button:first-child').click();true");
 await until("document.querySelectorAll('.px-sidebar-select').length===2");
 assert.equal(await evaluate("document.querySelectorAll('.dialog-backdrop').length"),0);
 // Empty disclosure panels are absent, and a new ordinary chat immediately appears at the top of its group.
 await until("document.querySelector('.history-pinned-toggle')?.closest('.history-disclosure').hidden&&document.querySelector('.history-archive-toggle')?.closest('.history-disclosure').hidden");
 await evaluate("document.querySelector('.history-new-chat').click();true");
 await until("currentChat().title==='Новый чат'&&document.querySelector('.history-normal-list [data-chat-id]')?.dataset.chatId===activeChatId");
 const blankId=await evaluate("activeChatId");
 await evaluate("(()=>{chatSessions=chatSessions.filter(c=>c.id!=="+JSON.stringify(blankId)+");activeChatId='shared';const c=chatSessions.find(x=>x.id==='shared');c.pinned=true;const a=chatSessions.find(x=>x.id==='remote');a.archived=true;a.pinned=true;const p=chatSessions.find(x=>x.id==='other');p.projectId='project-pad';p.projectName='Проект ноутбука';p.title='Синтетический проектный диалог';saveChats();go('chat');return true})()");
 // History order, native context menu, independent collapsible groups and desktop header.
 await until("document.querySelector('.history-pinned-toggle')&&document.querySelector('.history-disclosure.disclosure-ready')");
 assert.equal(await evaluate("document.querySelector('#nav [data-page=chat]').nextElementSibling.dataset.page"),'projects');
 assert.equal(await evaluate("document.querySelectorAll('.history-row-menu,.chat-new-toggle').length"),0);
 assert.equal(await evaluate("getComputedStyle(document.querySelector('.chat-history-toggle')).display"),'none');
 assert.equal(await evaluate("document.querySelector('.history-search').nextElementSibling.classList.contains('history-new-chat')"),true);
 assert.deepEqual(await evaluate("[...document.querySelector('.history-items').children].slice(0,5).map(e=>e.classList.contains('history-disclosure')?e.querySelector('button').classList.contains('history-pinned-toggle')?'pinned':'archive':e.classList.contains('px-sidebar-projects')?'projects':e.classList.contains('history-unlisted-projects')?'unlisted':'normal')"),['pinned','normal','projects','unlisted','archive']);
 assert.equal(await evaluate("document.querySelector('#history-pinned-list [data-chat-id=remote]')===null"),true);
 await until("document.querySelector('.px-sidebar-project-entry [data-chat-id=other]')&&!document.querySelector('.history-normal-list [data-chat-id=other]')");
 assert.equal(await evaluate("document.querySelector('.history-normal-list [data-chat-id=other]')===null"),true);
 // Searches open only their matching group and retain the manual disclosure preferences.
 await evaluate("(()=>{const a=document.querySelector('.history-search');a.value='Синтетический проектный';a.dispatchEvent(new Event('input'));return true})()");
 await until("document.querySelector('.px-sidebar-project-entry.expanded [data-chat-id=other]')&&!document.querySelector('.px-sidebar-projects').hidden");
 await fs.writeFile(path.join(temp,'history-search-project.png'),Buffer.from((await send('Page.captureScreenshot',{format:'png'})).data,'base64'));
 assert.equal(await evaluate("document.querySelector('.history-pinned-toggle').closest('.history-disclosure').hidden&&document.querySelector('.history-normal-list').hidden&&document.querySelector('.history-archive-toggle').closest('.history-disclosure').hidden"),true);
 await evaluate("(()=>{const a=document.querySelector('.history-search');a.value='Fixture remote';a.dispatchEvent(new Event('input'));return true})()");
 await until("document.querySelector('.history-archive-toggle').getAttribute('aria-expanded')==='true'&&document.querySelector('#history-archive-list [data-chat-id=remote]')");
 assert.equal(await evaluate("document.querySelector('.history-pinned-toggle').closest('.history-disclosure').hidden&&document.querySelector('.px-sidebar-projects').hidden"),true);
 await evaluate("(()=>{const a=document.querySelector('.history-search');a.value='local divergent';a.dispatchEvent(new Event('input'));return true})()");
 await until("document.querySelector('.history-pinned-toggle').getAttribute('aria-expanded')==='true'&&document.querySelector('#history-pinned-list [data-chat-id=shared]')");
 await evaluate("(()=>{const a=document.querySelector('.history-search');a.value='no such matching fixture';a.dispatchEvent(new Event('input'));return true})()");
 assert.equal(await evaluate("!document.querySelector('.history-no-results').hidden"),true);
 await evaluate("(()=>{const a=document.querySelector('.history-search');a.value='';a.dispatchEvent(new Event('input'));return true})()");
 await until("document.querySelector('.history-archive-toggle').getAttribute('aria-expanded')==='false'&&document.querySelector('.history-pinned-toggle').getAttribute('aria-expanded')==='true'");
 assert.equal(await evaluate("document.querySelector('.history-no-results').hidden"),true);
 await evaluate("document.querySelector('.history-pinned-toggle').click();true");await wait(330);
 assert.equal(await evaluate("document.querySelector('#history-pinned-list').parentElement.inert"),true);
 await evaluate("document.querySelector('.history-pinned-toggle').click();true");await wait(330);
 const historyTarget=await evaluate("(()=>{const r=document.querySelector('[data-chat-id=shared]').getBoundingClientRect();return {x:r.x+r.width/2,y:r.y+r.height/2}})()");
 await send('Input.dispatchMouseEvent',{type:'mousePressed',button:'right',clickCount:1,...historyTarget});
 await send('Input.dispatchMouseEvent',{type:'mouseReleased',button:'right',clickCount:1,...historyTarget});
 await until("document.querySelector('.chat-action-dialog[open]')");
 assert.equal(await evaluate("document.querySelector('.chat-action-dialog[open] h3').textContent"),'Действия с чатом');
 await evaluate("document.querySelector('.chat-action-dialog[open] .chat-dialog-close').click();true");
 await until("!historyContextBusy&&!document.querySelector('.chat-action-dialog[open]')");
 await evaluate("document.querySelector('[data-chat-id=shared]').dispatchEvent(new KeyboardEvent('keydown',{key:'F10',shiftKey:true,bubbles:true,cancelable:true}));true");
 await until("document.querySelector('.chat-action-dialog[open]')");
 await evaluate("document.querySelector('.chat-action-dialog[open] .chat-dialog-close').click();true");
 await until("!historyContextBusy&&!document.querySelector('.chat-action-dialog[open]')");
 const initial=await evaluate("document.querySelector('#history-archive-list').closest('.history-disclosure-fold').getBoundingClientRect().height");
 assert.ok(initial<1);
 await evaluate("document.querySelector('.history-archive-toggle').click();true");await wait(90);
 const middle=await evaluate("document.querySelector('#history-archive-list').closest('.history-disclosure-fold').getBoundingClientRect().height");await wait(300);
 const expanded=await evaluate("document.querySelector('#history-archive-list').closest('.history-disclosure-fold').getBoundingClientRect().height");
 assert.ok(middle>0&&expanded>middle);assert.equal(await evaluate("document.querySelector('#history-archive-list [data-chat-id=remote]')!==null"),true);
 await fs.writeFile(path.join(temp,'history-groups-desktop.png'),Buffer.from((await send('Page.captureScreenshot',{format:'png'})).data,'base64'));
 await send('Emulation.setDeviceMetricsOverride',{width:390,height:844,mobile:true,deviceScaleFactor:1});await wait(300);
 await evaluate("document.querySelector('.chat-history-toggle').click();true");await until("document.querySelector('.chat-history-dialog[open] .px-device-filter')");
 await evaluate("document.querySelector('.chat-history-dialog[open] .px-device-filter').open=true;true");await wait(250);
 const mobileFilter=await evaluate("(()=>{const r=document.querySelector('.chat-history-dialog[open] .px-device-filter').getBoundingClientRect();return {left:r.left,right:r.right,overflow:document.documentElement.scrollWidth-innerWidth}})()");
 assert.ok(mobileFilter.left>=0&&mobileFilter.right<=391&&mobileFilter.overflow<=1);
 await fs.writeFile(path.join(temp,'device-filter-mobile.png'),Buffer.from((await send('Page.captureScreenshot',{format:'png'})).data,'base64'));
 // Real touch long-press on a row opens the identical dialog without switching the chat.
 await evaluate("document.querySelector('.chat-history-dialog[open] .px-device-filter').open=false;document.querySelector('[data-chat-id=shared]').scrollIntoView({block:'center'});true");await wait(200);
 const touch=await evaluate("(()=>{const r=document.querySelector('[data-chat-id=shared]').getBoundingClientRect();return {x:r.x+r.width/2,y:r.y+r.height/2,id:1}})()");
 await send('Emulation.setTouchEmulationEnabled',{enabled:true,maxTouchPoints:1});
 await send('Input.dispatchTouchEvent',{type:'touchStart',touchPoints:[touch]});await wait(650);
 assert.ok(await evaluate("!!document.querySelector('[data-chat-id=shared].history-long-press')&&!document.querySelector('.chat-action-dialog[open]')"));
 await send('Input.dispatchTouchEvent',{type:'touchEnd',touchPoints:[]});
 await until("document.querySelector('.chat-action-dialog[open]')");
 assert.equal(await evaluate("document.querySelector('.chat-action-dialog[open] .chat-dialog-head p').textContent"),'Fixture shared');
 await evaluate("document.querySelector('.chat-action-dialog[open] .chat-dialog-close').click();true");
 console.log(JSON.stringify({passed:true,noConfirmations:true,automaticRevisionRetry:true,localDraftPreserved:true,divergentCopies:branches.length,header,historyCalls:getHistoryCalls(),screenshots:temp}));

}finally{
 server.close();server.closeAllConnections();
 try{if(ws?.readyState===WebSocket.OPEN){ws.send(JSON.stringify({id:9000,method:'Browser.close'}));await wait(700);ws.close()}}catch{}
 if(child&&child.exitCode===null){child.kill();await new Promise(r=>child.once('exit',r)).catch(()=>{})}
 const realBase=await fs.realpath(temp),realProfile=await fs.realpath(profile).catch(()=>null);
 if(realProfile&&path.dirname(realProfile)===realBase&&path.basename(realProfile)==='profile')await fs.rm(realProfile,{recursive:true,force:true,maxRetries:3}).catch(()=>{});
}