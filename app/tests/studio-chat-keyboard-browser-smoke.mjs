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


 await send('Emulation.setDeviceMetricsOverride',{width:390,height:844,mobile:true,deviceScaleFactor:1});await evaluate("go('chat');true");await until("!!document.querySelector('.chat-composer textarea')");
 await evaluate("(()=>{const t=document.querySelector('.chat-composer textarea');t.value='Синтетический черновик для проверки клавиатуры';t.dispatchEvent(new Event('input',{bubbles:true}));t.focus();return true})()");
 const enter=await evaluate("(()=>{const t=document.querySelector('.chat-composer textarea'),e=new KeyboardEvent('keydown',{key:'Enter',bubbles:true,cancelable:true});t.dispatchEvent(e);return {prevented:e.defaultPrevented,draft:t.value,hint:t.enterKeyHint}})()");assert.equal(enter.prevented,false);assert.equal(enter.hint,'enter');assert.match(enter.draft,/Синтетический черновик/);
 const layouts=[];
 for(const [w,h] of [[390,844],[390,480],[390,360],[320,320],[320,480],[390,844]]){
  await send('Emulation.setDeviceMetricsOverride',{width:w,height:h,mobile:true,deviceScaleFactor:1});await wait(450);
  const layout=await evaluate("(()=>{const p=document.querySelector('.chat-composer'),t=p.querySelector('textarea'),b=p.querySelector('.send-button'),rect=e=>{const r=e.getBoundingClientRect();return [r.left,r.right,r.top,r.bottom]},v=visualViewport;return {w:innerWidth,h:innerHeight,visibleHeight:v?.height||innerHeight,offset:v?.offsetTop||0,compact:document.documentElement.classList.contains('studio-chat-keyboard'),composer:rect(p),input:rect(t),send:rect(b),focus:document.activeElement===t,draft:t.value,overflow:document.documentElement.scrollWidth-document.documentElement.clientWidth,header:getComputedStyle(document.querySelector('main>header')).display}})()");
  assert.ok(layout.focus&&layout.draft==='Синтетический черновик для проверки клавиатуры'&&layout.overflow<=1&&layout.send[0]>=0&&layout.send[1]<=w+1&&layout.send[1]-layout.send[0]>=44&&layout.send[3]-layout.send[2]>=44&&layout.input[2]>=layout.offset-3&&layout.send[3]<=layout.offset+layout.visibleHeight+3,JSON.stringify(layout));assert.equal(layout.compact,h<560);if(h<560)assert.equal(layout.header,'none');
  if(w===390&&h===360){const shot=await send('Page.captureScreenshot',{format:'png'});await fs.writeFile(path.join(root,'STUDIO-AUDIT-EVIDENCE-20261224','iteration4-chat-keyboard-390.png'),Buffer.from(shot.data,'base64'))}
  layouts.push(layout);
 }
 await evaluate("document.querySelector('.chat-composer textarea').blur();true");await wait(250);assert.equal(await evaluate("document.documentElement.classList.contains('studio-chat-keyboard')"),false);assert.equal(await evaluate("document.querySelector('.chat-composer textarea').value"),'Синтетический черновик для проверки клавиатуры');
 console.log(JSON.stringify({passed:true,layouts,draftRestored:true,realKeyboardHardware:false}));
}finally{
 server.close();server.closeAllConnections();
 try{if(ws?.readyState===WebSocket.OPEN){ws.send(JSON.stringify({id:9000,method:'Browser.close'}));await wait(700);ws.close()}}catch{}
 if(child&&child.exitCode===null){child.kill();await new Promise(r=>child.once('exit',r)).catch(()=>{})}
 const realBase=await fs.realpath(temp),realProfile=await fs.realpath(profile).catch(()=>null);
 if(realProfile&&path.dirname(realProfile)===realBase&&path.basename(realProfile)==='profile')await fs.rm(realProfile,{recursive:true,force:true,maxRetries:3}).catch(()=>{});
}