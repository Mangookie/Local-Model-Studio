import {fileURLToPath as studioPath} from 'node:url';
import fs from 'node:fs/promises';
import path from 'node:path';
import os from 'node:os';
import {spawn} from 'node:child_process';
import assert from 'node:assert/strict';
import {setTimeout as wait} from 'node:timers/promises';
const root=studioPath(new URL('../../',import.meta.url)),chrome=(process.env.STUDIO_CHROME || 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe');
const temp=await fs.mkdtemp(path.join(os.tmpdir(),'studio-layout-smoke-')),profile=path.join(temp,'profile');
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
 await evaluate("sessionStorage.setItem('localAIKey','audit-fixture');true");await send('Page.reload');await until("document.querySelector('#shell')&&!document.querySelector('#shell').classList.contains('hidden')");
 await evaluate("(async()=>{if(!window.StudioAgentCompanion){const css=document.createElement('link');css.rel='stylesheet';css.href='/agent-companion.css';await new Promise(r=>{css.onload=r;document.head.append(css)});const script=document.createElement('script');script.src='/agent-companion.js';await new Promise(r=>{script.onload=r;document.head.append(script)})}window.StudioAgentCompanion.clearSession();window.StudioCompanionInteraction={create({anchor,onOpen,onClose}){let open=false;return {open(){open=true;onOpen?.()},toggle(){open=!open;(open?onOpen:onClose)?.()},close(){if(open){open=false;onClose?.()}},dispose(){if(open){open=false;onClose?.()}},isOpen:()=>open,place(){}}}};window.companionContext={api,raw:binaryResponse,go,toast};window.agentTest=StudioAgentCompanion.mount(document.querySelector('#shell'),companionContext);return true})()");
 await until("document.querySelector('.studio-agent-companion .agent-companion-question')");
 const results=[];
 const snapshot=()=>evaluate("(()=>{const n=document.querySelector('.studio-agent-companion'),r=n.getBoundingClientRect(),a=n.querySelector('.agent-companion-art .persona-art');return {hidden:n.hidden,compact:n.dataset.collapsed,dock:n.dataset.dock,action:n.dataset.action,art:a?.dataset.builtin||(n.querySelector('.agent-companion-question')?'question':null),x:r.x,y:r.y,w:r.width,h:r.height,viewport:[innerWidth,innerHeight],oldVisible:[...document.querySelectorAll('.persona-companion')].filter(n=>!n.hidden&&n.getBoundingClientRect().width>0).length}})()");
 for(const layout of [{width:1440,height:900,mobile:false},{width:390,height:844,mobile:true}]){
   await send('Emulation.setDeviceMetricsOverride',{...layout,deviceScaleFactor:1});
   for(const page of ['home','chat','projects','personas']){
     await evaluate("go("+JSON.stringify(page)+");true");await wait(400);
     const v=await snapshot();assert.equal(v.hidden,false,JSON.stringify({page,layout,v}));assert.equal(v.art,'question');
     assert.ok(v.x>=0&&v.y>=0&&v.x+v.w<=v.viewport[0]+1&&v.y+v.h<=v.viewport[1]+1,JSON.stringify(v));
     assert.equal(v.oldVisible,0);
     results.push({layout,page,...v});
     if(page==='home'||page==='chat'){const shot=await send('Page.captureScreenshot',{format:'png'});await fs.writeFile(path.join(temp,'agent-'+layout.width+'-'+page+'.png'),Buffer.from(shot.data,'base64'))}
   }
   await evaluate("go('home');true");await wait(400);
   await evaluate("(()=>{window.originalGetActive=StudioPersonas.getActive;StudioPersonas.getActive=()=>({profile:{id:'fixture-fox',name:'Fixture Fox',builtin:'pixelFox',visible:true,size:112,position:'left',assets:{}},action:'idle'});window.dispatchEvent(new CustomEvent('studio:persona-change'));return true})()");
   await until("document.querySelector('.agent-companion-art .persona-art').dataset.builtin==='pixelFox'");
   await wait(450);assert.ok(await evaluate("(()=>{const n=document.querySelector('.studio-agent-companion');return n.hidden||(n.getBoundingClientRect().width>=40&&n.getBoundingClientRect().width<=(innerWidth<=760?76:112))})()"));
   await evaluate("StudioAgentCompanion.setPlacement('right');true");await until("JSON.parse(localStorage.getItem('studioAgentCompanionV1')).dock==='right'");

   await evaluate("StudioPersonas.getActive=originalGetActive;window.dispatchEvent(new CustomEvent('studio:persona-change'));true");
   await until("document.querySelector('.agent-companion-question')");
   await until("!document.querySelector('.studio-agent-companion').hidden");
   await wait(450);
   await evaluate("(()=>{const b=document.querySelector('.agent-companion-avatar-button'),r=b.getBoundingClientRect(),opt={bubbles:true,button:0,pointerId:22,isPrimary:true,pointerType:'mouse'};b.dispatchEvent(new PointerEvent('pointerdown',{...opt,clientX:r.x+r.width/2,clientY:r.y+r.height/2}));b.dispatchEvent(new PointerEvent('pointermove',{...opt,clientX:32,clientY:innerHeight*.47}));b.dispatchEvent(new PointerEvent('pointerup',{...opt,clientX:32,clientY:innerHeight*.47}));return true})()");
   await until("JSON.parse(localStorage.getItem('studioAgentCompanionV1')).dock==='left'");
   await wait(400);assert.equal(await evaluate('agentTest.isOpen()'),false,'drag must not toggle interaction');
   await evaluate("StudioPersonas.setAction('working');true");await until("document.querySelector('.studio-agent-companion').dataset.action==='working'");
   await evaluate("StudioPersonas.getActive=()=>({profile:{id:'fixture-fox',name:'Fixture Fox',builtin:'pixelFox',visible:true,assets:{}},action:'working'});window.dispatchEvent(new CustomEvent('studio:persona-change'));true");await wait(350);
   await evaluate("document.querySelector('.studio-agent-companion .agent-companion-avatar-button').click();true");await until("document.querySelector('.agent-ring-sector[data-action=chat]')");await evaluate("document.querySelector('.agent-ring-sector[data-action=chat]').dispatchEvent(new MouseEvent('click',{bubbles:true}));true");
   await until("agentTest.isOpen()");
   await evaluate("go('chat');true");await until("!agentTest.isOpen()");
   await evaluate("agentTest.hide();true");await until("JSON.parse(localStorage.getItem('studioAgentCompanionV1')).hidden===true");
   await evaluate("StudioAgentCompanion.clearSession();window.agentTest=StudioAgentCompanion.mount(document.querySelector('#shell'),companionContext);true");await wait(250);
   assert.equal((await snapshot()).hidden,true);
   await evaluate("agentTest.show();true");await until("JSON.parse(localStorage.getItem('studioAgentCompanionV1')).hidden===false");
   await evaluate("(()=>{const d=document.createElement('dialog');d.id='agent-test-modal';d.textContent='modal';document.body.append(d);d.showModal();return true})()");
   await until("document.querySelector('.studio-agent-companion').hidden");
   await evaluate("document.querySelector('#agent-test-modal').remove();true");
   await evaluate("StudioPersonas.getActive=originalGetActive;window.dispatchEvent(new CustomEvent('studio:persona-change'));true");await until("document.querySelector('.agent-companion-question')");
   await until("!document.querySelector('.studio-agent-companion').hidden");
 }
 await send('Emulation.setEmulatedMedia',{features:[{name:'prefers-reduced-motion',value:'reduce'}]});
 await until("document.querySelector('.studio-agent-companion').classList.contains('is-paused')");
 await evaluate("StudioAgentCompanion.clearSession();true");assert.equal(await evaluate("document.querySelector('.studio-agent-companion')===null"),true);
 console.log(JSON.stringify({results,screenshots:temp},null,2));
}finally{
 server.close();server.closeAllConnections();
 try{if(ws?.readyState===WebSocket.OPEN){ws.send(JSON.stringify({id:9000,method:'Browser.close'}));await wait(700);ws.close()}}catch{}
 if(child&&child.exitCode===null){child.kill();await new Promise(r=>child.once('exit',r)).catch(()=>{})}
 const realBase=await fs.realpath(temp),realProfile=await fs.realpath(profile).catch(()=>null);
 if(realProfile&&path.dirname(realProfile)===realBase&&path.basename(realProfile)==='profile')await fs.rm(realProfile,{recursive:true,force:true,maxRetries:3}).catch(()=>{});
}
