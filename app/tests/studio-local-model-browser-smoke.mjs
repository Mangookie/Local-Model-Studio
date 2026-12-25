// Synthetic browser test: no live service restart, real model weights or network downloads.
import fs from 'node:fs/promises';
import path from 'node:path';
import os from 'node:os';
import {fileURLToPath} from 'node:url';
import {spawn} from 'node:child_process';
import assert from 'node:assert/strict';
import {setTimeout as wait} from 'node:timers/promises';
import {startFixture} from './studio-browser-fixture.mjs';
const root=path.resolve(path.dirname(fileURLToPath(import.meta.url)),'../..');
const chrome=process.env.CHROME_PATH||path.join(process.env.ProgramFiles||'C:\\Program Files','Google','Chrome','Application','chrome.exe');
const temp=await fs.mkdtemp(path.join(os.tmpdir(),'studio-local-model-ui-')),profile=path.join(temp,'profile');
const {server,base}=await startFixture(root);
let child,ws;const pending=new Map();let sequence=0;
function send(method,params={}){return new Promise((resolve,reject)=>{const id=++sequence;pending.set(id,{resolve,reject});ws.send(JSON.stringify({id,method,params}))});}
async function evaluate(expression){const r=await send('Runtime.evaluate',{expression,returnByValue:true,awaitPromise:true});if(r.exceptionDetails)throw Error('Browser evaluation failed: '+(r.exceptionDetails.exception?.description||r.exceptionDetails.text||'runtime error'));return r.result.value;}
async function until(expression,timeout=14000){const end=Date.now()+timeout;while(Date.now()<end){if(await evaluate(expression))return;await wait(150)}throw Error('UI timeout: '+expression);}
try{
 child=spawn(chrome,['--headless=new','--disable-gpu','--disable-extensions','--disable-background-networking','--no-first-run','--no-default-browser-check','--remote-debugging-port=0','--user-data-dir='+profile,'--window-size=1440,900','about:blank'],{windowsHide:true,stdio:'ignore'});
 let port;for(let i=0;i<80;i++){try{port=Number((await fs.readFile(path.join(profile,'DevToolsActivePort'),'utf8')).split(/\r?\n/)[0]);if(port)break}catch{}await wait(250)}if(!port)throw Error('Chrome debug port unavailable');
 const tabs=await (await fetch('http://127.0.0.1:'+port+'/json/list')).json();ws=new WebSocket(tabs.find(t=>t.type==='page').webSocketDebuggerUrl);
 await new Promise((resolve,reject)=>{ws.addEventListener('open',resolve,{once:true});ws.addEventListener('error',reject,{once:true})});
 ws.addEventListener('message',e=>{const x=JSON.parse(e.data);if(x.id&&pending.has(x.id)){const p=pending.get(x.id);pending.delete(x.id);x.error?p.reject(Error(x.error.message)):p.resolve(x.result)}});
 await send('Page.enable');await send('Runtime.enable');await send('Page.navigate',{url:base});
 await until("document.readyState==='complete'");await evaluate("sessionStorage.setItem('localAIKey','audit-fixture');true");await send('Page.reload');
 await until("document.querySelector('#shell')&&!document.querySelector('#shell').classList.contains('hidden')&&typeof refreshing!=='undefined'&&!refreshing");
 await evaluate(`(()=>{const original=api;const records=[];const candidate={name:'vendor/sample:q4_K_M',kind:'chat',size:'1 ГиБ',bytes:1024,suggestedGiB:4};const image={name:'Test Image.safetensors',kind:'image',size:'2 ГиБ',bytes:2048};window.__localRecords=records;api=async(route,options={})=>{if(route==='/models/local'){if(options.method==='POST'){const input=JSON.parse(options.body),entry={...input,custom:true,size:'1 ГиБ',tier:'Пользовательская',installed:true,resource:{available:true,requiredGiB:input.requiredGiB,freeGiB:8,reason:''}};records.push(entry);return {model:entry}}return {registered:records,discovered:[candidate,image],pull:{phase:'idle',busy:false}}}if(route==='/models'){const r=await original(route,options);return {data:[...r.data,...records]}}return original(route,options)};go('models');return true})()`);
 await until("!!document.querySelector('.local-model-manager')");
 await evaluate("document.querySelector('.local-model-manager').open=true;true");
 await until("document.querySelector('.local-model-register-form select').options.length===3");
 const desktop=await evaluate(`(()=>{const m=document.querySelector('.local-model-manager'),s=m.querySelector('select'),r=m.querySelector('input[type=number]');return {id:s.value,ram:r.value,fit:m.scrollWidth<=m.clientWidth+1}})()`);
 assert.equal(desktop.id,'chat|vendor/sample:q4_K_M');assert.equal(desktop.ram,'4');assert.ok(desktop.fit);
 await send('Emulation.setDeviceMetricsOverride',{width:390,height:844,mobile:true,deviceScaleFactor:1});
 await wait(300);
 assert.ok(await evaluate("(()=>{const m=document.querySelector('.local-model-manager');return m.scrollWidth<=m.clientWidth+1&&m.getBoundingClientRect().right<=innerWidth+1})()"));
 await evaluate("(()=>{const s=document.querySelector('.local-model-register-form select');s.value='image|Test Image.safetensors';s.dispatchEvent(new Event('change',{bubbles:true}));return true})()");
 assert.ok(await evaluate("document.querySelector('.local-model-register-form input[type=number]').disabled && document.querySelector('.local-model-register-form input[type=checkbox]').required"));
 await evaluate("(()=>{const s=document.querySelector('.local-model-register-form select');s.value='chat|vendor/sample:q4_K_M';s.dispatchEvent(new Event('change',{bubbles:true}));document.querySelectorAll('.local-model-register-form input')[0].value='Test Local AI';document.querySelector('.local-model-register-form').requestSubmit();return true})()");
 await until("!!document.querySelector('[data-model-id=\"vendor/sample:q4_K_M\"]')");
 assert.equal(await evaluate("window.__localRecords[0].requiredGiB"),4);
 assert.ok(await evaluate("document.querySelector('[data-model-id=\"vendor/sample:q4_K_M\"]').innerText.includes('Test Local AI')"));
 console.log('Local model UI: registration, SD 1.5 confirmation, 1440/390 px layouts, render new catalog card passed');
}finally{
 server.close();server.closeAllConnections();
 try{if(ws?.readyState===WebSocket.OPEN){ws.send(JSON.stringify({id:9000,method:'Browser.close'}));await wait(600);ws.close()}}catch{}
 if(child&&child.exitCode===null){child.kill();await new Promise(r=>child.once('exit',r)).catch(()=>{})}
 const realBase=await fs.realpath(temp),realProfile=await fs.realpath(profile).catch(()=>null);
 if(realProfile&&path.dirname(realProfile)===realBase&&path.basename(realProfile)==='profile')await fs.rm(realProfile,{recursive:true,force:true,maxRetries:3}).catch(()=>{});
}
