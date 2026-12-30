// Regression: translation before DOMContentLoaded must not prevent group mount.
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
const temp=await fs.mkdtemp(path.join(os.tmpdir(),'studio-nav-group-language-')),profile=path.join(temp,'profile');
const {server,base}=await startFixture(root);let fixtureLanguage='en';
// Add only the language response to the synthetic fixture; unchanged live app.
const otherRequest=server.listeners('request')[0];server.removeListener('request',otherRequest);server.on('request',(req,res)=>{
 if(new URL(req.url,'http://127.0.0.1').pathname==='/v1/language'){
  res.writeHead(200,{'Content-Type':'application/json','Cache-Control':'no-store'});res.end(JSON.stringify({language:fixtureLanguage,configured:true,canChoose:false}));return;
 }
 return otherRequest(req,res);
});
let child,ws,sequence=0,checks=0;const pending=new Map();
function send(method,params={}){return new Promise((resolve,reject)=>{const id=++sequence;pending.set(id,{resolve,reject});ws.send(JSON.stringify({id,method,params}))})}
async function evaluate(expression){const r=await send('Runtime.evaluate',{expression,returnByValue:true,awaitPromise:true});if(r.exceptionDetails)throw Error(r.exceptionDetails.exception?.description||r.exceptionDetails.text);return r.result.value}
async function until(expression,timeout=14000){const end=Date.now()+timeout;while(Date.now()<end){if(await evaluate(expression))return;await wait(150)}throw Error('UI timeout: '+expression)}
function check(value,label){assert.ok(value,label);checks++}
const state=()=>evaluate(`(()=>[...document.querySelectorAll('#nav > .studio-nav-group')].map(g=>{const b=g.querySelector('.studio-nav-group-toggle'),p=g.querySelector('.studio-nav-group-panel');return {id:g.dataset.navGroup,title:g.querySelector('.studio-nav-group-title').textContent.trim(),expanded:b.getAttribute('aria-expanded'),aria:b.getAttribute('aria-label'),tooltip:b.title,hidden:p.getAttribute('aria-hidden'),inert:p.inert,height:p.getBoundingClientRect().height,active:g.classList.contains('contains-current-page'),current:g.querySelector('.studio-nav-group-current').textContent,links:p.querySelectorAll('button[data-page]').length}}))()`);
const click=id=>evaluate(`document.querySelector('#studio-nav-group-${id}').click();true`);
async function verify(id,open){await wait(340);const r=(await state()).find(x=>x.id===id);check(r.expanded===String(open)&&r.inert===!open&&r.hidden===String(!open)&&(open?r.height>0:r.height===0),JSON.stringify(r));return r}
async function key(k,windowsVirtualKeyCode){await send('Input.dispatchKeyEvent',{type:'keyDown',key:k,code:k===' '?'Space':k,text:k==='Enter'?'\r':k,windowsVirtualKeyCode,nativeVirtualKeyCode:windowsVirtualKeyCode});await send('Input.dispatchKeyEvent',{type:'keyUp',key:k,code:k===' '?'Space':k,windowsVirtualKeyCode,nativeVirtualKeyCode:windowsVirtualKeyCode})}
async function screenshot(name){await fs.writeFile(path.join(temp,name),Buffer.from((await send('Page.captureScreenshot',{format:'png'})).data,'base64'))}
async function login(){await until("document.readyState==='complete'&&document.querySelector('#nav')?.dataset.disclosuresReady==='true'");await evaluate("sessionStorage.setItem('localAIKey','audit-fixture');true");await send('Page.reload');await until("document.documentElement.dataset.boot==='ready'&&document.querySelector('#shell')&&!document.querySelector('#shell').classList.contains('hidden')&&document.querySelector('#nav').dataset.disclosuresReady==='true'")}
try{
 child=spawn(chrome,['--headless=new','--disable-gpu','--disable-extensions','--disable-background-networking','--renderer-process-limit=1','--no-first-run','--no-default-browser-check','--remote-debugging-port=0','--user-data-dir='+profile,'--window-size=1440,900','about:blank'],{windowsHide:true,stdio:'ignore'});
 let port;for(let i=0;i<80;i++){try{port=Number((await fs.readFile(path.join(profile,'DevToolsActivePort'),'utf8')).split(/\r?\n/)[0]);if(port)break}catch{}await wait(200)}if(!port)throw Error('Chrome debug port unavailable');
 const tabs=await (await fetch('http://127.0.0.1:'+port+'/json/list')).json(),target=tabs.find(t=>t.type==='page');ws=new WebSocket(target.webSocketDebuggerUrl);
 await new Promise((resolve,reject)=>{ws.addEventListener('open',resolve,{once:true});ws.addEventListener('error',reject,{once:true})});
 ws.addEventListener('message',e=>{const x=JSON.parse(e.data);if(x.id&&pending.has(x.id)){const p=pending.get(x.id);pending.delete(x.id);x.error?p.reject(Error(x.error.message)):p.resolve(x.result)}});
 await send('Page.enable');await send('Runtime.enable');await send('Emulation.setDeviceMetricsOverride',{width:1440,height:900,mobile:false,deviceScaleFactor:1});await send('Page.navigate',{url:base});await login();
 await until("document.documentElement.lang==='en'");
 const initial=await state();check(initial.length===3&&initial.map(r=>r.title).join('/')==='WORKSPACE/MEDIA/SYSTEM',JSON.stringify(initial));check(initial.reduce((n,r)=>n+r.links,0)===19&&await evaluate("document.querySelectorAll('#nav button[data-page]').length===20&&document.querySelector('#nav > button[data-page=home]')===document.querySelector('#nav').firstElementChild"),'original links retained');
 await verify('media',false);await verify('work',true);await verify('system',true);await screenshot('desktop-en-default.png');
 // The native button can be activated by keyboard; hidden links cannot take focus.
 await send('Page.bringToFront');await evaluate("document.querySelector('#studio-nav-group-work').focus();true");await key('Enter',13);await verify('work',false);check(await evaluate("document.activeElement.id==='studio-nav-group-work'"),'keyboard focus after collapse');check(await evaluate("(()=>{document.querySelector('#nav button[data-page=chat]').focus();return document.activeElement!==document.querySelector('#nav button[data-page=chat]')})()"),'inert links cannot be focused');
 await click('media');await verify('media',true);await evaluate("document.querySelector('#nav button[data-page=image]').click();true");await until("document.querySelector('#shell').dataset.page==='image'");await click('media');const active=await verify('media',false);check(active.active&&active.current==='Images'&&active.aria.includes('current page: Images')&&active.tooltip.includes('Images'),'localized active page indicator: '+JSON.stringify(active));
 await click('system');await verify('system',false);await screenshot('desktop-en-collapsed.png');
 // Valid explicit open/closed state survives the exact localized boot path.
 await click('media');await verify('media',true);await send('Page.reload');await until("document.documentElement.dataset.boot==='ready'&&document.querySelector('#shell').dataset.page==='image'&&document.querySelector('#nav').dataset.disclosuresReady==='true'");await verify('media',true);await verify('work',false);await verify('system',false);
 check(await evaluate("JSON.parse(localStorage.getItem('localAINavCollapsedGroupsV1')).join(',')==='work,system'"),'persisted choices');
 fixtureLanguage='ru';await send('Page.reload');await until("document.documentElement.dataset.boot==='ready'&&document.documentElement.lang==='ru'&&document.querySelector('#shell').dataset.page==='image'&&document.querySelector('#nav').dataset.disclosuresReady==='true'");
 const russian=await state();check(russian.map(r=>r.title).join('/')==='РАБОТА/МЕДИА/СИСТЕМА',JSON.stringify(russian));await verify('media',true);await click('media');const ru=await verify('media',false);check(ru.active&&ru.current==='Изображения'&&ru.aria.includes('текущий раздел: Изображения'),'Russian active page indicator');
 await send('Emulation.setDeviceMetricsOverride',{width:390,height:844,mobile:true,deviceScaleFactor:1});await wait(350);await evaluate("document.querySelector('#mobile-nav-toggle').focus();true");await key('Enter',13);await until("document.querySelector('#mobile-nav-toggle').getAttribute('aria-expanded')==='true'");await wait(350);
 check(await evaluate("document.activeElement.id==='studio-nav-group-media'"),'keyboard mobile focus fallback');await verify('work',false);await verify('media',false);await verify('system',false);await screenshot('mobile-ru-collapsed.png');
 await evaluate("document.querySelector('#studio-nav-group-media').focus();true");await key('Enter',13);await verify('media',true);check(await evaluate("document.querySelector('#mobile-nav-toggle').getAttribute('aria-expanded')==='true'"),'disclosure does not close mobile nav');
 check(await evaluate("(()=>{const n=document.querySelector('#nav'),x=n.getBoundingClientRect();return [...n.querySelectorAll('.studio-nav-group-toggle')].every(b=>{const r=b.getBoundingClientRect();return r.left>=x.left-1&&r.right<=x.right+1&&r.height>=44})&&document.documentElement.scrollWidth<=innerWidth+1})()"),'mobile geometry and no overflow');await screenshot('mobile-ru-expanded.png');
 await evaluate("document.querySelector('#nav button[data-page=video]').click();true");await until("document.querySelector('#shell').dataset.page==='video'&&document.querySelector('#mobile-nav-toggle').getAttribute('aria-expanded')==='false'");check(true,'original route closes mobile nav');
 // Existing explicitly saved all-open preference is not re-collapsed on reload.
 await evaluate("localStorage.setItem('localAINavCollapsedGroupsV1','[]');true");await send('Page.reload');await until("document.documentElement.dataset.boot==='ready'&&document.querySelector('#shell').dataset.page==='video'&&document.querySelector('#nav').dataset.disclosuresReady==='true'");await evaluate("document.querySelector('#mobile-nav-toggle').click();true");await verify('media',true);await verify('work',true);await verify('system',true);
 console.log(JSON.stringify({passed:true,checks,screenshots:temp}));
}finally{
 server.close();server.closeAllConnections();
 try{if(ws?.readyState===WebSocket.OPEN){ws.send(JSON.stringify({id:9000,method:'Browser.close'}));await wait(700);ws.close()}}catch{}
 if(child&&child.exitCode===null){child.kill();await new Promise(r=>child.once('exit',r)).catch(()=>{})}
 const realBase=await fs.realpath(temp),realProfile=await fs.realpath(profile).catch(()=>null);
 if(realProfile&&path.dirname(realProfile)===realBase&&path.basename(realProfile)==='profile')await fs.rm(realProfile,{recursive:true,force:true,maxRetries:3}).catch(()=>{});
}
