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
const {server,base,setFreeGiB}=await startFixture(root);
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


 const checks=[];await evaluate("go('chat');true");await until("!!document.querySelector('.chat-model-trigger')");
 assert.equal(await evaluate("currentChat().model"),'qwen2.5-coder:7b','new chats default to Qwen Coder 7B');
 assert.equal(await evaluate("(()=>{const e=document.querySelector('.chat-empty');return e?.childElementCount===1&&e?.firstElementChild?.tagName==='H2'&&CHAT_WELCOME_LINES.includes(e.firstElementChild.textContent)})()"),true,'empty chat contains only the heading');
 await evaluate("go('home');true");await until("document.querySelector('.home-context .chat-default-model-select')?.options.length>1");
 assert.equal(await evaluate("document.querySelector('.chat-default-model-select').value"),'qwen2.5-coder:7b');
 const arrows=await evaluate("(()=>{const a=document.querySelector('.home-model-arrow'),b=document.querySelector('.home-agent-link>.line-icon'),d=document.querySelector('.home-model-value'),r=a.getBoundingClientRect(),q=b.getBoundingClientRect();return {same:a.innerHTML===b.innerHTML,dx:Math.abs(r.right-q.right),w:r.width,h:r.height,x:r.x+r.width/2,y:r.y+r.height/2,native:getComputedStyle(d,'::picker-icon').display,supported:CSS.supports('appearance','base-select')}})()");
 assert.ok(arrows.same&&arrows.dx<2&&arrows.w===17&&arrows.h===17,JSON.stringify(arrows));
 if(arrows.supported){assert.equal(arrows.native,'none');await send('Input.dispatchMouseEvent',{type:'mousePressed',x:arrows.x,y:arrows.y,button:'left',clickCount:1});await send('Input.dispatchMouseEvent',{type:'mouseReleased',x:arrows.x,y:arrows.y,button:'left',clickCount:1});await until("document.querySelector('.home-model-value').matches(':open')",3000);await send('Input.dispatchKeyEvent',{type:'keyDown',key:'Escape',code:'Escape',windowsVirtualKeyCode:27});await send('Input.dispatchKeyEvent',{type:'keyUp',key:'Escape',code:'Escape',windowsVirtualKeyCode:27});await until("!document.querySelector('.home-model-value').matches(':open')",3000);}

 await evaluate("(()=>{const d=document.querySelector('.chat-default-model-select');d.value='qwen3.5:4b';d.dispatchEvent(new Event('change',{bubbles:true}));return true})()");
 assert.equal(await evaluate("currentChat().model"),'qwen2.5-coder:7b','changing default does not overwrite existing chat');
 assert.equal(await evaluate("preferredChatModel()"),'qwen3.5:4b');
 await evaluate("go('chat');document.querySelector('.chat-model-trigger').click();true");await until("document.querySelector('.chat-model-dialog')?.open");
 assert.equal(await evaluate("document.querySelectorAll('.chat-default-model-select,.chat-default-settings').length"),0);
 await evaluate("document.querySelector('.chat-model-dialog').close();newChat();render();true");await until("currentChat().model==='qwen3.5:4b'");
 await evaluate("go('models');true");await until("document.querySelector('.catalog-hero')");assert.equal(await evaluate("document.querySelectorAll('.chat-default-model-select,.chat-default-settings').length"),0);
 await evaluate("go('home');true");await until("document.querySelector('.chat-default-model-select')?.value==='qwen3.5:4b'");
 await evaluate("(()=>{const d=document.querySelector('.chat-default-model-select');d.value='qwen2.5-coder:7b';d.dispatchEvent(new Event('change',{bubbles:true}));go('chat');return true})()");
 await until("document.querySelector('.chat-model-trigger')");
 for(const [w,h,mobile] of [[1440,900,false],[768,900,true],[390,844,true],[320,680,true]]){
  await send('Emulation.setDeviceMetricsOverride',{width:w,height:h,mobile,deviceScaleFactor:1});await wait(180);
  for(const light of [false,true]){
   setFreeGiB(8.2);await evaluate("document.documentElement.classList.toggle('light',"+light+");document.querySelector('.chat-model-trigger').click();true");await until("document.querySelector('.chat-model-dialog')?.open&&!refreshing");await wait(200);
   if(w<=760)assert.equal(await evaluate("document.activeElement.classList.contains('chat-dialog-close')"),true);
   const start=await evaluate("(()=>{const l=document.querySelector('.chat-model-list'),rows=[...l.querySelectorAll('.chat-model-option')];rows[Math.min(4,rows.length-1)].focus();window.__pickerNodes=rows;window.__pickerFocus=document.activeElement;window.__pickerAnchor=rows.find(r=>r.getBoundingClientRect().bottom>l.getBoundingClientRect().top+1);window.__pickerTop=window.__pickerAnchor?.getBoundingClientRect().top;return {count:rows.length,text:document.querySelector('.chat-model-count').textContent,scroll:l.scrollTop}})()");assert.ok(start.count>=10&&start.scroll>0);
   for(const free of [3.1,5.1,8.2]){setFreeGiB(free);await until('!refreshing');await evaluate('(async()=>{await refresh();return true})()');await wait(200);
    const state=await evaluate("(()=>{const l=document.querySelector('.chat-model-list'),rows=[...l.querySelectorAll('.chat-model-option')],d=l.closest('dialog').getBoundingClientRect(),lr=l.getBoundingClientRect();return {identity:rows.every((r,i)=>r===window.__pickerNodes[i]),focus:document.activeElement===window.__pickerFocus,anchorDelta:Math.abs(window.__pickerAnchor.getBoundingClientRect().top-window.__pickerTop),count:rows.length,overlap:rows.some((r,i)=>i>0&&rows[i-1].getBoundingClientRect().bottom>r.getBoundingClientRect().top+.5),contentFit:rows.every(r=>{const box=r.getBoundingClientRect(),copy=r.querySelector('.chat-model-copy').getBoundingClientRect();return copy.bottom<=box.bottom+1&&copy.right<=box.right+1&&box.right<=lr.right+1}),bounds:[d.left,d.right,d.top,d.bottom],freeText:rows.some(r=>r.innerText.includes('свободно '+"+JSON.stringify(String(free).replace('.',','))+")),countText:document.querySelector('.chat-model-count').textContent}})()");
    assert.ok(state.identity&&state.focus&&state.anchorDelta<=2&&state.count===start.count&&!state.overlap&&state.contentFit&&state.bounds[0]>=0&&state.bounds[1]<=w+1&&state.bounds[2]>=0&&state.bounds[3]<=h+1&&state.freeText,JSON.stringify(state));checks.push({w,h,light,free,...state});
   }
   if(w===390){const shot=await send('Page.captureScreenshot',{format:'png'});await fs.writeFile(path.join(temp,'model-picker-'+(light?'light':'dark')+'.png'),Buffer.from(shot.data,'base64'))}
   await evaluate("(()=>{const s=document.querySelector('.chat-model-dialog input[type=search]');s.focus();s.value='qwen2.5-coder:1.5b';s.dispatchEvent(new Event('input',{bubbles:true}));return true})()");assert.equal(await evaluate("document.querySelectorAll('.chat-model-option').length"),1);await evaluate("document.querySelector('.chat-model-dialog input[type=search]').dispatchEvent(new KeyboardEvent('keydown',{key:'Enter',bubbles:true,cancelable:true}));true");await until("!document.querySelector('.chat-model-dialog').open");assert.match(await evaluate("document.querySelector('.chat-model-trigger').innerText"),/Coder.*1.5|Coder.*1,5/i);
  }
 }
 console.log(JSON.stringify({passed:true,layouts:checks.length,identity:true,focus:true,scrollAnchor:true,search:true,checks}));
}finally{
 server.close();server.closeAllConnections();
 try{if(ws?.readyState===WebSocket.OPEN){ws.send(JSON.stringify({id:9000,method:'Browser.close'}));await wait(700);ws.close()}}catch{}
 if(child&&child.exitCode===null){child.kill();await new Promise(r=>child.once('exit',r)).catch(()=>{})}
 const realBase=await fs.realpath(temp),realProfile=await fs.realpath(profile).catch(()=>null);
 if(realProfile&&path.dirname(realProfile)===realBase&&path.basename(realProfile)==='profile')await fs.rm(realProfile,{recursive:true,force:true,maxRetries:3}).catch(()=>{});
}