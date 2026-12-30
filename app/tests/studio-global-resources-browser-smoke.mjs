// Real Projects UI, synthetic local server and isolated Chrome profile. No user data.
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
const temp=await fs.mkdtemp(path.join(os.tmpdir(),'studio-global-resources-')),profile=path.join(temp,'profile');
const {server,base,setProjects,setHistory,getProjects}=await startFixture(root,{testProjectSearch:true,testProjectSections:true,testHistory:true});
setProjects([{id:'fixture-height',name:'Математика',section:'Учёба',revision:0},{id:'fixture-physics',name:'Физика',section:'Учёба',revision:0},{id:'fixture-dev',name:'Код',section:'Разработка',revision:0},{id:'fixture-loose',name:'Прочее',section:'',revision:0}]);
setHistory([{id:'fixture-math-chat',title:'Интегралы',projectId:'fixture-height',projectName:'Математика',updated:100,messages:[{role:'user',content:'Synthetic math'}]},{id:'fixture-dev-chat',title:'Рефакторинг',projectId:'fixture-dev',projectName:'Код',updated:90,messages:[{role:'user',content:'Synthetic dev'}]}],1);
let child,ws,sequence=0,checks=0;const pending=new Map();
function send(method,params={}){return new Promise((resolve,reject)=>{const id=++sequence;pending.set(id,{resolve,reject});ws.send(JSON.stringify({id,method,params}))})}
async function evaluate(expression){const r=await send('Runtime.evaluate',{expression,returnByValue:true,awaitPromise:true});if(r.exceptionDetails)throw Error(r.exceptionDetails.exception?.description||r.exceptionDetails.text);return r.result.value}
async function until(expression,timeout=14000){const end=Date.now()+timeout;while(Date.now()<end){if(await evaluate(expression))return;await wait(150)}throw Error('UI timeout: '+expression)}
function check(value,label){assert.ok(value,label);checks++}
const geometry=()=>evaluate(`(()=>{const g=document.querySelector('.px-grid'),a=g.querySelector('aside.px-panel'),b=g.querySelector('article.px-panel'),r=[a,b].map(e=>{const x=e.getBoundingClientRect();return {top:x.top,bottom:x.bottom,left:x.left,right:x.right,height:x.height}});return {r,asidePosition:getComputedStyle(a).position,asideOverflow:getComputedStyle(a).overflowY,projectListOverflow:getComputedStyle(a.querySelector('.px-project-list')).overflowY,viewport:innerWidth,scrollWidth:document.documentElement.scrollWidth}})()`);
async function sameHeight(label){await wait(400);const x=await geometry(),[a,b]=x.r;check(Math.abs(a.top-b.top)<=1&&Math.abs(a.bottom-b.bottom)<=1&&Math.abs(a.height-b.height)<=1,label+': '+JSON.stringify(x));check(x.asidePosition==='static'&&x.asideOverflow==='visible'&&x.projectListOverflow==='auto','scope/scroll: '+JSON.stringify(x));return x}
async function image(filename){await fs.writeFile(path.join(temp,filename),Buffer.from((await send('Page.captureScreenshot',{format:'png'})).data,'base64'))}
try{
 child=spawn(chrome,['--headless=new','--disable-gpu','--disable-extensions','--disable-background-networking','--renderer-process-limit=1','--no-first-run','--no-default-browser-check','--remote-debugging-port=0','--user-data-dir='+profile,'--window-size=1440,900','about:blank'],{windowsHide:true,stdio:'ignore'});
 let port;for(let i=0;i<80;i++){try{port=Number((await fs.readFile(path.join(profile,'DevToolsActivePort'),'utf8')).split(/\r?\n/)[0]);if(port)break}catch{}await wait(200)}if(!port)throw Error('Chrome debug port unavailable');
 const tabs=await (await fetch('http://127.0.0.1:'+port+'/json/list')).json(),target=tabs.find(t=>t.type==='page');ws=new WebSocket(target.webSocketDebuggerUrl);
 await new Promise((resolve,reject)=>{ws.addEventListener('open',resolve,{once:true});ws.addEventListener('error',reject,{once:true})});
 ws.addEventListener('message',e=>{const x=JSON.parse(e.data);if(x.id&&pending.has(x.id)){const p=pending.get(x.id);pending.delete(x.id);x.error?p.reject(Error(x.error.message)):p.resolve(x.result)}});
 await send('Page.enable');await send('Runtime.enable');await send('Emulation.setDeviceMetricsOverride',{width:1440,height:900,mobile:false,deviceScaleFactor:1});await send('Page.navigate',{url:base});
 await until("document.readyState==='complete'&&typeof window.StudioCharts==='object'");
 await evaluate("sessionStorage.setItem('localAIKey','audit-fixture');true");await send('Page.reload');
 await until("document.querySelector('#shell')&&!document.querySelector('#shell').classList.contains('hidden')&&window.StudioCharts");
 await evaluate("go('projects');true");await until("document.querySelector('.px-grid .px-detail-header')&&document.querySelector('.px-project-item[aria-current=true]')");
 await evaluate("document.querySelector('.px-grid').scrollIntoView({block:'start'});true");
 const pages=await evaluate("[...document.querySelectorAll('#nav button[data-page]')].map(b=>b.dataset.page)");check(pages.length>=20&&['chat','projects','files','agent','models','jobs'].every(p=>pages.includes(p)),'all Studio tabs');if(!pages.includes('workflow'))pages.push('workflow');
 const height=()=>evaluate("document.querySelector('.studio-resource-fold').getBoundingClientRect().height");
 async function toggle(open){await evaluate("(()=>{const b=document.querySelector('.creative-resource-toggle');if((b.getAttribute('aria-expanded')==='true')!=="+open+")b.click();return true})()");await wait(340);check(await evaluate("document.querySelector('.creative-resource-toggle').getAttribute('aria-expanded')==='"+open+"'&&document.querySelector('.studio-resource-fold').inert==="+(!open)),open?'expanded and interactive':'collapsed and inert')}
 await toggle(true);const full=await height();check(full>80,'full resource cards visible');await image('open-desktop.png');
 await evaluate("document.querySelector('.creative-resource-toggle').click();true");await wait(90);const mid=await height();await wait(300);const closed=await height();check(mid>0&&mid<full&&closed<1,'smooth collapse geometry');await image('closed-desktop.png');
 for(const page of pages){await evaluate("go("+JSON.stringify(page)+");true");await wait(25);check(await evaluate("getComputedStyle(document.querySelector('.creative-resource-toggle')).display!=='none'&&document.querySelector('.creative-resource-toggle').getAttribute('aria-expanded')==='false'&&document.querySelector('.studio-resource-fold').inert"),'global collapsed '+page)}
 await evaluate("go('chat');true");await toggle(true);check(await evaluate("document.querySelector('.chat-studio').getBoundingClientRect().bottom<=innerHeight+2"),'chat still fits open resources');await image('chat-open.png');
 for(const page of ['home','projects','files','workflow','image','jobs']){await evaluate("go("+JSON.stringify(page)+");true");await wait(35);check(await evaluate("document.querySelector('.creative-resource-toggle').getAttribute('aria-expanded')==='true'&&!document.querySelector('.studio-resource-fold').inert"),'global open '+page)}
 await send('Page.reload');await until("document.documentElement.dataset.boot==='ready'&&document.querySelector('.creative-resource-toggle')");check(await evaluate("document.querySelector('.creative-resource-toggle').getAttribute('aria-expanded')==='true'"),'open state persisted after reload');
 await send('Emulation.setDeviceMetricsOverride',{width:390,height:844,mobile:true,deviceScaleFactor:1});await wait(300);await evaluate("go('projects');document.documentElement.classList.add('light');true");await wait(300);
 check(await evaluate("document.documentElement.scrollWidth<=innerWidth+1&&document.querySelector('.creative-resource-toggle').getBoundingClientRect().width>0"),'mobile light fit');await image('mobile-open-light.png');await toggle(false);await image('mobile-closed-light.png');
 await send('Emulation.setEmulatedMedia',{features:[{name:'prefers-reduced-motion',value:'reduce'}]});await evaluate("document.querySelector('.creative-resource-toggle').click();true");check(await evaluate("getComputedStyle(document.querySelector('.studio-resource-fold')).transitionDuration==='0s'&&document.querySelector('.studio-resource-fold').getBoundingClientRect().height>0"),'reduced motion is immediate');
 console.log(JSON.stringify({passed:true,checks,full,mid,closed,screenshots:temp}));
}finally{
 server.close();server.closeAllConnections();
 try{if(ws?.readyState===WebSocket.OPEN){ws.send(JSON.stringify({id:9000,method:'Browser.close'}));await wait(700);ws.close()}}catch{}
 if(child&&child.exitCode===null){child.kill();await new Promise(r=>child.once('exit',r)).catch(()=>{})}
 const realBase=await fs.realpath(temp),realProfile=await fs.realpath(profile).catch(()=>null);
 if(realProfile&&path.dirname(realProfile)===realBase&&path.basename(realProfile)==='profile')await fs.rm(realProfile,{recursive:true,force:true,maxRetries:3}).catch(()=>{});
}
