// Synthetic fixture only: never opens a live Studio or its data.
import {fileURLToPath as studioPath} from 'node:url';
import fs from 'node:fs/promises';
import path from 'node:path';
import os from 'node:os';
import {spawn} from 'node:child_process';
import assert from 'node:assert/strict';
import {setTimeout as wait} from 'node:timers/promises';
import {startFixture} from './studio-browser-fixture.mjs';
const root=studioPath(new URL('../../',import.meta.url));
const chrome=process.env.STUDIO_CHROME || 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe';
const temp=await fs.mkdtemp(path.join(os.tmpdir(),'studio-welcome-atmosphere-')),profile=path.join(temp,'profile');
const {server,base}=await startFixture(root);
let child,ws;const pending=new Map();let sequence=0;
function send(method,params={}){return new Promise((resolve,reject)=>{const id=++sequence;pending.set(id,{resolve,reject});ws.send(JSON.stringify({id,method,params}))})}
async function evaluate(expression){const r=await send('Runtime.evaluate',{expression,returnByValue:true,awaitPromise:true});if(r.exceptionDetails)throw Error('Browser evaluation failed: '+(r.exceptionDetails.exception?.description||r.exceptionDetails.text||'runtime error'));return r.result.value;}
async function until(expression,timeout=14000){const end=Date.now()+timeout;while(Date.now()<end){if(await evaluate(expression))return;await wait(180)}throw Error('UI timeout: '+expression)}
try{
 child=spawn(chrome,['--headless=new','--disable-gpu','--disable-extensions','--disable-background-networking','--no-first-run','--no-default-browser-check','--remote-debugging-port=0','--user-data-dir='+profile,'--window-size=1440,900','about:blank'],{windowsHide:true,stdio:'ignore'});
 let port;for(let i=0;i<80;i++){try{port=Number((await fs.readFile(path.join(profile,'DevToolsActivePort'),'utf8')).split(/\r?\n/)[0]);if(port)break}catch{}await wait(250)}if(!port)throw Error('Chrome debug port unavailable');
 const tabs=await (await fetch('http://127.0.0.1:'+port+'/json/list')).json(),target=tabs.find(t=>t.type==='page');ws=new WebSocket(target.webSocketDebuggerUrl);
 await new Promise((resolve,reject)=>{ws.addEventListener('open',resolve,{once:true});ws.addEventListener('error',reject,{once:true})});
 ws.addEventListener('message',e=>{const x=JSON.parse(e.data);if(x.id&&pending.has(x.id)){const p=pending.get(x.id);pending.delete(x.id);x.error?p.reject(Error(x.error.message)):p.resolve(x.result)}});
 await send('Page.enable');await send('Runtime.enable');await send('Page.navigate',{url:base});
 await until("document.readyState==='complete'&&typeof window.StudioCharts==='object'");
 await evaluate("sessionStorage.setItem('localAIKey','audit-fixture');true");
 await send('Page.reload');
 await until("document.querySelector('#shell')&&!document.querySelector('#shell').classList.contains('hidden')&&window.StudioCharts");
 // Allows the standalone test to run before or after production script inclusion.
 await evaluate("(()=>{if(!document.querySelector('link[href*=\"welcome-atmosphere.css\"]')){const s=document.createElement('link');s.rel='stylesheet';s.href='/welcome-atmosphere.css';document.head.append(s)}if(!window.StudioWelcomeAtmosphere){const s=document.createElement('script');s.src='/welcome-atmosphere.js';document.head.append(s)}return true})()");
 await until("!!window.StudioWelcomeAtmosphere");
 await evaluate("go('chat');true");
 await until("!!document.querySelector('.chat-empty h2')&&!!document.querySelector('.studio-welcome-sphere')");
 const initialHeading=await evaluate("document.querySelector('.chat-empty h2').textContent");
 await evaluate("document.documentElement.lang='ru';StudioWelcomeAtmosphere.beforeRender(document.querySelector('.conversation-log'),{id:'synthetic-math',projectId:'math',projectName:'Математика',messages:[]});true");
 await until("!document.querySelector('.studio-welcome-phrase')");
 await evaluate("document.documentElement.lang='en';true");
 await until("!document.querySelector('.studio-welcome-phrase')");
 assert.equal(await evaluate("document.querySelector('.chat-empty h2').textContent"),initialHeading);
 const layouts=[];
 for(const [w,h,mobile] of [[1440,900,false],[390,844,true],[320,680,true]]){
   await send('Emulation.setDeviceMetricsOverride',{width:w,height:h,mobile,deviceScaleFactor:1});
   for(const light of [false,true]){
    await evaluate("document.documentElement.classList.toggle('light',"+light+");true");await wait(350);
    const layout=await evaluate("(()=>{const e=document.querySelector('.chat-empty'),h=e.querySelector('h2'),s=e.querySelector('canvas'),a=document.querySelector('.studio-welcome-ambient'),r=h.getBoundingClientRect(),rs=s.getBoundingClientRect();return {width:rs.width,above:rs.bottom<=r.top+1,noPhrase:!e.querySelector('.studio-welcome-phrase'),children:e.childElementCount,decorative:s.getAttribute('aria-hidden')==='true'&&a.getAttribute('aria-hidden')==='true',clickThrough:getComputedStyle(s).pointerEvents==='none'&&getComputedStyle(a).pointerEvents==='none',particles:a.children.length}})()");
    assert.ok(layout.width>=60&&layout.width<=108&&layout.above&&layout.noPhrase&&layout.children===2&&layout.decorative&&layout.clickThrough&&layout.particles===14,JSON.stringify(layout));
    const shot=await send('Page.captureScreenshot',{format:'png'});await fs.writeFile(path.join(temp,'atmosphere-'+w+'-'+(light?'light':'dark')+'.png'),Buffer.from(shot.data,'base64'));
    layouts.push({w,light,...layout});
   }
 }
 await send('Emulation.setEmulatedMedia',{features:[{name:'prefers-reduced-motion',value:'reduce'}]});
 await until("!document.querySelector('.studio-welcome-ambient').classList.contains('is-moving')");
 const still=await evaluate("document.querySelector('.studio-welcome-sphere').toDataURL()");
 await wait(400);assert.equal(await evaluate("document.querySelector('.studio-welcome-sphere').toDataURL()"),still,'reduced motion is static');
 await send('Emulation.setEmulatedMedia',{features:[{name:'prefers-reduced-motion',value:'no-preference'}]});
 await until("document.querySelector('.studio-welcome-ambient').classList.contains('is-moving')");
 const moving=await evaluate("document.querySelector('.studio-welcome-sphere').toDataURL()");
 await wait(400);assert.notEqual(await evaluate("document.querySelector('.studio-welcome-sphere').toDataURL()"),moving,'non-reduced motion has animated points');
 // Exercise lifecycle with a synthetic message and no mutation of real messages.
 await evaluate("(()=>{const log=document.querySelector('.conversation-log');StudioWelcomeAtmosphere.beforeRender(log,{id:'synthetic-math',projectId:'math',projectName:'Math',messages:[{role:'user',content:'Fixture message'}]});log.dataset.messages='1';const m=document.createElement('div');m.textContent='Fixture message';log.replaceChildren(m);return true})()");
 await until("!document.querySelector('.studio-welcome-sphere')&&!document.querySelector('.studio-welcome-phrase')&&!!document.querySelector('.studio-welcome-ambient')&&!document.querySelector('.studio-welcome-exit')");
 assert.equal(await evaluate("document.querySelector('.conversation-log').textContent"),'Fixture message');
 // Seasonal rim stays on a nonempty chat, uses device date, and animates without intercepting interaction.
 await send('Emulation.setDeviceMetricsOverride',{width:1440,height:900,mobile:false,deviceScaleFactor:1});
 await evaluate("document.documentElement.classList.remove('light');window.StudioTestDate=Date;true");
 const seasons=[];
 for(const [month,day,key] of [[1,15,'winter'],[4,12,'spring'],[7,13,'summer'],[10,12,'autumn'],[12,28,'newyear'],[2,3,'hearts'],[5,9,'fireworks'],[3,8,'roses'],[3,1,'sparkle']]){
  await evaluate("(()=>{const Real=window.StudioTestDate,stamp=new Real(2027,"+(month-1)+","+day+ ",12).getTime();window.Date=class extends Real{constructor(...a){super(...(a.length?a:[stamp]))}static now(){return Real.now()}};StudioWelcomeAtmosphere.refresh();return true})()");
  await until("document.querySelector('.studio-welcome-ambient').dataset.season==="+JSON.stringify(key));
  const result=await evaluate("(()=>{const a=document.querySelector('.studio-welcome-ambient'),p=a.firstElementChild,s=getComputedStyle(p),r=a.getBoundingClientRect(),c=a.parentElement.getBoundingClientRect();return {count:document.querySelectorAll('.studio-welcome-ambient').length,particles:a.children.length,animation:s.animationName,transform:s.transform,background:s.backgroundImage,rim:r.left>=c.left&&r.right<=c.right,decorative:a.getAttribute('aria-hidden')==='true'&&getComputedStyle(a).pointerEvents==='none'}})()");
  assert.ok(result.count===1&&result.particles===14&&result.animation==='studio-rim-drift'&&result.rim&&result.decorative,JSON.stringify(result));
  await wait(350);
  assert.notEqual(await evaluate("getComputedStyle(document.querySelector('.studio-welcome-ambient i')).transform"),result.transform,'particle moves with time');
  await fs.writeFile(path.join(temp,'rim-'+key+'.png'),Buffer.from((await send('Page.captureScreenshot',{format:'png'})).data,'base64'));
  seasons.push(key);
 }
 await evaluate("window.Date=window.StudioTestDate;StudioWelcomeAtmosphere.refresh();true");
 await send('Emulation.setEmulatedMedia',{features:[{name:'prefers-reduced-motion',value:'reduce'}]});
 await until("getComputedStyle(document.querySelector('.studio-welcome-ambient i')).animationName==='none'");
 const field=await evaluate("(()=>{const t=document.querySelector('.chat-composer textarea');t.focus();return document.activeElement===t})()");
 assert.equal(field,true,'animation does not intercept input');
 await evaluate("go('home');true");await until("!document.querySelector('.studio-welcome-ambient')");
 await evaluate("go('chat');true");await until("document.querySelectorAll('.studio-welcome-ambient').length===1");
 console.log(JSON.stringify({passed:true,layouts:layouts.length,seasons,phraseRemoved:true,persistentRim:true,screenshots:temp}));
}finally{
 server.close();server.closeAllConnections();
 try{if(ws?.readyState===WebSocket.OPEN){ws.send(JSON.stringify({id:9000,method:'Browser.close'}));await wait(700);ws.close()}}catch{}
 if(child&&child.exitCode===null){child.kill();await new Promise(r=>child.once('exit',r)).catch(()=>{})}
 const realBase=await fs.realpath(temp),realProfile=await fs.realpath(profile).catch(()=>null);
 if(realProfile&&path.dirname(realProfile)===realBase&&path.basename(realProfile)==='profile')await fs.rm(realProfile,{recursive:true,force:true,maxRetries:3}).catch(()=>{});
}
