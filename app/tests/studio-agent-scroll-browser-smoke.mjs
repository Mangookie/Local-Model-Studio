import {fileURLToPath as studioPath} from 'node:url';
import fs from 'node:fs/promises';
import path from 'node:path';
import os from 'node:os';
import {spawn} from 'node:child_process';
import assert from 'node:assert/strict';
import {setTimeout as wait} from 'node:timers/promises';
const root=studioPath(new URL('../../',import.meta.url)),chrome=(process.env.STUDIO_CHROME || 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe');
const temp=await fs.mkdtemp(path.join(os.tmpdir(),'studio-agent-scroll-')),profile=path.join(temp,'profile');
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

 let checks=0;function check(v,label){assert.ok(v,label);checks++;console.log('PASS '+label)}
 const visible="(()=>{const n=document.querySelector('.studio-agent-companion'),r=n.getBoundingClientRect();return !n.hidden&&r.width>=40&&r.left>=0&&r.top>=0&&r.right<=innerWidth+1&&r.bottom<=innerHeight+1})()";
 const screenshot=async name=>fs.writeFile(path.join(temp,name),Buffer.from((await send('Page.captureScreenshot',{format:'png'})).data,'base64'));
 await evaluate("StudioPersonas.getActive=()=>({profile:{id:'fixture-fox',name:'Fixture Fox',builtin:'pixelFox',visible:true,size:76,position:'left',assets:{}},action:'idle'});window.dispatchEvent(new CustomEvent('studio:persona-change'));true");
 await until("document.querySelector('.studio-agent-companion:not([hidden]) .persona-art[data-builtin=pixelFox]')");
 await evaluate("(()=>{const frame=document.createElement('div');frame.id='scroll-fixture';frame.style.cssText='position:fixed;inset:0;overflow-y:auto;z-index:40;background:var(--panel)';const first=document.createElement('div');first.style.height='100dvh';first.append(document.createTextNode('Scroll fixture'));const second=document.createElement('button');second.type='button';second.style.cssText='width:100%;height:100dvh;display:block;background:var(--field);color:var(--text);border-radius:0';second.textContent='Synthetic full viewport control';frame.append(first,second);document.body.append(frame);return true})()");
 for(const [w,h,light] of [[1440,900,false],[390,844,true]]){
   await send('Emulation.setDeviceMetricsOverride',{width:w,height:h,mobile:w<500,deviceScaleFactor:1});
   await evaluate("document.documentElement.classList.toggle('light',"+light+");document.querySelector('#scroll-fixture').scrollTop=0;window.dispatchEvent(new Event('resize'));true");await wait(550);
   await until(visible);
   const before=await evaluate("document.querySelector('.studio-agent-companion').getBoundingClientRect().width");
   await send('Input.dispatchMouseEvent',{type:'mouseWheel',x:Math.round(w*.5),y:Math.round(h*.5),deltaX:0,deltaY:h});
   await until("document.querySelector('#scroll-fixture').scrollTop>=innerHeight-5");await until("document.querySelector('.studio-agent-companion').dataset.perched==='true'");await wait(850);
   check(await evaluate(visible+"&&document.querySelector('.studio-agent-companion').getBoundingClientRect().width<=44.5"),"wheel on fully occupied viewport keeps compact fox visible "+w);
   await screenshot("scroll-perched-"+w+".png");
   await send('Input.dispatchMouseEvent',{type:'mouseWheel',x:Math.round(w*.5),y:Math.round(h*.5),deltaX:0,deltaY:-h});
   await until("document.querySelector('#scroll-fixture').scrollTop<=5");await until("!document.querySelector('.studio-agent-companion').dataset.perched&&"+visible);await wait(850);
   check(await evaluate("document.querySelector('.studio-agent-companion').getBoundingClientRect().width>=54"),"normal safe spot restores full size "+w);
   await screenshot("scroll-restored-"+w+".png");
 }
 await evaluate("fixtureFull=true;Object.defineProperty(document,'fullscreenElement',{configurable:true,get:()=>fixtureFull?document.body:null});document.dispatchEvent(new Event('fullscreenchange'));true");await until("document.querySelector('.studio-agent-companion').hidden");check(true,'intentional fullscreen still hides companion');
 await evaluate("fixtureFull=false;document.dispatchEvent(new Event('fullscreenchange'));true");await until(visible);check(true,'exit fullscreen restores companion');
 await evaluate("document.querySelector('#scroll-fixture').remove();true");
 console.log(JSON.stringify({passed:true,checks,screenshots:temp}));
}finally{
 server.close();server.closeAllConnections();
 try{if(ws?.readyState===WebSocket.OPEN){ws.send(JSON.stringify({id:9000,method:'Browser.close'}));await wait(700);ws.close()}}catch{}
 if(child&&child.exitCode===null){child.kill();await new Promise(r=>child.once('exit',r)).catch(()=>{})}
 const realBase=await fs.realpath(temp),realProfile=await fs.realpath(profile).catch(()=>null);
 if(realProfile&&path.dirname(realProfile)===realBase&&path.basename(realProfile)==='profile')await fs.rm(realProfile,{recursive:true,force:true,maxRetries:3}).catch(()=>{});
}
