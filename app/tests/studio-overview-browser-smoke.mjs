import {fileURLToPath as studioPath} from 'node:url';
import fs from 'node:fs/promises';
import path from 'node:path';
import os from 'node:os';
import {spawn} from 'node:child_process';
import assert from 'node:assert/strict';
import {setTimeout as wait} from 'node:timers/promises';
const root=studioPath(new URL('../../',import.meta.url)),chrome=(process.env.STUDIO_CHROME || 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe');
const temp=await fs.mkdtemp(path.join(os.tmpdir(),'studio-overview-smoke-')),profile=path.join(temp,'profile');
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


 const checks=[];
 for(const [w,h,mobile] of [[1920,1080,false],[1440,900,false],[768,900,false],[390,844,true],[320,680,true]]){
   await send('Emulation.setDeviceMetricsOverride',{width:w,height:h,mobile,deviceScaleFactor:1});
   for(const light of [false,true]){
     await evaluate("document.documentElement.classList.toggle('light',"+light+");go('home');true");await until("heroGlobe?.snapshot().frames>=1");await wait(300);
     assert.equal(await evaluate("document.querySelector('#nav').firstElementChild.dataset.page"),'home');
     assert.equal(await evaluate("document.querySelector('#page-title').textContent"),'Главная');assert.deepEqual(await evaluate("[...document.querySelectorAll('.home-headline>span')].map(e=>e.textContent)"),['Твои модели.','Твой компьютер.']);assert.ok(await evaluate("document.querySelector('.home-model-value').textContent.trim().length>0"));assert.ok(await evaluate("(()=>{const r=document.querySelector('.home-resume');return !r.hidden||getComputedStyle(r).display==='none'})()"));assert.equal(await evaluate("document.querySelector('#nav [data-page=home] .nav-label').textContent"),'Главная');
     const geo=await evaluate("(()=>{const m=document.querySelector('#shell>main'),h=m.querySelector('header'),hero=m.querySelector('.premium-hero');return {top:m.getBoundingClientRect().top,header:h.getBoundingClientRect().top,bottom:hero.getBoundingClientRect().bottom,crumb:getComputedStyle(h.querySelector('.eyebrow')).display,tags:hero.querySelectorAll('.hero-tag,.hero-meta').length,overflow:document.documentElement.scrollWidth-document.documentElement.clientWidth}})()");assert.ok(geo.crumb==='none'&&geo.tags===0&&geo.overflow<=1);if(!mobile){assert.ok(geo.top<=2&&geo.header<=32&&geo.bottom<=h+1,JSON.stringify(geo))}
     if(w>=1151){
       const focus=await evaluate("(()=>{const g=document.querySelector('.particle-globe');g.focus({preventScroll:true});const s=getComputedStyle(g),hint=getComputedStyle(document.querySelector('.planet-desktop-hint strong'));const data={active:document.activeElement===g,visible:g.matches(':focus-visible'),outline:s.outlineStyle,width:s.outlineWidth,shadow:s.boxShadow,hint:hint.textDecorationLine};g.blur();return data})()");
       assert.ok(focus.active&&focus.outline==='none'&&focus.shadow==='none',JSON.stringify(focus));if(focus.visible)assert.equal(focus.hint,'underline');
       geo.focus=focus;
       const scene=await evaluate("(()=>{const h=document.querySelector('.premium-hero').getBoundingClientRect(),c=document.querySelector('.particle-globe').getBoundingClientRect(),copy=[...document.querySelectorAll('.hero-intro>h2,.hero-intro>p,.hero-actions,.home-context')].map(e=>e.getBoundingClientRect());return {gap:c.left-Math.max(...copy.map(r=>r.right)),sceneRatio:c.width/h.width,sceneWidth:c.width,heroWidth:h.width}})()");
       assert.ok(scene.gap>=-1&&scene.gap<100&&scene.sceneRatio>.54,JSON.stringify(scene));
       geo.scene=scene;
     }
     assert.equal(await evaluate("document.querySelector('#nav [data-page=workflow]')"),null);
     assert.deepEqual(await evaluate("[...document.querySelectorAll('#studio-nav-panel-work button[data-page]')].map(b=>b.dataset.page)"),['chat','projects','agent','files','hooks','online','handoff']);
     assert.ok(await evaluate("document.querySelector('.premium-hero')&&document.querySelector('.metrics')&&document.querySelectorAll('.quick-tile').length===0&&document.querySelector('#workspace').childElementCount===1&&!document.querySelector('.assistant-grid,.routing-panel,.result-panel,.home-task-history,.dot-card')"));
     const points=await evaluate("(()=>{const f=staticGlobeFallback(),counts=new Map();for(const c of f.querySelectorAll(':scope > circle'))counts.set(c.className.baseVal,(counts.get(c.className.baseVal)||0)+1);const mean=arr=>arr.reduce((n,c)=>n+Number(c.className.baseVal.split('-').at(-1)),0)/arr.length;const dots=[...f.querySelectorAll(':scope > circle')];return {gradient:mean(dots.filter(c=>Number(c.getAttribute('cx'))>220))-mean(dots.filter(c=>Number(c.getAttribute('cx'))<140)),tones:counts.size,min:Math.min(...counts.values()),dynamic:PLANET_TONES,palette:heroGlobe.snapshot().palette,frames:heroGlobe.snapshot().frames,draw:heroGlobe.snapshot().drawAverage}})()");
     assert.equal(points.tones,8);assert.equal(points.dynamic,8);assert.ok(points.min>0&&points.gradient>2&&points.palette===(light?'light':'dark'));
     if(mobile)await evaluate("document.querySelector('#mobile-nav-toggle').click();true");
     await wait(200);
     assert.ok(await evaluate("(()=>{const h=document.querySelector('#nav > button[data-page=home]').getBoundingClientRect(),n=document.querySelector('#nav').getBoundingClientRect(),w=document.querySelector('#studio-nav-group-work').getBoundingClientRect();return h.width>0&&h.height>=40&&h.left>=n.left-1&&h.right<=n.right+1&&h.bottom<=w.top+1&&document.documentElement.scrollWidth<=innerWidth+2})()"));
     if(mobile)await evaluate("document.querySelector('#mobile-nav-toggle').click();true");
     const shot=await send('Page.captureScreenshot',{format:'png'});await fs.writeFile(path.join(temp,'overview-'+w+'-'+(light?'light':'dark')+'.png'),Buffer.from(shot.data,'base64'));
     checks.push({w,light,geometry:geo,...points});
   }
 }
 // The landing page has no selectable or copyable content, while other
 // routes and the agent link retain ordinary keyboard and clipboard behavior.
 await evaluate("go('home');true");
 const clip=await evaluate("(()=>{const h=document.querySelector('.home-headline'),e=new Event('copy',{bubbles:true,cancelable:true}),k=new KeyboardEvent('keydown',{key:'a',ctrlKey:true,bubbles:true,cancelable:true});h.dispatchEvent(e);h.dispatchEvent(k);return {copy:e.defaultPrevented,select:k.defaultPrevented,style:getComputedStyle(document.querySelector('#shell')).userSelect}})()");
 assert.deepEqual(clip,{copy:true,select:true,style:'none'});
 await evaluate("document.querySelector('.home-agent-link').click();true");await until("current==='agent'");
 const other=await evaluate("(()=>{const e=new Event('copy',{bubbles:true,cancelable:true}),k=new KeyboardEvent('keydown',{key:'a',ctrlKey:true,bubbles:true,cancelable:true});document.querySelector('#workspace').dispatchEvent(e);document.querySelector('#workspace').dispatchEvent(k);return [e.defaultPrevented,k.defaultPrevented,getComputedStyle(document.querySelector('#shell')).userSelect]})()");
 assert.equal(other[0],false);assert.equal(other[1],false);assert.notEqual(other[2],'none');
 // Test the continuation with an isolated synthetic chat, never real history.
 await send('Emulation.setDeviceMetricsOverride',{width:1440,height:900,mobile:false,deviceScaleFactor:1});
 const chatId=await evaluate("(()=>{const c=newChat();c.title='Тестовый диалог';c.messages=[{role:'user',content:'Проверка'}];c.updated=Date.now();saveChats();go('home');return c.id})()");
 await until("!document.querySelector('.home-resume').hidden&&document.querySelector('.home-resume-title').textContent==='Тестовый диалог'");
 const resumeShot=await send('Page.captureScreenshot',{format:'png'});await fs.writeFile(path.join(temp,'home-resume-1440.png'),Buffer.from(resumeShot.data,'base64'));
 await evaluate("document.querySelector('.home-resume').click();true");await until("current==='chat'");assert.equal(await evaluate("activeChatId"),chatId);
 await evaluate("go('home');document.querySelector('.hero-actions .primary-action').click();true");await until("current==='chat'");assert.notEqual(await evaluate("activeChatId"),chatId);assert.ok(await evaluate("chatSessions.some(c=>c.id==="+JSON.stringify(chatId)+"&&c.messages.length===1)"));
 console.log(JSON.stringify({passed:true,checks,recentChat:true,newChatPreserved:true,screenshots:temp}));
}finally{
 server.close();server.closeAllConnections();
 try{if(ws?.readyState===WebSocket.OPEN){ws.send(JSON.stringify({id:9000,method:'Browser.close'}));await wait(700);ws.close()}}catch{}
 if(child&&child.exitCode===null){child.kill();await new Promise(r=>child.once('exit',r)).catch(()=>{})}
 const realBase=await fs.realpath(temp),realProfile=await fs.realpath(profile).catch(()=>null);
 if(realProfile&&path.dirname(realProfile)===realBase&&path.basename(realProfile)==='profile')await fs.rm(realProfile,{recursive:true,force:true,maxRetries:3}).catch(()=>{});
}