import {fileURLToPath as studioPath} from 'node:url';
import fs from 'node:fs/promises';
import path from 'node:path';
import os from 'node:os';
import {spawn} from 'node:child_process';
import assert from 'node:assert/strict';
import {setTimeout as wait} from 'node:timers/promises';
const root=studioPath(new URL('../../',import.meta.url)),chrome=(process.env.STUDIO_CHROME || 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe');
const temp=await fs.mkdtemp(path.join(os.tmpdir(),'studio-guide-smoke-')),profile=path.join(temp,'profile');
const guide=await fs.readFile(path.join(root,'docs','USER-GUIDE.md'),'utf8');
const expectedSections=(guide.match(/^##\s+.+$/gm)||[]).length;
assert.ok(expectedSections>=16,'Full guide resource must be present');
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
 await send('Page.enable');await send('Runtime.enable');await send('Page.navigate',{url:'http://127.0.0.1:8787/'});
 await until("document.readyState==='complete'&&typeof window.StudioCharts==='object'");
 const key=(await fs.readFile(path.join(root,'data','access-token.txt'),'utf8')).trim();
 await evaluate("sessionStorage.setItem('localAIKey',"+JSON.stringify(key)+");true");await send('Page.reload');
 await until("document.querySelector('#shell')&&!document.querySelector('#shell').classList.contains('hidden')&&window.StudioCharts");
 await evaluate("document.querySelector('[data-page=guide]').click();true");
 await until("document.querySelectorAll('.guide-chapter').length==="+expectedSections);
 assert.equal(await evaluate("document.querySelectorAll('.guide-chapter-link').length"),expectedSections);
 await evaluate("(()=>{const s=document.querySelector('.guide-search');s.value='iPhone';s.dispatchEvent(new Event('input',{bubbles:true}));return true})()");
 assert.ok(await evaluate("document.querySelectorAll('.guide-chapter').length>0&&document.querySelectorAll('.guide-chapter').length<"+expectedSections));
 assert.equal(await evaluate("fetch('http://127.0.0.1:8788/reveal',{method:'POST',headers:{Authorization:'Bearer invalid','Content-Type':'application/json'},body:JSON.stringify({target:'studio',pin:'0000'})}).then(r=>r.status)"),401);
 await evaluate("go('devices');true");await until("document.querySelector('.sd-root #secret-panel-button')");
 await evaluate("document.querySelector('#secret-panel-button').click();true");await until("document.querySelector('dialog.secret-vault-dialog')?.open");
 await evaluate("document.querySelector('.secret-vault-option').click();true");await until("Boolean(document.querySelector('.secret-pin-input'))");
 const mask=await evaluate("({type:document.querySelector('.secret-pin-input').type,color:getComputedStyle(document.querySelector('.secret-pin-input')).color,label:document.querySelector('.secret-pin-mask').textContent,valueElements:document.querySelectorAll('.secret-vault-value').length})");assert.equal(mask.type,'password');assert.equal(mask.color,'rgba(0, 0, 0, 0)');assert.equal(mask.valueElements,0);assert.equal(mask.label,'PIN не отображается');
 const feedback=await evaluate("(()=>{const p=document.querySelector('.secret-pin-input'),m=document.querySelector('.secret-pin-mask'),w=document.querySelector('.secret-pin-wrap');p.value='0';p.dispatchEvent(new Event('input',{bubbles:true}));const one={label:m.textContent,pulse:w.classList.contains('pin-acknowledged')};p.value='000';p.dispatchEvent(new Event('input',{bubbles:true}));const three={label:m.textContent,pulse:w.classList.contains('pin-acknowledged')};return {one,three}})()");assert.deepEqual(feedback.one,feedback.three);assert.equal(feedback.one.label,'Ввод принят');assert.equal(feedback.one.pulse,true);await until("document.querySelector('.secret-pin-mask').textContent==='PIN не отображается'");
 await evaluate("(()=>{window.fakeCopied=false;const fake='a'.repeat(64),old=window.fetch;window.fetch=async (u,o)=>String(u)==='http://127.0.0.1:8788/reveal'?new Response(JSON.stringify({secret:fake}),{status:200,headers:{'Content-Type':'application/json'}}):old(u,o);Object.defineProperty(navigator.clipboard,'writeText',{configurable:true,value:async v=>{window.fakeCopied=v===fake}});const p=document.querySelector('.secret-pin-input');p.value='0000';document.querySelector('.secret-vault-form').dispatchEvent(new Event('submit',{bubbles:true,cancelable:true}));return true})()");
 await until("window.fakeCopied===true");const result=await evaluate("({copied:window.fakeCopied,visibleKey:document.querySelector('.secret-vault-dialog').textContent.includes('a'.repeat(64)),pinCleared:document.querySelector('.secret-pin-input').value==='',status:document.querySelector('.secret-vault-form .secret-vault-notice').textContent.includes('скопирован')})");assert.deepEqual(result,{copied:true,visibleKey:false,pinCleared:true,status:true});
 await evaluate("document.querySelector('dialog.secret-vault-dialog').close();true");
 await send('Emulation.setDeviceMetricsOverride',{width:390,height:844,deviceScaleFactor:1,mobile:true});await send('Emulation.setTouchEmulationEnabled',{enabled:true,maxTouchPoints:5});await wait(250);
 await evaluate("go('guide');true");await until("document.querySelector('.guide-chapter-select')");
 const mobile=await evaluate("({w:document.documentElement.clientWidth,scroll:document.documentElement.scrollWidth,select:getComputedStyle(document.querySelector('.guide-chapter-select')).display})");assert.ok(mobile.scroll<=mobile.w+3,JSON.stringify(mobile));assert.notEqual(mobile.select,'none');
 await evaluate("go('devices');true");await until("document.querySelector('.sd-root #secret-panel-button')");mobile.button=await evaluate("document.querySelector('#secret-panel-button').getBoundingClientRect().width");assert.ok(mobile.button>=40);
 console.log(JSON.stringify({passed:true,guideSections:expectedSections,guideSearch:true,copyOnly:result,pinMask:mask,mobile}));
}finally{
 try{if(ws?.readyState===WebSocket.OPEN){ws.send(JSON.stringify({id:9000,method:'Browser.close'}));await wait(700);ws.close()}}catch{}
 if(child&&child.exitCode===null){child.kill();await new Promise(r=>child.once('exit',r)).catch(()=>{})}
 const realBase=await fs.realpath(temp),realProfile=await fs.realpath(profile).catch(()=>null);
 if(realProfile&&path.dirname(realProfile)===realBase&&path.basename(realProfile)==='profile')await fs.rm(realProfile,{recursive:true,force:true,maxRetries:3}).catch(()=>{});
}